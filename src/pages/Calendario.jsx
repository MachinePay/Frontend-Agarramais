import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import { Navbar } from "../components/Navbar";
import { PageHeader, Modal } from "../components/UIComponents";
import { TarefaForm } from "../components/tarefas/TarefaForm";
import { TarefaDetalhe, ChipStatus, AcoesTarefa } from "../components/tarefas/TarefaDetalhe";
import {
  CATEGORIAS_CALENDARIO,
  CORES_PERIODO,
  DIAS_SEMANA,
  DIAS_SEMANA_LONGOS,
  NOMES_MES,
  dataBr,
  diaDaSemana,
  hojeBrasilia,
  mensagemDeErro,
  quandoTarefa,
  somarDias,
} from "../utils/tarefas";

// Calendário (admin): tarefas, períodos e tudo o que tem data no sistema
// (férias, feriados, quem trabalha, dinheiro registrado, sangrias, gastos,
// manutenções, pedidos). Arraste uma tarefa para outro dia para mover.

const CHAVE_FILTROS = "calendario.filtros";
const MAX_NO_DIA = 4;

const mudarMes = (mes, n) => {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const ultimoDia = (mes) => {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
};
// Do domingo antes do dia 1 ao sábado depois do último dia
const gradeDoMes = (mes) => {
  const primeiro = `${mes}-01`;
  const inicio = somarDias(primeiro, -diaDaSemana(primeiro));
  const fimMes = ultimoDia(mes);
  const fim = somarDias(fimMes, 6 - diaDaSemana(fimMes));
  const dias = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) dias.push(d);
  return { inicio, fim, dias };
};
const lerFiltros = () => {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_FILTROS) || "null");
    if (Array.isArray(salvo)) return new Set(salvo);
  } catch {
    // sem armazenamento: mostra tudo
  }
  return new Set(Object.keys(CATEGORIAS_CALENDARIO));
};
const noDia = (e, dia) => e.data <= dia && (e.dataFim || e.data) >= dia;
// Na grade, tarefa longa (mais de 7 dias, ex.: férias para marcar até março)
// aparece só no primeiro dia, no prazo e hoje, para não lotar o mês
const naGrade = (e, dia, hoje) => {
  if (!noDia(e, dia)) return false;
  if (!e.tarefa || !e.dataFim || somarDias(e.data, 7) >= e.dataFim) return true;
  return dia === e.data || dia === e.dataFim || dia === hoje;
};
// Tarefas primeiro (atrasadas antes), depois o resto
const ORDEM = ["feriado", "tarefa", "ferias", "manutencao", "dinheiro", "sangria", "gasto", "compra"];
const ordenar = (a, b) =>
  ORDEM.indexOf(a.categoria) - ORDEM.indexOf(b.categoria) ||
  (b.tarefa?.atrasada ? 1 : 0) - (a.tarefa?.atrasada ? 1 : 0) ||
  String(a.hora || "99").localeCompare(String(b.hora || "99"));

