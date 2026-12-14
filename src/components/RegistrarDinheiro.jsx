import React, { useEffect, useRef, useState } from "react";
import Swal from "sweetalert2";
import api from "../services/api";
import CampoDinheiro from "./CampoDinheiro";
import { hojeBrasiliaData } from "../utils/dataBrasilia";

const NOMES_MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
const nomeMes = (anoMes) => {
  if (!anoMes) return "";
  const [ano, mes] = anoMes.split("-").map(Number);
  return `${NOMES_MESES[mes - 1]} de ${ano}`;
};
const virgula = (n) => Number(n || 0).toFixed(2).replace(".", ",");
const reais = (n) =>
  Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataCurta = (d) => (d ? new Date(d).toLocaleDateString("pt-BR") : "");

const RegistrarDinheiro = ({
  lojas,
  maquinas,
  onSubmit,
  onSubmitLote,
  registrosPorChave,
  onVoltar,
}) => {
  const obterMesAnteriorPadrao = () => {
    const hoje = hojeBrasiliaData();
    const mesAnterior = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
    const ano = mesAnterior.getFullYear();
    const mes = String(mesAnterior.getMonth() + 1).padStart(2, "0");

    return `${ano}-${mes}`;
  };

  const [lojaSelecionada, setLojaSelecionada] = useState("");
  const [maquinaSelecionada, setMaquinaSelecionada] = useState("");
  const [registrarTotalLoja, setRegistrarTotalLoja] = useState(false);
  // "Todas as máquinas": um campo para cada máquina da loja
  const [todasMaquinas, setTodasMaquinas] = useState(false);
  const [lote, setLote] = useState({});
  const [mesReferencia, setMesReferencia] = useState(obterMesAnteriorPadrao);
  const [valorDinheiro, setValorDinheiro] = useState("");
  const [valorCartaoPix, setValorCartaoPix] = useState("");
  const [percentualTaxaCartaoMedia, setPercentualTaxaCartaoMedia] =
    useState("");
  const [observacoes, setObservacoes] = useState("");
  const [gastosVariaveis, setGastosVariaveis] = useState([]);
  const [consultandoMachinePay, setConsultandoMachinePay] = useState(false);
  const [erroMachinePay, setErroMachinePay] = useState("");
  const [resumoMachinePay, setResumoMachinePay] = useState(null);
  // Trocadora de fichas da loja (Blynk): cartão/pix e dinheiro do mês
  // quando registra o total da loja.
  const [consultandoBlynk, setConsultandoBlynk] = useState(false);
  const [erroBlynk, setErroBlynk] = useState("");
  const [resumoBlynk, setResumoBlynk] = useState(null);
  // Trava contra clique duplo: o ref bloqueia na hora (o state só atualiza
  // no próximo render, então dois cliques seguidos passariam pelo state).
  const enviandoRef = useRef(false);
  const [enviando, setEnviando] = useState(false);

  const obterPeriodoDoMes = (valorMes) => {
    if (!valorMes) return null;

    const [anoTexto, mesTexto] = valorMes.split("-");
    const ano = Number(anoTexto);
    const mes = Number(mesTexto);

    if (
      !Number.isInteger(ano) ||
      !Number.isInteger(mes) ||
      mes < 1 ||
      mes > 12
    ) {
      return null;
    }

    const inicio = new Date(ano, mes - 1, 1, 0, 0, 0);
    const fim = new Date(ano, mes, 0, 23, 59, 59);

    const formatarDataHoraLocal = (data) => {
      const pad = (numero) => String(numero).padStart(2, "0");

      return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}T${pad(data.getHours())}:${pad(data.getMinutes())}:${pad(data.getSeconds())}`;
    };

    return {
      inicio: formatarDataHoraLocal(inicio),
      fim: formatarDataHoraLocal(fim),
    };
  };

  const parseLocaleNumber = (value) => {
    if (value === "" || value === null || value === undefined) return null;

    const raw = String(value).trim();
    if (!raw) return null;

    // Aceita formatos como 10,50 e 1.234,56 sem quebrar o parse no backend.
    const normalized = raw.includes(",")
      ? raw.replace(/\./g, "").replace(",", ".")
      : raw;
    const parsed = Number(normalized);

    return Number.isFinite(parsed) ? parsed : null;
  };

  const handleAddGasto = () => {
    setGastosVariaveis([
      ...gastosVariaveis,
      { nome: "", valor: "", observacao: "" },
    ]);
  };

  const handleRemoveGasto = (idx) => {
    setGastosVariaveis(gastosVariaveis.filter((_, i) => i !== idx));
  };

  const handleChangeGasto = (idx, field, value) => {
    setGastosVariaveis(
      gastosVariaveis.map((g, i) => (i === idx ? { ...g, [field]: value } : g)),
    );
  };

  const handleLojaChange = (e) => {
    setLojaSelecionada(e.target.value);
    setMaquinaSelecionada("");
  };

  const consultarMachinePay = async () => {
    const periodoSelecionado = obterPeriodoDoMes(mesReferencia);
    if (
      registrarTotalLoja ||
      !maquinaSelecionada ||
      !periodoSelecionado
    ) {
      setResumoMachinePay(null);
      setErroMachinePay("");
      return;
    }

    try {
      setConsultandoMachinePay(true);
      setErroMachinePay("");
      const response = await api.get("/registro-dinheiro/machine-pay", {
        params: {
          maquinaId: maquinaSelecionada,
          inicio: periodoSelecionado.inicio,
          fim: periodoSelecionado.fim,
          // Só o que ainda não foi fechado na CompactPay.
          apenasAbertas: 1,
        },
      });

      setValorCartaoPix(response.data.cartaoPix.toFixed(2).replace(".", ","));
      // A CompactPay não informa a taxa de cada venda; nesse caso mantém a
      // taxa média digitada em vez de zerar.
      if (response.data.fonte !== "compactPay") {
        setPercentualTaxaCartaoMedia(
          response.data.percentualTaxaMedia.toFixed(4).replace(".", ","),
        );
      }
      setResumoMachinePay(response.data);
    } catch (error) {
      setResumoMachinePay(null);
      setErroMachinePay(
        error.response?.data?.error ||
          "Não foi possível buscar os valores na Machine Pay/CompactPay.",
      );
    } finally {
      setConsultandoMachinePay(false);
    }
  };

  useEffect(() => {
    const timeout = setTimeout(() => {
      consultarMachinePay();
    }, 350);

    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maquinaSelecionada, mesReferencia, registrarTotalLoja]);

  const consultarBlynk = async () => {
    if (!registrarTotalLoja || !lojaSelecionada || !mesReferencia) {
      setResumoBlynk(null);
      setErroBlynk("");
      return;
    }

    try {
      setConsultandoBlynk(true);
      setErroBlynk("");
      const response = await api.get(
        `/blynk/lojas/${lojaSelecionada}/resumo`,
        { params: { mes: mesReferencia } },
      );
      const mes = response.data.mesReferencia;
      setResumoBlynk(response.data);
      if (mes) {
        setValorCartaoPix(Number(mes.cartaoPix).toFixed(2).replace(".", ","));
      }
    } catch (error) {
      setResumoBlynk(null);
      // Loja sem trocadora no Blynk: só avisa, o valor é digitado à mão.
      setErroBlynk(
        error.response?.data?.error ||
          "Não foi possível buscar os valores da trocadora no Blynk.",
      );
    } finally {
      setConsultandoBlynk(false);
    }
  };

  useEffect(() => {
    const timeout = setTimeout(() => {
      consultarBlynk();
    }, 350);

    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lojaSelecionada, mesReferencia, registrarTotalLoja]);

  const registrosDe = (alvo) =>
    (lojaSelecionada &&
      registrosPorChave?.get(`${lojaSelecionada}|${alvo}|${mesReferencia}`)) ||
    [];
  const maquinasGeradoras = (maquinas || []).filter(
    // Só máquinas marcadas como "geradora de dinheiro" no cadastro
    (m) => m.lojaId === lojaSelecionada && m.geradoraDinheiro,
  );

  // Modo "todas": monta a lista e busca o cartão/pix de cada máquina
  useEffect(() => {
    if (!todasMaquinas || !lojaSelecionada) {
      setLote({});
      return undefined;
    }
    const periodo = obterPeriodoDoMes(mesReferencia);
    if (!periodo) return undefined;
    let cancelado = false;
    const inicial = {};
    for (const m of maquinasGeradoras) {
      const ja =
        registrosPorChave?.get(`${lojaSelecionada}|${m.id}|${mesReferencia}`) ||
        [];
      inicial[m.id] = {
        incluir: ja.length === 0,
        dinheiro: "",
        cartaoPix: "",
        taxa: "",
        status: "carregando",
        erro: "",
      };
    }
    setLote(inicial);
    (async () => {
      for (const m of maquinasGeradoras) {
        if (cancelado) return;
        try {
          const { data } = await api.get("/registro-dinheiro/machine-pay", {
            params: {
              maquinaId: m.id,
              inicio: periodo.inicio,
              fim: periodo.fim,
              apenasAbertas: 1,
            },
          });
          if (cancelado) return;
          if (!data || !Number.isFinite(Number(data.cartaoPix))) {
            throw new Error("resposta vazia");
          }
          const fonte = data.fonte || "machinePay";
          const cartaoLido = virgula(data.cartaoPix);
          const taxaLida =
            fonte !== "compactPay"
              ? Number(data.percentualTaxaMedia || 0)
                  .toFixed(4)
                  .replace(".", ",")
              : "";
          setLote((l) =>
            l[m.id]
              ? {
                  ...l,
                  [m.id]: {
                    ...l[m.id],
                    status: "ok",
                    fonte,
                    cartaoPix: l[m.id].cartaoPix || cartaoLido,
                    taxa: l[m.id].taxa || taxaLida,
                  },
                }
              : l,
          );
        } catch (error) {
          if (cancelado) return;
          setLote((l) =>
            l[m.id]
              ? {
                  ...l,
                  [m.id]: {
                    ...l[m.id],
                    status: "erro",
                    erro:
                      error.response?.data?.error ||
                      "Sem leitura da Machine Pay/CompactPay",
                  },
                }
              : l,
          );
        }
      }
    })();
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todasMaquinas, lojaSelecionada, mesReferencia]);

  // Depois de salvar, os registros recarregam: desmarca o que ficou verde
  useEffect(() => {
    if (!todasMaquinas) return;
    setLote((l) => {
      let mudou = false;
      const novo = { ...l };
      for (const id of Object.keys(l)) {
        const ja =
          registrosPorChave?.get(`${lojaSelecionada}|${id}|${mesReferencia}`) ||
          [];
        if (ja.length && l[id].incluir && l[id].salvo) {
          novo[id] = { ...l[id], incluir: false };
          mudou = true;
        }
      }
      return mudou ? novo : l;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registrosPorChave]);

  const mudarLote = (id, campo, valor) =>
    setLote((l) => ({ ...l, [id]: { ...l[id], [campo]: valor } }));

  const enviarLote = async () => {
    const periodo = obterPeriodoDoMes(mesReferencia);
    const marcadas = maquinasGeradoras.filter((m) => lote[m.id]?.incluir);
    if (!periodo || marcadas.length === 0) {
      Swal.fire("Nenhuma máquina marcada", "Marque ao menos uma máquina para registrar.", "info");
      return;
    }
    const lista = [];
    for (const m of marcadas) {
      const item = lote[m.id];
      const dinheiro = parseLocaleNumber(item.dinheiro);
      const cartao = parseLocaleNumber(item.cartaoPix);
      const taxa = parseLocaleNumber(item.taxa);
      if (
        (item.dinheiro !== "" && dinheiro === null) ||
        (item.cartaoPix !== "" && cartao === null) ||
        (item.taxa !== "" && taxa === null)
      ) {
        Swal.fire("Valor inválido", `Confira os valores de ${m.nome}.`, "warning");
        return;
      }
      lista.push({
        maquinaId: m.id,
        nome: m.nome,
        total: (dinheiro || 0) + (cartao || 0),
        jaTinha: registrosDe(m.id).length > 0,
        dados: {
          loja: lojaSelecionada,
          maquina: m.id,
          registrarTotalLoja: false,
          inicio: periodo.inicio,
          fim: periodo.fim,
          valorDinheiro: dinheiro,
          valorCartaoPix: cartao,
          percentualTaxaCartaoMedia: taxa,
          observacoes: observacoes === "" ? null : observacoes,
          gastosVariaveis: [],
        },
      });
    }
    const repetidas = lista.filter((i) => i.jaTinha);
    const confirmacao = await Swal.fire({
      icon: repetidas.length ? "warning" : "question",
      title: `Registrar ${lista.length} máquina${lista.length === 1 ? "" : "s"}?`,
      html: `<p style="font-size:14px">${nomeMes(mesReferencia)}</p><table style="width:100%;font-size:13px;margin-top:8px">${lista
        .map(
          (i) =>
            `<tr><td style="text-align:left;padding:2px 4px">${i.jaTinha ? "⚠️ " : ""}${i.nome}</td><td style="text-align:right;padding:2px 4px;white-space:nowrap">${reais(i.total)}</td></tr>`,
        )
        .join("")}<tr style="font-weight:700;border-top:1px solid #ddd"><td style="text-align:left;padding:4px">Total</td><td style="text-align:right;padding:4px">${reais(
        lista.reduce((t, i) => t + i.total, 0),
      )}</td></tr></table>${
        repetidas.length
          ? `<p style="font-size:13px;color:#b45309;margin-top:10px">⚠️ ${repetidas.length} já tinha${repetidas.length === 1 ? "" : "m"} registro neste mês: vai ficar um segundo registro.</p>`
          : ""
      }`,
      showCancelButton: true,
      confirmButtonText: "Registrar",
      cancelButtonText: "Voltar",
      confirmButtonColor: "#e8940a",
    });
    if (!confirmacao.isConfirmed) return;

    enviandoRef.current = true;
    setEnviando(true);
    try {
      const resultado = await onSubmitLote?.(lista);
      if (resultado?.ok?.length) {
        setLote((l) => {
          const novo = { ...l };
          for (const id of resultado.ok)
            if (novo[id]) novo[id] = { ...novo[id], incluir: false, salvo: true };
          return novo;
        });
      }
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviandoRef.current) return;
    if (todasMaquinas && !registrarTotalLoja) {
      await enviarLote();
      return;
    }
    const periodoSelecionado = obterPeriodoDoMes(mesReferencia);

    // Garantir que campos obrigatórios estejam preenchidos corretamente
    if (!lojaSelecionada || !periodoSelecionado) {
      alert("Preencha todos os campos obrigatórios: loja e mês de fechamento.");
      return;
    }

    const dinheiroNumero = parseLocaleNumber(valorDinheiro);
    const cartaoPixNumero = parseLocaleNumber(valorCartaoPix);
    const taxaMediaNumero = parseLocaleNumber(percentualTaxaCartaoMedia);

    if (valorDinheiro !== "" && dinheiroNumero === null) {
      alert("Valor de dinheiro inválido.");
      return;
    }

    if (valorCartaoPix !== "" && cartaoPixNumero === null) {
      alert("Valor de cartão/pix inválido.");
      return;
    }

    if (percentualTaxaCartaoMedia !== "" && taxaMediaNumero === null) {
      alert("Taxa média de cartão inválida.");
      return;
    }

    const gastosNormalizados = registrarTotalLoja
      ? gastosVariaveis.map((gasto) => ({
          ...gasto,
          valor: parseLocaleNumber(gasto.valor),
        }))
      : [];

    if (gastosNormalizados.some((gasto) => gasto.valor === null)) {
      alert("Preencha os valores dos gastos variáveis corretamente.");
      return;
    }

    const alvoAtual = registrarTotalLoja ? "loja" : maquinaSelecionada;
    const existentes = alvoAtual ? registrosDe(alvoAtual) : [];
    if (existentes.length) {
      const confirmacao = await Swal.fire({
        icon: "warning",
        title: "Já tem registro neste mês",
        text: `${registrarTotalLoja ? "A loja" : "Essa máquina"} já foi registrada em ${nomeMes(mesReferencia)}. Registrar de novo cria um segundo registro.`,
        showCancelButton: true,
        confirmButtonText: "Registrar mesmo assim",
        cancelButtonText: "Voltar",
        confirmButtonColor: "#e8940a",
      });
      if (!confirmacao.isConfirmed) return;
    }

    enviandoRef.current = true;
    setEnviando(true);
    try {
      await onSubmit({
        loja: lojaSelecionada,
        maquina: registrarTotalLoja ? null : maquinaSelecionada || null,
        registrarTotalLoja,
        inicio: periodoSelecionado.inicio,
        fim: periodoSelecionado.fim,
        valorDinheiro: dinheiroNumero,
        valorCartaoPix: cartaoPixNumero,
        percentualTaxaCartaoMedia: taxaMediaNumero,
        observacoes: observacoes === "" ? null : observacoes,
        gastosVariaveis: gastosNormalizados,
      });
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  const maquinasDaLoja = maquinasGeradoras;
  const modo = registrarTotalLoja ? "loja" : todasMaquinas ? "todas" : "maquina";
  const escolherModo = (m) => {
    setRegistrarTotalLoja(m === "loja");
    setTodasMaquinas(m === "todas");
  };
  const marcadasLote = maquinasGeradoras.filter((m) => lote[m.id]?.incluir);
  const totalLote = marcadasLote.reduce(
    (t, m) =>
      t +
      (parseLocaleNumber(lote[m.id]?.dinheiro) || 0) +
      (parseLocaleNumber(lote[m.id]?.cartaoPix) || 0),
    0,
  );
  const jaRegistradasLote = maquinasGeradoras.filter(
    (m) => registrosDe(m.id).length > 0,
  ).length;
  const existentesAlvo =
    modo === "loja"
      ? registrosDe("loja")
      : modo === "maquina" && maquinaSelecionada
        ? registrosDe(maquinaSelecionada)
        : [];
  const totalDigitado =
    (parseLocaleNumber(valorDinheiro) || 0) +
    (parseLocaleNumber(valorCartaoPix) || 0);
  const rotulo = "mb-1 block text-sm font-semibold text-gray-700";
  const campo = "input-field";
  const avisoIntegracao =
    "mt-3 rounded-xl border px-3 py-2.5 text-sm leading-relaxed";

  return (
    <form
      onSubmit={handleSubmit}
      className="flex max-h-[90vh] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
    >
      {/* Cabeçalho */}
      <div className="border-b border-gray-100 bg-linear-to-r from-amber-50 to-white px-5 py-4 sm:px-6">
        <h2 className="flex items-center gap-2 text-xl font-bold text-gray-900">
          <span aria-hidden="true">💰</span> Registrar dinheiro
        </h2>
        <p className="mt-0.5 text-sm text-gray-500">
          Fechamento do mês de uma máquina ou da loja inteira.
        </p>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
        {/* 1. Onde */}
        <section>
          <div className="mb-2 text-xs font-bold uppercase tracking-wide text-amber-700">
            1 · Onde
          </div>
          <label className={rotulo} htmlFor="rd-loja">
            Loja
          </label>
          <select
            id="rd-loja"
            value={lojaSelecionada}
            onChange={handleLojaChange}
            required
            className={campo}
          >
            <option value="">Selecione a loja</option>
            {lojas &&
              lojas.map((loja) => (
                <option key={loja.id} value={loja.id}>
                  {loja.nome}
                </option>
              ))}
          </select>

          <div
            role="radiogroup"
            aria-label="O que registrar"
            className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1 text-xs font-semibold sm:text-sm"
          >
            {[
              { valor: "maquina", texto: "🎰 Uma máquina" },
              { valor: "todas", texto: "🎰🎰 Todas" },
              { valor: "loja", texto: "🏪 Loja inteira" },
            ].map((op) => (
              <button
                key={op.valor}
                type="button"
                role="radio"
                aria-checked={modo === op.valor}
                onClick={() => escolherModo(op.valor)}
                className={`rounded-lg px-2 py-2 transition ${
                  modo === op.valor
                    ? "bg-white text-gray-900 shadow-sm"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                {op.texto}
              </button>
            ))}
          </div>

          {modo === "maquina" && (
            <div className="mt-3">
              <label className={rotulo} htmlFor="rd-maquina">
                Máquina
              </label>
              <select
                id="rd-maquina"
                value={maquinaSelecionada}
                onChange={(e) => setMaquinaSelecionada(e.target.value)}
                className={campo}
                disabled={!lojaSelecionada}
              >
                <option value="">
                  {lojaSelecionada
                    ? "Selecione a máquina"
                    : "Escolha a loja primeiro"}
                </option>
                {maquinasDaLoja.map((maquina) => {
                  const ja = registrosDe(maquina.id).length > 0;
                  return (
                    <option
                      key={maquina.id}
                      value={maquina.id}
                      style={ja ? { color: "#047857" } : undefined}
                    >
                      {ja ? "✅ " : ""}
                      {maquina.nome}
                      {ja ? " · já registrada" : ""}
                    </option>
                  );
                })}
              </select>
              {lojaSelecionada && maquinasDaLoja.length === 0 && (
                <p className="mt-1 text-xs text-gray-500">
                  Nenhuma máquina desta loja está marcada como geradora de
                  dinheiro.
                </p>
              )}
              {lojaSelecionada && maquinasDaLoja.length > 0 && (
                <p className="mt-1 text-xs text-gray-500">
                  {maquinasDaLoja.filter((m) => registrosDe(m.id).length).length}{" "}
                  de {maquinasDaLoja.length} já registradas em{" "}
                  {nomeMes(mesReferencia)}.
                </p>
              )}
            </div>
          )}

          <div className="mt-3">
            <label className={rotulo} htmlFor="rd-mes">
              Mês do fechamento
            </label>
            <input
              id="rd-mes"
              type="month"
              value={mesReferencia}
              onChange={(e) => setMesReferencia(e.target.value)}
              required
              className={campo}
            />
          </div>

          {existentesAlvo.length > 0 && (
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
              <div className="font-semibold">
                ✅ {modo === "loja" ? "A loja" : "Essa máquina"} já foi
                registrada em {nomeMes(mesReferencia)}
              </div>
              {existentesAlvo.map((r) => (
                <div key={r.id} className="text-xs">
                  {reais(
                    Number(r.valorDinheiro || 0) + Number(r.valorCartaoPix || 0),
                  )}{" "}
                  · lançado em {dataCurta(r.createdAt)}
                </div>
              ))}
              <div className="mt-1 text-xs text-emerald-800">
                Se registrar de novo, fica um segundo registro.
              </div>
            </div>
          )}

          {registrarTotalLoja && lojaSelecionada && (
            <div
              className={`${avisoIntegracao} ${
                erroBlynk
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              {consultandoBlynk && (
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-300 border-t-amber-600" />
                  Buscando valores da trocadora no Blynk…
                </span>
              )}
              {!consultandoBlynk && erroBlynk && (
                <>
                  <div>{erroBlynk}</div>
                  <button
                    type="button"
                    onClick={consultarBlynk}
                    className="mt-2 rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    Tentar novamente
                  </button>
                </>
              )}
              {!consultandoBlynk && resumoBlynk?.mesReferencia && (
                <>
                  <div className="font-semibold">
                    ⚡ Trocadora {resumoBlynk.trocadora?.nome}
                  </div>
                  <div className="mt-1 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-amber-700">Cartão/Pix</div>
                      <div className="font-bold tabular-nums">
                        {reais(resumoBlynk.mesReferencia.cartaoPix)}
                      </div>
                    </div>
                    <div>
                      <div className="text-amber-700">Dinheiro</div>
                      <div className="font-bold tabular-nums">
                        {reais(resumoBlynk.mesReferencia.dinheiro)}
                      </div>
                    </div>
                    <div>
                      <div className="text-amber-700">Total</div>
                      <div className="font-bold tabular-nums">
                        {reais(resumoBlynk.mesReferencia.total)}
                      </div>
                    </div>
                  </div>
                  {resumoBlynk.mesReferencia.origem === "mes_atual_parcial" && (
                    <div className="mt-1 text-xs">
                      Mês ainda aberto: valor acumulado até agora.
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setValorDinheiro(
                        Number(resumoBlynk.mesReferencia.dinheiro)
                          .toFixed(2)
                          .replace(".", ","),
                      )
                    }
                    className="mt-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600"
                  >
                    Usar dinheiro da trocadora
                  </button>
                </>
              )}
            </div>
          )}

          {modo === "maquina" && maquinaSelecionada && (
            <div
              className={`${avisoIntegracao} ${
                erroMachinePay
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-sky-200 bg-sky-50 text-sky-900"
              }`}
            >
              {consultandoMachinePay && (
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-sky-300 border-t-sky-600" />
                  Buscando valores na Machine Pay/CompactPay…
                </span>
              )}
              {!consultandoMachinePay && erroMachinePay && (
                <>
                  <div>{erroMachinePay}</div>
                  <button
                    type="button"
                    onClick={consultarMachinePay}
                    className="mt-2 rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    Tentar novamente
                  </button>
                </>
              )}
              {!consultandoMachinePay &&
                resumoMachinePay &&
                (resumoMachinePay.fonte || "machinePay") === "machinePay" && (
                  <div>
                    <span className="font-semibold">💳 Machine Pay:</span> Bruto
                    com taxas MP {reais(resumoMachinePay.brutoComTaxasMp)} · Pix{" "}
                    {reais(resumoMachinePay.pix)} · Cartão{" "}
                    {reais(resumoMachinePay.cartao)}
                  </div>
                )}
              {!consultandoMachinePay && resumoMachinePay?.fonte === "ambos" && (
                <div>
                  <span className="font-semibold">💳 Machine Pay</span>{" "}
                  {reais(resumoMachinePay.machinePay?.brutoComTaxasMp)} +{" "}
                  <span className="font-semibold">CompactPay</span>{" "}
                  {reais(resumoMachinePay.compactPay?.cartaoPix)} ={" "}
                  <span className="font-bold">
                    {reais(resumoMachinePay.cartaoPix)}
                  </span>
                  <div className="text-xs">
                    Pix {reais(resumoMachinePay.pix)} · Cartão{" "}
                    {reais(resumoMachinePay.cartao)} · App Agarra{" "}
                    {reais(resumoMachinePay.app)}
                  </div>
                </div>
              )}
              {!consultandoMachinePay &&
                resumoMachinePay?.fonte === "compactPay" && (
                  <div>
                    <span className="font-semibold">💳 CompactPay:</span>{" "}
                    Digital {reais(resumoMachinePay.cartaoPix)} · Pix{" "}
                    {reais(resumoMachinePay.pix)} · Cartão{" "}
                    {reais(resumoMachinePay.cartao)} · App Agarra{" "}
                    {reais(resumoMachinePay.app)}
                  </div>
                )}
              {!consultandoMachinePay &&
                (resumoMachinePay?.fonte === "compactPay" ||
                  resumoMachinePay?.fonte === "ambos") && (
                  <>
                    {resumoMachinePay.fisico > 0 &&
                      (resumoMachinePay.maquinaFicha ? (
                        <div className="mt-1 text-xs">
                          Máquina de ficha: {reais(resumoMachinePay.fisico)} em
                          fichas contadas pela placa CompactPay. Não entra no
                          faturamento da máquina (as fichas são vendidas no
                          caixa da loja).
                        </div>
                      ) : (
                        <div className="mt-1 text-xs">
                          Físico contado pela placa CompactPay
                          (noteiro/moedeiro): {reais(resumoMachinePay.fisico)}.
                          Confira com o dinheiro recolhido.
                        </div>
                      ))}
                    <div className="mt-1 text-xs opacity-80">
                      Ao salvar, o fechamento do mês é feito na{" "}
                      {resumoMachinePay.fonte === "ambos"
                        ? "Machine Pay e na CompactPay"
                        : "CompactPay"}
                      .
                    </div>
                  </>
                )}
              {!consultandoMachinePay &&
                (resumoMachinePay?.erros || []).map((item) => (
                  <div
                    key={item.fonte}
                    className="mt-1 font-semibold text-red-700"
                  >
                    ⚠️{" "}
                    {item.fonte === "compactPay" ? "CompactPay" : "Machine Pay"}{" "}
                    não respondeu ({item.erro}). O valor acima está sem ela.
                    Tente novamente antes de salvar.
                  </div>
                ))}
            </div>
          )}
        </section>

        {/* 2. Todas as máquinas */}
        {modo === "todas" && (
          <section className="border-t border-gray-100 pt-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wide text-amber-700">
                2 · Máquinas
              </div>
              {lojaSelecionada && maquinasGeradoras.length > 0 && (
                <div className="text-xs text-gray-500">
                  <span className="font-semibold text-emerald-700">
                    {jaRegistradasLote} já registrada{jaRegistradasLote === 1 ? "" : "s"}
                  </span>{" "}
                  · {maquinasGeradoras.length - jaRegistradasLote} faltando
                </div>
              )}
            </div>
            {!lojaSelecionada && (
              <p className="text-sm text-gray-500">Escolha a loja primeiro.</p>
            )}
            {lojaSelecionada && maquinasGeradoras.length === 0 && (
              <p className="text-sm text-gray-500">
                Nenhuma máquina desta loja está marcada como geradora de
                dinheiro.
              </p>
            )}
            <div className="space-y-2">
              {maquinasGeradoras.map((m) => {
                const item = lote[m.id];
                if (!item) return null;
                const ja = registrosDe(m.id);
                const totalItem =
                  (parseLocaleNumber(item.dinheiro) || 0) +
                  (parseLocaleNumber(item.cartaoPix) || 0);
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-3 transition ${
                      ja.length
                        ? "border-emerald-200 bg-emerald-50/60"
                        : item.incluir
                          ? "border-amber-200 bg-white shadow-sm"
                          : "border-gray-200 bg-gray-50"
                    }`}
                  >
                    <label className="flex cursor-pointer items-start gap-2">
                      <input
                        type="checkbox"
                        checked={item.incluir}
                        onChange={(e) => mudarLote(m.id, "incluir", e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-amber-500"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-gray-900">
                          {m.nome}
                        </span>
                        {ja.length > 0 ? (
                          <span className="block text-xs font-semibold text-emerald-700">
                            ✅ Já registrada em {nomeMes(mesReferencia)}:{" "}
                            {reais(
                              Number(ja[0].valorDinheiro || 0) +
                                Number(ja[0].valorCartaoPix || 0),
                            )}{" "}
                            ({dataCurta(ja[0].createdAt)})
                          </span>
                        ) : (
                          <span className="block text-xs text-gray-500">
                            {item.status === "carregando" &&
                              "Buscando cartão/pix…"}
                            {item.status === "ok" &&
                              `💳 Cartão/Pix lido da ${
                                item.fonte === "compactPay"
                                  ? "CompactPay"
                                  : item.fonte === "ambos"
                                    ? "Machine Pay + CompactPay"
                                    : "Machine Pay"
                              }`}
                            {item.status === "erro" && (
                              <span className="text-amber-700">
                                ⚠️ {item.erro}: digite à mão
                              </span>
                            )}
                          </span>
                        )}
                      </span>
                      {item.incluir && (
                        <span className="whitespace-nowrap text-sm font-bold tabular-nums text-gray-900">
                          {reais(totalItem)}
                        </span>
                      )}
                    </label>
                    {item.incluir && (
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <div>
                          <div className="mb-0.5 text-[11px] font-medium text-gray-500">
                            💵 Dinheiro
                          </div>
                          <CampoDinheiro
                            saida="virgula"
                            className={`${campo} text-right tabular-nums`}
                            value={item.dinheiro}
                            aoMudar={(v) => mudarLote(m.id, "dinheiro", v)}
                            placeholder="R$ 0,00"
                            aria-label={`Dinheiro de ${m.nome}`}
                          />
                        </div>
                        <div>
                          <div className="mb-0.5 text-[11px] font-medium text-gray-500">
                            💳 Cartão / Pix
                          </div>
                          <CampoDinheiro
                            saida="virgula"
                            className={`${campo} text-right tabular-nums`}
                            value={item.cartaoPix}
                            aoMudar={(v) => mudarLote(m.id, "cartaoPix", v)}
                            placeholder="R$ 0,00"
                            aria-label={`Cartão e Pix de ${m.nome}`}
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-1">
                          <div className="mb-0.5 text-[11px] font-medium text-gray-500">
                            Taxa cartão (%)
                          </div>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={item.taxa}
                            onChange={(e) => mudarLote(m.id, "taxa", e.target.value)}
                            placeholder="Ex: 4,99"
                            className={`${campo} text-right tabular-nums`}
                            aria-label={`Taxa de cartão de ${m.nome}`}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {marcadasLote.length > 0 && (
              <div className="mt-3 flex items-center justify-between rounded-xl bg-gray-50 px-4 py-2.5">
                <span className="text-sm text-gray-600">
                  {marcadasLote.length} máquina{marcadasLote.length === 1 ? "" : "s"} marcada{marcadasLote.length === 1 ? "" : "s"}
                </span>
                <span className="text-xl font-extrabold tabular-nums text-gray-900">
                  {reais(totalLote)}
                </span>
              </div>
            )}
          </section>
        )}

        {/* 2. Valores */}
        {modo !== "todas" && (
        <section className="border-t border-gray-100 pt-5">
          <div className="mb-2 text-xs font-bold uppercase tracking-wide text-amber-700">
            2 · Valores
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={rotulo} htmlFor="rd-dinheiro">
                💵 Dinheiro
              </label>
              <CampoDinheiro
                id="rd-dinheiro"
                saida="virgula"
                className={`${campo} text-right tabular-nums`}
                value={valorDinheiro}
                aoMudar={setValorDinheiro}
                placeholder="R$ 0,00"
              />
            </div>
            <div>
              <label className={rotulo} htmlFor="rd-cartao">
                💳 Cartão / Pix
              </label>
              <CampoDinheiro
                id="rd-cartao"
                saida="virgula"
                className={`${campo} text-right tabular-nums`}
                value={valorCartaoPix}
                aoMudar={setValorCartaoPix}
                placeholder="R$ 0,00"
              />
            </div>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className={rotulo} htmlFor="rd-taxa">
                Taxa média de cartão (%)
              </label>
              <input
                id="rd-taxa"
                type="text"
                inputMode="decimal"
                value={percentualTaxaCartaoMedia}
                onChange={(e) => setPercentualTaxaCartaoMedia(e.target.value)}
                placeholder="Ex: 4,99"
                className={`${campo} text-right tabular-nums`}
              />
            </div>
            <div className="flex flex-col justify-end rounded-xl bg-gray-50 px-4 py-2.5">
              <div className="text-xs font-medium text-gray-500">
                Total digitado
              </div>
              <div className="text-xl font-extrabold tabular-nums text-gray-900">
                {reais(totalDigitado)}
              </div>
            </div>
          </div>
        </section>
        )}

        {/* Gastos variáveis (só loja inteira) */}
        {registrarTotalLoja && (
          <section className="border-t border-gray-100 pt-5">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-xs font-bold uppercase tracking-wide text-amber-700">
                3 · Gastos variáveis
              </div>
              <button
                type="button"
                onClick={handleAddGasto}
                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-800 hover:bg-amber-100"
              >
                + Adicionar gasto
              </button>
            </div>
            {gastosVariaveis.length === 0 && (
              <p className="text-sm text-gray-500">
                Nenhum gasto adicionado. Use para energia, limpeza e outros
                gastos do mês.
              </p>
            )}
            <div className="space-y-2">
              {gastosVariaveis.map((gasto, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-[1fr_auto] gap-2 rounded-xl border border-gray-200 p-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end"
                >
                  <div className="col-span-2 sm:col-span-1">
                    <label className="mb-1 block text-xs font-medium text-gray-500">
                      Nome
                    </label>
                    <input
                      type="text"
                      value={gasto.nome}
                      onChange={(e) =>
                        handleChangeGasto(idx, "nome", e.target.value)
                      }
                      required
                      placeholder="Ex: Energia, Limpeza..."
                      className={campo}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-500">
                      Valor
                    </label>
                    <CampoDinheiro
                      saida="virgula"
                      className={`${campo} text-right tabular-nums`}
                      value={gasto.valor}
                      aoMudar={(valor) =>
                        handleChangeGasto(idx, "valor", valor)
                      }
                      required
                      placeholder="0,00"
                    />
                  </div>
                  <div className="col-span-2 row-start-3 sm:col-span-1 sm:row-start-auto">
                    <label className="mb-1 block text-xs font-medium text-gray-500">
                      Observação
                    </label>
                    <input
                      type="text"
                      value={gasto.observacao}
                      onChange={(e) =>
                        handleChangeGasto(idx, "observacao", e.target.value)
                      }
                      placeholder="Opcional"
                      className={campo}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveGasto(idx)}
                    className="self-end rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                    aria-label={`Remover gasto ${gasto.nome || idx + 1}`}
                  >
                    Remover
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Observações */}
        <section className="border-t border-gray-100 pt-5">
          <label className={rotulo} htmlFor="rd-obs">
            Observações <span className="font-normal text-gray-400">(opcional)</span>
          </label>
          <textarea
            id="rd-obs"
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            className={campo}
            rows={2}
          />
          <ul className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-gray-500">
            <li>
              O lançamento do dinheiro de cada máquina não soma no dinheiro
              total da loja.
            </li>
            <li>O dinheiro das fichas não soma mais no valor inteiro da loja.</li>
          </ul>
        </section>
      </div>

      {/* Rodapé fixo */}
      <div className="flex items-center justify-end gap-2 border-t border-gray-100 bg-white px-5 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => (onVoltar ? onVoltar() : window.history.back())}
          className="btn-secondary"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={enviando || (modo === "todas" && marcadasLote.length === 0)}
          className="btn-primary"
        >
          {enviando
            ? "Registrando…"
            : modo === "todas"
              ? `Registrar ${marcadasLote.length} máquina${marcadasLote.length === 1 ? "" : "s"}`
              : "Registrar"}
        </button>
      </div>
    </form>
  );
};

export default RegistrarDinheiro;
