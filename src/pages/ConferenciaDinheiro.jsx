import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../services/api";
import { Navbar } from "../components/Navbar";
import { PageHeader } from "../components/UIComponents";
import { montarLoja, situacao } from "../utils/conferenciaDinheiro";

// Conferência do dinheiro registrado com a trocadora (Blynk), mês a mês.
// O fechamento cai no dia 3 ou 4, então um mês pode vir com dinheiro a mais
// (dias do mês seguinte) e o outro a menos: a coluna "com o mês anterior" e
// o acumulado mostram se no fim a conta fecha.

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const reais = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const comSinal = (v) => (Math.round(v) === 0 ? reais(0) : `${v > 0 ? "+" : "−"}${reais(Math.abs(v))}`);
const dataBr = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "");
const p2 = (n) => String(n).padStart(2, "0");

const COR = {
  ok: "text-emerald-700",
  atencao: "text-amber-700",
  erro: "text-rose-700 font-bold",
};

export function ConferenciaDinheiro() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);

  const hoje = new Date();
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
      .map((t) =>
        montarLoja(
          t,
          dados.registros.filter((r) => r.lojaId === t.id && r.registrarTotalLoja),
          ano,
          mesAtual,
        ),
      )
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [dados, ano, mesAtual]);

  const totalAcumulado = lojas.reduce((s, l) => s + l.acumulado, 0);
  const totalBlynk = lojas.reduce((s, l) => s + l.blynkAno, 0);

  return (
    <div className="min-h-screen bg-background-light">
      <Navbar />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <PageHeader
          title="Conferência de dinheiro"
          subtitle={`Dinheiro registrado no fechamento × o que a trocadora (Blynk) contou, em ${ano}`}
          icon="🔎"
          action={
            <button type="button" onClick={carregar} disabled={carregando} className="btn-secondary disabled:opacity-50">
              {carregando ? "Carregando..." : "↻ Atualizar"}
            </button>
          }
        />

        <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-600 shadow-sm">
          O fechamento não cai no dia 30: quando o dinheiro é pego no dia 3 ou 4, aquele mês vem com alguns dias a mais e o seguinte com alguns a
          menos. Por isso olhe a coluna <b>com o mês anterior</b> e o <b>acumulado</b>: se a diferença de um mês volta no outro, a conta está
          fechando. Diferença que só cresce é dinheiro faltando (ou sobrando) de verdade.
        </div>

        {erro && <p className="mb-4 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{erro}</p>}

        {carregando && !dados ? (
          <p className="text-sm text-gray-500">Lendo as trocadoras e os registros...</p>
        ) : (
          dados && (
            <div className="space-y-6">
              <div className="grid gap-3 sm:grid-cols-3">
                <Resumo titulo="Dinheiro no Blynk (meses fechados)" valor={reais(totalBlynk)} />
                <Resumo
                  titulo="Diferença acumulada no ano"
                  valor={comSinal(totalAcumulado)}
                  cor={COR[situacao(totalAcumulado, totalBlynk)]}
                  detalhe={totalAcumulado >= 0 ? "registrado a mais que o Blynk" : "registrado a menos que o Blynk"}
                />
                <Resumo
                  titulo="Pontos para conferir"
                  valor={String(lojas.reduce((s, l) => s + l.problemas, 0))}
                  detalhe="mês sem registro, dinheiro não lançado ou cartão/pix diferente"
                />
              </div>

              {!lojas.length && <p className="text-sm text-gray-500">Nenhuma loja tem trocadora do Blynk ligada.</p>}
              {lojas.map((l) => (
                <TabelaLoja key={l.id} loja={l} />
              ))}
              <p className="text-xs text-gray-400">
                Só aparecem lojas com trocadora ligada ao Blynk. Registrado = o que foi lançado em Registrar Dinheiro como total da loja no mês. A
                trocadora guarda os meses do ano atual.
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
}

function Resumo({ titulo, valor, detalhe, cor = "text-gray-900" }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase text-gray-500">{titulo}</p>
      <p className={`mt-1 text-2xl font-black ${cor}`}>{valor}</p>
      {detalhe && <p className="text-xs text-gray-500">{detalhe}</p>}
    </div>
  );
}

function TabelaLoja({ loja }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
        <h3 className="font-black text-gray-900">{loja.nome}</h3>
        <span className="text-sm">
          Acumulado no ano: <b className={COR[situacao(loja.acumulado, loja.blynkAno)]}>{comSinal(loja.acumulado)}</b>
        </span>
      </div>
      {loja.erro && <p className="px-4 py-2 text-sm text-rose-600">{loja.erro}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs uppercase text-gray-500">
            <tr>
              <th className="px-3 py-2 text-left">Mês</th>
              <th className="px-3 py-2 text-right">Dinheiro registrado</th>
              <th className="px-3 py-2 text-right">Dinheiro no Blynk</th>
              <th className="px-3 py-2 text-right">Diferença</th>
              <th className="px-3 py-2 text-right">Com o mês anterior</th>
              <th className="px-3 py-2 text-right">Acumulado</th>
              <th className="px-3 py-2 text-left">Cartão/pix</th>
              <th className="px-3 py-2 text-left">Lançado em</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loja.meses.map((l) =>
              l.aberto ? (
                <tr key={l.mes} className="text-gray-400">
                  <td className="px-3 py-2 font-semibold">{MESES[l.mes - 1]}</td>
                  <td className="px-3 py-2 text-right">{l.semRegistro ? "—" : reais(l.dinheiro)}</td>
                  <td className="px-3 py-2 text-right">{reais(l.blynkDinheiro)}</td>
                  <td colSpan={5} className="px-3 py-2 text-xs">
                    mês em andamento: entra na conta depois do fechamento
                  </td>
                </tr>
              ) : (
                <tr key={l.mes}>
                  <td className="px-3 py-2 font-semibold">{MESES[l.mes - 1]}</td>
                  <td className="px-3 py-2 text-right">
                    {l.semRegistro ? (
                      <span className="font-bold text-rose-700">sem registro</span>
                    ) : l.semDinheiro ? (
                      <span className="font-bold text-rose-700">dinheiro não lançado</span>
                    ) : (
                      reais(l.dinheiro)
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">{reais(l.blynkDinheiro)}</td>
                  <td className={`px-3 py-2 text-right ${COR[situacao(l.dif, l.blynkDinheiro)]}`}>{comSinal(l.dif)}</td>
                  <td className={`px-3 py-2 text-right ${l.comAnterior == null ? "" : COR[situacao(l.comAnterior, l.baseComAnterior)]}`}>
                    {l.comAnterior == null ? "—" : comSinal(l.comAnterior)}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold">{comSinal(l.acumulado)}</td>
                  <td className="px-3 py-2">
                    {l.semRegistro ? (
                      "—"
                    ) : Math.abs(l.difCartao) < 1 ? (
                      <span className="text-emerald-700">✓ bate</span>
                    ) : (
                      <span className="text-rose-700" title={`Registrado ${reais(l.cartaoPix)} · Blynk ${reais(l.blynkCartaoPix)}`}>
                        ⚠️ {comSinal(l.difCartao)}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-gray-500">{dataBr(l.lancadoEm)}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
