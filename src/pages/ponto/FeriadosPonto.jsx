import { useCallback, useEffect, useState } from "react";
import api from "../../services/api";
import { DIAS_SEMANA, mensagemDeErro } from "../../utils/ponto";

const formatarData = (data) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;
const semana = (data) => DIAS_SEMANA[new Date(`${data}T12:00:00Z`).getUTCDay()];

// Aba "Feriados": nacionais (automáticos) e os da cidade/estado cadastrados
// aqui. Como pagar o feriado fica em Pagamento.
export function FeriadosPonto() {
  const [ano, setAno] = useState(() => new Date(Date.now() - 3 * 3600000).getUTCFullYear());
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [novo, setNovo] = useState({ data: "", nome: "" });
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(
    () =>
      api
        .get("/ponto/admin/feriados", { params: { ano } })
        .then(({ data }) => {
          setDados(data);
          setErro("");
        })
        .catch((e) => setErro(mensagemDeErro(e, "Erro ao carregar os feriados"))),
    [ano],
  );

  useEffect(() => {
    carregar();
  }, [carregar]);

  const adicionar = async (e) => {
    e.preventDefault();
    if (!novo.data || !novo.nome.trim()) return setErro("Informe a data e o nome.");
    setSalvando(true);
    try {
      await api.post("/ponto/admin/feriados", novo);
      setNovo({ data: "", nome: "" });
      if (novo.data.slice(0, 4) !== String(ano)) setAno(Number(novo.data.slice(0, 4)));
      else carregar();
    } catch (e2) {
      setErro(mensagemDeErro(e2, "Erro ao salvar"));
    } finally {
      setSalvando(false);
    }
  };

  const remover = async (id) => {
    try {
      await api.delete(`/ponto/admin/feriados/${id}`);
      carregar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Erro ao remover"));
    }
  };

  const todos = dados
    ? [
        ...dados.nacionais.map((f) => ({ ...f, tipo: "Nacional" })),
        ...dados.locais.map((f) => ({ ...f, tipo: "Cadastrado" })),
      ].sort((a, b) => a.data.localeCompare(b.data))
    : [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        Os nacionais entram sozinhos. Cadastre aqui os da cidade e do estado (ou emendas). Se o feriado vira hora extra, diária ou já está no
        salário, é definido em <b>Pagamento</b>.
      </p>

      <form onSubmit={adicionar} className="flex flex-wrap items-end gap-2 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-500">Data</span>
          <input type="date" value={novo.data} onChange={(e) => setNovo({ ...novo, data: e.target.value })} className="input-field" />
        </label>
        <label className="block min-w-56 flex-1">
          <span className="mb-1 block text-xs font-medium text-gray-500">Nome</span>
          <input
            type="text"
            value={novo.nome}
            onChange={(e) => setNovo({ ...novo, nome: e.target.value })}
            placeholder="Ex.: Aniversário de São Paulo"
            maxLength={100}
            autoComplete="off"
            className="input-field"
          />
        </label>
        <button type="submit" disabled={salvando} className="btn-primary disabled:opacity-50">
          {salvando ? "Salvando..." : "+ Adicionar"}
        </button>
      </form>

      {erro && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{erro}</p>}

      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setAno(ano - 1)} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-bold text-gray-600 hover:bg-gray-50">
          ‹
        </button>
        <span className="min-w-16 text-center font-black text-gray-900">{ano}</span>
        <button type="button" onClick={() => setAno(ano + 1)} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-bold text-gray-600 hover:bg-gray-50">
          ›
        </button>
      </div>

      {!dados && !erro && <div className="h-40 animate-pulse rounded-2xl bg-white" />}
      {dados && (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          {todos.map((f) => (
            <li key={`${f.tipo}-${f.data}`} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="w-20 font-black tabular-nums text-gray-900">
                  {formatarData(f.data)} <span className="text-xs font-semibold text-gray-400">{semana(f.data)}</span>
                </span>
                <span className="text-gray-800">{f.nome}</span>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    f.tipo === "Nacional" ? "bg-gray-100 text-gray-500" : "bg-purple-100 text-purple-700"
                  }`}
                >
                  {f.tipo}
                </span>
                {f.id && (
                  <button type="button" onClick={() => remover(f.id)} className="text-xs font-semibold text-rose-600 hover:underline">
                    remover
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
