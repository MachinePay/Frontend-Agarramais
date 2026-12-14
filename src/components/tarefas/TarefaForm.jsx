import { useMemo, useState } from "react";
import api from "../../services/api";
import { Modal } from "../UIComponents";
import { DIAS_SEMANA, dataBr, diaDaSemana, mensagemDeErro } from "../../utils/tarefas";

// Criar ou editar uma tarefa (admin). Na criação dá para repetir.
export function TarefaForm({ tarefa, diaInicial, opcoes, aoFechar, aoSalvar }) {
  const editando = !!tarefa;
  const [form, setForm] = useState(() => ({
    titulo: tarefa?.titulo || "",
    descricao: tarefa?.descricao || "",
    data: tarefa?.data || diaInicial || "",
    variosDias: !!tarefa?.dataFim,
    dataFim: tarefa?.dataFim || "",
    hora: tarefa?.hora || "",
    lojaId: tarefa?.lojaId || "",
    pessoasIds: tarefa?.pessoas?.map((p) => p.id) || [],
  }));
  const [repetir, setRepetir] = useState({ frequencia: "", diasSemana: [], diaMes: "", fim: "" });
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  const pessoas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (opcoes?.usuarios || []).filter((u) => !termo || u.nome.toLowerCase().includes(termo));
  }, [opcoes, busca]);
  const alternarPessoa = (id) =>
    mudar("pessoasIds", form.pessoasIds.includes(id) ? form.pessoasIds.filter((p) => p !== id) : [...form.pessoasIds, id]);

  const escolherFrequencia = (frequencia) =>
    setRepetir((r) => ({
      ...r,
      frequencia,
      diasSemana: frequencia === "SEMANAL" && !r.diasSemana.length && form.data ? [diaDaSemana(form.data)] : r.diasSemana,
      diaMes: frequencia === "MENSAL" && !r.diaMes && form.data ? String(Number(form.data.slice(8, 10))) : r.diaMes,
    }));

  const salvar = async (e) => {
    e.preventDefault();
    setErro("");
    if (!form.titulo.trim()) return setErro("Dê um título para a tarefa.");
    if (!form.data) return setErro("Escolha o dia.");
    if (form.variosDias && !form.dataFim) return setErro("Escolha o último dia ou desmarque “vários dias”.");
    const corpo = {
      titulo: form.titulo,
      descricao: form.descricao,
      data: form.data,
      dataFim: form.variosDias ? form.dataFim : null,
      hora: form.hora || null,
      lojaId: form.lojaId || null,
      pessoasIds: form.pessoasIds,
    };
    if (!editando && repetir.frequencia) {
      corpo.repetir = {
        frequencia: repetir.frequencia,
        diasSemana: repetir.diasSemana,
        diaMes: repetir.diaMes ? Number(repetir.diaMes) : null,
        fim: repetir.fim || null,
      };
    }
    setSalvando(true);
    try {
      const { data } = editando ? await api.put(`/tarefas/${tarefa.id}`, corpo) : await api.post("/tarefas", corpo);
      aoSalvar(data);
    } catch (err) {
      setErro(mensagemDeErro(err, "Erro ao salvar a tarefa"));
    } finally {
      setSalvando(false);
    }
  };

  const rotulo = "mb-1 block text-sm font-medium text-gray-700";

  return (
    <Modal isOpen onClose={aoFechar} title={editando ? `Editar ${tarefa.codigo}` : "Nova tarefa"} size="md">
      <form onSubmit={salvar} className="space-y-4">
        <label className="block">
          <span className={rotulo}>O que fazer *</span>
          <input
            autoFocus
            className="input-field"
            value={form.titulo}
            maxLength={200}
            onChange={(e) => mudar("titulo", e.target.value)}
            placeholder="Ex.: Levar pelúcias para a loja Centro"
          />
        </label>
        <label className="block">
          <span className={rotulo}>Detalhes</span>
          <textarea className="input-field" rows={2} value={form.descricao} onChange={(e) => mudar("descricao", e.target.value)} />
        </label>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className={rotulo}>{form.variosDias ? "Primeiro dia *" : "Dia *"}</span>
            <input type="date" className="input-field" value={form.data} onChange={(e) => mudar("data", e.target.value)} />
          </label>
          {form.variosDias ? (
            <label className="block">
              <span className={rotulo}>Último dia *</span>
              <input
                type="date"
                className="input-field"
                value={form.dataFim}
                min={form.data || undefined}
                onChange={(e) => mudar("dataFim", e.target.value)}
              />
            </label>
          ) : (
            <label className="block">
              <span className={rotulo}>Horário</span>
              <input type="time" className="input-field" value={form.hora} onChange={(e) => mudar("hora", e.target.value)} />
            </label>
          )}
          <label className="block">
            <span className={rotulo}>Loja</span>
            <select className="input-field" value={form.lojaId} onChange={(e) => mudar("lojaId", e.target.value)}>
              <option value="">Nenhuma</option>
              {(opcoes?.lojas || []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!repetir.frequencia && (
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={form.variosDias} onChange={(e) => mudar("variosDias", e.target.checked)} />
            Vários dias (ex.: decoração de Natal de 01/12 a 24/12)
          </label>
        )}

        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className={rotulo}>Quem faz</span>
            <span className="text-xs text-gray-500">
              {form.pessoasIds.length ? `${form.pessoasIds.length} escolhida(s) · elas aceitam e marcam Feito` : "Ninguém: fica como lembrete/“a fazer”"}
            </span>
          </div>
          <input className="input-field mb-2" placeholder="Buscar pessoa..." value={busca} onChange={(e) => setBusca(e.target.value)} />
          <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-gray-200 p-2">
            {pessoas.map((u) => {
              const marcado = form.pessoasIds.includes(u.id);
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => alternarPessoa(u.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 transition ${
                    marcado ? "bg-gray-900 text-white ring-gray-900" : "bg-white text-gray-700 ring-gray-200 hover:bg-gray-50"
                  }`}
                >
                  {marcado ? "✓ " : ""}
                  {u.nome}
                </button>
              );
            })}
            {!pessoas.length && <span className="text-xs text-gray-400">Ninguém encontrado</span>}
          </div>
        </div>

        {!editando && !form.variosDias && (
          <div className="rounded-xl border border-gray-200 p-3">
            <span className={rotulo}>Repetir</span>
            <div className="flex flex-wrap gap-1.5">
              {[
                ["", "Não repete"],
                ["DIARIA", "Todo dia"],
                ["SEMANAL", "Toda semana"],
                ["MENSAL", "Todo mês"],
              ].map(([valor, nome]) => (
                <button
                  key={valor}
                  type="button"
                  onClick={() => escolherFrequencia(valor)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${repetir.frequencia === valor ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
                >
                  {nome}
                </button>
              ))}
            </div>
            {repetir.frequencia === "SEMANAL" && (
              <div className="mt-3 flex gap-1">
                {DIAS_SEMANA.map((nome, i) => {
                  const marcado = repetir.diasSemana.includes(i);
                  return (
                    <button
                      key={nome}
                      type="button"
                      onClick={() =>
                        setRepetir((r) => ({ ...r, diasSemana: marcado ? r.diasSemana.filter((d) => d !== i) : [...r.diasSemana, i] }))
                      }
                      className={`h-9 w-11 rounded-lg text-xs font-bold ${marcado ? "bg-primary text-white" : "bg-gray-100 text-gray-600"}`}
                    >
                      {nome}
                    </button>
                  );
                })}
              </div>
            )}
            {repetir.frequencia === "MENSAL" && (
              <label className="mt-3 flex items-center gap-2 text-sm text-gray-700">
                Todo dia
                <input
                  type="number"
                  min={1}
                  max={31}
                  className="input-field w-20"
                  value={repetir.diaMes}
                  onChange={(e) => setRepetir((r) => ({ ...r, diaMes: e.target.value }))}
                />
                do mês <span className="text-xs text-gray-400">(31 cai no último dia em mês menor)</span>
              </label>
            )}
            {repetir.frequencia && (
              <label className="mt-3 flex items-center gap-2 text-sm text-gray-700">
                Até
                <input
                  type="date"
                  className="input-field w-44"
                  value={repetir.fim}
                  min={form.data || undefined}
                  onChange={(e) => setRepetir((r) => ({ ...r, fim: e.target.value }))}
                />
                <span className="text-xs text-gray-400">{repetir.fim ? `termina em ${dataBr(repetir.fim)}` : "vazio = sem fim"}</span>
              </label>
            )}
          </div>
        )}

        {erro && <p className="text-sm font-semibold text-rose-600">{erro}</p>}
        <div className="flex justify-end gap-2 border-t pt-4">
          <button type="button" onClick={aoFechar} disabled={salvando} className="btn-secondary">
            Cancelar
          </button>
          <button type="submit" disabled={salvando} className="btn-primary disabled:opacity-50">
            {salvando ? "Salvando..." : editando ? "Salvar" : "Criar tarefa"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
