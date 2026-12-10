import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { Navbar } from "../components/Navbar";
import { Footer } from "../components/Footer";
import { AlertBox, ConfirmDialog } from "../components/UIComponents";
import { PageLoader } from "../components/Loading";
import { useAuth } from "../contexts/AuthContext";
import { ehEquipeOperacional } from "../utils/cargos";

const statusLoja = {
  ATIVA: {
    label: "Ativa",
    dot: "bg-emerald-500",
    chip: "bg-emerald-100 text-emerald-800 border-emerald-200",
    card: "border-emerald-200 bg-emerald-50",
  },
  ATENCAO: {
    label: "Precisa de atenção",
    dot: "bg-amber-500",
    chip: "bg-amber-100 text-amber-800 border-amber-200",
    card: "border-amber-200 bg-amber-50",
  },
  TESTE: {
    label: "Teste",
    dot: "bg-blue-500",
    chip: "bg-blue-100 text-blue-800 border-blue-200",
    card: "border-blue-200 bg-blue-50",
  },
  INATIVA: {
    label: "Inativa",
    dot: "bg-zinc-400",
    chip: "bg-zinc-100 text-zinc-700 border-zinc-200",
    card: "border-zinc-200 bg-zinc-50",
  },
};
const ordemStatus = ["ATIVA", "ATENCAO", "TESTE", "INATIVA"];

const normalizar = (texto) =>
  String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

