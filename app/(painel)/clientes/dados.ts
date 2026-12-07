// Leituras da entrega das parcerias. O banco só devolve ao estrategista os
// clientes dele; o admin vê todos.
import type { obterSessao } from "@/lib/sessao";
import type { Entrega, StatusParceria } from "@/lib/entregas";

type Supabase = Awaited<ReturnType<typeof obterSessao>>["supabase"];

export type ClienteLido = {
  id: string;
  lead_id: string | null;
  estrategista_id: string | null;
  apoio_id: string | null;
  objetivo: string;
  status: StatusParceria;
  inicio: string;
  observacao: string;
  antigo: boolean;
  cliente_nome: string | null;
  cliente_whatsapp: string | null;
  concluida_em: string | null;
  nps_nota: number | null;
  nps_comentario: string;
  nps_respondido_em: string | null;
  nps_token: string;
  leads: { nome: string; whatsapp: string; venda: Record<string, unknown> | null } | null;
  parceria_entregas: (Entrega & { descricao: string; observacao: string; feito_em: string | null; atualizado_em: string | null; atualizado_por: string | null })[];
};

export const CAMPOS_CLIENTE =
  "id, lead_id, estrategista_id, apoio_id, objetivo, status, inicio, observacao, antigo, cliente_nome, cliente_whatsapp, concluida_em, nps_nota, nps_comentario, nps_respondido_em, nps_token, leads!parcerias_lead_id_fkey(nome, whatsapp, venda), parceria_entregas(id, titulo, descricao, ordem, prazo, status, observacao, feito_em, atualizado_em, atualizado_por)";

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

export const nomeDoCliente = (c: Pick<ClienteLido, "leads" | "cliente_nome">) => c.leads?.nome ?? c.cliente_nome ?? "Cliente";

export type IndicacaoLida = {
  id: string;
  nome: string;
  whatsapp: string;
  profissao: string;
  profissional_liberal: boolean | null;
  indicacao_invalida: boolean;
  agendado_em: string | null;
  status: string;
  criado_em: string;
  parceria_indicou_id: string;
};
export const CAMPOS_INDICACAO =
  "id, nome, whatsapp, profissao, profissional_liberal, indicacao_invalida, agendado_em, status, criado_em, parceria_indicou_id";

export type PassoLido = {
  id: string;
  dia: number;
  titulo: string;
  quem: string;
  tipo: "passo" | "call" | "gate";
  ordem: number;
  prazo: string;
  feito_em: string | null;
  feito_por: string | null;
  passo_modelos?: { link: string | null } | null;
};
