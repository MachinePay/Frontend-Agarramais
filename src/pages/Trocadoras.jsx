import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { Navbar } from "../components/Navbar";
import { Footer } from "../components/Footer";
import { PageHeader, AlertBox, Badge, Modal, ConfirmDialog } from "../components/UIComponents";
import { PageLoader, LoadingSpinner } from "../components/Loading";
import api from "../services/api";

// Trocadoras de ficha das lojas (Blynk): o mesmo que o app mostra, sem abrir o app.
// Estado (display "PRONTA: Aguardando Venda" = funcionando), últimas vendas
// (i > Fat > Últimas Vendas), reiniciar (cadeado + segura Reiniciar) e liberar fichas.

const formatarMoeda = (valor) =>
  Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const ALVOS = {
  maquina: "Máquina",
  hopper: "Hopper",
  noteiro: "Noteiro(s)",
};

const estadoBadge = (trocadora) => {
  if (!trocadora) return null;
  if (trocadora.status && trocadora.status !== "ONLINE") return <Badge variant="danger">Offline</Badge>;
  if (trocadora.carregando) return <Badge variant="info">Lendo...</Badge>;
  if (trocadora.lcd == null) return <Badge variant="warning">Sem leitura</Badge>;
  return /PRONTA/i.test(trocadora.lcd) ? (
    <Badge variant="success">Funcionando</Badge>
  ) : (
    <Badge variant="danger">Com problema</Badge>
  );
};

