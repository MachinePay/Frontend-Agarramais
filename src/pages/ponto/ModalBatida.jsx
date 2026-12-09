import { useState } from "react";
import api from "../../services/api";
import { Modal } from "../../components/UIComponents";
import {
  ORDEM_TIPOS,
  TIPOS_BATIDA,
  formatarDataHora,
  formatarDia,
  formatarDistancia,
  horaDaBatida,
  linkDoMapa,
  mensagemDeErro,
} from "../../utils/ponto";

// Uma batida do espelho: ver detalhes, corrigir o horário ou remover.
// Sem `batida`: lançar uma batida esquecida no `dia` com o `tipo` sugerido.
// Toda alteração pede motivo e a original continua no histórico.
export function ModalBatida({ usuarioId, batida, dia, tipo, aoFechar, aoSalvar }) {
  const novo = !batida;
  const [modo, setModo] = useState(novo ? "novo" : "ver"); // ver | corrigir | remover | novo
  const [form, setForm] = useState({
    tipo: batida?.tipo || tipo || "ENTRADA",
    hora: batida ? horaDaBatida(batida.dataHora) : "",
    motivo: "",
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const mudar = (campo) => (e) => setForm((atual) => ({ ...atual, [campo]: e.target.value }));

  const salvar = async () => {
    setErro("");
    if (form.motivo.trim().length < 3) {
      setErro("Escreva o motivo (fica registrado no histórico).");
      return;
    }
    if (modo !== "remover" && !form.hora) {
      setErro("Informe a hora.");
      return;
    }
    setSalvando(true);
    try {
      if (modo === "novo") {
        await api.post("/ponto/admin/batidas", { usuarioId, dia, hora: form.hora, tipo: form.tipo, motivo: form.motivo });
      } else if (modo === "corrigir") {
        await api.put(`/ponto/admin/batidas/${batida.id}`, { hora: form.hora, tipo: form.tipo, motivo: form.motivo });
      } else if (modo === "remover") {
        await api.delete(`/ponto/admin/batidas/${batida.id}`, { data: { motivo: form.motivo } });
      }
      aoSalvar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível salvar"));
    } finally {
      setSalvando(false);
    }
  };

  const titulo = {
    novo: `Lançar batida · ${formatarDia(dia)}`,
    ver: `${TIPOS_BATIDA[batida?.tipo]?.rotulo || "Batida"} · ${horaDaBatida(batida?.dataHora)}`,
    corrigir: "Corrigir batida",
    remover: "Remover batida",
  }[modo];

  return (
    <Modal isOpen onClose={() => !salvando && aoFechar()} title={titulo} size="sm">
      <div className="space-y-4 text-left">
        {batida && modo === "ver" && <DetalhesBatida batida={batida} />}

        {(modo === "novo" || modo === "corrigir") && (
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">Tipo</span>
              <select value={form.tipo} onChange={mudar("tipo")} className="input-field">
                {ORDEM_TIPOS.map((t) => (
                  <option key={t} value={t}>
                    {TIPOS_BATIDA[t].icone} {TIPOS_BATIDA[t].rotulo}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">Hora</span>
              <input type="time" value={form.hora} onChange={mudar("hora")} className="input-field" autoFocus />
            </label>
          </div>
        )}

        {modo === "remover" && (
          <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
            A batida sai da conta das horas, mas continua no histórico com o seu nome e o motivo.
          </p>
        )}

        {modo !== "ver" && (
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">Motivo *</span>
            <input
              type="text"
              value={form.motivo}
              onChange={mudar("motivo")}
              maxLength={255}
              placeholder={modo === "remover" ? "Ex.: batida duplicada" : "Ex.: esqueceu de bater, avisou no WhatsApp"}
              className="input-field"
            />
          </label>
        )}

        {erro && <p className="text-sm font-semibold text-rose-600">{erro}</p>}

        <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
          {modo === "ver" ? (
            <>
              <button type="button" onClick={() => setModo("remover")} className="mr-auto rounded-lg px-3 py-2 text-sm font-bold text-rose-600 hover:bg-rose-50">
                Remover
              </button>
              <button type="button" onClick={aoFechar} className="btn-outline">
                Fechar
              </button>
              <button type="button" onClick={() => setModo("corrigir")} className="btn-primary">
                ✏️ Corrigir horário
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => (novo ? aoFechar() : setModo("ver"))} disabled={salvando} className="btn-outline">
                {novo ? "Cancelar" : "Voltar"}
              </button>
              <button
                type="button"
                onClick={salvar}
                disabled={salvando}
                className={modo === "remover" ? "rounded-lg bg-rose-600 px-4 py-2 font-bold text-white disabled:opacity-50" : "btn-primary disabled:opacity-50"}
              >
                {salvando ? "Salvando..." : modo === "remover" ? "Remover" : modo === "novo" ? "Lançar" : "Salvar correção"}
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

function DetalhesBatida({ batida }) {
  return (
    <div className="space-y-3 text-sm">
      {batida.foraDoLocal ? (
        <div className="rounded-xl border-2 border-rose-300 bg-rose-50 p-3">
          <p className="font-black text-rose-700">
            📍 Bateu a {formatarDistancia(batida.distanciaMetros)} {batida.local ? `de ${batida.local.nome}` : "da loja"}
          </p>
          <p className="mt-1 text-rose-800">
            <b>Motivo do funcionário:</b> {batida.justificativa || "—"}
          </p>
        </div>
      ) : batida.local ? (
        <p className="rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-700">
          📍 Na loja: {batida.local.nome} ({formatarDistancia(batida.distanciaMetros)})
        </p>
      ) : null}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
        <dt className="text-gray-500">Data/hora</dt>
        <dd className="font-semibold">{formatarDataHora(batida.dataHora)}</dd>
        <dt className="text-gray-500">Origem</dt>
        <dd>
          {batida.origem === "AJUSTE" ? (
            <span>
              ✏️ Lançada por <b>{batida.criadoPor?.nome || "admin"}</b>
              {batida.motivoAjuste ? ` · "${batida.motivoAjuste}"` : ""}
            </span>
          ) : (
            "📱 Batida pelo celular"
          )}
        </dd>
        {batida.latitude !== null && (
          <>
            <dt className="text-gray-500">Mapa</dt>
            <dd>
              <a href={linkDoMapa(batida.latitude, batida.longitude)} target="_blank" rel="noreferrer" className="font-semibold text-amber-600 hover:underline">
                Ver onde bateu ↗
              </a>
              {batida.precisaoMetros ? <span className="text-gray-400"> (precisão {batida.precisaoMetros} m)</span> : null}
            </dd>
          </>
        )}
        <dt className="text-gray-500">Comprovante</dt>
        <dd className="font-mono text-xs">{String(batida.nsr || "").padStart(9, "0")}</dd>
      </dl>
    </div>
  );
}
