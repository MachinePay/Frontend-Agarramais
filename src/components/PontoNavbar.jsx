import { useCallback, useEffect, useState } from "react";
import api from "../services/api";
import { AvisoPontoRegistrado, ConfirmarBatida } from "./ConfirmarBatida";
import { comHoraDeChegada, formatarCronometro, formatarHora, useRelogio } from "../utils/ponto";

// Rótulos curtos para caber no cabeçalho ("Sair" já é o botão de logout)
const BOTOES = {
  ENTRADA: { rotulo: "Bater entrada", icone: "🟢", cor: "bg-emerald-500 hover:bg-emerald-600" },
  SAIDA_ALMOCO: { rotulo: "Almoço", icone: "🍽️", cor: "bg-amber-500 hover:bg-amber-600" },
  VOLTA_ALMOCO: { rotulo: "Voltei", icone: "↩️", cor: "bg-sky-500 hover:bg-sky-600" },
  SAIDA: { rotulo: "Encerrar dia", icone: "🔴", cor: "bg-rose-500 hover:bg-rose-600" },
};

// Ponto no cabeçalho para quem bate ponto e usa o resto do sistema: situação
// de agora (trabalhando / almoçando com cronômetro) e a próxima batida, sem
// sair da tela. O perfil Girakids usa a tela Bater ponto.
export function PontoNavbar() {
  const [dados, setDados] = useState(null);
  const [confirmando, setConfirmando] = useState(null);
  const [registrado, setRegistrado] = useState(null);
  const agora = useRelogio(dados);

  const carregar = useCallback(
    () =>
      api
        .get("/ponto/meu")
        .then(({ data }) => setDados(comHoraDeChegada(data)))
        .catch(() => setDados(null)),
    [],
  );

  useEffect(() => {
    carregar();
    const timer = setInterval(() => !document.hidden && carregar(), 60000);
    const aoVoltar = () => !document.hidden && carregar();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [carregar]);

  if (!dados) return null;

  let situacao = null;
  if (dados.status === "ALMOCO" && dados.almocoDesde) {
    const segundos = (agora - new Date(dados.almocoDesde).getTime()) / 1000;
    const passou = segundos / 60 > dados.almocoCombinadoMinutos;
    situacao = (
      <span
        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold ${passou ? "bg-rose-500/20 text-rose-200" : "bg-amber-500/20 text-amber-200"}`}
        title={`Saiu para o almoço às ${formatarHora(dados.almocoDesde)}`}
      >
        🍽️ <span className="tabular-nums">{formatarCronometro(segundos)}</span>
      </span>
    );
  } else if (dados.status === "TRABALHANDO") {
    situacao = (
      <span className="flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs font-bold text-emerald-200">
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
        <span className="hidden lg:inline">Trabalhando desde</span> {formatarHora(dados.abertoDesde || dados.desde)}
      </span>
    );
  } else if (dados.status === "ENCERROU") {
    situacao = <span className="hidden rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-gray-300 lg:inline">✅ Dia encerrado</span>;
  }

  return (
    <>
      <div className="flex items-center gap-2">
        {situacao}
        {dados.proximas.map((tipo, indice) => {
          const botao = BOTOES[tipo];
          return (
            <button
              key={tipo}
              type="button"
              onClick={() => setConfirmando(tipo)}
              title={botao.rotulo}
              className={
                indice === 0
                  ? `flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-white shadow-md transition-colors sm:text-sm ${botao.cor}`
                  : "hidden items-center gap-1.5 rounded-lg border border-white/20 px-3 py-2 text-xs font-bold text-gray-200 transition-colors hover:bg-white/10 sm:flex sm:text-sm"
              }
            >
              <span aria-hidden="true">{botao.icone}</span>
              <span>{botao.rotulo}</span>
            </button>
          );
        })}
      </div>

      {confirmando && (
        <ConfirmarBatida
          tipo={confirmando}
          agora={agora}
          aoFechar={() => setConfirmando(null)}
          aoRegistrado={(batida) => {
            setConfirmando(null);
            setRegistrado(batida);
            setTimeout(() => setRegistrado(null), 4000);
            carregar();
          }}
          aoConflito={carregar}
        />
      )}
      <AvisoPontoRegistrado batida={registrado} aoFechar={() => setRegistrado(null)} />
    </>
  );
}
