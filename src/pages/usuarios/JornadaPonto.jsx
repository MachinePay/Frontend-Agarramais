import { DIAS_SEMANA, formatarMinutos, horaParaMinutos, minutosParaHora } from "../../utils/ponto";

const JORNADAS_COMUNS = [
  { rotulo: "6h", minutos: 360 },
  { rotulo: "7h20 (44h em 6 dias)", minutos: 440 },
  { rotulo: "8h", minutos: 480 },
  { rotulo: "8h48 (44h em 5 dias)", minutos: 528 },
];
const ALMOCOS = [15, 30, 60, 90, 120];
// Segunda primeiro
const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0];

// Seção do cadastro do funcionário Girakids: o que vale para o ponto dele
export function JornadaPonto({ valor, aoMudar }) {
  const jornadaMinutos = horaParaMinutos(valor.jornada);
  const semana = jornadaMinutos * valor.diasTrabalho.length;

  const alternarDia = (dia) =>
    aoMudar({
      diasTrabalho: valor.diasTrabalho.includes(dia)
        ? valor.diasTrabalho.filter((d) => d !== dia)
        : [...valor.diasTrabalho, dia].sort(),
    });

  const chip = (ativo) =>
    `rounded-lg border px-3 py-1.5 text-sm font-semibold transition ${
      ativo ? "border-primary bg-primary text-white" : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
    }`;

  return (
    <div>
      <h2 className="mb-1 text-lg font-semibold text-gray-900">⏱️ Jornada (ponto)</h2>
      <p className="mb-4 text-sm text-gray-500">
        É com isso que o sistema calcula horas, saldo, faltas e atrasos deste funcionário.
      </p>

      <div className="space-y-5 rounded-lg border border-gray-200 p-4">
        <div>
          <label className="mb-2 block text-sm font-medium text-gray-700">Horas de trabalho por dia (sem o almoço) *</label>
          <div className="flex flex-wrap items-center gap-2">
            {JORNADAS_COMUNS.map((j) => (
              <button key={j.minutos} type="button" onClick={() => aoMudar({ jornada: minutosParaHora(j.minutos) })} className={chip(jornadaMinutos === j.minutos)}>
                {j.rotulo}
              </button>
            ))}
            <input
              type="time"
              value={valor.jornada}
              onChange={(e) => aoMudar({ jornada: e.target.value })}
              className="input-field w-32"
              aria-label="Horas por dia"
            />
          </div>
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium text-gray-700">Dias de trabalho *</label>
          <div className="flex flex-wrap gap-2">
            {ORDEM_DIAS.map((dia) => (
              <button key={dia} type="button" onClick={() => alternarDia(dia)} className={chip(valor.diasTrabalho.includes(dia))}>
                {DIAS_SEMANA[dia]}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-gray-500">Os dias não marcados são folga (se trabalhar, conta como extra).</p>
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium text-gray-700">Almoço</label>
          <div className="flex flex-wrap gap-2">
            {ALMOCOS.map((m) => (
              <button key={m} type="button" onClick={() => aoMudar({ almocoMinutos: m })} className={chip(Number(valor.almocoMinutos) === m)}>
                {m < 60 ? `${m} min` : formatarMinutos(m)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium text-gray-700">Horário de entrada (opcional)</label>
          <div className="flex items-center gap-2">
            <input
              type="time"
              value={valor.horarioEntrada}
              onChange={(e) => aoMudar({ horarioEntrada: e.target.value })}
              className="input-field w-32"
            />
            {valor.horarioEntrada && (
              <button type="button" onClick={() => aoMudar({ horarioEntrada: "" })} className="text-sm text-gray-500 hover:text-gray-800">
                limpar
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-500">Com horário, o painel mostra quem está atrasado (tolerância de 10 min).</p>
        </div>

        {jornadaMinutos > 0 && valor.diasTrabalho.length > 0 && (
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">
            Resumo: <b>{formatarMinutos(jornadaMinutos)}</b> por dia, <b>{valor.diasTrabalho.length}</b> dia(s) por semana ={" "}
            <b>{formatarMinutos(semana)}</b> semanais{semana > 44 * 60 ? " (acima das 44h da CLT)" : ""}.
          </p>
        )}
      </div>
    </div>
  );
}
