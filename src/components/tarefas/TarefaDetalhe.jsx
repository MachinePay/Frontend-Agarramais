import { useState } from "react";
import { Link } from "react-router-dom";
import api from "../../services/api";
import { Modal } from "../UIComponents";
import { STATUS_TAREFA, dataBr, mensagemDeErro, quandoTarefa } from "../../utils/tarefas";

const ABERTAS = ["PENDENTE", "ACEITA"];

export function ChipStatus({ tarefa }) {
  const s = STATUS_TAREFA[tarefa.status] || STATUS_TAREFA.ACEITA;
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${s.cor}`}>{tarefa.status === "ACEITA" && !tarefa.pessoas?.length ? "A fazer" : s.nome}</span>
      {tarefa.atrasada && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">Atrasada</span>}
    </span>
  );
}

// Botões de aceitar / recusar / feito (usados no detalhe e nas listas)
export function AcoesTarefa({ tarefa, admin, aoMudou, compacto = false }) {
  const [recusando, setRecusando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const pode = admin || tarefa.minha;
  if (!pode) return null;

  const acao = async (caminho, corpo) => {
    setEnviando(true);
    setErro("");
    try {
      const { data } = await api.post(`/tarefas/${tarefa.id}/${caminho}`, corpo);
      setRecusando(false);
      setMotivo("");
      aoMudou(data);
    } catch (e) {
      setErro(mensagemDeErro(e, "Não deu para salvar"));
    } finally {
      setEnviando(false);
    }
  };

  const tamanho = compacto ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm";
  if (recusando) {
    return (
      <div className="w-full space-y-2">
        <textarea
          autoFocus
          className="input-field"
          rows={2}
          placeholder="Por que não vai dar para fazer?"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
        <div className="flex gap-2">
          <button type="button" disabled={enviando || !motivo.trim()} onClick={() => acao("recusar", { motivo })} className={`rounded-lg bg-rose-600 font-bold text-white disabled:opacity-50 ${tamanho}`}>
            Recusar
          </button>
          <button type="button" onClick={() => setRecusando(false)} className={`rounded-lg bg-gray-100 font-bold text-gray-700 ${tamanho}`}>
            Voltar
          </button>
        </div>
        {erro && <p className="text-xs font-semibold text-rose-600">{erro}</p>}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {["PENDENTE", "RECUSADA"].includes(tarefa.status) && tarefa.pessoas?.length > 0 && (
        <button type="button" disabled={enviando} onClick={() => acao("aceitar")} className={`rounded-lg bg-blue-600 font-bold text-white disabled:opacity-50 ${tamanho}`}>
          👍 Aceitar
        </button>
      )}
      {ABERTAS.includes(tarefa.status) && (
        <button type="button" disabled={enviando} onClick={() => acao("feito")} className={`rounded-lg bg-emerald-600 font-bold text-white disabled:opacity-50 ${tamanho}`}>
          ✓ Feito
        </button>
      )}
      {ABERTAS.includes(tarefa.status) && tarefa.minha && (
        <button type="button" disabled={enviando} onClick={() => setRecusando(true)} className={`rounded-lg bg-gray-100 font-bold text-gray-700 hover:bg-gray-200 ${tamanho}`}>
          Não vou conseguir
        </button>
      )}
      {erro && <p className="w-full text-xs font-semibold text-rose-600">{erro}</p>}
    </div>
  );
}

// Detalhe da tarefa (modal). Admin edita, move, cancela, reabre e apaga.
export function TarefaDetalhe({ tarefa, admin, aoFechar, aoMudou, aoEditar }) {
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const executar = async (fn, confirmacao) => {
    if (confirmacao && !window.confirm(confirmacao)) return;
    setEnviando(true);
    setErro("");
    try {
      await fn();
    } catch (e) {
      setErro(mensagemDeErro(e, "Não deu para salvar"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal isOpen onClose={aoFechar} title={`${tarefa.codigo}${tarefa.automatica ? " · do sistema" : ""}`} size="md">
      <div className="space-y-4 text-sm">
        <div>
          <h3 className="text-lg font-black text-gray-900">{tarefa.titulo}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-gray-600">
            <ChipStatus tarefa={tarefa} />
            <span>📅 {quandoTarefa(tarefa)}</span>
            {tarefa.loja && <span>🏪 {tarefa.loja.nome}</span>}
            {tarefa.repeticaoId && <span>🔁 se repete</span>}
          </div>
        </div>

        {tarefa.descricao && <p className="whitespace-pre-line rounded-xl bg-gray-50 p-3 text-gray-700">{tarefa.descricao}</p>}

        <dl className="grid gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase text-gray-500">Quem faz</dt>
            <dd className="text-gray-900">{tarefa.pessoas?.length ? tarefa.pessoas.map((p) => p.nome).join(", ") : "Ninguém em especial"}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase text-gray-500">Criada por</dt>
            <dd className="text-gray-900">{tarefa.criadoPor?.nome || "Sistema"}</dd>
          </div>
          {tarefa.feitaPor && (
            <div>
              <dt className="text-xs font-semibold uppercase text-gray-500">Feita por</dt>
              <dd className="text-gray-900">
                {tarefa.feitaPor.nome} em {new Date(tarefa.feitaEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
              </dd>
            </div>
          )}
          {tarefa.motivoRecusa && tarefa.status === "RECUSADA" && (
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold uppercase text-gray-500">Motivo da recusa</dt>
              <dd className="text-rose-700">{tarefa.motivoRecusa}</dd>
            </div>
          )}
        </dl>

        {tarefa.link && (
          <Link to={tarefa.link} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
            Abrir a tela ligada a esta tarefa →
          </Link>
        )}

        <div className="border-t pt-4">
          <AcoesTarefa tarefa={tarefa} admin={admin} aoMudou={aoMudou} />
        </div>

        {admin && (
          <div className="flex flex-wrap gap-2 border-t pt-4">
            {!["FEITA", "CANCELADA"].includes(tarefa.status) && (
              <button type="button" className="btn-secondary" onClick={() => aoEditar(tarefa)}>
                ✏️ Editar
              </button>
            )}
            {["FEITA", "RECUSADA", "CANCELADA"].includes(tarefa.status) && (
              <button
                type="button"
                disabled={enviando}
                className="btn-secondary"
                onClick={() => executar(async () => aoMudou((await api.post(`/tarefas/${tarefa.id}/reabrir`)).data))}
              >
                ↺ Reabrir
              </button>
            )}
            {tarefa.status !== "CANCELADA" && (
              <button
                type="button"
                disabled={enviando}
                className="rounded-lg px-4 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50"
                onClick={() => executar(async () => aoMudou((await api.post(`/tarefas/${tarefa.id}/cancelar`)).data), "Cancelar esta tarefa?")}
              >
                Cancelar tarefa
              </button>
            )}
            {!tarefa.automatica && (
              <button
                type="button"
                disabled={enviando}
                className="rounded-lg px-4 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50"
                onClick={() =>
                  executar(async () => {
                    await api.delete(`/tarefas/${tarefa.id}`);
                    aoMudou(null);
                  }, "Apagar esta tarefa de vez?")
                }
              >
                Apagar
              </button>
            )}
            {tarefa.repeticaoId && (
              <button
                type="button"
                disabled={enviando}
                className="rounded-lg px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100"
                onClick={() =>
                  executar(async () => {
                    await api.post(`/tarefas/repeticoes/${tarefa.repeticaoId}/parar`);
                    aoMudou(tarefa, { recarregar: true });
                  }, "Parar de repetir? Os próximos dias que ainda não foram feitos serão apagados (de amanhã em diante).")
                }
              >
                ⏹ Parar de repetir
              </button>
            )}
          </div>
        )}
        {erro && <p className="font-semibold text-rose-600">{erro}</p>}

        {tarefa.historico?.length > 0 && (
          <details className="border-t pt-3">
            <summary className="cursor-pointer text-xs font-semibold uppercase text-gray-500">Histórico</summary>
            <ul className="mt-2 space-y-1 text-xs text-gray-600">
              {[...tarefa.historico].reverse().map((h, i) => (
                <li key={i}>
                  <b>{h.porNome}</b> · {h.acao}
                  {h.detalhe ? ` (${h.detalhe})` : ""} · {new Date(h.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                </li>
              ))}
            </ul>
          </details>
        )}
        <p className="text-xs text-gray-400">{tarefa.dataFim ? `Prazo: ${dataBr(tarefa.dataFim)}` : `Dia: ${dataBr(tarefa.data)}`}</p>
      </div>
    </Modal>
  );
}
