import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../services/api";
import {
  ORDEM_STATUS,
  STATUS_AGORA,
  TIPOS_BATIDA,
  comHoraDeChegada,
  formatarCronometro,
  formatarDistancia,
  temDistancia,
  formatarHora,
  formatarMinutos,
  mensagemDeErro,
  useRelogio,
} from "../../utils/ponto";

// Aba "Agora": um cartão por funcionário com a situação ao vivo. Problemas
// (atraso, almoço estourado, longe da loja, saída esquecida) ficam no topo.
export function PainelAgora({ aoAbrir, aoIrParaLocais }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState(null);
  const [semLocais, setSemLocais] = useState(false);
  const agora = useRelogio(dados);

  const carregar = useCallback(
    () =>
      api
        .get("/ponto/admin/agora")
        .then(({ data }) => {
          setDados(comHoraDeChegada(data));
          setErro("");
        })
        .catch((e) => setErro(mensagemDeErro(e, "Erro ao carregar o painel"))),
    [],
  );

  useEffect(() => {
    carregar();
    api
      .get("/ponto/admin/locais")
      .then(({ data }) => setSemLocais(!data.some((l) => l.ativo)))
      .catch(() => {});
    const timer = setInterval(carregar, 30000);
    return () => clearInterval(timer);
  }, [carregar]);

  const funcionarios = useMemo(
    () =>
      [...(dados?.funcionarios || [])].sort(
        (a, b) => ORDEM_STATUS.indexOf(a.status) - ORDEM_STATUS.indexOf(b.status) || a.usuario.nome.localeCompare(b.usuario.nome),
      ),
    [dados],
  );
  const contagem = useMemo(() => {
    const mapa = {};
    for (const f of funcionarios) mapa[f.status] = (mapa[f.status] || 0) + 1;
    return mapa;
  }, [funcionarios]);
  const comAlerta = funcionarios.filter((f) => f.alertas.length);
  const visiveis = filtro ? funcionarios.filter((f) => f.status === filtro) : funcionarios;

  if (erro && !dados) return <p className="rounded-xl bg-rose-50 p-4 text-rose-700">{erro}</p>;
  if (!dados) return <div className="h-40 animate-pulse rounded-2xl bg-white" />;

  if (!funcionarios.length) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-gray-300 bg-white p-10 text-center">
        <p className="text-4xl">👥</p>
        <p className="mt-2 text-lg font-bold text-gray-800">Nenhum funcionário bate ponto ainda</p>
        <p className="mt-1 text-sm text-gray-500">
          No cadastro do usuário, marque <b>Bate ponto</b> (ou use o perfil <b>Girakids</b> para quem só bate ponto) e defina as horas e os dias.
        </p>
        <Link to="/usuarios/novo" className="btn-primary mt-5 inline-block">
          + Novo funcionário
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {semLocais && (
        <button type="button" onClick={aoIrParaLocais} className="w-full rounded-xl border border-amber-300 bg-amber-50 p-3 text-left text-sm text-amber-800 hover:bg-amber-100">
          📍 Nenhuma loja cadastrada: as batidas não estão sendo conferidas pela distância. <b>Cadastrar lojas →</b>
        </button>
      )}

      {/* Contadores (clique para filtrar) */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setFiltro(null)}
          className={`rounded-full px-4 py-2 text-sm font-bold border ${!filtro ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-600 border-gray-200"}`}
        >
          Todos · {funcionarios.length}
        </button>
        {ORDEM_STATUS.filter((s) => contagem[s]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFiltro(filtro === s ? null : s)}
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold border ${
              filtro === s ? "bg-gray-900 text-white border-gray-900" : `bg-white border-gray-200 ${STATUS_AGORA[s].texto}`
            }`}
          >
            <span className={`h-2.5 w-2.5 rounded-full ${STATUS_AGORA[s].ponto}`} />
            {STATUS_AGORA[s].rotulo} · {contagem[s]}
          </button>
        ))}
        <span className="ml-auto self-center text-xs text-gray-400">Atualiza sozinho · {formatarHora(agora, { segundos: true })}</span>
      </div>

      {/* Problemas agora */}
      {comAlerta.length > 0 && !filtro && (
        <div className="rounded-2xl border-2 border-rose-200 bg-rose-50 p-4">
          <p className="mb-2 text-sm font-black uppercase tracking-wide text-rose-700">⚠️ Precisa de atenção</p>
          <ul className="space-y-1">
            {comAlerta.map((f) => (
              <li key={f.usuario.id}>
                <button type="button" onClick={() => aoAbrir(f.usuario.id)} className="text-left text-sm text-rose-800 hover:underline">
                  <b>{f.usuario.nome}</b>: {f.alertas.join(" · ")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {visiveis.map((f) => (
          <CartaoFuncionario key={f.usuario.id} item={f} agora={agora} agoraServidor={dados.agora} aoAbrir={() => aoAbrir(f.usuario.id)} />
        ))}
      </div>
    </div>
  );
}

function CartaoFuncionario({ item, agora, agoraServidor, aoAbrir }) {
  const estilo = STATUS_AGORA[item.status] || STATUS_AGORA.AGUARDANDO;
  const { usuario } = item;
  // Minutos que passaram desde a resposta do servidor (contadores andando)
  const minutosDesdeCarga = Math.max(0, (agora - new Date(agoraServidor).getTime()) / 60000);

  let principal = null;
  let detalhe = null;
  if (item.status === "ALMOCO" && item.almocoDesde) {
    const segundos = (agora - new Date(item.almocoDesde).getTime()) / 1000;
    const passou = segundos / 60 > (usuario.almocoMinutos ?? 60);
    principal = <span className={`tabular-nums ${passou ? "text-rose-600" : ""}`}>{formatarCronometro(segundos)}</span>;
    detalhe = `saiu ${formatarHora(item.almocoDesde)} · combinado ${formatarMinutos(usuario.almocoMinutos ?? 60)}`;
  } else if (item.status === "TRABALHANDO") {
    const trabalhado = item.trabalhadoMinutos + minutosDesdeCarga;
    const passou = trabalhado > (usuario.jornadaDiariaMinutos ?? 480);
    principal = <span className={passou ? "text-rose-600" : ""}>{formatarMinutos(trabalhado)}</span>;
    detalhe = `de ${formatarMinutos(usuario.jornadaDiariaMinutos ?? 480)} hoje · desde ${formatarHora(item.abertoDesde)}`;
  } else if (item.status === "ATRASADO") {
    principal = <span className="text-rose-600">{formatarMinutos(item.atrasoMinutos + minutosDesdeCarga)}</span>;
    detalhe = `de atraso · entrada às ${usuario.horarioEntrada}`;
  } else if (item.status === "ENCERROU") {
    principal = formatarMinutos(item.trabalhadoMinutos);
    detalhe = `trabalhadas · saiu ${formatarHora(item.ultima?.dataHora)}`;
  } else if (item.status === "PENDENTE") {
    detalhe = "A jornada ficou aberta. Abra para lançar a saída.";
  } else if (item.status === "AGUARDANDO") {
    detalhe = usuario.horarioEntrada ? `Entrada prevista às ${usuario.horarioEntrada}` : "Ainda não bateu hoje";
  } else if (item.status === "FERIAS") {
    detalhe = "De férias hoje";
  } else if (item.status === "FOLGA") {
    detalhe = "Dia de folga pela escala";
  }

  return (
    <button
      type="button"
      onClick={aoAbrir}
      className={`group flex flex-col rounded-2xl border-2 p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${estilo.fundo}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-lg font-black text-gray-900">{usuario.nome}</p>
          <p className={`flex items-center gap-1.5 text-sm font-bold ${estilo.texto}`}>
            <span className={`h-2 w-2 rounded-full ${estilo.ponto} ${["TRABALHANDO", "ALMOCO"].includes(item.status) ? "animate-pulse" : ""}`} />
            {estilo.icone} {estilo.rotulo}
          </p>
        </div>
        <span className="text-xs font-semibold text-gray-400 group-hover:text-gray-700">ver mês →</span>
      </div>

      {principal && <p className="mt-3 text-4xl font-black text-gray-900">{principal}</p>}
      {detalhe && <p className="mt-1 text-sm text-gray-600">{detalhe}</p>}

      {item.batidas.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {item.batidas.map((b) => (
            <span
              key={b.id}
              title={
                b.foraDoLocal
                  ? `Longe da loja: ${b.justificativa || "sem motivo"}`
                  : temDistancia(b)
                    ? `Na loja ${b.local?.nome || ""}`
                    : ""
              }
              className={`rounded-lg px-2 py-1 text-xs font-semibold ${
                b.foraDoLocal ? "bg-rose-600 text-white" : "bg-white/80 text-gray-700 border border-gray-200"
              }`}
            >
              {TIPOS_BATIDA[b.tipo]?.icone} {formatarHora(b.dataHora)}
              {temDistancia(b) && (
                <span className={b.foraDoLocal ? "" : "text-emerald-700"}> · 📍 {formatarDistancia(b.distanciaMetros)}</span>
              )}
            </span>
          ))}
        </div>
      )}

      {item.alertas.length > 0 && (
        <ul className="mt-3 space-y-0.5">
          {item.alertas.map((a) => (
            <li key={a} className="text-xs font-bold text-rose-600">
              ⚠️ {a}
            </li>
          ))}
        </ul>
      )}
    </button>
  );
}
