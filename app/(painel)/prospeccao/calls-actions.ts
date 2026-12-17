"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { atualizarAgendas, refletirCall } from "@/lib/google-sincronia";
import { usuarioDoInstagram } from "@/lib/instagram";
import { obterSessao } from "@/lib/sessao";
import { instanteDeBrasilia, mensagemDeErro } from "@/lib/vendas";

export type Resultado = { erro?: string; ok?: string };

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "").trim();

async function daSdr() {
  const sessao = await obterSessao();
  return sessao.perfil?.papel === "sdr" ? sessao : null;
}

// Um formulário só para os três casos: lead novo, lead que voltou para marcar
// e remarcação a pedido do lead. "Aceitou sem horário" grava sem closer.
export async function agendar(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daSdr();
  if (!sessao) return { erro: "Só a SDR agenda calls." };
  const { supabase } = sessao;

  const lead = texto(f, "lead") || null;
  const remarcar = texto(f, "remarcar") === "sim";
  const semHorario = texto(f, "modo") === "sem-horario";
  const dadosDoLead = {
    p_nome: texto(f, "nome"),
    p_whatsapp: texto(f, "whatsapp"),
    p_instagram: usuarioDoInstagram(texto(f, "instagram")),
    p_email: texto(f, "email"),
    p_origem: texto(f, "origem") || "seguidor",
    p_perfil: texto(f, "perfil"),
    p_observacao: texto(f, "observacao"),
  };

  let error;
  let aviso: string;
  let marcada: string | null = null;
  if (semHorario) {
    if (lead) return { erro: "Esse lead já está com você. Use Minhas calls." };
    const quando = texto(f, "retomar_dia") && texto(f, "retomar_hora")
      ? instanteDeBrasilia(texto(f, "retomar_dia"), texto(f, "retomar_hora"))
      : null;
    ({ error } = await supabase.rpc("registrar_aceite", { ...dadosDoLead, p_retomar_em: quando }));
    aviso = "aceite";
  } else {
    const closer = texto(f, "closer");
    const inicio = texto(f, "inicio");
    if (!closer || !inicio) return { erro: "Escolha um horário." };
    // Confere a agenda Google da closer agora (compromisso novo ocupa o horário).
    await atualizarAgendas([closer], 0.5);
    if (remarcar && lead) {
      ({ error } = await supabase.rpc("remarcar_call", {
        p_lead: lead,
        p_closer: closer,
        p_inicio: inicio,
        p_motivo: texto(f, "motivo"),
      }));
      aviso = "remarcada";
      marcada = lead;
    } else {
      let id;
      ({ data: id, error } = await supabase.rpc("agendar_call", {
        p_lead: lead,
        ...dadosDoLead,
        p_closer: closer,
        p_inicio: inicio,
      }));
      aviso = "agendada";
      marcada = id ? String(id) : null;
    }
  }
  if (error) return { erro: mensagemDeErro(error) };
  // Evento na agenda Google da closer, com Meet (se ela estiver conectada).
  if (marcada) await refletirCall(marcada);

  revalidatePath("/prospeccao", "layout");
  // Depois de agendar, a tela mostra o quadro "NOVA CALL AGENDADA" para copiar.
  redirect(`/prospeccao/calls?ok=${aviso}${aviso === "agendada" && marcada ? `&nova=${marcada}` : ""}`);
}

// Preparação da call (grupo criado, link enviado, confirmada). A tela já mudou
// na hora; a ação só grava e avisa se falhou.
export async function marcarPreparo(lead: string, item: "grupo" | "link" | "confirmada", feito: boolean): Promise<Resultado> {
  const sessao = await daSdr();
  if (!sessao) return { erro: "Só a SDR marca a preparação." };
  const { error } = await sessao.supabase.rpc("marcar_preparo", { p_lead: lead, p_item: item, p_feito: feito });
  return error ? { erro: "Não gravou. Confira a internet e tente de novo." } : {};
}