const formatarReais = (valor) =>
  Number(valor ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function Lojas() {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const ehAdmin = usuario?.role === "ADMIN";
  // Operadores não têm a tela de Máquinas no menu
  const veMaquinas = !ehEquipeOperacional(usuario?.role);

  const [lojas, setLojas] = useState([]);
  const [manutencoesPorLoja, setManutencoesPorLoja] = useState({});
  const [estoqueBaixoPorLoja, setEstoqueBaixoPorLoja] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("todas");
  const [deleteDialog, setDeleteDialog] = useState({ open: false, loja: null });

  useEffect(() => {
    carregarLojas();
  }, []);

  const carregarLojas = async () => {
    try {
      setLoading(true);
      const [lojasRes, manutencoesRes, alertasRes] = await Promise.all([
        api.get("/lojas"),
        api.get("/manutencoes", { params: { status: "PENDENTE" } }).catch(() => ({ data: [] })),
        api.get("/estoque-lojas/alertas").catch(() => ({ data: [] })),
      ]);

      const manut = {};
      for (const m of Array.isArray(manutencoesRes.data) ? manutencoesRes.data : []) {
        if (m.status && m.status !== "PENDENTE") continue;
        const lojaId = m.lojaId ?? m.loja?.id ?? m.maquina?.lojaId;
        if (lojaId) manut[lojaId] = (manut[lojaId] || 0) + 1;
      }

      const baixo = {};
      for (const a of Array.isArray(alertasRes.data) ? alertasRes.data : []) {
        const lojaId = a.lojaId ?? a.loja?.id;
        if (!lojaId) continue;
        (baixo[lojaId] ||= []).push(a);
      }

      setLojas(
        (lojasRes.data || []).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      );
      setManutencoesPorLoja(manut);
      setEstoqueBaixoPorLoja(baixo);
      setError("");
    } catch (err) {
      setError("Erro ao carregar lojas: " + (err.response?.data?.error || err.message));
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/lojas/${id}`);
      setLojas((atual) => atual.filter((loja) => loja.id !== id));
      setError("");
    } catch (err) {
      setError("Erro ao excluir loja: " + (err.response?.data?.error || err.message));
    } finally {
      setDeleteDialog({ open: false, loja: null });
    }
  };

  const itens = useMemo(
    () =>
      lojas.map((loja) => {
        const manutencoes = manutencoesPorLoja[loja.id] || 0;
        const estoqueBaixo = estoqueBaixoPorLoja[loja.id] || [];
        const maquinas = loja.maquinas || [];
        let statusCodigo = "ATIVA";
        if (!loja.ativo) statusCodigo = "INATIVA";
        else if (loja.teste) statusCodigo = "TESTE";
        else if (manutencoes > 0 || estoqueBaixo.length > 0) statusCodigo = "ATENCAO";
        return {
          loja,
          statusCodigo,
          status: statusLoja[statusCodigo],
          manutencoes,
          estoqueBaixo,
          totalMaquinas: maquinas.length,
          maquinasAtivas: maquinas.filter((m) => m.ativo !== false).length,
        };
      }),
    [lojas, manutencoesPorLoja, estoqueBaixoPorLoja],
  );

  const totais = useMemo(() => {
    const t = { total: 0, maquinas: 0, comManutencao: 0, comEstoqueBaixo: 0 };
    for (const item of itens) {
      t[item.statusCodigo] = (t[item.statusCodigo] || 0) + 1;
      if (item.statusCodigo === "INATIVA") continue;
      t.total += 1;
      t.maquinas += item.maquinasAtivas;
      if (item.manutencoes > 0) t.comManutencao += 1;
      if (item.estoqueBaixo.length > 0) t.comEstoqueBaixo += 1;
    }
    return t;
  }, [itens]);

  const itensFiltrados = useMemo(() => {
    const termo = normalizar(busca);
    return itens.filter((item) => {
      if (filtroStatus === "todas" && item.statusCodigo === "INATIVA") return false;
      if (filtroStatus === "manutencao" && item.manutencoes === 0) return false;
      if (filtroStatus === "estoque" && item.estoqueBaixo.length === 0) return false;
      if (ordemStatus.includes(filtroStatus) && item.statusCodigo !== filtroStatus) return false;
      if (termo) {
        const { loja } = item;
        const alvo = normalizar(
          `${loja.nome} ${loja.endereco} ${loja.cidade} ${loja.estado} ${loja.responsavel}`,
        );
        if (!alvo.includes(termo)) return false;
      }
      return true;
    });
  }, [itens, busca, filtroStatus]);

  const filtrosAtivos = busca || filtroStatus !== "todas";
  const limparFiltros = () => {
    setBusca("");
    setFiltroStatus("todas");
  };
  const alternarStatus = (valor) =>
    setFiltroStatus((atual) => (atual === valor ? "todas" : valor));

  if (loading) return <PageLoader />;

  return (
    <div className="min-h-screen bg-background-light bg-pattern teddy-pattern">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Visão das Lojas</h1>
            <p className="mt-2 text-gray-600">
              Máquinas, manutenções pendentes e estoque para repor em cada loja.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {veMaquinas && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => navigate("/maquinas")}
              >
                🎰 Máquinas
              </button>
            )}
            {ehAdmin && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => navigate("/lojas/nova")}
              >
                Nova loja
              </button>
            )}
          </div>
        </div>

        {error && <AlertBox type="error" message={error} onClose={() => setError("")} />}

        <section className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <button
            type="button"
            onClick={limparFiltros}
            className="rounded-lg bg-linear-to-br from-zinc-800 to-zinc-950 p-5 text-left text-white shadow-md"
          >
            <p className="text-sm font-semibold opacity-80">Lojas</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{totais.total}</p>
            <p className="mt-1 text-xs opacity-75">
              ativas{totais.TESTE ? ` · ${totais.TESTE} de teste` : ""}
            </p>
          </button>
          <button
            type="button"
            onClick={() => veMaquinas && navigate("/maquinas")}
            className="rounded-lg bg-linear-to-br from-emerald-500 to-emerald-700 p-5 text-left text-white shadow-md"
          >
            <p className="text-sm font-semibold opacity-80">Máquinas</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{totais.maquinas}</p>
            <p className="mt-1 text-xs opacity-75">ativas nas lojas</p>
          </button>
          <button
            type="button"
            onClick={() => alternarStatus("manutencao")}
            className="rounded-lg bg-linear-to-br from-amber-500 to-red-600 p-5 text-left text-white shadow-md"
          >
            <p className="text-sm font-semibold opacity-80">Com manutenção</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{totais.comManutencao}</p>
            <p className="mt-1 text-xs opacity-75">lojas com manutenção pendente</p>
          </button>
          <button
            type="button"
            onClick={() => alternarStatus("estoque")}
            className="rounded-lg bg-linear-to-br from-orange-400 to-orange-600 p-5 text-left text-white shadow-md"
          >
            <p className="text-sm font-semibold opacity-80">Estoque para repor</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{totais.comEstoqueBaixo}</p>
            <p className="mt-1 text-xs opacity-75">lojas com produto abaixo do mínimo</p>
          </button>
        </section>

        <section className="mb-6 rounded-lg border border-orange-100 bg-white p-5 shadow-sm">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <label htmlFor="busca-loja" className="mb-2 block text-sm font-semibold text-gray-700">
                Buscar
              </label>
              <input
                id="busca-loja"
                type="search"
                className="input-field"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Nome, endereço, cidade ou responsável..."
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor="situacao-loja" className="mb-2 block text-sm font-semibold text-gray-700">
                Situação
              </label>
              <select
                id="situacao-loja"
                className="select-field"
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value)}
              >
                <option value="todas">Todas (sem inativas)</option>
                {ordemStatus.map((status) => (
                  <option key={status} value={status}>
                    {statusLoja[status].label}
                  </option>
                ))}
                <option value="manutencao">Com manutenção pendente</option>
                <option value="estoque">Com estoque para repor</option>
              </select>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {ordemStatus.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={filtroStatus === status}
                onClick={() => alternarStatus(status)}
                className={`rounded-full border px-3 py-1 text-sm font-bold ${statusLoja[status].chip} ${
                  filtroStatus === status ? "ring-2 ring-offset-1 ring-gray-400" : ""
                }`}
              >
                <span
                  className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${statusLoja[status].dot}`}
                />
                {statusLoja[status].label}: {totais[status] || 0}
              </button>
            ))}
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

        <p className="mb-3 text-sm text-gray-600">
          <strong className="text-gray-900">{itensFiltrados.length}</strong>{" "}
          {itensFiltrados.length === 1 ? "loja encontrada" : "lojas encontradas"}
        </p>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {itensFiltrados.map((item) => {
            const { loja } = item;
            const local = [loja.cidade, loja.estado].filter(Boolean).join(" - ");
            return (
              <article
                key={loja.id}
                className={`relative flex flex-col rounded-lg border p-5 shadow-sm ${item.status.card}`}
              >
                <span
                  className={`absolute right-4 top-4 h-4 w-4 rounded-full ring-4 ring-white ${item.status.dot}`}
                  title={item.status.label}
                />
                <div className="pr-8">
                  {local && (
                    <p className="text-xs font-bold uppercase text-gray-500">{local}</p>
                  )}
                  <h2 className="mt-1 text-xl font-bold text-gray-900">{loja.nome}</h2>
                  <p className="mt-1 text-sm text-gray-600">
                    {loja.endereco || "Sem endereço"}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <span className={`rounded-full border px-3 py-1 text-xs font-bold ${item.status.chip}`}>
                    {item.status.label}
                  </span>
                  {item.manutencoes > 0 && (
                    <span className="rounded-full border border-red-200 bg-red-100 px-3 py-1 text-xs font-bold text-red-800">
                      {item.manutencoes}{" "}
                      {item.manutencoes === 1 ? "manutenção pendente" : "manutenções pendentes"}
                    </span>
                  )}
                  {item.estoqueBaixo.length > 0 && (
                    <span
                      className="rounded-full border border-orange-200 bg-orange-100 px-3 py-1 text-xs font-bold text-orange-800"
                      title={item.estoqueBaixo
                        .map(
                          (a) =>
                            `${a.produto?.nome || "Produto"}: ${a.quantidade} (mín. ${a.estoqueMinimo})`,
                        )
                        .join("\n")}
                    >
                      {item.estoqueBaixo.length}{" "}
                      {item.estoqueBaixo.length === 1 ? "produto para repor" : "produtos para repor"}
                    </span>
                  )}
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-white/80 p-3">
                    <p className="text-xs font-bold uppercase text-gray-500">Máquinas</p>
                    <p className="mt-1 font-bold text-gray-900 tabular-nums">
                      {item.maquinasAtivas}
                      {item.totalMaquinas > item.maquinasAtivas && (
                        <span className="ml-1 text-xs font-semibold text-gray-500">
                          +{item.totalMaquinas - item.maquinasAtivas} inativa(s)
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="rounded-lg bg-white/80 p-3">
                    <p className="text-xs font-bold uppercase text-gray-500">Valor ficha</p>
                    <p className="mt-1 font-bold text-gray-900">
                      {formatarReais(loja.valorFichaPadrao ?? 2.5)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-white/80 p-3">
                    <p className="text-xs font-bold uppercase text-gray-500">Responsável</p>
                    <p className="mt-1 font-bold text-gray-900">{loja.responsavel || "-"}</p>
                  </div>
                  <div className="rounded-lg bg-white/80 p-3">
                    <p className="text-xs font-bold uppercase text-gray-500">Telefone</p>
                    <p className="mt-1 font-bold text-gray-900">
                      {loja.telefone ? (
                        <a href={`tel:${loja.telefone}`} className="hover:underline">
                          {loja.telefone}
                        </a>
                      ) : (
                        "-"
                      )}
                    </p>
                  </div>
                </div>

                {item.estoqueBaixo.length > 0 && (
                  <ul className="mt-4 space-y-1 rounded-lg bg-white/80 p-3 text-sm text-gray-700">
                    {item.estoqueBaixo.slice(0, 3).map((a) => (
                      <li key={a.produtoId} className="flex justify-between gap-2">
                        <span className="truncate">
                          {a.produto?.emoji || "🧸"} {a.produto?.nome || "Produto"}
                        </span>
                        <span className="shrink-0 font-bold text-orange-700 tabular-nums">
                          {a.quantidade} / mín. {a.estoqueMinimo}
                        </span>
                      </li>
                    ))}
                    {item.estoqueBaixo.length > 3 && (
                      <li className="text-xs text-gray-500">
                        e mais {item.estoqueBaixo.length - 3}…
                      </li>
                    )}
                  </ul>
                )}

                <div className="mt-auto flex flex-wrap justify-end gap-2 pt-4">
                  {ehAdmin && (
                    <button
                      type="button"
                      className="btn-secondary text-sm text-red-600!"
                      onClick={() => setDeleteDialog({ open: true, loja })}
                    >
                      Excluir
                    </button>
                  )}
                  {ehAdmin && (
                    <button
                      type="button"
                      className="btn-secondary text-sm"
                      onClick={() => navigate(`/lojas/${loja.id}/editar`)}
                    >
                      Editar
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-primary text-sm"
                    onClick={() => navigate(`/lojas/${loja.id}`)}
                  >
                    Ver loja
                  </button>
                </div>
              </article>
            );
          })}
        </section>

        {itensFiltrados.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-gray-600">
            {lojas.length === 0 ? (
              "Nenhuma loja cadastrada ainda."
            ) : (
              <>
                Nenhuma loja encontrada com estes filtros.{" "}
                <button
                  type="button"
                  onClick={limparFiltros}
                  className="font-semibold text-orange-700 hover:underline"
                >
                  Limpar filtros
                </button>
              </>
            )}
          </div>
        )}
      </main>

      <ConfirmDialog
        isOpen={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, loja: null })}
        onConfirm={() => handleDelete(deleteDialog.loja?.id)}
        title="Excluir loja"
        message={`Excluir "${deleteDialog.loja?.nome}"? Isso não pode ser desfeito e as máquinas dessa loja também serão removidas.`}
        confirmText="Sim, excluir"
        cancelText="Cancelar"
        type="danger"
      />

      <Footer />
    </div>
  );
}
