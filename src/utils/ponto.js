// Textos e formatação do ponto. As regras e contas ficam no backend
// (backend-agarramais/src/utils/ponto.js).
import { useEffect, useState } from "react";

export const TIPOS_BATIDA = {
  ENTRADA: { rotulo: "Entrada", curto: "Entrada", acao: "Começar o dia", icone: "🟢", cor: "bg-emerald-500" },
  SAIDA_ALMOCO: { rotulo: "Saída p/ almoço", curto: "Almoço", acao: "Sair para o almoço", icone: "🍽️", cor: "bg-amber-500" },
  VOLTA_ALMOCO: { rotulo: "Volta do almoço", curto: "Volta", acao: "Voltar do almoço", icone: "↩️", cor: "bg-sky-500" },
  SAIDA: { rotulo: "Saída", curto: "Saída", acao: "Encerrar o dia", icone: "🔴", cor: "bg-rose-500" },
};
export const ORDEM_TIPOS = ["ENTRADA", "SAIDA_ALMOCO", "VOLTA_ALMOCO", "SAIDA"];

// Situação de agora (painel do admin)
export const STATUS_AGORA = {
  TRABALHANDO: { rotulo: "Trabalhando", icone: "🟢", fundo: "bg-emerald-50 border-emerald-300", texto: "text-emerald-700", ponto: "bg-emerald-500" },
  ALMOCO: { rotulo: "Almoçando", icone: "🍽️", fundo: "bg-amber-50 border-amber-300", texto: "text-amber-700", ponto: "bg-amber-500" },
  ATRASADO: { rotulo: "Atrasado", icone: "⏰", fundo: "bg-rose-50 border-rose-300", texto: "text-rose-700", ponto: "bg-rose-500" },
  PENDENTE: { rotulo: "Esqueceu a saída", icone: "⚠️", fundo: "bg-orange-50 border-orange-300", texto: "text-orange-700", ponto: "bg-orange-500" },
  AGUARDANDO: { rotulo: "Ainda não chegou", icone: "⏳", fundo: "bg-slate-50 border-slate-200", texto: "text-slate-600", ponto: "bg-slate-400" },
  ENCERROU: { rotulo: "Encerrou o dia", icone: "✅", fundo: "bg-gray-50 border-gray-200", texto: "text-gray-600", ponto: "bg-gray-400" },
  FOLGA: { rotulo: "Folga", icone: "😴", fundo: "bg-indigo-50 border-indigo-200", texto: "text-indigo-600", ponto: "bg-indigo-300" },
  FERIAS: { rotulo: "Férias", icone: "🏖️", fundo: "bg-cyan-50 border-cyan-200", texto: "text-cyan-700", ponto: "bg-cyan-400" },
};
export const ORDEM_STATUS = ["ATRASADO", "PENDENTE", "ALMOCO", "TRABALHANDO", "AGUARDANDO", "ENCERROU", "FOLGA", "FERIAS"];

// Situação de cada dia (espelho do mês)
export const SITUACAO_DIA = {
  COMPLETO: { rotulo: "OK", classe: "bg-emerald-100 text-emerald-800" },
  EM_ANDAMENTO: { rotulo: "Agora", classe: "bg-sky-100 text-sky-800" },
  INCOMPLETO: { rotulo: "Falta batida", classe: "bg-orange-100 text-orange-800" },
  FALTA: { rotulo: "Falta", classe: "bg-rose-100 text-rose-800" },
  AGUARDANDO: { rotulo: "Hoje", classe: "bg-slate-100 text-slate-600" },
  FOLGA: { rotulo: "Folga", classe: "bg-indigo-50 text-indigo-500" },
  FERIAS: { rotulo: "Férias", classe: "bg-cyan-100 text-cyan-800" },
  FERIADO: { rotulo: "Feriado", classe: "bg-purple-100 text-purple-700" },
  FUTURO: { rotulo: "", classe: "" },
  SEM_CADASTRO: { rotulo: "—", classe: "text-gray-400" },
};

