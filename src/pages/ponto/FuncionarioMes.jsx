import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../../services/api";
import {
  DIAS_SEMANA,
  ORDEM_TIPOS,
  SITUACAO_DIA,
  TIPOS_BATIDA,
  baixarCsv,
  imprimirPdf,
  formatarDataHora,
  formatarDia,
  formatarDistancia,
  temDistancia,
  textoDistancia,
  formatarHora,
  formatarMinutos,
  linkDoMapa,
  mensagemDeErro,
  nomeDoMes,
  formatarReais,
} from "../../utils/ponto";
import { SeletorMes } from "./SeletorMes";
import { ModalBatida } from "./ModalBatida";

const textoPagamento = (d) =>
  d.diaria ? "Diária" : d.extraMinutos ? `Extra ${formatarMinutos(d.extraMinutos)} a ${d.extraPercentual}%` : "";
const valorDoDia = (d) => (d.diaria ? d.valorDiaria : 0) + (d.valorExtra || 0) + (d.valorAlmoco || 0);

const PROBLEMAS = new Set(["FALTA", "INCOMPLETO"]);
const temProblema = (d) => PROBLEMAS.has(d.situacao) || d.atrasoMinutos > 0 || d.foraDoLocal > 0 || d.avisos.length > 0;

const resumoDias = (dias) => {
  const nomes = [...dias].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DIAS_SEMANA[d]);
  if (nomes.length === 7) return "todos os dias";
  if (nomes.join() === "Seg,Ter,Qua,Qui,Sex,Sáb") return "Seg a Sáb";
  if (nomes.join() === "Seg,Ter,Qua,Qui,Sex") return "Seg a Sex";
  return nomes.join(", ");
};

