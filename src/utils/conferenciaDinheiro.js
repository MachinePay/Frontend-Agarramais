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
  return {
    id: trocadora.id,
    nome: trocadora.loja?.nome || "Loja",
    erro: trocadora.erro || null,
    meses,
    acumulado,
    blynkAno: fechados.reduce((s, l) => s + l.blynkDinheiro, 0),
    problemas: fechados.filter((l) => l.semRegistro || l.semDinheiro || Math.abs(l.difCartao) >= 1).length,
  };
};

