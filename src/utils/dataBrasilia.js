// Datas no horário de Brasília (America/Sao_Paulo, -03:00, sem horário de verão).
// `new Date().toISOString().slice(0, 10)` dá o dia em UTC: depois das 21h já
// mostra "amanhã". Use estas funções para "hoje" e para o dia de um momento.

export const FUSO_BRASILIA = "-03:00";
const TRES_HORAS = 3 * 60 * 60 * 1000;

// "AAAA-MM-DD" do momento informado (padrão: agora), no horário de Brasília
export const diaBrasilia = (momento = new Date()) => {
  const data = new Date(momento);
  if (Number.isNaN(data.getTime())) return "";
  return new Date(data.getTime() - TRES_HORAS).toISOString().slice(0, 10);
};

// "AAAA-MM-DD" de hoje em Brasília
export const hojeBrasilia = () => diaBrasilia(new Date());

// Soma (ou subtrai) dias a um "AAAA-MM-DD", sem depender do fuso do aparelho
export const somarDiasBrasilia = (dia, quantidade) => {
  const data = new Date(`${dia}T12:00:00.000Z`);
  data.setUTCDate(data.getUTCDate() + quantidade);
  return data.toISOString().slice(0, 10);
};

// Partes (números) de um momento no horário de Brasília, valha o fuso que o
// aparelho tiver (ex.: alguém na Itália, 4 horas à frente)
export const partesBrasilia = (momento = new Date()) => {
  const data = new Date(momento);
  if (Number.isNaN(data.getTime())) return null;
  const b = new Date(data.getTime() - TRES_HORAS);
  return {
    ano: b.getUTCFullYear(),
    mes: b.getUTCMonth() + 1,
    dia: b.getUTCDate(),
    hora: b.getUTCHours(),
    minuto: b.getUTCMinutes(),
    segundo: b.getUTCSeconds(),
    diaSemana: b.getUTCDay(),
  };
};

// "Hoje" de Brasília como Date do aparelho ao meio-dia: getFullYear/getMonth/
// getDate dão o dia de Brasília, e as contas com new Date(ano, mes, dia)
// continuam funcionando. Use no lugar de `new Date()` quando o que importa é
// o dia (início do mês, mês anterior, últimos 7 dias...).
export const hojeBrasiliaData = () => {
  const p = partesBrasilia();
  return new Date(p.ano, p.mes - 1, p.dia, 12, 0, 0);
};

// "AAAA-MM-DDTHH:MM:SS" (sem fuso) de um momento, no horário de Brasília
export const dataHoraBrasiliaTexto = (momento) => {
  const p = partesBrasilia(momento);
  if (!p) return "";
  const z = (n) => String(n).padStart(2, "0");
  return `${p.ano}-${z(p.mes)}-${z(p.dia)}T${z(p.hora)}:${z(p.minuto)}:${z(p.segundo)}`;
};

// Início e fim de um dia "AAAA-MM-DD" em Brasília, para filtrar momentos
export const inicioDiaBrasilia = (dia) => new Date(`${dia}T00:00:00${FUSO_BRASILIA}`);
export const fimDiaBrasilia = (dia) => new Date(`${dia}T23:59:59.999${FUSO_BRASILIA}`);

// <input type="datetime-local"> no horário de Brasília: o valor mostrado
// ("AAAA-MM-DDTHH:MM") e o momento que ele representa
export const paraInputDataHoraBrasilia = (momento = new Date()) => dataHoraBrasiliaTexto(momento).slice(0, 16);
export const momentoDoInputBrasilia = (valor) => {
  if (!valor) return null;
  const texto = String(valor).length === 16 ? `${valor}:00` : String(valor);
  const data = new Date(`${texto}${FUSO_BRASILIA}`);
  return Number.isNaN(data.getTime()) ? null : data;
};
