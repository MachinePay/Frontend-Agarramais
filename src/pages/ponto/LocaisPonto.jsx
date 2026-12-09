import { useCallback, useEffect, useState } from "react";
import api from "../../services/api";
import { Modal } from "../../components/UIComponents";
import { formatarDistancia, linkDoMapa, mensagemDeErro, pegarLocalizacao } from "../../utils/ponto";

// Lê "lat, lng" ou um link completo do Google Maps (pino !3d…!4d…, ?q=lat,lng
// ou o centro @lat,lng). Link curto (maps.app.goo.gl) vai para o backend.
const lerCoordenadas = (textoColado) => {
  const texto = String(textoColado || "");
  const padroes = [
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
    /[?&](?:q|query|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/,
  ];
  for (const padrao of padroes) {
    const achou = texto.match(padrao);
    if (achou) return { latitude: Number(achou[1]), longitude: Number(achou[2]) };
  }
  return null;
};

const VAZIO = { nome: "", raioMetros: 150, latitude: null, longitude: null, colado: "" };

// Aba "Lojas": onde o ponto deve ser batido. Fora do raio, o funcionário
// escreve o motivo e a batida fica vermelha.
export function LocaisPonto() {
  const [locais, setLocais] = useState(null);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState(null); // null | { local } (local null = nova)

  const carregar = useCallback(
    () =>
      api
        .get("/ponto/admin/locais")
        .then(({ data }) => setLocais(data))
        .catch((e) => setErro(mensagemDeErro(e, "Erro ao carregar as lojas"))),
    [],
  );

  useEffect(() => {
    carregar();
  }, [carregar]);

  const abrir = (local) => setAberto({ local });

  const alternarAtivo = async (local) => {
    try {
      if (local.ativo) await api.delete(`/ponto/admin/locais/${local.id}`);
      else await api.put(`/ponto/admin/locais/${local.id}`, { ...local, ativo: true });
      carregar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Erro ao alterar a loja"));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-gray-600">
          O ponto é conferido com a loja mais próxima. Dentro do raio, tudo certo. Fora dele, o funcionário precisa escrever
          o motivo e a batida aparece <b className="text-rose-600">em vermelho</b> com a distância.
        </p>
        <button type="button" onClick={() => abrir(null)} className="btn-primary">
          + Nova loja
        </button>
      </div>

      {erro && <p className="rounded-xl bg-rose-50 p-4 text-rose-700">{erro}</p>}
      {!locais && !erro && <div className="h-32 animate-pulse rounded-2xl bg-white" />}

      {locais && locais.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-gray-300 bg-white p-10 text-center">
          <p className="text-4xl">📍</p>
          <p className="mt-2 font-bold text-gray-800">Nenhuma loja cadastrada</p>
          <p className="text-sm text-gray-500">Dica: abra esta tela no celular estando na loja e use “Usar minha localização”.</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(locais || []).map((local) => (
          <div key={local.id} className={`rounded-2xl border-2 bg-white p-5 shadow-sm ${local.ativo ? "border-emerald-200" : "border-gray-200 opacity-60"}`}>
            <div className="flex items-start justify-between">
              <p className="text-lg font-black text-gray-900">🏪 {local.nome}</p>
              {!local.ativo && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-500">Desativada</span>}
            </div>
            <p className="mt-1 text-sm text-gray-600">Raio de {formatarDistancia(local.raioMetros)}</p>
            <a href={linkDoMapa(local.latitude, local.longitude)} target="_blank" rel="noreferrer" className="text-sm font-semibold text-amber-600 hover:underline">
              Ver no mapa ↗
            </a>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => abrir(local)} className="btn-outline flex-1 text-sm">
                Editar
              </button>
              <button type="button" onClick={() => alternarAtivo(local)} className="flex-1 rounded-lg border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50">
                {local.ativo ? "Desativar" : "Reativar"}
              </button>
            </div>
          </div>
        ))}
      </div>

      {aberto && (
        <FormularioLoja
          local={aberto.local}
          aoFechar={() => setAberto(null)}
          aoSalvar={() => {
            setAberto(null);
            carregar();
          }}
        />
      )}
    </div>
  );
}

// Formulário da loja com estado próprio: digitar aqui só redesenha o
// formulário, não a aba inteira com a lista de lojas.
function FormularioLoja({ local, aoFechar, aoSalvar }) {
  const [editando, setEditando] = useState(() => (local ? { ...VAZIO, ...local, colado: "" } : { ...VAZIO }));
  const [salvando, setSalvando] = useState(false);
  const [buscandoLocal, setBuscandoLocal] = useState(false);
  const [erroForm, setErroForm] = useState("");

  const usarMinhaLocalizacao = async () => {
    setBuscandoLocal(true);
    setErroForm("");
    try {
      const posicao = await pegarLocalizacao();
      setEditando((atual) => ({ ...atual, latitude: posicao.latitude, longitude: posicao.longitude, precisao: posicao.precisao, erroLink: "" }));
    } catch (e) {
      setErroForm(e.message);
    } finally {
      setBuscandoLocal(false);
    }
  };

  const colar = (valor) => {
    const coords = lerCoordenadas(valor);
    setEditando((atual) => ({ ...atual, colado: valor, erroLink: "", lendoLink: false, ...(coords || {}) }));
    if (coords || !/^https?:\/\//i.test(valor.trim())) return;
    // Link curto do Maps: o backend segue o link e devolve as coordenadas
    setEditando((atual) => ({ ...atual, lendoLink: true }));
    api
      .get("/ponto/admin/resolver-link", { params: { url: valor.trim() } })
      .then(({ data }) =>
        setEditando((atual) =>
          atual?.colado === valor ? { ...atual, lendoLink: false, latitude: data.latitude, longitude: data.longitude, precisao: null } : atual,
        ),
      )
      .catch((e) =>
        setEditando((atual) =>
          atual?.colado === valor ? { ...atual, lendoLink: false, erroLink: mensagemDeErro(e, "Não achei as coordenadas nesse link.") } : atual,
        ),
      );
  };

  const salvar = async () => {
    setErroForm("");
    if (!editando.nome.trim()) return setErroForm("Dê um nome para a loja.");
    if (editando.latitude === null) return setErroForm("Marque onde fica a loja: use sua localização ou cole o link do Google Maps.");
    setSalvando(true);
    try {
      const corpo = {
        nome: editando.nome,
        latitude: editando.latitude,
        longitude: editando.longitude,
        raioMetros: Number(editando.raioMetros),
        ativo: editando.ativo !== false,
      };
      if (editando.id) await api.put(`/ponto/admin/locais/${editando.id}`, corpo);
      else await api.post("/ponto/admin/locais", corpo);
      aoSalvar();
    } catch (e) {
      setErroForm(mensagemDeErro(e, "Erro ao salvar"));
      setSalvando(false);
    }
  };

  return (
    <Modal isOpen onClose={() => !salvando && aoFechar()} title={editando.id ? "Editar loja" : "Nova loja"} size="sm">
          <div className="space-y-4 text-left">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">Nome *</span>
              <input
                type="text"
                value={editando.nome}
                onChange={(e) => setEditando((atual) => ({ ...atual, nome: e.target.value }))}
                autoComplete="off"
                placeholder="Ex.: Girakids Shopping Center"
                className="input-field"
              />
            </label>

            <div>
              <span className="mb-1 block text-sm font-medium text-gray-700">Onde fica *</span>
              <button
                type="button"
                onClick={usarMinhaLocalizacao}
                disabled={buscandoLocal}
                className="w-full rounded-xl bg-sky-500 px-4 py-3 font-bold text-white hover:bg-sky-600 disabled:opacity-60"
              >
                {buscandoLocal ? "Procurando..." : "📍 Usar minha localização atual"}
              </button>
              <p className="my-2 text-center text-xs text-gray-400">ou cole o link do Google Maps / “latitude, longitude”</p>
              <input
                type="text"
                value={editando.colado}
                onChange={(e) => colar(e.target.value)}
                autoComplete="off"
                placeholder="https://maps.app.goo.gl/... ou -23.55, -46.63"
                className="input-field"
              />
              {editando.lendoLink ? (
                <p className="mt-2 text-sm text-gray-500">🔎 Lendo o link do Maps...</p>
              ) : editando.erroLink ? (
                <p className="mt-2 text-sm text-rose-600">{editando.erroLink}</p>
              ) : editando.latitude !== null ? (
                <p className="mt-2 text-sm text-emerald-700">
                  ✅ Marcado ({Number(editando.latitude).toFixed(5)}, {Number(editando.longitude).toFixed(5)})
                  {editando.precisao ? ` · precisão ${editando.precisao} m` : ""} ·{" "}
                  <a href={linkDoMapa(editando.latitude, editando.longitude)} target="_blank" rel="noreferrer" className="font-semibold underline">
                    conferir no mapa
                  </a>
                </p>
              ) : (
                editando.colado && <p className="mt-2 text-sm text-rose-600">Não achei as coordenadas nesse texto.</p>
              )}
            </div>

            <label className="block">
              <span className="mb-1 flex justify-between text-sm font-medium text-gray-700">
                <span>Raio aceito</span>
                <b>{formatarDistancia(Number(editando.raioMetros))}</b>
              </span>
              <input
                type="range"
                min={30}
                max={1000}
                step={10}
                value={editando.raioMetros}
                onChange={(e) => setEditando((atual) => ({ ...atual, raioMetros: e.target.value }))}
                className="w-full"
              />
              <span className="text-xs text-gray-500">
                Em shopping, 150–200 m costuma bastar (o GPS dentro do prédio erra um pouco).
              </span>
            </label>

            {erroForm && <p className="text-sm font-semibold text-rose-600">{erroForm}</p>}

            <div className="flex justify-end gap-2 border-t pt-4">
              <button type="button" onClick={aoFechar} disabled={salvando} className="btn-outline">
                Cancelar
              </button>
              <button type="button" onClick={salvar} disabled={salvando} className="btn-primary disabled:opacity-50">
                {salvando ? "Salvando..." : "Salvar"}
              </button>
            </div>
          </div>
    </Modal>
  );
}