export function Trocadoras() {
  const [trocadoras, setTrocadoras] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null);
  const [selecionada, setSelecionada] = useState(null);
  const [detalhe, setDetalhe] = useState(null);
  const [lendoVendas, setLendoVendas] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [confirmarReinicio, setConfirmarReinicio] = useState(null);
  const [reiniciando, setReiniciando] = useState(null);
  const [liberarAberto, setLiberarAberto] = useState(false);
  const [liberando, setLiberando] = useState(false);
  // A tabela filtra com o valor "adiado": digitar no filtro não espera a tabela
  const filtroAdiado = useDeferredValue(filtro);

  // Lista de trocadoras + estado de cada uma (resumo da loja)
  const carregar = useCallback(async () => {
    try {
      setErro("");
      const { data } = await api.get("/blynk/dispositivos");
      const lista = (data || []).map((d) => ({ ...d, carregando: Boolean(d.loja) }));
      setTrocadoras(lista);
      setCarregando(false);
      await Promise.all(
        lista.map(async (d) => {
          if (!d.loja) return;
          try {
            const r = await api.get(`/blynk/lojas/${d.loja.id}/resumo`);
            const agora = r.data?.agora || {};
            setTrocadoras((atual) =>
              atual.map((t) =>
                t.id === d.id
                  ? {
                      ...t,
                      carregando: false,
                      lcd: agora.status ?? null,
                      hopper: agora.hopperNivelPercentual,
                      vendasDia: agora.dia?.total,
                      fichasDia: agora.dia?.fichasLiberadas,
                    }
                  : t,
              ),
            );
          } catch {
            setTrocadoras((atual) => atual.map((t) => (t.id === d.id ? { ...t, carregando: false } : t)));
          }
        }),
      );
    } catch (e) {
      setErro(e.response?.data?.error || "Não foi possível listar as trocadoras.");
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const abrir = async (trocadora) => {
    setSelecionada(trocadora);
    setDetalhe(null);
    setFiltro("");
    if (!trocadora.loja) return;
    try {
      setLendoVendas(true);
      const { data } = await api.get(`/blynk/lojas/${trocadora.loja.id}/ultimas-vendas`);
      setDetalhe(data);
    } catch (e) {
      setAviso({ type: "error", message: e.response?.data?.error || "Não consegui ler as vendas da trocadora." });
    } finally {
      setLendoVendas(false);
    }
  };

  const reiniciar = async (alvo) => {
    const t = selecionada;
    if (!t?.loja) return;
    try {
      setReiniciando(alvo);
      setAviso({ type: "info", message: `Reiniciando ${ALVOS[alvo]} da trocadora ${t.loja.nome}... leva uns 3 minutos.` });
      const { data } = await api.post(
        `/blynk/lojas/${t.loja.id}/reiniciar`,
        { alvo, motivo: "Tela Trocadoras" },
        { timeout: 6 * 60 * 1000 },
      );
      setAviso(
        data.voltouPronta
          ? { type: "success", message: `Trocadora ${t.loja.nome} reiniciada e funcionando ("${data.depois?.lcd}").` }
          : { type: "warning", message: `Reiniciei, mas ela não voltou para PRONTA (display: "${data.depois?.lcd || "?"}"). Precisa de alguém na loja.` },
      );
      await Promise.all([carregar(), abrir(t)]);
    } catch (e) {
      setAviso({ type: "error", message: e.response?.data?.error || "Não consegui reiniciar a trocadora." });
    } finally {
      setReiniciando(null);
    }
  };

  const liberar = async ({ quantidade, motivo }) => {
    const t = selecionada;
    const qtd = Number(quantidade);
    if (!t?.loja || !Number.isInteger(qtd) || qtd < 1) return;
    try {
      setLiberando(true);
      const { data } = await api.post(`/blynk/lojas/${t.loja.id}/liberar-fichas`, { quantidade: qtd, motivo }, { timeout: 2 * 60 * 1000 });
      setAviso({
        type: data.confirmado === false ? "warning" : "success",
        message:
          data.confirmado === false
            ? `Mandei ${qtd} ficha(s) para a trocadora ${t.loja.nome}, mas ela ainda não confirmou no contador. Confira na loja.`
            : `Liberei ${qtd} ficha(s) na trocadora ${t.loja.nome}.`,
      });
      setLiberarAberto(false);
      await abrir(t);
    } catch (err) {
      setAviso({ type: "error", message: err.response?.data?.error || "Não consegui liberar as fichas." });
    } finally {
      setLiberando(false);
    }
  };

  const vendasFiltradas = useMemo(() => {
    const f = filtroAdiado.trim().toLowerCase();
    return (detalhe?.vendas || [])
      .filter((v) => !f || [v.dia, v.hora, v.tipo, String(v.valor), v.final, v.linha].some((x) => String(x || "").toLowerCase().includes(f)))
      .reverse();
  }, [detalhe, filtroAdiado]);

  if (carregando) return <PageLoader />;

  return (
    <div className="min-h-screen bg-background-light bg-pattern teddy-pattern">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          title="Trocadoras"
          subtitle="Estado, últimas vendas, reiniciar e liberar fichas das trocadoras das lojas"
          icon="🪙"
          action={{ label: "Atualizar", onClick: carregar }}
        />

        {erro && <AlertBox type="error" message={erro} onClose={() => setErro("")} />}
        {aviso && (
          <div className="mb-6">
            <AlertBox type={aviso.type} message={aviso.message} onClose={() => setAviso(null)} />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
          {trocadoras.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => abrir(t)}
              className={`card-gradient text-left transition hover:shadow-lg ${selecionada?.id === t.id ? "ring-2 ring-amber-500" : ""}`}
            >
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">{t.loja?.nome || t.nome}</h3>
                  <p className="text-xs text-gray-500">{t.nome}</p>
                </div>
                {estadoBadge(t)}
              </div>
              <p className="text-sm text-gray-700 font-mono truncate">{t.lcd || (t.loja ? "—" : "Sem loja vinculada")}</p>
              {t.loja && !t.carregando && (
                <p className="text-xs text-gray-500 mt-2">
                  Hopper {t.hopper ?? "?"}% · Hoje {formatarMoeda(t.vendasDia)} · {t.fichasDia ?? 0} fichas
                </p>
              )}
            </button>
          ))}
        </div>

        {selecionada && (
          <div className="card-gradient">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-4">
              <div>
                <h2 className="text-xl font-bold text-gray-900">{selecionada.loja?.nome || selecionada.nome}</h2>
                {detalhe?.status && (
                  <p className="text-sm text-gray-600">
                    Display: <span className="font-mono">{detalhe.status.lcd || "—"}</span>
                  </p>
                )}
              </div>
              {selecionada.loja && (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(ALVOS).map(([alvo, nome]) => (
                    <button
                      key={alvo}
                      type="button"
                      className="btn-secondary"
                      disabled={Boolean(reiniciando)}
                      onClick={() => setConfirmarReinicio(alvo)}
                    >
                      {reiniciando === alvo ? "Reiniciando..." : `Reiniciar ${nome}`}
                    </button>
                  ))}
                  <button type="button" className="btn-primary" disabled={Boolean(reiniciando)} onClick={() => setLiberarAberto(true)}>
                    Liberar fichas
                  </button>
                </div>
              )}
            </div>

            {reiniciando && <LoadingSpinner message="Reiniciando a trocadora (uns 3 minutos)..." />}

            {!selecionada.loja && <p className="text-gray-600">Essa trocadora não está vinculada a nenhuma loja.</p>}

            {lendoVendas ? (
              <LoadingSpinner message="Lendo as últimas vendas na trocadora..." />
            ) : (
              detalhe && (
                <>
                  {detalhe.pacotes?.length > 0 && (
                    <p className="text-xs text-gray-500 mb-3">
                      Pacotes: {detalhe.pacotes.map((p) => `${formatarMoeda(p.preco)} = ${p.fichas} fichas`).join(" · ")}
                    </p>
                  )}
                  <div className="mb-3">
                    <input
                      className="input-field w-full md:w-80"
                      placeholder="Filtrar (valor, hora, final do cartão...)"
                      value={filtro}
                      onChange={(e) => setFiltro(e.target.value)}
                    />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead>
                        <tr className="text-left text-gray-600 border-b">
                          <th className="py-2 pr-4">Dia</th>
                          <th className="py-2 pr-4">Hora</th>
                          <th className="py-2 pr-4">Tipo</th>
                          <th className="py-2 pr-4">Valor</th>
                          <th className="py-2 pr-4">Cartão / Pix</th>
                          <th className="py-2 pr-4">Fichas</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vendasFiltradas.map((v) => (
                          <tr key={`${v.quando}-${v.valor}-${v.final}`} className="border-b last:border-0">
                            <td className="py-2 pr-4">{v.dia}</td>
                            <td className="py-2 pr-4 font-mono">{v.hora}</td>
                            <td className="py-2 pr-4">{v.tipo === "DEB" ? "Débito" : v.tipo === "CRE" ? "Crédito" : v.tipo}</td>
                            <td className="py-2 pr-4">{formatarMoeda(v.valor)}</td>
                            <td className="py-2 pr-4 font-mono">{v.meio === "cartao" ? `final ${v.final}` : `Pix ${v.final}`}</td>
                            <td className="py-2 pr-4">{v.fichas}</td>
                          </tr>
                        ))}
                        {vendasFiltradas.length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-4 text-center text-gray-500">
                              Nenhuma venda {filtro ? "com esse filtro" : "na lista da trocadora"}.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )
            )}
          </div>
        )}
      </main>

      <ConfirmDialog
        isOpen={Boolean(confirmarReinicio)}
        onClose={() => setConfirmarReinicio(null)}
        onConfirm={() => reiniciar(confirmarReinicio)}
        title="Reiniciar trocadora"
        message={`Reiniciar ${ALVOS[confirmarReinicio] || ""} da trocadora ${selecionada?.loja?.nome || ""}? Ela fica uns 3 minutos fora até voltar para PRONTA.`}
        confirmText="Reiniciar"
        type="danger"
      />

      {liberarAberto && (
        <LiberarFichasModal
          loja={selecionada?.loja?.nome}
          liberando={liberando}
          aoFechar={() => setLiberarAberto(false)}
          aoLiberar={liberar}
        />
      )}

      <Footer />
    </div>
  );
}

// Formulário com estado próprio: digitar a quantidade/motivo só redesenha
// o modal, não a tela inteira com as trocadoras e as vendas
function LiberarFichasModal({ loja, liberando, aoFechar, aoLiberar }) {
  const [quantidade, setQuantidade] = useState("");
  const [motivo, setMotivo] = useState("");

  const enviar = (e) => {
    e.preventDefault();
    aoLiberar({ quantidade, motivo });
  };

  return (
    <Modal isOpen onClose={aoFechar} title="Liberar fichas" size="sm">
      <form onSubmit={enviar} className="space-y-4">
        <p className="text-sm text-gray-600">Trocadora {loja}: as fichas saem na hora.</p>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Quantidade de fichas</label>
          <input
            type="number"
            min={1}
            max={66}
            required
            className="input-field w-full"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Motivo</label>
          <input
            className="input-field w-full"
            placeholder="Ex.: cliente pagou R$ 30 às 20:47 e as fichas não saíram"
            value={motivo}
            autoComplete="off"
            onChange={(e) => setMotivo(e.target.value)}
          />
        </div>
        <div className="flex gap-3 justify-end">
          <button type="button" className="btn-secondary" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={liberando}>
            {liberando ? "Liberando..." : "Liberar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
