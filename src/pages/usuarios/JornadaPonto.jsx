import { DIAS_SEMANA, calcularJornada, formatarMinutos, formatarReais, horasMensais, valorDaHora } from "../../utils/ponto";

// Segunda primeiro
const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0];
const ATALHOS_DIAS = [
  { rotulo: "Seg a Sex", dias: [1, 2, 3, 4, 5] },
  { rotulo: "Seg a Sáb", dias: [1, 2, 3, 4, 5, 6] },
  { rotulo: "Todos os dias", dias: [0, 1, 2, 3, 4, 5, 6] },
];
const ALMOCOS = [
  { minutos: 0, rotulo: "Sem almoço" },
  { minutos: 15, rotulo: "15 min" },
  { minutos: 30, rotulo: "30 min" },
  { minutos: 60, rotulo: "1h" },
  { minutos: 90, rotulo: "1h30" },
  { minutos: 120, rotulo: "2h" },
];
const DIAS_EXTENSO = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const mesmoConjunto = (a, b) => a.length === b.length && a.every((d) => b.includes(d));

// Seção do cadastro de quem bate ponto: dias, entrada/saída e almoço. As
// horas por dia são calculadas (saída - entrada - almoço).
// Cores explícitas: as classes "primary" não existem no Tailwind 4 deste
// projeto (o tailwind.config.js não é carregado).
export function JornadaPonto({ valor, aoMudar }) {
  const jornada = calcularJornada(valor.horarioEntrada, valor.horarioSaida, valor.almocoMinutos);
  const semana = jornada * valor.diasTrabalho.length;
  const jornadaValida = jornada >= 60 && jornada <= 720;
  const viraNoite = valor.horarioEntrada && valor.horarioSaida && valor.horarioSaida < valor.horarioEntrada;

  const alternarDia = (dia) =>
    aoMudar({
      diasTrabalho: valor.diasTrabalho.includes(dia)
        ? valor.diasTrabalho.filter((d) => d !== dia)
        : [...valor.diasTrabalho, dia].sort((a, b) => a - b),
    });

  return (
    <div>
      <h2 className="mb-1 text-lg font-semibold text-gray-900">⏱️ Jornada (ponto)</h2>
      <p className="mb-4 text-sm text-gray-500">
        Com isso o sistema calcula horas, saldo, faltas e atrasos. Hora extra, diária e almoço ficam em Ponto › Pagamento.
      </p>

      <div className="space-y-6 rounded-xl border border-gray-200 bg-gray-50/60 p-4 sm:p-5">
        {/* Dias */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-gray-800">Dias que trabalha *</span>
            <div className="flex flex-wrap gap-1.5">
              {ATALHOS_DIAS.map((atalho) => (
                <button
                  key={atalho.rotulo}
                  type="button"
                  onClick={() => aoMudar({ diasTrabalho: atalho.dias })}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    mesmoConjunto(valor.diasTrabalho, atalho.dias)
                      ? "border-gray-900 bg-gray-900 text-white"
                      : "border-gray-300 bg-white text-gray-600 hover:border-gray-400"
                  }`}
                >
                  {atalho.rotulo}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {ORDEM_DIAS.map((dia) => {
              const trabalha = valor.diasTrabalho.includes(dia);
              return (
                <button
                  key={dia}
                  type="button"
                  onClick={() => alternarDia(dia)}
                  aria-pressed={trabalha}
                  title={`${DIAS_EXTENSO[dia]}: ${trabalha ? "trabalha" : "folga"} (clique para trocar)`}
                  className={`flex flex-col items-center rounded-xl border-2 py-2.5 transition active:scale-95 ${
                    trabalha
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                      : "border-gray-200 bg-white text-gray-500 hover:border-gray-300"
                  }`}
                >
                  <span className="text-sm font-black">{DIAS_SEMANA[dia]}</span>
                  <span className={`text-[10px] font-semibold uppercase tracking-wide ${trabalha ? "text-emerald-50" : "text-gray-400"}`}>
                    {trabalha ? "Trabalha" : "Folga"}
                  </span>
                </button>
              );
            })}
          </div>
          {valor.diasTrabalho.length === 0 && <p className="mt-2 text-xs font-semibold text-rose-600">Marque pelo menos um dia.</p>}
        </div>

        {/* Horário */}
        <div>
          <span className="mb-2 block text-sm font-semibold text-gray-800">Horário *</span>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">Entrada</span>
              <input
                type="time"
                value={valor.horarioEntrada}
                onChange={(e) => aoMudar({ horarioEntrada: e.target.value })}
                className="w-36 rounded-xl border-2 border-gray-200 bg-white px-3 py-2.5 text-lg font-bold text-gray-900 outline-none focus:border-emerald-500"
              />
            </label>
            <span className="pb-3 text-xl text-gray-400">→</span>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">Saída</span>
              <input
                type="time"
                value={valor.horarioSaida}
                onChange={(e) => aoMudar({ horarioSaida: e.target.value })}
                className="w-36 rounded-xl border-2 border-gray-200 bg-white px-3 py-2.5 text-lg font-bold text-gray-900 outline-none focus:border-emerald-500"
              />
            </label>
          </div>
          {viraNoite && <p className="mt-1 text-xs text-gray-500">Saída no dia seguinte (vira a noite).</p>}
        </div>

        {/* Almoço */}
        <div>
          <span className="mb-2 block text-sm font-semibold text-gray-800">Almoço</span>
          <div className="flex flex-wrap gap-1.5">
            {ALMOCOS.map((a) => {
              const ativo = Number(valor.almocoMinutos) === a.minutos;
              return (
                <button
                  key={a.minutos}
                  type="button"
                  onClick={() => aoMudar({ almocoMinutos: a.minutos })}
                  aria-pressed={ativo}
                  className={`rounded-lg border-2 px-3 py-1.5 text-sm font-semibold transition ${
                    ativo ? "border-amber-500 bg-amber-500 text-white" : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                  }`}
                >
                  {a.rotulo}
                </button>
              );
            })}
          </div>
        </div>

        {/* Salário: base da hora extra */}
        <div>
          <span className="mb-2 block text-sm font-semibold text-gray-800">💰 Salário</span>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5">
              <span className="text-sm text-gray-500">R$</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={valor.salario ?? ""}
                onChange={(e) => aoMudar({ salario: e.target.value })}
                placeholder="0,00"
                className="w-40 rounded-xl border-2 border-gray-200 bg-white px-3 py-2.5 text-lg font-bold text-gray-900 outline-none focus:border-emerald-500"
              />
              <span className="text-sm text-gray-500">por mês</span>
            </label>
            {jornadaValida && valor.diasTrabalho.length > 0 && (
              <p className="text-sm text-gray-600">
                {valorDaHora(valor.salario, jornada, valor.diasTrabalho.length) > 0 ? (
                  <>
                    Valor da hora: <b>{formatarReais(valorDaHora(valor.salario, jornada, valor.diasTrabalho.length))}</b>{" "}
                    <span className="text-xs text-gray-400">(salário ÷ {horasMensais(jornada, valor.diasTrabalho.length)}h por mês)</span>
                  </>
                ) : (
                  <span className="text-xs text-amber-700">Sem salário a hora extra aparece em horas, mas sem valor em R$.</span>
                )}
              </p>
            )}
          </div>
        </div>

        {/* Resultado calculado */}
        <div className={`rounded-xl border-2 p-4 ${jornadaValida ? "border-emerald-200 bg-white" : "border-rose-200 bg-rose-50"}`}>
          {jornadaValida ? (
            <>
              <p className="text-sm text-gray-600">Trabalha por dia</p>
              <p className="text-3xl font-black text-gray-900">{formatarMinutos(jornada)}</p>
              <p className="mt-1 text-sm text-gray-600">
                {valor.horarioEntrada} às {valor.horarioSaida}
                {Number(valor.almocoMinutos) ? `, menos ${formatarMinutos(valor.almocoMinutos)} de almoço` : ", sem almoço"}
                {valor.diasTrabalho.length > 0 && (
                  <>
                    {" "}· <b>{formatarMinutos(semana)}</b> por semana ({valor.diasTrabalho.length} dia{valor.diasTrabalho.length > 1 ? "s" : ""})
                  </>
                )}
              </p>
              {semana > 44 * 60 && <p className="mt-1 text-xs font-semibold text-amber-700">Acima das 44h semanais da CLT.</p>}
              <p className="mt-2 text-xs text-gray-400">Chegar mais de 10 min depois das {valor.horarioEntrada} conta como atraso.</p>
            </>
          ) : (
            <p className="text-sm font-semibold text-rose-700">
              {valor.horarioEntrada && valor.horarioSaida
                ? `Entre a entrada e a saída, tirando o almoço, precisa dar entre 1h e 12h (está dando ${formatarMinutos(jornada)}).`
                : "Informe a entrada e a saída."}
            </p>
          )}
        </div>

      </div>
    </div>
  );
}

