// Leituras dos relatórios, do funil e das comissões (o banco só devolve o que
// cada um pode ver: o admin tudo, a closer os leads dela).
import type { obterSessao } from "@/lib/sessao";
import type { EventoDoLead, LeadDoRelatorio, Motivo, Toque } from "@/lib/relatorios";

type Supabase = Awaited<ReturnType<typeof obterSessao>>["supabase"];

const CAMPOS =
  "id, nome, sdr_id, closer_id, origem, perfil, status, inicio, agendado_em, vendido_em, perdido_em, venda, perda_motivo_id, primeira_parcela_paga_em";
const PAGINA = 1000;

// Lê em páginas (o banco devolve no máximo mil linhas por vez).
async function todas<T>(ler: (de: number, ate: number) => PromiseLike<{ data: T[] | null }>) {
  const linhas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data } = await ler(de, de + PAGINA - 1);
    linhas.push(...(data ?? []));
    if (!data || data.length < PAGINA) return linhas;
  }
}

// Tudo que mexeu desde um dia (Brasília), mais as vendas e os aceites em aberto.
export async function dadosDesde(supabase: Supabase, desde: string, comToques = true) {
  const x = `${desde}T00:00:00-03:00`;
  const [leads, motivos, toques, eventos] = await Promise.all([
    todas<LeadDoRelatorio>((de, ate) =>
      supabase
        .from("leads")
        .select(CAMPOS)
        .or(
          `inicio.gte.${x},vendido_em.gte.${x},perdido_em.gte.${x},agendado_em.gte.${x},primeira_parcela_paga_em.gte.${desde},status.eq.venda,status.eq.aceitou,status.eq.desistiu`,
        )
        .order("id")
        .range(de, ate),
    ),
    supabase.from("motivos_perda").select("id, texto, sem_call, nao_compareceu"),
    comToques ? supabase.rpc("resumo_toques", { p_desde: desde }) : Promise.resolve({ data: [] }),
    todas<EventoDoLead>((de, ate) =>
      supabase
        .from("lead_eventos")
        .select("lead_id, tipo, criado_em, quem, detalhe")
        .in("tipo", ["aceitou", "agendou", "remarcou", "pediu_remarcar"])
        .gte("criado_em", x)
        .order("id")
        .range(de, ate),
    ),
  ]);
  return {
    leads,
    motivos: new Map(((motivos.data ?? []) as Motivo[]).map((m) => [m.id, m])),
    toques: (toques.data ?? []) as Toque[],
    eventos,
  };
}
