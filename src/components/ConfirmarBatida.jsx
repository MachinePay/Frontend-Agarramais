import { useState } from "react";
import { createPortal } from "react-dom";
import api from "../services/api";
import { TIPOS_BATIDA, formatarDistancia, formatarHora, mensagemDeErro, pegarLocalizacao } from "../utils/ponto";

// Confirmar uma batida: lê a localização na hora, manda para o servidor e,
// se estiver longe da loja, pede o motivo. Usado na tela Bater ponto e no
// ponto do cabeçalho (Navbar).
// aoRegistrado(batida) | aoConflito() (409: a tela estava desatualizada) |
// aoLocalizacaoNegada()
export function ConfirmarBatida({ tipo, agora, aoFechar, aoRegistrado, aoConflito, aoLocalizacaoNegada }) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  // Longe da loja: { posicao, distanciaMetros, local }
  const [longe, setLonge] = useState(null);
  const [justificativa, setJustificativa] = useState("");

  const fechar = () => {
    if (!enviando) aoFechar();
  };

  const enviar = async (posicao, textoJustificativa) => {
    const { data } = await api.post("/ponto/batidas", {
      tipo,
      ...posicao,
      ...(textoJustificativa ? { justificativa: textoJustificativa } : {}),
    });
    aoRegistrado(data);
  };

  const confirmar = async () => {
    setEnviando(true);
    setErro("");
    try {
      if (longe) {
        if (justificativa.trim().length < 5) {
          setErro("Escreva o motivo (pelo menos 5 letras).");
          return;
        }
        await enviar(longe.posicao, justificativa.trim());
        return;
      }
      const posicao = await pegarLocalizacao();
      try {
        await enviar(posicao);
      } catch (e) {
        if (e.response?.status === 422 && e.response.data?.precisaJustificativa) {
          setLonge({ posicao, distanciaMetros: e.response.data.distanciaMetros, local: e.response.data.local });
          return;
        }
        throw e;
      }
    } catch (e) {
      if (e.codigo === 1) aoLocalizacaoNegada?.();
      if (e.response?.status === 409) aoConflito?.();
      setErro(mensagemDeErro(e, "Não foi possível bater o ponto."));
    } finally {
      setEnviando(false);
    }
  };

  const info = TIPOS_BATIDA[tipo];

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/60" onClick={fechar}>
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white text-slate-900 p-6 text-left" onClick={(e) => e.stopPropagation()}>
        {!longe ? (
          <>
            <div className={`rounded-2xl p-5 text-center text-white ${info.cor}`}>
              <p className="text-4xl">{info.icone}</p>
              <p className="text-2xl font-black mt-1">{info.acao}</p>
              <p className="text-sm opacity-90 mt-1">agora, {formatarHora(agora)}</p>
            </div>
            <p className="text-center text-xs text-slate-500 mt-3">Sua localização é registrada junto com o horário.</p>
          </>
        ) : (
          <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4">
            <p className="text-lg font-black text-rose-700">📍 Você está longe da loja</p>
            <p className="text-sm text-rose-700 mt-1">
              Está a <b>{formatarDistancia(longe.distanciaMetros)}</b>
              {longe.local ? (
                <>
                  {" "}de <b>{longe.local.nome}</b>
                </>
              ) : null}
              . Para bater o ponto aqui, escreva o motivo. O gestor vai ver.
            </p>
            <textarea
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
              rows={3}
              maxLength={500}
              autoFocus
              placeholder="Ex.: fui buscar mercadoria no depósito"
              className="mt-3 w-full rounded-xl border border-rose-300 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-rose-400"
            />
          </div>
        )}

        {erro && <p className="mt-3 text-center text-sm font-semibold text-rose-600">{erro}</p>}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" onClick={fechar} disabled={enviando} className="min-h-14 rounded-2xl border-2 border-slate-200 font-bold text-slate-600">
            Cancelar
          </button>
          <button
            type="button"
            onClick={confirmar}
            disabled={enviando}
            className={`min-h-14 rounded-2xl font-black text-white disabled:opacity-60 ${longe ? "bg-rose-600" : "bg-slate-900"}`}
          >
            {enviando ? "Registrando..." : longe ? "Bater mesmo assim" : "Confirmar"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Aviso de "ponto registrado" no topo da tela
export function AvisoPontoRegistrado({ batida, aoFechar }) {
  if (!batida) return null;
  return createPortal(
    <div
      className="fixed inset-x-4 top-4 z-[70] mx-auto max-w-md cursor-pointer rounded-2xl bg-emerald-500 p-4 text-center text-white shadow-2xl"
      onClick={aoFechar}
    >
      <p className="text-lg font-black">✅ Ponto registrado</p>
      <p className="text-sm">
        {TIPOS_BATIDA[batida.tipo]?.rotulo} às {formatarHora(batida.dataHora)}
        {batida.foraDoLocal ? " · fora da loja (justificado)" : ""}
      </p>
    </div>,
    document.body,
  );
}
