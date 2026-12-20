import { redirect } from "next/navigation";
import { obterSessao } from "@/lib/sessao";
import { oportunidades, pendenciasDaPessoa } from "@/lib/rodizio";
import { FaixaDeAvisos } from "../clientes/avisos";
import { avisosNaoLidos } from "../clientes/dados";
import { dadosDoRodizio } from "../rodizio/dados";
import { dadosDasTarefas } from "./dados";
import { BlocoDoRodizio } from "./rodizio";
import { TelaDeTarefas } from "./tela";

// Minhas tarefas (Ricardo, 15/12/2026, a pedido do Marco): o que cada
// estrategista precisa fazer em cada dia, juntando a linha do tempo das
// parcerias, as entregas, os checkpoints dos lançamentos e as tarefas que ele
// mesmo cria. Cada um vê só o seu, inclusive o admin.
export default async function TarefasPage() {
  const { supabase, perfil } = await obterSessao();
  if (!perfil) redirect("/login");
  if (perfil.papel !== "estrategista" && perfil.papel !== "admin") redirect("/");

  const [{ hoje, tarefas, projetos, erro }, rodizio, avisos] = await Promise.all([
    dadosDasTarefas(supabase, perfil),
    dadosDoRodizio(supabase),
    avisosNaoLidos(supabase, perfil.id),
  ]);
  const faco = rodizio.pessoas.some((p) => p.id === perfil.id && p.faz);
  const doRodizio = { clientes: rodizio.clientes, calls: rodizio.calls, pessoa: perfil.id, hoje };
  const abertas = faco ? oportunidades(doRodizio) : [];
  const pendencias = pendenciasDaPessoa(doRodizio);

  return (
    <div>
      <h1 className="text-2xl font-semibold">Minhas tarefas</h1>
      <p className="mt-1 text-sm text-apagado">
        O que você precisa fazer, de todos os clientes e lançamentos, mais as tarefas que você mesmo cria. Só você vê esta lista.
      </p>
      <div className="mt-4">
        <FaixaDeAvisos avisos={avisos} />
      </div>
      <BlocoDoRodizio abertas={abertas} pendencias={pendencias} />
      {erro ? <p className="mt-4 text-power-claro">Não consegui ler tudo agora. Recarregue a página.</p> : null}
      <TelaDeTarefas hoje={hoje} tarefas={tarefas} projetos={projetos} />
    </div>
  );
}
