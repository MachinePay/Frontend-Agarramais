import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import {
  TIPOS_BATIDA,
  comHoraDeChegada,
  consultarPermissaoLocalizacao,
  formatarCronometro,
  formatarDistancia,
  formatarHora,
  formatarMinutos,
  mensagemDeErro,
  pegarLocalizacao,
  useRelogio,
} from "../utils/ponto";

// Tela única do perfil Girakids: liberar a localização, ver se está
// trabalhando ou almoçando (com o tempo de almoço ao vivo) e bater o ponto.
export function BaterPonto() {
  const { usuario, logout } = useAuth();
  const navigate = useNavigate();
  const [dados, setDados] = useState(null);
  const [erroCarregar, setErroCarregar] = useState("");
  const [permissao, setPermissao] = useState("unknown");
  const [pedindoLocal, setPedindoLocal] = useState(false);
  const [erroLocal, setErroLocal] = useState("");
  const [confirmando, setConfirmando] = useState(null); // tipo da batida
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  // Longe da loja: { posicao, distanciaMetros, local }
  const [longe, setLonge] = useState(null);
  const [justificativa, setJustificativa] = useState("");
  const [registrado, setRegistrado] = useState(null);

  const agora = useRelogio(dados);

  const carregar = useCallback(
    () =>
      api
        .get("/ponto/meu")
        .then(({ data }) => {
          setDados(comHoraDeChegada(data));
          setErroCarregar("");
        })
        .catch((e) => setErroCarregar(mensagemDeErro(e, "Não foi possível carregar o ponto."))),
    [],
  );

  useEffect(() => {
    carregar();
    consultarPermissaoLocalizacao().then(setPermissao);
    // Atualiza sozinho e quando o celular volta para o app
    const timer = setInterval(carregar, 60000);
    const aoVoltar = () => document.visibilityState === "visible" && carregar();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [carregar]);

  const sair = () => {
    logout();
    navigate("/login");
  };

  const permitirLocalizacao = async () => {
    setPedindoLocal(true);
    setErroLocal("");
    try {
      await pegarLocalizacao();
      setPermissao("granted");
    } catch (e) {
      if (e.codigo === 1) setPermissao("denied");
      setErroLocal(e.message);
    } finally {
      setPedindoLocal(false);
    }
  };

  const fecharConfirmacao = () => {
    if (enviando) return;
    setConfirmando(null);
    setLonge(null);
    setJustificativa("");
    setErro("");
  };

  const enviar = async (posicao, textoJustificativa) => {
    const { data } = await api.post("/ponto/batidas", {
      tipo: confirmando,
      ...posicao,
      ...(textoJustificativa ? { justificativa: textoJustificativa } : {}),
    });
    setRegistrado(data);
    setConfirmando(null);
    setLonge(null);
    setJustificativa("");
    setTimeout(() => setRegistrado(null), 4000);
    await carregar();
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
      setPermissao("granted");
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
      if (e.codigo === 1) setPermissao("denied");
      if (e.response?.status === 409) carregar();
      setErro(mensagemDeErro(e, "Não foi possível bater o ponto."));
    } finally {
      setEnviando(false);
    }
  };

  const primeiroNome = (dados?.usuario?.nome || usuario?.nome || "").split(" ")[0];
  const relogio = new Date(agora).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const dataHoje = new Date(agora).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    timeZone: "America/Sao_Paulo",
  });
  const precisaLiberar = permissao !== "granted";

  return (
    <div className="min-h-screen bg-linear-to-b from-slate-900 to-slate-800 text-white flex flex-col">
      <header className="flex items-center justify-between px-5 py-4">
        <p className="text-sm text-slate-300">
          Olá, <b className="text-white">{primeiroNome}</b>
        </p>
        <div className="flex items-center gap-4">
          {/* Quem usa o resto do sistema volta por aqui; Girakids só tem esta tela */}
          {usuario?.role !== "GIRAKIDS" && (
            <button type="button" onClick={() => navigate("/")} className="text-xs font-semibold text-slate-300 hover:text-white">
              ← Voltar ao sistema
            </button>
          )}
          <button type="button" onClick={sair} className="text-xs font-semibold text-slate-400 hover:text-white">
            Sair
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center px-5 pb-10 w-full max-w-md mx-auto">
        <div className="text-center mt-2 mb-6">
          <p className="text-5xl font-black tabular-nums tracking-tight">{relogio}</p>
          <p className="text-sm text-slate-400 capitalize mt-1">{dataHoje}</p>
        </div>

        {!dados && !erroCarregar && (
          <div className="mt-10 h-12 w-12 animate-spin rounded-full border-4 border-white/20 border-t-white" />
        )}

        {erroCarregar && !dados && (
          <div className="w-full rounded-2xl bg-rose-500/20 border border-rose-400 p-5 text-center">
            <p className="font-semibold">{erroCarregar}</p>
            <button type="button" onClick={carregar} className="mt-4 rounded-xl bg-white text-slate-900 px-5 py-2 font-bold">
              Tentar de novo
            </button>
          </div>
        )}

        {dados && (
          <>
            <CartaoStatus dados={dados} agora={agora} />

            {precisaLiberar ? (
              <PassoLocalizacao
                permissao={permissao}
                pedindo={pedindoLocal}
                erro={erroLocal}
                aoPermitir={permitirLocalizacao}
              />
            ) : (
              <div className="w-full mt-6 space-y-3">
                {dados.proximas.map((tipo, indice) => (
                  <button
                    key={tipo}
                    type="button"
                    onClick={() => {
                      setErro("");
                      setConfirmando(tipo);
                    }}
                    className={
                      indice === 0
                        ? `w-full min-h-20 rounded-3xl ${TIPOS_BATIDA[tipo].cor} text-2xl font-black shadow-xl active:scale-[0.98] transition`
                        : "w-full min-h-14 rounded-2xl border-2 border-white/30 text-lg font-bold text-white/90 active:scale-[0.98] transition"
                    }
                  >
                    {TIPOS_BATIDA[tipo].icone} {TIPOS_BATIDA[tipo].acao}
                  </button>
                ))}
                <p className="text-center text-xs text-slate-400 pt-1">📍 Localização liberada</p>
              </div>
            )}
          </>
        )}
      </main>

      {/* Confirmação (e justificativa se estiver longe da loja) */}
      {confirmando && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm" onClick={fecharConfirmacao}>
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white text-slate-900 p-6" onClick={(e) => e.stopPropagation()}>
            {!longe ? (
              <>
                <div className={`rounded-2xl p-5 text-center text-white ${TIPOS_BATIDA[confirmando].cor}`}>
                  <p className="text-4xl">{TIPOS_BATIDA[confirmando].icone}</p>
                  <p className="text-2xl font-black mt-1">{TIPOS_BATIDA[confirmando].acao}</p>
                  <p className="text-sm opacity-90 mt-1">agora, {formatarHora(agora)}</p>
                </div>
                <p className="text-center text-xs text-slate-500 mt-3">Sua localização é registrada junto com o horário.</p>
              </>
            ) : (
              <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4">
                <p className="text-lg font-black text-rose-700">📍 Você está longe da loja</p>
                <p className="text-sm text-rose-700 mt-1">
                  Está a <b>{formatarDistancia(longe.distanciaMetros)}</b>
                  {longe.local ? <> de <b>{longe.local.nome}</b></> : null}. Para bater o ponto aqui, escreva o motivo.
                  O gestor vai ver.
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
              <button type="button" onClick={fecharConfirmacao} disabled={enviando} className="min-h-14 rounded-2xl border-2 border-slate-200 font-bold text-slate-600">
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
        </div>
      )}

      {/* Aviso de sucesso */}
      {registrado && (
        <div className="fixed inset-x-4 top-4 z-50 mx-auto max-w-md rounded-2xl bg-emerald-500 p-4 text-center shadow-2xl" onClick={() => setRegistrado(null)}>
          <p className="text-lg font-black">✅ Ponto registrado</p>
          <p className="text-sm">
            {TIPOS_BATIDA[registrado.tipo]?.rotulo} às {formatarHora(registrado.dataHora)}
            {registrado.foraDoLocal ? " · fora da loja (justificado)" : ""}
          </p>
        </div>
      )}
    </div>
  );
}

