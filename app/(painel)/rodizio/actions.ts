"use server";

import { revalidatePath } from "next/cache";
import { obterSessao } from "@/lib/sessao";
import { erroDoRodizio, gravacaoValida } from "@/lib/rodizio";
import { instanteDeBrasilia } from "@/lib/vendas";

export type Resultado = { erro?: string; ok?: string };

// Estrategista e admin; o banco confere as regras do rodízio e quem pode o quê.
async function sessaoDoRodizio() {
  const sessao = await obterSessao();
  const papel = sessao.perfil?.papel;
  return papel === "admin" || papel === "estrategista" ? sessao : null;
}

function atualizar() {
  revalidatePath("/rodizio");
  revalidatePath("/clientes", "layout");
}

export async function assumirCall(parceria: string, mes: number, estrategista: string | null): Promise<Resultado> {
  const sessao = await sessaoDoRodizio();
  if (!sessao) return { erro: "Sem permissão." };
  const { error } = await sessao.supabase.rpc("assumir_call_rodizio", {
    p_parceria: parceria,
    p_mes: mes,
    p_estrategista: estrategista,
  });
  if (error) return { erro: erroDoRodizio(error) };
  atualizar();
  return { ok: "Call marcada no rodízio." };
}

export async function tirarCall(id: string): Promise<Resultado> {
  const sessao = await sessaoDoRodizio();
  if (!sessao) return { erro: "Sem permissão." };
  const { error } = await sessao.supabase.rpc("desistir_call_rodizio", { p_call: id });
  if (error) return { erro: erroDoRodizio(error) };
  atualizar();
  return { ok: "Call tirada do rodízio." };
}

// Data e hora digitadas no formulário (horário de Brasília).
function instante(f: FormData) {
  const data = String(f.get("data") ?? "");
  const hora = String(f.get("hora") ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(data) && /^\d{2}:\d{2}$/.test(hora) ? instanteDeBrasilia(data, hora) : null;
}

export async function marcarCall(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await sessaoDoRodizio();
  if (!sessao) return { erro: "Sem permissão." };
  const quando = instante(f);
  if (!quando) return { erro: "Escolha o dia e o horário." };
  const { error } = await sessao.supabase.rpc("marcar_call_rodizio", { p_call: String(f.get("call") ?? ""), p_quando: quando });
  if (error) return { erro: erroDoRodizio(error) };
  atualizar();
  return { ok: "Dia e horário salvos." };
}

export async function concluirCall(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await sessaoDoRodizio();
  if (!sessao) return { erro: "Sem permissão." };
  const quando = instante(f);
  if (!quando) return { erro: "Informe o dia e o horário em que a call aconteceu." };
  const gravacao = String(f.get("gravacao") ?? "").trim();
  if (!gravacaoValida(gravacao)) return { erro: "Cole o link completo da gravação (começando com https://)." };
  const { error } = await sessao.supabase.rpc("concluir_call_rodizio", {
    p_call: String(f.get("call") ?? ""),
    p_realizada: quando,
    p_gravacao: gravacao,
    p_indicacoes: f.get("indicacoes") === "on",
    p_assunto: String(f.get("assunto") ?? ""),
  });
  if (error) return { erro: erroDoRodizio(error) };
  atualizar();
  return { ok: "Call registrada como feita." };
}

export async function definirQuemFaz(perfil: string, faz: boolean): Promise<Resultado> {
  const sessao = await sessaoDoRodizio();
  if (!sessao || sessao.perfil?.papel !== "admin") return { erro: "Só o admin escolhe quem faz as calls." };
  const { error } = await sessao.supabase.rpc("definir_faz_rodizio", { p_perfil: perfil, p_faz: faz });
  if (error) return { erro: erroDoRodizio(error) };
  atualizar();
  return { ok: "Salvo." };
}
