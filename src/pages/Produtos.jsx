import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { Navbar } from "../components/Navbar";
import { Footer } from "../components/Footer";
import {
  PageHeader,
  StatsGrid,
  DataTable,
  Badge,
  ConfirmDialog,
  AlertBox,
} from "../components/UIComponents";
import { PageLoader, EmptyState } from "../components/Loading";
import { useAuth } from "../contexts/AuthContext";

const toNumber = (valor) => {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
};

const formatarReais = (valor) =>
  toNumber(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const normalizar = (texto) =>
  String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

// Mesma regra dos alertas do backend (/estoque-lojas/alertas): vale o mínimo
// da loja; se não tiver, o mínimo do produto. Alerta quando qtd <= mínimo.
const minimoDoItem = (item, produto) => {
  const daLoja = toNumber(item.estoqueMinimo);
  return daLoja > 0 ? daLoja : toNumber(produto?.estoqueMinimo);
};

export function Produtos() {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const ehAdmin = usuario?.role === "ADMIN";

  const [produtos, setProdutos] = useState([]);
  const [estoquePorLoja, setEstoquePorLoja] = useState([]); // [{ loja, itens }]
  const [estoqueIndisponivel, setEstoqueIndisponivel] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState(null);
  const [produtoParaDeletar, setProdutoParaDeletar] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busca, setBusca] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("");
  const [filtroEstoque, setFiltroEstoque] = useState(""); // "" | "baixo" | "zerado"
  const [ordem, setOrdem] = useState("nome");
  const [mostrarInativos, setMostrarInativos] = useState(false);

  useEffect(() => {
    carregarProdutos();
  }, [mostrarInativos]); // Recarrega quando o filtro muda

  useEffect(() => {
    carregarEstoqueDasLojas();
  }, []);

  const carregarProdutos = async () => {
    try {
      setLoading(true);
      const urlProdutos = mostrarInativos
        ? "/produtos?incluirInativos=true"
        : "/produtos";
      const response = await api.get(urlProdutos);
      setProdutos(response.data);
    } catch (error) {
      setError(
        "Erro ao carregar produtos: " +
          (error.response?.data?.error || error.message)
      );
    } finally {
      setLoading(false);
    }
  };

  // O "estoqueAtual" do cadastro do produto não é atualizado pelas
  // movimentações; o estoque de verdade fica por loja. Somamos aqui.
  const carregarEstoqueDasLojas = async () => {
    try {
      const { data: lojas } = await api.get("/lojas");
      const lojasValidas = (lojas || []).filter(
        (loja) => loja.ativo !== false && !loja.teste,
      );
      const resultados = await Promise.all(
        lojasValidas.map((loja) =>
          api
            .get(`/estoque-lojas/${loja.id}`)
            .then(({ data }) => ({ loja, itens: Array.isArray(data) ? data : [] }))
            .catch(() => null),
        ),
      );
      const ok = resultados.filter(Boolean);
      setEstoquePorLoja(ok);
      setEstoqueIndisponivel(ok.length < lojasValidas.length);
    } catch {
      setEstoqueIndisponivel(true);
    }
  };

  const handleDelete = async () => {
    try {
      const response = await api.delete(`/produtos/${deleteId}`);

      // Verificar se foi soft delete ou hard delete
      if (response.data.permanentDelete) {
        setSuccess("Produto excluído permanentemente.");
      } else {
        setSuccess(
          "Produto desativado. Ele some das listas, mas continua no histórico. Para excluir de vez, marque \"Mostrar inativos\" e clique em Excluir."
        );
      }

      carregarProdutos();
      setDeleteId(null);
      setProdutoParaDeletar(null);
    } catch (error) {
      setError(
        "Erro ao excluir produto: " +
          (error.response?.data?.error || error.message)
      );
      setDeleteId(null);
      setProdutoParaDeletar(null);
    }
  };

  const handleAbrirDialogDeletar = (produto) => {
    setDeleteId(produto.id);
    setProdutoParaDeletar(produto);
  };

  // Estoque somado por produto: total, lojas onde está e lojas abaixo do mínimo
  const estoquePorProduto = useMemo(() => {
    const produtosPorId = new Map(produtos.map((p) => [String(p.id), p]));
    const mapa = new Map();
    for (const { loja, itens } of estoquePorLoja) {
      for (const item of itens) {
        if (item.ativo === false) continue;
        const id = String(item.produtoId ?? item.produto?.id);
        const produto = produtosPorId.get(id) || item.produto;
        const quantidade = toNumber(item.quantidade);
        const minimo = minimoDoItem(item, produto);
        const atual = mapa.get(id) || { total: 0, lojas: [], abaixo: [] };
        atual.total += quantidade;
        atual.lojas.push({ nome: loja.nome, quantidade, minimo });
        if (minimo > 0 && quantidade <= minimo) atual.abaixo.push(loja.nome);
        mapa.set(id, atual);
      }
    }
    return mapa;
  }, [estoquePorLoja, produtos]);

  const temEstoqueCarregado = estoquePorLoja.length > 0;
  const estoqueDe = (produto) =>
    estoquePorProduto.get(String(produto.id)) || { total: 0, lojas: [], abaixo: [] };

  const categorias = useMemo(
    () =>
      [...new Set(produtos.map((p) => p.categoria).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [produtos],
  );

  const contagem = useMemo(() => {
    let baixo = 0;
    let zerado = 0;
    let unidades = 0;
    for (const p of produtos) {
      if (!p.ativo) continue;
      const e = estoquePorProduto.get(String(p.id));
      unidades += e?.total || 0;
      if (e?.abaixo.length) baixo += 1;
      if (e && e.lojas.length > 0 && e.total === 0) zerado += 1;
    }
    return { baixo, zerado, unidades };
  }, [produtos, estoquePorProduto]);

  const produtosFiltrados = useMemo(() => {
    const termo = normalizar(busca);
    const lista = produtos.filter((p) => {
      if (filtroCategoria && p.categoria !== filtroCategoria) return false;
      if (termo) {
        const alvo = normalizar(`${p.nome} ${p.codigo} ${p.categoria}`);
        if (!alvo.includes(termo)) return false;
      }
      if (filtroEstoque) {
        const e = estoquePorProduto.get(String(p.id));
        if (filtroEstoque === "baixo" && !e?.abaixo.length) return false;
        if (filtroEstoque === "zerado" && !(e && e.lojas.length > 0 && e.total === 0))
          return false;
      }
      return true;
    });
    return lista.sort((a, b) => {
      if (ordem === "estoque") return estoqueDe(a).total - estoqueDe(b).total;
      if (ordem === "preco") return toNumber(b.preco) - toNumber(a.preco);
      return String(a.nome).localeCompare(String(b.nome), "pt-BR");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produtos, busca, filtroCategoria, filtroEstoque, ordem, estoquePorProduto]);

  const alternarFiltroEstoque = (valor) =>
    setFiltroEstoque((atual) => (atual === valor ? "" : valor));

  const filtrosAtivos = Boolean(busca || filtroCategoria || filtroEstoque);
  const limparFiltros = () => {
    setBusca("");
    setFiltroCategoria("");
    setFiltroEstoque("");
  };

  const stats = [
    {
      label: "Produtos ativos",
      value: produtos.filter((p) => p.ativo).length,
      icon: "🧸",
      subtitle: `${categorias.length} ${categorias.length === 1 ? "categoria" : "categorias"}`,
      gradient: "bg-gradient-to-br from-amber-500 to-amber-600",
    },
    {
      label: "Unidades nas lojas",
      value: temEstoqueCarregado ? contagem.unidades.toLocaleString("pt-BR") : "—",
      icon: "📦",
      subtitle: temEstoqueCarregado
        ? `somando ${estoquePorLoja.length} ${estoquePorLoja.length === 1 ? "loja" : "lojas"}`
        : "carregando estoque…",
      gradient: "bg-gradient-to-br from-slate-600 to-slate-700",
    },
    {
      label: "Abaixo do mínimo",
      value: temEstoqueCarregado ? contagem.baixo : "—",
      icon: "⚠️",
      subtitle: filtroEstoque === "baixo" ? "filtrando — clique para limpar" : "clique para filtrar",
      gradient: "bg-gradient-to-br from-orange-500 to-red-500",
      onClick: temEstoqueCarregado ? () => alternarFiltroEstoque("baixo") : undefined,
      active: filtroEstoque === "baixo",
    },
    {
      label: "Zerados",
      value: temEstoqueCarregado ? contagem.zerado : "—",
      icon: "⛔",
      subtitle: filtroEstoque === "zerado" ? "filtrando — clique para limpar" : "clique para filtrar",
      gradient: "bg-gradient-to-br from-red-600 to-red-700",
      onClick: temEstoqueCarregado ? () => alternarFiltroEstoque("zerado") : undefined,
      active: filtroEstoque === "zerado",
    },
  ];

  const columns = [
    {
      key: "produto",
      label: "Produto",
      render: (produto) => (
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 shrink-0 rounded-lg bg-amber-50 border border-amber-100 flex items-center justify-center text-xl"
            aria-hidden="true"
          >
            {produto.emoji || "🧸"}
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-gray-900 whitespace-normal">
              {produto.nome}
            </div>
            <div className="text-xs text-gray-500">
              {produto.codigo ? `Cód. ${produto.codigo}` : "Sem código"}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: "categoria",
      label: "Categoria",
      render: (produto) =>
        produto.categoria || <span className="text-gray-400">—</span>,
    },
    {
      key: "preco",
      label: "Preço",
      className: "text-right",
      render: (produto) => (
        <span className="font-semibold text-gray-900">{formatarReais(produto.preco)}</span>
      ),
    },
    {
      key: "jogadas",
      label: "Jogadas p/ pagar",
      render: (produto) => {
        const preco = toNumber(produto.preco);
        if (!preco) return <span className="text-gray-400">—</span>;
        return (
          <div className="text-xs text-gray-600 leading-5">
            <div>
              <span className="font-bold text-gray-900">{Math.ceil(preco / 2.5)}</span> a R$ 2,50
            </div>
            <div>
              <span className="font-bold text-gray-900">{Math.ceil(preco / 5)}</span> a R$ 5,00
            </div>
          </div>
        );
      },
    },
    {
      key: "estoque",
      label: "Estoque nas lojas",
      render: (produto) => {
        if (!temEstoqueCarregado) {
          return <span className="text-gray-400 text-xs">carregando…</span>;
        }
        const e = estoqueDe(produto);
        if (e.lojas.length === 0) {
          return <span className="text-gray-400 text-xs">Não está em nenhuma loja</span>;
        }
        const detalhe = e.lojas
          .map((l) => `${l.nome}: ${l.quantidade}${l.minimo ? ` (mín. ${l.minimo})` : ""}`)
          .join("\n");
        return (
          <div title={detalhe}>
            <div className="flex items-center gap-2">
              <span className="font-bold text-gray-900">{e.total}</span>
              <span className="text-xs text-gray-500">
                em {e.lojas.length} {e.lojas.length === 1 ? "loja" : "lojas"}
              </span>
            </div>
            {e.total === 0 ? (
              <Badge variant="danger" size="sm">Zerado</Badge>
            ) : e.abaixo.length > 0 ? (
              <Badge variant="warning" size="sm">
                Repor em {e.abaixo.length} {e.abaixo.length === 1 ? "loja" : "lojas"}
              </Badge>
            ) : (
              <Badge variant="success" size="sm">OK</Badge>
            )}
          </div>
        );
      },
    },
    {
      key: "ativo",
      label: "Status",
      render: (produto) => (
        <Badge variant={produto.ativo ? "success" : "danger"} size="sm">
          {produto.ativo ? "Ativo" : "Inativo"}
        </Badge>
      ),
    },
    ...(ehAdmin
      ? [
          {
            key: "acoes",
            label: "Ações",
            className: "text-right",
            render: (produto) => (
              <div className="flex justify-end gap-1">
                <button
                  type="button"
                  onClick={() => navigate(`/produtos/${produto.id}/editar`)}
                  className="px-3 py-1.5 rounded-lg text-sm font-semibold text-gray-700 hover:bg-gray-100"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => handleAbrirDialogDeletar(produto)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${
                    produto.ativo
                      ? "text-amber-700 hover:bg-amber-50"
                      : "text-red-700 hover:bg-red-50"
                  }`}
                >
                  {produto.ativo ? "Desativar" : "Excluir"}
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  if (loading && produtos.length === 0) return <PageLoader />;

  return (
    <div className="min-h-screen bg-background-light bg-pattern teddy-pattern">
      <Navbar />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          title="Produtos"
          subtitle="Pelúcias cadastradas, preço e quanto tem em cada loja"
          icon="🧸"
          action={
            ehAdmin
              ? {
                  label: "+ Novo produto",
                  onClick: () => navigate("/produtos/novo"),
                }
              : undefined
          }
        />

        {error && (
          <AlertBox type="error" message={error} onClose={() => setError("")} />
        )}
        {success && (
          <AlertBox
            type="success"
            message={success}
            onClose={() => setSuccess("")}
          />
        )}
        {estoqueIndisponivel && (
          <AlertBox
            type="warning"
            message="Não deu para carregar o estoque de todas as lojas. Os números de estoque podem estar incompletos."
            onClose={() => setEstoqueIndisponivel(false)}
          />
        )}

        <StatsGrid stats={stats} />

        <div className="card">
          {/* Filtros */}
          <div className="mb-4 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <label htmlFor="busca-produto" className="block text-sm font-medium text-gray-700 mb-1">
                Buscar
              </label>
              <input
                id="busca-produto"
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Nome, código ou categoria"
                className="input-field"
                autoComplete="off"
              />
            </div>
            <div className="md:col-span-3">
              <label htmlFor="filtro-categoria" className="block text-sm font-medium text-gray-700 mb-1">
                Categoria
              </label>
              <select
                id="filtro-categoria"
                value={filtroCategoria}
                onChange={(e) => setFiltroCategoria(e.target.value)}
                className="select-field"
              >
                <option value="">Todas</option>
                {categorias.map((categoria) => (
                  <option key={categoria} value={categoria}>
                    {categoria}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="ordem-produtos" className="block text-sm font-medium text-gray-700 mb-1">
                Ordenar por
              </label>
              <select
                id="ordem-produtos"
                value={ordem}
                onChange={(e) => setOrdem(e.target.value)}
                className="select-field"
              >
                <option value="nome">Nome</option>
                <option value="estoque">Menor estoque</option>
                <option value="preco">Maior preço</option>
              </select>
            </div>
            <div className="md:col-span-2 flex items-end">
              <label className="flex w-full items-center gap-2 cursor-pointer px-3 py-2.5 rounded-xl border border-gray-300 hover:bg-gray-50">
                <input
                  type="checkbox"
                  checked={mostrarInativos}
                  onChange={(e) => setMostrarInativos(e.target.checked)}
                  className="w-4 h-4 accent-amber-500"
                />
                <span className="text-sm text-gray-700">Mostrar inativos</span>
              </label>
            </div>
          </div>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
            <span>
              Mostrando <strong className="text-gray-900">{produtosFiltrados.length}</strong> de{" "}
              {produtos.length} produtos
              {filtroEstoque === "baixo" && " · só abaixo do mínimo"}
              {filtroEstoque === "zerado" && " · só zerados"}
            </span>
            {filtrosAtivos && (
              <button
                type="button"
                onClick={limparFiltros}
                className="font-semibold text-amber-700 hover:underline"
              >
                Limpar filtros
              </button>
            )}
          </div>

          {produtosFiltrados.length > 0 ? (
            <DataTable
              headers={columns}
              data={produtosFiltrados}
              rowClassName={(p) => (p.ativo ? "" : "opacity-60")}
            />
          ) : filtrosAtivos ? (
            <EmptyState
              icon="🔍"
              title="Nada encontrado com esses filtros"
              message="Tente outro nome ou código, ou limpe os filtros."
              action={{ label: "Limpar filtros", onClick: limparFiltros }}
            />
          ) : (
            <EmptyState
              icon="🧸"
              title="Nenhum produto cadastrado"
              message={
                ehAdmin
                  ? "Cadastre o primeiro produto para começar."
                  : "Peça a um administrador para cadastrar os produtos."
              }
              action={
                ehAdmin
                  ? { label: "+ Novo produto", onClick: () => navigate("/produtos/novo") }
                  : undefined
              }
            />
          )}
        </div>
      </div>

      <Footer />

      <ConfirmDialog
        isOpen={deleteId !== null}
        onClose={() => {
          setDeleteId(null);
          setProdutoParaDeletar(null);
        }}
        onConfirm={handleDelete}
        title={
          produtoParaDeletar?.ativo
            ? "Desativar produto"
            : "Excluir produto de vez"
        }
        message={
          produtoParaDeletar?.ativo
            ? `"${produtoParaDeletar?.nome}" vai sair das listas, mas continua no histórico. Dá para reativar depois editando o produto.`
            : `"${produtoParaDeletar?.nome}" será apagado do sistema. Isso não pode ser desfeito.`
        }
        confirmText={produtoParaDeletar?.ativo ? "Desativar" : "Excluir de vez"}
        type={produtoParaDeletar?.ativo ? "primary" : "danger"}
      />
    </div>
  );
}