function CartaoStatus({ dados, agora }) {
  const { status } = dados;

  if (status === "ALMOCO" && dados.almocoDesde) {
    const segundos = (agora - new Date(dados.almocoDesde).getTime()) / 1000;
    const passou = segundos / 60 > dados.almocoCombinadoMinutos;
    return (
      <div className={`w-full rounded-3xl p-6 text-center shadow-xl ${passou ? "bg-rose-500" : "bg-amber-500"}`}>
        <p className="text-lg font-bold">🍽️ Almoçando</p>
        <p className="text-6xl font-black tabular-nums mt-2">{formatarCronometro(segundos)}</p>
        <p className="text-sm mt-2 opacity-90">
          saiu às {formatarHora(dados.almocoDesde)} · combinado {formatarMinutos(dados.almocoCombinadoMinutos)}
        </p>
        {passou && <p className="mt-2 text-sm font-black">Já passou do tempo de almoço</p>}
      </div>
    );
  }

  if (status === "TRABALHANDO") {
    return (
      <div className="w-full rounded-3xl bg-emerald-500 p-6 text-center shadow-xl">
        <p className="text-4xl">🟢</p>
        <p className="text-3xl font-black mt-1">Trabalhando</p>
        <p className="text-sm mt-1 opacity-90">desde {formatarHora(dados.abertoDesde || dados.desde)}</p>
      </div>
    );
  }

  if (status === "ENCERROU") {
    return (
      <div className="w-full rounded-3xl bg-white/10 border border-white/20 p-6 text-center">
        <p className="text-4xl">✅</p>
        <p className="text-2xl font-black mt-1">Dia encerrado</p>
        <p className="text-sm text-slate-300 mt-1">
          Saída às {formatarHora(dados.desde)} · {formatarMinutos(dados.trabalhadoMinutos)} trabalhadas
        </p>
      </div>
    );
  }

  return (
    <div className="w-full rounded-3xl bg-white/10 border border-white/20 p-6 text-center">
      <p className="text-4xl">{status === "FOLGA" ? "😴" : "⏱️"}</p>
      <p className="text-2xl font-black mt-1">{status === "FOLGA" ? "Hoje é sua folga" : "Fora do expediente"}</p>
      <p className="text-sm text-slate-300 mt-1">
        {status === "FOLGA" ? "Se veio trabalhar, bata a entrada." : "Bata a entrada para começar."}
      </p>
    </div>
  );
}

