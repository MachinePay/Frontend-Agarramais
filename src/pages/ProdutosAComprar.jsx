import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../services/api";
import { Navbar } from "../components/Navbar";
import { Footer } from "../components/Footer";
import { PageHeader } from "../components/UIComponents";
import { PageLoader } from "../components/Loading";
import { useAuth } from "../contexts/AuthContext";
import { ehGestao } from "../utils/cargos";
import Swal from "sweetalert2";

const toNumber = (value) => Number(value || 0);

const normalizeText = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const getApiErrorMessage = (err, fallback) => {
  const data = err?.response?.data;
  if (typeof data === "string" && data.trim()) return data;
  if (typeof data?.message === "string" && data.message.trim())
    return data.message;
  if (typeof data?.error === "string" && data.error.trim()) return data.error;
  return fallback;
};

const normalizeIdentifier = (value) =>
  normalizeText(value).replace(/\s+/g, " ");

// Converte o shape da API para o shape usado pelo frontend
const normalizarPendente = (lista) => ({
  id: lista.id,
  criadoEm: lista.criadoEm,
  lojas: (lista.lojas || []).map((l) => ({
    lojaId: l.lojaId,
    lojaNome: l.lojaNome,
    produtos: (l.produtos || []).map((p) => ({
      key: p.produtoKey,
      produtoId: p.produtoId ?? null,
      produtoNome: p.produtoNome,
      produtoEmoji: p.produtoEmoji || "📦",
      produtoCodigo: p.produtoCodigo || "",
      quantidade: p.quantidade,
    })),
  })),
});

const getProductKey = (produto, fallback = "") => {
  const codigoKey = normalizeIdentifier(produto?.codigo);
  if (codigoKey) return codigoKey;
  const nomeKey = normalizeIdentifier(produto?.nome);
  if (nomeKey) return nomeKey;
  const id = produto?.id ?? produto?.produtoId ?? produto?.idProduto;
  if (id !== undefined && id !== null && String(id).trim()) return `id-${id}`;
  return `fallback-${fallback}`;
};

// Tenta associar um produto do estoque a uma entrada no mapa de déficit (por código ou nome)
const takeCapacityForProduct = (capacidadePorProduto, produto, fallback) => {
  const vazio = { faltaCapacidade: 0, faltaCapacidadeMachinePay: 0 };
  const primaryKey = getProductKey(produto, fallback);
  const primaryValue = capacidadePorProduto.get(primaryKey);
  if (primaryValue) {
    capacidadePorProduto.delete(primaryKey);
    return {
      faltaCapacidade: toNumber(primaryValue.faltaCapacidade),
      faltaCapacidadeMachinePay: toNumber(
        primaryValue.faltaCapacidadeMachinePay,
      ),
    };
  }
  const codigo = normalizeIdentifier(produto?.codigo);
  const nome = normalizeIdentifier(produto?.nome);
  for (const [key, value] of capacidadePorProduto.entries()) {
    const nomeMap = normalizeIdentifier(value?.produto?.nome);
    const codigoMap = normalizeIdentifier(value?.produto?.codigo);
    const codigoMatch =
      !!codigo && (codigo === codigoMap || codigo === nomeMap);
    const nomeMatch = !!nome && (nome === nomeMap || nome === codigoMap);
    if (codigoMatch || nomeMatch) {
      capacidadePorProduto.delete(key);
      return {
        faltaCapacidade: toNumber(value?.faltaCapacidade),
        faltaCapacidadeMachinePay: toNumber(value?.faltaCapacidadeMachinePay),
      };
    }
  }
  return vazio;
};

