import { useCallback, useEffect, useState } from "react";
import api from "../../services/api";
import { Modal } from "../../components/UIComponents";
import {
  CATEGORIAS_PAGAMENTO,
  DIAS_SEMANA,
  JORNADA_PADRAO,
  calcularJornada,
  descreverRegra,
  formatarMinutos,
  formatarReais,
  horaParaMinutos,
  valorDaHora,
  mensagemDeErro,
  minutosParaHora,
} from "../../utils/ponto";
import { JornadaPonto } from "../usuarios/JornadaPonto";
import { RegrasPagamento } from "./RegrasPagamento";

const CAMPOS_VALORES = [
  { chave: "valorDiaria", rotulo: "Diária", dica: "Quando o dia é pago como diária" },
  { chave: "valorAlmoco", rotulo: "Almoço", dica: "Por dia trabalhado" },
];

// Valores digitados como texto (vazio = padrão no modo funcionário)
const paraTexto = (valores) =>
  Object.fromEntries(CAMPOS_VALORES.map((c) => [c.chave, valores?.[c.chave] === undefined || valores?.[c.chave] === null ? "" : String(valores[c.chave])]));

const qtdExcecoes = (excecoes) => Object.keys(excecoes?.regras || {}).length + Object.keys(excecoes?.valores || {}).length;