function PassoLocalizacao({ permissao, pedindo, erro, aoPermitir }) {
  if (permissao === "denied") {
    return (
      <div className="w-full mt-6 rounded-3xl bg-rose-500/20 border-2 border-rose-400 p-5">
        <p className="text-lg font-black">📍 Localização bloqueada</p>
        <p className="text-sm text-slate-200 mt-2">Sem a localização não dá para bater o ponto. Para liberar:</p>
        <ol className="text-sm text-slate-200 mt-2 list-decimal pl-5 space-y-1">
          <li>Toque no cadeado 🔒 (ou nos ⋮) ao lado do endereço do site</li>
          <li>Em <b>Localização</b>, escolha <b>Permitir</b></li>
          <li>Confira se o GPS do celular está ligado</li>
          <li>Toque no botão abaixo</li>
        </ol>
        <button type="button" onClick={() => window.location.reload()} className="mt-4 w-full min-h-14 rounded-2xl bg-white text-slate-900 font-black">
          Já liberei, recarregar
        </button>
      </div>
    );
  }
  return (
    <div className="w-full mt-6 text-center">
      <button
        type="button"
        onClick={aoPermitir}
        disabled={pedindo}
        className="w-full min-h-20 rounded-3xl bg-sky-500 text-xl font-black shadow-xl active:scale-[0.98] transition disabled:opacity-60"
      >
        {pedindo ? "Procurando você..." : "📍 Permitir localização"}
      </button>
      <p className="text-sm text-slate-300 mt-3">
        Precisamos da sua localização para registrar onde o ponto foi batido. Toque e escolha <b>Permitir</b>.
      </p>
      {erro && <p className="mt-3 text-sm font-semibold text-rose-300">{erro}</p>}
    </div>
  );
}

export default BaterPonto;
