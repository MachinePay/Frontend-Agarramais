import { CATEGORIAS_PAGAMENTO, descreverRegra } from "../../utils/ponto";

const OPCOES = [
  { tipo: "HORA_EXTRA", rotulo: "Hora extra", ativo: "border-emerald-600 bg-emerald-600 text-white" },
  { tipo: "DIARIA", rotulo: "Diária", ativo: "border-sky-600 bg-sky-600 text-white" },
  { tipo: "SALARIO", rotulo: "Já no salário", ativo: "border-gray-700 bg-gray-700 text-white" },
];
const PERCENTUAIS = [50, 60, 100];

const EXPLICACAO_SALARIO = {
  normal: "As horas a mais ficam registradas, mas não viram extra.",
  folga: "Trabalhar na folga não gera extra.",
};

// Como pagar cada tipo de dia. Modo empresa: `regras` completas. Modo
// funcionário (`padrao` informado): `regras` só com as exceções, e cada
// linha tem a opção "Padrão" (segue a empresa).
export function RegrasPagamento({ regras, aoMudar, padrao = null, valores }) {
  const modoFuncionario = Boolean(padrao);

  const mudar = (categoria, regra) => {
    const novas = { ...regras };
    if (regra === null) delete novas[categoria];
    else novas[categoria] = regra;
    aoMudar(novas);
  };

  return (
    <div className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 bg-white">
      {CATEGORIAS_PAGAMENTO.map((c) => {
        const propria = regras[c.chave];
        const regra = propria || padrao?.[c.chave];
        const segueAPadrao = modoFuncionario && !propria;
        return (
          <div key={c.chave} className={`flex flex-col gap-3 p-3 lg:flex-row lg:items-center ${propria && modoFuncionario ? "bg-amber-50/60" : ""}`}>
            <div className="lg:w-44">
              <p className="text-sm font-bold text-gray-900">
                {c.icone} {c.rotulo}
              </p>
              <p className="text-xs text-gray-500">{c.dica}</p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {modoFuncionario && (
                <button
                  type="button"
                  aria-pressed={segueAPadrao}
                  onClick={() => mudar(c.chave, null)}
                  title={`Padrão da empresa: ${descreverRegra(padrao[c.chave], valores)}`}
                  className={`rounded-lg border-2 px-3 py-1.5 text-sm font-semibold transition ${
                    segueAPadrao ? "border-amber-500 bg-amber-500 text-white" : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                  }`}
                >
                  Padrão
                </button>
              )}
              {OPCOES.filter((o) => !(c.semDiaria && o.tipo === "DIARIA")).map((o) => {
                const ativo = !segueAPadrao && regra?.tipo === o.tipo;
                return (
                  <button
                    key={o.tipo}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() =>
                      mudar(c.chave, {
                        tipo: o.tipo,
                        ...(o.tipo === "HORA_EXTRA"
                          ? { percentual: regra?.tipo === "HORA_EXTRA" ? regra.percentual : c.chave === "normal" ? 50 : 100 }
                          : {}),
                        ...(o.tipo === "DIARIA" ? { valor: regra?.tipo === "DIARIA" ? regra.valor : 0 } : {}),
                      })
                    }
                    className={`rounded-lg border-2 px-3 py-1.5 text-sm font-semibold transition ${
                      ativo ? o.ativo : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                    }`}
                  >
                    {o.rotulo}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 lg:ml-auto">
              {segueAPadrao ? (
                <span className="text-xs text-gray-500">Segue a empresa: {descreverRegra(padrao[c.chave], valores)}</span>
              ) : regra?.tipo === "HORA_EXTRA" ? (
                <>
                  {PERCENTUAIS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => mudar(c.chave, { ...regra, percentual: p })}
                      className={`rounded-md border px-2 py-1 text-xs font-bold ${
                        Number(regra.percentual) === p ? "border-emerald-600 bg-emerald-50 text-emerald-700" : "border-gray-200 text-gray-500"
                      }`}
                    >
                      {p}%
                    </button>
                  ))}
                  <label className="flex items-center gap-1 text-xs text-gray-500">
                    <input
                      type="number"
                      min={0}
                      max={300}
                      value={regra.percentual ?? ""}
                      onChange={(e) => mudar(c.chave, { ...regra, percentual: e.target.value === "" ? "" : Number(e.target.value) })}
                      className="w-16 rounded-md border border-gray-300 px-2 py-1 text-sm font-semibold text-gray-900"
                      aria-label={`Percentual da hora extra (${c.rotulo})`}
                    />
                    %
                  </label>
                </>
              ) : regra?.tipo === "DIARIA" ? (
                <label className="flex items-center gap-1.5 text-sm text-gray-600">
                  R$
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={regra.valor || ""}
                    onChange={(e) => mudar(c.chave, { ...regra, valor: e.target.value })}
                    placeholder={valores?.valorDiaria ? String(valores.valorDiaria) : "0,00"}
                    className="w-28 rounded-md border border-gray-300 px-2 py-1 text-sm font-semibold text-gray-900"
                    aria-label={`Valor da diária (${c.rotulo})`}
                  />
                  <span className="text-xs text-gray-400">{regra.valor ? "por dia" : "vazio = diária padrão"}</span>
                </label>
              ) : (
                <span className="text-xs text-gray-500">{EXPLICACAO_SALARIO[c.chave] || "Conta como dia normal da escala (falta se não vier)."}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
