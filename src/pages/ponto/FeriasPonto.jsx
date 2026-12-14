import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../services/api";
import { Modal } from "../../components/UIComponents";
import { baixarCsv, imprimirPdf, mensagemDeErro, mesAtual, nomeDoMes, somarMeses } from "../../utils/ponto";

// Aba "Férias". Dois calendários:
// - Contabilidade: o que vai para a contabilidade (exporta). 30 dias a cada
//   12 meses desde a admissão; dá para vender até 10.
// - Informal: os dias que a pessoa tira de verdade. É o que vale para o
//   ponto (dia de férias não conta falta). Por padrão vem igual à
//   contabilidade e pode ser mudado à parte; não vai para a contabilidade.

const CALENDARIOS = {
  CONTABIL: {
    rotulo: "📒 Contabilidade",
    texto:
      "Férias oficiais, que vão para a contabilidade. Cada funcionário ganha 30 dias a cada 12 meses desde a admissão e pode vender até 10. Ao lançar, o informal fica igual.",
  },
  INFORMAL: {
    rotulo: "🤝 Informal",
    texto:
      "Os dias que a pessoa tira de verdade: é este calendário que vale para o ponto (dia de férias não conta falta). Vem igual à contabilidade; se a pessoa tirou outros dias, remova a cópia e lance os dias certos aqui. Não vai para a contabilidade.",
  },
};

const SITUACAO_PERIODO = {
  ADQUIRINDO: { rotulo: "Adquirindo", classe: "bg-gray-100 text-gray-600" },
  DISPONIVEL: { rotulo: "Disponível", classe: "bg-emerald-100 text-emerald-800" },
  VENCIDO: { rotulo: "Vencido", classe: "bg-rose-100 text-rose-700" },
  QUITADO: { rotulo: "Quitado", classe: "bg-sky-100 text-sky-700" },
};

const CORES = [
  "bg-amber-200 text-amber-900",
  "bg-sky-200 text-sky-900",
  "bg-emerald-200 text-emerald-900",
  "bg-rose-200 text-rose-900",
  "bg-violet-200 text-violet-900",
  "bg-lime-200 text-lime-900",
  "bg-orange-200 text-orange-900",
  "bg-cyan-200 text-cyan-900",
  "bg-fuchsia-200 text-fuchsia-900",
  "bg-teal-200 text-teal-900",
];

const DIAS_CABECALHO = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

// "2026-12-09" -> "09/12/2026"
const dataBr = (dia) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : "");
const somarDias = (dia, n) => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const diasEntre = (inicio, fim) => Math.round((new Date(`${fim}T12:00:00Z`) - new Date(`${inicio}T12:00:00Z`)) / 86400000) + 1;
const textoPeriodo = (p) => `${p.numero}º período: ${dataBr(p.inicio)} a ${dataBr(p.fim)}`;

