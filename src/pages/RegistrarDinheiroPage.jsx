import { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import api from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import { Navbar } from "../components/Navbar";
import { Footer } from "../components/Footer";
import { PageHeader, AlertBox } from "../components/UIComponents";
import { PageLoader } from "../components/Loading";
import RegistrarDinheiro from "../components/RegistrarDinheiro";
import CampoDinheiro from "../components/CampoDinheiro";
import { hojeBrasiliaData, partesBrasilia } from "../utils/dataBrasilia";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const formatCurrency = (value) =>
  Number(value || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

const formatDateTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return `${date.toLocaleDateString("pt-BR")} às ${date.toLocaleTimeString(
    "pt-BR",
    { hour: "2-digit", minute: "2-digit" },
  )}`;
};

const NOMES_MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const pad = (n) => String(n).padStart(2, "0");

// Mês de referência do registro (AAAA-MM). Usa o meio do período: o início
// e o fim são gravados sem fuso, então o dia 1º às 00h pode virar dia 31 do
// mês anterior dependendo do fuso — o meio do mês nunca muda de mês.
const mesReferenciaDoRegistro = (registro) => {
  const inicio = new Date(registro.inicio).getTime();
  const fim = new Date(registro.fim).getTime();
  if (Number.isNaN(inicio)) return "";
  const meio = partesBrasilia(Number.isNaN(fim) ? inicio : (inicio + fim) / 2);
  return `${meio.ano}-${pad(meio.mes)}`;
};

const nomeDoMes = (anoMes) => {
  if (!anoMes) return "-";
  const [ano, mes] = anoMes.split("-").map(Number);
  return `${NOMES_MESES[mes - 1]} de ${ano}`;
};

const anoMesDeData = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;

const parseNumero = (valor) => {
  if (valor === "" || valor === null || valor === undefined) return 0;
  const texto = String(valor).trim();
  const normalizado = texto.includes(",")
    ? texto.replace(/\./g, "").replace(",", ".")
    : texto;
  const numero = Number(normalizado);
  return Number.isFinite(numero) ? numero : null;
};

const numeroParaInput = (valor) =>
  Number(valor || 0)
    .toFixed(2)
    .replace(".", ",");

// Total do registro = dinheiro + cartão/pix líquido (já sem a taxa).
const totalDoRegistro = (r) =>
  Number(r.valorDinheiro || 0) + Number(r.valorCartaoPixLiquido || 0);

// Períodos rápidos (mês de referência de/até)
const PERIODOS_RAPIDOS = [
  {
    id: "mes-passado",
    label: "Mês passado",
    calcular: () => {
      const d = hojeBrasiliaData();
      const m = anoMesDeData(new Date(d.getFullYear(), d.getMonth() - 1, 1));
      return { de: m, ate: m };
    },
  },
  {
    id: "este-mes",
    label: "Este mês",
    calcular: () => {
      const m = anoMesDeData(hojeBrasiliaData());
      return { de: m, ate: m };
    },
  },
  {
    id: "3-meses",
    label: "Últimos 3 meses",
    calcular: () => {
      const d = hojeBrasiliaData();
      return {
        de: anoMesDeData(new Date(d.getFullYear(), d.getMonth() - 2, 1)),
        ate: anoMesDeData(d),
      };
    },
  },
  {
    id: "6-meses",
    label: "Últimos 6 meses",
    calcular: () => {
      const d = hojeBrasiliaData();
      return {
        de: anoMesDeData(new Date(d.getFullYear(), d.getMonth() - 5, 1)),
        ate: anoMesDeData(d),
      };
    },
  },
  {
    id: "este-ano",
    label: "Este ano",
    calcular: () => {
      const d = hojeBrasiliaData();
      return { de: `${d.getFullYear()}-01`, ate: anoMesDeData(d) };
    },
  },
  { id: "tudo", label: "Tudo", calcular: () => ({ de: "", ate: "" }) },
];

const ORDENACOES = [
  { id: "registro-desc", label: "Registrados mais recentemente" },
  { id: "mes-desc", label: "Mês de referência (mais novo primeiro)" },
  { id: "mes-asc", label: "Mês de referência (mais antigo primeiro)" },
  { id: "total-desc", label: "Maior valor total" },
  { id: "total-asc", label: "Menor valor total" },
  { id: "loja-asc", label: "Loja (A → Z)" },
];

const TIPOS = [
  { id: "", label: "Todos", descricao: "Máquinas e total da loja" },
  { id: "maquina", label: "🎮 Por máquina", descricao: "Lançado em uma máquina" },
  { id: "loja", label: "🏪 Total da loja", descricao: "Valor da loja inteira" },
];

const FILTROS_INICIAIS = {
  busca: "",
  lojaId: "",
  maquinaId: "",
  tipo: "",
  mesDe: "",
  mesAte: "",
  valorMin: "",
  valorMax: "",
  somenteComObservacao: false,
  somenteDuplicados: false,
  autor: "",
};

const POR_PAGINA = 30;

// A conferência de duplicados começa em dezembro/2026 (quando o sistema
// passou a gravar quem registrou). Registros feitos antes não entram.
const INICIO_CONFERENCIA_DUPLICADOS = new Date("2026-12-01T00:00:00-03:00");
const entraNaConferencia = (r) =>
  new Date(r.createdAt) >= INICIO_CONFERENCIA_DUPLICADOS;

// ---------------------------------------------------------------------------
// Componentes pequenos
// ---------------------------------------------------------------------------

function CardResumo({ titulo, valor, detalhe, cor }) {
  return (
    <div className={`rounded-xl p-4 shadow border-l-4 bg-white ${cor}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        {titulo}
      </p>
      <p className="text-2xl font-bold text-gray-900 mt-1">{valor}</p>
      {detalhe && <p className="text-xs text-gray-500 mt-1">{detalhe}</p>}
    </div>
  );
}

function Chip({ children, onRemove }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-3 py-1 text-xs font-semibold">
      {children}
      <button
        type="button"
        onClick={onRemove}
        className="ml-1 rounded-full w-4 h-4 leading-4 text-center hover:bg-amber-300"
        aria-label="Remover filtro"
        title="Remover este filtro"
      >
        ×
      </button>
    </span>
  );
}

function ModalBase({ children, onClose, largura = "max-w-lg", fecharComEsc = true }) {
  useEffect(() => {
    if (!fecharComEsc) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, fecharComEsc]);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className={`relative w-full ${largura}`}>
        <button
          onClick={onClose}
          className="absolute -top-3 -right-3 z-10 w-9 h-9 rounded-full bg-white shadow text-gray-600 text-xl hover:bg-gray-100"
          aria-label="Fechar"
          title="Fechar"
        >
          ×
        </button>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------

export function RegistrarDinheiroPage() {
  const { isAdmin } = useAuth();
  // Alterar e excluir: só admin (o backend também barra)
  const podeGerenciar = isAdmin();
  const [lojas, setLojas] = useState([]);
  const [maquinas, setMaquinas] = useState([]);
  const [registros, setRegistros] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [modalNovo, setModalNovo] = useState(false);
  const [editando, setEditando] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [expandido, setExpandido] = useState(null);
  const [destacadoId, setDestacadoId] = useState(null);

  const [filtros, setFiltros] = useState(() => ({
    ...FILTROS_INICIAIS,
    // Padrão: últimos 6 meses (cobre o fechamento do mês passado mesmo na
    // virada do ano)
    ...PERIODOS_RAPIDOS.find((p) => p.id === "6-meses").calcular(),
  }));
  const [ordenacao, setOrdenacao] = useState("registro-desc");
  const [agruparPorMes, setAgruparPorMes] = useState(true);
  const [mostrarFiltrosAvancados, setMostrarFiltrosAvancados] = useState(false);
  const [limite, setLimite] = useState(POR_PAGINA);

  const setFiltro = (campo, valor) => {
    setFiltros((prev) => ({ ...prev, [campo]: valor }));
    setLimite(POR_PAGINA);
  };

  // ------------------------------------------------------------------ dados
  const carregarRegistros = async () => {
    try {
      const res = await api.get("/registro-dinheiro");
      setRegistros(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error("Erro ao carregar registros de dinheiro:", err);
      setError("Não foi possível carregar o histórico de registros.");
    }
  };

  useEffect(() => {
    const carregar = async () => {
      setLoading(true);
      try {
        const [lojasRes, maqRes] = await Promise.all([
          api.get("/lojas"),
          api.get("/maquinas"),
        ]);
        setLojas(lojasRes.data || []);
        setMaquinas(maqRes.data || []);
      } catch (err) {
        console.error("Erro ao carregar lojas/máquinas:", err);
      }
      await carregarRegistros();
      setLoading(false);
    };
    carregar();
  }, []);

  const lojaPorId = useMemo(
    () => Object.fromEntries(lojas.map((l) => [l.id, l])),
    [lojas],
  );
  const maquinaPorId = useMemo(
    () => Object.fromEntries(maquinas.map((m) => [m.id, m])),
    [maquinas],
  );

  // Registros enriquecidos (nomes, mês, total, duplicados)
  //
  // Duplicado = mesma loja/máquina no mesmo mês E repetindo algum valor:
  // dois com dinheiro ou dois com cartão/pix. Lançar a loja duas vezes, uma
  // só com dinheiro e outra só com cartão, não conta. O gasto fixo não entra:
  // ele é calculado sozinho em todo registro da loja, e Relatório/Gráficos já
  // usam só o do registro mais recente de cada mês.
  const registrosEnriquecidos = useMemo(() => {
    const contagem = {};
    const temValor = (r) => ({
      dinheiro: Number(r.valorDinheiro || 0) > 0,
      cartao: Number(r.valorCartaoPix || 0) > 0,
    });
    const base = registros.map((r) => {
      const mes = mesReferenciaDoRegistro(r);
      const chave = `${r.lojaId}|${r.registrarTotalLoja ? "loja" : r.maquinaId || ""}|${mes}`;
      const valores = entraNaConferencia(r) ? temValor(r) : { dinheiro: false, cartao: false };
      contagem[chave] = contagem[chave] || { dinheiro: 0, cartao: 0 };
      Object.keys(valores).forEach((k) => {
        if (valores[k]) contagem[chave][k] += 1;
      });
      return {
        _valores: valores,
        ...r,
        _mes: mes,
        _chave: chave,
        _lojaNome: lojaPorId[r.lojaId]?.nome || "Loja removida",
        _maquinaNome: r.registrarTotalLoja
          ? null
          : maquinaPorId[r.maquinaId]?.nome || (r.maquinaId ? "Máquina removida" : "Sem máquina"),
        _total: totalDoRegistro(r),
      };
    });
    const NOMES = { dinheiro: "dinheiro", cartao: "cartão/pix" };
    return base.map((r) => {
      const motivos = Object.keys(NOMES)
        .filter((k) => r._valores[k] && contagem[r._chave][k] > 1)
        .map((k) => NOMES[k]);
      return { ...r, _duplicado: motivos.length > 0, _motivosDuplicado: motivos };
    });
  }, [registros, lojaPorId, maquinaPorId]);

  // Máquinas que aparecem no filtro: as da loja escolhida que têm registro
  const maquinasDoFiltro = useMemo(() => {
    const ids = new Set(
      registrosEnriquecidos
        .filter((r) => !r.registrarTotalLoja && r.maquinaId)
        .filter((r) => !filtros.lojaId || r.lojaId === filtros.lojaId)
        .map((r) => r.maquinaId),
    );
    return [...ids]
      .map((id) => ({ id, nome: maquinaPorId[id]?.nome || "Máquina removida" }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [registrosEnriquecidos, filtros.lojaId, maquinaPorId]);

  const autoresDoFiltro = useMemo(
    () =>
      [...new Set(registros.map((r) => r.registradoPorNome).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [registros],
  );

  const lojasDoFiltro = useMemo(() => {
    const ids = new Set(registrosEnriquecidos.map((r) => r.lojaId));
    return lojas
      .filter((l) => ids.has(l.id))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [registrosEnriquecidos, lojas]);

  // ----------------------------------------------------------- filtragem
  const filtrados = useMemo(() => {
    const busca = filtros.busca.trim().toLowerCase();
    const min = parseNumero(filtros.valorMin);
    const max = parseNumero(filtros.valorMax);

    const lista = registrosEnriquecidos.filter((r) => {
      if (filtros.lojaId && r.lojaId !== filtros.lojaId) return false;
      if (filtros.maquinaId && r.maquinaId !== filtros.maquinaId) return false;
      if (filtros.tipo === "maquina" && r.registrarTotalLoja) return false;
      if (filtros.tipo === "loja" && !r.registrarTotalLoja) return false;
      if (filtros.mesDe && r._mes < filtros.mesDe) return false;
      if (filtros.mesAte && r._mes > filtros.mesAte) return false;
      if (filtros.valorMin !== "" && min !== null && r._total < min) return false;
      if (filtros.valorMax !== "" && max !== null && r._total > max) return false;
      if (filtros.somenteComObservacao && !r.observacoes?.trim()) return false;
      if (filtros.somenteDuplicados && !r._duplicado) return false;
      if (filtros.autor === "__sem__" && r.registradoPorNome) return false;
      if (filtros.autor && filtros.autor !== "__sem__" && r.registradoPorNome !== filtros.autor)
        return false;
      if (busca) {
        const texto = [
          r._lojaNome,
          r._maquinaNome,
          r.observacoes,
          r.registradoPorNome,
          r.alteradoPorNome,
          nomeDoMes(r._mes),
          String(r.id),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!texto.includes(busca)) return false;
      }
      return true;
    });

    const ordenadores = {
      "registro-desc": (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
      "mes-desc": (a, b) =>
        b._mes.localeCompare(a._mes) || a._lojaNome.localeCompare(b._lojaNome),
      "mes-asc": (a, b) =>
        a._mes.localeCompare(b._mes) || a._lojaNome.localeCompare(b._lojaNome),
      "total-desc": (a, b) => b._total - a._total,
      "total-asc": (a, b) => a._total - b._total,
      "loja-asc": (a, b) =>
        a._lojaNome.localeCompare(b._lojaNome) || b._mes.localeCompare(a._mes),
    };
    return [...lista].sort(ordenadores[ordenacao]);
  }, [registrosEnriquecidos, filtros, ordenacao]);

  const resumo = useMemo(() => {
    const soma = (campo) =>
      filtrados.reduce((acc, r) => acc + Number(r[campo] || 0), 0);
    return {
      dinheiro: soma("valorDinheiro"),
      cartaoBruto: soma("valorCartaoPix"),
      cartaoLiquido: soma("valorCartaoPixLiquido"),
      taxas: soma("taxaDeCartao"),
      total: filtrados.reduce((acc, r) => acc + r._total, 0),
      qtdLoja: filtrados.filter((r) => r.registrarTotalLoja).length,
      qtdMaquina: filtrados.filter((r) => !r.registrarTotalLoja).length,
      duplicados: registrosEnriquecidos.filter((r) => r._duplicado).length,
    };
  }, [filtrados, registrosEnriquecidos]);

  const visiveis = filtrados.slice(0, limite);

  // Agrupamento por mês de referência (só quando a ordenação é por mês ou
  // por data de registro, onde faz sentido visualmente)
  const grupos = useMemo(() => {
    if (!agruparPorMes) return [{ chave: "todos", itens: visiveis }];
    const mapa = new Map();
    visiveis.forEach((r) => {
      if (!mapa.has(r._mes)) mapa.set(r._mes, []);
      mapa.get(r._mes).push(r);
    });
    return [...mapa.entries()].map(([chave, itens]) => ({ chave, itens }));
  }, [visiveis, agruparPorMes]);

  const totaisPorMes = useMemo(() => {
    const mapa = {};
    filtrados.forEach((r) => {
      mapa[r._mes] = mapa[r._mes] || { total: 0, qtd: 0 };
      mapa[r._mes].total += r._total;
      mapa[r._mes].qtd += 1;
    });
    return mapa;
  }, [filtrados]);

  // Chips dos filtros ativos
  const periodoAtivo = PERIODOS_RAPIDOS.find((p) => {
    const { de, ate } = p.calcular();
    return de === filtros.mesDe && ate === filtros.mesAte;
  });

  const chipsAtivos = [];
  if (filtros.busca)
    chipsAtivos.push({ label: `Busca: "${filtros.busca}"`, limpar: () => setFiltro("busca", "") });
  if (filtros.mesDe || filtros.mesAte)
    chipsAtivos.push({
      label: periodoAtivo
        ? `Período: ${periodoAtivo.label}`
        : `Período: ${filtros.mesDe ? nomeDoMes(filtros.mesDe) : "início"} → ${
            filtros.mesAte ? nomeDoMes(filtros.mesAte) : "hoje"
          }`,
      limpar: () => setFiltros((p) => ({ ...p, mesDe: "", mesAte: "" })),
    });
  if (filtros.lojaId)
    chipsAtivos.push({
      label: `Loja: ${lojaPorId[filtros.lojaId]?.nome || "-"}`,
      limpar: () => setFiltros((p) => ({ ...p, lojaId: "", maquinaId: "" })),
    });
  if (filtros.maquinaId)
    chipsAtivos.push({
      label: `Máquina: ${maquinaPorId[filtros.maquinaId]?.nome || "-"}`,
      limpar: () => setFiltro("maquinaId", ""),
    });
  if (filtros.tipo)
    chipsAtivos.push({
      label: filtros.tipo === "loja" ? "Só total da loja" : "Só por máquina",
      limpar: () => setFiltro("tipo", ""),
    });
  if (filtros.valorMin !== "")
    chipsAtivos.push({ label: `Total ≥ R$ ${filtros.valorMin}`, limpar: () => setFiltro("valorMin", "") });
  if (filtros.valorMax !== "")
    chipsAtivos.push({ label: `Total ≤ R$ ${filtros.valorMax}`, limpar: () => setFiltro("valorMax", "") });
  if (filtros.somenteComObservacao)
    chipsAtivos.push({ label: "Com observação", limpar: () => setFiltro("somenteComObservacao", false) });
  if (filtros.autor)
    chipsAtivos.push({
      label: filtros.autor === "__sem__" ? "Sem autor (antigos)" : `Registrado por: ${filtros.autor}`,
      limpar: () => setFiltro("autor", ""),
    });
  if (filtros.somenteDuplicados)
    chipsAtivos.push({ label: "Possíveis duplicados", limpar: () => setFiltro("somenteDuplicados", false) });

  const limparTudo = () => {
    setFiltros(FILTROS_INICIAIS);
    setLimite(POR_PAGINA);
  };

  // ------------------------------------------------------------- ações
  // Registros por loja/alvo/mês: o formulário usa para marcar de verde o que
  // já foi registrado e avisar antes de registrar de novo.
  const registrosPorChave = useMemo(() => {
    const mapa = new Map();
    for (const r of registros) {
      const chave = `${r.lojaId}|${r.registrarTotalLoja ? "loja" : r.maquinaId || ""}|${mesReferenciaDoRegistro(r)}`;
      if (!mapa.has(chave)) mapa.set(chave, []);
      mapa.get(chave).push(r);
    }
    return mapa;
  }, [registros]);

  // Várias máquinas de uma vez: salva uma por uma e devolve o que falhou,
  // para o formulário continuar aberto só com essas.
  const registrarLote = async (lista) => {
    setError("");
    setSuccess("");
    const ok = [];
    const falhas = [];
    for (const item of lista) {
      try {
        await api.post("/registro-dinheiro", item.dados);
        ok.push(item.maquinaId);
      } catch (err) {
        falhas.push({
          maquinaId: item.maquinaId,
          nome: item.nome,
          erro: err?.response?.data?.error || "Erro ao registrar.",
        });
      }
    }
    await carregarRegistros();
    if (falhas.length === 0) {
      setSuccess(
        `${ok.length} máquina${ok.length === 1 ? "" : "s"} registrada${ok.length === 1 ? "" : "s"} com sucesso!`,
      );
      setModalNovo(false);
      setOrdenacao("registro-desc");
      setFiltros(FILTROS_INICIAIS);
    } else {
      Swal.fire({
        icon: ok.length ? "warning" : "error",
        title: ok.length
          ? `${ok.length} registrada${ok.length === 1 ? "" : "s"}, ${falhas.length} com erro`
          : "Não foi possível registrar",
        html: `<ul style="text-align:left;font-size:14px">${falhas
          .map((f) => `<li><b>${f.nome}</b>: ${f.erro}</li>`)
          .join("")}</ul><p style="font-size:13px;margin-top:8px">As que deram erro continuam no formulário.</p>`,
      });
    }
    return { ok, falhas };
  };

  const registrarNovo = async (data) => {
    try {
      setError("");
      setSuccess("");
      const response = await api.post("/registro-dinheiro", data);
      const mensagemFechamento = (fechamento, nome) => {
        if (!fechamento?.executado) return null;
        if (fechamento.concluido) {
          return fechamento.jaExistia
            ? `esse período já estava fechado na ${nome}`
            : `fechamento concluído na ${nome}`;
        }
        return `a ${nome} não confirmou o fechamento${
          fechamento.erro ? ` (${fechamento.erro})` : ""
        }`;
      };
      const mensagens = [
        mensagemFechamento(response.data?.fechamentoMachinePay, "Machine Pay"),
        mensagemFechamento(response.data?.fechamentoCompactPay, "CompactPay"),
      ].filter(Boolean);
      setSuccess(
        mensagens.length
          ? `Registro salvo: ${mensagens.join("; ")}.`
          : "Registro de dinheiro salvo com sucesso!",
      );
      setModalNovo(false);
      await carregarRegistros();
      // Garante que o novo registro aparece no topo, destacado
      setOrdenacao("registro-desc");
      setFiltros(FILTROS_INICIAIS);
      setDestacadoId(response.data?.id ?? null);
      setTimeout(() => setDestacadoId(null), 4000);
    } catch (err) {
      // Mantém o modal aberto para não perder o que foi digitado
      Swal.fire(
        "Não foi possível registrar",
        err?.response?.data?.error || "Erro ao registrar dinheiro.",
        "error",
      );
    }
  };

  const abrirEdicao = (r) => {
    setEditando(r);
    setEditForm({
      valorDinheiro: numeroParaInput(r.valorDinheiro),
      valorCartaoPix: numeroParaInput(r.valorCartaoPix),
      percentualTaxaCartaoMedia: numeroParaInput(r.percentualTaxaCartaoMedia),
      observacoes: r.observacoes || "",
    });
  };

  const previaEdicao = useMemo(() => {
    const dinheiro = parseNumero(editForm.valorDinheiro);
    const cartao = parseNumero(editForm.valorCartaoPix);
    const perc = parseNumero(editForm.percentualTaxaCartaoMedia);
    if (dinheiro === null || cartao === null || perc === null) return null;
    const taxa = Number((cartao * (Math.min(Math.max(perc, 0), 100) / 100)).toFixed(2));
    const liquido = Math.max(cartao - taxa, 0);
    return { dinheiro, cartao, perc, taxa, liquido, total: dinheiro + liquido };
  }, [editForm]);

  const salvarEdicao = async () => {
    if (!editando || salvandoEdicao) return;
    if (!previaEdicao) {
      Swal.fire("Valor inválido", "Confira os números digitados (ex: 1.234,56).", "warning");
      return;
    }
    if (previaEdicao.dinheiro < 0 || previaEdicao.cartao < 0) {
      Swal.fire("Valor inválido", "Os valores não podem ser negativos.", "warning");
      return;
    }
    try {
      setSalvandoEdicao(true);
      await api.put(`/registro-dinheiro/${editando.id}`, {
        valorDinheiro: previaEdicao.dinheiro,
        valorCartaoPix: previaEdicao.cartao,
        percentualTaxaCartaoMedia: previaEdicao.perc,
        observacoes: editForm.observacoes,
      });
      setSuccess(
        `Registro de ${editando._maquinaNome || editando._lojaNome} (${nomeDoMes(
          editando._mes,
        )}) atualizado!`,
      );
      const id = editando.id;
      setEditando(null);
      await carregarRegistros();
      setDestacadoId(id);
      setTimeout(() => setDestacadoId(null), 4000);
    } catch (err) {
      Swal.fire(
        "Erro",
        err?.response?.data?.error || "Não foi possível atualizar o registro.",
        "error",
      );
    } finally {
      setSalvandoEdicao(false);
    }
  };

  const excluirRegistro = async (r) => {
    const alvo = r.registrarTotalLoja
      ? `o <b>total da loja ${r._lojaNome}</b>`
      : `a máquina <b>${r._maquinaNome}</b> (${r._lojaNome})`;
    const confirmacao = await Swal.fire({
      icon: "warning",
      title: "Excluir este registro?",
      html: `
        <div style="text-align:left;font-size:15px;line-height:1.5">
          <p>Você vai excluir o registro de ${alvo} referente a <b>${nomeDoMes(r._mes)}</b>:</p>
          <ul style="margin:10px 0 10px 18px;list-style:disc">
            <li>Dinheiro: <b>${formatCurrency(r.valorDinheiro)}</b></li>
            <li>Cartão/Pix: <b>${formatCurrency(r.valorCartaoPix)}</b></li>
            <li>Total: <b>${formatCurrency(r._total)}</b></li>
          </ul>
          ${
            r.registrarTotalLoja
              ? `<p style="color:#92400e">• Os gastos variáveis lançados junto com este registro também serão excluídos.</p>`
              : ""
          }
          <p style="color:#92400e">• O fechamento já feito na Machine Pay/CompactPay <b>não</b> é desfeito.</p>
          <p style="color:#b91c1c;margin-top:8px"><b>Essa ação não pode ser desfeita.</b></p>
        </div>`,
      showCancelButton: true,
      confirmButtonText: "Sim, excluir",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      focusCancel: true,
    });
    if (!confirmacao.isConfirmed) return;

    try {
      const res = await api.delete(`/registro-dinheiro/${r.id}`);
      const gastos = res.data?.gastosVariaveisRemovidos || 0;
      setSuccess(
        `Registro excluído.${
          gastos ? ` ${gastos} gasto(s) variável(is) ligado(s) a ele também foram removidos.` : ""
        }`,
      );
      if (expandido === r.id) setExpandido(null);
      await carregarRegistros();
    } catch (err) {
      Swal.fire(
        "Erro",
        err?.response?.data?.error || "Não foi possível excluir o registro.",
        "error",
      );
    }
  };

  // ------------------------------------------------------------- render
  if (loading) return <PageLoader />;

  const inputClass =
    "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400";
  const labelClass = "block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1";

  return (
    <div className="min-h-screen bg-background-light bg-pattern teddy-pattern">
      <Navbar />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          title="Registrar Dinheiro"
          subtitle="Lance o fechamento mensal de dinheiro e cartão/pix e consulte tudo o que já foi registrado"
          icon="💰"
          action={
            <button
              onClick={() => setModalNovo(true)}
              className="btn-primary text-lg px-6 py-3 shadow-lg"
            >
              + Novo registro
            </button>
          }
        />

        {error && <AlertBox type="error" message={error} onClose={() => setError("")} />}
        {success && (
          <AlertBox type="success" message={success} onClose={() => setSuccess("")} />
        )}

        {/* ------------------------------------------------ Resumo */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <CardResumo
            titulo="Total no filtro"
            valor={formatCurrency(resumo.total)}
            detalhe="Dinheiro + cartão/pix líquido"
            cor="border-amber-500"
          />
          <CardResumo
            titulo="💵 Dinheiro"
            valor={formatCurrency(resumo.dinheiro)}
            detalhe="Cédulas e moedas recolhidas"
            cor="border-green-500"
          />
          <CardResumo
            titulo="💳 Cartão / Pix"
            valor={formatCurrency(resumo.cartaoBruto)}
            detalhe={`Líquido ${formatCurrency(resumo.cartaoLiquido)} · taxas ${formatCurrency(resumo.taxas)}`}
            cor="border-blue-500"
          />
          <CardResumo
            titulo="📋 Registros"
            valor={filtrados.length}
            detalhe={`${resumo.qtdMaquina} por máquina · ${resumo.qtdLoja} total da loja`}
            cor="border-gray-400"
          />
        </div>

        {resumo.duplicados > 0 && !filtros.somenteDuplicados && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-900">
            <span>
              ⚠️ <b>{resumo.duplicados}</b> registro(s) parecem duplicados: mesma loja/máquina
              no mesmo mês com <b>dinheiro</b> ou <b>cartão/pix</b> lançado mais de uma vez.
              Vale conferir. <span className="text-orange-700">(Só registros feitos a partir de 01/12/2026.)</span>
            </span>
            <button
              onClick={() => setFiltros({ ...FILTROS_INICIAIS, somenteDuplicados: true })}
              className="rounded-lg bg-orange-600 px-3 py-1.5 font-semibold text-white hover:bg-orange-700"
            >
              Ver duplicados
            </button>
          </div>
        )}

        {/* ------------------------------------------------ Filtros */}
        <div className="card-gradient mb-6 space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="flex-1">
              <label className={labelClass}>🔎 Buscar</label>
              <input
                type="text"
                value={filtros.busca}
                onChange={(e) => setFiltro("busca", e.target.value)}
                placeholder="Digite loja, máquina, mês, quem registrou ou parte da observação..."
                className={inputClass}
              />
            </div>
            <div className="md:w-72">
              <label className={labelClass}>↕️ Ordenar por</label>
              <select
                value={ordenacao}
                onChange={(e) => setOrdenacao(e.target.value)}
                className={inputClass}
              >
                {ORDENACOES.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>📅 Mês de referência</label>
            <div className="flex flex-wrap gap-2">
              {PERIODOS_RAPIDOS.map((p) => {
                const ativo = periodoAtivo?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setFiltros((prev) => ({ ...prev, ...p.calcular() }));
                      setLimite(POR_PAGINA);
                    }}
                    className={`rounded-full px-4 py-1.5 text-sm font-semibold border transition ${
                      ativo
                        ? "bg-amber-500 border-amber-500 text-white shadow"
                        : "bg-white border-gray-300 text-gray-700 hover:border-amber-400"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
              <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-gray-600">
                <span>ou de</span>
                <input
                  type="month"
                  value={filtros.mesDe}
                  onChange={(e) => setFiltro("mesDe", e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-gray-300 px-2 py-1 sm:flex-none"
                />
                <span>até</span>
                <input
                  type="month"
                  value={filtros.mesAte}
                  onChange={(e) => setFiltro("mesAte", e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-gray-300 px-2 py-1 sm:flex-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>🏪 Loja</label>
              <select
                value={filtros.lojaId}
                onChange={(e) =>
                  setFiltros((p) => ({ ...p, lojaId: e.target.value, maquinaId: "" }))
                }
                className={inputClass}
              >
                <option value="">Todas as lojas</option>
                {lojasDoFiltro.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>🎮 Máquina</label>
              <select
                value={filtros.maquinaId}
                onChange={(e) => setFiltro("maquinaId", e.target.value)}
                className={inputClass}
                disabled={filtros.tipo === "loja"}
              >
                <option value="">
                  {filtros.lojaId ? "Todas as máquinas da loja" : "Todas as máquinas"}
                </option>
                {maquinasDoFiltro.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>🧾 Tipo de registro</label>
              <div className="flex rounded-lg border border-gray-300 overflow-hidden bg-white">
                {TIPOS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    title={t.descricao}
                    onClick={() =>
                      setFiltros((p) => ({
                        ...p,
                        tipo: t.id,
                        maquinaId: t.id === "loja" ? "" : p.maquinaId,
                      }))
                    }
                    className={`flex-1 px-2 py-2 text-xs font-semibold transition ${
                      filtros.tipo === t.id
                        ? "bg-amber-500 text-white"
                        : "text-gray-700 hover:bg-amber-50"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMostrarFiltrosAvancados((v) => !v)}
            className="text-sm font-semibold text-amber-700 hover:underline"
          >
            {mostrarFiltrosAvancados ? "▾ Esconder filtros avançados" : "▸ Mais filtros (quem registrou, valor, observação, duplicados)"}
          </button>

          {mostrarFiltrosAvancados && (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end rounded-lg bg-white/60 p-3 border border-gray-200">
              <div>
                <label className={labelClass}>👤 Registrado por</label>
                <select
                  value={filtros.autor}
                  onChange={(e) => setFiltro("autor", e.target.value)}
                  className={inputClass}
                >
                  <option value="">Qualquer pessoa</option>
                  {autoresDoFiltro.map((nome) => (
                    <option key={nome} value={nome}>
                      {nome}
                    </option>
                  ))}
                  <option value="__sem__">Sem autor (registros antigos)</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Total mínimo (R$)</label>
                <CampoDinheiro
                  saida="virgula"
                  value={filtros.valorMin}
                  aoMudar={(valor) => setFiltro("valorMin", valor)}
                  placeholder="Ex: 500,00"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Total máximo (R$)</label>
                <CampoDinheiro
                  saida="virgula"
                  value={filtros.valorMax}
                  aoMudar={(valor) => setFiltro("valorMax", valor)}
                  placeholder="Ex: 5.000,00"
                  className={inputClass}
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer py-2">
                <input
                  type="checkbox"
                  checked={filtros.somenteComObservacao}
                  onChange={(e) => setFiltro("somenteComObservacao", e.target.checked)}
                  className="w-4 h-4 accent-amber-500"
                />
                Só com observação
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer py-2">
                <input
                  type="checkbox"
                  checked={filtros.somenteDuplicados}
                  onChange={(e) => setFiltro("somenteDuplicados", e.target.checked)}
                  className="w-4 h-4 accent-amber-500"
                />
                Só possíveis duplicados
              </label>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-3">
            {chipsAtivos.length === 0 ? (
              <span className="text-sm text-gray-500">
                Nenhum filtro aplicado — mostrando todo o histórico.
              </span>
            ) : (
              <>
                <span className="text-sm text-gray-600 font-semibold">Filtros ativos:</span>
                {chipsAtivos.map((c) => (
                  <Chip key={c.label} onRemove={c.limpar}>
                    {c.label}
                  </Chip>
                ))}
                <button
                  type="button"
                  onClick={limparTudo}
                  className="ml-auto text-sm font-semibold text-red-600 hover:underline"
                >
                  Limpar todos os filtros
                </button>
              </>
            )}
          </div>
        </div>

        {/* ------------------------------------------------ Histórico */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="text-2xl font-bold text-gray-800">
            🗂️ Histórico{" "}
            <span className="text-base font-normal text-gray-500">
              ({filtrados.length} de {registros.length} registro(s))
            </span>
          </h2>
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={agruparPorMes}
              onChange={(e) => setAgruparPorMes(e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
            Agrupar por mês de referência
          </label>
        </div>

        {filtrados.length === 0 ? (
          <div className="card text-center py-12">
            <div className="text-6xl mb-3">🔍</div>
            <p className="text-gray-700 font-semibold">
              {registros.length === 0
                ? "Nenhum dinheiro registrado ainda."
                : "Nenhum registro bate com esses filtros."}
            </p>
            <p className="text-gray-500 text-sm mt-1">
              {registros.length === 0
                ? 'Clique em "+ Novo registro" para lançar o primeiro.'
                : "Tente outro período ou remova algum filtro."}
            </p>
            {registros.length > 0 && (
              <button onClick={limparTudo} className="btn-primary mt-4">
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {grupos.map((grupo) => (
              <div key={grupo.chave} className="card overflow-hidden p-0">
                {agruparPorMes && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border-b border-amber-200 px-4 py-3">
                    <h3 className="text-lg font-bold text-amber-900">
                      📅 {nomeDoMes(grupo.chave)}
                    </h3>
                    <span className="text-sm text-amber-900">
                      {totaisPorMes[grupo.chave]?.qtd} registro(s) ·{" "}
                      <b>{formatCurrency(totaisPorMes[grupo.chave]?.total)}</b>
                    </span>
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wide">
                      <tr>
                        {!agruparPorMes && <th className="px-4 py-3 text-left">Mês</th>}
                        <th className="px-4 py-3 text-left">Onde</th>
                        <th className="px-4 py-3 text-right">💵 Dinheiro</th>
                        <th className="px-4 py-3 text-right">💳 Cartão/Pix</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3 text-left">Registrado em</th>
                        <th className="px-4 py-3 text-center">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {grupo.itens.map((r) => {
                        const aberto = expandido === r.id;
                        return (
                          <FragmentLinha
                            key={r.id}
                            r={r}
                            aberto={aberto}
                            destacado={destacadoId === r.id}
                            mostrarMes={!agruparPorMes}
                            onToggle={() => setExpandido(aberto ? null : r.id)}
                            onEditar={podeGerenciar ? () => abrirEdicao(r) : null}
                            onExcluir={podeGerenciar ? () => excluirRegistro(r) : null}
                          />
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

            {filtrados.length > limite && (
              <div className="text-center">
                <button
                  onClick={() => setLimite((l) => l + POR_PAGINA)}
                  className="rounded-lg border border-gray-300 bg-white px-6 py-2 font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Mostrar mais ({filtrados.length - limite} restante(s))
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ------------------------------------------------ Modal novo */}
      {modalNovo && (
        <ModalBase
          onClose={() => setModalNovo(false)}
          largura="max-w-xl"
          fecharComEsc={false}
        >
          <RegistrarDinheiro
            lojas={lojas}
            maquinas={maquinas}
            onSubmit={registrarNovo}
            onSubmitLote={registrarLote}
            registrosPorChave={registrosPorChave}
            onVoltar={() => setModalNovo(false)}
          />
        </ModalBase>
      )}

      {/* ------------------------------------------------ Modal edição */}
      {editando && (
        <ModalBase onClose={() => !salvandoEdicao && setEditando(null)}>
          <div className="bg-white rounded-2xl shadow-xl p-6 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-gray-800 mb-1">✏️ Alterar registro</h2>
            <p className="text-sm text-gray-500 mb-4">Registro #{editando.id}</p>

            <div className="rounded-lg bg-gray-50 border border-gray-200 p-3 mb-4 text-sm space-y-1">
              <div>
                <span className="text-gray-500">Loja:</span>{" "}
                <b>{editando._lojaNome}</b>
              </div>
              <div>
                <span className="text-gray-500">
                  {editando.registrarTotalLoja ? "Tipo:" : "Máquina:"}
                </span>{" "}
                <b>{editando.registrarTotalLoja ? "Total da loja" : editando._maquinaNome}</b>
              </div>
              <div>
                <span className="text-gray-500">Mês de referência:</span>{" "}
                <b>{nomeDoMes(editando._mes)}</b>
              </div>
              <p className="text-xs text-gray-500 pt-1">
                🔒 Loja, máquina e mês não podem ser alterados porque o fechamento já foi
                feito na Machine Pay/CompactPay. Se estiverem errados, exclua e registre de novo.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>💵 Dinheiro (R$)</label>
                <CampoDinheiro
                  saida="virgula"
                  value={editForm.valorDinheiro}
                  aoMudar={(valor) => setEditForm((p) => ({ ...p, valorDinheiro: valor }))}
                  className={inputClass}
                  autoFocus
                />
              </div>
              <div>
                <label className={labelClass}>💳 Cartão / Pix (R$)</label>
                <CampoDinheiro
                  saida="virgula"
                  value={editForm.valorCartaoPix}
                  aoMudar={(valor) => setEditForm((p) => ({ ...p, valorCartaoPix: valor }))}
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Taxa média de cartão (%)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={editForm.percentualTaxaCartaoMedia}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, percentualTaxaCartaoMedia: e.target.value }))
                  }
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Observações</label>
                <textarea
                  rows={3}
                  value={editForm.observacoes}
                  onChange={(e) => setEditForm((p) => ({ ...p, observacoes: e.target.value }))}
                  className={inputClass}
                  placeholder="Opcional"
                />
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
              {previaEdicao ? (
                <div className="grid grid-cols-2 gap-1">
                  <span className="text-gray-600">Taxa de cartão:</span>
                  <span className="text-right">- {formatCurrency(previaEdicao.taxa)}</span>
                  <span className="text-gray-600">Cartão/Pix líquido:</span>
                  <span className="text-right">{formatCurrency(previaEdicao.liquido)}</span>
                  <span className="font-bold text-gray-800">Novo total:</span>
                  <span className="text-right font-bold text-gray-900">
                    {formatCurrency(previaEdicao.total)}
                    {Math.abs(previaEdicao.total - editando._total) >= 0.01 && (
                      <span
                        className={`ml-2 text-xs ${
                          previaEdicao.total > editando._total ? "text-green-700" : "text-red-700"
                        }`}
                      >
                        ({previaEdicao.total > editando._total ? "+" : ""}
                        {formatCurrency(previaEdicao.total - editando._total)})
                      </span>
                    )}
                  </span>
                </div>
              ) : (
                <span className="text-red-700">
                  Algum valor está inválido. Use o formato 1.234,56.
                </span>
              )}
            </div>

            <div className="flex justify-end gap-2 mt-5">
              <button
                className="px-4 py-2 rounded-lg border border-gray-300 hover:bg-gray-100"
                onClick={() => setEditando(null)}
                disabled={salvandoEdicao}
              >
                Cancelar
              </button>
              <button
                className="px-5 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={salvarEdicao}
                disabled={salvandoEdicao || !previaEdicao}
              >
                {salvandoEdicao ? "Salvando..." : "Salvar alterações"}
              </button>
            </div>
          </div>
        </ModalBase>
      )}

      <Footer />
    </div>
  );
}

// Linha da tabela + linha de detalhes expansível
function FragmentLinha({ r, aberto, destacado, mostrarMes, onToggle, onEditar, onExcluir }) {
  const colunas = mostrarMes ? 7 : 6;
  return (
    <>
      <tr
        className={`border-t border-gray-100 transition-colors ${
          destacado ? "bg-green-100" : aberto ? "bg-amber-50" : "hover:bg-gray-50"
        }`}
      >
        {mostrarMes && (
          <td className="px-4 py-3 whitespace-nowrap font-semibold text-gray-700">
            {nomeDoMes(r._mes)}
          </td>
        )}
        <td className="px-4 py-3">
          <div className="font-semibold text-gray-900">
            {r.registrarTotalLoja ? r._lojaNome : r._maquinaNome}
          </div>
          <div className="flex flex-wrap items-center gap-1 mt-0.5">
            {r.registrarTotalLoja ? (
              <span className="rounded-full bg-purple-100 text-purple-800 px-2 py-0.5 text-[11px] font-semibold">
                🏪 Total da loja
              </span>
            ) : (
              <span className="text-xs text-gray-500">🏪 {r._lojaNome}</span>
            )}
            {r._duplicado && (
              <span
                className="rounded-full bg-orange-100 text-orange-800 px-2 py-0.5 text-[11px] font-semibold"
                title="Outro registro da mesma loja/máquina no mesmo mês também tem esse valor"
              >
                ⚠️ {r._motivosDuplicado.join(", ")} repetido
              </span>
            )}
            {r.observacoes?.trim() && (
              <span className="text-[11px] text-gray-500" title={r.observacoes}>
                📝 tem observação
              </span>
            )}
          </div>
        </td>
        <td className="px-4 py-3 text-right whitespace-nowrap text-green-700 font-semibold">
          {formatCurrency(r.valorDinheiro)}
        </td>
        <td className="px-4 py-3 text-right whitespace-nowrap">
          <div className="text-blue-700 font-semibold">{formatCurrency(r.valorCartaoPix)}</div>
          {Number(r.taxaDeCartao) > 0 && (
            <div className="text-[11px] text-gray-500">
              taxa {Number(r.percentualTaxaCartaoMedia || 0).toLocaleString("pt-BR")}% (-
              {formatCurrency(r.taxaDeCartao)})
            </div>
          )}
        </td>
        <td className="px-4 py-3 text-right whitespace-nowrap font-bold text-gray-900">
          {formatCurrency(r._total)}
        </td>
        <td className="px-4 py-3 whitespace-nowrap text-gray-600 text-xs">
          {formatDateTime(r.createdAt)}
          {r.registradoPorNome && (
            <div className="text-[11px] text-gray-700">👤 {r.registradoPorNome}</div>
          )}
          {r.updatedAt &&
            Math.abs(new Date(r.updatedAt) - new Date(r.createdAt)) > 60 * 1000 && (
              <div className="text-[11px] text-amber-700">
                ✏️ alterado {formatDateTime(r.updatedAt)}
                {r.alteradoPorNome ? ` por ${r.alteradoPorNome}` : ""}
              </div>
            )}
        </td>
        <td className="px-4 py-3">
          <div className="flex justify-center gap-1.5">
            <button
              onClick={onToggle}
              className="px-2.5 py-1 text-xs rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200 font-semibold"
              title="Ver todos os detalhes"
            >
              {aberto ? "▾ Fechar" : "▸ Detalhes"}
            </button>
            {onEditar && (
              <button
                onClick={onEditar}
                className="px-2.5 py-1 text-xs rounded-md bg-blue-100 text-blue-800 hover:bg-blue-200 font-semibold"
              >
                ✏️ Alterar
              </button>
            )}
            {onExcluir && (
              <button
                onClick={onExcluir}
                className="px-2.5 py-1 text-xs rounded-md bg-red-100 text-red-800 hover:bg-red-200 font-semibold"
              >
                🗑️ Excluir
              </button>
            )}
          </div>
        </td>
      </tr>
      {aberto && (
        <tr className="bg-amber-50/60">
          <td colSpan={colunas} className="px-6 py-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div>
                <h4 className="font-bold text-gray-700 mb-1">Período</h4>
                <p>
                  {new Date(r.inicio).toLocaleDateString("pt-BR")} até{" "}
                  {new Date(r.fim).toLocaleDateString("pt-BR")}
                </p>
                <p className="text-gray-500 text-xs mt-1">Registro #{r.id}</p>
                <h4 className="font-bold text-gray-700 mt-3 mb-1">Quem fez</h4>
                <p>
                  👤 Registrado por:{" "}
                  {r.registradoPorNome ? (
                    <b>{r.registradoPorNome}</b>
                  ) : (
                    <span className="text-gray-400" title="Antes de dezembro/2026 o sistema não gravava quem registrou">
                      não informado (registro antigo)
                    </span>
                  )}
                </p>
                <p className="text-xs text-gray-500">em {formatDateTime(r.createdAt)}</p>
                {r.alteradoPorNome && (
                  <>
                    <p className="mt-1">
                      ✏️ Alterado por: <b>{r.alteradoPorNome}</b>
                    </p>
                    <p className="text-xs text-gray-500">em {formatDateTime(r.updatedAt)}</p>
                  </>
                )}
              </div>
              <div>
                <h4 className="font-bold text-gray-700 mb-1">Cartão / Pix</h4>
                <p>Bruto: {formatCurrency(r.valorCartaoPix)}</p>
                <p>
                  Taxa ({Number(r.percentualTaxaCartaoMedia || 0).toLocaleString("pt-BR")}%): -
                  {formatCurrency(r.taxaDeCartao)}
                </p>
                <p className="font-semibold">Líquido: {formatCurrency(r.valorCartaoPixLiquido)}</p>
              </div>
              {r.registrarTotalLoja ? (
                <div>
                  <h4 className="font-bold text-gray-700 mb-1">Gastos da loja no período</h4>
                  <p>Fixos: {formatCurrency(r.gastoFixoPeriodo)}</p>
                  <p>Variáveis: {formatCurrency(r.gastoVariavelPeriodo)}</p>
                  <p>Produtos: {formatCurrency(r.gastoProdutosPeriodo)}</p>
                  <p className="font-semibold">Total: {formatCurrency(r.gastoTotalPeriodo)}</p>
                </div>
              ) : (
                <div>
                  <h4 className="font-bold text-gray-700 mb-1">Máquina</h4>
                  <p>{r._maquinaNome}</p>
                  <p className="text-gray-500">{r._lojaNome}</p>
                </div>
              )}
              <div className="md:col-span-3">
                <h4 className="font-bold text-gray-700 mb-1">Observações</h4>
                <p className="whitespace-pre-wrap text-gray-700">
                  {r.observacoes?.trim() || <span className="text-gray-400">Sem observações.</span>}
                </p>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default RegistrarDinheiroPage;
