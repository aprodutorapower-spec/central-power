import { redirect } from "next/navigation";
import { obterSessao } from "@/lib/sessao";
import { dadosDasTarefas } from "./dados";
import { TelaDeTarefas } from "./tela";

// Minhas tarefas (Ricardo, 15/12/2026, a pedido do Marco): o que cada
// estrategista precisa fazer em cada dia, juntando a linha do tempo das
// parcerias, as entregas, os checkpoints dos lançamentos e as tarefas que ele
// mesmo cria. Cada um vê só o seu, inclusive o admin.
export default async function TarefasPage() {
  const { supabase, perfil } = await obterSessao();
  if (!perfil) redirect("/login");
  if (perfil.papel !== "estrategista" && perfil.papel !== "admin") redirect("/");

  const { hoje, tarefas, projetos, erro } = await dadosDasTarefas(supabase, perfil);

  return (
    <div>
      <h1 className="text-2xl font-semibold">Minhas tarefas</h1>
      <p className="mt-1 text-sm text-apagado">
        O que você precisa fazer, de todos os clientes e lançamentos, mais as tarefas que você mesmo cria. Só você vê esta lista.
      </p>
      {erro ? <p className="mt-4 text-power-claro">Não consegui ler tudo agora. Recarregue a página.</p> : null}
      <TelaDeTarefas hoje={hoje} tarefas={tarefas} projetos={projetos} />
    </div>
  );
}