export async function salvarGrupoLink(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daSdr();
  if (!sessao) return { erro: "Só a SDR salva o link do grupo." };
  const { error } = await sessao.supabase.rpc("salvar_grupo_link", { p_lead: texto(f, "lead"), p_link: texto(f, "link") });
  if (error) return { erro: error.message.includes("LINK_INVALIDO") ? "Cole o link completo do grupo (começa com https://)." : mensagemDeErro(error) };
  revalidatePath("/prospeccao/calls");
  return { ok: "Link do grupo salvo." };
}

// O lead pediu para mudar, mas ainda não escolheu outro horário: a call sai da
// agenda da closer (e do Google) e volta para "Calls para marcar".
export async function liberarHorario(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daSdr();
  if (!sessao) return { erro: "Só a SDR muda isso." };
  const lead = texto(f, "lead");
  const { error } = await sessao.supabase.rpc("pedir_remarcacao", { p_lead: lead, p_motivo: texto(f, "motivo") });
  if (error) return { erro: mensagemDeErro(error) };
  await refletirCall(lead);
  revalidatePath("/prospeccao", "layout");
  redirect("/prospeccao/calls?ok=liberada");
}

export async function mudarRetomar(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daSdr();
  if (!sessao) return { erro: "Só a SDR muda isso." };
  const dia = texto(f, "dia");
  const hora = texto(f, "hora") || "10:00";
  if (!dia) return { erro: "Escolha o dia." };
  const { error } = await sessao.supabase.rpc("mudar_retomar", {
    p_lead: texto(f, "lead"),
    p_quando: instanteDeBrasilia(dia, hora),
  });
  if (error) return { erro: mensagemDeErro(error) };
  revalidatePath("/prospeccao/calls");
  return { ok: "Data de retomar salva." };
}

export async function desistir(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daSdr();
  if (!sessao) return { erro: "Só a SDR muda isso." };
  const { error } = await sessao.supabase.rpc("marcar_desistencia", {
    p_lead: texto(f, "lead"),
    p_motivo: texto(f, "motivo"),
  });
  if (error) return { erro: mensagemDeErro(error) };
  // O lead sai da lista em que estava: o aviso vai no topo da página.
  revalidatePath("/prospeccao/calls");
  redirect("/prospeccao/calls?ok=desistiu");
}

export async function transferir(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daSdr();
  if (!sessao) return { erro: "Só a SDR transfere." };
  const { error } = await sessao.supabase.rpc("transferir_lead", {
    p_lead: texto(f, "lead"),
    p_para: texto(f, "para"),
    p_recado: texto(f, "recado"),
  });
  if (error) return { erro: mensagemDeErro(error) };
  revalidatePath("/prospeccao", "layout");
  redirect("/prospeccao/calls?ok=transferido");
}

// Segura closer + horário por alguns minutos enquanto a SDR negocia com o lead.
export async function reservar(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daSdr();
  if (!sessao) return { erro: "Só a SDR reserva horário." };
  const closer = texto(f, "closer");
  const inicio = texto(f, "inicio");
  if (!closer || !inicio) return { erro: "Escolha um horário para reservar." };
  if (!texto(f, "nome")) return { erro: "Escreva o nome do lead para reservar." };
  await atualizarAgendas([closer], 0.5);
  const { error } = await sessao.supabase.rpc("reservar_horario", {
    p_closer: closer,
    p_inicio: inicio,
    p_minutos: Number(texto(f, "minutos")) || 30,
    p_nome: texto(f, "nome"),
    p_whatsapp: texto(f, "whatsapp"),
  });
  if (error) return { erro: mensagemDeErro(error) };
  revalidatePath("/prospeccao", "layout");
  return { ok: "Horário reservado para você. Agende antes de vencer, ou solte em Minhas calls." };
}

export async function soltarReserva(id: string): Promise<Resultado> {
  const sessao = await daSdr();
  if (!sessao) return { erro: "Só a SDR solta a reserva." };
  const { error } = await sessao.supabase.rpc("soltar_reserva", { p_reserva: id });
  if (error) return { erro: mensagemDeErro(error) };
  revalidatePath("/prospeccao", "layout");
  return { ok: "Reserva solta." };
}