export function Calendario() {
  const hoje = hojeBrasilia();
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [eventos, setEventos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [filtros, setFiltros] = useState(lerFiltros);
  const [opcoes, setOpcoes] = useState(null);
  const [formTarefa, setFormTarefa] = useState(null); // { tarefa?, dia? }
  const [detalhe, setDetalhe] = useState(null);
  const [diaAberto, setDiaAberto] = useState(null);
  const [periodo, setPeriodo] = useState(null);
  const [arrastando, setArrastando] = useState(null);
  const [alvo, setAlvo] = useState(null);

  const grade = useMemo(() => gradeDoMes(mes), [mes]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const { data } = await api.get("/calendario", { params: { inicio: grade.inicio, fim: grade.fim } });
      setEventos(data.eventos || []);
    } catch (e) {
      setErro(mensagemDeErro(e, "Erro ao carregar o calendário"));
    } finally {
      setCarregando(false);
    }
  }, [grade.inicio, grade.fim]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    api
      .get("/tarefas/opcoes")
      .then(({ data }) => setOpcoes(data))
      .catch(() => setOpcoes({ usuarios: [], lojas: [] }));
  }, []);

  const alternarFiltro = (cat) =>
    setFiltros((atual) => {
      const novo = new Set(atual);
      if (novo.has(cat)) novo.delete(cat);
      else novo.add(cat);
      localStorage.setItem(CHAVE_FILTROS, JSON.stringify([...novo]));
      return novo;
    });

  const visiveis = useMemo(() => eventos.filter((e) => filtros.has(e.categoria)), [eventos, filtros]);
  const tarefasDoMes = eventos.filter((e) => e.tarefa && e.data <= ultimoDia(mes) && (e.dataFim || e.data) >= `${mes}-01`);
  const resumo = {
    atrasadas: eventos.filter((e) => e.tarefa?.atrasada).length,
    esperando: eventos.filter((e) => e.tarefa?.status === "PENDENTE").length,
    recusadas: eventos.filter((e) => e.tarefa?.status === "RECUSADA").length,
    abertas: tarefasDoMes.filter((e) => ["PENDENTE", "ACEITA"].includes(e.tarefa.status)).length,
    feitas: tarefasDoMes.filter((e) => e.tarefa.status === "FEITA").length,
  };

  // Tarefa mudou (no detalhe): atualiza a lista sem recarregar tudo
  const aoMudarTarefa = (nova, { recarregar = false } = {}) => {
    if (recarregar || !nova) {
      setDetalhe(null);
      carregar();
      return;
    }
    setDetalhe(nova);
    setEventos((lista) => lista.map((e) => (e.tarefa?.id === nova.id ? { ...e, titulo: nova.titulo, data: nova.data, dataFim: nova.dataFim, hora: nova.hora, tarefa: nova } : e)));
  };

  const mover = async (tarefaId, dia) => {
    const ev = eventos.find((e) => e.tarefa?.id === tarefaId);
    if (!ev || ev.data === dia) return;
    try {
      const { data } = await api.patch(`/tarefas/${tarefaId}/mover`, { data: dia });
      aoMudarTarefa(data);
      setDetalhe(null);
    } catch (e) {
      setErro(mensagemDeErro(e, "Não deu para mover a tarefa"));
    }
  };

  const abrirEvento = (e) => {
    if (e.tarefa) setDetalhe(e.tarefa);
    else if (e.categoria === "periodo") setPeriodo(e.periodo);
  };

  return (
    <div className="min-h-screen bg-background-light">
      <Navbar />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <PageHeader
          title="Calendário"
          subtitle="Tarefas da equipe e tudo o que tem data no sistema"
          icon="📅"
          action={
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary" onClick={() => setPeriodo({ titulo: "", descricao: "", dataInicio: "", dataFim: "", cor: "vermelho" })}>
                🎄 Marcar período
              </button>
              <button type="button" className="btn-primary" onClick={() => setFormTarefa({ dia: hoje >= grade.inicio && hoje <= grade.fim ? hoje : `${mes}-01` })}>
                + Nova tarefa
              </button>
            </div>
          }
        />

        {/* Resumo das tarefas */}
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Numero rotulo="Abertas no mês" valor={resumo.abertas} />
          <Numero rotulo="Feitas no mês" valor={resumo.feitas} cor="text-emerald-700" />
          <Numero rotulo="Atrasadas" valor={resumo.atrasadas} cor={resumo.atrasadas ? "text-rose-700" : "text-gray-900"} />
          <Numero rotulo="Esperando aceite" valor={resumo.esperando} cor={resumo.esperando ? "text-amber-700" : "text-gray-900"} />
          <Numero rotulo="Recusadas" valor={resumo.recusadas} cor={resumo.recusadas ? "text-rose-700" : "text-gray-900"} />
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button type="button" className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-bold hover:bg-gray-50" onClick={() => setMes(mudarMes(mes, -1))} aria-label="Mês anterior">
              ‹
            </button>
            <h2 className="min-w-[11rem] text-center text-xl font-black text-gray-900">
              {NOMES_MES[Number(mes.slice(5, 7)) - 1]} {mes.slice(0, 4)}
            </h2>
            <button type="button" className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-bold hover:bg-gray-50" onClick={() => setMes(mudarMes(mes, 1))} aria-label="Próximo mês">
              ›
            </button>
            {mes !== hoje.slice(0, 7) && (
              <button type="button" className="text-sm font-semibold text-primary hover:underline" onClick={() => setMes(hoje.slice(0, 7))}>
                Hoje
              </button>
            )}
            {carregando && <span className="text-xs text-gray-400">carregando...</span>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(CATEGORIAS_CALENDARIO).map(([cat, info]) => (
              <button
                key={cat}
                type="button"
                onClick={() => alternarFiltro(cat)}
                className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${filtros.has(cat) ? info.cor : "border-gray-200 bg-white text-gray-400 line-through"}`}
              >
                {info.icone} {info.nome}
              </button>
            ))}
          </div>
        </div>

        {erro && <p className="mb-3 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{erro}</p>}

        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50 text-center text-xs font-bold uppercase text-gray-500">
            {DIAS_SEMANA.map((d) => (
              <div key={d} className="py-2">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {grade.dias.map((dia) => {
              const doDia = visiveis.filter((e) => naGrade(e, dia, hoje));
              const periodos = doDia.filter((e) => e.categoria === "periodo");
              const escala = doDia.find((e) => e.categoria === "escala");
              const itens = doDia.filter((e) => e.categoria !== "periodo" && e.categoria !== "escala").sort(ordenar);
              const feriado = eventos.some((e) => e.categoria === "feriado" && e.data === dia);
              const foraDoMes = dia.slice(0, 7) !== mes;
              return (
                <div
                  key={dia}
                  onDragOver={(ev) => {
                    if (!arrastando) return;
                    ev.preventDefault();
                    setAlvo(dia);
                  }}
                  onDragLeave={() => setAlvo((a) => (a === dia ? null : a))}
                  onDrop={(ev) => {
                    ev.preventDefault();
                    setAlvo(null);
                    if (arrastando) mover(arrastando, dia);
                    setArrastando(null);
                  }}
                  className={`group relative min-h-[8.5rem] border-b border-r border-gray-100 p-1.5 ${foraDoMes ? "bg-gray-50/70" : "bg-white"} ${
                    feriado ? "bg-red-50/60" : ""
                  } ${alvo === dia ? "ring-2 ring-inset ring-primary" : ""}`}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setDiaAberto(dia)}
                      className={`flex h-7 min-w-[1.75rem] items-center justify-center rounded-full px-1 text-sm font-bold ${
                        dia === hoje ? "bg-primary text-white" : foraDoMes ? "text-gray-300" : "text-gray-700 hover:bg-gray-100"
                      }`}
                      title="Ver o dia"
                    >
                      {Number(dia.slice(8, 10))}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormTarefa({ dia })}
                      className="hidden h-6 w-6 rounded-full text-sm font-bold text-gray-400 hover:bg-gray-100 hover:text-gray-700 group-hover:block"
                      title="Nova tarefa neste dia"
                    >
                      +
                    </button>
                  </div>
                  {periodos.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPeriodo(p.periodo)}
                      className={`mb-0.5 block w-full truncate rounded px-1.5 text-left text-[10px] font-bold ${CORES_PERIODO[p.cor] || CORES_PERIODO.vermelho}`}
                      title={p.titulo}
                    >
                      {p.titulo}
                    </button>
                  ))}
                  {escala && !foraDoMes && (
                    <button type="button" onClick={() => setDiaAberto(dia)} className="mb-0.5 block w-full truncate text-left text-[10px] text-slate-500" title={escala.detalhe}>
                      👥 {escala.titulo}
                      {escala.pessoas.folga.length + escala.pessoas.ferias.length ? ` · ${escala.pessoas.folga.length + escala.pessoas.ferias.length} fora` : ""}
                    </button>
                  )}
                  <div className="space-y-0.5">
                    {itens.slice(0, MAX_NO_DIA).map((e) => (
                      <Chip
                        key={e.id}
                        evento={e}
                        onClick={() => (e.tarefa || e.categoria === "periodo" ? abrirEvento(e) : setDiaAberto(dia))}
                        arrastavel={!!e.tarefa && ["PENDENTE", "ACEITA", "RECUSADA"].includes(e.tarefa.status) && e.data === dia}
                        aoArrastar={() => setArrastando(e.tarefa.id)}
                        aoSoltar={() => {
                          setArrastando(null);
                          setAlvo(null);
                        }}
                      />
                    ))}
                    {itens.length > MAX_NO_DIA && (
                      <button type="button" onClick={() => setDiaAberto(dia)} className="w-full text-left text-[11px] font-semibold text-gray-500 hover:text-gray-800">
                        + {itens.length - MAX_NO_DIA} mais
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <p className="mt-2 text-xs text-gray-400">
          Dica: arraste uma tarefa para outro dia para mudar a data. Clique no número do dia para ver tudo dele. Tarefas do sistema (fechamento do mês, férias
          perto de vencer, manutenção com prazo) aparecem sozinhas e se concluem quando a coisa é feita.
        </p>
      </div>

      {diaAberto && (
        <ModalDia
          dia={diaAberto}
          eventos={eventos.filter((e) => noDia(e, diaAberto)).sort(ordenar)}
          aoFechar={() => setDiaAberto(null)}
          aoAbrirTarefa={(t) => setDetalhe(t)}
          aoNovaTarefa={() => setFormTarefa({ dia: diaAberto })}
          aoMudarTarefa={aoMudarTarefa}
        />
      )}
      {detalhe && (
        <TarefaDetalhe
          tarefa={detalhe}
          admin
          aoFechar={() => setDetalhe(null)}
          aoMudou={aoMudarTarefa}
          aoEditar={(t) => {
            setDetalhe(null);
            setFormTarefa({ tarefa: t });
          }}
        />
      )}
      {formTarefa && (
        <TarefaForm
          tarefa={formTarefa.tarefa}
          diaInicial={formTarefa.dia}
          opcoes={opcoes}
          aoFechar={() => setFormTarefa(null)}
          aoSalvar={(t) => {
            setFormTarefa(null);
            if (t?.data && (t.data < grade.inicio || t.data > grade.fim)) setMes(t.data.slice(0, 7));
            else carregar();
          }}
        />
      )}
      {periodo && (
        <ModalPeriodo
          periodo={periodo}
          aoFechar={() => setPeriodo(null)}
          aoSalvar={() => {
            setPeriodo(null);
            carregar();
          }}
        />
      )}
    </div>
  );
}

function Numero({ rotulo, valor, cor = "text-gray-900" }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
      <p className="text-[11px] font-semibold uppercase text-gray-500">{rotulo}</p>
      <p className={`text-xl font-black ${cor}`}>{valor}</p>
    </div>
  );
}

function Chip({ evento, onClick, arrastavel, aoArrastar, aoSoltar }) {
  const info = CATEGORIAS_CALENDARIO[evento.categoria] || CATEGORIAS_CALENDARIO.tarefa;
  const t = evento.tarefa;
  let estilo = info.cor;
  if (t?.status === "FEITA") estilo = "bg-gray-50 text-gray-400 border-gray-200 line-through";
  else if (t?.atrasada) estilo = "bg-rose-50 text-rose-800 border-rose-300";
  else if (t?.status === "RECUSADA") estilo = "bg-rose-50 text-rose-700 border-rose-200";
  const icone = t ? (t.status === "FEITA" ? "✓" : t.atrasada ? "⏰" : t.automatica ? "⚙️" : t.status === "PENDENTE" ? "⏳" : "•") : info.icone;
  return (
    <button
      type="button"
      draggable={arrastavel}
      onDragStart={(ev) => {
        ev.dataTransfer.effectAllowed = "move";
        aoArrastar?.();
      }}
      onDragEnd={aoSoltar}
      onClick={onClick}
      title={[evento.titulo, evento.detalhe].filter(Boolean).join(" · ")}
      className={`block w-full truncate rounded border px-1.5 py-0.5 text-left text-[11px] font-semibold ${estilo} ${arrastavel ? "cursor-grab active:cursor-grabbing" : ""}`}
    >
      {icone} {evento.hora ? `${evento.hora} ` : ""}
      {evento.titulo}
    </button>
  );
}

function ModalDia({ dia, eventos, aoFechar, aoAbrirTarefa, aoNovaTarefa, aoMudarTarefa }) {
  const escala = eventos.find((e) => e.categoria === "escala");
  const tarefas = eventos.filter((e) => e.tarefa);
  const outros = eventos.filter((e) => !e.tarefa && e.categoria !== "escala");
  return (
    <Modal isOpen onClose={aoFechar} title={`${DIAS_SEMANA_LONGOS[diaDaSemana(dia)]}, ${dataBr(dia)}`} size="md">
      <div className="space-y-5 text-sm">
        {escala && (
          <section className="rounded-xl bg-slate-50 p-3">
            <h4 className="mb-1 font-bold text-gray-900">👥 Equipe</h4>
            <p>
              <b>Trabalham ({escala.pessoas.trabalham.length}):</b> {escala.pessoas.trabalham.join(", ") || "ninguém"}
            </p>
            {escala.pessoas.folga.length > 0 && (
              <p>
                <b>Folga:</b> {escala.pessoas.folga.join(", ")}
              </p>
            )}
            {escala.pessoas.ferias.length > 0 && (
              <p>
                <b>Férias:</b> {escala.pessoas.ferias.join(", ")}
              </p>
            )}
          </section>
        )}

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h4 className="font-bold text-gray-900">✅ Tarefas ({tarefas.length})</h4>
            <button type="button" className="text-sm font-semibold text-primary hover:underline" onClick={aoNovaTarefa}>
              + Nova tarefa neste dia
            </button>
          </div>
          {!tarefas.length && <p className="text-gray-500">Nenhuma tarefa.</p>}
          <ul className="space-y-2">
            {tarefas.map((e) => (
              <li key={e.id} className="rounded-xl border border-gray-200 p-3">
                <button type="button" className="block w-full text-left" onClick={() => aoAbrirTarefa(e.tarefa)}>
                  <span className="font-bold text-gray-900">{e.tarefa.titulo}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                    <ChipStatus tarefa={e.tarefa} />
                    {quandoTarefa(e.tarefa)}
                    {e.tarefa.loja && <span>· {e.tarefa.loja.nome}</span>}
                    <span>· {e.tarefa.pessoas.map((p) => p.nome).join(", ") || "ninguém em especial"}</span>
                  </span>
                </button>
                <div className="mt-2">
                  <AcoesTarefa tarefa={e.tarefa} admin compacto aoMudou={aoMudarTarefa} />
                </div>
              </li>
            ))}
          </ul>
        </section>

        {outros.length > 0 && (
          <section>
            <h4 className="mb-2 font-bold text-gray-900">No sistema</h4>
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
              {outros.map((e) => {
                const info = CATEGORIAS_CALENDARIO[e.categoria];
                const conteudo = (
                  <>
                    <span className="font-semibold text-gray-900">
                      {info?.icone} {e.titulo}
                    </span>
                    {e.detalhe && <span className="block text-xs text-gray-500">{e.detalhe}</span>}
                    {e.dataFim && <span className="block text-xs text-gray-400">{`${dataBr(e.data)} a ${dataBr(e.dataFim)}`}</span>}
                  </>
                );
                return (
                  <li key={e.id} className="px-3 py-2">
                    {e.link ? (
                      <Link to={e.link} className="block hover:underline">
                        {conteudo}
                      </Link>
                    ) : (
                      conteudo
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}

function ModalPeriodo({ periodo, aoFechar, aoSalvar }) {
  const [form, setForm] = useState(periodo);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = (c, v) => setForm((f) => ({ ...f, [c]: v }));

  const salvar = async (e) => {
    e.preventDefault();
    setSalvando(true);
    setErro("");
    try {
      if (periodo.id) await api.put(`/calendario/periodos/${periodo.id}`, form);
      else await api.post("/calendario/periodos", form);
      aoSalvar();
    } catch (err) {
      setErro(mensagemDeErro(err, "Erro ao salvar o período"));
    } finally {
      setSalvando(false);
    }
  };
  const apagar = async () => {
    if (!window.confirm("Apagar este período do calendário?")) return;
    try {
      await api.delete(`/calendario/periodos/${periodo.id}`);
      aoSalvar();
    } catch (err) {
      setErro(mensagemDeErro(err, "Erro ao apagar o período"));
    }
  };

  return (
    <Modal isOpen onClose={aoFechar} title={periodo.id ? "Editar período" : "Marcar período"} size="sm">
      <form onSubmit={salvar} className="space-y-3">
        <p className="text-xs text-gray-500">Uma faixa colorida no calendário (ex.: Natal, Black Friday, recesso). Não é tarefa.</p>
        <input autoFocus className="input-field" placeholder="Nome (ex.: Natal)" value={form.titulo} onChange={(e) => mudar("titulo", e.target.value)} />
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-gray-700">De</span>
            <input type="date" className="input-field" value={form.dataInicio} onChange={(e) => mudar("dataInicio", e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-gray-700">Até</span>
            <input type="date" className="input-field" value={form.dataFim} min={form.dataInicio || undefined} onChange={(e) => mudar("dataFim", e.target.value)} />
          </label>
        </div>
        <textarea className="input-field" rows={2} placeholder="Observação (opcional)" value={form.descricao || ""} onChange={(e) => mudar("descricao", e.target.value)} />
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(CORES_PERIODO).map(([cor, classe]) => (
            <button
              key={cor}
              type="button"
              onClick={() => mudar("cor", cor)}
              className={`h-8 w-8 rounded-full ${classe} ${form.cor === cor ? "ring-2 ring-gray-900 ring-offset-2" : ""}`}
              aria-label={cor}
              title={cor}
            />
          ))}
        </div>
        {erro && <p className="text-sm font-semibold text-rose-600">{erro}</p>}
        <div className="flex items-center justify-between border-t pt-3">
          {periodo.id ? (
            <button type="button" onClick={apagar} className="text-sm font-semibold text-rose-600 hover:underline">
              Apagar
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={aoFechar} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={salvando} className="btn-primary disabled:opacity-50">
              {salvando ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
