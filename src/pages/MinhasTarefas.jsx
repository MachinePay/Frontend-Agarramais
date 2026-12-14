import { Navbar } from "../components/Navbar";
import { PageHeader } from "../components/UIComponents";
import { MinhasTarefasLista } from "../components/tarefas/MinhasTarefasLista";

// As tarefas de quem está logado (o perfil Girakids vê na tela de bater ponto)
export function MinhasTarefas() {
  return (
    <div className="min-h-screen bg-background-light">
      <Navbar />
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
        <PageHeader title="Minhas tarefas" subtitle="O que pediram para você: aceite, marque Feito ou avise se não der" icon="✅" />
        <MinhasTarefasLista />
      </div>
    </div>
  );
}
