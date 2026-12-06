// Comissão do mês no servidor: lê os dados com a chave de serviço, calcula com
// as regras testadas (comissoes.ts) e grava o fechamento. Quem chama confere
// antes que é o admin (tela) ou a rotina do dia 1 (segredo).
import { calcularMes, periodoDoMes, regrasDoMes, type Regras } from "./comissoes";
import { hoje } from "./datas";
import type { LeadDoRelatorio, Motivo, Pessoa, Toque } from "./relatorios";
import { criarClienteAdmin } from "./supabase/admin";

const CAMPOS =
  "id, nome, sdr_id, closer_id, origem, perfil, status, inicio, agendado_em, vendido_em, perdido_em, venda, perda_motivo_id, primeira_parcela_paga_em";

export async function calcularComissoes(mes: string) {
  const admin = criarClienteAdmin();
  const p = periodoDoMes(mes);
  // Semanas do bônus podem começar no mês anterior.
  const desde = new Date(Date.parse(`${p.de}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
  const x = `${desde}T00:00:00-03:00`;
  const leads: LeadDoRelatorio[] = [];
  for (let de = 0; ; de += 1000) {
    const { data } = await admin
      .from("leads")
      .select(CAMPOS)
      .or(`inicio.gte.${x},vendido_em.gte.${x},primeira_parcela_paga_em.gte.${desde},status.eq.venda`)
      .order("id")
      .range(de, de + 999);
    leads.push(...((data ?? []) as LeadDoRelatorio[]));
    if (!data || data.length < 1000) break;
  }
  const [{ data: motivos }, { data: toques }, { data: perfis }, { data: versoes }] = await Promise.all([
    admin.from("motivos_perda").select("id, texto, sem_call, nao_compareceu"),
    admin.rpc("resumo_toques", { p_desde: desde }),
    admin.from("perfis").select("id, nome, papel, atende_calls, ativo").in("papel", ["sdr", "closer", "admin"]).order("nome"),
    admin.from("regras_comissao").select("vigente_desde, regras"),
  ]);
  const pessoas: (Pessoa & { ativo: boolean })[] = (perfis ?? [])
    .filter((x) => x.papel !== "admin" || x.atende_calls)
    .map((x) => ({ id: x.id, nome: x.nome, papel: x.papel === "admin" ? "closer" : x.papel, ativo: x.ativo }));
  const regras = regrasDoMes((versoes ?? []) as { vigente_desde: string; regras: Regras }[], mes);
  const resultado = calcularMes(
    mes,
    {
      leads,
      toques: ((toques ?? []) as Toque[]).filter((t) => t.dia <= p.ate),
      motivos: new Map(((motivos ?? []) as Motivo[]).map((m) => [m.id, m])),
      pessoas,
    },
    regras,
    hoje(),
  );
  // Quem saiu da equipe e não tem nada no mês não aparece.
  const ativo = new Map(pessoas.map((x) => [x.id, x.ativo]));
  return {
    regras,
    closers: resultado.closers.filter((c) => ativo.get(c.perfil_id) || c.valor || c.vendas || c.realizadas),
    sdrs: resultado.sdrs.filter((s) => ativo.get(s.perfil_id) || s.valor || s.aguardando.length),
    total: resultado.total,
  };
}

// Fecha o mês: grava as linhas. Mês já fechado não muda.
export async function fecharMes(mes: string, quem: string | null) {
  const r = await calcularComissoes(mes);
  const linhas = [
    ...r.closers.map((c) => ({ perfil_id: c.perfil_id, nome: c.nome, papel: "closer", valor: c.valor, detalhe: c })),
    ...r.sdrs.map((s) => ({ perfil_id: s.perfil_id, nome: s.nome, papel: "sdr", valor: s.valor, detalhe: s })),
  ];
  const { data, error } = await criarClienteAdmin().rpc("gravar_fechamento", {
    p_mes: `${mes}-01`,
    p_quem: quem,
    p_linhas: linhas,
    p_total: r.total,
  });
  if (error) throw new Error(error.message);
  return Boolean(data);
}
