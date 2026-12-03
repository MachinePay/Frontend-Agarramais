import React, { useEffect, useRef, useState } from "react";
import api from "../services/api";

const RegistrarDinheiro = ({ lojas, maquinas, onSubmit, onVoltar }) => {
  const obterMesAnteriorPadrao = () => {
    const hoje = new Date();
    const mesAnterior = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
    const ano = mesAnterior.getFullYear();
    const mes = String(mesAnterior.getMonth() + 1).padStart(2, "0");

    return `${ano}-${mes}`;
  };

  const [lojaSelecionada, setLojaSelecionada] = useState("");
  const [maquinaSelecionada, setMaquinaSelecionada] = useState("");
  const [registrarTotalLoja, setRegistrarTotalLoja] = useState(false);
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviandoRef.current) return;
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

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        maxWidth: 540,
        margin: "0 auto",
        padding: 32,
        background: "#f7ecd7", // bege claro
        borderRadius: 18,
        boxShadow: "0 4px 24px #e2cfa3",
        position: "relative",
        border: "2px solid #e2cfa3",
        overflowY: "auto",
        maxHeight: "90vh",
      }}
    >
      {/* Botão Voltar no topo à esquerda */}
      <button
        type="button"
        onClick={() => (onVoltar ? onVoltar() : window.history.back())}
        style={{
          top: 16,
          left: 16,
          background: "#e2cfa3",
          color: "#a67c52",
          border: "none",
          borderRadius: 8,
          padding: "8px 18px",
          fontWeight: 600,
          fontSize: 16,
          boxShadow: "0 2px 8px #e2cfa3",
          cursor: "pointer",
        }}
      >
        ← Voltar
      </button>
      {/* Pelúcia decorativa topo */}
      <div style={{ position: "absolute", left: -38, top: -38 }}>
        <img
          src="/public/pelucia-urso.png"
          alt="Pelúcia"
          style={{ width: 64, height: 64 }}
        />
      </div>
      <div style={{ position: "absolute", right: -38, top: -38 }}>
        <img
          src="/public/pelucia-coelho.png"
          alt="Pelúcia"
          style={{ width: 64, height: 64 }}
        />
      </div>
      <h2
        style={{
          fontWeight: 800,
          fontSize: 26,
          marginBottom: 18,
          color: "#a67c52",
          letterSpacing: 1,
        }}
      >
        <span role="img" aria-label="dinheiro" style={{ marginRight: 8 }}>
          💰
        </span>
        Registrar Dinheiro
      </h2>
      {/* Gastos Variáveis - só aparece se registrarTotalLoja estiver marcado */}
      {registrarTotalLoja && (
        <div
          style={{
            marginBottom: 18,
            background: "#fffbe6",
            border: "1.5px solid #e2cfa3",
            borderRadius: 10,
            padding: 16,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 8,
            }}
          >
            <label style={{ fontWeight: 600, color: "#a67c52", fontSize: 17 }}>
              Gastos Variáveis:
            </label>
            <button
              type="button"
              onClick={handleAddGasto}
              style={{
                background: "#e2cfa3",
                color: "#a67c52",
                border: "none",
                borderRadius: 8,
                padding: "6px 16px",
                fontWeight: 600,
                fontSize: 15,
                cursor: "pointer",
              }}
            >
              + Adicionar Gasto
            </button>
          </div>
          {gastosVariaveis.length === 0 && (
            <div style={{ color: "#a67c52", fontSize: 15, marginBottom: 8 }}>
              Nenhum gasto adicionado.
            </div>
          )}
          {gastosVariaveis.map((gasto, idx) => (
            <div
              key={idx}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "flex-end",
                marginBottom: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ flex: 2, minWidth: 120 }}>
                <label style={{ fontSize: 14, color: "#a67c52" }}>Nome</label>
                <input
                  type="text"
                  value={gasto.nome}
                  onChange={(e) =>
                    handleChangeGasto(idx, "nome", e.target.value)
                  }
                  required
                  placeholder="Ex: Energia, Limpeza..."
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: 7,
                    border: "1.5px solid #e2cfa3",
                    background: "#fdf6e9",
                    color: "#a67c52",
                    fontWeight: 500,
                  }}
                />
              </div>
              <div style={{ flex: 1, minWidth: 90 }}>
                <label style={{ fontSize: 14, color: "#a67c52" }}>
                  Valor (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={gasto.valor}
                  onChange={(e) =>
                    handleChangeGasto(idx, "valor", e.target.value)
                  }
                  required
                  placeholder="0,00"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: 7,
                    border: "1.5px solid #e2cfa3",
                    background: "#fdf6e9",
                    color: "#a67c52",
                    fontWeight: 500,
                  }}
                />
              </div>
              <div style={{ flex: 2, minWidth: 120 }}>
                <label style={{ fontSize: 14, color: "#a67c52" }}>
                  Observação
                </label>
                <input
                  type="text"
                  value={gasto.observacao}
                  onChange={(e) =>
                    handleChangeGasto(idx, "observacao", e.target.value)
                  }
                  placeholder="Opcional"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: 7,
                    border: "1.5px solid #e2cfa3",
                    background: "#fdf6e9",
                    color: "#a67c52",
                    fontWeight: 500,
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => handleRemoveGasto(idx)}
                style={{
                  background: "#fff0f0",
                  color: "#a67c52",
                  border: "1px solid #e2cfa3",
                  borderRadius: 8,
                  padding: "8px 12px",
                  fontWeight: 600,
                  fontSize: 15,
                  marginLeft: 4,
                  cursor: "pointer",
                }}
              >
                Remover
              </button>
            </div>
          ))}
        </div>
      )}
      <label style={{ fontWeight: 600, color: "#a67c52" }}>Loja:</label>
      <select
        value={lojaSelecionada}
        onChange={handleLojaChange}
        required
        style={{
          width: "100%",
          marginTop: 6,
          padding: "10px 12px",
          borderRadius: 8,
          border: "1.5px solid #e2cfa3",
          background: "#fdf6e9",
          fontWeight: 500,
          color: "#a67c52",
          fontSize: 16,
        }}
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
        style={{
          marginTop: 12,
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <input
          type="checkbox"
          id="registrarTotalLoja"
          checked={registrarTotalLoja}
          onChange={(e) => setRegistrarTotalLoja(e.target.checked)}
          style={{ accentColor: "#e2cfa3", width: 18, height: 18 }}
        />
        <label
          htmlFor="registrarTotalLoja"
          style={{ fontSize: 15, color: "#a67c52" }}
        >
          Registrar valor total da loja (não selecionar máquina)
        </label>
      </div>
      <div style={{ marginBottom: 18 }}>
        <label style={{ fontWeight: 600, color: "#a67c52" }}>Máquina:</label>
        <select
          value={maquinaSelecionada}
          onChange={(e) => setMaquinaSelecionada(e.target.value)}
          style={{
            width: "100%",
            marginTop: 6,
            padding: "10px 12px",
            borderRadius: 8,
            border: "1.5px solid #e2cfa3",
            background: registrarTotalLoja ? "#f7ecd7" : "#fdf6e9",
            fontWeight: 500,
            color: "#a67c52",
            fontSize: 16,
            opacity: registrarTotalLoja ? 0.6 : 1,
          }}
          disabled={registrarTotalLoja}
        >
          <option value="">Selecione a máquina</option>
          {maquinas &&
            // Só máquinas marcadas como "geradora de dinheiro" no cadastro
            maquinas
              .filter(
                (m) => m.lojaId === lojaSelecionada && m.geradoraDinheiro,
              )
              .map((maquina) => (
                <option key={maquina.id} value={maquina.id}>
                  {maquina.nome}
                </option>
              ))}
        </select>
      </div>
      <div style={{ marginBottom: 18 }}>
        <label style={{ fontWeight: 600, color: "#a67c52" }}>Fechamento:</label>
        <div style={{ marginTop: 6 }}>
          <label style={{ fontSize: 14, color: "#a67c52" }}>Mês</label>
          <input
            type="month"
            value={mesReferencia}
            onChange={(e) => setMesReferencia(e.target.value)}
            required
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: 8,
              border: "1.5px solid #e2cfa3",
              background: "#fdf6e9",
              color: "#a67c52",
              fontWeight: 500,
              minWidth: 0,
            }}
          />
        </div>
        {registrarTotalLoja && lojaSelecionada && (
          <div
            style={{
              marginTop: 10,
              padding: "10px 12px",
              borderRadius: 8,
              background: erroBlynk ? "#fff0f0" : "#fffbe6",
              border: "1px solid #e2cfa3",
              color: "#a67c52",
              fontSize: 14,
            }}
          >
            {consultandoBlynk && "Buscando valores da trocadora no Blynk..."}
            {!consultandoBlynk && erroBlynk && (
              <>
                <div>{erroBlynk}</div>
                <button
                  type="button"
                  onClick={consultarBlynk}
                  style={{
                    marginTop: 8,
                    border: "none",
                    borderRadius: 6,
                    padding: "6px 10px",
                    background: "#e2cfa3",
                    color: "#a67c52",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  Tentar novamente
                </button>
              </>
            )}
            {!consultandoBlynk && resumoBlynk?.mesReferencia && (
              <>
                <div>
                  Trocadora ({resumoBlynk.trocadora?.nome}): Cartão/Pix R${" "}
                  {Number(resumoBlynk.mesReferencia.cartaoPix).toFixed(2)} ·
                  Dinheiro R${" "}
                  {Number(resumoBlynk.mesReferencia.dinheiro).toFixed(2)} ·
                  Total R$ {Number(resumoBlynk.mesReferencia.total).toFixed(2)}
                </div>
                {resumoBlynk.mesReferencia.origem === "mes_atual_parcial" && (
                  <div style={{ marginTop: 4, fontSize: 12 }}>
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
                  style={{
                    marginTop: 8,
                    border: "none",
                    borderRadius: 6,
                    padding: "6px 10px",
                    background: "#e2cfa3",
                    color: "#a67c52",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  Usar dinheiro da trocadora
                </button>
              </>
            )}
          </div>
        )}
        {!registrarTotalLoja && maquinaSelecionada && (
          <div
            style={{
              marginTop: 10,
              padding: "10px 12px",
              borderRadius: 8,
              background: erroMachinePay ? "#fff0f0" : "#fffbe6",
              border: "1px solid #e2cfa3",
              color: "#a67c52",
              fontSize: 14,
            }}
          >
            {consultandoMachinePay &&
              "Buscando valores na Machine Pay/CompactPay..."}
            {!consultandoMachinePay && erroMachinePay && (
              <>
                <div>{erroMachinePay}</div>
                <button
                  type="button"
                  onClick={consultarMachinePay}
                  style={{
                    marginTop: 8,
                    border: "none",
                    borderRadius: 6,
                    padding: "6px 10px",
                    background: "#e2cfa3",
                    color: "#a67c52",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  Tentar novamente
                </button>
              </>
            )}
            {!consultandoMachinePay &&
              resumoMachinePay &&
              (resumoMachinePay.fonte || "machinePay") === "machinePay" && (
                <div>
                  Machine Pay: Bruto com Taxas MP R${" "}
                  {resumoMachinePay.brutoComTaxasMp.toFixed(2)} · Pix R${" "}
                  {resumoMachinePay.pix.toFixed(2)} · Cartão R${" "}
                  {resumoMachinePay.cartao.toFixed(2)}
                </div>
              )}
            {!consultandoMachinePay && resumoMachinePay?.fonte === "ambos" && (
              <div>
                Machine Pay R${" "}
                {Number(
                  resumoMachinePay.machinePay?.brutoComTaxasMp || 0,
                ).toFixed(2)}{" "}
                + CompactPay R${" "}
                {Number(resumoMachinePay.compactPay?.cartaoPix || 0).toFixed(2)}{" "}
                = R$ {resumoMachinePay.cartaoPix.toFixed(2)} (Pix R${" "}
                {resumoMachinePay.pix.toFixed(2)} · Cartão R${" "}
                {resumoMachinePay.cartao.toFixed(2)} · App Agarra R${" "}
                {Number(resumoMachinePay.app || 0).toFixed(2)})
              </div>
            )}
            {!consultandoMachinePay &&
              resumoMachinePay?.fonte === "compactPay" && (
                <div>
                  CompactPay: Digital R${" "}
                  {resumoMachinePay.cartaoPix.toFixed(2)} · Pix R${" "}
                  {resumoMachinePay.pix.toFixed(2)} · Cartão R${" "}
                  {resumoMachinePay.cartao.toFixed(2)} · App Agarra R${" "}
                  {Number(resumoMachinePay.app || 0).toFixed(2)}
                </div>
              )}
            {!consultandoMachinePay &&
              (resumoMachinePay?.fonte === "compactPay" ||
                resumoMachinePay?.fonte === "ambos") && (
                <>
                  {resumoMachinePay.fisico > 0 &&
                    (resumoMachinePay.maquinaFicha ? (
                      <div style={{ marginTop: 4 }}>
                        Máquina de ficha: R${" "}
                        {resumoMachinePay.fisico.toFixed(2)} em fichas contadas
                        pela placa CompactPay — não entra no faturamento da
                        máquina (as fichas são vendidas no caixa da loja).
                      </div>
                    ) : (
                      <div style={{ marginTop: 4 }}>
                        Físico contado pela placa CompactPay (noteiro/moedeiro):
                        R$ {resumoMachinePay.fisico.toFixed(2)} — confira com o
                        dinheiro recolhido.
                      </div>
                    ))}
                  <div style={{ marginTop: 4, fontSize: 12 }}>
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
                  style={{ marginTop: 4, color: "#b42318", fontWeight: 600 }}
                >
                  ⚠️ {item.fonte === "compactPay" ? "CompactPay" : "Machine Pay"}{" "}
                  não respondeu ({item.erro}) — o valor acima está sem ela.
                  Tente novamente antes de salvar.
                </div>
              ))}
          </div>
        )}
      </div>
      <div style={{ marginBottom: 18 }}>
        <label style={{ fontWeight: 600, color: "#a67c52" }}>
          Dinheiro (R$):
        </label>
        <input
          type="text"
          inputMode="decimal"
          value={valorDinheiro}
          onChange={(e) => setValorDinheiro(e.target.value)}
          placeholder="Ex: 10,50"
          style={{
            width: "100%",
            marginTop: 6,
            padding: "10px 12px",
            borderRadius: 8,
            border: "1.5px solid #e2cfa3",
            background: "#fdf6e9",
            color: "#a67c52",
            fontWeight: 500,
            fontSize: 16,
          }}
        />
      </div>
      <div style={{ marginBottom: 18 }}>
        <label style={{ fontWeight: 600, color: "#a67c52" }}>
          Cartão / Pix (R$):
        </label>
        <input
          type="text"
          inputMode="decimal"
          value={valorCartaoPix}
          onChange={(e) => setValorCartaoPix(e.target.value)}
          placeholder="Ex: 25,90"
          style={{
            width: "100%",
            marginTop: 6,
            padding: "10px 12px",
            borderRadius: 8,
            border: "1.5px solid #e2cfa3",
            background: "#fdf6e9",
            color: "#a67c52",
            fontWeight: 500,
            fontSize: 16,
          }}
        />
      </div>
      <div style={{ marginBottom: 18 }}>
        <label style={{ fontWeight: 600, color: "#a67c52" }}>
          Taxa média de cartão (%):
        </label>
        <input
          type="text"
          inputMode="decimal"
          value={percentualTaxaCartaoMedia}
          onChange={(e) => setPercentualTaxaCartaoMedia(e.target.value)}
          placeholder="Ex: 4,99"
          style={{
            width: "100%",
            marginTop: 6,
            padding: "10px 12px",
            borderRadius: 8,
            border: "1.5px solid #e2cfa3",
            background: "#fdf6e9",
            color: "#a67c52",
            fontWeight: 500,
            fontSize: 16,
          }}
        />
      </div>
      <div style={{ marginBottom: 18 }}>
        <label style={{ fontWeight: 600, color: "#a67c52" }}>
          Observações:
        </label>
        <textarea
          value={observacoes}
          onChange={(e) => setObservacoes(e.target.value)}
          style={{
            width: "100%",
            marginTop: 6,
            padding: "10px 12px",
            borderRadius: 8,
            border: "1.5px solid #e2cfa3",
            background: "#fdf6e9",
            color: "#a67c52",
            fontWeight: 500,
            fontSize: 16,
          }}
          rows={3}
        />
      </div>
      <div
        style={{
          color: "#a67c52",
          fontSize: 14,
          marginBottom: 18,
          background: "#fdf6e9",
          borderRadius: 8,
          padding: "10px 14px",
          border: "1px solid #e2cfa3",
        }}
      >
        <ul style={{ paddingLeft: 18, margin: 0 }}>
          <li>Se marcar valor total da loja, não selecione máquina.</li>
          <li>
            O lançamento do dinheiro de cada máquina não soma no dinheiro total
            da loja.
          </li>
          <li>O dinheiro das fichas não soma mais no valor inteiro da loja.</li>
        </ul>
      </div>
      <button
        type="submit"
        disabled={enviando}
        style={{
          width: "100%",
          padding: 14,
          background: "linear-gradient(90deg, #e2cfa3 0%, #f7ecd7 100%)",
          color: "#a67c52",
          border: "none",
          borderRadius: 10,
          fontWeight: "bold",
          fontSize: 18,
          boxShadow: "0 2px 8px #e2cfa3",
          letterSpacing: 1,
          marginTop: 8,
          opacity: enviando ? 0.6 : 1,
          cursor: enviando ? "not-allowed" : "pointer",
        }}
      >
        <span role="img" aria-label="pelúcia" style={{ marginRight: 8 }}>
          🧸
        </span>
        {enviando ? "Registrando..." : "Registrar"}
      </button>
    </form>
  );
};

export default RegistrarDinheiro;
