// Leituras da entrega das parcerias. O banco só devolve ao estrategista os
// clientes dele; o admin vê todos.
import type { obterSessao } from "@/lib/sessao";
import type { Entrega, StatusParceria } from "@/lib/entregas";

type Supabase = Awaited<ReturnType<typeof obterSessao>>["supabase"];

export type ClienteLido = {
  id: string;
  lead_id: string;
  estrategista_id: string | null;
  status: StatusParceria;
  inicio: string;
  observacao: string;
  leads: { nome: string; whatsapp: string; venda: Record<string, unknown> | null } | null;
  parceria_entregas: (Entrega & { descricao: string; observacao: string; feito_em: string | null; atualizado_em: string | null; atualizado_por: string | null })[];
};

export const CAMPOS_CLIENTE =
  "id, lead_id, estrategista_id, status, inicio, observacao, leads(nome, whatsapp, venda), parceria_entregas(id, titulo, descricao, ordem, prazo, status, observacao, feito_em, atualizado_em, atualizado_por)";

export type Aviso = { id: string; texto: string; link: string; parceria_id: string | null; criado_em: string };

export async function avisosNaoLidos(supabase: Supabase, perfilId: string) {
  const { data } = await supabase
    .from("notificacoes")
    .select("id, texto, link, parceria_id, criado_em")
    .eq("perfil_id", perfilId)
    .is("lida_em", null)
    .order("criado_em", { ascending: false })
    .limit(20);
  return (data ?? []) as Aviso[];
}

// Estrategistas ativos (o admin lê os perfis; o estrategista não precisa da lista).
export async function estrategistasAtivos(supabase: Supabase) {
  const { data } = await supabase
    .from("perfis")
    .select("id, nome")
    .eq("papel", "estrategista")
    .eq("ativo", true)
    .order("nome");
  return (data ?? []) as { id: string; nome: string }[];
}
