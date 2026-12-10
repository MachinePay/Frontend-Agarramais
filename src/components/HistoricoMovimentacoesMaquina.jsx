import { useState } from "react";
import Swal from "sweetalert2";
import api from "../services/api";
import { Badge } from "./UIComponents";
import { CampoAdiado } from "./CampoAdiado";

// Histórico de movimentações de uma máquina, com edição na própria linha.
// Usado no Dashboard e nos detalhes da loja (mesma aparência nos dois).
// Renderize com key={maquinaId} para zerar filtros/edição ao trocar de máquina.

const formatarDataHoraParaInput = (valor) => {
  if (!valor) return "";
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}T${pad(data.getHours())}:${pad(data.getMinutes())}`;
};

const parseNumeroInteiro = (valor, permitirNulo = false) => {
  if (valor === "" || valor === null || valor === undefined) {
    return permitirNulo ? null : 0;
  }
  const numero = parseInt(valor, 10);
  if (Number.isNaN(numero)) {
    return permitirNulo ? null : 0;
  }
  return numero;
};

const dataDaMovimentacao = (mov) => new Date(mov.dataColeta || mov.createdAt);

export function HistoricoMovimentacoesMaquina({
  movimentacoes = [],
  loading = false,
  produtos = [],
  onSalvo,
  titulo = "Histórico de Movimentações",
}) {
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [movimentacaoEditandoId, setMovimentacaoEditandoId] = useState(null);
  const [movimentacaoForm, setMovimentacaoForm] = useState(null);
  const [salvandoMovimentacaoId, setSalvandoMovimentacaoId] = useState(null);

  const iniciarEdicaoMovimentacao = (mov) => {
    setMovimentacaoEditandoId(mov.id);
    setMovimentacaoForm({
      dataColeta: formatarDataHoraParaInput(mov.dataColeta || mov.createdAt),
      totalPre: String(mov.totalPre ?? 0),
      sairam: String(mov.sairam ?? 0),
      abastecidas: String(mov.abastecidas ?? 0),
      totalPos: String(mov.totalPos ?? 0),
      fichas: String(mov.fichas ?? 0),
      contadorIn:
        mov.contadorIn === null || mov.contadorIn === undefined
          ? ""
          : String(mov.contadorIn),
      contadorOut:
        mov.contadorOut === null || mov.contadorOut === undefined
          ? ""
          : String(mov.contadorOut),
      observacoes: mov.observacoes || "",
      produtos: Array.isArray(mov.detalhesProdutos)
        ? mov.detalhesProdutos.map((p) => ({
            produtoId: p.produtoId || "",
            quantidadeSaiu: String(p.quantidadeSaiu ?? 0),
            quantidadeAbastecida: String(p.quantidadeAbastecida ?? 0),
            retiradaProduto: String(p.retiradaProduto ?? 0),
          }))
        : [],
    });
  };

  const cancelarEdicaoMovimentacao = () => {
    setMovimentacaoEditandoId(null);
    setMovimentacaoForm(null);
  };

  const atualizarCampoMovimentacao = (campo, valor) => {
    setMovimentacaoForm((prev) => ({ ...prev, [campo]: valor }));
  };

  const atualizarProdutoMovimentacao = (index, campo, valor) => {
    setMovimentacaoForm((prev) => {
      const lista = [...(prev?.produtos || [])];
      lista[index] = { ...lista[index], [campo]: valor };
      return { ...prev, produtos: lista };
    });
  };

  const adicionarProdutoMovimentacao = () => {
    setMovimentacaoForm((prev) => ({
      ...prev,
      produtos: [
        ...(prev?.produtos || []),
        {
          produtoId: "",
          quantidadeSaiu: "0",
          quantidadeAbastecida: "0",
          retiradaProduto: "0",
        },
      ],
    }));
  };

  const removerProdutoMovimentacao = (index) => {
    setMovimentacaoForm((prev) => {
      const lista = [...(prev?.produtos || [])];
      lista.splice(index, 1);
      return { ...prev, produtos: lista };
    });
  };

  const salvarEdicaoMovimentacao = async (movimentacaoId) => {
    if (!movimentacaoForm) return;

    try {
      setSalvandoMovimentacaoId(movimentacaoId);

      const payload = {
        dataColeta: movimentacaoForm.dataColeta || null,
        totalPre: parseNumeroInteiro(movimentacaoForm.totalPre),
        sairam: parseNumeroInteiro(movimentacaoForm.sairam),
        abastecidas: parseNumeroInteiro(movimentacaoForm.abastecidas),
        totalPos: parseNumeroInteiro(movimentacaoForm.totalPos),
        fichas: parseNumeroInteiro(movimentacaoForm.fichas),
        contadorIn: parseNumeroInteiro(movimentacaoForm.contadorIn, true),
        contadorOut: parseNumeroInteiro(movimentacaoForm.contadorOut, true),
        observacoes: movimentacaoForm.observacoes || "",
        produtos: (movimentacaoForm.produtos || [])
          .filter((p) => p.produtoId)
          .map((p) => ({
            produtoId: p.produtoId,
            quantidadeSaiu: parseNumeroInteiro(p.quantidadeSaiu),
            quantidadeAbastecida: parseNumeroInteiro(p.quantidadeAbastecida),
            retiradaProduto: parseNumeroInteiro(p.retiradaProduto),
          })),
      };

      await api.put(`/movimentacoes/${movimentacaoId}`, payload);

      Swal.fire({
        icon: "success",
        title: "Movimentação atualizada",
        text: "As alterações foram salvas com sucesso.",
        confirmButtonColor: "#fbbf24",
      });

      await onSalvo?.();
      cancelarEdicaoMovimentacao();
    } catch (error) {
      console.error("Erro ao salvar edição da movimentação:", error);
      Swal.fire({
        icon: "error",
        title: "Erro ao salvar",
        text:
          error?.response?.data?.error ||
          "Não foi possível salvar a movimentação.",
        confirmButtonColor: "#ef4444",
      });
    } finally {
      setSalvandoMovimentacaoId(null);
    }
  };

  // Filtra pela data da coleta (a mesma que aparece na tela), no fuso local
  const inicio = dataInicio ? new Date(`${dataInicio}T00:00:00`) : null;
  const fim = dataFim ? new Date(`${dataFim}T23:59:59`) : null;
  const movimentacoesFiltradas = movimentacoes.filter((mov) => {
    const movData = dataDaMovimentacao(mov);
    if (inicio && movData < inicio) return false;
    if (fim && movData > fim) return false;
    return true;
  });

  return (
    <div>
      <h3 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
        <span className="text-2xl">🔄</span>
        {titulo}
      </h3>

      {/* Filtros de Data */}
      <div className="mb-4 p-4 bg-gray-50 rounded-lg">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              📅 Data Inicial
            </label>
            <input
              type="date"
              value={dataInicio}
              onChange={(e) => setDataInicio(e.target.value)}
              className="input-field w-full"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              📅 Data Final
            </label>
            <input
              type="date"
              value={dataFim}
              onChange={(e) => setDataFim(e.target.value)}
              className="input-field w-full"
            />
          </div>
        </div>
        {(dataInicio || dataFim) && (
          <button
            type="button"
            onClick={() => {
              setDataInicio("");
              setDataFim("");
            }}
            className="mt-2 text-sm text-amber-700 hover:underline flex items-center gap-1"
          >
            ✕ Limpar filtros
          </button>
        )}
      </div>

      {loading ? (
        <div className="text-center py-8">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-amber-500 mx-auto"></div>
          <p className="text-gray-600 mt-4">Carregando movimentações...</p>
        </div>
      ) : movimentacoesFiltradas.length > 0 ? (
        <div className="space-y-3 max-h-[36rem] overflow-y-auto">
          {movimentacoesFiltradas.map((mov) => (
            <div
              key={mov.id}
              className="p-4 border border-gray-200 rounded-lg bg-white"
            >
              <div className="flex flex-wrap items-center justify-between mb-2 gap-3">
                <Badge variant={mov.tipo === "entrada" ? "success" : "danger"}>
                  {mov.tipo === "entrada" ? "📥 Entrada" : "📤 Saída"}
                </Badge>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-gray-700">
                    👤 {mov.usuario?.nome || "Não informado"}
                  </span>
                  <span className="text-sm text-gray-600">
                    {dataDaMovimentacao(mov).toLocaleDateString("pt-BR")} às{" "}
                    {dataDaMovimentacao(mov).toLocaleTimeString("pt-BR")}
                  </span>
                  {movimentacaoEditandoId === mov.id ? (
                    <button
                      type="button"
                      onClick={cancelarEdicaoMovimentacao}
                      className="px-3 py-1 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-100 text-xs font-semibold"
                      disabled={salvandoMovimentacaoId === mov.id}
                    >
                      Cancelar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => iniciarEdicaoMovimentacao(mov)}
                      className="px-3 py-1 rounded-md bg-blue-600 text-white hover:bg-blue-700 text-xs font-semibold"
                    >
                      Editar
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 md:grid-cols-6 gap-4 mt-3 text-sm">
                <div>
                  <p className="text-gray-600">Total Pré</p>
                  <p className="font-semibold">{mov.totalPre || 0}</p>
                </div>
                <div>
                  <p className="text-gray-600">Saíram</p>
                  <p className="font-semibold text-red-600">{mov.sairam || 0}</p>
                </div>
                <div>
                  <p className="text-gray-600">Abastecidas</p>
                  <p className="font-semibold text-green-600">
                    {mov.abastecidas || 0}
                  </p>
                </div>
                <div>
                  <p className="text-gray-600">Retirada de Produto</p>
                  <p className="font-semibold text-pink-600">
                    {Array.isArray(mov.detalhesProdutos)
                      ? mov.detalhesProdutos.reduce(
                          (soma, p) => soma + (p.retiradaProduto || 0),
                          0,
                        )
                      : 0}
                  </p>
                </div>
                <div>
                  <p className="text-gray-600 flex items-center gap-1">
                    <span>📦</span> Total Atual
                  </p>
                  <p className="font-semibold text-purple-600">
                    {mov.totalPos ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-gray-600 flex items-center gap-1">
                    <span>🎫</span> Fichas
                  </p>
                  <p className="font-semibold text-blue-600">{mov.fichas || 0}</p>
                </div>
              </div>

              {/* Contadores da Máquina */}
              {(mov.contadorIn || mov.contadorOut) && (
                <div className="grid grid-cols-2 gap-4 mt-3 pt-3 border-t border-gray-200">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">📥</span>
                    <div>
                      <p className="text-xs text-gray-600">Contador IN</p>
                      <p className="font-bold text-green-700">
                        {mov.contadorIn || "-"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-lg">📤</span>
                    <div>
                      <p className="text-xs text-gray-600">Contador OUT</p>
                      <p className="font-bold text-orange-700">
                        {mov.contadorOut || "-"}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {mov.observacoes && (
                <p className="text-sm text-gray-600 mt-3 italic">
                  💬 {mov.observacoes}
                </p>
              )}

              {movimentacaoEditandoId === mov.id && movimentacaoForm && (
                <div className="mt-4 pt-4 border-t border-gray-200 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Data/Hora
                      </label>
                      <input
                        type="datetime-local"
                        value={movimentacaoForm.dataColeta}
                        onChange={(e) =>
                          atualizarCampoMovimentacao("dataColeta", e.target.value)
                        }
                        className="input-field w-full"
                      />
                    </div>
                    {[
                      ["totalPre", "Total Pré"],
                      ["totalPos", "Total Atual"],
                      ["sairam", "Saíram"],
                      ["abastecidas", "Abastecidas"],
                      ["fichas", "Fichas"],
                      ["contadorIn", "Contador IN"],
                      ["contadorOut", "Contador OUT"],
                    ].map(([campo, rotulo]) => (
                      <div key={campo}>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          {rotulo}
                        </label>
                        <CampoAdiado
                          type="number"
                          value={movimentacaoForm[campo]}
                          onChange={(e) =>
                            atualizarCampoMovimentacao(campo, e.target.value)
                          }
                          className="input-field w-full"
                        />
                      </div>
                    ))}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Observações
                    </label>
                    <textarea
                      value={movimentacaoForm.observacoes}
                      onChange={(e) =>
                        atualizarCampoMovimentacao("observacoes", e.target.value)
                      }
                      rows={2}
                      className="input-field w-full"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold text-gray-700">
                        Produtos da Movimentação
                      </p>
                      <button
                        type="button"
                        onClick={adicionarProdutoMovimentacao}
                        className="px-2 py-1 rounded-md text-xs font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700"
                      >
                        + Produto
                      </button>
                    </div>

                    <div className="space-y-2">
                      {(movimentacaoForm.produtos || []).map((produto, index) => (
                        <div
                          key={`${mov.id}-produto-${index}`}
                          className="grid grid-cols-1 md:grid-cols-5 gap-2"
                        >
                          <select
                            value={produto.produtoId}
                            onChange={(e) =>
                              atualizarProdutoMovimentacao(
                                index,
                                "produtoId",
                                e.target.value,
                              )
                            }
                            className="input-field md:col-span-2"
                          >
                            <option value="">Selecione o produto</option>
                            {produtos.map((itemProduto) => (
                              <option key={itemProduto.id} value={itemProduto.id}>
                                {itemProduto.nome}
                              </option>
                            ))}
                          </select>
                          <CampoAdiado
                            type="number"
                            min="0"
                            value={produto.quantidadeSaiu}
                            onChange={(e) =>
                              atualizarProdutoMovimentacao(
                                index,
                                "quantidadeSaiu",
                                e.target.value,
                              )
                            }
                            className="input-field"
                            placeholder="Saiu"
                          />
                          <CampoAdiado
                            type="number"
                            min="0"
                            value={produto.quantidadeAbastecida}
                            onChange={(e) =>
                              atualizarProdutoMovimentacao(
                                index,
                                "quantidadeAbastecida",
                                e.target.value,
                              )
                            }
                            className="input-field"
                            placeholder="Abastecida"
                          />
                          <div className="flex gap-2">
                            <CampoAdiado
                              type="number"
                              min="0"
                              value={produto.retiradaProduto}
                              onChange={(e) =>
                                atualizarProdutoMovimentacao(
                                  index,
                                  "retiradaProduto",
                                  e.target.value,
                                )
                              }
                              className="input-field"
                              placeholder="Retirada"
                            />
                            <button
                              type="button"
                              onClick={() => removerProdutoMovimentacao(index)}
                              className="px-2 rounded-md bg-red-100 hover:bg-red-200 text-red-700 text-xs font-bold"
                              title="Remover produto"
                            >
                              X
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => salvarEdicaoMovimentacao(mov.id)}
                      className="px-4 py-2 rounded-md bg-green-600 hover:bg-green-700 text-white text-sm font-semibold"
                      disabled={salvandoMovimentacaoId === mov.id}
                    >
                      {salvandoMovimentacaoId === mov.id
                        ? "Salvando..."
                        : "Salvar edição"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-12">
          <p className="text-6xl mb-4">📭</p>
          <p className="text-gray-600">
            {movimentacoes.length > 0
              ? "Nenhuma movimentação nesse período"
              : "Nenhuma movimentação registrada para esta máquina"}
          </p>
        </div>
      )}
    </div>
  );
}
