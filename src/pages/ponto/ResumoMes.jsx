import { useEffect, useState } from "react";
import api from "../../services/api";
import { baixarCsv, imprimirPdf, formatarMinutos, formatarReais, mensagemDeErro, nomeDoMes } from "../../utils/ponto";
import { SeletorMes } from "./SeletorMes";

// Aba "Mês": uma linha por funcionário com o que importa para fechar a folha
export function ResumoMes({ mes, aoMudarMes, aoAbrir }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");

  // O pai troca a `key` quando muda o mês, então começa vazio
  useEffect(() => {
    let ativo = true;
    api
      .get("/ponto/admin/mes", { params: { mes } })
      .then(({ data }) => ativo && setDados(data))
      .catch((e) => ativo && setErro(mensagemDeErro(e, "Erro ao carregar o mês")));
    return () => {
      ativo = false;
    };
  }, [mes]);

  const exportarPdf = () => {
    const f = dados.funcionarios;
    const soma = (campo) => f.reduce((total, { totais }) => total + Number(totais[campo] || 0), 0);
    imprimirPdf({
      titulo: `Ponto - ${nomeDoMes(mes)}`,
      subtitulo: `${f.length} funcionário(s)`,
      cabecalho: ["Funcionário", "Dias", "Trabalhado", "Previsto", "Extra", "Débito", "Saldo", "Faltas", "Atrasos", "Falta batida", "Longe da loja", "Extras", "Diárias", "Almoço", "A pagar"],
      colunasNumericas: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
      linhas: f.map(({ usuario, totais: t }) => [
        usuario.nome,
        t.diasTrabalhados,
        formatarMinutos(t.trabalhadoMinutos),
        formatarMinutos(t.previstoMesMinutos),
        formatarMinutos(t.extraMinutos),
        formatarMinutos(t.debitoMinutos),
        formatarMinutos(t.saldoMinutos, { sinal: true }),
        t.faltas || "",
        t.atrasos || "",
        t.pendencias || "",
        t.foraDoLocal || "",
        formatarReais(t.valorExtras),
        formatarReais(t.valorDiarias),
        formatarReais(t.valorAlmocos),
        formatarReais(t.valorTotal),
      ]),
      resumo: [
        ["Extras", formatarReais(soma("valorExtras"))],
        ["Diárias", formatarReais(soma("valorDiarias"))],
        ["Almoço", formatarReais(soma("valorAlmocos"))],
        ["Total a pagar", formatarReais(soma("valorTotal"))],
      ],
    });
  };

  const exportar = () => {
    baixarCsv(`ponto-${mes}.csv`, [
      ["Funcionário", "Dias trabalhados", "Horas trabalhadas", "Previsto no mês", "Extra", "Débito", "Saldo", "Faltas", "Atrasos", "Pendências", "Longe da loja", "Ajustes", "Extras (R$)", "Diárias (R$)", "Almoço (R$)", "Total a pagar (R$)"],
      ...dados.funcionarios.map(({ usuario, totais: t }) => [
        usuario.nome,
        t.diasTrabalhados,
        formatarMinutos(t.trabalhadoMinutos),
        formatarMinutos(t.previstoMesMinutos),
        formatarMinutos(t.extraMinutos),
        formatarMinutos(t.debitoMinutos),
        formatarMinutos(t.saldoMinutos, { sinal: true }),
        t.faltas,
        t.atrasos,
        t.pendencias,
        t.foraDoLocal,
        t.ajustes,
        t.valorExtras.toFixed(2).replace(".", ","),
        t.valorDiarias.toFixed(2).replace(".", ","),
        t.valorAlmocos.toFixed(2).replace(".", ","),
        t.valorTotal.toFixed(2).replace(".", ","),
      ]),
    ]);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SeletorMes mes={mes} aoMudar={aoMudarMes} />
        {dados?.funcionarios?.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportar} className="btn-outline text-sm">
              ⬇️ Planilha de {nomeDoMes(mes)}
            </button>
            <button type="button" onClick={exportarPdf} className="btn-outline text-sm">
              📄 PDF
            </button>
          </div>
        )}
      </div>

      {erro && <p className="rounded-xl bg-rose-50 p-4 text-rose-700">{erro}</p>}
      {!dados && !erro && <div className="h-40 animate-pulse rounded-2xl bg-white" />}

      {dados && (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3 text-left">Funcionário</th>
                <th className="px-4 py-3 text-left">Horas no mês</th>
                <th className="px-4 py-3 text-right">Saldo</th>
                <th className="px-4 py-3 text-center">Faltas</th>
                <th className="px-4 py-3 text-center">Atrasos</th>
                <th className="px-4 py-3 text-center">Falta batida</th>
                <th className="px-4 py-3 text-center">Longe da loja</th>
                <th className="px-4 py-3 text-right">A pagar</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {dados.funcionarios.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-gray-500">
                    Ninguém bate ponto ainda. Ligue “Bate ponto” no cadastro do usuário.
                  </td>
                </tr>
              )}
              {dados.funcionarios.map(({ usuario, totais: t }) => {
                const progresso = t.previstoMesMinutos ? Math.min(100, (t.trabalhadoMinutos / t.previstoMesMinutos) * 100) : 0;
                return (
                  <tr key={usuario.id} onClick={() => aoAbrir(usuario.id)} className="cursor-pointer hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <p className="font-bold text-gray-900">{usuario.nome}</p>
                      <p className="text-xs text-gray-500">
                        {t.diasTrabalhados} dia(s) trabalhado(s)
                        {t.diasFerias ? <span className="text-cyan-700"> · 🏖️ {t.diasFerias} de férias</span> : null}
                      </p>
                    </td>
                    <td className="px-4 py-3 min-w-48">
                      <p className="font-semibold text-gray-800">
                        {formatarMinutos(t.trabalhadoMinutos)}
                        <span className="font-normal text-gray-400"> de {formatarMinutos(t.previstoMesMinutos)}</span>
                      </p>
                      <div className="mt-1 h-1.5 w-full rounded-full bg-gray-100">
                        <div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${progresso}%` }} />
                      </div>
                    </td>
                    <td className={`px-4 py-3 text-right text-base font-black ${t.saldoMinutos > 0 ? "text-emerald-600" : t.saldoMinutos < 0 ? "text-rose-600" : "text-gray-500"}`}>
                      {formatarMinutos(t.saldoMinutos, { sinal: true })}
                    </td>
                    <Contador valor={t.faltas} />
                    <Contador valor={t.atrasos} extra={t.atrasoMinutos ? formatarMinutos(t.atrasoMinutos) : null} />
                    <Contador valor={t.pendencias} cor="bg-orange-100 text-orange-700" />
                    <Contador valor={t.foraDoLocal} />
                    <td className="px-4 py-3 text-right">
                      <p className="font-black text-gray-900">{formatarReais(t.valorTotal)}</p>
                      <p className="text-[11px] text-gray-500">
                        {[
                          t.valorExtras ? `extra ${formatarReais(t.valorExtras)}` : null,
                          t.diarias ? `${t.diarias} diária(s)` : null,
                          t.valorAlmocos ? `almoço ${formatarReais(t.valorAlmocos)}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-semibold text-gray-400">abrir →</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-gray-400">
        Saldo = horas trabalhadas menos as combinadas nos dias fechados (tolerância de 10 min por dia). Falta conta a jornada inteira como débito.
      </p>
    </div>
  );
}

function Contador({ valor, extra, cor = "bg-rose-100 text-rose-700" }) {
  return (
    <td className="px-4 py-3 text-center">
      {valor ? (
        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-black ${cor}`}>
          {valor}
          {extra ? ` · ${extra}` : ""}
        </span>
      ) : (
        <span className="text-gray-300">—</span>
      )}
    </td>
  );
}
