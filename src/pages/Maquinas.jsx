import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import api from "../services/api";
import { Navbar } from "../components/Navbar";
import { Footer } from "../components/Footer";
import { ConfirmDialog, AlertBox } from "../components/UIComponents";
import { PageLoader } from "../components/Loading";

// Situação de cada máquina (calculada aqui: a máquina não tem um campo de status)
const statusMaquina = {
  EM_OPERACAO: {
    label: "Em operação",
    dot: "bg-emerald-500",
    chip: "bg-emerald-100 text-emerald-800 border-emerald-200",
    card: "border-emerald-200 bg-emerald-50",
  },
  EM_MANUTENCAO: {
    label: "Em manutenção",
    dot: "bg-amber-500",
    chip: "bg-amber-100 text-amber-800 border-amber-200",
    card: "border-amber-200 bg-amber-50",
  },
  SEM_LOJA: {
    label: "Sem loja",
    dot: "bg-slate-500",
    chip: "bg-slate-100 text-slate-700 border-slate-200",
    card: "border-slate-200 bg-slate-50",
  },
  INATIVA: {
    label: "Inativa",
    dot: "bg-zinc-400",
    chip: "bg-zinc-100 text-zinc-700 border-zinc-200",
    card: "border-zinc-200 bg-zinc-50",
  },
};
const ordemStatus = ["EM_OPERACAO", "EM_MANUTENCAO", "SEM_LOJA", "INATIVA"];

const POR_PAGINA = 6;

const numero = (valor) => {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
};

const formatarData = (valor) => {
  if (!valor) return "Sem movimentação";
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return "Sem movimentação";
  return data.toLocaleDateString("pt-BR");
};

const normalizar = (texto) =>
  String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

const obterStatusCodigo = (maquina, manutencoesPendentes) => {
  if (maquina.ativo === false) return "INATIVA";
  if (!maquina.lojaId) return "SEM_LOJA";
  if (manutencoesPendentes > 0) return "EM_MANUTENCAO";
  return "EM_OPERACAO";
};

