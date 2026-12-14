import { useEffect, useState } from "react";
import api from "../../services/api";
import { AcoesTarefa, ChipStatus } from "./TarefaDetalhe";
import { hojeBrasilia, mensagemDeErro, quandoTarefa, somarDias } from "../../utils/tarefas";

// As tarefas de quem está logado, em grupos: atrasadas, hoje, próximos dias e
// feitas há pouco. Usado na tela de bater ponto (escuro) e em Minhas tarefas.
export function MinhasTarefasLista({ escuro = false }) {
  const [tarefas, setTarefas] = useState(null);
  const [erro, setErro] = useState("");
  const [abertaId, setAbertaId] = useState(null);

  useEffect(() => {
    let ativo = true;
    api
      .get("/tarefas", { params: { escopo: "minhas" } })
      .then(({ data }) => ativo && setTarefas(data))
      .catch((e) => ativo && setErro(mensagemDeErro(e, "Não deu para carregar suas tarefas")));
    return () => {
      ativo = false;
    };
  }, []);

  const aoMudou = (nova) => setTarefas((lista) => lista.map((t) => (t.id === nova.id ? nova : t)));

  const hoje = hojeBrasilia();
  const semana = somarDias(hoje, 7);
  const abertas = (tarefas || []).filter((t) => ["PENDENTE", "ACEITA"].includes(t.status));
  const grupos = [
    ["⏰ Atrasadas", abertas.filter((t) => t.atrasada)],
    ["📌 Hoje", abertas.filter((t) => !t.atrasada && t.data <= hoje)],
    ["📅 Próximos 7 dias", abertas.filter((t) => t.data > hoje && t.data <= semana)],
    ["🗓️ Mais para frente", abertas.filter((t) => t.data > semana), true],
    ["✓ Feitas ou recusadas há pouco", (tarefas || []).filter((t) => ["FEITA", "RECUSADA"].includes(t.status)), true],
  ].filter(([, lista]) => lista.length);

  const cartao = escuro ? "bg-white/10 border-white/10 text-white" : "bg-white border-gray-200 text-gray-900 shadow-sm";
  const suave = escuro ? "text-slate-300" : "text-gray-500";

  if (erro) return <p className={`text-sm ${escuro ? "text-rose-300" : "text-rose-600"}`}>{erro}</p>;
  if (!tarefas) return <p className={`text-sm ${suave}`}>Carregando tarefas...</p>;
  if (!grupos.length) return <p className={`text-sm ${suave}`}>Nenhuma tarefa para você agora. 🎉</p>;

  return (
    <div className="space-y-5">
      {grupos.map(([titulo, lista, fechado]) => (
        <details key={titulo} open={!fechado} className="group/grupo">
          <summary className={`mb-2 cursor-pointer list-none text-sm font-bold ${suave}`}>
            <span className="inline-block transition group-open/grupo:rotate-90">▸</span> {titulo} ({lista.length})
          </summary>
          <ul className="space-y-2">
            {lista.map((t) => (
              <li key={t.id} className={`rounded-2xl border p-3 ${cartao} ${t.status === "FEITA" ? "opacity-60" : ""}`}>
                <button type="button" onClick={() => setAbertaId(abertaId === t.id ? null : t.id)} className="block w-full text-left">
                  <span className={`block font-bold ${t.status === "FEITA" ? "line-through" : ""}`}>{t.titulo}</span>
                  <span className={`mt-1 flex flex-wrap items-center gap-2 text-xs ${suave}`}>
                    <ChipStatus tarefa={t} />
                    <span>📅 {quandoTarefa(t)}</span>
                    {t.loja && <span>🏪 {t.loja.nome}</span>}
                    {t.pessoas.length > 1 && <span>👥 com mais {t.pessoas.length - 1} pessoa(s)</span>}
                  </span>
                </button>
                {abertaId === t.id && (
                  <div className={`mt-2 space-y-1 text-sm ${escuro ? "text-slate-200" : "text-gray-700"}`}>
                    {t.descricao && <p className="whitespace-pre-line">{t.descricao}</p>}
                    <p className={`text-xs ${suave}`}>
                      Pedida por {t.criadoPor?.nome || "Sistema"} · {t.pessoas.map((p) => p.nome).join(", ")}
                    </p>
                  </div>
                )}
                {["PENDENTE", "ACEITA"].includes(t.status) && (
                  <div className="mt-3">
                    <AcoesTarefa tarefa={t} admin={false} compacto aoMudou={aoMudou} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}