// Espelho do mês de um funcionário: dia a dia, com tudo clicável para
// corrigir, e o histórico (longe da loja, ajustes e removidas) embaixo
export function FuncionarioMes({ usuarioId, mes, aoMudarMes, aoVoltar, aoEditar }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [soProblemas, setSoProblemas] = useState(false);
  const [modal, setModal] = useState(null); // { batida } ou { dia, tipo }

  // O pai troca a `key` quando muda funcionário/mês, então começa vazio
  const carregar = useCallback(
    () =>
      api
        .get(`/ponto/admin/funcionarios/${usuarioId}`, { params: { mes } })
        .then(({ data }) => {
          setDados(data);
          setErro("");
        })
        .catch((e) => setErro(mensagemDeErro(e, "Erro ao carregar o funcionário"))),
    [usuarioId, mes],
  );

  useEffect(() => {
    carregar();
  }, [carregar]);

  const dias = useMemo(() => (dados?.dias || []).filter((d) => d.situacao !== "FUTURO"), [dados]);
  const visiveis = soProblemas ? dias.filter(temProblema) : dias;
  const todasBatidas = useMemo(() => dias.flatMap((d) => d.batidas), [dias]);
  const longe = todasBatidas.filter((b) => b.foraDoLocal);
  const ajustes = todasBatidas.filter((b) => b.origem === "AJUSTE");

  if (erro && !dados) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={aoVoltar} className="text-gray-600 hover:text-gray-900">← Voltar</button>
        <p className="rounded-xl bg-rose-50 p-4 text-rose-700">{erro}</p>
      </div>
    );
  }
  if (!dados) return <div className="h-60 animate-pulse rounded-2xl bg-white" />;

  const { usuario, totais: t } = dados;
  const progresso = t.previstoMesMinutos ? Math.min(100, (t.trabalhadoMinutos / t.previstoMesMinutos) * 100) : 0;

  const exportarPdf = () => {
    imprimirPdf({
      titulo: `Ponto - ${usuario.nome} - ${nomeDoMes(mes)}`,
      subtitulo: usuario.horarioEntrada && usuario.horarioSaida
        ? `${usuario.horarioEntrada} às ${usuario.horarioSaida} · almoço ${formatarMinutos(usuario.almocoMinutos)}`
        : `${formatarMinutos(usuario.jornadaDiariaMinutos)} por dia · almoço ${formatarMinutos(usuario.almocoMinutos)}`,
      cabecalho: ["Dia", "Semana", "Entrada", "Saída almoço", "Volta almoço", "Saída", "Trabalhado", "Saldo", "Pagamento", "Valor", "Situação", "Observações"],
      colunasNumericas: [6, 7, 9],
      linhas: dias.map((d) => [
        formatarDia(d.dia),
        DIAS_SEMANA[d.diaDaSemana],
        ...ORDEM_TIPOS.map((tipo) =>
          d.batidas
            .filter((b) => b.tipo === tipo)
            .map((b) => `${formatarHora(b.dataHora)}${textoDistancia(b)}`)
            .join(" / "),
        ),
        d.batidas.length ? formatarMinutos(d.trabalhadoMinutos) : "",
        d.saldoMinutos === null ? "" : formatarMinutos(d.saldoMinutos, { sinal: true }),
        textoPagamento(d),
        valorDoDia(d) ? formatarReais(valorDoDia(d)) : "",
        SITUACAO_DIA[d.situacao]?.rotulo || d.situacao,
        d.avisos.join("; "),
      ]),
      resumo: [
        ["Trabalhado", formatarMinutos(t.trabalhadoMinutos)],
        ["Saldo do mês", formatarMinutos(t.saldoMinutos, { sinal: true })],
        ["Faltas", String(t.faltas)],
        ["Horas extras", formatarReais(t.valorExtras)],
        ["Diárias", formatarReais(t.valorDiarias)],
        ["Almoço", formatarReais(t.valorAlmocos)],
        ["Total a pagar", formatarReais(t.valorTotal)],
      ],
    });
  };

  const exportar = () => {
    baixarCsv(`ponto-${usuario.nome.replace(/\s+/g, "-").toLowerCase()}-${mes}.csv`, [
      ["Dia", "Semana", "Entrada", "Saída almoço", "Volta almoço", "Saída", "Trabalhado", "Saldo", "Pagamento", "Valor (R$)", "Situação", "Observações"],
      ...dias.map((d) => [
        formatarDia(d.dia),
        DIAS_SEMANA[d.diaDaSemana],
        ...ORDEM_TIPOS.map((tipo) =>
          d.batidas
            .filter((b) => b.tipo === tipo)
            .map((b) => `${formatarHora(b.dataHora)}${textoDistancia(b)}`)
            .join(" / "),
        ),
        d.batidas.length ? formatarMinutos(d.trabalhadoMinutos) : "",
        d.saldoMinutos === null ? "" : formatarMinutos(d.saldoMinutos, { sinal: true }),
        textoPagamento(d),
        valorDoDia(d) ? valorDoDia(d).toFixed(2).replace(".", ",") : "",
        SITUACAO_DIA[d.situacao]?.rotulo || d.situacao,
        d.avisos.join("; "),
      ]),
      [],
      ["Total trabalhado", formatarMinutos(t.trabalhadoMinutos)],
      ["Saldo do mês", formatarMinutos(t.saldoMinutos, { sinal: true })],
      ["Faltas", t.faltas],
      ["Horas extras (R$)", t.valorExtras.toFixed(2).replace(".", ",")],
      ["Diárias (R$)", t.valorDiarias.toFixed(2).replace(".", ",")],
      ["Almoço (R$)", t.valorAlmocos.toFixed(2).replace(".", ",")],
      ["Total a pagar (R$)", t.valorTotal.toFixed(2).replace(".", ",")],
    ]);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <button type="button" onClick={aoVoltar} className="mb-2 text-sm text-gray-500 hover:text-gray-900">
            ← Voltar
          </button>
          <h2 className="text-3xl font-black text-gray-900">{usuario.nome}</h2>
          <p className="mt-1 text-sm text-gray-600">
            {usuario.horarioEntrada && usuario.horarioSaida
              ? `${usuario.horarioEntrada} às ${usuario.horarioSaida} (${formatarMinutos(usuario.jornadaDiariaMinutos)})`
              : `${formatarMinutos(usuario.jornadaDiariaMinutos)} por dia${usuario.horarioEntrada ? ` · entrada ${usuario.horarioEntrada}` : ""}`}
            {" "}· almoço {formatarMinutos(usuario.almocoMinutos)} · {resumoDias(usuario.diasTrabalho || [])}
            <button type="button" onClick={() => aoEditar(usuario.id)} className="ml-2 font-semibold text-amber-600 hover:underline">
              editar jornada e pagamento
            </button>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SeletorMes mes={mes} aoMudar={aoMudarMes} />
          <button type="button" onClick={exportar} className="btn-outline text-sm">
            ⬇️ Planilha
          </button>
          <button type="button" onClick={exportarPdf} className="btn-outline text-sm">
            📄 PDF
          </button>
        </div>
      </div>

      {/* Totais */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <div className="col-span-2 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-500">Horas em {nomeDoMes(mes).split(" ")[0].toLowerCase()}</p>
          <p className="mt-1 text-3xl font-black text-gray-900">
            {formatarMinutos(t.trabalhadoMinutos)}
            <span className="text-base font-semibold text-gray-400"> / {formatarMinutos(t.previstoMesMinutos)}</span>
          </p>
          <div className="mt-2 h-2 w-full rounded-full bg-gray-100">
            <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${progresso}%` }} />
          </div>
        </div>
        <Total
          rotulo="Saldo"
          valor={formatarMinutos(t.saldoMinutos, { sinal: true })}
          cor={t.saldoMinutos > 0 ? "text-emerald-600" : t.saldoMinutos < 0 ? "text-rose-600" : "text-gray-900"}
          sub={`+${formatarMinutos(t.extraMinutos)} extra · -${formatarMinutos(t.debitoMinutos)}`}
        />
        <Total
          rotulo="Faltas"
          valor={t.faltas}
          alerta={t.faltas > 0 || t.pendencias > 0}
          sub={t.pendencias ? `+ ${t.pendencias} dia(s) sem saída` : null}
        />
        <Total rotulo="Atrasos" valor={t.atrasos} alerta={t.atrasos > 0} sub={t.atrasoMinutos ? `${formatarMinutos(t.atrasoMinutos)} no total` : null} />
        <Total rotulo="Longe da loja" valor={t.foraDoLocal} alerta={t.foraDoLocal > 0} sub={t.foraDoLocal ? "veja os motivos abaixo" : null} />
      </div>

      {/* A pagar no mês */}
      <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase text-gray-500">💵 A pagar além do salário</p>
            <p className="text-3xl font-black text-emerald-700">{formatarReais(t.valorTotal)}</p>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div>
              <p className="text-gray-500">Horas extras</p>
              <p className="font-bold text-gray-900">{formatarReais(t.valorExtras)}</p>
              {dados.valores?.valorHora > 0 && (
                <p className="text-xs text-gray-400">
                  hora {formatarReais(dados.valores.valorHora)} ({formatarReais(dados.valores.salario)} ÷ {dados.valores.horasMes}h)
                </p>
              )}
              <p className="text-xs text-gray-500">
                {Object.entries(t.extrasPorPercentual || {})
                  .sort(([a], [b]) => Number(a) - Number(b))
                  .map(([p, m]) => `${formatarMinutos(m)} a ${p}%`)
                  .join(" · ") || "nenhuma"}
              </p>
            </div>
            <div>
              <p className="text-gray-500">Diárias</p>
              <p className="font-bold text-gray-900">{formatarReais(t.valorDiarias)}</p>
              <p className="text-xs text-gray-500">{t.diarias} dia(s)</p>
            </div>
            <div>
              <p className="text-gray-500">Almoço</p>
              <p className="font-bold text-gray-900">{formatarReais(t.valorAlmocos)}</p>
              <p className="text-xs text-gray-500">
                {t.diasTrabalhados} dia(s) × {formatarReais(dados.valores?.valorAlmoco)}
              </p>
            </div>
          </div>
        </div>
        {!dados.valores?.valorHora && t.extraMinutos > 0 && (
          <p className="mt-2 text-xs font-semibold text-amber-700">
            Salário não cadastrado: as horas extras aparecem, mas sem valor em R$.{" "}
            <button type="button" onClick={() => aoEditar(usuario.id)} className="underline">
              Cadastrar
            </button>
          </p>
        )}
      </div>

      {/* Dia a dia */}
      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
          <p className="text-sm text-gray-500">Clique num horário para ver onde foi batido ou corrigir. Use o <b>+</b> para lançar uma batida esquecida.</p>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-700">
            <input type="checkbox" checked={soProblemas} onChange={(e) => setSoProblemas(e.target.checked)} className="h-4 w-4 rounded" />
            Só dias com problema
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-3 py-2 text-left">Dia</th>
                {ORDEM_TIPOS.map((tipo) => (
                  <th key={tipo} className="px-2 py-2 text-left">
                    {TIPOS_BATIDA[tipo].icone} {TIPOS_BATIDA[tipo].curto}
                  </th>
                ))}
                <th className="px-3 py-2 text-right">Trabalhado</th>
                <th className="px-3 py-2 text-right">Saldo</th>
                <th className="px-3 py-2 text-left">Pagamento</th>
                <th className="px-3 py-2 text-left">Observações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visiveis.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-gray-500">
                    {soProblemas ? "Nenhum problema neste mês 🎉" : "Nenhum dia neste mês."}
                  </td>
                </tr>
              )}
              {visiveis.map((d) => (
                <LinhaDia key={d.dia} dia={d} aoAbrirBatida={(batida) => setModal({ batida })} aoLancar={(tipo) => setModal({ dia: d.dia, tipo })} />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Longe da loja */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <h3 className="text-lg font-black text-gray-900">📍 Batidas longe da loja</h3>
        {longe.length === 0 ? (
          <p className="mt-2 text-sm text-gray-500">Todas as batidas do mês foram na loja.</p>
        ) : (
          <ul className="mt-3 divide-y divide-gray-100">
            {longe.map((b) => (
              <li key={b.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                <div>
                  <p className="font-bold text-rose-700">
                    {formatarDataHora(b.dataHora)} · {TIPOS_BATIDA[b.tipo]?.rotulo} · a {formatarDistancia(b.distanciaMetros)}
                    {b.local ? ` de ${b.local.nome}` : ""}
                  </p>
                  <p className="text-sm text-gray-700">
                    <span className="text-gray-500">Motivo:</span> {b.justificativa || "—"}
                  </p>
                </div>
                {b.latitude !== null && (
                  <a href={linkDoMapa(b.latitude, b.longitude)} target="_blank" rel="noreferrer" className="text-sm font-semibold text-amber-600 hover:underline">
                    Ver no mapa ↗
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Histórico de alterações */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <h3 className="text-lg font-black text-gray-900">✏️ Alterações feitas pela gestão</h3>
        {ajustes.length === 0 && dados.removidas.length === 0 ? (
          <p className="mt-2 text-sm text-gray-500">Nenhuma batida foi lançada, corrigida ou removida neste mês.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {ajustes.map((b) => (
              <li key={b.id} className="rounded-lg bg-sky-50 px-3 py-2 text-sky-900">
                <b>Lançada</b> {TIPOS_BATIDA[b.tipo]?.rotulo} {formatarDataHora(b.dataHora)} por {b.criadoPor?.nome || "admin"} · “{b.motivoAjuste}”
              </li>
            ))}
            {dados.removidas.map((b) => (
              <li key={b.id} className="rounded-lg bg-gray-50 px-3 py-2 text-gray-700">
                <b>Removida</b> <span className="line-through">{TIPOS_BATIDA[b.tipo]?.rotulo} {formatarDataHora(b.dataHora)}</span> por{" "}
                {b.removidaPor?.nome || "admin"} em {formatarDataHora(b.removidaEm)} · “{b.motivoRemocao}”
              </li>
            ))}
          </ul>
        )}
      </section>

      {modal && (
        <ModalBatida
          usuarioId={usuario.id}
          batida={modal.batida}
          dia={modal.dia}
          tipo={modal.tipo}
          aoFechar={() => setModal(null)}
          aoSalvar={() => {
            setModal(null);
            carregar();
          }}
        />
      )}
    </div>
  );
}

function Total({ rotulo, valor, sub, cor, alerta }) {
  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${alerta ? "border-rose-200 bg-rose-50" : "border-gray-200 bg-white"}`}>
      <p className="text-xs font-bold uppercase text-gray-500">{rotulo}</p>
      <p className={`mt-1 text-3xl font-black ${cor || (alerta ? "text-rose-600" : "text-gray-900")}`}>{valor}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

const FUNDO_LINHA = {
  FALTA: "bg-rose-50/70",
  INCOMPLETO: "bg-orange-50/70",
  EM_ANDAMENTO: "bg-sky-50/70",
  FOLGA: "bg-gray-50/60 text-gray-400",
  FERIADO: "bg-purple-50/60",
  SEM_CADASTRO: "bg-gray-50/60 text-gray-400",
};

function LinhaDia({ dia: d, aoAbrirBatida, aoLancar }) {
  const situacao = SITUACAO_DIA[d.situacao];
  const podeLancar = d.situacao !== "SEM_CADASTRO";
  return (
    <tr className={`align-top ${FUNDO_LINHA[d.situacao] || ""}`}>
      <td className="whitespace-nowrap px-3 py-2.5">
        <p className="font-bold text-gray-900">
          {formatarDia(d.dia)} <span className="font-normal text-gray-500">{DIAS_SEMANA[d.diaDaSemana]}</span>
        </p>
        {situacao?.rotulo && <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${situacao.classe}`}>{situacao.rotulo}</span>}
        {d.feriadoNome && <p className="mt-0.5 text-[11px] font-semibold text-purple-700">🎉 {d.feriadoNome}</p>}
      </td>
      {ORDEM_TIPOS.map((tipo) => {
        const doTipo = d.batidas.filter((b) => b.tipo === tipo);
        return (
          <td key={tipo} className="whitespace-nowrap px-2 py-2.5">
            <div className="flex flex-col items-start gap-1">
              {doTipo.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => aoAbrirBatida(b)}
                  title={
                    b.foraDoLocal
                      ? `Longe da loja (${formatarDistancia(b.distanciaMetros)}${b.local ? ` de ${b.local.nome}` : ""}): ${b.justificativa || ""}`
                      : temDistancia(b)
                        ? `Na loja ${b.local?.nome || ""} (${formatarDistancia(b.distanciaMetros)})`
                        : b.origem === "AJUSTE"
                          ? "Lançado pelo gestor"
                          : "Sem loja cadastrada para comparar"
                  }
                  className={`rounded-lg px-2 py-1 text-sm font-bold tabular-nums transition hover:ring-2 hover:ring-gray-300 ${
                    b.foraDoLocal
                      ? "bg-rose-600 text-white"
                      : b.origem === "AJUSTE"
                        ? "bg-sky-100 text-sky-800"
                        : "bg-white text-gray-800 border border-gray-200"
                  }`}
                >
                  {formatarHora(b.dataHora)}
                  {b.origem === "AJUSTE" && " ✏️"}
                  {temDistancia(b) ? (
                    <span className={`block text-[10px] font-semibold ${b.foraDoLocal ? "" : "text-emerald-700"}`}>
                      📍 {formatarDistancia(b.distanciaMetros)}
                    </span>
                  ) : (
                    b.origem !== "AJUSTE" && <span className="block text-[10px] font-normal text-gray-400">📍 sem loja</span>
                  )}
                </button>
              ))}
              {doTipo.length === 0 && podeLancar && (
                <button
                  type="button"
                  onClick={() => aoLancar(tipo)}
                  title={`Lançar ${TIPOS_BATIDA[tipo].rotulo.toLowerCase()}`}
                  className="rounded-lg border border-dashed border-gray-300 px-2.5 py-0.5 text-gray-300 hover:border-gray-500 hover:text-gray-600"
                >
                  +
                </button>
              )}
            </div>
          </td>
        );
      })}
      <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-gray-800 tabular-nums">
        {d.batidas.length ? formatarMinutos(d.trabalhadoMinutos) : ""}
        {d.batidas.length > 0 && d.almocoMinutos > 0 && <p className="text-[11px] font-normal text-gray-400">almoço {formatarMinutos(d.almocoMinutos)}</p>}
      </td>
      <td
        className={`whitespace-nowrap px-3 py-2.5 text-right font-black tabular-nums ${
          d.saldoMinutos > 0 ? "text-emerald-600" : d.saldoMinutos < 0 ? "text-rose-600" : "text-gray-300"
        }`}
      >
        {d.saldoMinutos === null ? "" : d.saldoMinutos === 0 ? (d.situacao === "COMPLETO" ? "0h00" : "") : formatarMinutos(d.saldoMinutos, { sinal: true })}
      </td>
      <td className="whitespace-nowrap px-3 py-2.5">
        {d.diaria ? (
          <span className="rounded-lg bg-sky-100 px-2 py-1 text-xs font-bold text-sky-800">Diária {formatarReais(d.valorDiaria)}</span>
        ) : d.extraMinutos ? (
          <span className="rounded-lg bg-emerald-100 px-2 py-1 text-xs font-bold text-emerald-800">
            Extra {d.extraPercentual}%{d.valorExtra ? ` · ${formatarReais(d.valorExtra)}` : ""}
          </span>
        ) : null}
        {d.valorAlmoco > 0 && <p className="mt-1 text-[11px] text-gray-400">almoço {formatarReais(d.valorAlmoco)}</p>}
      </td>
      <td className="px-3 py-2.5">
        {d.avisos.map((aviso) => (
          <p key={aviso} className="text-xs font-semibold text-rose-600">
            {aviso}
          </p>
        ))}
      </td>
    </tr>
  );
}
