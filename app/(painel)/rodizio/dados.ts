// Leitura do rodízio de calls, usada pela tela do rodízio e por Minhas tarefas.
import type { obterSessao } from "@/lib/sessao";
import type { CallRodizio, ClienteRodizio } from "@/lib/rodizio";

type Supabase = Awaited<ReturnType<typeof obterSessao>>["supabase"];
export type PessoaRodizio = { id: string; nome: string; papel: string; faz: boolean };

export async function dadosDoRodizio(supabase: Supabase) {
  const [clientes, pessoas, calls] = await Promise.all([
    supabase.rpc("rodizio_clientes"),
    supabase.rpc("rodizio_pessoas"),
    supabase
      .from("rodizio_calls")
      .select("id, parceria_id, mes, estrategista_id, status, dia, indicacoes, assunto, marcada_para, realizada_em, gravacao")
      .order("mes"),
  ]);
  return {
    clientes: (clientes.data ?? []) as ClienteRodizio[],
    pessoas: (pessoas.data ?? []) as PessoaRodizio[],
    calls: (calls.data ?? []) as CallRodizio[],
    erro: clientes.error || pessoas.error || calls.error,
  };
}
