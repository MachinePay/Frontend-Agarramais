import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../services/api";
import { Navbar } from "../components/Navbar";
import { PageHeader } from "../components/UIComponents";
import { diasDepoisDoMes, montarLoja } from "../utils/conferenciaDinheiro";
import { hojeBrasiliaData } from "../utils/dataBrasilia";

// Conferência do dinheiro registrado no fechamento com o que a trocadora
// (Blynk) contou. O fechamento cai no dia 3 ou 4, então um mês pode vir com
// dias a mais e o outro a menos: a tela diz em palavras quando isso se
// compensa e quando é diferença de verdade.

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const reais = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const comSinal = (v) => (Math.round(v) === 0 ? reais(0) : `${v > 0 ? "+" : "−"}${reais(Math.abs(v))}`);
const curto = (v) => (Math.round(v) === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.round(Math.abs(v)).toLocaleString("pt-BR")}`);
const dataBr = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "");
const p2 = (n) => String(n).padStart(2, "0");

const TOM = {
  ok: { chip: "bg-emerald-50 text-emerald-700 ring-emerald-200", cel: "bg-emerald-100 text-emerald-800", barra: "bg-emerald-400", texto: "text-emerald-700", icone: "✓" },
  compensa: { chip: "bg-sky-50 text-sky-700 ring-sky-200", cel: "bg-sky-100 text-sky-800", barra: "bg-sky-400", texto: "text-sky-700", icone: "⇄" },
  atencao: { chip: "bg-amber-50 text-amber-800 ring-amber-200", cel: "bg-amber-100 text-amber-900", barra: "bg-amber-400", texto: "text-amber-700", icone: "!" },
  erro: { chip: "bg-rose-50 text-rose-700 ring-rose-200", cel: "bg-rose-200 text-rose-900", barra: "bg-rose-500", texto: "text-rose-700", icone: "✕" },
};
const LEGENDA = [
  ["ok", "Bateu"],
  ["compensa", "Diferença que se compensa com o mês vizinho (fechamento no dia 3 ou 4)"],
  ["atencao", "Diferença pequena sem compensação"],
  ["erro", "Diferença grande ou algo não lançado"],
];

function Chip({ tom, children }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${TOM[tom].chip}`}>
      <span aria-hidden="true">{TOM[tom].icone}</span>
      {children}
    </span>
  );
}