export const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// 95 -> "1h35"
export const formatarMinutos = (minutos, { sinal = false } = {}) => {
  const valor = Math.round(Number(minutos) || 0);
  const absoluto = Math.abs(valor);
  const textoFmt = `${Math.floor(absoluto / 60)}h${String(absoluto % 60).padStart(2, "0")}`;
  if (valor < 0) return `-${textoFmt}`;
  return sinal && valor > 0 ? `+${textoFmt}` : textoFmt;
};

// Segundos -> "00:23:41"
export const formatarCronometro = (segundos) => {
  const s = Math.max(0, Math.floor(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return [h, m, s % 60].map((n) => String(n).padStart(2, "0")).join(":");
};

export const formatarHora = (data, { segundos = false } = {}) =>
  data
    ? new Date(data).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        ...(segundos ? { second: "2-digit" } : {}),
        timeZone: "America/Sao_Paulo",
      })
    : "--:--";

export const formatarDataHora = (data) =>
  data
    ? new Date(data).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "America/Sao_Paulo",
      })
    : "-";

// "2026-12-09" -> "09/12"
export const formatarDia = (dia) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : "-");

export const formatarDistancia = (metros) => {
  if (metros === null || metros === undefined) return "-";
  return metros >= 1000 ? `${(metros / 1000).toFixed(1).replace(".", ",")} km` : `${metros} m`;
};

// Distância da batida até a loja mais próxima (null em ajuste do gestor ou
// quando não há loja cadastrada para comparar)
export const temDistancia = (batida) =>
  batida?.distanciaMetros !== null && batida?.distanciaMetros !== undefined;

export const textoDistancia = (batida) =>
  !temDistancia(batida)
    ? ""
    : batida.foraDoLocal
      ? ` (longe ${formatarDistancia(batida.distanciaMetros)})`
      : ` (${formatarDistancia(batida.distanciaMetros)})`;

export const nomeDoMes = (mes) => {
  const [ano, m] = mes.split("-").map(Number);
  const nome = new Date(Date.UTC(ano, m - 1, 15)).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${ano}`;
};

export const mesAtual = () => new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 7);

export const somarMeses = (mes, quantidade) => {
  const [ano, m] = mes.split("-").map(Number);
  const data = new Date(Date.UTC(ano, m - 1 + quantidade, 1));
  return data.toISOString().slice(0, 7);
};

export const linkDoMapa = (latitude, longitude) => `https://www.google.com/maps?q=${latitude},${longitude}`;

// "HH:MM" da batida em Brasília (para os campos de hora)
export const horaDaBatida = (data) => formatarHora(data);

// Resposta da API com a hora em que chegou (para acertar o relógio)
export const comHoraDeChegada = (data) => ({ ...data, recebidoEm: Date.now() });

// Relógio que anda a cada segundo, acertado pela hora do servidor: `dados`
// é a resposta da API passada por comHoraDeChegada (o relógio do celular
// pode estar errado)
export function useRelogio(dados) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const diferenca = dados?.agora && dados?.recebidoEm ? new Date(dados.agora).getTime() - dados.recebidoEm : 0;
  return agora + diferenca;
}

// Permissão de localização: "granted", "prompt", "denied" ou "unknown"
// (alguns navegadores, como o Safari antigo, não informam)
export const consultarPermissaoLocalizacao = async () => {
  try {
    if (!navigator.permissions?.query) return "unknown";
    const resultado = await navigator.permissions.query({ name: "geolocation" });
    return resultado.state;
  } catch {
    return "unknown";
  }
};

