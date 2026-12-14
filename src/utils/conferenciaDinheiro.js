// Conferência do dinheiro registrado com a trocadora (Blynk), mês a mês.

// O registro é do mês de referência (início 01, fim no último dia): o meio
// do período cai sempre dentro dele, sem depender do fuso.
export const mesDoRegistro = (r) => {
  const meio = new Date((new Date(r.inicio).getTime() + new Date(r.fim).getTime()) / 2);
  return { ano: meio.getUTCFullYear(), mes: meio.getUTCMonth() + 1 };
};

// Diferença aceitável: 2% do dinheiro do Blynk no período, no mínimo R$ 30
export const situacao = (dif, base) => {
  const folga = Math.max(30, Math.abs(base) * 0.02);
  if (Math.abs(dif) <= folga) return "ok";
  return Math.abs(dif) <= Math.max(150, Math.abs(base) * 0.1) ? "atencao" : "erro";
};
export const montarLoja = (trocadora, registros, ano, mesAtual) => {
  const meses = [];
  let acumulado = 0;
  let anterior = null;
  for (const m of trocadora.meses || []) {
    if (m.ano !== ano || m.total == null || m.mes > mesAtual) continue;
    const doMes = registros.filter((r) => {
      const ref = mesDoRegistro(r);
      return ref.ano === ano && ref.mes === m.mes;
    });
    const dinheiro = doMes.reduce((s, r) => s + Number(r.valorDinheiro || 0), 0);
    const cartaoPix = doMes.reduce((s, r) => s + Number(r.valorCartaoPix || 0), 0);
    const aberto = m.mes === mesAtual;
    if (!doMes.length && !aberto && !Number(m.total)) continue; // trocadora ainda não estava lá
    const dif = dinheiro - Number(m.dinheiro || 0);
    const linha = {
      mes: m.mes,
      aberto,
      semRegistro: !doMes.length,
      // tem registro (do cartão/pix) mas o dinheiro não foi lançado
      semDinheiro: doMes.length > 0 && dinheiro === 0 && Number(m.dinheiro || 0) > 0,
      dinheiro,
      blynkDinheiro: Number(m.dinheiro || 0),
      dif,
      cartaoPix,
      blynkCartaoPix: Number(m.cartaoPix || 0),
      difCartao: cartaoPix - Number(m.cartaoPix || 0),
      lancadoEm: doMes.map((r) => r.createdAt).sort().pop() || null,
    };
    if (!aberto) {
      acumulado += dif;
      linha.acumulado = acumulado;
      if (anterior) {
        linha.comAnterior = dif + anterior.dif;
        linha.baseComAnterior = linha.blynkDinheiro + anterior.blynkDinheiro;
      }
      anterior = linha;
    }
    meses.push(linha);
  }
  const fechados = meses.filter((l) => !l.aberto);
  fechados.forEach((l, i) => Object.assign(l, lerMes(l, fechados[i - 1], fechados[i + 1])));
  const problemas = fechados.filter((l) => l.tom === "erro").length;
  const blynkAno = fechados.reduce((s, l) => s + l.blynkDinheiro, 0);
  return {
    id: trocadora.id,
    nome: trocadora.loja?.nome || "Loja",
    erro: trocadora.erro || null,
    meses,
    acumulado,
    blynkAno,
    registradoAno: fechados.reduce((s, l) => s + l.dinheiro, 0),
    problemas,
    ...lerLoja(acumulado, blynkAno, problemas),
  };
};