export function FeriasPonto() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [calendario, setCalendario] = useState("CONTABIL");
  const [mes, setMes] = useState(mesAtual());
  const [lancando, setLancando] = useState(null); // { usuarioId?, dataInicio? }
  const [recesso, setRecesso] = useState(false);
  const [exportando, setExportando] = useState(false);

  const carregar = useCallback(
    () =>
      api
        .get("/ponto/admin/ferias")
        .then(({ data }) => {
          setDados(data);
          setErro("");
        })
        .catch((e) => setErro(mensagemDeErro(e, "Erro ao carregar as férias"))),
    [],
  );

  useEffect(() => {
    carregar();
  }, [carregar]);

  const corDe = useMemo(() => {
    const mapa = new Map();
    (dados?.funcionarios || []).forEach((f, i) => mapa.set(f.usuario.id, CORES[i % CORES.length]));
    return mapa;
  }, [dados]);
  const nomeDe = useMemo(() => new Map((dados?.funcionarios || []).map((f) => [f.usuario.id, f.usuario.nome])), [dados]);

  // "Já usadas antes do sistema" aparecem só nos cartões do saldo
  const doCalendario = (dados?.lancamentos || []).filter((l) => l.calendario === calendario && l.tipo !== "JA_USADO");

  const marcarJaUsadas = async (usuario, periodos) => {
    const dias = periodos.reduce((t, p) => t + p.saldo, 0);
    const quais = periodos.map((p) => `${dataBr(p.inicio)} – ${dataBr(p.fim)}`).join("\n");
    if (
      !window.confirm(
        `Marcar como já usadas (antes do sistema) as férias de ${usuario.nome}?\n\n${quais}\n\n${dias} dia(s) saem do saldo. Não vai para a contabilidade nem para o ponto. Dá para desfazer.`,
      )
    )
      return;
    try {
      await api.post("/ponto/admin/ferias/ja-usadas", { usuarioId: usuario.id, periodos: periodos.map((p) => p.inicio) });
      carregar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Erro ao marcar as férias"));
    }
  };

  const desfazerJaUsadas = async (usuario, periodo) => {
    const lancamento = (dados?.lancamentos || []).find(
      (l) => l.usuarioId === usuario.id && l.tipo === "JA_USADO" && l.periodoInicio === periodo.inicio,
    );
    if (!lancamento) return;
    if (!window.confirm(`Desfazer o "já usou" de ${usuario.nome} (${dataBr(periodo.inicio)} – ${dataBr(periodo.fim)})? Os ${lancamento.dias} dia(s) voltam para o saldo.`)) return;
    try {
      await api.delete(`/ponto/admin/ferias/${lancamento.id}`);
      carregar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Erro ao desfazer"));
    }
  };

  const remover = async (lancamento) => {
    const quem = nomeDe.get(lancamento.usuarioId) || "";
    const oque = lancamento.tipo === "VENDIDO" ? `${lancamento.dias} dia(s) vendidos` : `${dataBr(lancamento.dataInicio)} a ${dataBr(lancamento.dataFim)}`;
    const temCopia = (dados?.lancamentos || []).some((l) => l.contabilId === lancamento.id);
    const aviso = temCopia ? "\n\nA cópia no calendário informal (ponto) também será removida." : "";
    if (!window.confirm(`Remover as férias de ${quem} (${oque})?${aviso}`)) return;
    try {
      await api.delete(`/ponto/admin/ferias/${lancamento.id}`);
      carregar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Erro ao remover"));
    }
  };

  const removerRecesso = async (grupo) => {
    if (
      !window.confirm(
        `Remover o recesso de ${dataBr(grupo.dataInicio)} a ${dataBr(grupo.dataFim)} de ${grupo.pessoas} funcionário(s)?\n\nOs dias voltam para o saldo de férias e saem também do informal (ponto).`,
      )
    )
      return;
    try {
      await api.delete(`/ponto/admin/ferias/recesso/${grupo.recessoId}`);
      carregar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Erro ao remover o recesso"));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-xl border border-gray-200 bg-white p-1 shadow-sm">
          {Object.entries(CALENDARIOS).map(([chave, c]) => (
            <button
              key={chave}
              type="button"
              onClick={() => setCalendario(chave)}
              className={`rounded-lg px-4 py-2 text-sm font-bold transition ${calendario === chave ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-100"}`}
            >
              {c.rotulo}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {calendario === "CONTABIL" && (
            <button type="button" onClick={() => setExportando(true)} disabled={!dados} className="btn-secondary disabled:opacity-50">
              ⬇️ Exportar para a contabilidade
            </button>
          )}
          <button type="button" onClick={() => setRecesso(true)} disabled={!dados} className="btn-secondary disabled:opacity-50">
            🏢 Recesso da empresa
          </button>
          <button type="button" onClick={() => setLancando({})} disabled={!dados} className="btn-primary disabled:opacity-50">
            + Lançar férias
          </button>
        </div>
      </div>
      <p className="text-sm text-gray-600">{CALENDARIOS[calendario].texto}</p>

      {erro && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{erro}</p>}
      {!dados && !erro && <div className="h-96 animate-pulse rounded-2xl bg-white" />}

      {dados && (
        <>
          <CalendarioMes
            mes={mes}
            aoMudarMes={setMes}
            hoje={dados.hoje}
            lancamentos={doCalendario.filter((l) => l.tipo === "GOZO")}
            corDe={corDe}
            nomeDe={nomeDe}
            aoClicarDia={(dia) => setLancando({ dataInicio: dia })}
          />

          {calendario === "CONTABIL" ? (
            <SaldosContabeis
              funcionarios={dados.funcionarios}
              aoLancar={(usuarioId) => setLancando({ usuarioId })}
              aoMarcarJaUsadas={marcarJaUsadas}
              aoDesfazerJaUsadas={desfazerJaUsadas}
            />
          ) : (
            <ResumoInformal funcionarios={dados.funcionarios} lancamentos={doCalendario} hoje={dados.hoje} />
          )}

          <RecessosLancados lancamentos={dados.lancamentos} aoRemover={removerRecesso} />

          <ListaLancamentos calendario={calendario} lancamentos={doCalendario} funcionarios={dados.funcionarios} nomeDe={nomeDe} aoRemover={remover} />
        </>
      )}

      {lancando && dados && (
        <ModalFerias
          inicial={{ ...lancando, calendario }}
          funcionarios={dados.funcionarios}
          aoFechar={() => setLancando(null)}
          aoSalvar={() => {
            setLancando(null);
            carregar();
          }}
        />
      )}
      {recesso && dados && (
        <ModalRecesso
          funcionarios={dados.funcionarios}
          aoFechar={() => setRecesso(false)}
          aoSalvar={carregar}
        />
      )}
      {exportando && dados && <ModalExportar dados={dados} aoFechar={() => setExportando(false)} />}
    </div>
  );
}

// Mês em grade (segunda primeiro) com quem está de férias em cada dia
function CalendarioMes({ mes, aoMudarMes, hoje, lancamentos, corDe, nomeDe, aoClicarDia }) {
  const primeiro = `${mes}-01`;
  const ultimo = somarDias(`${somarMeses(mes, 1)}-01`, -1);
  const deslocamento = (new Date(`${primeiro}T12:00:00Z`).getUTCDay() + 6) % 7;
  const celulas = [];
  for (let i = 0; i < deslocamento; i += 1) celulas.push(null);
  for (let dia = primeiro; dia <= ultimo; dia = somarDias(dia, 1)) celulas.push(dia);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => aoMudarMes(somarMeses(mes, -1))} className="rounded-lg px-3 py-1.5 font-bold text-gray-600 hover:bg-gray-100" aria-label="Mês anterior">
            ‹
          </button>
          <span className="min-w-44 text-center font-black text-gray-900">{nomeDoMes(mes)}</span>
          <button type="button" onClick={() => aoMudarMes(somarMeses(mes, 1))} className="rounded-lg px-3 py-1.5 font-bold text-gray-600 hover:bg-gray-100" aria-label="Próximo mês">
            ›
          </button>
          {mes !== mesAtual() && (
            <button type="button" onClick={() => aoMudarMes(mesAtual())} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-amber-600 hover:bg-gray-100">
              Hoje
            </button>
          )}
        </div>
        <span className="hidden text-xs text-gray-400 sm:inline">Clique num dia para lançar férias a partir dele</span>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {DIAS_CABECALHO.map((d) => (
          <div key={d} className="pb-1 text-center text-xs font-bold uppercase text-gray-400">
            {d}
          </div>
        ))}
        {celulas.map((dia, i) => {
          if (!dia) return <div key={`vazio-${i}`} />;
          const deFerias = lancamentos.filter((l) => l.dataInicio <= dia && l.dataFim >= dia);
          const domingo = new Date(`${dia}T12:00:00Z`).getUTCDay() === 0;
          return (
            <button
              key={dia}
              type="button"
              onClick={() => aoClicarDia(dia)}
              className={`flex min-h-20 flex-col items-stretch gap-0.5 rounded-lg border p-1 text-left transition hover:border-gray-400 ${
                dia === hoje ? "border-amber-400 bg-amber-50/50" : "border-gray-100"
              }`}
            >
              <span className={`text-xs font-bold ${domingo ? "text-rose-400" : "text-gray-500"}`}>{Number(dia.slice(8))}</span>
              {deFerias.map((l) => (
                <span key={l.id} title={nomeDe.get(l.usuarioId)} className={`truncate rounded px-1 text-[11px] font-semibold leading-4 ${corDe.get(l.usuarioId) || CORES[0]}`}>
                  {(nomeDe.get(l.usuarioId) || "?").split(" ")[0]}
                </span>
              ))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Contábil: admissão e saldo de cada período aquisitivo
function SaldosContabeis({ funcionarios, aoLancar, aoMarcarJaUsadas, aoDesfazerJaUsadas }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-100 px-4 py-3">
        <h3 className="font-black text-gray-900">Saldo de férias por funcionário</h3>
        <p className="text-xs text-gray-500">
          O período aquisitivo conta da admissão. Depois de completar, a empresa tem 12 meses para dar as férias (passou disso, paga em dobro).
          Férias que já foram tiradas antes de usar o sistema: clique em <b>✓ já usou</b> no período (ou em “marcar vencidos como já usados”).
        </p>
      </div>
      <ul className="divide-y divide-gray-100">
        {funcionarios.map(({ usuario, periodos }) => (
          <li key={usuario.id} className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-start">
            <div className="w-56 shrink-0">
              <p className="font-bold text-gray-900">{usuario.nome}</p>
              <p className="mt-0.5 text-xs text-gray-500">
                Admissão {usuario.dataAdmissao ? <b className="text-gray-700">{dataBr(usuario.dataAdmissao)}</b> : "—"} ·{" "}
                <Link to={`/usuarios/${usuario.id}/editar`} className="font-semibold text-amber-600 hover:underline">
                  editar no cadastro
                </Link>
              </p>
            </div>
            <div className="flex flex-1 flex-wrap gap-2">
              {!usuario.dataAdmissao && (
                <p className="text-sm text-amber-700">Informe a data de admissão no cadastro do usuário para calcular as férias.</p>
              )}
              {periodos
                .slice()
                .reverse()
                .map((p) => (
                  <div key={p.inicio} className="min-w-52 rounded-xl border border-gray-200 px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-gray-800">
                        {dataBr(p.inicio)} – {dataBr(p.fim)}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 font-bold ${SITUACAO_PERIODO[p.situacao].classe}`}>{SITUACAO_PERIODO[p.situacao].rotulo}</span>
                    </div>
                    <p className="mt-1 text-gray-600">
                      Saldo <b className="text-gray-900">{p.saldo} dias</b> · tirou {p.gozados} · vendeu {p.vendidos}
                    </p>
                    {p.jaUsados > 0 && (
                      <p className="text-sky-700">
                        ✓ {p.jaUsados} dia(s) já usados antes do sistema ·{" "}
                        <button type="button" onClick={() => aoDesfazerJaUsadas(usuario, p)} className="font-semibold text-gray-500 hover:underline">
                          desfazer
                        </button>
                      </p>
                    )}
                    {p.situacao !== "QUITADO" && (
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-gray-400">Tirar até {dataBr(p.limite)}</p>
                        {p.situacao !== "ADQUIRINDO" && (
                          <button
                            type="button"
                            onClick={() => aoMarcarJaUsadas(usuario, [p])}
                            className="rounded-md bg-sky-50 px-2 py-0.5 font-bold text-sky-700 hover:bg-sky-100"
                            title="Essas férias já foram tiradas antes de usar o sistema"
                          >
                            ✓ já usou
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
            </div>
            {usuario.dataAdmissao && (
              <div className="flex shrink-0 flex-col items-start gap-1.5 lg:items-end">
                <button type="button" onClick={() => aoLancar(usuario.id)} className="text-xs font-semibold text-amber-600 hover:underline">
                  + lançar
                </button>
                {periodos.filter((p) => p.situacao === "VENCIDO").length > 1 && (
                  <button
                    type="button"
                    onClick={() => aoMarcarJaUsadas(usuario, periodos.filter((p) => p.situacao === "VENCIDO"))}
                    className="text-xs font-semibold text-sky-700 hover:underline"
                  >
                    ✓ marcar vencidos como já usados ({periodos.filter((p) => p.situacao === "VENCIDO").length})
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Informal: quantos dias cada um tirou no ano
function ResumoInformal({ funcionarios, lancamentos, hoje }) {
  const ano = hoje.slice(0, 4);
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-100 px-4 py-3">
        <h3 className="font-black text-gray-900">Dias de férias no ponto em {ano}</h3>
      </div>
      <ul className="grid grid-cols-1 divide-y divide-gray-100 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
        {funcionarios.map(({ usuario }) => {
          const dias = lancamentos.filter((l) => l.usuarioId === usuario.id && l.dataInicio?.startsWith(ano)).reduce((t, l) => t + l.dias, 0);
          return (
            <li key={usuario.id} className="flex items-center justify-between px-4 py-2.5">
              <span className="text-gray-800">{usuario.nome}</span>
              <span className={`font-black ${dias ? "text-gray-900" : "text-gray-300"}`}>{dias} dia(s)</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ListaLancamentos({ calendario, lancamentos, funcionarios, nomeDe, aoRemover }) {
  const periodoDe = (l) => funcionarios.find((f) => f.usuario.id === l.usuarioId)?.periodos.find((p) => p.inicio === l.periodoInicio);
  const ordenados = [...lancamentos].sort((a, b) => (b.dataInicio || b.createdAt).localeCompare(a.dataInicio || a.createdAt));
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-100 px-4 py-3">
        <h3 className="font-black text-gray-900">Lançamentos</h3>
      </div>
      {!ordenados.length ? (
        <p className="px-4 py-6 text-center text-sm text-gray-400">Nenhuma férias lançada neste calendário.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-2">Funcionário</th>
                <th className="px-4 py-2">Férias</th>
                <th className="px-4 py-2 text-right">Dias</th>
                {calendario === "CONTABIL" && (
                  <>
                    <th className="px-4 py-2">Período aquisitivo</th>
                    <th className="px-4 py-2">Aviso até</th>
                    <th className="px-4 py-2">Pagar até</th>
                  </>
                )}
                <th className="px-4 py-2">Obs.</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {ordenados.map((l) => {
                const periodo = periodoDe(l);
                return (
                  <tr key={l.id}>
                    <td className="px-4 py-2 font-semibold text-gray-900">{nomeDe.get(l.usuarioId)}</td>
                    <td className="px-4 py-2">
                      {l.tipo === "VENDIDO" ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">💰 Vendeu</span>
                      ) : (
                        <span>
                          {dataBr(l.dataInicio)} a {dataBr(l.dataFim)}
                          <span className="text-xs text-gray-400"> · volta {dataBr(l.retorno)}</span>
                          {l.recessoId ? (
                            <span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">🏢 recesso</span>
                          ) : (
                            l.contabilId && (
                              <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-500">igual à contabilidade</span>
                            )
                          )}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right font-bold">{l.dias}</td>
                    {calendario === "CONTABIL" && (
                      <>
                        <td className="px-4 py-2 text-xs text-gray-600">{periodo ? `${dataBr(periodo.inicio)} – ${dataBr(periodo.fim)}` : dataBr(l.periodoInicio)}</td>
                        <td className="px-4 py-2 text-xs text-gray-600">{dataBr(l.avisoAte)}</td>
                        <td className="px-4 py-2 text-xs text-gray-600">{dataBr(l.pagamentoAte)}</td>
                      </>
                    )}
                    <td className="max-w-48 truncate px-4 py-2 text-xs text-gray-500" title={l.observacao || ""}>
                      {l.observacao}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button type="button" onClick={() => aoRemover(l)} className="text-xs font-semibold text-rose-600 hover:underline">
                        remover
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ModalFerias({ inicial, funcionarios, aoFechar, aoSalvar }) {
  const [form, setForm] = useState({
    usuarioId: inicial.usuarioId || "",
    calendario: inicial.calendario,
    tipo: "GOZO",
    dataInicio: inicial.dataInicio || "",
    dataFim: "",
    dias: 10,
    periodoInicio: "",
    observacao: "",
    copiarInformal: true,
  });
  const [avisos, setAvisos] = useState(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const funcionario = funcionarios.find((f) => f.usuario.id === form.usuarioId);
  const contabil = form.calendario === "CONTABIL";
  const periodos = (funcionario?.periodos || []).filter((p) => p.saldo > 0);
  // Período sugerido: o mais antigo que ainda tem saldo
  const periodoInicio = form.periodoInicio && periodos.some((p) => p.inicio === form.periodoInicio) ? form.periodoInicio : periodos[0]?.inicio || "";
  const periodo = periodos.find((p) => p.inicio === periodoInicio);
  const diasGozo = form.dataInicio && form.dataFim && form.dataFim >= form.dataInicio ? diasEntre(form.dataInicio, form.dataFim) : 0;

  const mudar = (campo) => (e) => {
    setAvisos(null);
    setForm({ ...form, [campo]: e.target.value });
  };

  const salvar = async (confirmar = false) => {
    setErro("");
    if (!form.usuarioId) return setErro("Escolha o funcionário.");
    setSalvando(true);
    try {
      const { data } = await api.post("/ponto/admin/ferias", {
        ...form,
        tipo: contabil ? form.tipo : "GOZO",
        periodoInicio: contabil ? periodoInicio : null,
        dias: Number(form.dias),
        confirmar,
      });
      if (data.precisaConfirmar) setAvisos(data.avisos);
      else aoSalvar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Erro ao salvar"));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal isOpen onClose={aoFechar} title="🏖️ Lançar férias" size="md">
      <div className="space-y-4">
        <div className="flex gap-1 rounded-xl bg-gray-100 p-1">
          {Object.entries(CALENDARIOS).map(([chave, c]) => (
            <button
              key={chave}
              type="button"
              onClick={() => mudar("calendario")({ target: { value: chave } })}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold ${form.calendario === chave ? "bg-white text-gray-900 shadow" : "text-gray-500"}`}
            >
              {c.rotulo}
            </button>
          ))}
        </div>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Funcionário *</span>
          <select value={form.usuarioId} onChange={mudar("usuarioId")} className="input-field">
            <option value="">Escolha...</option>
            {funcionarios.map((f) => (
              <option key={f.usuario.id} value={f.usuario.id}>
                {f.usuario.nome}
              </option>
            ))}
          </select>
        </label>

        {contabil && funcionario && !funcionario.usuario.dataAdmissao && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Informe a data de admissão no cadastro desse usuário antes de lançar férias na contabilidade.</p>
        )}

        {contabil && (
          <div className="flex gap-2">
            {[
              ["GOZO", "🏖️ Tirou férias"],
              ["VENDIDO", "💰 Vendeu dias"],
            ].map(([valor, rotulo]) => (
              <label
                key={valor}
                className={`flex-1 cursor-pointer rounded-xl border-2 px-3 py-2 text-center text-sm font-bold ${form.tipo === valor ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 text-gray-600"}`}
              >
                <input type="radio" name="tipo" value={valor} checked={form.tipo === valor} onChange={mudar("tipo")} className="sr-only" />
                {rotulo}
              </label>
            ))}
          </div>
        )}

        {contabil && funcionario?.usuario.dataAdmissao && (
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">Período aquisitivo *</span>
            {periodos.length ? (
              <select value={periodoInicio} onChange={mudar("periodoInicio")} className="input-field">
                {periodos.map((p) => (
                  <option key={p.inicio} value={p.inicio}>
                    {textoPeriodo(p)} · saldo {p.saldo} dias{p.situacao === "ADQUIRINDO" ? " (ainda adquirindo)" : ""}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-sm text-gray-500">Nenhum período com saldo.</p>
            )}
            {periodo && <span className="mt-1 block text-xs text-gray-500">Tirar até {dataBr(periodo.limite)} · já vendeu {periodo.vendidos} de 10</span>}
          </label>
        )}

        {!contabil || form.tipo === "GOZO" ? (
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">Primeiro dia *</span>
              <input type="date" value={form.dataInicio} onChange={mudar("dataInicio")} className="input-field" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">Último dia *</span>
              <input type="date" value={form.dataFim} min={form.dataInicio || undefined} onChange={mudar("dataFim")} className="input-field" />
            </label>
            {diasGozo > 0 && (
              <p className="col-span-2 text-sm text-gray-600">
                <b>{diasGozo} dia(s) corridos</b> · volta ao trabalho em {dataBr(somarDias(form.dataFim, 1))}
                {contabil && periodo ? ` · sobra ${Math.max(0, periodo.saldo - diasGozo)} dia(s) no período` : ""}
              </p>
            )}
          </div>
        ) : (
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">Quantos dias vendeu *</span>
            <input type="number" min={1} max={10} value={form.dias} onChange={mudar("dias")} className="input-field" />
            <span className="mt-1 block text-xs text-gray-500">Abono pecuniário: no máximo 10 dias (1/3) por período.</span>
          </label>
        )}

        {contabil && form.tipo === "GOZO" && (
          <label className="flex items-start gap-2 rounded-xl bg-gray-50 p-3 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={form.copiarInformal}
              onChange={(e) => setForm({ ...form, copiarInformal: e.target.checked })}
              className="mt-0.5"
            />
            <span>
              <b>Lançar igual no informal (ponto)</b>
              <span className="block text-xs text-gray-500">Sem isso, os dias contam falta no ponto até você lançar no informal.</span>
            </span>
          </label>
        )}

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Observação</span>
          <input type="text" value={form.observacao} onChange={mudar("observacao")} maxLength={255} className="input-field" />
        </label>

        {avisos && (
          <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-black">Confira antes de salvar:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
        )}
        {erro && <p className="text-sm font-semibold text-rose-600">{erro}</p>}

        <div className="flex justify-end gap-2 border-t pt-4">
          <button type="button" onClick={aoFechar} disabled={salvando} className="btn-secondary">
            Cancelar
          </button>
          {avisos ? (
            <button type="button" onClick={() => salvar(true)} disabled={salvando} className="rounded-lg bg-amber-500 px-4 py-2 font-bold text-white disabled:opacity-50">
              {salvando ? "Salvando..." : "Salvar mesmo assim"}
            </button>
          ) : (
            <button type="button" onClick={() => salvar(false)} disabled={salvando} className="btn-primary disabled:opacity-50">
              {salvando ? "Salvando..." : "Salvar"}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

// Exporta as férias contábeis (planilha ou PDF) com tudo que a contabilidade
// precisa: período aquisitivo, prazo, datas, aviso, pagamento e saldo
function ModalExportar({ dados, aoFechar }) {
  const anos = [...new Set(dados.lancamentos.filter((l) => l.calendario === "CONTABIL" && l.tipo !== "JA_USADO").map((l) => (l.dataInicio || l.createdAt).slice(0, 4)))].sort().reverse();
  const [ano, setAno] = useState(anos[0] || dados.hoje.slice(0, 4));

  const montar = () => {
    const nome = new Map(dados.funcionarios.map((f) => [f.usuario.id, f]));
    const cabecalho = [
      "Funcionário",
      "Admissão",
      "Período aquisitivo",
      "Tirar até",
      "Tipo",
      "Início",
      "Fim",
      "Dias",
      "Retorno",
      "Aviso até",
      "Pagamento até",
      "Saldo do período",
      "Observação",
    ];
    const linhas = dados.lancamentos
      .filter((l) => l.calendario === "CONTABIL" && l.tipo !== "JA_USADO" && (ano === "todos" || (l.dataInicio || l.createdAt).startsWith(ano)))
      .map((l) => {
        const f = nome.get(l.usuarioId);
        const p = f?.periodos.find((x) => x.inicio === l.periodoInicio);
        return {
          ordem: `${f?.usuario.nome}|${l.periodoInicio}|${l.dataInicio || "9"}`,
          linha: [
            f?.usuario.nome || "",
            dataBr(f?.usuario.dataAdmissao),
            p ? `${dataBr(p.inicio)} a ${dataBr(p.fim)}` : dataBr(l.periodoInicio),
            p ? dataBr(p.limite) : "",
            l.tipo === "VENDIDO" ? "Abono pecuniário (vendeu)" : "Férias",
            dataBr(l.dataInicio),
            dataBr(l.dataFim),
            l.dias,
            dataBr(l.retorno),
            dataBr(l.avisoAte),
            dataBr(l.pagamentoAte),
            p ? p.saldo : "",
            l.observacao || "",
          ],
        };
      })
      .sort((a, b) => a.ordem.localeCompare(b.ordem))
      .map((x) => x.linha);
    return { cabecalho, linhas };
  };

  const resumoSaldos = () =>
    dados.funcionarios
      .filter((f) => f.usuario.dataAdmissao)
      .flatMap((f) =>
        f.periodos
          .filter((p) => p.situacao === "DISPONIVEL" || p.situacao === "VENCIDO")
          .map((p) => [f.usuario.nome, `${dataBr(p.inicio)} a ${dataBr(p.fim)}`, `${p.saldo} dias`, `até ${dataBr(p.limite)}`, SITUACAO_PERIODO[p.situacao].rotulo]),
      );

  const titulo = `Férias - contabilidade${ano === "todos" ? "" : ` ${ano}`}`;

  const planilha = () => {
    const { cabecalho, linhas } = montar();
    const saldos = resumoSaldos();
    baixarCsv(`ferias-contabilidade-${ano}.csv`, [
      cabecalho,
      ...linhas,
      [],
      ["Saldos em aberto"],
      ["Funcionário", "Período aquisitivo", "Saldo", "Prazo", "Situação"],
      ...saldos,
    ]);
  };

  const pdf = () => {
    const { cabecalho, linhas } = montar();
    imprimirPdf({
      titulo,
      subtitulo: "Férias e abonos lançados no calendário da contabilidade",
      cabecalho,
      linhas,
      colunasNumericas: [7, 11],
      resumo: resumoSaldos().map(([quem, periodo, saldo, prazo]) => [`${quem} (${periodo})`, `${saldo} · ${prazo}`]),
    });
  };

  return (
    <Modal isOpen onClose={aoFechar} title="⬇️ Exportar para a contabilidade" size="sm">
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Ano</span>
          <select value={ano} onChange={(e) => setAno(e.target.value)} className="input-field">
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
            {!anos.includes(dados.hoje.slice(0, 4)) && <option value={dados.hoje.slice(0, 4)}>{dados.hoje.slice(0, 4)}</option>}
            <option value="todos">Todos</option>
          </select>
        </label>
        <p className="text-xs text-gray-500">
          Vai com: período aquisitivo, prazo para tirar, início, fim, dias, retorno, data do aviso (30 dias antes), data do pagamento (2 dias antes), dias
          vendidos e os saldos em aberto. O calendário informal não entra.
        </p>
        <div className="flex justify-end gap-2 border-t pt-4">
          <button type="button" onClick={pdf} className="btn-secondary">
            PDF
          </button>
          <button type="button" onClick={planilha} className="btn-primary">
            Planilha (Excel)
          </button>
        </div>
      </div>
    </Modal>
  );
}

// Recessos já lançados (um por recessoId), com remover de todo mundo
function RecessosLancados({ lancamentos, aoRemover }) {
  const grupos = new Map();
  for (const l of lancamentos) {
    if (!l.recessoId || l.calendario !== "CONTABIL") continue;
    const g = grupos.get(l.recessoId) || { recessoId: l.recessoId, dataInicio: l.dataInicio, dataFim: l.dataFim, dias: l.dias, observacao: l.observacao, pessoas: 0 };
    g.pessoas += 1;
    grupos.set(l.recessoId, g);
  }
  const lista = [...grupos.values()].sort((a, b) => b.dataInicio.localeCompare(a.dataInicio));
  if (!lista.length) return null;
  return (
    <div className="overflow-hidden rounded-2xl border border-indigo-200 bg-indigo-50/40 shadow-sm">
      <div className="border-b border-indigo-100 px-4 py-3">
        <h3 className="font-black text-gray-900">🏢 Recessos da empresa</h3>
      </div>
      <ul className="divide-y divide-indigo-100">
        {lista.map((g) => (
          <li key={g.recessoId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
            <span>
              <b>
                {dataBr(g.dataInicio)} a {dataBr(g.dataFim)}
              </b>{" "}
              · {g.dias} dia(s) · {g.pessoas} funcionário(s)
              {g.observacao ? <span className="text-gray-500"> · {g.observacao}</span> : null}
            </span>
            <button type="button" onClick={() => aoRemover(g)} className="text-xs font-semibold text-rose-600 hover:underline">
              remover de todos
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Recesso da empresa: os mesmos dias para todos, descontando das férias
// contábeis de cada um (e já lança igual no informal, para o ponto)
function ModalRecesso({ funcionarios, aoFechar, aoSalvar }) {
  const [form, setForm] = useState({ dataInicio: "", dataFim: "", observacao: "Recesso da empresa" });
  const [marcados, setMarcados] = useState(() => new Set(funcionarios.filter((f) => f.usuario.dataAdmissao).map((f) => f.usuario.id)));
  const [resultado, setResultado] = useState(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const dias = form.dataInicio && form.dataFim && form.dataFim >= form.dataInicio ? diasEntre(form.dataInicio, form.dataFim) : 0;
  const alternar = (id) =>
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  const salvar = async () => {
    setErro("");
    if (!form.dataInicio || !form.dataFim) return setErro("Informe o primeiro e o último dia.");
    if (!marcados.size) return setErro("Marque pelo menos um funcionário.");
    setSalvando(true);
    try {
      const { data } = await api.post("/ponto/admin/ferias/recesso", { ...form, usuarioIds: [...marcados] });
      setResultado(data);
      aoSalvar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Erro ao lançar o recesso"));
      if (e?.response?.data?.pulados) setResultado({ criados: [], pulados: e.response.data.pulados });
    } finally {
      setSalvando(false);
    }
  };

  if (resultado) {
    return (
      <Modal isOpen onClose={aoFechar} title="🏢 Recesso da empresa" size="md">
        <div className="space-y-4 text-sm">
          {resultado.criados.length > 0 && (
            <div className="rounded-xl bg-emerald-50 p-3 text-emerald-900">
              <p className="font-black">
                Lançado para {resultado.criados.length} funcionário(s) · {resultado.dias} dia(s) descontados de cada um
              </p>
              <ul className="mt-1 space-y-1">
                {resultado.criados.map((c) => (
                  <li key={c.nome}>
                    <b>{c.nome}</b>
                    {c.avisos?.length ? <span className="block text-xs text-amber-800">⚠️ {c.avisos.join(" ")}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {resultado.pulados.length > 0 && (
            <div className="rounded-xl bg-amber-50 p-3 text-amber-900">
              <p className="font-black">Ficaram de fora:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {resultado.pulados.map((p) => (
                  <li key={p.nome}>
                    <b>{p.nome}</b>: {p.motivo}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {erro && <p className="font-semibold text-rose-600">{erro}</p>}
          <div className="flex justify-end border-t pt-4">
            <button type="button" onClick={aoFechar} className="btn-primary">
              Fechar
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal isOpen onClose={aoFechar} title="🏢 Recesso da empresa" size="md">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          Os dias do recesso são descontados das férias de cada funcionário marcado (do período mais antigo com saldo) e já entram no informal, então não
          contam falta no ponto.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">Primeiro dia *</span>
            <input type="date" value={form.dataInicio} onChange={(e) => setForm({ ...form, dataInicio: e.target.value })} className="input-field" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">Último dia *</span>
            <input
              type="date"
              value={form.dataFim}
              min={form.dataInicio || undefined}
              onChange={(e) => setForm({ ...form, dataFim: e.target.value })}
              className="input-field"
            />
          </label>
          {dias > 0 && (
            <p className="col-span-2 text-sm text-gray-600">
              <b>{dias} dia(s) corridos</b> descontados de cada um · volta em {dataBr(somarDias(form.dataFim, 1))}
            </p>
          )}
        </div>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Descrição</span>
          <input
            type="text"
            value={form.observacao}
            onChange={(e) => setForm({ ...form, observacao: e.target.value })}
            maxLength={255}
            className="input-field"
          />
        </label>
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-sm font-medium text-gray-700">Funcionários</span>
            <span className="text-xs text-gray-500">{marcados.size} marcado(s)</span>
          </div>
          <ul className="max-h-56 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200">
            {funcionarios.map(({ usuario, periodos }) => {
              const semAdmissao = !usuario.dataAdmissao;
              const saldo = periodos.reduce((t, p) => Math.max(t, p.saldo), 0);
              return (
                <li key={usuario.id}>
                  <label className={`flex items-center justify-between gap-2 px-3 py-2 text-sm ${semAdmissao ? "text-gray-400" : "cursor-pointer"}`}>
                    <span className="flex items-center gap-2">
                      <input type="checkbox" disabled={semAdmissao} checked={marcados.has(usuario.id)} onChange={() => alternar(usuario.id)} />
                      {usuario.nome}
                    </span>
                    <span className="text-xs">{semAdmissao ? "sem admissão no cadastro" : `saldo até ${saldo} dias`}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
        {erro && <p className="text-sm font-semibold text-rose-600">{erro}</p>}
        <div className="flex justify-end gap-2 border-t pt-4">
          <button type="button" onClick={aoFechar} disabled={salvando} className="btn-secondary">
            Cancelar
          </button>
          <button type="button" onClick={salvar} disabled={salvando} className="btn-primary disabled:opacity-50">
            {salvando ? "Lançando..." : "Lançar recesso"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