// Localização atual (GPS). Rejeita com mensagem amigável e o código do erro.
export const pegarLocalizacao = () =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(Object.assign(new Error("Este aparelho não informa a localização. Use o celular com GPS."), { codigo: 0 }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (posicao) =>
        resolve({
          latitude: posicao.coords.latitude,
          longitude: posicao.coords.longitude,
          precisao: Math.round(posicao.coords.accuracy),
        }),
      (erro) => {
        const mensagens = {
          1: "A localização está bloqueada. Libere a localização para este site e tente de novo.",
          2: "Não foi possível achar sua localização. Ligue o GPS do celular e tente de novo.",
          3: "A localização demorou para responder. Tente de novo.",
        };
        reject(Object.assign(new Error(mensagens[erro.code] || "Não foi possível ler sua localização."), { codigo: erro.code }));
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });

// Planilha (abre no Excel com acentos)
export const baixarCsv = (nomeArquivo, linhas) => {
  const conteudo = linhas
    .map((linha) =>
      linha
        .map((celula) => {
          const valor = String(celula ?? "");
          return /[";\n]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor;
        })
        .join(";"),
    )
    .join("\n");
  const blob = new Blob([`\uFEFF${conteudo}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeArquivo;
  link.click();
  URL.revokeObjectURL(url);
};

const escaparHtml = (valor) =>
  String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// PDF: monta a folha num iframe escondido e abre a impressão do navegador
// ("Salvar como PDF"). O título vira o nome sugerido do arquivo.
export const imprimirPdf = ({ titulo, subtitulo = "", cabecalho, linhas, resumo = [], colunasNumericas = [] }) => {
  const numerica = new Set(colunasNumericas);
  const th = cabecalho
    .map((c, i) => `<th class="${numerica.has(i) ? "num" : ""}">${escaparHtml(c)}</th>`)
    .join("");
  const tr = linhas
    .map(
      (linha) =>
        `<tr>${linha
          .map((c, i) => `<td class="${numerica.has(i) ? "num" : ""}">${escaparHtml(c)}</td>`)
          .join("")}</tr>`,
    )
    .join("");
  const blocoResumo = resumo.length
    ? `<div class="resumo">${resumo
        .map(([rotulo, valor]) => `<div><span>${escaparHtml(rotulo)}</span><b>${escaparHtml(valor)}</b></div>`)
        .join("")}</div>`
    : "";
  const gerado = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<title>${escaparHtml(titulo)}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 0; font-size: 9pt; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #f2a20c; padding-bottom: 6px; margin-bottom: 10px; }
  h1 { font-size: 15pt; margin: 0; }
  .sub { color: #555; font-size: 9pt; margin-top: 2px; }
  .marca { font-weight: 900; color: #b86f00; font-size: 11pt; text-align: right; }
  .gerado { color: #888; font-size: 7.5pt; text-align: right; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  th { background: #f6f1e4; text-align: left; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .3px; color: #555; padding: 5px 4px; border-bottom: 1px solid #d9cfb6; }
  td { padding: 4px; border-bottom: 1px solid #eee; vertical-align: top; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  tbody tr:nth-child(even) td { background: #fbfaf7; }
  .num { text-align: right; white-space: nowrap; }
  .resumo { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 12px; padding: 8px 10px; border: 1px solid #e5dcc4; border-radius: 6px; background: #fdfaf2; }
  .resumo div { display: flex; gap: 6px; }
  .resumo span { color: #666; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
</style></head><body>
<header>
  <div><h1>${escaparHtml(titulo)}</h1>${subtitulo ? `<div class="sub">${escaparHtml(subtitulo)}</div>` : ""}</div>
  <div><div class="marca">Agarra Mais</div><div class="gerado">Gerado em ${escaparHtml(gerado)}</div></div>
</header>
<table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>
${blocoResumo}
</body></html>`);
  doc.close();
  setTimeout(() => {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    setTimeout(() => iframe.remove(), 60000);
  }, 250);
};

// Como pagar cada tipo de dia (mesmo padrão do backend, REGRAS_PADRAO)
export const REGRAS_PADRAO = {
  normal: { tipo: "HORA_EXTRA", percentual: 50 },
  sabado: { tipo: "SALARIO" },
  domingo: { tipo: "SALARIO" },
  feriado: { tipo: "HORA_EXTRA", percentual: 100 },
  folga: { tipo: "HORA_EXTRA", percentual: 100 },
};
export const CATEGORIAS_PAGAMENTO = [
  { chave: "normal", icone: "📅", rotulo: "Dia normal", dica: "Horas a mais além da jornada", semDiaria: true },
  { chave: "sabado", icone: "🗓️", rotulo: "Sábado", dica: "Quando trabalha no sábado" },
  { chave: "domingo", icone: "☀️", rotulo: "Domingo", dica: "Quando trabalha no domingo" },
  { chave: "feriado", icone: "🎉", rotulo: "Feriado", dica: "Nacionais + os cadastrados em Ponto › Feriados" },
  { chave: "folga", icone: "😴", rotulo: "Folga", dica: "Dia fora da escala (dias não marcados acima)" },
];
// Junta o que veio do cadastro com o padrão
export const regrasCompletas = (regras) =>
  Object.fromEntries(Object.entries(REGRAS_PADRAO).map(([chave, padrao]) => [chave, { ...padrao, ...(regras?.[chave] || {}) }]));

export const formatarReais = (valor) =>
  Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// "Hora extra 50%", "Diária R$ 100,00" ou "Já no salário"
export const descreverRegra = (regra, valores) =>
  regra?.tipo === "HORA_EXTRA"
    ? `Hora extra ${regra.percentual}%`
    : regra?.tipo === "DIARIA"
      ? `Diária ${formatarReais(regra.valor || valores?.valorDiaria)}`
      : "Já no salário";

// Cadastro do usuário (perfil Girakids): jornada padrão e conversões
export const JORNADA_PADRAO = {
  almocoMinutos: 60,
  diasTrabalho: [1, 2, 3, 4, 5, 6],
  horarioEntrada: "09:00",
  horarioSaida: "18:00",
  salario: "",
  // Usuário novo já vem batendo ponto (dá para desligar no cadastro)
  batePonto: true,
};
// "08:48" -> 528; inválido -> 0
export const horaParaMinutos = (hora) => {
  const achou = String(hora || "").match(/^(\d{1,2}):([0-5]\d)$/);
  return achou ? Number(achou[1]) * 60 + Number(achou[2]) : 0;
};
// 528 -> "08:48" (passa da meia-noite volta para 00:00)
export const minutosParaHora = (minutos) => {
  const m = ((Math.round(minutos) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

// Horas de trabalho por dia: da entrada à saída, menos o almoço (mesma conta
// do backend). Saída menor que a entrada = vira a noite. 0 se faltar horário.
export const calcularJornada = (entrada, saida, almocoMinutos) => {
  if (!/^\d{2}:\d{2}$/.test(entrada || "") || !/^\d{2}:\d{2}$/.test(saida || "")) return 0;
  const total = (horaParaMinutos(saida) - horaParaMinutos(entrada) + 1440) % 1440;
  return total - (Number(almocoMinutos) || 0);
};

// Horas do mês (CLT): horas da semana x 5 (44h = 220h) — mesma conta do backend
export const horasMensais = (jornadaMinutos, diasPorSemana) =>
  Math.round((Number(jornadaMinutos) / 60) * Number(diasPorSemana) * 5);
// Valor da hora = salário / horas do mês
export const valorDaHora = (salario, jornadaMinutos, diasPorSemana) => {
  const s = Number(String(salario ?? "").replace(",", "."));
  const horas = horasMensais(jornadaMinutos, diasPorSemana);
  return s > 0 && horas > 0 ? s / horas : 0;
};

export const mensagemDeErro = (erro, padrao) => erro?.response?.data?.error || erro?.message || padrao;