// Aba "Pagamento": o padrão da empresa vale para todos; cada funcionário
// pode ter exceções (só o que for diferente) e a jornada editada aqui mesmo.
export function PagamentoPonto({ editarId, aoAbrirEditor, aoFecharEditor }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(
    () =>
      api
        .get("/ponto/admin/pagamento")
        .then(({ data }) => {
          setDados(data);
          setErro("");
        })
        .catch((e) => setErro(mensagemDeErro(e, "Erro ao carregar o pagamento"))),
    [],
  );

  useEffect(() => {
    carregar();
  }, [carregar]);

  if (erro && !dados) return <p className="rounded-xl bg-rose-50 p-4 text-rose-700">{erro}</p>;
  if (!dados) return <div className="h-60 animate-pulse rounded-2xl bg-white" />;

  const editando = editarId ? dados.funcionarios.find((f) => f.usuario.id === editarId) : null;

  return (
    <div className="space-y-6">
      <PadraoEmpresa geral={dados.geral} totalExcecoes={dados.funcionarios.filter((f) => qtdExcecoes(f.excecoes)).length} aoSalvar={carregar} />

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <h3 className="text-lg font-black text-gray-900">👥 Por funcionário</h3>
        <p className="mb-4 text-sm text-gray-500">
          Quem está “Segue o padrão” usa as regras acima. Clique em <b>Editar</b> para mudar horário, dias, almoço e o que for diferente só para essa pessoa.
        </p>
        {dados.funcionarios.length === 0 ? (
          <p className="text-sm text-gray-500">Ninguém bate ponto ainda. Ligue “Bate ponto” no cadastro do usuário.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {dados.funcionarios.map((f) => {
              const u = f.usuario;
              const excecoes = qtdExcecoes(f.excecoes);
              const diferencas = [
                ...CATEGORIAS_PAGAMENTO.filter((c) => f.excecoes.regras[c.chave]).map(
                  (c) => `${c.rotulo}: ${descreverRegra(f.excecoes.regras[c.chave], { ...dados.geral.valores, ...f.excecoes.valores })}`,
                ),
                ...CAMPOS_VALORES.filter((c) => f.excecoes.valores[c.chave] !== undefined).map(
                  (c) => `${c.rotulo}: ${formatarReais(f.excecoes.valores[c.chave])}`,
                ),
              ];
              return (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-bold text-gray-900">{u.nome}</p>
                    <p className="text-xs text-gray-500">
                      {u.horarioEntrada && u.horarioSaida ? `${u.horarioEntrada}–${u.horarioSaida}` : formatarMinutos(u.jornadaDiariaMinutos)} · almoço{" "}
                      {formatarMinutos(u.almocoMinutos)} · {(u.diasTrabalho || []).map((d) => DIAS_SEMANA[d]).join(", ")} ·{" "}
                      {Number(u.salario) > 0 ? (
                        <>salário {formatarReais(u.salario)}</>
                      ) : (
                        <span className="font-semibold text-amber-700">sem salário</span>
                      )}
                    </p>
                    {diferencas.length > 0 && <p className="mt-0.5 text-xs font-semibold text-amber-700">{diferencas.join(" · ")}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                        excecoes ? "bg-amber-100 text-amber-800" : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      {excecoes ? `Personalizado (${excecoes})` : "Segue o padrão"}
                    </span>
                    <button type="button" onClick={() => aoAbrirEditor(u.id)} className="btn-outline text-sm">
                      Editar
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {editando && (
        <EditorFuncionario
          key={editando.usuario.id}
          item={editando}
          geral={dados.geral}
          aoFechar={aoFecharEditor}
          aoSalvar={() => {
            aoFecharEditor();
            carregar();
          }}
        />
      )}
    </div>
  );
}

function CamposValores({ valores, aoMudar, padrao }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {CAMPOS_VALORES.map((c) => (
        <label key={c.chave} className="block rounded-xl border border-gray-200 bg-white p-3">
          <span className="block text-sm font-semibold text-gray-800">{c.rotulo}</span>
          <span className="mb-2 block text-xs text-gray-500">{c.dica}</span>
          <span className="flex items-center gap-1.5">
            <span className="text-sm text-gray-500">R$</span>
            <input
              type="number"
              min={0}
              step="0.01"
              value={valores[c.chave]}
              onChange={(e) => aoMudar({ ...valores, [c.chave]: e.target.value })}
              placeholder={padrao ? `${padrao[c.chave] ?? 0} (padrão)` : "0,00"}
              className="w-full rounded-lg border-2 border-gray-200 px-2.5 py-1.5 text-base font-bold text-gray-900 outline-none focus:border-amber-500"
            />
          </span>
          {padrao && valores[c.chave] !== "" && (
            <button type="button" onClick={() => aoMudar({ ...valores, [c.chave]: "" })} className="mt-1 text-xs text-amber-700 hover:underline">
              voltar ao padrão ({formatarReais(padrao[c.chave])})
            </button>
          )}
        </label>
      ))}
    </div>
  );
}

// Prévia: quanto vale 1h extra em cada percentual usado
function PreviaHoraExtra({ valorHora, regras }) {
  const percentuais = [...new Set(Object.values(regras).filter((r) => r?.tipo === "HORA_EXTRA").map((r) => Number(r.percentual)))].sort((a, b) => a - b);
  const hora = Number(String(valorHora || 0).replace(",", "."));
  if (!hora || !percentuais.length) return null;
  return (
    <p className="text-xs text-gray-600">
      1h extra vale:{" "}
      {percentuais.map((p, i) => (
        <span key={p}>
          {i > 0 && " · "}
          <b>
            {p}% = {formatarReais(hora * (1 + p / 100))}
          </b>
        </span>
      ))}
    </p>
  );
}

function PadraoEmpresa({ geral, totalExcecoes, aoSalvar }) {
  const [regras, setRegras] = useState(geral.regras);
  const [valores, setValores] = useState(() => paraTexto(geral.valores));
  const [salvando, setSalvando] = useState(false);
  const [confirmarTodos, setConfirmarTodos] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");

  const salvar = async (todosIguais = false) => {
    setSalvando(true);
    setErro("");
    setMensagem("");
    try {
      const { data } = await api.put("/ponto/admin/pagamento", { regras, valores, todosIguais });
      setConfirmarTodos(false);
      setMensagem(todosIguais ? `Salvo. ${data.zerados} funcionário(s) agora seguem o padrão.` : "Padrão salvo.");
      aoSalvar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Erro ao salvar"));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <section className="rounded-2xl border-2 border-amber-200 bg-amber-50/40 p-5 shadow-sm">
      <h3 className="text-lg font-black text-gray-900">🏢 Padrão da empresa</h3>
      <p className="mb-4 text-sm text-gray-600">Vale para todos que batem ponto, menos o que estiver personalizado em cada um.</p>

      <div className="space-y-4">
        <div>
          <p className="mb-2 text-sm font-semibold text-gray-800">💵 Valores</p>
          <CamposValores valores={valores} aoMudar={setValores} />
          <p className="mt-2 text-xs text-gray-600">
            A hora extra é calculada em cima do <b>salário de cada funcionário</b> (salário ÷ horas do mês, ex.: 44h por semana = 220h).
            Aqui fica só a porcentagem de cada tipo de dia. O salário é cadastrado em cada um (Editar, abaixo).
          </p>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold text-gray-800">💸 O que vira hora extra, diária ou já está no salário</p>
          <RegrasPagamento regras={regras} aoMudar={setRegras} valores={valores} />
        </div>

        {erro && <p className="text-sm font-semibold text-rose-600">{erro}</p>}
        {mensagem && <p className="text-sm font-semibold text-emerald-700">✅ {mensagem}</p>}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-amber-200 pt-4">
          {confirmarTodos ? (
            <>
              <span className="mr-auto text-sm text-gray-700">
                Isso apaga o que estiver personalizado em <b>{totalExcecoes}</b> funcionário(s) (horários continuam).
              </span>
              <button type="button" onClick={() => setConfirmarTodos(false)} disabled={salvando} className="btn-outline text-sm">
                Cancelar
              </button>
              <button type="button" onClick={() => salvar(true)} disabled={salvando} className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                Sim, deixar todos iguais
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setConfirmarTodos(true)}
                disabled={salvando}
                className="rounded-lg border-2 border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-700 hover:border-gray-400"
              >
                Salvar e deixar todos iguais
              </button>
              <button type="button" onClick={() => salvar(false)} disabled={salvando} className="btn-primary disabled:opacity-50">
                {salvando ? "Salvando..." : "Salvar padrão"}
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

// Tudo de uma pessoa numa tela: jornada + exceções de pagamento
function EditorFuncionario({ item, geral, aoFechar, aoSalvar }) {
  const u = item.usuario;
  const [jornada, setJornada] = useState(() => {
    const entrada = u.horarioEntrada || JORNADA_PADRAO.horarioEntrada;
    return {
      horarioEntrada: entrada,
      horarioSaida:
        u.horarioSaida || minutosParaHora(horaParaMinutos(entrada) + (u.jornadaDiariaMinutos ?? 480) + (u.almocoMinutos ?? 60)),
      almocoMinutos: u.almocoMinutos ?? 60,
      diasTrabalho: u.diasTrabalho || JORNADA_PADRAO.diasTrabalho,
      salario: u.salario ?? "",
    };
  });
  const [regras, setRegras] = useState(item.excecoes.regras);
  const [valores, setValores] = useState(() => paraTexto(item.excecoes.valores));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const minutosJornada = calcularJornada(jornada.horarioEntrada, jornada.horarioSaida, jornada.almocoMinutos);
  const valoresEfetivos = {
    ...Object.fromEntries(
      CAMPOS_VALORES.map((c) => [c.chave, valores[c.chave] === "" ? geral.valores[c.chave] : Number(valores[c.chave])]),
    ),
    valorHora: valorDaHora(jornada.salario, minutosJornada, jornada.diasTrabalho.length),
  };
  const regrasEfetivas = { ...geral.regras, ...regras };
  const personalizado = Object.keys(regras).length + CAMPOS_VALORES.filter((c) => valores[c.chave] !== "").length;

  const salvar = async () => {
    setErro("");
    const minutos = calcularJornada(jornada.horarioEntrada, jornada.horarioSaida, jornada.almocoMinutos);
    if (minutos < 60 || minutos > 720) return setErro("Entre a entrada e a saída (tirando o almoço) precisa dar entre 1h e 12h.");
    if (!jornada.diasTrabalho.length) return setErro("Marque pelo menos um dia de trabalho.");
    setSalvando(true);
    try {
      await api.put(`/ponto/admin/funcionarios/${u.id}`, {
        jornadaDiariaMinutos: minutos,
        almocoMinutos: Number(jornada.almocoMinutos) || 0,
        diasTrabalho: jornada.diasTrabalho,
        horarioEntrada: jornada.horarioEntrada,
        horarioSaida: jornada.horarioSaida,
        salario: jornada.salario,
        regrasPonto: regras,
        valoresPonto: valores,
      });
      aoSalvar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Erro ao salvar"));
      setSalvando(false);
    }
  };

  return (
    <Modal isOpen onClose={() => !salvando && aoFechar()} title={`⏱️ ${u.nome}`} size="lg">
      <div className="max-h-[70vh] space-y-6 overflow-y-auto pr-1 text-left">
        <JornadaPonto valor={jornada} aoMudar={(mudancas) => setJornada((atual) => ({ ...atual, ...mudancas }))} />

        <div>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-gray-900">💵 Pagamento</h2>
            {personalizado > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRegras({});
                  setValores(paraTexto({}));
                }}
                className="text-sm font-semibold text-amber-700 hover:underline"
              >
                Voltar tudo ao padrão da empresa
              </button>
            )}
          </div>
          <p className="mb-3 text-sm text-gray-500">Deixe em branco / “Padrão” o que for igual à empresa. Só o que mudar aqui vale só para {u.nome.split(" ")[0]}.</p>
          <CamposValores valores={valores} aoMudar={setValores} padrao={geral.valores} />
          <div className="mb-4 mt-2">
            <PreviaHoraExtra valorHora={valoresEfetivos.valorHora} regras={regrasEfetivas} />
          </div>
          <RegrasPagamento regras={regras} aoMudar={setRegras} padrao={geral.regras} valores={valoresEfetivos} />
        </div>
      </div>

      {erro && <p className="mt-3 text-sm font-semibold text-rose-600">{erro}</p>}
      <div className="mt-4 flex justify-end gap-2 border-t pt-4">
        <button type="button" onClick={aoFechar} disabled={salvando} className="btn-outline">
          Cancelar
        </button>
        <button type="button" onClick={salvar} disabled={salvando} className="btn-primary disabled:opacity-50">
          {salvando ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </Modal>
  );
}
