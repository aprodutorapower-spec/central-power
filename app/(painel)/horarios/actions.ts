"use server";

import { revalidatePath } from "next/cache";
import type { Faixa } from "@/lib/agenda-closers";
import { revogar } from "@/lib/google";
import { bloquearNoGoogle, desbloquearNoGoogle, lerAgora } from "@/lib/google-sincronia";
import { obterSessao } from "@/lib/sessao";
import { criarClienteAdmin } from "@/lib/supabase/admin";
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
  const { data: id, error } = await sessao.supabase.rpc("bloquear_horario", {
    p_closer: texto(f, "closer"),
    p_inicio: instanteDeBrasilia(dia, de),
    p_fim: instanteDeBrasilia(dia, ate),
    p_motivo: texto(f, "motivo"),
  });
  if (error) return { erro: mensagemDeErro(error) };
  // Com a agenda conectada, o bloqueio também vira evento "Bloqueado" no Google.
  const google = await bloquearNoGoogle(String(id));
  return pronto(
    google === "ok"
      ? "Horário bloqueado, também na Google Agenda."
      : google === "erro"
        ? "Horário bloqueado aqui, mas não consegui criar o evento no Google. A próxima leitura avisa se a conexão caiu."
        : "Horário bloqueado.",
  );
}

export async function desbloquear(id: string): Promise<Resultado> {
  const sessao = await daAgenda();
  if (!sessao) return { erro: "Sem permissão." };
  const { data: bloqueio } = await sessao.supabase
    .from("bloqueios")
    .select("closer_id, google_evento_id")
    .eq("id", id)
    .maybeSingle();
  const { error } = await sessao.supabase.rpc("desbloquear_horario", { p_bloqueio: id });
  if (error) return { erro: mensagemDeErro(error) };
  if (bloqueio?.google_evento_id) await desbloquearNoGoogle(bloqueio.closer_id, bloqueio.google_evento_id);
  return pronto("Bloqueio removido.");
}

// Lê a Google Agenda agora (a closer, a dela; o admin, a de qualquer closer).
export async function atualizarGoogle(closer: string): Promise<Resultado> {
  const sessao = await daAgenda();
  if (!sessao) return { erro: "Sem permissão." };
  if (sessao.perfil?.papel !== "admin" && closer !== sessao.perfil?.id) return { erro: "Sem permissão." };
  await lerAgora([closer]);
  return pronto("Agenda lida agora.");
}

// Desliga a Google Agenda da própria closer: tira a autorização no Google e
// apaga os eventos guardados. As calls continuam marcadas na Central.
export async function desconectarGoogle(): Promise<Resultado> {
  const sessao = await daAgenda();
  const eu = sessao?.perfil?.id;
  if (!eu) return { erro: "Sem permissão." };
  const admin = criarClienteAdmin();
  const { data } = await admin.from("google_conexoes").select("refresh_cifrado").eq("perfil_id", eu).maybeSingle();
  if (data) await revogar(data.refresh_cifrado).catch(() => null);
  await admin.from("google_conexoes").delete().eq("perfil_id", eu);
  await admin.from("eventos_google").delete().eq("closer_id", eu);
  return pronto("Google Agenda desconectada.");
}

// Link da página de agendamento do Google: a Central confere todo dia se os
// horários de lá batem com os daqui (lib/conferencia-agenda.ts).
export async function salvarPagina(closer: string, link: string): Promise<Resultado> {
  const sessao = await daAgenda();
  if (!sessao) return { erro: "Sem permissão." };
  const limpo = link.trim();
  if (limpo && !/^https:\/\/(calendar\.google\.com\/calendar\/(u\/\d+\/)?appointments\/schedules\/[A-Za-z0-9_-]+|calendar\.app\.google\/[A-Za-z0-9_-]+)\/?$/.test(limpo)) {
    return {
      erro: "Esse não parece o link de uma página de agendamento do Google. Ele começa com https://calendar.app.google/ ou https://calendar.google.com/calendar/appointments/.",
    };
  }
  const { error } = await sessao.supabase.rpc("salvar_pagina_agendamento", { p_closer: closer, p_link: limpo });
  if (error) return { erro: mensagemDeErro(error) };
  return pronto(limpo ? "Link salvo. A próxima conferência já usa esta página." : "Link tirado. Esta agenda não será mais conferida.");
}

// Horário extra num dia só (pedido do time em 14/12/2026: as faixas da semana
// valem para sempre e às vezes o closer quer abrir só um dia). Entra na grade
// que a SDR vê; não cria nada no Google.
export async function liberarNoDia(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daAgenda();
  if (!sessao) return { erro: "Sem permissão." };
  const dia = texto(f, "dia");
  const de = texto(f, "de");
  const ate = texto(f, "ate");
  if (!dia || !de || !ate) return { erro: "Informe o dia e o horário." };
  const { error } = await sessao.supabase.rpc("liberar_horario", {
    p_closer: texto(f, "closer"),
    p_inicio: instanteDeBrasilia(dia, de),
    p_fim: instanteDeBrasilia(dia, ate),
  });
  if (error) return { erro: mensagemDeErro(error) };
  revalidatePath("/horarios-livres");
  revalidatePath("/prospeccao/agendar");
  return pronto("Horário liberado só nesse dia. As SDRs já veem.");
}

export async function tirarLiberacao(id: string): Promise<Resultado> {
  const sessao = await daAgenda();
  if (!sessao) return { erro: "Sem permissão." };
  const { error } = await sessao.supabase.rpc("apagar_liberacao", { p_liberacao: id });
  if (error) return { erro: mensagemDeErro(error) };
  revalidatePath("/horarios-livres");
  revalidatePath("/prospeccao/agendar");
  return pronto("Liberação tirada.");
}