export function ConferenciaDinheiro() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [lojaId, setLojaId] = useState(null);
  const [aberto, setAberto] = useState(null); // mês expandido no detalhe

  const hoje = hojeBrasiliaData();
  const ano = hoje.getFullYear();
  const mesAtual = hoje.getMonth() + 1;

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const [painel, registros] = await Promise.all([
        api.get("/blynk/painel", {
          params: { semLojasTeste: true, inicio: `${ano}-${p2(mesAtual)}-01`, fim: `${ano}-${p2(mesAtual)}-${p2(hoje.getDate())}` },
        }),
        api.get("/registro-dinheiro", { params: { semLojasTeste: true, fimAPartirDe: `${ano - 1}-12-01` } }),
      ]);
      setDados({ trocadoras: painel.data?.trocadoras || [], registros: registros.data || [] });
    } catch (e) {
      setErro(e?.response?.data?.error || "Erro ao carregar a conferência.");
    } finally {
      setCarregando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const lojas = useMemo(() => {
    if (!dados) return [];
    return dados.trocadoras
      .map((t) => montarLoja(t, dados.registros.filter((r) => r.lojaId === t.id && r.registrarTotalLoja), ano, mesAtual))
      .sort((a, b) => b.problemas - a.problemas || a.acumulado - b.acumulado || a.nome.localeCompare(b.nome));
  }, [dados, ano, mesAtual]);

  const loja = lojas.find((l) => l.id === lojaId) || lojas[0] || null;
  const mesesFechados = [...new Set(lojas.flatMap((l) => l.meses.filter((m) => !m.aberto).map((m) => m.mes)))].sort((a, b) => a - b);
  const total = {
    registrado: lojas.reduce((s, l) => s + l.registradoAno, 0),
    blynk: lojas.reduce((s, l) => s + l.blynkAno, 0),
    acumulado: lojas.reduce((s, l) => s + l.acumulado, 0),
    problemas: lojas.reduce((s, l) => s + l.problemas, 0),
  };

  const escolher = (id, mes = null) => {
    setLojaId(id);
    setAberto(mes);
    setTimeout(() => document.getElementById(mes ? `mes-${mes}` : "detalhe-loja")?.scrollIntoView({ behavior: "smooth", block: mes ? "center" : "start" }), 50);
  };

  return (
    <div className="min-h-screen bg-background-light">
      <Navbar />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <PageHeader
          title="Conferência de dinheiro"
          subtitle={`O dinheiro que registramos no fechamento bate com o que a trocadora contou? (${ano})`}
          icon="🔎"
          action={
            <button type="button" onClick={carregar} disabled={carregando} className="btn-secondary disabled:opacity-50">
              {carregando ? "Carregando..." : "↻ Atualizar"}
            </button>
          }
        />

        <ComoLer />

        {erro && <p className="mb-4 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{erro}</p>}

        {carregando && !dados ? (
          <p className="py-10 text-center text-sm text-gray-500">Lendo as trocadoras e os registros...</p>
        ) : dados && !lojas.length ? (
          <p className="py-10 text-center text-sm text-gray-500">Nenhuma loja tem trocadora do Blynk ligada.</p>
        ) : (
          dados && (
            <div className="space-y-6">
              {/* Resumo do ano */}
              <div className="grid gap-3 md:grid-cols-3">
                <Cartao titulo="Registrado × trocadora no ano">
                  <p className="text-lg font-black text-gray-900">
                    {reais(total.registrado)} <span className="text-sm font-semibold text-gray-400">de</span> {reais(total.blynk)}
                  </p>
                  <p className="text-xs text-gray-500">dinheiro dos meses já fechados, todas as lojas</p>
                </Cartao>
                <Cartao titulo="Diferença no ano">
                  <p className={`text-2xl font-black ${total.acumulado < 0 ? "text-rose-700" : "text-gray-900"}`}>{comSinal(total.acumulado)}</p>
                  <p className="text-xs text-gray-500">
                    {Math.round(total.acumulado) === 0
                      ? "registrado igual à trocadora"
                      : total.acumulado < 0
                        ? "registramos menos dinheiro do que a trocadora contou"
                        : "registramos mais dinheiro do que a trocadora contou"}
                  </p>
                </Cartao>
                <Cartao titulo="Meses para conferir">
                  <p className={`text-2xl font-black ${total.problemas ? "text-rose-700" : "text-emerald-700"}`}>{total.problemas}</p>
                  <p className="text-xs text-gray-500">
                    {total.problemas ? "algo não lançado, cartão/pix diferente ou diferença grande sem compensação" : "nenhum mês com problema"}
                  </p>
                </Cartao>
              </div>

              {/* Visão geral: loja × mês */}
              <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                <div className="flex flex-wrap items-end justify-between gap-2 border-b border-gray-100 px-4 py-3">
                  <div>
                    <h2 className="font-black text-gray-900">Visão geral</h2>
                    <p className="text-xs text-gray-500">Diferença de dinheiro em cada mês (registrado − trocadora). Clique numa loja ou num mês para ver o detalhe.</p>
                  </div>
                  <Legenda />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-2 text-left">Loja</th>
                        {mesesFechados.map((m) => (
                          <th key={m} className="px-1 py-2 text-center">
                            {MESES[m - 1]}
                          </th>
                        ))}
                        <th className="px-4 py-2 text-right">No ano</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lojas.map((l) => (
                        <tr key={l.id} className={`border-t border-gray-100 ${loja?.id === l.id ? "bg-gray-50" : ""}`}>
                          <td className="px-4 py-2">
                            <button type="button" onClick={() => escolher(l.id)} className="text-left">
                              <span className="block font-bold text-gray-900 hover:underline">{l.nome.replace(/^AgarraMais (shopping )?/i, "")}</span>
                              <Chip tom={l.tom}>{l.resumo}</Chip>
                            </button>
                          </td>
                          {mesesFechados.map((m) => {
                            const linha = l.meses.find((x) => x.mes === m && !x.aberto);
                            if (!linha) return <td key={m} className="px-1 py-2 text-center text-gray-300">·</td>;
                            return (
                              <td key={m} className="px-1 py-2">
                                <button
                                  type="button"
                                  onClick={() => escolher(l.id, m)}
                                  title={`${MESES_LONGOS[m - 1]}: ${linha.titulo}`}
                                  className={`w-full min-w-[3.25rem] rounded-lg px-1 py-1.5 text-center text-xs font-bold tabular-nums hover:ring-2 hover:ring-gray-300 ${TOM[linha.tom].cel}`}
                                >
                                  {linha.semRegistro || linha.semDinheiro ? "falta" : Math.abs(linha.difCartao) >= 1 ? "cartão" : curto(linha.dif)}
                                </button>
                              </td>
                            );
                          })}
                          <td className={`px-4 py-2 text-right font-black tabular-nums ${TOM[l.tom].texto}`}>{comSinal(l.acumulado)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {loja && <DetalheLoja key={loja.id} loja={loja} ano={ano} aberto={aberto} setAberto={setAberto} />}

              <p className="text-xs text-gray-400">
                Só aparecem lojas com trocadora ligada ao Blynk. A trocadora guarda os meses do ano atual. O mês em andamento entra na conta depois do
                fechamento.
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
}

function Cartao({ titulo, children }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="mb-1 text-xs font-semibold uppercase text-gray-500">{titulo}</p>
      {children}
    </div>
  );
}

function Legenda() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600">
      {[
        ["ok", "bateu"],
        ["compensa", "compensa no mês vizinho"],
        ["atencao", "diferença pequena"],
        ["erro", "conferir"],
      ].map(([tom, texto]) => (
        <span key={tom} className="inline-flex items-center gap-1">
          <span className={`inline-block h-3 w-3 rounded ${TOM[tom].barra}`} />
          {texto}
        </span>
      ))}
    </div>
  );
}

function ComoLer() {
  return (
    <details className="group mb-6 rounded-2xl border border-gray-200 bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-bold text-gray-800">
        <span>📖 Como ler esta página</span>
        <span className="text-gray-400 transition group-open:rotate-180">▾</span>
      </summary>
      <div className="grid gap-4 border-t border-gray-100 px-4 py-4 text-sm text-gray-600 md:grid-cols-2">
        <dl className="space-y-2">
          <div>
            <dt className="font-bold text-gray-900">Registrado</dt>
            <dd>O dinheiro lançado em Registrar Dinheiro como total da loja no fechamento do mês.</dd>
          </div>
          <div>
            <dt className="font-bold text-gray-900">Trocadora</dt>
            <dd>O dinheiro que a trocadora de fichas (Blynk) contou no mês, do dia 1 ao último dia.</dd>
          </div>
          <div>
            <dt className="font-bold text-gray-900">Diferença</dt>
            <dd>
              Registrado − trocadora. <b>+</b> registramos a mais, <b>−</b> registramos a menos.
            </dd>
          </div>
          <div>
            <dt className="font-bold text-gray-900">Acumulado</dt>
            <dd>A soma das diferenças desde janeiro. É o que mostra se no fim a conta fecha.</dd>
          </div>
        </dl>
        <div className="space-y-3">
          <p>
            <b className="text-gray-900">Por que um mês vem a mais e o outro a menos?</b> O dinheiro não é pego no dia 30: quando é pego no dia 3 ou 4,
            aquele fechamento leva alguns dias do mês seguinte, e o mês seguinte vem com esses dias a menos. Quando isso acontece a tela marca em azul
            (⇄): somando os dois meses, bate.
          </p>
          <ul className="space-y-1">
            {LEGENDA.map(([tom, texto]) => (
              <li key={tom} className="flex items-start gap-2">
                <span className={`mt-1 inline-block h-3 w-3 shrink-0 rounded ${TOM[tom].barra}`} />
                {texto}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </details>
  );
}

function DetalheLoja({ loja, ano, aberto, setAberto }) {
  const fechados = loja.meses.filter((m) => !m.aberto);
  const maior = Math.max(1, ...fechados.map((m) => Math.abs(m.dif)));

  return (
    <section id="detalhe-loja" className="scroll-mt-4 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-4">
        <div>
          <h2 className="text-lg font-black text-gray-900">{loja.nome}</h2>
          <Chip tom={loja.tom}>{loja.resumo}</Chip>
        </div>
        <div className="flex gap-6 text-right text-sm">
          <div>
            <p className="text-xs text-gray-500">Registrado no ano</p>
            <p className="font-black text-gray-900">{reais(loja.registradoAno)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500">Trocadora no ano</p>
            <p className="font-black text-gray-900">{reais(loja.blynkAno)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500">Diferença</p>
            <p className={`font-black ${TOM[loja.tom].texto}`}>{comSinal(loja.acumulado)}</p>
          </div>
        </div>
      </div>
      {loja.erro && <p className="px-4 py-2 text-sm text-rose-600">{loja.erro}</p>}

      {/* Gráfico das diferenças: acima da linha registramos a mais, abaixo a menos */}
      {fechados.length > 0 && (
        <div className="border-b border-gray-100 px-4 py-4">
          <p className="mb-2 text-xs text-gray-500">Diferença de cada mês · acima da linha: registrado a mais · abaixo: a menos · clique para abrir o mês</p>
          <div className="flex items-stretch gap-1.5">
            {fechados.map((m) => {
              const altura = `${Math.max(4, (Math.abs(m.dif) / maior) * 100)}%`;
              return (
                <button
                  key={m.mes}
                  type="button"
                  onClick={() => setAberto(aberto === m.mes ? null : m.mes)}
                  title={`${MESES_LONGOS[m.mes - 1]}: ${comSinal(m.dif)} · ${m.titulo}`}
                  className={`flex min-w-0 flex-1 flex-col items-center rounded-lg px-0.5 ${aberto === m.mes ? "bg-gray-100" : "hover:bg-gray-50"}`}
                >
                  <span className="flex h-14 w-full items-end justify-center">
                    {m.dif > 0 && <span className={`w-3/5 rounded-t ${TOM[m.tom].barra}`} style={{ height: altura }} />}
                  </span>
                  <span className="h-px w-full bg-gray-300" />
                  <span className="flex h-14 w-full items-start justify-center">
                    {m.dif <= 0 && <span className={`w-3/5 rounded-b ${TOM[m.tom].barra}`} style={{ height: altura }} />}
                  </span>
                  <span className="mt-1 text-[11px] font-semibold text-gray-500">{MESES[m.mes - 1]}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs uppercase text-gray-500">
            <tr>
              <th className="px-4 py-2 text-left">Mês</th>
              <th className="px-3 py-2 text-right">Registrado</th>
              <th className="px-3 py-2 text-right">Trocadora</th>
              <th className="px-3 py-2 text-right">Diferença</th>
              <th className="px-3 py-2 text-left">O que aconteceu</th>
              <th className="w-8 px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {loja.meses.map((m) =>
              m.aberto ? (
                <tr key={m.mes} className="border-t border-gray-100 text-gray-400">
                  <td className="px-4 py-2.5 font-semibold capitalize">{MESES_LONGOS[m.mes - 1]}</td>
                  <td className="px-3 py-2.5 text-right">{m.semRegistro ? "—" : reais(m.dinheiro)}</td>
                  <td className="px-3 py-2.5 text-right">{reais(m.blynkDinheiro)}</td>
                  <td className="px-3 py-2.5 text-right">—</td>
                  <td colSpan={2} className="px-3 py-2.5 text-xs">
                    Mês em andamento: entra na conta depois do fechamento.
                  </td>
                </tr>
              ) : (
                <LinhaMes key={m.mes} m={m} ano={ano} aberto={aberto === m.mes} alternar={() => setAberto(aberto === m.mes ? null : m.mes)} />
              ),
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function LinhaMes({ m, ano, aberto, alternar }) {
  const dias = diasDepoisDoMes(m, ano);
  return (
    <>
      <tr id={`mes-${m.mes}`} onClick={alternar} className={`cursor-pointer border-t border-gray-100 ${aberto ? "bg-gray-50" : "hover:bg-gray-50"}`}>
        <td className="px-4 py-2.5 font-semibold capitalize text-gray-900">{MESES_LONGOS[m.mes - 1]}</td>
        <td className="px-3 py-2.5 text-right tabular-nums">
          {m.semRegistro || m.semDinheiro ? <span className="font-bold text-rose-700">não lançado</span> : reais(m.dinheiro)}
        </td>
        <td className="px-3 py-2.5 text-right tabular-nums">{reais(m.blynkDinheiro)}</td>
        <td className={`px-3 py-2.5 text-right font-bold tabular-nums ${TOM[m.tom].texto}`}>{comSinal(m.dif)}</td>
        <td className="px-3 py-2.5">
          <Chip tom={m.tom}>{m.titulo}</Chip>
        </td>
        <td className="px-2 py-2.5 text-gray-400">{aberto ? "▴" : "▾"}</td>
      </tr>
      {aberto && (
        <tr className="bg-gray-50">
          <td colSpan={6} className="px-4 pb-4 pt-1">
            <p className="mb-3 text-sm text-gray-700">{m.explicacao}</p>
            <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <Detalhe titulo="Somando com o mês anterior" valor={m.comAnterior == null ? "—" : comSinal(m.comAnterior)}>
                {m.comAnterior == null ? "primeiro mês do ano" : "perto de zero = um mês compensou o outro"}
              </Detalhe>
              <Detalhe titulo="Acumulado até aqui" valor={comSinal(m.acumulado)}>
                soma das diferenças desde janeiro
              </Detalhe>
              <Detalhe titulo="Cartão/pix" valor={Math.abs(m.difCartao) < 1 ? "✓ bate" : comSinal(m.difCartao)}>
                registrado {reais(m.cartaoPix)} · trocadora {reais(m.blynkCartaoPix)}
              </Detalhe>
              <Detalhe titulo="Fechamento lançado em" valor={m.lancadoEm ? dataBr(m.lancadoEm) : "—"}>
                {dias == null ? "sem registro" : dias > 0 ? `${dias} dia${dias > 1 ? "s" : ""} depois do fim do mês` : "antes do fim do mês"}
              </Detalhe>
            </div>
            {m.avisos?.map((a) => (
              <p key={a} className="mt-2 text-sm font-semibold text-rose-700">
                ⚠️ {a}
              </p>
            ))}
          </td>
        </tr>
      )}
    </>
  );
}

function Detalhe({ titulo, valor, children }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3">
      <p className="text-xs font-semibold uppercase text-gray-500">{titulo}</p>
      <p className="font-black text-gray-900">{valor}</p>
      <p className="text-xs text-gray-500">{children}</p>
    </div>
  );
}
