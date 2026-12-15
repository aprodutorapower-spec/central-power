import type { Resposta } from "@/lib/dossie";
import type { obterSessao } from "@/lib/sessao";

type Supabase = Awaited<ReturnType<typeof obterSessao>>["supabase"];

export type Cabecalho = {
  id: string;
  nome: string;
  whatsapp: string | null;
  instagram: string;
  email: string;
  status: string;
  inicio: string;
  antigo: boolean;
  objetivo: string;
  observacao: string;
  titular: string | null;
  apoio: string | null;
  origem: string | null;
  sdr: string | null;
  closer: string | null;
  obs_sdr: string;
  obs_closer: string;
  vendido_em: string | null;
  venda: Record<string, unknown> | null;
  lead_id: string | null;
  pode_editar: boolean;
};

export type Ficha = Record<string, string> & { atualizado_em?: string };
export type Fonte = { id: string; codigo: string; dia: string | null; tipo: string; local: string; perguntas: string };
export type Nota = { id: string; titulo: string; texto: string; criado_por: string | null; atualizado_em: string };

export type Dossie = {
  cabecalho: Cabecalho;
  ficha: Ficha;
  respostas: Resposta[];
  fontes: Fonte[];
  notas: Nota[];
  /** null quando quem está vendo não pode ver os acessos. */
  acessos: string | null;
  atualizadoEm: string | null;
};

const numero = (codigo: string) => Number(codigo.replace(/\D/g, "")) || 0;

export async function lerDossie(supabase: Supabase, id: string): Promise<Dossie | null> {
  const { data: cab } = await supabase.rpc("dossie_do_cliente", { p_parceria: id });
  if (!cab) return null;
  const cabecalho = cab as Cabecalho;
  const [ficha, respostas, fontes, notas, acessos] = await Promise.all([
    supabase.from("dossies").select("*").eq("parceria_id", id).maybeSingle(),
    supabase.from("dossie_respostas").select("*").eq("parceria_id", id),
    supabase.from("dossie_fontes").select("id, codigo, dia, tipo, local, perguntas").eq("parceria_id", id),
    supabase.from("dossie_notas").select("id, titulo, texto, criado_por, atualizado_em").eq("parceria_id", id).order("criado_em"),
    cabecalho.pode_editar
      ? supabase.from("dossie_acessos").select("texto").eq("parceria_id", id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const lista = (respostas.data ?? []) as Resposta[];
  const datas = [
    (ficha.data as Ficha | null)?.atualizado_em,
    ...lista.map((r) => r.atualizado_em),
    ...((notas.data ?? []) as Nota[]).map((n) => n.atualizado_em),
  ].filter((d): d is string => Boolean(d));
  return {
    cabecalho,
    ficha: (ficha.data ?? {}) as Ficha,
    respostas: lista,
    fontes: ((fontes.data ?? []) as Fonte[]).sort((a, b) => numero(a.codigo) - numero(b.codigo)),
    notas: (notas.data ?? []) as Nota[],
    acessos: cabecalho.pode_editar ? ((acessos.data as { texto: string } | null)?.texto ?? "") : null,
    atualizadoEm: datas.length ? datas.sort().at(-1)! : null,
  };
}
