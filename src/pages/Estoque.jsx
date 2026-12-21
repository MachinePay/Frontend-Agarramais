import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../services/api";
import { Navbar } from "../components/Navbar";
import { Footer } from "../components/Footer";
import { PageHeader, AlertBox } from "../components/UIComponents";
import { AjusteEstoqueModal } from "../components/AjusteEstoqueModal";

// Estoque das lojas: o que cada loja tem agora e o que precisa repor. Admin e
// operador chefe. Com uma loja escolhida dá para enviar ou tirar produto; o
// mínimo e a edição completa continuam em "Editar loja".

const normalizar = (texto) =>
  String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// Mínimo da loja; se não tiver, o do produto (mesma regra dos alertas)
const minimoDe = (item) =>
  Number(item.estoqueMinimo) > 0 ? Number(item.estoqueMinimo) : Number(item.produto?.estoqueMinimo || 0);

const situacaoDe = (quantidade, minimo) => {
  if (quantidade <= 0) return "zerado";
  if (minimo > 0 && quantidade <= minimo) return "baixo";
  return "ok";
};

const ESTILO = {
  zerado: { celula: "bg-red-50 text-red-700", barra: "bg-red-500", chip: "bg-red-100 text-red-700", rotulo: "Zerado" },
  baixo: { celula: "bg-amber-50 text-amber-800", barra: "bg-amber-400", chip: "bg-amber-100 text-amber-800", rotulo: "Repor" },
  ok: { celula: "text-gray-900", barra: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700", rotulo: "OK" },
};

function Barra({ quantidade, minimo, situacao }) {
  // Cheia em 2x o mínimo (sem mínimo: cheia se tiver algo)
  const teto = minimo > 0 ? minimo * 2 : Math.max(quantidade, 1);
  const pct = Math.max(quantidade > 0 ? 4 : 0, Math.min(100, (quantidade / teto) * 100));
  return (
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
      <div className={`h-full rounded-full ${ESTILO[situacao].barra}`} style={{ width: `${pct}%` }} />
      {minimo > 0 && <div className="absolute inset-y-0 left-1/2 w-px bg-gray-400" title={`Mínimo: ${minimo}`} />}
    </div>
  );
}

export function Estoque() {
  const [lojas, setLojas] = useState([]);
  const [estoques, setEstoques] = useState({}); // lojaId -> itens
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [searchParams] = useSearchParams();
  // Vindo de um alerta do Dashboard: /estoque?lojaId=...
  const [lojaId, setLojaId] = useState(() => searchParams.get("lojaId") || "");
  const [filtro, setFiltro] = useState("todos"); // todos | repor | zerados
  const [atualizadoEm, setAtualizadoEm] = useState(null);
  const [catalogo, setCatalogo] = useState([]); // produtos ativos, para enviar um novo
  const [ajuste, setAjuste] = useState(null); // { tipo, produto?, quantidadeAtual? }
  const [sucesso, setSucesso] = useState("");

  const carregar = async () => {
    setCarregando(true);
    setErro("");
    try {
      const { data } = await api.get("/lojas");
      const ativas = (Array.isArray(data) ? data : []).filter((l) => l.ativo !== false && !l.teste);
      ativas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      const respostas = await Promise.all(
        ativas.map((l) =>
          api
            .get(`/estoque-lojas/${l.id}`)
            .then((r) => [l.id, Array.isArray(r.data) ? r.data : []])
            .catch(() => [l.id, null]),
        ),
      );
      setLojas(ativas);
      setEstoques(Object.fromEntries(respostas));
      setAtualizadoEm(new Date());
      const falhas = respostas.filter(([, itens]) => itens === null).length;
      if (falhas) setErro(`Não foi possível carregar o estoque de ${falhas} loja(s).`);
    } catch (e) {
      setErro(e.response?.data?.error || "Erro ao carregar o estoque.");
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregar();
    api
      .get("/produtos")
      .then((r) => setCatalogo(Array.isArray(r.data) ? r.data : []))
      .catch(() => setCatalogo([]));
  }, []);

  // Depois de enviar/tirar: recarrega só a loja mexida, sem piscar a tela
  const aoSalvarAjuste = async (idLoja, mensagem) => {
    setAjuste(null);
    setErro("");
    setSucesso(mensagem);
    try {
      const { data } = await api.get(`/estoque-lojas/${idLoja}`);
      setEstoques((antes) => ({ ...antes, [idLoja]: Array.isArray(data) ? data : [] }));
      setAtualizadoEm(new Date());
    } catch {
      setErro("O lançamento foi salvo, mas a lista não atualizou. Clique em Atualizar.");
    }
  };

  // Uma linha por produto, com a quantidade de cada loja
  const produtos = useMemo(() => {
    const mapa = new Map();
    for (const loja of lojas) {
      for (const item of estoques[loja.id] || []) {
        if (item.ativo === false || !item.produto) continue;
        const id = item.produto.id;
        if (!mapa.has(id)) mapa.set(id, { produto: item.produto, porLoja: {} });
        const quantidade = Number(item.quantidade || 0);
        const minimo = minimoDe(item);
        mapa.get(id).porLoja[loja.id] = { quantidade, minimo, situacao: situacaoDe(quantidade, minimo) };
      }
    }
    return [...mapa.values()].sort((a, b) => a.produto.nome.localeCompare(b.produto.nome, "pt-BR"));
  }, [lojas, estoques]);

  const lojasVisiveis = lojaId ? lojas.filter((l) => String(l.id) === String(lojaId)) : lojas;

  const resumo = useMemo(() => {
    let unidades = 0;
    let zerados = 0;
    let baixos = 0;
    for (const p of produtos) {
      for (const l of lojasVisiveis) {
        const c = p.porLoja[l.id];
        if (!c) continue;
        unidades += c.quantidade;
        if (c.situacao === "zerado") zerados += 1;
        if (c.situacao === "baixo") baixos += 1;
      }
    }
    return { unidades, zerados, baixos };
  }, [produtos, lojasVisiveis]);

  const linhas = useMemo(() => {
    const termo = normalizar(busca);
    return produtos.filter((p) => {
      if (termo && !normalizar(`${p.produto.nome} ${p.produto.codigo || ""}`).includes(termo)) return false;
      const celulas = lojasVisiveis.map((l) => p.porLoja[l.id]).filter(Boolean);
      if (celulas.length === 0) return false;
      if (filtro === "zerados") return celulas.some((c) => c.situacao === "zerado");
      if (filtro === "repor") return celulas.some((c) => c.situacao !== "ok");
      return true;
    });
  }, [produtos, lojasVisiveis, busca, filtro]);

  const umaLoja = lojasVisiveis.length === 1 ? lojasVisiveis[0] : null;

  // Produtos que a loja escolhida ainda não tem. Se o estoque dela não
  // carregou, não dá para saber: não oferece nenhum.
  const itensDaLoja = umaLoja ? estoques[umaLoja.id] : null;
  const foraDaLoja = itensDaLoja
    ? catalogo.filter((p) => !itensDaLoja.some((i) => i.produtoId === p.id))
    : [];

  const Card = ({ titulo, valor, detalhe, cor, ativo, aoClicar }) => (
    <button
      type="button"
      onClick={aoClicar}
      disabled={!aoClicar}
      className={`rounded-2xl border bg-white p-4 text-left shadow-sm transition ${
        ativo ? "border-amber-400 ring-2 ring-amber-200" : "border-gray-200"
      } ${aoClicar ? "hover:border-amber-300" : "cursor-default"}`}
    >
      <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">{titulo}</div>
      <div className={`mt-1 text-3xl font-extrabold tabular-nums ${cor}`}>{valor}</div>
      {detalhe && <div className="mt-0.5 text-xs text-gray-500">{detalhe}</div>}
    </button>
  );

  return (
    <div className="min-h-screen bg-background-light">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <PageHeader
          title="Estoque"
          subtitle="O que cada loja tem agora e o que precisa repor"
          icon="📦"
          action={
            <button type="button" onClick={carregar} disabled={carregando} className="btn-secondary px-4 py-2 text-sm">
              {carregando ? "Atualizando…" : "🔄 Atualizar"}
            </button>
          }
        />

        {erro && <AlertBox type="error" message={erro} onClose={() => setErro("")} />}
        {sucesso && <AlertBox type="success" message={sucesso} onClose={() => setSucesso("")} />}

        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card
            titulo="Zerados"
            valor={carregando ? "…" : resumo.zerados}
            detalhe="produto × loja sem nada"
            cor="text-red-600"
            ativo={filtro === "zerados"}
            aoClicar={() => setFiltro(filtro === "zerados" ? "todos" : "zerados")}
          />
          <Card
            titulo="Abaixo do mínimo"
            valor={carregando ? "…" : resumo.baixos}
            detalhe="clique para ver o que repor"
            cor="text-amber-600"
            ativo={filtro === "repor"}
            aoClicar={() => setFiltro(filtro === "repor" ? "todos" : "repor")}
          />
          <Card
            titulo="Unidades"
            valor={carregando ? "…" : resumo.unidades.toLocaleString("pt-BR")}
            detalhe={lojaId ? "nesta loja" : "somando as lojas"}
            cor="text-gray-900"
          />
          <Card
            titulo="Lojas"
            valor={carregando ? "…" : lojasVisiveis.length}
            detalhe={atualizadoEm ? `atualizado às ${atualizadoEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}
            cor="text-gray-900"
          />
        </div>

        <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm md:flex-row md:items-center">
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="🔎 Buscar produto ou código"
            className="input-field md:flex-1"
          />
          <select value={lojaId} onChange={(e) => setLojaId(e.target.value)} className="input-field md:w-64">
            <option value="">Todas as lojas</option>
            {lojas.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nome}
              </option>
            ))}
          </select>
          <div className="flex rounded-xl bg-gray-100 p-1 text-sm font-semibold">
            {[
              ["todos", "Todos"],
              ["repor", "Repor"],
              ["zerados", "Zerados"],
            ].map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                onClick={() => setFiltro(valor)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  filtro === valor ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-800"
                }`}
              >
                {rotulo}
              </button>
            ))}
          </div>
        </div>

        {!carregando && umaLoja && foraDaLoja.length > 0 && (
          <div className="mb-4 flex justify-end">
            <button type="button" onClick={() => setAjuste({ tipo: "entrada" })} className="btn-secondary px-4 py-2 text-sm">
              ➕ Enviar produto que a loja não tem
            </button>
          </div>
        )}

        {carregando ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-white" />
            ))}
          </div>
        ) : linhas.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-gray-500">
            {filtro === "todos" && !busca ? "Nenhum produto no estoque das lojas." : "Nada com esses filtros. 🎉"}
          </div>
        ) : umaLoja ? (
          // Uma loja: lista com barra de nível
          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <div className="font-bold text-gray-900">🏪 {umaLoja.nome}</div>
              <Link to={`/lojas/${umaLoja.id}/editar`} className="text-sm font-semibold text-amber-700 hover:underline">
                Editar estoque →
              </Link>
            </div>
            <ul className="divide-y divide-gray-100">
              {linhas.map((p) => {
                const c = p.porLoja[umaLoja.id];
                return (
                  <li key={p.produto.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <span className="text-2xl" aria-hidden="true">
                      {p.produto.emoji || "🧸"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-gray-900">{p.produto.nome}</div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="w-40 max-w-full">
                          <Barra {...c} />
                        </div>
                        <span className="text-xs text-gray-500">{c.minimo > 0 ? `mín. ${c.minimo}` : "sem mínimo"}</span>
                      </div>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${ESTILO[c.situacao].chip}`}>
                      {ESTILO[c.situacao].rotulo}
                    </span>
                    <span className="w-14 text-right text-xl font-extrabold tabular-nums text-gray-900">{c.quantidade}</span>
                    <div className="flex w-full gap-2 sm:w-auto">
                      <button
                        type="button"
                        onClick={() => setAjuste({ tipo: "entrada", produto: p.produto, quantidadeAtual: c.quantidade })}
                        aria-label={`Enviar ${p.produto.nome}`}
                        className="btn-success flex-1 whitespace-nowrap px-3 py-2 text-sm sm:flex-none"
                      >
                        ＋ Enviar
                      </button>
                      <button
                        type="button"
                        onClick={() => setAjuste({ tipo: "saida", produto: p.produto, quantidadeAtual: c.quantidade })}
                        disabled={c.quantidade <= 0}
                        aria-label={`Tirar ${p.produto.nome}`}
                        className="btn-danger flex-1 whitespace-nowrap px-3 py-2 text-sm sm:flex-none"
                      >
                        － Tirar
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          // Todas as lojas: produto × loja
          <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="sticky left-0 z-10 bg-gray-50 px-4 py-3 text-left">Produto</th>
                  {lojasVisiveis.map((l) => (
                    <th key={l.id} className="min-w-[110px] px-3 py-3 text-center">
                      <button type="button" onClick={() => setLojaId(l.id)} className="hover:text-amber-700" title="Ver só esta loja">
                        {l.nome.replace(/^AgarraMais\s+(shopping\s+)?/i, "")}
                      </button>
                    </th>
                  ))}
                  <th className="px-3 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {linhas.map((p) => {
                  const total = lojasVisiveis.reduce((t, l) => t + (p.porLoja[l.id]?.quantidade || 0), 0);
                  return (
                    <tr key={p.produto.id} className="hover:bg-gray-50/60">
                      <td className="sticky left-0 z-10 bg-white px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span aria-hidden="true">{p.produto.emoji || "🧸"}</span>
                          <span className="font-semibold text-gray-900">{p.produto.nome}</span>
                        </div>
                      </td>
                      {lojasVisiveis.map((l) => {
                        const c = p.porLoja[l.id];
                        if (!c) {
                          return (
                            <td key={l.id} className="px-3 py-2.5 text-center text-gray-300">
                              —
                            </td>
                          );
                        }
                        return (
                          <td
                            key={l.id}
                            className={`px-3 py-2.5 text-center ${ESTILO[c.situacao].celula}`}
                            title={`${l.nome}: ${c.quantidade}${c.minimo > 0 ? ` (mínimo ${c.minimo})` : ""}`}
                          >
                            <div className="text-base font-bold tabular-nums">{c.quantidade}</div>
                            {c.minimo > 0 && <div className="text-[10px] opacity-70">mín. {c.minimo}</div>}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums text-gray-900">{total}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <p className="mt-3 text-xs text-gray-500">
          🔴 zerado · 🟡 no mínimo ou abaixo · o mínimo é o da loja ou, se não tiver, o do produto. Clique no nome da loja para ver só ela e enviar ou tirar produto.
        </p>
      </main>
      {ajuste && umaLoja && (
        <AjusteEstoqueModal
          {...ajuste}
          loja={umaLoja}
          opcoes={foraDaLoja}
          onClose={() => setAjuste(null)}
          onSalvo={(mensagem) => aoSalvarAjuste(umaLoja.id, mensagem)}
        />
      )}
      <Footer />
    </div>
  );
}

export default Estoque;
