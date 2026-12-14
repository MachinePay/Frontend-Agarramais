import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";

import api from "../services/api";
import { Navbar } from "../components/Navbar";
import { Footer } from "../components/Footer";
import { IAgarraAssistente } from "../components/IAgarraAssistente";
import { PageLoader } from "../components/Loading";
import { CampoAdiado } from "../components/CampoAdiado";
import { Badge } from "../components/UIComponents";
import AlertAdmin from "../components/AlertAdmin";
import LancarGastoVariavel from "../components/LancarGastoVariavel";
import { useAuth } from "../contexts/AuthContext";
import {
  construirMapaMachinePay,
  somarValorRegistradoConsolidado,
  complementarPerformanceComMachinePay,
  obterFontePagamento,
} from "../utils/faturamentoReconciliado";

import Swal from "sweetalert2";
import { ehEquipeOperacional, ehGestao } from "../utils/cargos";
import { hojeBrasiliaData, inicioDiaBrasilia, partesBrasilia } from "../utils/dataBrasilia";

export function Dashboard() {
  const navigate = useNavigate();
  const [mostrarTodosAlertasMaquinas, setMostrarTodosAlertasMaquinas] =
    useState(false);
  const [lojas, setLojas] = useState([]);
  const [maquinas, setMaquinas] = useState([]);
  const [alertasBomDesempenho, setAlertasBomDesempenho] = useState([]);
  const [machinePayTotal, setMachinePayTotal] = useState(null);
  const [performanceMaquinasMes, setPerformanceMaquinasMes] = useState([]);
  const [registrosDinheiroMes, setRegistrosDinheiroMes] = useState([]);
  const { usuario, alertasManutencaoCount, alertasCompactPayCount } =
    useAuth();
  const [notificacoesPendentes, setNotificacoesPendentes] = useState(null);
  // Atalho da central de alertas: usa a contagem leve que o menu já busca
  // (WhatsApp/Machine Pay + CompactPay). Carregar todos os alertas aqui
  // (IN/OUT calculados no servidor) deixava o Dashboard lento.
  const alertasRapidos =
    (alertasManutencaoCount || 0) + (alertasCompactPayCount || 0);

  useEffect(() => {
    if (usuario?.role !== "ADMIN") return;
    api
      .get("/notificacoes-mudanca/contagem")
      .then((res) => setNotificacoesPendentes(res.data?.pendentes ?? 0))
      .catch(() => setNotificacoesPendentes(null));
  }, [usuario?.role]);

  const [stats, setStats] = useState({
    alertas: [],
    balanco: null,
    comparativoLucroMensal: null,
    gastoVariavelMes: 0,
    valorFichasSoMes: 0,
    loading: true,
  });
  // Cards do admin que ainda esperam o próprio pedido (mostram "…")
  const [carregandoCards, setCarregandoCards] = useState({
    faturamento: true,
    machinePay: true,
    fichas: true,
    gastos: true,
    alertas: true,
    bomDesempenho: true,
    balanco: true,
  });
  const [manutencoesPendentes, setManutencoesPendentes] = useState([]);
  const [loadingManutencoesPendentes, setLoadingManutencoesPendentes] =
    useState(false);
  const [veiculos, setVeiculos] = useState([]);
  const [modalGastoVariavel, setModalGastoVariavel] = useState(false);

  const [mostrarDetalhesProdutos, setMostrarDetalhesProdutos] = useState(false);
  const [vendasPorProduto, setVendasPorProduto] = useState([]);
  const [alertasEstoqueLoja, setAlertasEstoqueLoja] = useState([]);
  const [itensSuporteBaixoEstoque, setItensSuporteBaixoEstoque] = useState([]);

  const recognitionRef = useRef(null);
  const [assistenteStatus, setAssistenteStatus] = useState("idle");
  const [assistenteMensagem, setAssistenteMensagem] = useState(
    "Clique na IAgarra e fale um comando.",
  );
  const [assistenteTranscricao, setAssistenteTranscricao] = useState("");
  const [assistenteResultado, setAssistenteResultado] = useState(null);
  const [assistenteContextoPendente, setAssistenteContextoPendente] =
    useState("");

  const normalizarTextoAssistente = useCallback(
    (valor) =>
      String(valor || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim(),
    [],
  );

  const formatarDataAssistente = (dia, mes, ano) =>
    `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;

  const extrairDatasDaFalaAssistente = useCallback(
    (texto) => {
      const meses = {
        janeiro: 1,
        fevereiro: 2,
        marco: 3,
        abril: 4,
        maio: 5,
        junho: 6,
        julho: 7,
        agosto: 8,
        setembro: 9,
        outubro: 10,
        novembro: 11,
        dezembro: 12,
      };
      const textoNormalizado = normalizarTextoAssistente(texto);
      const datas = [
        ...textoNormalizado.matchAll(
          /(\d{1,2})\s+de\s+([a-z]+)(?:\s+de\s+(\d{4}))?/g,
        ),
      ];
      const anoAtual = partesBrasilia().ano;

      if (datas.length < 2) return {};

      const [inicio, fim] = datas.map((match) => ({
        dia: Number(match[1]),
        mes: meses[match[2]],
        ano: Number(match[3]) || anoAtual,
      }));

      if (!inicio.mes || !fim.mes) return {};

      return {
        dataInicio: formatarDataAssistente(inicio.dia, inicio.mes, inicio.ano),
        dataFim: formatarDataAssistente(fim.dia, fim.mes, fim.ano),
      };
    },
    [normalizarTextoAssistente],
  );

  const encontrarLojaAssistente = useCallback(
    (texto, resultado) => {
      const idsPossiveis = [
        resultado?.acao?.query?.lojaId,
        resultado?.acao?.query?.loja_id,
        resultado?.dados?.lojaId,
        resultado?.dados?.loja_id,
        resultado?.dados?.loja?.id,
        resultado?.lojaId,
        resultado?.loja_id,
      ].filter(Boolean);

      if (idsPossiveis.length > 0) {
        return String(idsPossiveis[0]);
      }

      const nomesPossiveis = [
        resultado?.acao?.query?.loja,
        resultado?.acao?.query?.lojaNome,
        resultado?.dados?.lojaNome,
        resultado?.dados?.loja?.nome,
        resultado?.lojaNome,
        texto,
      ]
        .filter(Boolean)
        .map(normalizarTextoAssistente);

      const textoNormalizado = normalizarTextoAssistente(texto);

      const lojaEncontrada = lojas.find((loja) => {
        const nomeLoja = normalizarTextoAssistente(loja.nome);
        const partesNome = nomeLoja
          .split(/\s+/)
          .filter((parte) => parte.length >= 4);

        return (
          nomesPossiveis.some(
            (nome) => nome.includes(nomeLoja) || nomeLoja.includes(nome),
          ) || partesNome.some((parte) => textoNormalizado.includes(parte))
        );
      });

      return lojaEncontrada?.id ? String(lojaEncontrada.id) : "";
    },
    [lojas, normalizarTextoAssistente],
  );

  const montarFiltrosRelatorioAssistente = useCallback(
    (resultado, texto) => {
      const query = resultado?.acao?.query || {};
      const datasDaFala = extrairDatasDaFalaAssistente(texto);

      return {
        lojaId:
          query.lojaId ||
          query.loja_id ||
          encontrarLojaAssistente(texto, resultado),
        dataInicio:
          query.dataInicio ||
          query.data_inicio ||
          resultado?.dados?.dataInicio ||
          resultado?.dados?.data_inicio ||
          datasDaFala.dataInicio,
        dataFim:
          query.dataFim ||
          query.data_fim ||
          resultado?.dados?.dataFim ||
          resultado?.dados?.data_fim ||
          datasDaFala.dataFim,
      };
    },
    [encontrarLojaAssistente, extrairDatasDaFalaAssistente],
  );

  const extrairNumeroMaquinaAssistente = useCallback(
    (texto) => {
      const textoNormalizado = normalizarTextoAssistente(texto);
      const match = textoNormalizado.match(
        /maquina\s*(?:numero|n|no|#)?\s*(\d+)/,
      );
      return match?.[1] || "";
    },
    [normalizarTextoAssistente],
  );

  const encontrarMaquinaAssistente = useCallback(
    (texto, resultado, lojaId) => {
      const query = resultado?.acao?.query || {};
      const idsPossiveis = [
        query.maquinaId,
        query.maquina_id,
        resultado?.dados?.maquinaId,
        resultado?.dados?.maquina_id,
        resultado?.dados?.maquina?.id,
        resultado?.maquinaId,
        resultado?.maquina_id,
      ].filter(
        (valor) => valor !== undefined && valor !== null && valor !== "",
      );

      if (idsPossiveis.length > 0) {
        return String(idsPossiveis[0]);
      }

      const numeroMaquina = extrairNumeroMaquinaAssistente(texto);
      if (!numeroMaquina) return "";

      const maquinasDaLoja = maquinas.filter(
        (maquina) => !lojaId || String(maquina.lojaId) === String(lojaId),
      );

      const maquinaEncontrada = maquinasDaLoja.find((maquina) => {
        const codigo = normalizarTextoAssistente(maquina.codigo);
        const nome = normalizarTextoAssistente(maquina.nome);

        return (
          String(maquina.id) === numeroMaquina ||
          codigo === numeroMaquina ||
          Number(codigo) === Number(numeroMaquina) ||
          nome === `maquina ${numeroMaquina}` ||
          nome.endsWith(` ${numeroMaquina}`) ||
          nome.includes(`maquina ${numeroMaquina}`)
        );
      });

      return maquinaEncontrada?.id ? String(maquinaEncontrada.id) : "";
    },
    [extrairNumeroMaquinaAssistente, maquinas, normalizarTextoAssistente],
  );

  const montarFiltrosMovimentacaoAssistente = useCallback(
    (resultado, texto) => {
      const query = resultado?.acao?.query || {};
      const lojaId =
        query.lojaId ||
        query.loja_id ||
        encontrarLojaAssistente(texto, resultado);

      return {
        lojaId,
        maquinaId: encontrarMaquinaAssistente(texto, resultado, lojaId),
      };
    },
    [encontrarLojaAssistente, encontrarMaquinaAssistente],
  );

  const enviarComandoAssistente = useCallback(
    async (textoTranscrito) => {
      const textoLimpo = textoTranscrito.trim();
      if (!textoLimpo) {
        setAssistenteStatus("erro");
        setAssistenteMensagem("IAgarra nao conseguiu entender.");
        return;
      }

      const textoParaEnviar = assistenteContextoPendente
        ? `${assistenteContextoPendente} ${textoLimpo}`.trim()
        : textoLimpo;

      setAssistenteStatus("processando");
      setAssistenteMensagem("IAgarra pensando...");
      setAssistenteResultado(null);

      try {
        const response = await api.post("/assistente-ia/comando", {
          texto: textoParaEnviar,
        });
        const resultadoBase = response.data?.resultado || response.data;
        const resultado = {
          ...resultadoBase,
          assistente: response.data?.assistente || resultadoBase?.assistente,
        };

        if (resultado?.status === "precisa_confirmacao") {
          setAssistenteResultado(resultado);
          setAssistenteStatus("resposta");
          setAssistenteMensagem(
            resultado?.mensagem || "Comando processado com sucesso.",
          );
          setAssistenteContextoPendente(textoParaEnviar);
          return;
        }

        setAssistenteContextoPendente("");

        const deveAbrirMovimentacao =
          (resultado?.acao?.tipo === "abrir_movimentacao" &&
            resultado?.acao?.abrirFormulario === true &&
            resultado?.acao?.modo === "nova_movimentacao") ||
          (resultado?.acao?.rota === "/movimentacoes" &&
            normalizarTextoAssistente(textoParaEnviar).includes(
              "movimentacao",
            ));

        if (deveAbrirMovimentacao) {
          const filtrosMovimentacao = montarFiltrosMovimentacaoAssistente(
            resultado,
            textoParaEnviar,
          );
          const params = new URLSearchParams({
            abrirFormulario: "true",
            modo: "nova_movimentacao",
          });

          if (filtrosMovimentacao.lojaId) {
            params.set("lojaId", filtrosMovimentacao.lojaId);
          }

          if (filtrosMovimentacao.maquinaId) {
            params.set("maquinaId", filtrosMovimentacao.maquinaId);
          }

          setAssistenteResultado(resultado);
          setAssistenteStatus("processando");
          setAssistenteMensagem("IAgarra esta abrindo a nova movimentacao...");

          navigate(`${resultado?.acao?.rota || "/movimentacoes"}?${params}`, {
            state: {
              lojaId: filtrosMovimentacao.lojaId,
              maquinaId: filtrosMovimentacao.maquinaId,
              abrirFormulario: true,
              modo: "nova_movimentacao",
              origem: "IAgarra",
            },
          });
          return;
        }

        if (resultado?.tipo === "navegacao" && resultado?.acao?.rota) {
          navigate(resultado.acao.rota);
          return;
        }

        if (resultado?.tipo === "relatorio-loja") {
          const filtrosRelatorio = montarFiltrosRelatorioAssistente(
            resultado,
            textoParaEnviar,
          );
          const params = new URLSearchParams();

          Object.entries(filtrosRelatorio).forEach(([chave, valor]) => {
            if (valor) {
              params.set(chave, valor);
            }
          });

          setAssistenteResultado(resultado);
          setAssistenteStatus("processando");
          setAssistenteMensagem("IAgarra esta abrindo o relatorio...");

          const rotaRelatorio = resultado?.acao?.rota || "/relatorios";
          const queryString = params.toString();

          if (
            !filtrosRelatorio.lojaId ||
            !filtrosRelatorio.dataInicio ||
            !filtrosRelatorio.dataFim
          ) {
            setAssistenteStatus("erro");
            setAssistenteMensagem(
              "IAgarra nao conseguiu entender loja e periodo para abrir o relatorio.",
            );
            return;
          }

          navigate(
            queryString ? `${rotaRelatorio}?${queryString}` : rotaRelatorio,
            {
              state: {
                lojaId: filtrosRelatorio.lojaId,
                dataInicio: filtrosRelatorio.dataInicio,
                dataFim: filtrosRelatorio.dataFim,
                autoGerar: true,
                origem: "IAgarra",
              },
            },
          );
          return;
        }

        setAssistenteResultado(resultado);
        setAssistenteStatus("resposta");
        setAssistenteMensagem(
          resultado?.mensagem || "Comando processado com sucesso.",
        );
      } catch (error) {
        console.error("Erro ao enviar comando para o assistente:", error);
        setAssistenteStatus("erro");
        setAssistenteMensagem(
          error.response?.data?.message ||
            error.response?.data?.error ||
            "IAgarra nao conseguiu entender.",
        );
      }
    },
    [
      assistenteContextoPendente,
      montarFiltrosMovimentacaoAssistente,
      montarFiltrosRelatorioAssistente,
      navigate,
      normalizarTextoAssistente,
    ],
  );

  // Alerta de máquina: abre os detalhes da loja já no histórico de
  // movimentações da máquina.
  const abrirAlertaMaquina = async (alerta) => {
    const maquinaId = alerta?.maquina?.id;
    if (!maquinaId) return;
    let lojaId = alerta?.maquina?.lojaId;
    if (!lojaId) {
      try {
        const { data } = await api.get(`/maquinas/${maquinaId}`);
        lojaId = data?.lojaId ?? data?.loja?.id;
      } catch (err) {
        console.error("Erro ao buscar a loja da máquina:", err.message);
      }
    }
    if (!lojaId) {
      navigate(`/maquinas/${maquinaId}`);
      return;
    }
    navigate(
      `/lojas/${encodeURIComponent(lojaId)}?maquinaId=${encodeURIComponent(maquinaId)}`,
    );
  };

  // Alerta de estoque da loja: abre o Estoque com a loja selecionada.
  const abrirAlertaEstoqueLoja = (alerta) => {
    if (!alerta?.lojaId) {
      navigate("/estoque");
      return;
    }
    navigate(`/estoque?lojaId=${encodeURIComponent(alerta.lojaId)}`);
  };

  const iniciarEscutaAssistente = useCallback(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setAssistenteStatus("erro");
      setAssistenteMensagem(
        "IAgarra nao conseguiu acessar o reconhecimento de voz neste navegador.",
      );
      return;
    }

    if (recognitionRef.current) {
      recognitionRef.current.abort();
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "pt-BR";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    let capturouResultado = false;

    recognition.onstart = () => {
      setAssistenteStatus("ouvindo");
      setAssistenteMensagem("IAgarra ouvindo...");
      setAssistenteTranscricao("");
      setAssistenteResultado(null);
    };

    recognition.onresult = (event) => {
      capturouResultado = true;
      const texto = Array.from(event.results)
        .map((result) => result[0]?.transcript || "")
        .join(" ")
        .trim();

      setAssistenteTranscricao(texto);
      enviarComandoAssistente(texto);
    };

    recognition.onerror = (event) => {
      capturouResultado = true;
      setAssistenteStatus("erro");
      setAssistenteMensagem(
        event.error === "not-allowed"
          ? "Permita o uso do microfone para falar com a IAgarra."
          : "IAgarra nao conseguiu entender. Tente novamente.",
      );
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      if (!capturouResultado) {
        setAssistenteStatus("idle");
        setAssistenteMensagem("Clique na IAgarra e fale um comando.");
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [enviarComandoAssistente]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }
    };
  }, []);

  // Função para remover produto do estoque da loja (usando o id do registro)

  const carregarDados = useCallback(async () => {
    try {
      const isAdmin = usuario?.role === "ADMIN";
      const formatarDataParametro = (data) => {
        const ano = data.getFullYear();
        const mes = String(data.getMonth() + 1).padStart(2, "0");
        const dia = String(data.getDate()).padStart(2, "0");
        return `${ano}-${mes}-${dia}`;
      };
      let periodoComparacaoMensal = null;

      // Buscar lojas e máquinas (acessível para todos)
      const requisicoes = [
        api.get("/lojas").catch((err) => {
          console.error("Erro ao carregar lojas:", err.message);
          return { data: [] };
        }),
        api.get("/maquinas").catch((err) => {
          console.error("Erro ao carregar máquinas:", err.message);
          return { data: [] };
        }),
      ];

      // Adicionar requisições de relatórios apenas para ADMIN
      if (isAdmin) {
        // "Hoje" de Brasília, valha o fuso do aparelho
        const hoje = hojeBrasiliaData();
        const inicioMesAtual = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
        const fimMesAtual = new Date(
          hoje.getFullYear(),
          hoje.getMonth() + 1,
          0,
          23,
          59,
          59,
          999,
        );
        const ultimoDiaMesAnterior = new Date(
          hoje.getFullYear(),
          hoje.getMonth(),
          0,
        ).getDate();
        // diaComparacao = quantos dias do mês atual já se passaram, usado só
        // como multiplicador da média diária do mês anterior (ver mais
        // abaixo, mesma lógica do Ranking de Máquinas). Não é mais usado
        // para limitar a busca do mês anterior — aí buscamos o mês
        // anterior INTEIRO para calcular a média diária real dele; buscar só
        // os primeiros diaComparacao dias super-contava valores registrados
        // manualmente que cobrem o mês inteiro (a checagem de interseção do
        // período pegava o valor cheio do registro mesmo comparando com uma
        // janela parcial).
        const diaComparacao = Math.min(hoje.getDate(), ultimoDiaMesAnterior);
        // Meio-dia: o nome do mês não muda com o fuso do aparelho
        const inicioMesAnterior = new Date(
          hoje.getFullYear(),
          hoje.getMonth() - 1,
          1,
          12,
        );
        const fimMesAnterior = new Date(
          hoje.getFullYear(),
          hoje.getMonth(),
          0,
        );

        periodoComparacaoMensal = {
          diaComparacao,
          diasNoMesAnterior: ultimoDiaMesAnterior,
          inicioMesAtual: formatarDataParametro(inicioMesAtual),
          fimMesAtual: formatarDataParametro(hoje),
          fimMesMachinePay: formatarDataParametro(fimMesAtual),
          inicioMesAnterior: formatarDataParametro(inicioMesAnterior),
          fimMesAnterior: formatarDataParametro(fimMesAnterior),
          nomeMesAnterior: inicioMesAnterior.toLocaleDateString("pt-BR", {
            month: "long",
          }),
        };

        requisicoes.unshift(
          api.get("/relatorios/alertas-estoque").catch((err) => {
            console.error("Erro ao carregar alertas de máquinas:", err.message);
            return { data: { alertas: [] } };
          }),
          api.get("/relatorios/alertas-bom-desempenho").catch((err) => {
            console.error(
              "Erro ao carregar alertas de jogadas fora da meta:",
              err.message,
            );
            return { data: { alertas: [] } };
          }),
          api.get("/relatorios/balanco-semanal").catch((err) => {
            console.error("Erro ao carregar balanço:", err.message);
            return { data: null };
          }),
          api
            .get("/registro-dinheiro/machine-pay-total", {
              params: {
                inicio: periodoComparacaoMensal.inicioMesAtual,
                fim: `${periodoComparacaoMensal.fimMesMachinePay}T23:59`,
              },
            })
            .catch((err) => {
              console.error(
                "Erro ao carregar total Machine Pay do mês atual:",
                err.message,
              );
              return {
                data: {
                  totalBrutoComTaxasMp: 0,
                  totalPix: 0,
                  totalCartao: 0,
                  totalLiquido: 0,
                  maquinaCount: 0,
                },
              };
            }),
          api
            .get("/gastos-variaveis", {
              params: {
                semLojasTeste: true,
                dataInicio: periodoComparacaoMensal.inicioMesAtual,
                dataFim: periodoComparacaoMensal.fimMesAtual,
              },
            })
            .catch((err) => {
              console.error(
                "Erro ao carregar gastos variáveis do mês:",
                err.message,
              );
              return { data: [] };
            }),
          api
            .get("/relatorios/performance-maquinas", {
              params: {
                dataInicio: periodoComparacaoMensal.inicioMesAtual,
                dataFim: periodoComparacaoMensal.fimMesAtual,
              },
            })
            .catch((err) => {
              console.error(
                "Erro ao carregar performance de máquinas do mês:",
                err.message,
              );
              return { data: { performance: [] } };
            }),
          api
            .get("/registro-dinheiro", {
              params: {
                semLojasTeste: true,
                // Só o mês anterior em diante (com 1 dia de folga para
                // fuso); o histórico inteiro não é usado aqui.
                fimAPartirDe: formatarDataParametro(
                  new Date(
                    inicioMesAnterior.getFullYear(),
                    inicioMesAnterior.getMonth(),
                    inicioMesAnterior.getDate() - 1,
                  ),
                ),
              },
            })
            .catch((err) => {
              console.error(
                "Erro ao carregar registros de dinheiro do mês:",
                err.message,
              );
              return { data: [] };
            }),
          // Trocadoras (Blynk) do mês atual: fichas vendidas no balcão
          api
            .get("/blynk/painel", {
              params: {
                semLojasTeste: true,
                inicio: periodoComparacaoMensal.inicioMesAtual,
                fim: periodoComparacaoMensal.fimMesAtual,
              },
            })
            .catch((err) => {
              console.error("Erro ao carregar o Blynk do mês:", err.message);
              return { data: { trocadoras: [] } };
            }),
        );
      }

      // A tela abre assim que lojas e máquinas chegam; cada card do admin
      // se completa sozinho quando o seu pedido termina. Antes a tela
      // esperava todos (inclusive os que consultam Machine Pay/CompactPay
      // máquina por máquina) para mostrar qualquer coisa.
      const [lojasRes, maquinasRes] = await Promise.all(requisicoes.slice(-2));
      setLojas(lojasRes.data || []);
      setMaquinas(maquinasRes.data || []);
      setStats((prev) => ({ ...prev, loading: false }));
      if (lojasRes.data && lojasRes.data.length > 0) {
        carregarAlertasEstoqueLoja();
      }

      if (!isAdmin) {
        setCarregandoCards({});
        return;
      }

      const [
        alertasReq,
        alertasBomDesempenhoReq,
        balancoReq,
        machinePayTotalReq,
        gastoVariavelMesReq,
        performanceMaquinasReq,
        registrosDinheiroReq,
        blynkMesReq,
      ] = requisicoes;
      const pronto = (chave) =>
        setCarregandoCards((prev) => ({ ...prev, [chave]: false }));

      alertasReq.then((res) => {
        setStats((prev) => ({ ...prev, alertas: res.data?.alertas || [] }));
        pronto("alertas");
      });
      alertasBomDesempenhoReq.then((res) => {
        setAlertasBomDesempenho(res.data?.alertas || []);
        pronto("bomDesempenho");
      });
      balancoReq.then((res) => {
        setStats((prev) => ({ ...prev, balanco: res.data }));
        pronto("balanco");
      });
      gastoVariavelMesReq.then((res) => {
        const gastoVariavelMes = (res?.data || []).reduce(
          (acc, gasto) => acc + Number(gasto.valor || 0),
          0,
        );
        setStats((prev) => ({ ...prev, gastoVariavelMes }));
        pronto("gastos");
      });
      performanceMaquinasReq.then((res) => {
        const lista = res?.data?.performance || [];
        const valorFichasSoMes = lista.reduce(
          (acc, p) => acc + Number(p.metricas?.totalFaturamento || 0),
          0,
        );
        setPerformanceMaquinasMes(lista);
        setStats((prev) => ({ ...prev, valorFichasSoMes }));
        pronto("fichas");
      });
      machinePayTotalReq.then((res) => {
        setMachinePayTotal(
          res?.data || {
            totalBrutoComTaxasMp: 0,
            totalPix: 0,
            totalCartao: 0,
            totalLiquido: 0,
            maquinaCount: 0,
          },
        );
        pronto("machinePay");
      });
      registrosDinheiroReq.then((res) => {
        setRegistrosDinheiroMes(Array.isArray(res?.data) ? res.data : []);
      });

      // Faturamento Mensal
      // - Mês atual: Blynk (trocadoras: fichas vendidas no balcão) + Machine
      //   Pay + CompactPay de cada máquina. Máquina de ficha não soma a
      //   CompactPay: o que ela recebe já foi vendido como ficha (Blynk).
      // - Mês anterior: tudo que foi lançado no Registrar Dinheiro no mês
      //   (por máquina e total da loja), mesma fórmula do Relatório. Como o
      //   mês atual ainda está no meio, compara com a média diária dele vezes
      //   os dias que já passaram.
      const [machinePayTotalRes, registrosDinheiroRes, blynkMesRes] =
        await Promise.all([machinePayTotalReq, registrosDinheiroReq, blynkMesReq]);

      const maquinasPagamento = machinePayTotalRes?.data?.maquinas || [];
      const valorMachinePayMes = maquinasPagamento.reduce(
        (soma, m) => soma + Number(m.valorMachinePay || 0),
        0,
      );
      const valorCompactPayMes = maquinasPagamento.reduce(
        (soma, m) => soma + (m.maquinaFicha ? 0 : Number(m.valorCompactPay || 0)),
        0,
      );
      const valorCompactPayFichaIgnorado = maquinasPagamento.reduce(
        (soma, m) => soma + (m.maquinaFicha ? Number(m.valorCompactPay || 0) : 0),
        0,
      );
      const valorBlynkMes = (blynkMesRes?.data?.trocadoras || []).reduce(
        (soma, t) => soma + Number(t.periodo?.total || 0),
        0,
      );
      const faturamentoMesAtual = valorBlynkMes + valorMachinePayMes + valorCompactPayMes;

      const faturamentoMesAnteriorCompleto = somarValorRegistradoConsolidado(
        registrosDinheiroRes?.data || [],
        periodoComparacaoMensal.inicioMesAnterior,
        periodoComparacaoMensal.fimMesAnterior,
      );

      const diasNoMesAnterior = periodoComparacaoMensal.diasNoMesAnterior || 0;
      const mediaDiariaMesAnterior =
        diasNoMesAnterior > 0
          ? faturamentoMesAnteriorCompleto / diasNoMesAnterior
          : 0;
      const faturamentoMesAnterior =
        mediaDiariaMesAnterior * (periodoComparacaoMensal.diaComparacao || 0);

      const diferencaFaturamento =
        faturamentoMesAtual - faturamentoMesAnterior;
      const percentualVariacao =
        faturamentoMesAnterior > 0
          ? (diferencaFaturamento / faturamentoMesAnterior) * 100
          : null;

      const comparativoLucroMensal = {
        valorMesAtual: faturamentoMesAtual,
        valorMesAnterior: faturamentoMesAnterior,
        diferenca: diferencaFaturamento,
        percentualVariacao,
        diaComparacao: periodoComparacaoMensal?.diaComparacao,
        diasNoMesAnterior,
        nomeMesAnterior: periodoComparacaoMensal?.nomeMesAnterior,
        mesAnteriorCompleto: faturamentoMesAnteriorCompleto,
        partesMesAtual: {
          blynk: valorBlynkMes,
          machinePay: valorMachinePayMes,
          compactPay: valorCompactPayMes,
          compactPayFicha: valorCompactPayFichaIgnorado,
        },
      };
      setStats((prev) => ({ ...prev, comparativoLucroMensal }));
      pronto("faturamento");
    } catch (error) {
      console.error("Erro ao carregar dados:", error);
      setStats({
        alertas: [],
        balanco: null,
        comparativoLucroMensal: null,
        gastoVariavelMes: 0,
        valorFichasSoMes: 0,
        loading: false,
      });
      setLojas([]);
      setMaquinas([]);
      setAlertasBomDesempenho([]);
      setMachinePayTotal({
        totalBrutoComTaxasMp: 0,
        totalPix: 0,
        totalCartao: 0,
        totalLiquido: 0,
        maquinaCount: 0,
      });
      setPerformanceMaquinasMes([]);
      setRegistrosDinheiroMes([]);
      setCarregandoCards({});
    }
  }, [usuario]);

  useEffect(() => {
    carregarDados();
    const intervaloMachinePay = setInterval(
      carregarDados,
      30 * 60 * 1000,
    );

    return () => clearInterval(intervaloMachinePay);
  }, [carregarDados]);

  const carregarManutencoesPendentes = useCallback(async () => {
    if (!ehEquipeOperacional(usuario?.role)) {
      setManutencoesPendentes([]);
      return;
    }

    try {
      setLoadingManutencoesPendentes(true);
      const response = await api.get("/manutencoes", {
        params: { status: "PENDENTE" },
      });
      const lista = Array.isArray(response.data) ? response.data : [];
      // Alertas automáticos (origem ALERTA_*) ficam na página de Alertas.
      setManutencoesPendentes(
        lista.filter(
          (item) =>
            item.status === "PENDENTE" && !item.origem?.startsWith("ALERTA_"),
        ),
      );
    } catch (error) {
      console.error("Erro ao carregar manutenções pendentes:", error);
      setManutencoesPendentes([]);
    } finally {
      setLoadingManutencoesPendentes(false);
    }
  }, [usuario?.role]);

  useEffect(() => {
    carregarManutencoesPendentes();
  }, [carregarManutencoesPendentes]);

  useEffect(() => {
    api
      .get("/veiculos")
      .then((response) => setVeiculos(response.data || []))
      .catch((error) => {
        console.error("Erro ao carregar veículos:", error);
        setVeiculos([]);
      });
  }, []);

  // Alertas de estoque baixo de todas as lojas numa requisição só. Antes era
  // uma por loja e a lista sempre ficava vazia (o backend devolvia
  // { total, alertas } e aqui se esperava a lista).
  const carregarAlertasEstoqueLoja = async () => {
    try {
      const { data } = await api.get("/estoque-lojas/alertas");
      setAlertasEstoqueLoja(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Erro ao carregar alertas de estoque de lojas:", error);
      setAlertasEstoqueLoja([]);
    }
  };

  // Carregar itens de suporte técnico (peças/produtos) com estoque abaixo do mínimo
  useEffect(() => {
    const carregarAlertasSuporteTecnico = async () => {
      try {
        const response = await api.get("/suporte-tecnico/itens");
        const itens = response.data || [];
        setItensSuporteBaixoEstoque(
          itens.filter((item) => item.quantidade <= item.estoqueMinimo),
        );
      } catch (error) {
        console.error(
          "Erro ao carregar alertas de estoque de suporte técnico:",
          error,
        );
        setItensSuporteBaixoEstoque([]);
      }
    };

    carregarAlertasSuporteTecnico();
  }, []);

  const carregarVendasPorProduto = async () => {
    try {
      // Buscar todos os dados necessários
      const [movRes, produtosRes, lojasRes, maquinasRes] = await Promise.all([
        api.get("/movimentacoes"),
        api.get("/produtos"),
        api.get("/lojas"),
        api.get("/maquinas"),
      ]);

      const movimentacoes = movRes.data || [];
      const produtosData = produtosRes.data || [];
      const lojasData = lojasRes.data || [];
      const maquinasData = maquinasRes.data || [];


      // Agrupar vendas por produto
      const produtosMap = {};

      movimentacoes.forEach((mov) => {
        if (mov.detalhesProdutos && Array.isArray(mov.detalhesProdutos)) {
          mov.detalhesProdutos.forEach((detalhe) => {
            const produtoId = detalhe.produtoId;
            const quantidadeSaiu = detalhe.quantidadeSaiu || 0;

            // Buscar o produto no array de produtos
            const produto = produtosData.find((p) => p.id === produtoId);
            const produtoNome = produto?.nome || `Produto ${produtoId}`;

            if (!produtosMap[produtoId]) {
              produtosMap[produtoId] = {
                id: produtoId,
                nome: produtoNome,
                emoji: produto?.emoji || "🧸",
                totalVendido: 0,
                vendasPorLoja: {},
              };
            }

            produtosMap[produtoId].totalVendido += quantidadeSaiu;

            // Buscar a máquina e depois a loja
            const maquina =
              maquinasData.find((m) => m.id === mov.maquinaId) || mov.maquina;
            let lojaNome = "Loja não identificada";

            if (maquina) {
              // Se a máquina tem loja como objeto
              if (maquina.loja?.nome) {
                lojaNome = maquina.loja.nome;
              }
              // Se a máquina tem lojaId
              else if (maquina.lojaId) {
                const loja = lojasData.find((l) => l.id === maquina.lojaId);
                lojaNome = loja?.nome || lojaNome;
              }
            }

            if (!produtosMap[produtoId].vendasPorLoja[lojaNome]) {
              produtosMap[produtoId].vendasPorLoja[lojaNome] = 0;
            }
            produtosMap[produtoId].vendasPorLoja[lojaNome] += quantidadeSaiu;
          });
        }
      });

      // Converter para array e ordenar por total vendido
      const produtosArray = Object.values(produtosMap)
        .filter((p) => p.totalVendido > 0)
        .sort((a, b) => b.totalVendido - a.totalVendido);

      setVendasPorProduto(produtosArray);
    } catch (error) {
      console.error("Erro ao carregar vendas por produto:", error);
      setVendasPorProduto([]);
    }
  };

  const toggleDetalhesProdutos = () => {
    if (!mostrarDetalhesProdutos && vendasPorProduto.length === 0) {
      carregarVendasPorProduto();
    }
    setMostrarDetalhesProdutos(!mostrarDetalhesProdutos);
  };

  if (stats.loading) {
    return <PageLoader />;
  }


  const formatarMoeda = (valor) =>
    Number(valor || 0).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const comparativoLucroMensal = stats.comparativoLucroMensal;
  const statusComparativoLucro = !comparativoLucroMensal
    ? "igual"
    : comparativoLucroMensal.diferenca > 0
      ? "acima"
      : comparativoLucroMensal.diferenca < 0
        ? "abaixo"
        : "igual";

  const badgeComparativoLucroClass =
    statusComparativoLucro === "acima"
      ? "bg-emerald-100 text-emerald-800"
      : statusComparativoLucro === "abaixo"
        ? "bg-red-100 text-red-800"
        : "bg-slate-100 text-slate-800";

  const percentualComparativoLucro =
    comparativoLucroMensal?.percentualVariacao === null ||
    comparativoLucroMensal?.percentualVariacao === undefined
      ? null
      : Math.abs(comparativoLucroMensal.percentualVariacao)
          .toFixed(1)
          .replace(".", ",");

  const mesAnteriorComparacao =
    comparativoLucroMensal?.nomeMesAnterior || "mês anterior";

  const textoPercentualComparativoLucro =
    statusComparativoLucro === "acima"
      ? `${percentualComparativoLucro ?? "N/A"}% melhor que ${mesAnteriorComparacao}`
      : statusComparativoLucro === "abaixo"
        ? `${percentualComparativoLucro ?? "N/A"}% pior que ${mesAnteriorComparacao}`
        : `0,0% igual a ${mesAnteriorComparacao}`;

  const textoDiferencaLucro = !comparativoLucroMensal
    ? "R$ 0,00"
    : `${comparativoLucroMensal.diferenca >= 0 ? "+" : "-"}R$ ${formatarMoeda(Math.abs(comparativoLucroMensal.diferenca || 0))}`;

  const classeTextoDiferencaLucro =
    statusComparativoLucro === "acima"
      ? "text-emerald-700"
      : statusComparativoLucro === "abaixo"
        ? "text-red-700"
        : "text-slate-700";

  // Machine Pay e CompactPay (o endpoint traz as duas, com a origem de
  // cada máquina em machinePayPorMaquinaId.fontes).
  const machinePayPorMaquinaId = construirMapaMachinePay(machinePayTotal);

  // Quando a Machine Pay já fechou o mês, o valor lá fica zerado. Nesse caso
  // usamos o último valor registrado no sistema (Registrar Dinheiro) para a
  // máquina no período, em vez de mostrar R$ 0,00.
  const valorRegistradoPorMaquinaId = (() => {
    const mapa = new Map();
    const hoje = new Date();
    const { ano: anoHoje, mes: mesHoje } = partesBrasilia(hoje);
    const inicioMesAtualData = inicioDiaBrasilia(`${anoHoje}-${String(mesHoje).padStart(2, "0")}-01`);

    const parseDataSegura = (valor) => {
      if (!valor) return null;
      const data = new Date(valor);
      return Number.isNaN(data.getTime()) ? null : data;
    };

    registrosDinheiroMes.forEach((registro) => {
      if (!registro.maquinaId) return;

      const inicioRegistro = parseDataSegura(registro.inicio);
      const fimRegistro = parseDataSegura(registro.fim);
      if (
        !inicioRegistro ||
        !fimRegistro ||
        inicioRegistro > hoje ||
        fimRegistro < inicioMesAtualData
      ) {
        return;
      }

      const valor =
        Number(registro.valorDinheiro || 0) +
        Number(registro.valorCartaoPix || 0);
      const criadoEm = parseDataSegura(registro.createdAt)?.getTime() || 0;

      const atual = mapa.get(String(registro.maquinaId));
      if (!atual || criadoEm > atual.criadoEm) {
        mapa.set(String(registro.maquinaId), { valor, criadoEm });
      }
    });

    return mapa;
  })();

  // Inclui máquinas que só recebem pela Machine Pay/CompactPay e ainda não
  // têm coleta no mês (mesmo ajuste do Ranking de Máquinas).
  const top10MaquinasMachinePay = complementarPerformanceComMachinePay(
    performanceMaquinasMes,
    machinePayTotal,
    valorRegistradoPorMaquinaId,
  )
    .map((p) => {
      const maquinaId = String(p.maquina?.id);
      const fichas = Number(p.metricas?.totalFichas || 0);
      // totalFaturamento vem do backend somado a partir do valorFaturado
      // salvo em cada movimentação (calculado com o valorFicha vigente na
      // época), então continua correto mesmo depois que o valor da ficha
      // muda — ao contrário de recalcular aqui com o valor atual da loja.
      const valorFichasHistorico = Number(p.metricas?.totalFaturamento || 0);
      const valorFicha = fichas > 0 ? valorFichasHistorico / fichas : 0;
      const valorMachinePay = machinePayPorMaquinaId.get(maquinaId);
      const registrado = valorRegistradoPorMaquinaId.get(maquinaId);

      const base = { maquinaId, nome: p.maquina?.nome || "-", fichas, valorFicha };

      if (valorMachinePay !== undefined && valorMachinePay > 0) {
        return {
          ...base,
          fonte: obterFontePagamento(machinePayPorMaquinaId, maquinaId),
          valor: valorMachinePay,
          ...(machinePayPorMaquinaId.detalhes?.get(maquinaId) || {}),
        };
      }

      if (registrado && registrado.valor > 0) {
        return { ...base, fonte: "registrado", valor: registrado.valor };
      }

      return { ...base, fonte: "fichas", valor: valorFichasHistorico };
    })
    .sort((a, b) => b.valor - a.valor)
    .slice(0, 10);

  const top10ProdutosBalanco = Array.isArray(stats.balanco?.distribuicaoProdutos)
    ? stats.balanco.distribuicaoProdutos.slice(0, 10)
    : [];

  const assistenteNome = assistenteResultado?.assistente?.nome || "IAgarra";

  const assistenteStatusLabel = {
    idle: assistenteNome,
    ouvindo: `${assistenteNome} ouvindo...`,
    processando: `${assistenteNome} pensando...`,
    erro: `${assistenteNome} nao conseguiu entender`,
    resposta: `${assistenteNome} respondeu`,
  }[assistenteStatus];

  const assistenteBotaoTexto = {
    idle: assistenteNome,
    ouvindo: `${assistenteNome} ouvindo...`,
    processando: `${assistenteNome} pensando...`,
    erro: `${assistenteNome} nao conseguiu entender`,
    resposta: assistenteContextoPendente
      ? `${assistenteNome} complementar`
      : assistenteNome,
  }[assistenteStatus];

  const assistenteStatusClass =
    assistenteStatus === "ouvindo"
      ? "bg-red-100 text-red-700"
      : assistenteStatus === "processando"
        ? "bg-yellow-100 text-yellow-800"
        : assistenteStatus === "erro"
          ? "bg-red-100 text-red-700"
          : assistenteStatus === "resposta"
            ? "bg-emerald-100 text-emerald-700"
            : "bg-slate-100 text-slate-700";

  const lojasAssistente =
    assistenteResultado?.tipo === "estoque"
      ? assistenteResultado?.dados?.lojas || []
      : [];

  void assistenteMensagem;
  void assistenteTranscricao;
  void iniciarEscutaAssistente;
  void assistenteStatusLabel;
  void assistenteBotaoTexto;
  void assistenteStatusClass;
  void lojasAssistente;

  return (
    <div className="min-h-screen bg-background-light bg-pattern teddy-pattern">
      <Navbar />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header com boas-vindas */}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <h1 className="text-4xl font-bold">
                <span className="text-gradient">Dashboard</span> 🧸
              </h1>
              <button
                onClick={() => navigate("/produtos-a-comprar")}
                className="btn-primary flex items-center gap-2"
                title="Abrir lista de compra"
              >
                <span className="text-base">🛒</span>
                Lista de compra
              </button>
              {itensSuporteBaixoEstoque.length > 0 && (
                <button
                  onClick={() => navigate("/suporte-tecnico")}
                  className="flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white text-sm font-bold px-3 py-2 rounded-xl shadow-lg animate-pulse"
                  title={`Estoque baixo no suporte técnico: ${itensSuporteBaixoEstoque
                    .map((item) => item.nome)
                    .join(", ")}`}
                >
                  <span className="text-base">⚠️</span>
                  <span className="truncate max-w-[160px]">
                    {itensSuporteBaixoEstoque[0].nome}
                  </span>
                  {itensSuporteBaixoEstoque.length > 1 && (
                    <span className="flex items-center justify-center w-5 h-5 text-xs font-bold bg-white/20 rounded-full">
                      +{itensSuporteBaixoEstoque.length - 1}
                    </span>
                  )}
                </button>
              )}
            </div>
            <p className="text-gray-600">
              Visão geral do seu sistema de pelúcias
            </p>
          </div>
          <button
            onClick={carregarDados}
            className="btn-primary flex items-center gap-2"
            title="Atualizar dados"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
            Atualizar
          </button>
        </div>

        <IAgarraAssistente />

        {/* Cards de Resumo com design moderno - Apenas para ADMIN */}
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 gap-4 md:gap-6 mb-8 ${
            usuario?.role === "ADMIN" ? "lg:grid-cols-6" : "lg:grid-cols-4"
          }`}
        >
          {/* Faturamento Mensal, Fichas Inseridas, Prêmios Saídos, Alertas de Estoque: só para ADMIN */}
          {usuario?.role === "ADMIN" && (
            <>
              {/* Faturamento Mensal */}
              <div className="stat-card bg-linear-to-br from-yellow-500 to-orange-500 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30">
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Faturamento Mensal
                    </h3>
                    <svg
                      className="w-8 h-8 opacity-80"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                  </div>
                  <p className="text-3xl font-bold">
                    {carregandoCards.faturamento
                      ? "R$ …"
                      : `R$ ${formatarMoeda(
                          comparativoLucroMensal?.valorMesAtual ??
                            stats.balanco?.totais?.totalFaturamento ??
                            0,
                        )}`}
                  </p>
                  {carregandoCards.faturamento ? (
                    <p className="text-xs opacity-75 mt-1">
                      Calculando com Blynk, Machine Pay e CompactPay…
                    </p>
                  ) : comparativoLucroMensal ? (
                    <>
                      <span
                        className={`mt-2 inline-flex items-center gap-2 rounded-full px-2 py-1 text-xs font-bold ${badgeComparativoLucroClass}`}
                      >
                        <span>
                          {statusComparativoLucro === "acima"
                            ? "▲"
                            : statusComparativoLucro === "abaixo"
                              ? "▼"
                              : "="}
                        </span>
                        <span>{textoPercentualComparativoLucro}</span>
                      </span>
                      <p className="text-xs opacity-90 mt-2">
                        Este mês: Blynk R${" "}
                        {formatarMoeda(comparativoLucroMensal.partesMesAtual.blynk)} + Machine Pay R${" "}
                        {formatarMoeda(comparativoLucroMensal.partesMesAtual.machinePay)} + CompactPay R${" "}
                        {formatarMoeda(comparativoLucroMensal.partesMesAtual.compactPay)}
                        {comparativoLucroMensal.partesMesAtual.compactPayFicha > 0 ? " (sem as máquinas de ficha)" : ""}.
                      </p>
                      <p className="text-xs opacity-90 mt-1">
                        {mesAnteriorComparacao.charAt(0).toUpperCase() + mesAnteriorComparacao.slice(1)}: R${" "}
                        {formatarMoeda(comparativoLucroMensal.mesAnteriorCompleto)} registrados no mês ÷{" "}
                        {comparativoLucroMensal.diasNoMesAnterior} dias ×{" "}
                        {comparativoLucroMensal.diaComparacao} dias = R${" "}
                        {formatarMoeda(comparativoLucroMensal.valorMesAnterior)}.
                      </p>
                      <p
                        className={`text-xs font-semibold mt-1 ${classeTextoDiferencaLucro}`}
                      >
                        Diferença acumulada: {textoDiferencaLucro}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs opacity-75 mt-1">💰 Mês atual</p>
                  )}
                </div>
              </div>
              {/* Top 10 Máquinas */}
              <div
                className="stat-card bg-linear-to-br from-amber-400 to-yellow-600 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer"
                onClick={() => navigate("/ranking-maquinas")}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Top 10 Máquinas
                    </h3>
                    <span className="text-2xl opacity-90">🏆</span>
                  </div>
                  {top10MaquinasMachinePay.length > 0 ? (
                    <ol className="text-[11px] leading-tight space-y-0.5">
                      {top10MaquinasMachinePay.map((maquina, idx) => (
                        <li
                          key={maquina.maquinaId || idx}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            {idx + 1}. {maquina.nome}
                          </span>
                          <span
                            className="opacity-80 shrink-0"
                            title={
                              maquina.fonte === "ambos"
                                ? `Machine Pay R$ ${formatarMoeda(maquina.valorMachinePay)} + CompactPay R$ ${formatarMoeda(maquina.valorCompactPay)}`
                                : undefined
                            }
                          >
                            {maquina.fonte === "machinePay"
                              ? "💳"
                              : maquina.fonte === "compactPay"
                                ? "📟"
                                : maquina.fonte === "ambos"
                                  ? "💳📟"
                                : maquina.fonte === "registrado"
                                  ? "🗄️"
                                  : "🎟️"}{" "}
                            R$ {formatarMoeda(maquina.valor)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-3xl font-bold">🥇</p>
                  )}
                  <p className="text-xs opacity-75 mt-2 font-semibold">
                    Ranking, gráficos e produtos →
                  </p>
                </div>
              </div>
              {/* Top 10 Produtos */}
              <div
                className="stat-card bg-linear-to-br from-green-500 to-green-600 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer"
                onClick={() => navigate("/ranking-maquinas?foco=produtos")}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Top 10 Produtos
                    </h3>
                    <span className="text-2xl opacity-90">🧸</span>
                  </div>
                  {top10ProdutosBalanco.length > 0 ? (
                    <ol className="text-[11px] leading-tight space-y-0.5">
                      {top10ProdutosBalanco.map((produto, idx) => (
                        <li
                          key={produto.nome || idx}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            {idx + 1}. {produto.nome}
                          </span>
                          <span className="opacity-80 shrink-0">
                            {produto.quantidadeSaiu}
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-3xl font-bold">
                      {carregandoCards.balanco ? "…" : stats.balanco?.totais?.totalSairam || 0}
                    </p>
                  )}
                  <p className="text-xs opacity-75 mt-2 font-semibold">
                    Ranking completo de produtos →
                  </p>
                </div>
              </div>
              {/* Machine Pay + CompactPay do Mês */}
              <div className="stat-card bg-linear-to-br from-purple-500 to-indigo-600 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 lg:col-start-1 lg:row-start-2">
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Machine Pay + CompactPay do Mês
                    </h3>
                    <svg
                      className="w-8 h-8 opacity-80"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                  </div>
                  <p className="text-3xl font-bold">
                    R${" "}
                    {machinePayTotal && !carregandoCards.machinePay
                      ? formatarMoeda(machinePayTotal.totalBrutoComTaxasMp)
                      : "…"}
                  </p>
                  <p className="text-xs opacity-75 mt-1">
                    {machinePayTotal
                      ? machinePayTotal.totalCompactPay !== undefined
                        ? `💳 MP R$ ${formatarMoeda(machinePayTotal.totalMachinePay)} (${machinePayTotal.maquinaCountMachinePay || 0}) · 📟 CompactPay R$ ${formatarMoeda(machinePayTotal.totalCompactPay)} (${machinePayTotal.maquinaCountCompactPay || 0})`
                        : `${machinePayTotal.maquinaCount || 0} máquinas com ID MP`
                      : "Carregando valores reais..."}
                  </p>
                </div>
              </div>
              {/* Valor por Fichas */}
              <div className="stat-card bg-linear-to-br from-pink-500 to-rose-600 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30">
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Valor por Fichas
                    </h3>
                    <span className="text-2xl opacity-90">🎟️</span>
                  </div>
                  <p className="text-3xl font-bold">
                    R$ {carregandoCards.fichas ? "…" : formatarMoeda(stats.valorFichasSoMes)}
                  </p>
                  <p className="text-xs opacity-75 mt-1">
                    Fichas × valor da ficha no mês, sem Machine Pay/CompactPay/registrado
                  </p>
                </div>
              </div>
              {/* Gastos Variáveis */}
              <div
                className="stat-card bg-linear-to-br from-orange-500 to-red-600 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer"
                onClick={() => navigate("/gastos-variaveis")}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Gastos Variáveis
                    </h3>
                    <span className="text-2xl">🧾</span>
                  </div>
                  <p className="text-3xl font-bold">
                    R$ {carregandoCards.gastos ? "…" : formatarMoeda(stats.gastoVariavelMes)}
                  </p>
                  <p className="text-xs opacity-75 mt-1">
                    Gasolina, estacionamento e outros no mês
                  </p>
                </div>
              </div>
              {/* Alertas de Estoque */}
              <div
                className="stat-card bg-linear-to-br from-red-500 to-red-600 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer"
                onClick={() => {
                  const alertSection = document.getElementById(
                    "alertas-estoque-maquinas",
                  );
                  if (alertSection) {
                    alertSection.scrollIntoView({ behavior: "smooth" });
                  }
                }}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Alertas de Estoque
                    </h3>
                    <svg
                      className="w-8 h-8 opacity-80"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                      />
                    </svg>
                  </div>
                  <p className="text-3xl font-bold">
                    {carregandoCards.alertas
                      ? "…"
                      : stats.alertas.length + alertasEstoqueLoja.length}
                  </p>
                  <p className="text-xs opacity-75 mt-1">
                    ⚠️ {carregandoCards.alertas ? "…" : stats.alertas.length} máquinas · 🏪{" "}
                    {alertasEstoqueLoja.length} lojas
                  </p>
                </div>
              </div>
              {/* Jogadas fora da meta */}
              <div
                className="stat-card bg-linear-to-br from-red-500 to-orange-600 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer"
                onClick={() => {
                  const alertSection = document.getElementById(
                    "alertas-bom-desempenho",
                  );
                  if (alertSection) {
                    alertSection.scrollIntoView({ behavior: "smooth" });
                  }
                }}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Jogadas fora da meta
                    </h3>
                    <svg
                      className="w-8 h-8 opacity-80"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                  </div>
                  <p className="text-3xl font-bold">
                    {carregandoCards.bomDesempenho ? "…" : alertasBomDesempenho.length}
                  </p>
                  <p className="text-xs opacity-75 mt-1">
                    ⚠️ Pelúcias fora do esperado
                  </p>
                </div>
              </div>
              {/* Alertas (atalho pra central) */}
              <div
                className={`stat-card bg-linear-to-br from-rose-600 to-red-800 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer ${
                  alertasRapidos > 0 ? "ring-4 ring-red-300" : ""
                }`}
                onClick={() => navigate("/alertas")}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Central de alertas
                    </h3>
                    <span className="text-2xl opacity-90">🚨</span>
                  </div>
                  <p className="text-3xl font-bold">{alertasRapidos}</p>
                  <p className="text-xs opacity-75 mt-1">
                    WhatsApp, Machine Pay e CompactPay · abrir para ver
                    IN/OUT →
                  </p>
                </div>
              </div>
              {/* Notificações de mudança */}
              <div
                className={`stat-card bg-linear-to-br from-indigo-500 to-blue-700 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer ${
                  notificacoesPendentes > 0 ? "ring-4 ring-amber-300" : ""
                }`}
                onClick={() => navigate("/notificacoes")}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Notificações de mudança
                    </h3>
                    <svg
                      className="w-8 h-8 opacity-80"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                      />
                    </svg>
                  </div>
                  <p className="text-3xl font-bold">
                    {notificacoesPendentes ?? "-"}
                  </p>
                  <p className="text-xs opacity-75 mt-1">
                    {notificacoesPendentes > 0
                      ? "🔔 Aguardando sua aprovação →"
                      : "Nada pendente →"}
                  </p>
                </div>
              </div>
            </>
          )}
          {/* Veículos */}
          <div
            className="stat-card bg-linear-to-br from-gray-700 to-gray-900 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer"
            onClick={() => navigate("/veiculos")}
          >
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium opacity-90">Veículos</h3>
                <svg
                  className="w-8 h-8 opacity-80"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M3 13l2-2m0 0l7-7 7 7M5 11v8a2 2 0 002 2h10a2 2 0 002-2v-8"
                  />
                </svg>
              </div>
              <p className="text-3xl font-bold">🚗🏍️</p>
              <p className="text-xs opacity-75 mt-1">
                Acessar controle de veículos
              </p>
            </div>
          </div>
          {/* Suporte Técnico (só admin) */}
          {usuario?.role === "ADMIN" && (
          <div
            className="stat-card bg-linear-to-br from-cyan-700 to-slate-900 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer"
            onClick={() => navigate("/suporte-tecnico")}
          >
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium opacity-90">
                  Suporte Técnico
                </h3>
                <svg
                  className="w-8 h-8 opacity-80"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                </svg>
              </div>
              <p className="text-3xl font-bold">🔧📦</p>
              <p className="text-xs opacity-75 mt-1">
                Estoque de peças e produtos técnicos
              </p>
            </div>
          </div>
          )}
          {ehEquipeOperacional(usuario?.role) && (
            <div
              className={`stat-card p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer transition-all ${
                manutencoesPendentes.length > 0
                  ? "bg-linear-to-br from-red-600 to-red-800 animate-pulse"
                  : "bg-linear-to-br from-slate-600 to-slate-700"
              }`}
              onClick={() => navigate("/manutencao")}
            >
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-medium opacity-90">
                    Manutenções Pendentes
                  </h3>
                  <span className="text-2xl">🛠️</span>
                </div>
                <p className="text-3xl font-bold">
                  {loadingManutencoesPendentes
                    ? "..."
                    : manutencoesPendentes.length}
                </p>
                <p className="text-xs opacity-75 mt-1">
                  {manutencoesPendentes.length === 0
                    ? "Sem pendências no momento"
                    : ehGestao(usuario?.role)
                      ? "⚠️ Abertas na equipe toda →"
                      : "⚠️ Você possui manutenções para resolver"}
                </p>
              </div>
            </div>
          )}
          {ehEquipeOperacional(usuario?.role) && (
            <div
              className="stat-card bg-linear-to-br from-emerald-600 to-emerald-800 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer"
              onClick={() => setModalGastoVariavel(true)}
            >
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-medium opacity-90">
                    Lançar Gasto Variável
                  </h3>
                  <span className="text-2xl">🧾</span>
                </div>
                <p className="text-3xl font-bold">💰</p>
                <p className="text-xs opacity-75 mt-1">
                  Gasolina, estacionamento e outros
                </p>
              </div>
            </div>
          )}
          {usuario?.role === "OPERADOR_CHEFE" && (
            <>
              <div
                className={`stat-card bg-linear-to-br from-rose-600 to-red-800 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer ${
                  alertasRapidos > 0 ? "ring-4 ring-red-300" : ""
                }`}
                onClick={() => navigate("/alertas")}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Central de alertas
                    </h3>
                    <span className="text-2xl opacity-90">🚨</span>
                  </div>
                  <p className="text-3xl font-bold">{alertasRapidos}</p>
                  <p className="text-xs opacity-75 mt-1">
                    WhatsApp, Machine Pay e CompactPay · abrir para ver
                    IN/OUT →
                  </p>
                </div>
              </div>
              <div
                className="stat-card bg-linear-to-br from-amber-500 to-orange-600 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer"
                onClick={() => navigate("/movimentacoes")}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Movimentações
                    </h3>
                    <span className="text-2xl">📦</span>
                  </div>
                  <p className="text-3xl font-bold">🎮</p>
                  <p className="text-xs opacity-75 mt-1">
                    Registrar coleta e abastecimento →
                  </p>
                </div>
              </div>
              <div
                className="stat-card bg-linear-to-br from-indigo-500 to-indigo-700 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer"
                onClick={() => navigate("/historico-movimentacoes")}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Histórico
                    </h3>
                    <span className="text-2xl">🗂️</span>
                  </div>
                  <p className="text-3xl font-bold">📋</p>
                  <p className="text-xs opacity-75 mt-1">
                    Conferir e corrigir movimentações →
                  </p>
                </div>
              </div>
              <div
                className="stat-card bg-linear-to-br from-teal-600 to-cyan-800 p-4 sm:p-6 rounded-xl shadow-md flex flex-col justify-between min-h-30 cursor-pointer"
                onClick={() => navigate("/lojas")}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium opacity-90">
                      Lojas
                    </h3>
                    <span className="text-2xl">🏪</span>
                  </div>
                  <p className="text-3xl font-bold">{lojas.length}</p>
                  <p className="text-xs opacity-75 mt-1">
                    Ver lojas, máquinas e histórico →
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        {modalGastoVariavel && (
          <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 shadow-lg relative">
              <button
                onClick={() => setModalGastoVariavel(false)}
                style={{
                  position: "absolute",
                  top: 12,
                  right: 16,
                  fontSize: 22,
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "#888",
                }}
                aria-label="Fechar"
              >
                ×
              </button>
              <LancarGastoVariavel
                lojas={lojas}
                veiculos={veiculos}
                onClose={() => setModalGastoVariavel(false)}
                onSuccess={() => setModalGastoVariavel(false)}
              />
            </div>
          </div>
        )}

        {/* Estatísticas de Produtos Totais - Apenas para ADMIN */}
        {usuario?.role === "ADMIN" &&
          stats.balanco?.distribuicaoLojas?.length > 0 && (
            <div className="card-gradient mb-8 border-l-4 border-pink-500 p-4 sm:p-8 rounded-xl shadow-md">
              <div
                className="flex flex-col sm:flex-row items-start sm:items-center justify-between cursor-pointer hover:bg-pink-50/50 transition-colors rounded-xl p-2 sm:p-4 -m-2"
                onClick={toggleDetalhesProdutos}
              >
                <div className="flex-1 min-w-0">
                  <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-2 flex items-center gap-3">
                    <span className="bg-linear-to-br from-pink-500 to-pink-600 p-2 sm:p-3 rounded-xl text-white">
                      🎁
                    </span>
                    Total de Produtos Vendidos
                  </h2>
                  <p className="text-gray-600 text-sm sm:text-base">
                    Soma de todas as lojas no período
                  </p>
                </div>
                <div className="text-left sm:text-right mt-4 sm:mt-0">
                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl sm:text-5xl font-bold text-gradient">
                      {stats.balanco.distribuicaoLojas.reduce(
                        (total, loja) =>
                          total + (loja.produtosVendidos || loja.sairam || 0),
                        0,
                      )}
                    </span>
                    <span className="text-lg sm:text-2xl text-gray-600">
                      unidades
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-gray-500 mt-2">
                    📊 {stats.balanco.distribuicaoLojas.length}{" "}
                    {stats.balanco.distribuicaoLojas.length === 1
                      ? "loja"
                      : "lojas"}{" "}
                    ativas
                  </p>
                  <button className="mt-2 text-xs text-pink-600 font-semibold hover:text-pink-700 flex items-center gap-1">
                    {mostrarDetalhesProdutos ? "▼ Ocultar" : "▶ Ver detalhes"}
                  </button>
                </div>
              </div>

              {/* Detalhes de Vendas por Produto */}
              {mostrarDetalhesProdutos && (
                <div className="mt-6 pt-6 border-t-2 border-pink-200">
                  <h3 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                    <span className="text-2xl">📦</span>
                    Vendas Detalhadas por Produto
                  </h3>

                  {vendasPorProduto.length > 0 ? (
                    <div className="space-y-4">
                      {vendasPorProduto.map((produto) => (
                        <div
                          key={produto.id}
                          className="bg-linear-to-r from-pink-50 to-purple-50 p-5 rounded-xl border-2 border-pink-200 hover:shadow-md transition-all"
                        >
                          <div className="flex items-center justify-between mb-3">
                            <h4 className="text-lg font-bold text-gray-900 flex items-center gap-3">
                              <span className="bg-pink-500 text-white w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold">
                                {produto.totalVendido}
                              </span>
                              <span className="text-2xl">{produto.emoji}</span>
                              <span>{produto.nome}</span>
                            </h4>
                            <span className="badge bg-pink-100 text-pink-700 border-pink-300 text-base px-4 py-2">
                              {produto.totalVendido}{" "}
                              {produto.totalVendido === 1
                                ? "unidade vendida"
                                : "unidades vendidas"}
                            </span>
                          </div>

                          {/* Vendas por Loja */}
                          <div className="mt-3 pl-10">
                            <p className="text-sm font-semibold text-gray-700 mb-2">
                              📍 Vendas por loja:
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                              {Object.entries(produto.vendasPorLoja).map(
                                ([loja, quantidade]) => (
                                  <div
                                    key={loja}
                                    className="bg-white px-3 py-2 rounded-lg border border-pink-200 flex items-center justify-between"
                                  >
                                    <span className="text-sm text-gray-700">
                                      {loja}
                                    </span>
                                    <span className="text-sm font-bold text-pink-600">
                                      {quantidade}
                                    </span>
                                  </div>
                                ),
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-12">
                      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-pink-500 mx-auto mb-4"></div>
                      <p className="text-gray-600">
                        Carregando detalhes dos produtos...
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

        {usuario?.role === "ADMIN" && alertasBomDesempenho.length > 0 && (
          <div
            className="card mb-8 border-l-4 border-red-500"
            id="alertas-bom-desempenho"
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                <span className="bg-red-100 p-2 rounded-lg">⚠️</span>
                Pelúcias saindo fora do esperado
              </h2>
              <span className="badge bg-red-100 text-red-700 border-red-300">
                {alertasBomDesempenho.length}{" "}
                {alertasBomDesempenho.length === 1 ? "alerta" : "alertas"}
              </span>
            </div>
            <div className="space-y-3">
              {alertasBomDesempenho.slice(0, 5).map((alerta) => {
                const acimaDaMeta =
                  alerta.direcao === "acima" ||
                  Number(alerta.jogadasPorPelucia || 0) >
                    Number(alerta.jogadasBoasPorPelucia || 0);

                return (
                  <div
                    key={alerta.id}
                    className={`p-5 rounded-xl shadow-sm ${
                      acimaDaMeta
                        ? "bg-amber-50 border border-amber-200"
                        : "bg-red-50 border border-red-200"
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                          <span className="font-bold text-lg text-gray-900">
                            🎮 {alerta.maquinaNome || "Máquina"}
                          </span>
                          {alerta.lojaNome && (
                            <span
                              className={`rounded-full bg-white px-3 py-1 text-sm font-bold ${
                                acimaDaMeta
                                  ? "text-amber-700 border border-amber-200"
                                  : "text-red-700 border border-red-200"
                              }`}
                            >
                              🏪 {alerta.lojaNome}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-700">
                          Saíram <strong>{alerta.sairam}</strong> pelúcia(s). O
                          contador IN subiu <strong>{alerta.diffIn}</strong> no
                          período, equivalente a{" "}
                          <strong>{alerta.jogadasPeriodo}</strong> jogada(s).
                        </p>
                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div className="rounded-xl bg-white p-3 border border-red-100">
                            <p className="text-xs font-bold uppercase text-gray-500">
                              {acimaDaMeta ? "Saindo depois" : "Saindo antes"}
                            </p>
                            <p
                              className={`text-2xl font-black ${
                                acimaDaMeta ? "text-amber-700" : "text-red-700"
                              }`}
                            >
                              {Number(alerta.jogadasPorPelucia || 0).toFixed(2)}
                            </p>
                            <p className="text-xs text-gray-500">
                              jogadas por pelúcia
                            </p>
                          </div>
                          <div className="rounded-xl bg-white p-3 border border-red-100">
                            <p className="text-xs font-bold uppercase text-gray-500">
                              Esperado
                            </p>
                            <p className="text-2xl font-black text-green-700">
                              {Number(
                                alerta.jogadasBoasPorPelucia || 0,
                              ).toFixed(2)}
                            </p>
                            <p className="text-xs text-gray-500">
                              jogadas por pelúcia
                            </p>
                          </div>
                          <div className="rounded-xl bg-white p-3 border border-red-100">
                            <p className="text-xs font-bold uppercase text-gray-500">
                              Valor por jogada
                            </p>
                            <p className="text-2xl font-black text-gray-900">
                              R$ {Number(alerta.valorPorJogada || 0).toFixed(2)}
                            </p>
                            <p className="text-xs text-gray-500">
                              ficha × fichas para jogar
                            </p>
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <p
                          className={`text-3xl font-bold ${
                            acimaDaMeta ? "text-amber-700" : "text-red-700"
                          }`}
                        >
                          {acimaDaMeta ? "+" : "-"}
                          {Number(alerta.diferencaJogadas || 0).toFixed(2)}
                        </p>
                        <p
                          className={`text-xs mt-1 ${
                            acimaDaMeta ? "text-amber-700" : "text-red-700"
                          }`}
                        >
                          jogadas {acimaDaMeta ? "acima" : "abaixo"} da meta
                        </p>
                      </div>
                    </div>
                    {alerta.mensagem && (
                      <p className="text-sm text-gray-600 mt-3 italic">
                        {alerta.mensagem}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Alertas de Estoque - Apenas para ADMIN */}
        {usuario?.role === "ADMIN" && stats.alertas.length > 0 && (
          <div
            className="card mb-8 border-l-4 border-red-500"
            id="alertas-estoque-maquinas"
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                <span className="bg-red-100 p-2 rounded-lg">⚠️</span>
                Alertas de Estoque em Máquinas
              </h2>
              <span className="badge badge-danger">
                {stats.alertas.length}{" "}
                {stats.alertas.length === 1 ? "alerta" : "alertas"}
              </span>
            </div>
            <div className="space-y-3">
              {stats.alertas.slice(0, 5).map((alerta, index) => (
                <div
                  key={index}
                  role="button"
                  tabIndex={0}
                  title="Abrir histórico de movimentações desta máquina"
                  onClick={() => abrirAlertaMaquina(alerta)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      abrirAlertaMaquina(alerta);
                    }
                  }}
                  className={`cursor-pointer p-5 rounded-xl border-l-4 transition-all duration-200 hover:scale-[1.02] ${
                    alerta.nivelAlerta === "CRÍTICO"
                      ? "bg-linear-to-r from-red-50 to-red-100/50 border-red-500 shadow-red-100 shadow-md"
                      : alerta.nivelAlerta === "ALTO"
                        ? "bg-linear-to-r from-orange-50 to-orange-100/50 border-orange-500 shadow-orange-100 shadow-md"
                        : "bg-linear-to-r from-yellow-50 to-yellow-100/50 border-yellow-500 shadow-yellow-100 shadow-md"
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-bold text-lg text-gray-900">
                          {alerta.maquina.codigo}
                        </span>
                        <span className="text-gray-600">-</span>
                        <span className="text-gray-800 font-medium">
                          {alerta.maquina.nome}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 flex items-center gap-1">
                        <svg
                          className="w-4 h-4"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path
                            fillRule="evenodd"
                            d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z"
                            clipRule="evenodd"
                          />
                        </svg>
                        {alerta.maquina.loja}
                      </p>
                      {alerta.produtos && alerta.produtos.length > 0 && (
                        <p className="text-sm text-gray-700 mt-1 flex flex-wrap gap-1">
                          {alerta.produtos.map((p, i) => (
                            <span
                              key={i}
                              className="bg-white/70 border border-gray-200 px-2 py-0.5 rounded-full text-xs font-medium"
                            >
                              {p.emoji ? `${p.emoji} ` : ""}
                              {p.nome}
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-bold text-gray-900">
                          {alerta.percentualAtual}
                        </span>
                        <span className="text-lg text-gray-600">%</span>
                      </div>
                      <p className="text-xs text-gray-600 mt-1 bg-white/60 px-2 py-1 rounded-full">
                        {alerta.estoqueAtual}/{alerta.capacidadePadrao} unidades
                      </p>
                      {alerta.machinePay && (
                        <p className="text-[11px] text-purple-700 mt-1 bg-purple-50 px-2 py-1 rounded-full">
                          {alerta.machinePay.fonte === "ambos"
                            ? "💳📟 Via Machine Pay + CompactPay"
                            : alerta.machinePay.fonte === "compactPay"
                              ? "📟 Via CompactPay"
                              : "💳 Via Machine Pay"}{" "}
                          · última mov.:{" "}
                          {alerta.machinePay.estoqueRegistrado}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {stats.alertas.length > 5 && !mostrarTodosAlertasMaquinas && (
              <button
                className="block mt-6 w-full text-center bg-linear-to-r from-primary/10 to-accent-yellow/10 hover:from-primary/20 hover:to-accent-yellow/20 text-primary font-bold py-3 rounded-xl transition-all duration-200"
                onClick={() => setMostrarTodosAlertasMaquinas(true)}
              >
                Ver todos os alertas ({stats.alertas.length})
              </button>
            )}
            {mostrarTodosAlertasMaquinas && (
              <div className="mt-6 space-y-3">
                {stats.alertas.slice(5).map((alerta, index) => (
                  <div
                    key={index}
                    role="button"
                    tabIndex={0}
                    title="Abrir histórico de movimentações desta máquina"
                    onClick={() => abrirAlertaMaquina(alerta)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        abrirAlertaMaquina(alerta);
                      }
                    }}
                    className={`cursor-pointer p-5 rounded-xl border-l-4 transition-all duration-200 hover:scale-[1.02] ${
                      alerta.nivelAlerta === "CRÍTICO"
                        ? "bg-linear-to-r from-red-50 to-red-100/50 border-red-500 shadow-red-100 shadow-md"
                        : alerta.nivelAlerta === "ALTO"
                          ? "bg-linear-to-r from-orange-50 to-orange-100/50 border-orange-500 shadow-orange-100 shadow-md"
                          : "bg-linear-to-r from-yellow-50 to-yellow-100/50 border-yellow-500 shadow-yellow-100 shadow-md"
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-bold text-lg text-gray-900">
                            {alerta.maquina.codigo}
                          </span>
                          <span className="text-gray-600">-</span>
                          <span className="text-gray-800 font-medium">
                            {alerta.maquina.nome}
                          </span>
                        </div>
                        <p className="text-sm text-gray-600 flex items-center gap-1">
                          <svg
                            className="w-4 h-4"
                            fill="currentColor"
                            viewBox="0 0 20 20"
                          >
                            <path
                              fillRule="evenodd"
                              d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z"
                              clipRule="evenodd"
                            />
                          </svg>
                          {alerta.maquina.loja}
                        </p>
                        {alerta.produtos && alerta.produtos.length > 0 && (
                          <p className="text-sm text-gray-700 mt-1 flex flex-wrap gap-1">
                            {alerta.produtos.map((p, i) => (
                              <span
                                key={i}
                                className="bg-white/70 border border-gray-200 px-2 py-0.5 rounded-full text-xs font-medium"
                              >
                                {p.emoji ? `${p.emoji} ` : ""}
                                {p.nome}
                              </span>
                            ))}
                          </p>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="flex items-baseline gap-1">
                          <span className="text-3xl font-bold text-gray-900">
                            {alerta.percentualAtual}
                          </span>
                          <span className="text-lg text-gray-600">%</span>
                        </div>
                        <p className="text-xs text-gray-600 mt-1 bg-white/60 px-2 py-1 rounded-full">
                          {alerta.estoqueAtual}/{alerta.capacidadePadrao}{" "}
                          unidades
                        </p>
                        {alerta.machinePay && (
                          <p className="text-[11px] text-purple-700 mt-1 bg-purple-50 px-2 py-1 rounded-full">
                            {alerta.machinePay.fonte === "ambos"
                              ? "💳📟 Via Machine Pay + CompactPay"
                              : alerta.machinePay.fonte === "compactPay"
                                ? "📟 Via CompactPay"
                                : "💳 Via Machine Pay"}{" "}
                            · última mov.:{" "}
                            {alerta.machinePay.estoqueRegistrado}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                <button
                  className="mt-4 w-full text-center bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold py-2 rounded-xl transition-all duration-200"
                  onClick={() => setMostrarTodosAlertasMaquinas(false)}
                >
                  Fechar lista de alertas
                </button>
              </div>
            )}
          </div>
        )}

        {/* Alertas de Estoque de Lojas - Apenas para ADMIN */}
        {usuario?.role === "ADMIN" && alertasEstoqueLoja.length > 0 && (
          <div className="card mb-8 border-l-4 border-orange-500">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                <span className="bg-orange-100 p-2 rounded-lg">🏪</span>
                Alertas de Estoque nas Lojas
              </h2>
              <span className="badge bg-orange-100 text-orange-700 border-orange-300">
                {alertasEstoqueLoja.length}{" "}
                {alertasEstoqueLoja.length === 1 ? "produto" : "produtos"}
              </span>
            </div>
            <div className="space-y-3">
              {alertasEstoqueLoja.slice(0, 5).map((alerta, index) => {
                const percentualAtual =
                  alerta.estoqueMinimo > 0
                    ? Math.round(
                        (alerta.quantidade / alerta.estoqueMinimo) * 100,
                      )
                    : 0;
                const nivelAlerta =
                  percentualAtual <= 25
                    ? "CRÍTICO"
                    : percentualAtual <= 50
                      ? "ALTO"
                      : "MÉDIO";

                return (
                  <div
                    key={`${alerta.lojaId}-${alerta.produtoId}-${index}`}
                    role="button"
                    tabIndex={0}
                    title="Abrir estoque desta loja"
                    onClick={() => abrirAlertaEstoqueLoja(alerta)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        abrirAlertaEstoqueLoja(alerta);
                      }
                    }}
                    className={`cursor-pointer p-5 rounded-xl border-l-4 transition-all duration-200 hover:scale-[1.02] ${
                      nivelAlerta === "CRÍTICO"
                        ? "bg-linear-to-r from-red-50 to-red-100/50 border-red-500 shadow-red-100 shadow-md"
                        : nivelAlerta === "ALTO"
                          ? "bg-linear-to-r from-orange-50 to-orange-100/50 border-orange-500 shadow-orange-100 shadow-md"
                          : "bg-linear-to-r from-yellow-50 to-yellow-100/50 border-yellow-500 shadow-yellow-100 shadow-md"
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-2xl">
                            {alerta.produto.emoji || "📦"}
                          </span>
                          <span className="font-bold text-lg text-gray-900">
                            {alerta.produto.nome}
                          </span>
                        </div>
                        <p className="text-sm text-gray-600 flex items-center gap-1">
                          <svg
                            className="w-4 h-4"
                            fill="currentColor"
                            viewBox="0 0 20 20"
                          >
                            <path
                              fillRule="evenodd"
                              d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z"
                              clipRule="evenodd"
                            />
                          </svg>
                          {alerta.lojaNome}
                        </p>
                        {alerta.produto.codigo && (
                          <p className="text-xs text-gray-500 mt-1">
                            Código: {alerta.produto.codigo}
                          </p>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="flex items-baseline gap-1">
                          <span className="text-3xl font-bold text-gray-900">
                            {alerta.quantidade}
                          </span>
                          <span className="text-lg text-gray-600">un</span>
                        </div>
                        <p className="text-xs text-gray-600 mt-1 bg-white/60 px-2 py-1 rounded-full">
                          Min: {alerta.estoqueMinimo} · {percentualAtual}%
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {alertasEstoqueLoja.length > 5 && (
              <Link
                to="/lojas"
                className="block mt-6 text-center bg-linear-to-r from-orange-500/10 to-orange-600/10 hover:from-orange-500/20 hover:to-orange-600/20 text-orange-700 font-bold py-3 rounded-xl transition-all duration-200"
              >
                Ver todos os alertas de lojas ({alertasEstoqueLoja.length})
              </Link>
            )}
          </div>
        )}

        {/* Distribuição por Loja */}
        {stats.balanco?.distribuicaoLojas?.length > 0 && (
          <div className="card">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                <span className="bg-linear-to-br from-primary to-accent-yellow p-2 rounded-lg">
                  <svg
                    className="w-6 h-6 text-white"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path
                      fillRule="evenodd"
                      d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z"
                      clipRule="evenodd"
                    />
                  </svg>
                </span>
                Performance por Loja
              </h2>
              <span className="badge badge-info">
                {stats.balanco.distribuicaoLojas.length}{" "}
                {stats.balanco.distribuicaoLojas.length === 1
                  ? "loja"
                  : "lojas"}
              </span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-gray-200">
              <table className="table-modern">
                <thead>
                  <tr>
                    <th>
                      <div className="flex items-center gap-2">
                        <svg
                          className="w-4 h-4 text-primary"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path
                            fillRule="evenodd"
                            d="M4 4a2 2 0 012-2h8a2 2 0 012 2v12a1 1 0 110 2h-3a1 1 0 01-1-1v-2a1 1 0 00-1-1H9a1 1 0 00-1 1v2a1 1 0 01-1 1H4a1 1 0 110-2V4zm3 1h2v2H7V5zm2 4H7v2h2V9zm2-4h2v2h-2V5zm2 4h-2v2h2V9z"
                            clipRule="evenodd"
                          />
                        </svg>
                        Loja
                      </div>
                    </th>
                    <th>
                      <div className="flex items-center gap-2">
                        <svg
                          className="w-4 h-4 text-blue-600"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" />
                          <path
                            fillRule="evenodd"
                            d="M4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3zm-3 4a1 1 0 100 2h.01a1 1 0 100-2H7zm3 0a1 1 0 100 2h3a1 1 0 100-2h-3z"
                            clipRule="evenodd"
                          />
                        </svg>
                        Fichas
                      </div>
                    </th>
                    <th>
                      <div className="flex items-center gap-2">
                        <svg
                          className="w-4 h-4 text-green-600"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path d="M5 4a2 2 0 012-2h6a2 2 0 012 2v14l-5-2.5L5 18V4z" />
                        </svg>
                        Prêmios
                      </div>
                    </th>
                    <th>
                      <div className="flex items-center gap-2">
                        <svg
                          className="w-4 h-4 text-accent-yellow"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path d="M8.433 7.418c.155-.103.346-.196.567-.267v1.698a2.305 2.305 0 01-.567-.267C8.07 8.34 8 8.114 8 8c0-.114.07-.34.433-.582zM11 12.849v-1.698c.22.071.412.164.567.267.364.243.433.468.433.582 0 .114-.07.34-.433.582a2.305 2.305 0 01-.567.267z" />
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-13a1 1 0 10-2 0v.092a4.535 4.535 0 00-1.676.662C6.602 6.234 6 7.009 6 8c0 .99.602 1.765 1.324 2.246.48.32 1.054.545 1.676.662v1.941c-.391-.127-.68-.317-.843-.504a1 1 0 10-1.51 1.31c.562.649 1.413 1.076 2.353 1.253V15a1 1 0 102 0v-.092a4.535 4.535 0 001.676-.662C13.398 13.766 14 12.991 14 12c0-.99-.602-1.765-1.324-2.246A4.535 4.535 0 0011 9.092V7.151c.391.127.68.317.843.504a1 1 0 101.511-1.31c-.563-.649-1.413-1.076-2.354-1.253V5z"
                            clipRule="evenodd"
                          />
                        </svg>
                        Faturamento
                      </div>
                    </th>
                    <th>
                      <div className="flex items-center gap-2">
                        <svg
                          className="w-4 h-4 text-purple-600"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path d="M2 11a1 1 0 011-1h2a1 1 0 011 1v5a1 1 0 01-1 1H3a1 1 0 01-1-1v-5zM8 7a1 1 0 011-1h2a1 1 0 011 1v9a1 1 0 01-1 1H9a1 1 0 01-1-1V7zM14 4a1 1 0 011-1h2a1 1 0 011 1v12a1 1 0 01-1 1h-2a1 1 0 01-1-1V4z" />
                        </svg>
                        Média F/P
                      </div>
                    </th>
                    <th>
                      <div className="flex items-center gap-2">
                        <svg
                          className="w-4 h-4 text-pink-600"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path d="M3 1a1 1 0 000 2h1.22l.305 1.222a.997.997 0 00.01.042l1.358 5.43-.893.892C3.74 11.846 4.632 14 6.414 14H15a1 1 0 000-2H6.414l1-1H14a1 1 0 00.894-.553l3-6A1 1 0 0017 3H6.28l-.31-1.243A1 1 0 005 1H3zM16 16.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zM6.5 18a1.5 1.5 0 100-3 1.5 1.5 0 000 3z" />
                        </svg>
                        Produtos Vendidos
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {stats.balanco.distribuicaoLojas.map((loja, index) => (
                    <tr key={index}>
                      <td className="font-bold text-gray-900">
                        <div className="flex items-center gap-2">
                          <div className="w-2 h-2 rounded-full bg-linear-to-r from-primary to-accent-yellow"></div>
                          {loja.nome}
                        </div>
                      </td>
                      <td>
                        <span className="badge bg-blue-50 text-blue-700 border-blue-200">
                          {loja.fichas}
                        </span>
                      </td>
                      <td>
                        <span className="badge bg-green-50 text-green-700 border-green-200">
                          {loja.sairam}
                        </span>
                      </td>
                      <td>
                        <span className="font-bold text-green-600 text-lg">
                          R$ {loja.faturamento.toFixed(2)}
                        </span>
                      </td>
                      <td>
                        <span className="badge bg-purple-50 text-purple-700 border-purple-200">
                          {loja.mediaFichasPremio}
                        </span>
                      </td>
                      <td>
                        <span className="badge bg-pink-50 text-pink-700 border-pink-200">
                          {loja.produtosVendidos || loja.sairam || 0} unidades
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Ação Rápida com design destacado */}
        <div className="mt-8 flex justify-center">
          <Link
            to="/movimentacoes?nova=true"
            className="btn-primary text-lg px-10 py-4 flex items-center gap-3 shadow-2xl"
          >
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 6v6m0 0v6m0-6h6m-6 0H6"
              />
            </svg>
            Registrar Nova Movimentação
          </Link>
        </div>
      </div>

      <Footer />
    </div>
  );
}
