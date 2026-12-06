"use server";

import { revalidatePath } from "next/cache";
import type { Faixa } from "@/lib/agenda-closers";
import { obterSessao } from "@/lib/sessao";
import { instanteDeBrasilia, mensagemDeErro } from "@/lib/vendas";

export type Resultado = { erro?: string; ok?: string };

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "").trim();

// Closer mexe na própria agenda; admin, em qualquer uma. Quem confere é o banco.
async function daAgenda() {
  const sessao = await obterSessao();
  const papel = sessao.perfil?.papel;
  return papel === "closer" || papel === "admin" ? sessao : null;
}

function pronto(ok: string): Resultado {
  revalidatePath("/horarios");
  revalidatePath("/agendas");
  revalidatePath("/prospeccao/agendar");
  return { ok };
}

export async function salvarHorarios(
  closer: string,
  faixas: Faixa[],
  duracao: number,
  intervalo: number,
): Promise<Resultado> {
  const sessao = await daAgenda();
  if (!sessao) return { erro: "Sem permissão." };
  const { error } = await sessao.supabase.rpc("salvar_horarios", {
    p_closer: closer,
    p_faixas: faixas,
    p_duracao: duracao,
    p_intervalo: intervalo,
  });
  if (error) return { erro: mensagemDeErro(error) };
  return pronto("Horários salvos. As SDRs já veem a agenda nova.");
}

export async function bloquear(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daAgenda();
  if (!sessao) return { erro: "Sem permissão." };
  const dia = texto(f, "dia");
  const de = texto(f, "de");
  const ate = texto(f, "ate");
  if (!dia || !de || !ate) return { erro: "Informe o dia e o horário." };
  const { error } = await sessao.supabase.rpc("bloquear_horario", {
    p_closer: texto(f, "closer"),
    p_inicio: instanteDeBrasilia(dia, de),
    p_fim: instanteDeBrasilia(dia, ate),
    p_motivo: texto(f, "motivo"),
  });
  if (error) return { erro: mensagemDeErro(error) };
  return pronto("Horário bloqueado.");
}

export async function desbloquear(id: string): Promise<Resultado> {
  const sessao = await daAgenda();
  if (!sessao) return { erro: "Sem permissão." };
  const { error } = await sessao.supabase.rpc("desbloquear_horario", { p_bloqueio: id });
  if (error) return { erro: mensagemDeErro(error) };
  return pronto("Bloqueio removido.");
}
