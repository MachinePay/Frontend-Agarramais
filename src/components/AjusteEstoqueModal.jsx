import { useState } from "react";
import api from "../services/api";
import { AlertBox, Modal } from "./UIComponents";

// Enviar (entrada) ou tirar (saída) um produto do estoque de uma loja. Vai por
// /movimentacao-estoque-loja, então fica registrado no histórico.
//
// produto: já escolhido na lista. Sem ele, o usuário escolhe em `opcoes`
// (produtos que a loja ainda não tem).
export function AjusteEstoqueModal({ tipo, loja, produto, quantidadeAtual = 0, opcoes = [], onClose, onSalvo }) {
  const enviar = tipo === "entrada";
  const [produtoId, setProdutoId] = useState(produto?.id || "");
  const [atual, setAtual] = useState(quantidadeAtual);
  const [quantidade, setQuantidade] = useState("");
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const escolhido = produto || opcoes.find((p) => p.id === produtoId);
  const qtd = Number(quantidade);
  const qtdValida = Number.isInteger(qtd) && qtd > 0;
  const passou = !enviar && qtdValida && qtd > atual;
  const depois = enviar ? atual + qtd : atual - qtd;

  const fechar = () => {
    if (!salvando) onClose();
  };

  const salvar = async (e) => {
    e.preventDefault();
    if (salvando || !escolhido || !qtdValida || passou) return;
    setSalvando(true);
    setErro("");
    try {
      if (!enviar) {
        // O servidor zera em vez de recusar quando falta estoque: confere a
        // quantidade de agora, que pode ter mudado desde que a tela abriu
        const { data } = await api.get(`/estoque-lojas/${loja.id}`);
        const agora = Number(data.find((i) => i.produtoId === escolhido.id)?.quantidade || 0);
        setAtual(agora);
        if (qtd > agora) {
          setErro(`O estoque mudou: agora só tem ${agora} nesta loja.`);
          setSalvando(false);
          return;
        }
      }
      const { data } = await api.post("/movimentacao-estoque-loja", {
        lojaId: loja.id,
        produtos: [{ produtoId: escolhido.id, quantidade: qtd, tipoMovimentacao: tipo }],
        observacao: observacao.trim() || `${enviar ? "Enviado" : "Retirado"} pela tela de Estoque`,
      });
      // O servidor responde 201 mesmo se o item falhar
      if (!data?.produtosEnviados?.length) throw new Error("item não gravado");
    } catch (err) {
      setErro(err.response?.data?.error || "Não foi possível confirmar. Atualize a tela e confira o estoque antes de tentar de novo.");
      setSalvando(false);
      return;
    }
    onSalvo(
      `${enviar ? "Enviado" : "Retirado"}: ${qtd} × ${escolhido.nome} ${enviar ? "para" : "de"} ${loja.nome}.`,
    );
  };

  return (
    <Modal isOpen onClose={fechar} size="sm" title={enviar ? "Enviar produto" : "Tirar produto"}>
      <form onSubmit={salvar} className="space-y-4">
        {erro && <AlertBox type="error" message={erro} />}

        <div className="text-sm text-gray-500">🏪 {loja.nome}</div>

        {produto ? (
          <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
            <span className="text-2xl" aria-hidden="true">
              {produto.emoji || "🧸"}
            </span>
            <span className="min-w-0 flex-1 font-semibold text-gray-900">{produto.nome}</span>
            <span className="text-right">
              <span className="block text-xs text-gray-500">Tem agora</span>
              <span className="text-xl font-extrabold tabular-nums text-gray-900">{atual}</span>
            </span>
          </div>
        ) : (
          <label className="block text-sm font-semibold text-gray-700">
            Produto
            <select
              value={produtoId}
              onChange={(e) => setProdutoId(e.target.value)}
              className="select-field mt-1 font-normal"
              required
            >
              <option value="">Escolha o produto</option>
              {opcoes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.emoji || "🧸"} {p.nome}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="block text-sm font-semibold text-gray-700">
          {enviar ? "Quantas vai enviar?" : "Quantas vai tirar?"}
          <input
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            className="input-field mt-1 text-lg font-bold"
            autoFocus={Boolean(produto)}
            required
          />
        </label>

        {passou ? (
          <p className="text-sm font-semibold text-red-600">Só tem {atual} nesta loja.</p>
        ) : (
          escolhido &&
          qtdValida && (
            <p className="text-sm text-gray-600">
              O estoque vai de <b>{atual}</b> para <b>{depois}</b>.
            </p>
          )
        )}

        <label className="block text-sm font-semibold text-gray-700">
          Observação (opcional)
          <input
            type="text"
            maxLength={200}
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            className="input-field mt-1 font-normal"
          />
        </label>

        <div className="flex justify-end gap-3">
          <button type="button" onClick={fechar} disabled={salvando} className="btn-secondary">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={salvando || !escolhido || !qtdValida || passou}
            className={enviar ? "btn-success" : "btn-danger"}
          >
            {salvando ? "Salvando…" : enviar ? "Enviar" : "Tirar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
