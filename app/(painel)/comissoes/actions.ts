"use server";

import { revalidatePath } from "next/cache";
import type { Regras } from "@/lib/comissoes";
import { fecharMes } from "@/lib/comissoes-servidor";
import { formatarData } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import { mensagemDeErro } from "@/lib/vendas";

export type Resultado = { erro?: string; ok?: string };

async function doAdmin() {
  const sessao = await obterSessao();
  return sessao.perfil?.papel === "admin" ? sessao : null;
}

export async function marcarParcela(lead: string, dia: string | null): Promise<Resultado> {
  const sessao = await doAdmin();
  if (!sessao) return { erro: "Só o admin marca a parcela." };
  const { error } = await sessao.supabase.rpc("marcar_parcela_paga", { p_lead: lead, p_dia: dia });
  if (error) return { erro: mensagemDeErro(error) };
  revalidatePath("/comissoes");
  return { ok: dia ? `1ª parcela paga em ${formatarData(dia)}.` : "Marcação desfeita." };
}

export async function fechar(mes: string): Promise<Resultado> {
  const sessao = await doAdmin();
  if (!sessao?.perfil) return { erro: "Só o admin fecha o mês." };
  try {
    const fechou = await fecharMes(mes, sessao.perfil.id);
    revalidatePath("/comissoes");
    return fechou ? { ok: "Mês fechado. Os valores ficaram gravados." } : { erro: "Esse mês já está fechado." };
  } catch (erro) {
    return { erro: `Não consegui fechar: ${erro instanceof Error ? erro.message : erro}` };
  }
}

export async function reabrir(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doAdmin();
  if (!sessao) return { erro: "Só o admin reabre o mês." };
  const { error } = await sessao.supabase.rpc("reabrir_mes", {
    p_mes: `${String(f.get("mes"))}-01`,
    p_motivo: String(f.get("motivo") ?? "").trim(),
  });
  if (error) return { erro: mensagemDeErro(error) };
  revalidatePath("/comissoes");
  return { ok: "Mês reaberto. Os valores voltam a ser calculados até você fechar de novo." };
}

// Números digitados em % viram fração; dinheiro e quantidade ficam como estão.
const numero = (f: FormData, campo: string) => {
  const v = Number(String(f.get(campo) ?? "").replace(",", "."));
  return Number.isFinite(v) && v >= 0 ? v : NaN;
};

export async function salvarRegras(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doAdmin();
  if (!sessao) return { erro: "Só o admin muda as regras." };
  const p = (c: string) => numero(f, c) / 100;
  const regras: Regras = {
    faixas: [0, 1, 2, 3].map((i) => ({ aPartirDe: i === 0 ? 0 : p(`faixa${i}_de`), percentual: p(`faixa${i}_pct`) })),
    minimoCalls: numero(f, "minimoCalls"),
    cheiasParaTopo: p("cheiasParaTopo"),
    percentualReferido: p("percentualReferido"),
    sdrPorVenda: numero(f, "sdrPorVenda"),
    sdrPorVendaIndicacao: numero(f, "sdrPorVendaIndicacao"),
    bonusAgendados: [0, 1].map((i) => ({ minimo: numero(f, `ag${i}_min`), valor: numero(f, `ag${i}_valor`) })),
    bonusComparecimento: [0, 1].map((i) => ({ minimo: p(`comp${i}_min`), valor: numero(f, `comp${i}_valor`) })),
    comparecimentoQueZera: p("comparecimentoQueZera"),
  };
  if (JSON.stringify(regras).includes("null")) return { erro: "Preencha todos os campos com números." };
  const faixas = regras.faixas.map((x) => x.aPartirDe);
  if (faixas.some((x, i) => i > 0 && x <= faixas[i - 1])) return { erro: "As faixas de conversão precisam subir em ordem." };
  const { data, error } = await sessao.supabase.rpc("salvar_regras_comissao", { p_regras: regras });
  if (error) return { erro: mensagemDeErro(error) };
  revalidatePath("/comissoes", "layout");
  return { ok: `Regras salvas. Valem a partir de ${formatarData(String(data))}; o mês atual não muda.` };
}
