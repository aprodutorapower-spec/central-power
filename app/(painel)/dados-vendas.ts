// Leituras comuns às telas de venda das parcerias (SDR, closer e admin).
import type { obterSessao } from "@/lib/sessao";

type Supabase = Awaited<ReturnType<typeof obterSessao>>["supabase"];

export type Pessoa = { id: string; nome: string; papel: string; ativo?: boolean };

// Nomes da equipe de vendas. O admin lê os perfis (inclusive desativados, para
// o histórico ter nome); SDR e closer só recebem nome e papel de quem está ativo.
export async function equipeDeVendas(supabase: Supabase, admin: boolean) {
  // Admin que atende calls entra como closer (no banco, equipe_vendas() já faz isso).
  const { data } = admin
    ? await supabase.from("perfis").select("id, nome, papel, atende_calls, ativo").in("papel", ["sdr", "closer", "admin"]).order("nome")
    : await supabase.rpc("equipe_vendas");
  const pessoas = ((data ?? []) as (Pessoa & { atende_calls?: boolean })[]).map((p) => ({
    id: p.id,
    nome: p.nome,
    papel: p.papel === "admin" && p.atende_calls ? "closer" : p.papel,
    ativo: p.ativo ?? true,
  }));
  const nomes = Object.fromEntries(pessoas.map((p) => [p.id, p.nome]));
  return { pessoas, nomes };
}

export type LeadLido = {
  id: string;
  nome: string;
  whatsapp: string;
  instagram: string;
  email: string;
  origem: string;
  perfil: string | null;
  observacao: string;
  sdr_id: string;
  sdr_origem_id: string;
  closer_id: string | null;
  inicio: string | null;
  status: string;
  retomar_em: string | null;
  proposta: number | null;
  obs_closer: string;
  venda: Record<string, unknown> | null;
  vendido_em: string | null;
  perda_motivo_id: string | null;
  perda_obs: string;
  perda_followup: string | null;
  perda_retomar_em: string | null;
  perda_zoom: boolean;
  atualizado_em: string;
  meet_link: string;
  grupo_link: string;
  grupo_criado_em: string | null;
  link_enviado_em: string | null;
  confirmada_em: string | null;
};

export const CAMPOS_LEAD =
  "id, nome, whatsapp, instagram, email, origem, perfil, observacao, sdr_id, sdr_origem_id, closer_id, inicio, status, retomar_em, proposta, obs_closer, venda, vendido_em, perda_motivo_id, perda_obs, perda_followup, perda_retomar_em, perda_zoom, atualizado_em, meet_link, grupo_link, grupo_criado_em, link_enviado_em, confirmada_em";

// Instante de N dias atrás (fora do componente, que precisa ser "puro").
export function diasAtras(dias: number) {
  return new Date(Date.now() - dias * 86_400_000).toISOString();
}