export function Maquinas() {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const ehAdmin = usuario?.role === "ADMIN";

  const [maquinas, setMaquinas] = useState([]);
  const [lojas, setLojas] = useState([]);
  const [manutencoesPorMaquina, setManutencoesPorMaquina] = useState({});
  const [estoqueBaixo, setEstoqueBaixo] = useState({}); // maquinaId -> alerta
  const [carregandoAlertas, setCarregandoAlertas] = useState(false);
  // Estoque e última movimentação: buscados só para as máquinas da página aberta
  const [detalhes, setDetalhes] = useState({});
  const [loading, setLoading] = useState(true);
  const [recarregar, setRecarregar] = useState(0);
  const [deleteId, setDeleteId] = useState(null);
  const [maquinaParaDeletar, setMaquinaParaDeletar] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("ativas");
  const [filtroLoja, setFiltroLoja] = useState("todas");
  const [soEstoqueBaixo, setSoEstoqueBaixo] = useState(false);
  const [pagina, setPagina] = useState(1);

  useEffect(() => {
    let ativo = true;

    // 1) O essencial: lista de máquinas e lojas. Os cards aparecem assim
    //    que isso chega.
    const carregar = async () => {
      try {
        setLoading(true);
        const [maquinasRes, lojasRes] = await Promise.all([
          api.get("/maquinas?incluirInativas=true"),
          api.get("/lojas"),
        ]);
        if (!ativo) return;
        setMaquinas(maquinasRes.data || []);
        setLojas((lojasRes.data || []).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
        setDetalhes({});
        setError("");
      } catch (err) {
        if (ativo) {
          setError(
            "Erro ao carregar máquinas: " + (err.response?.data?.error || err.message),
          );
        }
      } finally {
        if (ativo) setLoading(false);
      }
    };

    // 2) Extras em segundo plano, sem segurar a tela. O alerta de estoque
    //    consulta Machine Pay/CompactPay de cada máquina e é o mais lento.
    const carregarManutencoes = async () => {
      try {
        const res = await api.get("/manutencoes", { params: { status: "PENDENTE" } });
        if (!ativo) return;
        const lista = Array.isArray(res.data) ? res.data : res.data?.manutencoes || [];
        const contagem = {};
        for (const m of lista) {
          if (m.status && m.status !== "PENDENTE") continue;
          const id = m.maquinaId ?? m.maquina?.id;
          if (id) contagem[id] = (contagem[id] || 0) + 1;
        }
        setManutencoesPorMaquina(contagem);
      } catch {
        // sem manutenções: cards seguem sem o aviso
      }
    };

    const carregarAlertasEstoque = async () => {
      setCarregandoAlertas(true);
      try {
        const res = await api.get("/relatorios/alertas-estoque");
        if (!ativo) return;
        const baixo = {};
        for (const alerta of res.data?.alertas || []) {
          if (alerta.maquina?.id) baixo[alerta.maquina.id] = alerta;
        }
        setEstoqueBaixo(baixo);
      } catch {
        // sem permissão ou falha: cards usam o estoque da última movimentação
      } finally {
        if (ativo) setCarregandoAlertas(false);
      }
    };

    carregar();
    carregarManutencoes();
    carregarAlertasEstoque();
    return () => {
      ativo = false;
    };
  }, [recarregar]);

  const lojaPorId = useMemo(
    () => new Map(lojas.map((loja) => [loja.id, loja])),
    [lojas],
  );

  const itens = useMemo(
    () =>
      maquinas.map((maquina) => {
        const statusCodigo = obterStatusCodigo(
          maquina,
          manutencoesPorMaquina[maquina.id] || 0,
        );
        return {
          maquina,
          statusCodigo,
          status: statusMaquina[statusCodigo],
          lojaNome: maquina.loja?.nome || lojaPorId.get(maquina.lojaId)?.nome || "",
          manutencoesPendentes: manutencoesPorMaquina[maquina.id] || 0,
          alertaEstoque: maquina.ativo !== false ? estoqueBaixo[maquina.id] : null,
        };
      }),
    [maquinas, manutencoesPorMaquina, estoqueBaixo, lojaPorId],
  );

  const totais = useMemo(() => {
    const t = { total: 0, estoqueBaixo: 0, capacidade: 0 };
    for (const item of itens) {
      t[item.statusCodigo] = (t[item.statusCodigo] || 0) + 1;
      if (item.statusCodigo === "INATIVA") continue;
      t.total += 1;
      t.capacidade += numero(item.maquina.capacidadePadrao);
      if (item.alertaEstoque) t.estoqueBaixo += 1;
    }
    return t;
  }, [itens]);

  const itensFiltrados = useMemo(() => {
    const termo = normalizar(busca);
    return itens
      .filter((item) => {
        if (filtroStatus === "ativas" && item.statusCodigo === "INATIVA") return false;
        if (filtroStatus !== "ativas" && filtroStatus !== item.statusCodigo) return false;
        if (filtroLoja === "sem-loja" && item.maquina.lojaId) return false;
        if (filtroLoja !== "todas" && filtroLoja !== "sem-loja" && item.maquina.lojaId !== filtroLoja)
          return false;
        if (soEstoqueBaixo && !item.alertaEstoque) return false;
        if (termo) {
          const alvo = normalizar(
            `${item.maquina.codigo} ${item.maquina.nome} ${item.maquina.tipo} ${item.lojaNome}`,
          );
          if (!alvo.includes(termo)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        String(a.maquina.codigo || a.maquina.nome).localeCompare(
          String(b.maquina.codigo || b.maquina.nome),
          "pt-BR",
          { numeric: true },
        ),
      );
  }, [itens, busca, filtroStatus, filtroLoja, soEstoqueBaixo]);

  // Volta para a página 1 quando o filtro muda
  useEffect(() => {
    setPagina(1);
  }, [busca, filtroStatus, filtroLoja, soEstoqueBaixo]);

  const totalPaginas = Math.max(1, Math.ceil(itensFiltrados.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const irParaPagina = (nova) =>
    setPagina(Math.min(totalPaginas, Math.max(1, nova)));

  // Setas do teclado passam a página (fora de campos de texto)
  useEffect(() => {
    const aoTeclar = (e) => {
      const tag = e.target?.tagName;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(tag)) return;
      if (e.key === "ArrowRight") setPagina((p) => Math.min(totalPaginas, p + 1));
      if (e.key === "ArrowLeft") setPagina((p) => Math.max(1, p - 1));
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [totalPaginas]);
  const itensDaPagina = itensFiltrados.slice(
    (paginaAtual - 1) * POR_PAGINA,
    paginaAtual * POR_PAGINA,
  );

  // Última movimentação (estoque atual, data, quanto saiu) das máquinas visíveis.
  // Só busca as da página aberta; cada máquina é buscada uma vez.
  const idsDaPagina = itensDaPagina.map((item) => item.maquina.id).join(",");
  const pedidosFeitos = useRef(new Set());
  useEffect(() => {
    pedidosFeitos.current = new Set();
  }, [recarregar]);
  useEffect(() => {
    const faltando = idsDaPagina
      .split(",")
      .filter((id) => id && !pedidosFeitos.current.has(id));
    if (faltando.length === 0) return;
    faltando.forEach((id) => pedidosFeitos.current.add(id));
    Promise.all(
      faltando.map((id) =>
        api
          .get("/movimentacoes", { params: { maquinaId: id, limite: 1 } })
          .then(({ data }) => [id, { ultima: (Array.isArray(data) ? data : [])[0] || null }])
          .catch(() => [id, { ultima: null, erro: true }]),
      ),
    ).then((pares) => {
      setDetalhes((d) => ({ ...d, ...Object.fromEntries(pares) }));
    });
  }, [idsDaPagina, recarregar]);

  const handleDelete = async () => {
    try {
      const response = await api.delete(`/maquinas/${deleteId}`);
      if (response.data.permanentDelete) {
        setSuccess("Máquina excluída de vez.");
      } else {
        setSuccess(
          "Máquina desativada. Para excluir de vez, filtre por \"Inativa\" e clique em Excluir de vez.",
        );
      }
      setRecarregar((n) => n + 1);
    } catch (err) {
      setError("Erro ao excluir máquina: " + (err.response?.data?.error || err.message));
    } finally {
      setDeleteId(null);
      setMaquinaParaDeletar(null);
    }
  };

  const limparFiltros = () => {
    setBusca("");
    setFiltroStatus("ativas");
    setFiltroLoja("todas");
    setSoEstoqueBaixo(false);
  };
  const filtrosAtivos =
    busca || filtroStatus !== "ativas" || filtroLoja !== "todas" || soEstoqueBaixo;

  if (loading && maquinas.length === 0) return <PageLoader />;

  return (
    <div className="min-h-screen bg-background-light bg-pattern teddy-pattern">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Visão das Máquinas</h1>
            <p className="mt-2 text-gray-600">
              Situação, estoque, loja e pontos de atenção de cada máquina.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => navigate("/manutencao")}
            >
              🛠️ Manutenções
            </button>
            {ehAdmin && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => navigate("/maquinas/nova")}
              >
                Nova máquina
              </button>
            )}
          </div>
        </div>

        {error && <AlertBox type="error" message={error} onClose={() => setError("")} />}
        {success && (
          <AlertBox type="success" message={success} onClose={() => setSuccess("")} />
        )}

        <section className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
          <button
            type="button"
            onClick={limparFiltros}
            className="rounded-lg bg-linear-to-br from-zinc-800 to-zinc-950 p-5 text-left text-white shadow-md"
          >
            <p className="text-sm font-semibold opacity-80">Total</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{totais.total}</p>
            <p className="mt-1 text-xs opacity-75">máquinas ativas</p>
          </button>
          <button
            type="button"
            onClick={() => setFiltroStatus("EM_OPERACAO")}
            className="rounded-lg bg-linear-to-br from-emerald-500 to-emerald-700 p-5 text-left text-white shadow-md"
          >
            <p className="text-sm font-semibold opacity-80">Em operação</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{totais.EM_OPERACAO || 0}</p>
            <p className="mt-1 text-xs opacity-75">rodando em loja</p>
          </button>
          <button
            type="button"
            onClick={() => setFiltroStatus("EM_MANUTENCAO")}
            className="rounded-lg bg-linear-to-br from-amber-500 to-red-600 p-5 text-left text-white shadow-md"
          >
            <p className="text-sm font-semibold opacity-80">Em manutenção</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{totais.EM_MANUTENCAO || 0}</p>
            <p className="mt-1 text-xs opacity-75">com manutenção pendente</p>
          </button>
          <button
            type="button"
            onClick={() => setSoEstoqueBaixo(true)}
            className="rounded-lg bg-linear-to-br from-orange-400 to-orange-600 p-5 text-left text-white shadow-md"
          >
            <p className="text-sm font-semibold opacity-80">Estoque baixo</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">
              {carregandoAlertas ? "…" : totais.estoqueBaixo}
            </p>
            <p className="mt-1 text-xs opacity-75">abaixo do alerta da máquina</p>
          </button>
          <div className="col-span-2 rounded-lg bg-linear-to-br from-blue-500 to-blue-700 p-5 text-white shadow-md lg:col-span-1">
            <p className="text-sm font-semibold opacity-80">Capacidade total</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">
              {totais.capacidade.toLocaleString("pt-BR")}
            </p>
            <p className="mt-1 text-xs opacity-75">pelúcias nas máquinas ativas</p>
          </div>
        </section>

        <section className="mb-6 rounded-lg border border-orange-100 bg-white p-5 shadow-sm">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div>
              <label htmlFor="busca-maquina" className="mb-2 block text-sm font-semibold text-gray-700">
                Buscar
              </label>
              <input
                id="busca-maquina"
                type="search"
                className="input-field"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Código, nome, tipo ou loja..."
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor="situacao-maquina" className="mb-2 block text-sm font-semibold text-gray-700">
                Situação
              </label>
              <select
                id="situacao-maquina"
                className="select-field"
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value)}
              >
                <option value="ativas">Todas (sem inativas)</option>
                {ordemStatus.map((status) => (
                  <option key={status} value={status}>
                    {statusMaquina[status].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="loja-maquina" className="mb-2 block text-sm font-semibold text-gray-700">
                Loja
              </label>
              <select
                id="loja-maquina"
                className="select-field"
                value={filtroLoja}
                onChange={(e) => setFiltroLoja(e.target.value)}
              >
                <option value="todas">Todas</option>
                <option value="sem-loja">Sem loja</option>
                {lojas.map((loja) => (
                  <option key={loja.id} value={loja.id}>
                    {loja.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {ordemStatus.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={filtroStatus === status}
                onClick={() => setFiltroStatus((atual) => (atual === status ? "ativas" : status))}
                className={`rounded-full border px-3 py-1 text-sm font-bold ${
                  statusMaquina[status].chip
                } ${filtroStatus === status ? "ring-2 ring-offset-1 ring-gray-400" : ""}`}
              >
                <span
                  className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${statusMaquina[status].dot}`}
                />
                {statusMaquina[status].label}: {totais[status] || 0}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={soEstoqueBaixo}
              onClick={() => setSoEstoqueBaixo((v) => !v)}
              className={`rounded-full border border-orange-200 bg-orange-100 px-3 py-1 text-sm font-bold text-orange-800 ${
                soEstoqueBaixo ? "ring-2 ring-offset-1 ring-gray-400" : ""
              }`}
            >
              <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-orange-500" />
              Estoque baixo: {carregandoAlertas ? "…" : totais.estoqueBaixo}
            </button>
            {filtrosAtivos && (
              <button
                type="button"
                onClick={limparFiltros}
                className="ml-auto text-sm font-semibold text-orange-700 hover:underline"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </section>

        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-gray-600">
            <strong className="text-gray-900">{itensFiltrados.length}</strong>{" "}
            {itensFiltrados.length === 1 ? "máquina encontrada" : "máquinas encontradas"}
            {totalPaginas > 1 && (
              <>
                {" "}· mostrando {(paginaAtual - 1) * POR_PAGINA + 1}–
                {Math.min(paginaAtual * POR_PAGINA, itensFiltrados.length)}
              </>
            )}
          </p>
          {totalPaginas > 1 && (
            <div className="flex items-center gap-2" aria-label="Páginas de máquinas">
              <button
                type="button"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-300 bg-white text-lg text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-40"
                disabled={paginaAtual <= 1}
                onClick={() => irParaPagina(paginaAtual - 1)}
                aria-label="Página anterior"
              >
                ‹
              </button>
              <span className="min-w-16 text-center text-sm tabular-nums text-gray-700">
                <strong>{paginaAtual}</strong> / {totalPaginas}
              </span>
              <button
                type="button"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-300 bg-white text-lg text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-40"
                disabled={paginaAtual >= totalPaginas}
                onClick={() => irParaPagina(paginaAtual + 1)}
                aria-label="Próxima página"
              >
                ›
              </button>
            </div>
          )}
        </div>

        <div className="relative">
          {totalPaginas > 1 && (
            <>
              <button
                type="button"
                className="absolute -left-5 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-gray-300 bg-white text-2xl text-gray-700 shadow-md hover:bg-gray-50 disabled:hidden xl:flex"
                disabled={paginaAtual <= 1}
                onClick={() => irParaPagina(paginaAtual - 1)}
                aria-label="Página anterior"
              >
                ‹
              </button>
              <button
                type="button"
                className="absolute -right-5 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-gray-300 bg-white text-2xl text-gray-700 shadow-md hover:bg-gray-50 disabled:hidden xl:flex"
                disabled={paginaAtual >= totalPaginas}
                onClick={() => irParaPagina(paginaAtual + 1)}
                aria-label="Próxima página"
              >
                ›
              </button>
            </>
          )}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {itensDaPagina.map((item) => {
            const { maquina } = item;
            const detalhe = detalhes[maquina.id];
            const carregando = detalhe === undefined;
            const ultima = detalhe?.ultima;
            const capacidade = numero(maquina.capacidadePadrao);
            const estoqueAtual = item.alertaEstoque
              ? numero(item.alertaEstoque.estoqueAtual)
              : numero(ultima?.totalPos);
            const minimo = Math.round(
              (capacidade * numero(maquina.percentualAlertaEstoque)) / 100,
            );
            const ocupacao = capacidade > 0 ? Math.min(100, (estoqueAtual / capacidade) * 100) : 0;

            return (
              <article
                key={maquina.id}
                className={`relative flex flex-col rounded-lg border p-5 shadow-sm ${item.status.card}`}
              >
                <span
                  className={`absolute right-4 top-4 h-4 w-4 rounded-full ring-4 ring-white ${item.status.dot}`}
                  title={item.status.label}
                />
                <div className="pr-8">
                  {maquina.codigo &&
                    String(maquina.codigo).trim().toLowerCase() !==
                      String(maquina.nome || "").trim().toLowerCase() && (
                      <p className="text-xs font-bold uppercase text-gray-500">
                        {maquina.codigo}
                      </p>
                    )}
                  <h2 className="mt-1 text-xl font-bold text-gray-900">
                    {maquina.nome || "Máquina sem nome"}
                  </h2>
                  <p className="mt-1 text-sm text-gray-600">
                    {item.lojaNome || "Sem loja"}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <span className={`rounded-full border px-3 py-1 text-xs font-bold ${item.status.chip}`}>
                    {item.status.label}
                  </span>
                  {item.manutencoesPendentes > 0 && (
                    <span className="rounded-full border border-red-200 bg-red-100 px-3 py-1 text-xs font-bold text-red-800">
                      {item.manutencoesPendentes}{" "}
                      {item.manutencoesPendentes === 1 ? "manutenção pendente" : "manutenções pendentes"}
                    </span>
                  )}
                  {item.alertaEstoque && (
                    <span className="rounded-full border border-orange-200 bg-orange-100 px-3 py-1 text-xs font-bold text-orange-800">
                      estoque baixo
                    </span>
                  )}
                  {maquina.semFicha && (
                    <span className="rounded-full border border-gray-200 bg-gray-100 px-3 py-1 text-xs font-bold text-gray-700">
                      sem ficha
                    </span>
                  )}
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-white/80 p-3">
                    <p className="text-xs font-bold uppercase text-gray-500">Estoque</p>
                    <p
                      className={`mt-1 font-bold tabular-nums ${
                        item.alertaEstoque ? "text-orange-700" : "text-gray-900"
                      }`}
                    >
                      {carregando && !item.alertaEstoque ? "…" : estoqueAtual} / {capacidade}
                    </p>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-gray-200">
                      <div
                        className={`h-1.5 rounded-full ${
                          item.alertaEstoque ? "bg-orange-500" : "bg-emerald-500"
                        }`}
                        style={{ width: `${carregando && !item.alertaEstoque ? 0 : ocupacao}%` }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-gray-500">alerta abaixo de {minimo}</p>
                  </div>
                  <div className="rounded-lg bg-white/80 p-3">
                    <p className="text-xs font-bold uppercase text-gray-500">Última mov.</p>
                    <p className="mt-1 font-bold text-gray-900">
                      {carregando
                        ? "Carregando..."
                        : formatarData(ultima?.dataColeta || ultima?.createdAt)}
                    </p>
                    <p className="text-xs text-gray-500">
                      {ultima ? `saíram ${numero(ultima.sairam)} · ${ultima.usuario?.nome || "—"}` : " "}
                    </p>
                  </div>
                  <div className="rounded-lg bg-white/80 p-3">
                    <p className="text-xs font-bold uppercase text-gray-500">Tipo</p>
                    <p className="mt-1 font-bold text-gray-900">{maquina.tipo || "-"}</p>
                  </div>
                  <div className="rounded-lg bg-white/80 p-3">
                    <p className="text-xs font-bold uppercase text-gray-500">Valor ficha</p>
                    <p className="mt-1 font-bold text-gray-900">
                      {numero(maquina.valorFicha) > 0
                        ? numero(maquina.valorFicha).toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })
                        : "-"}
                    </p>
                  </div>
                </div>

                {maquina.localizacao && (
                  <p className="mt-4 rounded-lg bg-white/80 p-3 text-sm text-gray-700">
                    📍 {maquina.localizacao}
                  </p>
                )}

                <div className="mt-auto flex flex-wrap justify-end gap-2 pt-4">
                  <button
                    type="button"
                    className="btn-secondary text-sm"
                    onClick={() => navigate(`/maquinas/${maquina.id}`)}
                  >
                    Ver histórico
                  </button>
                  {ehAdmin && (
                    <>
                      <button
                        type="button"
                        className="btn-secondary text-sm text-red-600!"
                        onClick={() => {
                          setDeleteId(maquina.id);
                          setMaquinaParaDeletar(maquina);
                        }}
                      >
                        {maquina.ativo === false ? "Excluir de vez" : "Desativar"}
                      </button>
                      <button
                        type="button"
                        className="btn-primary text-sm"
                        onClick={() => navigate(`/maquinas/${maquina.id}/editar`)}
                      >
                        Editar
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </section>
        </div>

        {itensFiltrados.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-gray-600">
            Nenhuma máquina encontrada com estes filtros.{" "}
            {filtrosAtivos && (
              <button
                type="button"
                onClick={limparFiltros}
                className="font-semibold text-orange-700 hover:underline"
              >
                Limpar filtros
              </button>
            )}
          </div>
        )}

        {totalPaginas > 1 && (
          <nav
            className="mt-6 flex items-center justify-center gap-3"
            aria-label="Páginas de máquinas"
          >
            <button
              type="button"
              className="btn-secondary text-sm"
              disabled={paginaAtual <= 1}
              onClick={() => {
                irParaPagina(paginaAtual - 1);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              ← Anterior
            </button>
            <span className="text-sm text-gray-700">
              Página <strong>{paginaAtual}</strong> de {totalPaginas}
            </span>
            <button
              type="button"
              className="btn-secondary text-sm"
              disabled={paginaAtual >= totalPaginas}
              onClick={() => {
                irParaPagina(paginaAtual + 1);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              Próxima →
            </button>
          </nav>
        )}
      </main>

      <Footer />

      <ConfirmDialog
        isOpen={deleteId !== null}
        onClose={() => {
          setDeleteId(null);
          setMaquinaParaDeletar(null);
        }}
        onConfirm={handleDelete}
        title={maquinaParaDeletar?.ativo !== false ? "Desativar máquina" : "Excluir de vez"}
        message={
          maquinaParaDeletar?.ativo !== false
            ? `"${maquinaParaDeletar?.nome}" sai das listas, mas o histórico fica guardado. Dá para reativar editando a máquina.`
            : `"${maquinaParaDeletar?.nome}" e todo o histórico dela serão apagados. Isso não pode ser desfeito.`
        }
        confirmText={maquinaParaDeletar?.ativo !== false ? "Desativar" : "Excluir de vez"}
        type={maquinaParaDeletar?.ativo !== false ? "primary" : "danger"}
      />
    </div>
  );
}