export function ProdutosAComprar() {
  const { usuario } = useAuth();
  const podeEditarListas = ehGestao(usuario?.role);
  const [novoProduto, setNovoProduto] = useState({});
  const [lojas, setLojas] = useState([]);
  const [lojasSelecionadas, setLojasSelecionadas] = useState(new Set());
  const [estoquePorLoja, setEstoquePorLoja] = useState(new Map());
  const [carregandoLoja, setCarregandoLoja] = useState(new Set());
  // Map<lojaId, Map<productKey, {produto, faltaCapacidade}>>
  const [deficitPorLoja, setDeficitPorLoja] = useState(new Map());
  const [quantidadesLevar, setQuantidadesLevar] = useState({});
  const [produtos, setProdutos] = useState([]);
  const [loadingInicial, setLoadingInicial] = useState(true);
  const [erro, setErro] = useState("");
  const [pendentes, setPendentes] = useState([]);
  const [carregandoPendentes, setCarregandoPendentes] = useState(true);
  const [confirmandoPendente, setConfirmandoPendente] = useState(null);
  const [erroConfirmar, setErroConfirmar] = useState("");

  // ── cálculo de produtos por loja ─────────────────────────────────────────
  const listaPorLoja = useMemo(() => {
    return Array.from(lojasSelecionadas)
      .map((lojaId) => {
        const loja = lojas.find((l) => String(l.id) === String(lojaId));
        if (!loja) return null;
        const estoque = estoquePorLoja.get(String(lojaId)) || [];
        // Cópia rasa para que takeCapacityForProduct possa deletar chaves sem mutar o estado
        const capacidadePorProduto = new Map(
          deficitPorLoja.get(String(lojaId)) || new Map(),
        );
        const produtosMap = new Map();

        estoque.forEach((item, index) => {
          const produto = item?.produto || {};
          const key = getProductKey(produto, `estoque-${index}`);
          const quantidadeAtual = Math.max(0, toNumber(item?.quantidade));
          const estoqueMinimo = Math.max(0, toNumber(item?.estoqueMinimo));
          const faltaMinimo = Math.max(0, estoqueMinimo - quantidadeAtual);
          const { faltaCapacidade, faltaCapacidadeMachinePay } =
            takeCapacityForProduct(
              capacidadePorProduto,
              produto,
              `estoque-${index}`,
            );
          const quantidadeComprar = faltaMinimo + faltaCapacidade;
          const levarKey = `${lojaId}:${key}`;
          const quantidadeLevar = Math.max(
            0,
            toNumber(quantidadesLevar[levarKey] ?? quantidadeComprar),
          );
          produtosMap.set(key, {
            key,
            produto,
            quantidadeAtual,
            estoqueMinimo,
            faltaMinimo,
            faltaCapacidade,
            faltaCapacidadeMachinePay,
            quantidadeComprar,
            quantidadeLevar,
          });
        });

        // Produtos com déficit de capacidade mas não listados no estoque mínimo
        capacidadePorProduto.forEach((value, key) => {
          const quantidadeComprar = Math.max(
            0,
            toNumber(value?.faltaCapacidade),
          );
          produtosMap.set(key, {
            key,
            produto: value?.produto || {
              nome: "Produto sem nome",
              emoji: "📦",
            },
            quantidadeAtual: 0,
            estoqueMinimo: 0,
            faltaMinimo: 0,
            faltaCapacidade: quantidadeComprar,
            faltaCapacidadeMachinePay: Math.max(
              0,
              toNumber(value?.faltaCapacidadeMachinePay),
            ),
            quantidadeComprar,
            quantidadeLevar: Math.max(
              0,
              toNumber(
                quantidadesLevar[`${lojaId}:${key}`] ?? quantidadeComprar,
              ),
            ),
          });
        });

        const ps = Array.from(produtosMap.values())
          .filter((p) => p.quantidadeComprar > 0)
          .sort((a, b) => b.quantidadeComprar - a.quantidadeComprar);
        return { loja, produtos: ps };
      })
      .filter(Boolean);
  }, [
    lojasSelecionadas,
    estoquePorLoja,
    deficitPorLoja,
    lojas,
    quantidadesLevar,
  ]);

  const totalGeral = useMemo(
    () =>
      listaPorLoja.reduce(
        (acc, { produtos: ps }) =>
          acc + ps.reduce((s, p) => s + p.quantidadeLevar, 0),
        0,
      ),
    [listaPorLoja],
  );

  const handleQuantidadeLevarChange = useCallback((lojaId, itemKey, value) => {
    const parsedValue = value === "" ? "" : Math.max(0, toNumber(value));
    setQuantidadesLevar((prev) => ({
      ...prev,
      [`${lojaId}:${itemKey}`]: parsedValue,
    }));
  }, []);

  // ── buscar estoque + déficit de capacidade de uma loja ───────────────────
  const fetchEstoqueLoja = useCallback(
    async (lojaId) => {
      const key = String(lojaId);
      if (estoquePorLoja.has(key) || carregandoLoja.has(key)) return;
      setCarregandoLoja((prev) => new Set(prev).add(key));
      try {
        const [estoqueRes, maquinasRes] = await Promise.all([
          api.get(`/estoque-lojas/${lojaId}`),
          api.get(`/maquinas`),
        ]);

        setEstoquePorLoja((prev) => {
          const next = new Map(prev);
          next.set(key, Array.isArray(estoqueRes.data) ? estoqueRes.data : []);
          return next;
        });

        const maquinasDaLoja = (maquinasRes.data || []).filter(
          (m) => String(m.lojaId) === key,
        );

        const deficitMap = new Map();
        await Promise.all(
          maquinasDaLoja.map(async (maquina) => {
            try {
              const [estoqRes, movRes] = await Promise.all([
                api.get(`/maquinas/${maquina.id}/estoque`),
                api.get(`/movimentacoes?maquinaId=${maquina.id}`),
              ]);
              let estoqueAtual = estoqRes.data.estoqueAtual ?? 0;
              const estoqueAtualBruto = estoqueAtual;
              let consumidoMachinePay = 0;

              // Máquina com desconto automático via Machine Pay: o totalPos
              // da última coleta fica desatualizado assim que alguém paga
              // na maquininha (cada pulso libera 1 unidade sem gerar uma
              // nova movimentação). Usa o valor real (totalPos menos os
              // pulsos pagos desde a última coleta) em vez do estoque
              // parado da última movimentação.
              if (maquina.descontoAutomaticoMachinePay) {
                try {
                  const sugestaoRes = await api.get(
                    `/movimentacoes/sugestao-total-pre/${maquina.id}`,
                  );
                  if (sugestaoRes.data?.sugestaoDisponivel) {
                    estoqueAtual = sugestaoRes.data.sugestaoTotalPre;
                    consumidoMachinePay = Math.max(
                      0,
                      estoqueAtualBruto - estoqueAtual,
                    );
                  }
                } catch {
                  // Falha ao consultar a Machine Pay: mantém o estoque da
                  // última movimentação como fallback.
                }
              }

              const capacidade = maquina.capacidadePadrao || 0;
              const deficit = Math.max(0, capacidade - estoqueAtual);
              if (deficit <= 0) return;
              // Quanto desse déficit é causado por consumo via Machine Pay
              // desde a última coleta (limitado ao próprio déficit).
              const deficitViaMachinePay = Math.min(
                consumidoMachinePay,
                deficit,
              );

              // Produto da última movimentação
              const movs = (movRes.data || []).sort(
                (a, b) =>
                  new Date(b.dataColeta || b.createdAt) -
                  new Date(a.dataColeta || a.createdAt),
              );
              let produto = null;
              if (movs.length > 0) {
                const produtoId = movs[0].detalhesProdutos?.[0]?.produtoId;
                if (produtoId) {
                  const found = produtos.find((p) => p.id === produtoId);
                  if (found) {
                    produto = {
                      id: found.id,
                      codigo: found.codigo || "",
                      nome: found.nome || "Produto sem nome",
                      emoji: found.emoji || "📦",
                    };
                  }
                }
              }
              // Fallback: tipo da máquina
              if (!produto) {
                produto = {
                  nome: maquina.tipo || `Máquina ${maquina.codigo}`,
                  codigo: maquina.codigo || "",
                  emoji: "📦",
                };
              }

              const pKey = getProductKey(produto, `maq-${maquina.id}`);
              const existing = deficitMap.get(pKey) || {
                produto,
                faltaCapacidade: 0,
                faltaCapacidadeMachinePay: 0,
              };
              existing.faltaCapacidade += deficit;
              existing.faltaCapacidadeMachinePay += deficitViaMachinePay;
              deficitMap.set(pKey, existing);
            } catch {
              // ignora falha individual de máquina
            }
          }),
        );

        setDeficitPorLoja((prev) => {
          const next = new Map(prev);
          next.set(key, deficitMap);
          return next;
        });
      } catch (err) {
        console.error("Erro ao carregar estoque da loja:", err);
        setEstoquePorLoja((prev) => {
          const next = new Map(prev);
          next.set(key, []);
          return next;
        });
        setDeficitPorLoja((prev) => {
          const next = new Map(prev);
          next.set(key, new Map());
          return next;
        });
      } finally {
        setCarregandoLoja((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [estoquePorLoja, carregandoLoja, produtos],
  );

  const toggleLoja = useCallback(
    (lojaId) => {
      const key = String(lojaId);
      setLojasSelecionadas((prev) => {
        const next = new Set(prev);
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
          fetchEstoqueLoja(key);
        }
        return next;
      });
    },
    [fetchEstoqueLoja],
  );

  // ── sync pendentes to localStorage ──────────────────────────────────────
  useEffect(() => {
    const fetchPendentes = async () => {
      try {
        setCarregandoPendentes(true);
        const res = await api.get("/lista-compras-pendentes");
        // Normaliza para o mesmo formato que o frontend usa
        const normalizado = (res.data || []).map(normalizarPendente);
        setPendentes(normalizado);
      } catch (err) {
        console.error("Erro ao carregar pendentes:", err);
      } finally {
        setCarregandoPendentes(false);
      }
    };
    fetchPendentes();
  }, []);

  // ── pendentes helpers ────────────────────────────────────────────────────
  const removerProdutoPendente = useCallback(
    async (pendingId, lojaId, produtoKey) => {
      try {
        const res = await api.delete(
          `/lista-compras-pendentes/${pendingId}/produto/${encodeURIComponent(produtoKey)}`,
          { params: { lojaId } },
        );
        if (res.status === 204) {
          // Lista inteiramente removida
          setPendentes((prev) => prev.filter((p) => p.id !== pendingId));
        } else {
          setPendentes((prev) =>
            prev.map((p) =>
              p.id === pendingId ? normalizarPendente(res.data) : p,
            ),
          );
        }
      } catch (err) {
        console.error("Erro ao remover produto do pendente:", err);
      }
    },
    [],
  );

  const atualizarQuantidadePendente = async (
    pendingId,
    lojaId,
    produtoKey,
    quantidade,
  ) => {
    setErroConfirmar("");
    try {
      const res = await api.put(
        `/lista-compras-pendentes/${pendingId}/produto/${encodeURIComponent(produtoKey)}`,
        { quantidade },
        { params: { lojaId } },
      );
      setPendentes((prev) =>
        prev.map((p) => (p.id === pendingId ? normalizarPendente(res.data) : p)),
      );
    } catch (err) {
      setErroConfirmar(getApiErrorMessage(err, "Erro ao atualizar quantidade."));
    }
  };

  const adicionarProdutoPendente = async (pendingId, loja) => {
    const chave = `${pendingId}-${loja.lojaId}`;
    const escolha = novoProduto[chave] || {};
    const produto = produtos.find(
      (p) => String(p.id) === String(escolha.produtoId),
    );
    const quantidade = parseInt(escolha.quantidade, 10);
    if (!produto || !(quantidade > 0)) return;
    setErroConfirmar("");
    try {
      const res = await api.post(`/lista-compras-pendentes/${pendingId}/produto`, {
        lojaId: loja.lojaId,
        lojaNome: loja.lojaNome,
        key: getProductKey(produto, produto.id),
        produtoId: produto.id,
        produtoNome: produto.nome,
        produtoEmoji: produto.emoji,
        produtoCodigo: produto.codigo,
        quantidade,
      });
      setPendentes((prev) =>
        prev.map((p) => (p.id === pendingId ? normalizarPendente(res.data) : p)),
      );
      setNovoProduto((prev) => ({ ...prev, [chave]: undefined }));
    } catch (err) {
      setErroConfirmar(getApiErrorMessage(err, "Erro ao adicionar produto."));
    }
  };

  const excluirPendente = useCallback(async (pendingId) => {
    const resposta = await Swal.fire({
      icon: "warning",
      title: "Descartar esta lista?",
      text: "Ela sai de Aguardando entrega e nada entra no estoque. Não dá para desfazer.",
      showCancelButton: true,
      confirmButtonText: "Descartar",
      cancelButtonText: "Voltar",
      confirmButtonColor: "#dc2626",
    });
    if (!resposta.isConfirmed) return;
    try {
      await api.delete(`/lista-compras-pendentes/${pendingId}`);
      setPendentes((prev) => prev.filter((p) => p.id !== pendingId));
    } catch (err) {
      setErroConfirmar(getApiErrorMessage(err, "Erro ao descartar a lista."));
    }
  }, []);

  const confirmarPendente = useCallback(
    async (pendingId) => {
      const pendente = pendentes.find((p) => p.id === pendingId);
      if (!pendente) return;
      const unidades = pendente.lojas.reduce(
        (acc, l) => acc + l.produtos.reduce((s, p) => s + p.quantidade, 0),
        0,
      );
      const nomesLojas = pendente.lojas.map((l) => l.lojaNome).join(", ");
      const resposta = await Swal.fire({
        icon: "question",
        title: "Confirmar a entrega?",
        text: `Vai dar entrada de ${unidades} unidades no estoque de: ${nomesLojas}.`,
        showCancelButton: true,
        confirmButtonText: "Confirmar entrega",
        cancelButtonText: "Voltar",
        confirmButtonColor: "#16a34a",
      });
      if (!resposta.isConfirmed) return;
      setConfirmandoPendente(pendingId);
      setErroConfirmar("");
      try {
        await Promise.all(
          pendente.lojas.map((loja) =>
            api.post("/movimentacao-estoque-loja", {
              lojaId: loja.lojaId,
              produtos: loja.produtos
                .filter((p) => p.produtoId !== null)
                .map((p) => ({
                  produtoId: p.produtoId,
                  quantidade: p.quantidade,
                  tipoMovimentacao: "entrada",
                })),
              usuarioId: usuario?.id,
              observacao: "Abastecimento via lista de compras",
            }),
          ),
        );
        await api.delete(`/lista-compras-pendentes/${pendingId}`);
        setPendentes((prev) => prev.filter((p) => p.id !== pendingId));
      } catch (err) {
        setErroConfirmar(
          getApiErrorMessage(err, "Erro ao confirmar movimentação."),
        );
      } finally {
        setConfirmandoPendente(null);
      }
    },
    [pendentes, usuario],
  );

  // ── carga inicial ────────────────────────────────────────────────────────
  useEffect(() => {
    const carregar = async () => {
      try {
        setLoadingInicial(true);
        setErro("");
        const [lojasRes, produtosRes] = await Promise.all([
          api.get("/lojas"),
          api.get("/produtos"),
        ]);
        setLojas(Array.isArray(lojasRes.data) ? lojasRes.data : []);
        setProdutos(Array.isArray(produtosRes.data) ? produtosRes.data : []);
      } catch (err) {
        setErro(getApiErrorMessage(err, "Erro ao carregar lojas."));
      } finally {
        setLoadingInicial(false);
      }
    };
    carregar();
  }, []);

  const handlePrint = async () => {
    if (listaPorLoja.length === 0) return;

    // Cria pré-movimentação pendente
    const lojasComProdutos = listaPorLoja
      .filter(({ produtos: ps }) => ps.some((p) => p.quantidadeLevar > 0))
      .map(({ loja, produtos: ps }) => ({
        lojaId: loja.id,
        lojaNome: loja.nome,
        produtos: ps
          .filter((p) => p.quantidadeLevar > 0)
          .map((p) => ({
            key: p.key,
            produtoId: p.produto.id ?? null,
            produtoNome: p.produto.nome,
            produtoEmoji: p.produto.emoji || "📦",
            produtoCodigo: p.produto.codigo || "",
            quantidade: p.quantidadeLevar,
          })),
      }))
      .filter((l) => l.produtos.length > 0);

    if (lojasComProdutos.length > 0) {
      try {
        const res = await api.post("/lista-compras-pendentes", {
          lojas: lojasComProdutos,
          usuarioId: usuario?.id ?? null,
        });
        setPendentes((prev) => [normalizarPendente(res.data), ...prev]);
      } catch (err) {
        setErro(
          getApiErrorMessage(
            err,
            "A lista foi impressa, mas não ficou salva em Aguardando entrega.",
          ) + " Confira antes de abastecer.",
        );
      }
    }

    const hoje = new Date().toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

    const lojasSectionsHtml = listaPorLoja
      .map(({ loja, produtos: ps }) => {
        const rowsHtml = ps
          .map(
            (item, idx) => `
          <tr style="border-bottom:1px solid #ddd;background:${idx % 2 === 0 ? "#fff" : "#f9f9f9"}">
            <td style="padding:7px 8px">
              ${item.produto.emoji ? `<span style="margin-right:5px">${item.produto.emoji}</span>` : ""}
              <strong>${item.produto.nome}</strong>
              ${item.produto.codigo ? `<span style="font-size:11px;color:#888;margin-left:6px">(${item.produto.codigo})</span>` : ""}
            </td>
            <td style="text-align:center;padding:7px 8px;font-weight:bold;font-size:15px">${item.quantidadeLevar}</td>
            <td style="text-align:center;padding:7px 8px">
              <span style="display:inline-block;width:18px;height:18px;border:2px solid #333;border-radius:3px;vertical-align:middle"></span>
            </td>
          </tr>`,
          )
          .join("");

        const total = ps.reduce((s, p) => s + p.quantidadeLevar, 0);

        const tableHtml =
          ps.length === 0
            ? `<p style="font-style:italic;color:#666">Nenhuma compra necessária.</p>`
            : `
          <table style="width:100%;border-collapse:collapse;font-size:13px">
            <thead>
              <tr style="border-bottom:1px solid #333">
                <th style="text-align:left;padding:6px 8px;font-weight:bold">Produto</th>
                <th style="text-align:center;padding:6px 8px;font-weight:bold;width:80px">Levar</th>
                <th style="text-align:center;padding:6px 8px;font-weight:bold;width:90px">Levou ✓</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
            <tfoot>
              <tr style="border-top:2px solid #333">
                <td style="padding:6px 8px;font-weight:bold">Total</td>
                <td style="text-align:center;padding:6px 8px;font-weight:bold;font-size:15px">${total}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>`;

        return `
        <div class="store-section">
          <div style="border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:12px">
            <h1 style="font-size:20px;font-weight:bold;margin:0">Lista de Compra — ${loja.nome}</h1>
            <p style="font-size:12px;color:#555;margin:2px 0 0">${hoje}</p>
          </div>
          ${tableHtml}
          <div style="margin-top:32px;display:flex;gap:40px">
            <div style="flex:1"><div style="border-top:1px solid #333;padding-top:4px"><span style="font-size:11px;color:#555">Responsável</span></div></div>
            <div style="flex:1"><div style="border-top:1px solid #333;padding-top:4px"><span style="font-size:11px;color:#555">Data de entrega</span></div></div>
          </div>
        </div>`;
      })
      .join("");

    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    printWindow.document.write(`
      <!doctype html>
      <html lang="pt-BR">
        <head>
          <meta charset="UTF-8" />
          <title>Lista de Compra</title>
          <style>
            body { margin: 0; padding: 24px; font-family: Arial, sans-serif; color: #111827; background: #fff; }
            .store-section { page-break-after: always; }
            .store-section:last-child { page-break-after: avoid; }
          </style>
        </head>
        <body>
          ${lojasSectionsHtml}
          <script>window.onload = function() { window.print(); };<\/script>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
  };

  if (loadingInicial || carregandoPendentes) return <PageLoader />;

  const algumCarregando = carregandoLoja.size > 0;
  const lojasComItens = listaPorLoja.filter(({ produtos: ps }) => ps.length > 0);
  const etapa =
    lojasSelecionadas.size === 0 ? 1 : algumCarregando ? 2 : totalGeral > 0 ? 3 : 2;
  const etapas = [
    { n: 1, titulo: "Escolha as lojas", curto: "Lojas" },
    { n: 2, titulo: "Ajuste o que levar", curto: "Ajustar" },
    { n: 3, titulo: "Imprima e abasteça", curto: "Imprimir" },
  ];

  const campoQtd =
    "w-16 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-center text-base font-bold tabular-nums text-gray-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200";
  const botaoPasso =
    "flex h-9 w-9 items-center justify-center rounded-md border border-gray-300 bg-white text-lg font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40";

  return (
    <>
      <style>{`
				@media print {
					.no-print { display: none !important; }
					.print-only { display: block !important; }
					body { background: white !important; }
					.print-area { padding: 0 !important; margin: 0 !important; }
					.print-store-section { page-break-after: always; }
					.print-store-section:last-child { page-break-after: avoid; }
				}
				@media screen { .print-only { display: none !important; } }
			`}</style>

      <div className="min-h-screen bg-background-light bg-pattern teddy-pattern">
        <div className="no-print">
          <Navbar />
        </div>

        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-28 print-area">
          <div className="no-print">
            <PageHeader
              title="Lista de compra"
              subtitle="Escolha as lojas, ajuste o que levar e imprima. Depois de abastecer, confirme a entrega."
              icon="🛒"
            />

            {/* Etapas */}
            <ol className="mb-6 grid grid-cols-3 gap-2" aria-label="Etapas">
              {etapas.map(({ n, titulo, curto }) => {
                const feita = etapa > n;
                const atual = etapa === n;
                return (
                  <li
                    key={n}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-2 text-sm sm:gap-2 sm:px-3 ${
                      atual
                        ? "border-amber-400 bg-amber-50 font-semibold text-amber-900"
                        : feita
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-gray-200 bg-white text-gray-500"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        atual
                          ? "bg-amber-500 text-white"
                          : feita
                            ? "bg-emerald-500 text-white"
                            : "bg-gray-200 text-gray-600"
                      }`}
                    >
                      {feita ? "✓" : n}
                    </span>
                    <span className="truncate sm:hidden">{curto}</span>
                    <span className="hidden truncate sm:inline">{titulo}</span>
                  </li>
                );
              })}
            </ol>

            {erro && (
              <div
                role="alert"
                className="mb-6 flex items-start justify-between gap-3 rounded-lg border border-red-300 bg-red-50 p-4 font-medium text-red-800"
              >
                <span>{erro}</span>
                <button
                  type="button"
                  onClick={() => setErro("")}
                  className="text-red-500 hover:text-red-700"
                  aria-label="Fechar aviso"
                >
                  ✕
                </button>
              </div>
            )}

            {/* ── Aguardando entrega (pendentes) ── */}
            {pendentes.length > 0 && (
              <section className="mb-8">
                <div className="mb-3">
                  <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900">
                    🚚 Aguardando entrega
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-800">
                      {pendentes.length}
                    </span>
                  </h2>
                  <p className="text-sm text-gray-600">
                    Listas já impressas. Quando os produtos chegarem na loja,
                    confirme a entrega para dar entrada no estoque.
                  </p>
                </div>

                {erroConfirmar && (
                  <div
                    role="alert"
                    className="mb-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-medium text-red-800"
                  >
                    {erroConfirmar}
                  </div>
                )}

                <div className="flex flex-col gap-4">
                  {pendentes.map((pendente) => {
                    const totalPendente = pendente.lojas.reduce(
                      (acc, l) =>
                        acc + l.produtos.reduce((s, p) => s + p.quantidade, 0),
                      0,
                    );
                    const isConfirmando = confirmandoPendente === pendente.id;
                    return (
                      <article
                        key={pendente.id}
                        className="rounded-lg border border-amber-300 bg-white shadow-sm"
                      >
                        <header className="flex flex-wrap items-center justify-between gap-2 rounded-t-lg border-b border-amber-200 bg-amber-50 px-4 py-3">
                          <div>
                            <p className="font-semibold text-gray-900">
                              {pendente.lojas.map((l) => l.lojaNome).join(" · ")}
                            </p>
                            <p className="text-xs text-gray-600">
                              Impressa em{" "}
                              {new Date(pendente.criadoEm).toLocaleString("pt-BR", {
                                day: "2-digit",
                                month: "2-digit",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}{" "}
                              · {totalPendente} unidades
                            </p>
                          </div>
                        </header>

                        <div className="flex flex-col gap-4 p-4">
                          {pendente.lojas.map((loja) => (
                            <div key={loja.lojaId}>
                              {pendente.lojas.length > 1 && (
                                <p className="mb-2 text-sm font-semibold text-gray-800">
                                  🏪 {loja.lojaNome}
                                </p>
                              )}
                              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                                {loja.produtos.map((prod) => (
                                  <li
                                    key={prod.key}
                                    className="flex items-center gap-3 px-3 py-2"
                                  >
                                    <span className="text-lg" aria-hidden>
                                      {prod.produtoEmoji}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="font-medium leading-tight text-gray-900">
                                        {prod.produtoNome}
                                      </p>
                                      {prod.produtoCodigo &&
                                        prod.produtoCodigo !== prod.produtoNome && (
                                          <p className="text-xs text-gray-500">
                                            {prod.produtoCodigo}
                                          </p>
                                        )}
                                    </div>
                                    {podeEditarListas ? (
                                      <input
                                        key={`${prod.key}-${prod.quantidade}`}
                                        type="number"
                                        inputMode="numeric"
                                        min="1"
                                        defaultValue={prod.quantidade}
                                        disabled={isConfirmando}
                                        onKeyDown={(e) =>
                                          e.key === "Enter" && e.currentTarget.blur()
                                        }
                                        onBlur={(e) => {
                                          const q = parseInt(e.target.value, 10);
                                          if (!(q > 0)) {
                                            e.target.value = prod.quantidade;
                                            return;
                                          }
                                          if (q !== prod.quantidade)
                                            atualizarQuantidadePendente(
                                              pendente.id,
                                              loja.lojaId,
                                              prod.key,
                                              q,
                                            );
                                        }}
                                        className={campoQtd}
                                        aria-label={`Quantidade de ${prod.produtoNome}`}
                                      />
                                    ) : (
                                      <span className="w-16 text-center text-base font-bold tabular-nums">
                                        {prod.quantidade}
                                      </span>
                                    )}
                                    <span className="text-xs text-gray-500">un.</span>
                                    {podeEditarListas && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          removerProdutoPendente(
                                            pendente.id,
                                            loja.lojaId,
                                            prod.key,
                                          )
                                        }
                                        disabled={isConfirmando}
                                        className="flex h-8 w-8 items-center justify-center rounded-md text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                        aria-label={`Tirar ${prod.produtoNome} da lista`}
                                        title="Tirar da lista"
                                      >
                                        ✕
                                      </button>
                                    )}
                                  </li>
                                ))}
                              </ul>
                              {podeEditarListas &&
                                (() => {
                                  const chave = `${pendente.id}-${loja.lojaId}`;
                                  const escolha = novoProduto[chave] || {};
                                  const mudar = (campo, valor) =>
                                    setNovoProduto((prev) => ({
                                      ...prev,
                                      [chave]: {
                                        ...(prev[chave] || {}),
                                        [campo]: valor,
                                      },
                                    }));
                                  return (
                                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                                      <select
                                        value={escolha.produtoId || ""}
                                        onChange={(e) => mudar("produtoId", e.target.value)}
                                        disabled={isConfirmando}
                                        className="w-full min-w-0 rounded-md border border-dashed border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 sm:flex-1"
                                        aria-label="Produto para adicionar"
                                      >
                                        <option value="">+ Adicionar outro produto…</option>
                                        {produtos.map((p) => (
                                          <option key={p.id} value={p.id}>
                                            {p.emoji || "📦"} {p.nome}
                                          </option>
                                        ))}
                                      </select>
                                      {escolha.produtoId && (
                                        <>
                                          <input
                                            type="number"
                                            inputMode="numeric"
                                            min="1"
                                            placeholder="Qtd"
                                            autoFocus
                                            value={escolha.quantidade || ""}
                                            onChange={(e) => mudar("quantidade", e.target.value)}
                                            onKeyDown={(e) =>
                                              e.key === "Enter" &&
                                              adicionarProdutoPendente(pendente.id, loja)
                                            }
                                            disabled={isConfirmando}
                                            className="w-full rounded-md border border-gray-300 px-3 py-2 text-center text-sm sm:w-24"
                                            aria-label="Quantidade a adicionar"
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              adicionarProdutoPendente(pendente.id, loja)
                                            }
                                            disabled={
                                              isConfirmando ||
                                              !(parseInt(escolha.quantidade, 10) > 0)
                                            }
                                            className="btn-secondary text-sm"
                                          >
                                            Adicionar
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  );
                                })()}
                            </div>
                          ))}
                        </div>

                        <footer className="flex flex-col-reverse gap-2 border-t border-gray-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                          <button
                            type="button"
                            onClick={() => excluirPendente(pendente.id)}
                            disabled={isConfirmando}
                            className="text-sm font-medium text-gray-500 hover:text-red-600 disabled:opacity-50"
                          >
                            Descartar lista
                          </button>
                          <button
                            type="button"
                            onClick={() => confirmarPendente(pendente.id)}
                            disabled={isConfirmando}
                            className="btn-success"
                          >
                            {isConfirmando
                              ? "Confirmando…"
                              : `✓ Confirmar entrega · ${totalPendente} un.`}
                          </button>
                        </footer>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ── 1. Lojas ── */}
            <section className="card mb-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-gray-900">
                  1. Para quais lojas?
                  {lojasSelecionadas.size > 0 && (
                    <span className="ml-2 text-sm font-medium text-gray-500">
                      {lojasSelecionadas.size}{" "}
                      {lojasSelecionadas.size === 1 ? "selecionada" : "selecionadas"}
                    </span>
                  )}
                </h2>
                {lojasSelecionadas.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setLojasSelecionadas(new Set())}
                    className="text-sm font-medium text-gray-500 hover:text-red-600"
                  >
                    Limpar seleção
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {lojas.map((loja) => {
                  const selecionada = lojasSelecionadas.has(String(loja.id));
                  const carregando = carregandoLoja.has(String(loja.id));
                  return (
                    <label
                      key={loja.id}
                      className={`flex cursor-pointer select-none items-center gap-3 rounded-lg border-2 px-3 py-2.5 transition-colors ${
                        selecionada
                          ? "border-amber-500 bg-amber-50"
                          : "border-gray-200 bg-white hover:border-amber-300"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-amber-600"
                        checked={selecionada}
                        onChange={() => toggleLoja(loja.id)}
                      />
                      <span
                        className={`flex-1 ${selecionada ? "font-semibold text-gray-900" : "font-medium text-gray-700"}`}
                      >
                        {loja.nome}
                      </span>
                      {carregando && (
                        <span
                          className="h-4 w-4 animate-spin rounded-full border-2 border-amber-500 border-t-transparent"
                          aria-label="Carregando"
                        />
                      )}
                    </label>
                  );
                })}
              </div>
            </section>

            {lojasSelecionadas.size === 0 && (
              <section className="card py-12 text-center">
                <div className="mb-3 text-5xl">🏪</div>
                <h2 className="mb-1 text-xl font-bold text-gray-900">
                  Marque uma ou mais lojas acima
                </h2>
                <p className="text-gray-600">
                  O sistema calcula sozinho o que falta para o estoque mínimo e
                  para encher as máquinas.
                </p>
              </section>
            )}

            {algumCarregando && lojasSelecionadas.size > 0 && (
              <div className="card mb-6 py-10 text-center">
                <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-amber-500 border-t-transparent" />
                <p className="text-gray-600">
                  Calculando o que falta nas lojas e máquinas…
                </p>
              </div>
            )}

            {!algumCarregando && listaPorLoja.length > 0 && (
              <h2 className="mb-3 text-lg font-bold text-gray-900">
                2. Confira o que levar
                <span className="ml-2 text-sm font-normal text-gray-500">
                  a sugestão já vem preenchida; mude só o que precisar
                </span>
              </h2>
            )}
          </div>

          {/* ── 2. Lista por loja (tela) ── */}
          {!algumCarregando &&
            listaPorLoja.map(({ loja, produtos: ps }) => {
              const unidades = ps.reduce((s, p) => s + p.quantidadeLevar, 0);
              return (
                <section key={loja.id} className="card no-print mb-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xl font-bold text-gray-900">🏪 {loja.nome}</h3>
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">
                      {ps.length} {ps.length === 1 ? "produto" : "produtos"} · {unidades} un.
                    </span>
                  </div>

                  {ps.length === 0 ? (
                    <div className="rounded-lg bg-emerald-50 py-8 text-center">
                      <p className="mb-1 text-3xl">✅</p>
                      <p className="font-medium text-emerald-800">
                        Tudo em dia: nada para levar para esta loja.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-gray-200">
                      <table className="w-full text-sm">
                        <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
                          <tr>
                            <th scope="col" className="px-4 py-3 text-left font-semibold">
                              Produto
                            </th>
                            <th
                              scope="col"
                              className="px-4 py-3 text-left font-semibold"
                              title="Quantidade no estoque da loja e o mínimo definido"
                            >
                              Na loja / mínimo
                            </th>
                            <th
                              scope="col"
                              className="px-4 py-3 text-center font-semibold"
                              title="Quanto falta para encher as máquinas da loja"
                            >
                              Para encher máquinas
                            </th>
                            <th
                              scope="col"
                              className="px-4 py-3 text-center font-semibold"
                              title="Falta para o mínimo + falta para encher as máquinas"
                            >
                              Sugerido
                            </th>
                            <th scope="col" className="px-4 py-3 text-center font-semibold text-amber-800">
                              Levar
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {ps.map((item) => {
                            const nivel =
                              item.estoqueMinimo > 0
                                ? Math.min(100, (item.quantidadeAtual / item.estoqueMinimo) * 100)
                                : 100;
                            const zerado = item.quantidadeAtual === 0;
                            const alterado = item.quantidadeLevar !== item.quantidadeComprar;
                            return (
                              <tr key={item.key} className={zerado ? "bg-red-50/50" : "bg-white"}>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2">
                                    <span className="text-lg" aria-hidden>
                                      {item.produto.emoji || "📦"}
                                    </span>
                                    <div className="min-w-0">
                                      <p className="font-semibold text-gray-900">
                                        {item.produto.nome}
                                      </p>
                                      {item.produto.codigo &&
                                        item.produto.codigo !== item.produto.nome && (
                                          <p className="text-xs text-gray-500">
                                            {item.produto.codigo}
                                          </p>
                                        )}
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold tabular-nums text-gray-900">
                                      {item.quantidadeAtual}
                                    </span>
                                    <span className="text-gray-400">/ {item.estoqueMinimo}</span>
                                    {zerado && (
                                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
                                        zerado
                                      </span>
                                    )}
                                  </div>
                                  {item.estoqueMinimo > 0 && (
                                    <div className="mt-1 h-1.5 w-24 rounded-full bg-gray-200">
                                      <div
                                        className={`h-1.5 rounded-full ${nivel < 50 ? "bg-red-500" : "bg-amber-500"}`}
                                        style={{ width: `${nivel}%` }}
                                      />
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-center text-gray-700">
                                  {item.faltaCapacidade > 0 ? (
                                    <span className="font-semibold tabular-nums">
                                      {item.faltaCapacidade}
                                    </span>
                                  ) : (
                                    <span className="text-gray-400">—</span>
                                  )}
                                  {item.faltaCapacidadeMachinePay > 0 && (
                                    <div className="mt-0.5 text-[11px] text-purple-700">
                                      💳 {item.faltaCapacidadeMachinePay} pelo Machine Pay/CompactPay
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-center text-base font-bold tabular-nums text-gray-700">
                                  {item.quantidadeComprar}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      className={botaoPasso}
                                      onClick={() =>
                                        handleQuantidadeLevarChange(
                                          loja.id,
                                          item.key,
                                          Math.max(0, item.quantidadeLevar - 1),
                                        )
                                      }
                                      disabled={item.quantidadeLevar <= 0}
                                      aria-label={`Levar uma a menos de ${item.produto.nome}`}
                                    >
                                      −
                                    </button>
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min="0"
                                      value={item.quantidadeLevar}
                                      onChange={(e) =>
                                        handleQuantidadeLevarChange(loja.id, item.key, e.target.value)
                                      }
                                      onFocus={(e) => e.target.select()}
                                      className={`${campoQtd} ${alterado ? "border-amber-500 bg-amber-50" : ""}`}
                                      aria-label={`Quantidade de ${item.produto.nome} para levar`}
                                    />
                                    <button
                                      type="button"
                                      className={botaoPasso}
                                      onClick={() =>
                                        handleQuantidadeLevarChange(
                                          loja.id,
                                          item.key,
                                          item.quantidadeLevar + 1,
                                        )
                                      }
                                      aria-label={`Levar uma a mais de ${item.produto.nome}`}
                                    >
                                      +
                                    </button>
                                  </div>
                                  {alterado && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleQuantidadeLevarChange(
                                          loja.id,
                                          item.key,
                                          item.quantidadeComprar,
                                        )
                                      }
                                      className="mx-auto mt-1 block text-xs font-medium text-amber-700 hover:underline"
                                    >
                                      voltar ao sugerido ({item.quantidadeComprar})
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              );
            })}
        </main>

        {/* ── 3. Barra fixa para imprimir ── */}
        {!algumCarregando && lojasComItens.length > 0 && (
          <div className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
              <p className="text-sm text-gray-700">
                <strong className="text-lg tabular-nums text-gray-900">{totalGeral}</strong>{" "}
                unidades para{" "}
                <strong>
                  {lojasComItens.length} {lojasComItens.length === 1 ? "loja" : "lojas"}
                </strong>
              </p>
              <button
                type="button"
                onClick={handlePrint}
                disabled={totalGeral === 0}
                className="btn-primary"
              >
                🖨️ Imprimir lista
              </button>
            </div>
          </div>
        )}

        <div className="no-print">
          <Footer />
        </div>
      </div>
    </>
  );
}
