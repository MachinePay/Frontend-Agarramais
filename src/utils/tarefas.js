// Tarefas e calendário: nomes, cores e datas usados nas telas
// (pages/Calendario.jsx, pages/MinhasTarefas.jsx, components/tarefas/*)

export const STATUS_TAREFA = {
  PENDENTE: { nome: "Esperando aceite", cor: "bg-amber-100 text-amber-800" },
  ACEITA: { nome: "A fazer", cor: "bg-blue-100 text-blue-800" },
  FEITA: { nome: "Feita", cor: "bg-emerald-100 text-emerald-800" },
  RECUSADA: { nome: "Recusada", cor: "bg-rose-100 text-rose-800" },
  CANCELADA: { nome: "Cancelada", cor: "bg-gray-200 text-gray-600" },
};

// O que aparece no calendário (filtros e cores)
export const CATEGORIAS_CALENDARIO = {
  tarefa: { nome: "Tarefas", icone: "✅", cor: "bg-amber-50 text-amber-900 border-amber-300" },
  periodo: { nome: "Períodos", icone: "🎄", cor: "bg-rose-50 text-rose-800 border-rose-200" },
  feriado: { nome: "Feriados", icone: "🎉", cor: "bg-red-100 text-red-800 border-red-200" },
  ferias: { nome: "Férias", icone: "🏖️", cor: "bg-cyan-50 text-cyan-800 border-cyan-200" },
  escala: { nome: "Quem trabalha", icone: "👥", cor: "bg-slate-50 text-slate-600 border-slate-200" },
  dinheiro: { nome: "Dinheiro registrado", icone: "💰", cor: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  sangria: { nome: "Sangrias", icone: "🪙", cor: "bg-lime-50 text-lime-800 border-lime-200" },
  gasto: { nome: "Gastos variáveis", icone: "🧾", cor: "bg-stone-100 text-stone-700 border-stone-200" },
  manutencao: { nome: "Manutenções", icone: "🛠️", cor: "bg-yellow-50 text-yellow-800 border-yellow-200" },
  compra: { nome: "Pedidos e notas", icone: "📦", cor: "bg-violet-50 text-violet-800 border-violet-200" },
};

export const CORES_PERIODO = {
  vermelho: "bg-rose-200 text-rose-900",
  verde: "bg-emerald-200 text-emerald-900",
  azul: "bg-sky-200 text-sky-900",
  amarelo: "bg-amber-200 text-amber-900",
  roxo: "bg-violet-200 text-violet-900",
  laranja: "bg-orange-200 text-orange-900",
  rosa: "bg-pink-200 text-pink-900",
};

export const NOMES_MES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const DIAS_SEMANA_LONGOS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export const dataBr = (dia) => (dia ? dia.split("-").reverse().join("/") : "");
export const dataCurta = (dia) => (dia ? dia.split("-").reverse().slice(0, 2).join("/") : "");
export const hojeBrasilia = () => new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
export const somarDias = (dia, quantidade) => {
  const data = new Date(`${dia}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + quantidade);
  return data.toISOString().slice(0, 10);
};
export const diaDaSemana = (dia) => new Date(`${dia}T12:00:00Z`).getUTCDay();
export const mensagemDeErro = (erro, padrao) => erro?.response?.data?.error || erro?.message || padrao;

// "16/12 às 10:00", "20/12 a 24/12"
export const quandoTarefa = (t) => {
  const dias = t.dataFim ? `${dataCurta(t.data)} a ${dataCurta(t.dataFim)}` : dataCurta(t.data);
  return t.hora ? `${dias} às ${t.hora}` : dias;
};
