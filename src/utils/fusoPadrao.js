// Todas as datas e horas da tela no horário de Brasília, mesmo num aparelho
// em outro fuso (ex.: na Itália). Sem isso, toLocaleString/DateString/
// TimeString e Intl.DateTimeFormat usam o fuso do aparelho e um registro das
// 22:00 aparece como 02:00 do dia seguinte. Quem passa timeZone continua
// mandando. Num aparelho no Brasil nada muda.
const FUSO = "America/Sao_Paulo";

const comFuso = (opcoes) => (opcoes && opcoes.timeZone ? opcoes : { ...(opcoes || {}), timeZone: FUSO });

const proto = Date.prototype;
for (const nome of ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]) {
  const original = proto[nome];
  proto[nome] = function (locales, opcoes) {
    return original.call(this, locales, comFuso(opcoes));
  };
}

const DateTimeFormatOriginal = Intl.DateTimeFormat;
function DateTimeFormatBrasilia(locales, opcoes) {
  return new DateTimeFormatOriginal(locales, comFuso(opcoes));
}
DateTimeFormatBrasilia.prototype = DateTimeFormatOriginal.prototype;
DateTimeFormatBrasilia.supportedLocalesOf = DateTimeFormatOriginal.supportedLocalesOf.bind(DateTimeFormatOriginal);
Intl.DateTimeFormat = DateTimeFormatBrasilia;