const reais = (v) => Number(Math.abs(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

// Dias entre o fim do mês de referência e o lançamento do fechamento
export const diasDepoisDoMes = (linha, ano) => {
  if (!linha.lancadoEm) return null;
  // dia 1 do mês seguinte, 00:00 em Brasília
  const fimMes = new Date(`${new Date(Date.UTC(ano, linha.mes, 1)).toISOString().slice(0, 10)}T00:00:00-03:00`);
  return Math.floor((new Date(linha.lancadoEm) - fimMes) / 86400000) + 1;
};

// O que aconteceu no mês, em palavras. tom: ok | compensa | atencao | erro
const lerMes = (l, anterior, proximo) => {
  const avisos = [];
  if (Math.abs(l.difCartao) >= 1)
    avisos.push(`Cartão/pix registrado (${reais(l.cartaoPix)}) diferente da trocadora (${reais(l.blynkCartaoPix)}).`);
  if (l.semRegistro)
    return { tom: "erro", titulo: "Fechamento não registrado", explicacao: "Nada foi lançado em Registrar Dinheiro para este mês.", avisos };
  if (l.semDinheiro)
    return {
      tom: "erro",
      titulo: "Dinheiro não lançado",
      explicacao: `O fechamento tem só o cartão/pix. A trocadora contou ${reais(l.blynkDinheiro)} em dinheiro.`,
      avisos,
    };
  if (avisos.length) return { tom: "erro", titulo: "Cartão/pix diferente", explicacao: avisos[0], avisos: [] };
  if (situacao(l.dif, l.blynkDinheiro) === "ok") return { tom: "ok", titulo: "Bateu", explicacao: "O dinheiro registrado é o que a trocadora contou.", avisos };
  const mais = l.dif > 0;
  const comAnt = anterior && situacao(l.dif + anterior.dif, l.blynkDinheiro + anterior.blynkDinheiro) === "ok" && Math.sign(anterior.dif) !== Math.sign(l.dif);
  const comProx = proximo && situacao(l.dif + proximo.dif, l.blynkDinheiro + proximo.blynkDinheiro) === "ok" && Math.sign(proximo.dif) !== Math.sign(l.dif);
  if (comAnt)
    return {
      tom: "compensa",
      titulo: mais ? "Veio a mais, cobre o mês anterior" : "Veio a menos, o mês anterior veio a mais",
      explicacao: mais
        ? `Registrou ${reais(l.dif)} a mais: são os dias que faltaram no fechamento do mês anterior. Somando os dois meses, bate.`
        : `Registrou ${reais(l.dif)} a menos porque o fechamento anterior já levou alguns dias deste mês. Somando os dois meses, bate.`,
      avisos,
    };
  if (comProx)
    return {
      tom: "compensa",
      titulo: mais ? "Veio a mais, compensa no mês seguinte" : "Veio a menos, volta no mês seguinte",
      explicacao: mais
        ? `Registrou ${reais(l.dif)} a mais (o fechamento pegou dias do mês seguinte). O mês seguinte vem a menos e, somando os dois, bate.`
        : `Registrou ${reais(l.dif)} a menos (o fechamento foi antes do fim do mês). O mês seguinte traz a diferença e, somando os dois, bate.`,
      avisos,
    };
  return {
    tom: situacao(l.dif, l.blynkDinheiro) === "erro" ? "erro" : "atencao",
    titulo: mais ? `Sobrou ${reais(l.dif)}` : `Faltou ${reais(l.dif)}`,
    explicacao: mais
      ? `Registrou ${reais(l.dif)} a mais do que a trocadora contou, e nenhum mês vizinho compensa.`
      : `Registrou ${reais(l.dif)} a menos do que a trocadora contou, e nenhum mês vizinho compensa.`,
    avisos,
  };
};

const lerLoja = (acumulado, blynkAno, problemas) => {
  if (problemas) return { tom: "erro", resumo: `${problemas} ${problemas > 1 ? "meses" : "mês"} para conferir` };
  const s = situacao(acumulado, blynkAno);
  if (s === "ok") return { tom: "ok", resumo: "A conta do ano está fechando" };
  return { tom: s, resumo: acumulado < 0 ? `Faltando ${reais(acumulado)} no ano` : `Sobrando ${reais(acumulado)} no ano` };
};
