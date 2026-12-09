import { mesAtual, nomeDoMes, somarMeses } from "../../utils/ponto";

export function SeletorMes({ mes, aoMudar }) {
  const atual = mesAtual();
  return (
    <div className="flex items-center gap-1 rounded-xl border border-gray-200 bg-white p-1 shadow-sm">
      <button type="button" onClick={() => aoMudar(somarMeses(mes, -1))} className="rounded-lg px-3 py-1.5 font-bold text-gray-600 hover:bg-gray-100" aria-label="Mês anterior">
        ‹
      </button>
      <span className="min-w-44 text-center text-sm font-bold text-gray-900">{nomeDoMes(mes)}</span>
      <button
        type="button"
        onClick={() => aoMudar(somarMeses(mes, 1))}
        disabled={mes >= atual}
        className="rounded-lg px-3 py-1.5 font-bold text-gray-600 hover:bg-gray-100 disabled:opacity-30"
        aria-label="Próximo mês"
      >
        ›
      </button>
      {mes !== atual && (
        <button type="button" onClick={() => aoMudar(atual)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-amber-600 hover:bg-gray-100">
          Hoje
        </button>
      )}
    </div>
  );
}
