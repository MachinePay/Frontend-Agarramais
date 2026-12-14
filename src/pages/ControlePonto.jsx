import { useSearchParams } from "react-router-dom";
import { Navbar } from "../components/Navbar";
import { PageHeader } from "../components/UIComponents";
import { mesAtual } from "../utils/ponto";
import { PainelAgora } from "./ponto/PainelAgora";
import { ResumoMes } from "./ponto/ResumoMes";
import { FuncionarioMes } from "./ponto/FuncionarioMes";
import { LocaisPonto } from "./ponto/LocaisPonto";
import { PagamentoPonto } from "./ponto/PagamentoPonto";
import { FeriadosPonto } from "./ponto/FeriadosPonto";
import { FeriasPonto } from "./ponto/FeriasPonto";

const ABAS = [
  { chave: "agora", rotulo: "🟢 Agora" },
  { chave: "mes", rotulo: "📅 Mês" },
  { chave: "pagamento", rotulo: "💸 Pagamento" },
  { chave: "ferias", rotulo: "🏖️ Férias" },
  { chave: "feriados", rotulo: "🎉 Feriados" },
  { chave: "locais", rotulo: "📍 Lojas" },
];

// Gestão do ponto. O estado fica na URL (?aba=&func=&mes=&editar=) para o
// voltar do navegador funcionar.
export function ControlePonto() {
  const [params, setParams] = useSearchParams();
  const aba = ABAS.some((a) => a.chave === params.get("aba")) ? params.get("aba") : "agora";
  const funcionarioId = params.get("func");
  const mes = /^\d{4}-\d{2}$/.test(params.get("mes") || "") ? params.get("mes") : mesAtual();

  const ir = (mudancas) => {
    const novo = new URLSearchParams(params);
    for (const [chave, valor] of Object.entries(mudancas)) {
      if (valor === null || valor === undefined) novo.delete(chave);
      else novo.set(chave, valor);
    }
    setParams(novo);
  };

  const abrirFuncionario = (id, mesEscolhido = mes) => ir({ func: id, mes: mesEscolhido });

  return (
    <div className="min-h-screen bg-background-light">
      <Navbar />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader title="Ponto" subtitle="Quem está trabalhando, horas do mês e ajustes" icon="⏱️" />

        {funcionarioId ? (
          <FuncionarioMes
            key={`${funcionarioId}-${mes}`}
            usuarioId={funcionarioId}
            mes={mes}
            aoMudarMes={(novoMes) => ir({ mes: novoMes })}
            aoVoltar={() => ir({ func: null })}
            aoEditar={(id) => ir({ func: null, aba: "pagamento", editar: id })}
          />
        ) : (
          <>
            <div className="mb-6 flex gap-2 overflow-x-auto">
              {ABAS.map((a) => (
                <button
                  key={a.chave}
                  type="button"
                  onClick={() => ir({ aba: a.chave, editar: null })}
                  className={`whitespace-nowrap rounded-xl px-5 py-2.5 text-sm font-bold transition ${
                    aba === a.chave ? "bg-gray-900 text-white shadow" : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  {a.rotulo}
                </button>
              ))}
            </div>

            {aba === "agora" && <PainelAgora aoAbrir={(id) => abrirFuncionario(id, mesAtual())} aoIrParaLocais={() => ir({ aba: "locais" })} />}
            {aba === "mes" && <ResumoMes key={mes} mes={mes} aoMudarMes={(novoMes) => ir({ mes: novoMes })} aoAbrir={(id) => abrirFuncionario(id)} />}
            {aba === "pagamento" && (
              <PagamentoPonto
                editarId={params.get("editar")}
                aoAbrirEditor={(id) => ir({ editar: id })}
                aoFecharEditor={() => ir({ editar: null })}
              />
            )}
            {aba === "ferias" && <FeriasPonto />}
            {aba === "feriados" && <FeriadosPonto />}
            {aba === "locais" && <LocaisPonto />}
          </>
        )}
      </div>
    </div>
  );
}

export default ControlePonto;
