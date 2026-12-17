"use server";

import { revalidatePath } from "next/cache";
import { DIAS_DA_AGENDA, type Horario } from "@/lib/agenda-closers";
import { hoje, somarDias } from "@/lib/datas";
import { atualizarAgendas, refletirCall } from "@/lib/google-sincronia";
import { usuarioDoInstagram } from "@/lib/instagram";
import { obterSessao } from "@/lib/sessao";
import { mensagemDeErro, numeroBR, textoDoEvento } from "@/lib/vendas";
import { equipeDeVendas } from "../dados-vendas";

export type Resultado = { erro?: string; ok?: string };

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "").trim();

// Closer mexe nos próprios leads; admin, em todos. Quem confere é o banco.
async function doQuadro() {
  const sessao = await obterSessao();
  const papel = sessao.perfil?.papel;
  return papel === "closer" || papel === "admin" ? sessao : null;
}

function pronto(ok: string): Resultado {
  revalidatePath("/crm");
  return { ok };
}

// Status simples (sem dados extras). Venda e Perdido têm formulário próprio.
export async function mudarStatus(lead: string, status: string): Promise<Resultado> {
  const sessao = await doQuadro();
  if (!sessao) return { erro: "Sem permissão." };
  const { error } = await sessao.supabase.rpc("mudar_status_lead", { p_lead: lead, p_status: status });
  if (error) return { erro: mensagemDeErro(error) };
  // Na agenda Google: "#" no título se não compareceu; Remarcar tira o evento.
  await refletirCall(lead);
  return pronto("Status atualizado.");
}

export async function registrarVenda(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doQuadro();
  if (!sessao) return { erro: "Sem permissão." };
  // "c:<id>" é condição da oferta; "p:<id>" é condição aprovada só para esta venda.
  const escolha = texto(f, "condicao");
  const { error } = await sessao.supabase.rpc("registrar_venda", {
    p_lead: texto(f, "lead"),
    p_condicao: escolha.startsWith("c:") ? escolha.slice(2) : null,
    p_pedido: escolha.startsWith("p:") ? escolha.slice(2) : null,
    p_entrada_como: texto(f, "entrada_como"),
    p_primeira_parcela: texto(f, "primeira_parcela") || null,
    p_referido: f.get("referido") === "sim",
  });
  if (error) return { erro: mensagemDeErro(error) };
  // O que o closer contou vai para a ficha do cliente de parceria (criada pelo gatilho).
  if (texto(f, "objetivo") || texto(f, "contexto")) {
    await sessao.supabase.rpc("notas_da_venda", {
      p_lead: texto(f, "lead"),
      p_objetivo: texto(f, "objetivo"),
      p_contexto: texto(f, "contexto"),
    });
  }
  await refletirCall(texto(f, "lead"));
  return pronto("Venda registrada. O cliente já entrou em Clientes de parceria.");
}

// Corrige uma venda já registrada (Ricardo, 15/12/2026). Closer da venda ou admin.
export async function editarVenda(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doQuadro();
  if (!sessao) return { erro: "Sem permissão." };
  const escolha = texto(f, "condicao");
  const tabela = escolha.startsWith("c:");
  const lead = texto(f, "lead");
  const { error } = await sessao.supabase.rpc("editar_venda", {
    p_lead: lead,
    p_dia_venda: texto(f, "dia_venda") || null,
    p_oferta: texto(f, "oferta") || null,
    p_condicao: tabela ? escolha.slice(2) : null,
    p_entrada: tabela ? null : (numeroBR(texto(f, "entrada")) ?? 0),
    p_parcelas: tabela ? null : Number.parseInt(texto(f, "parcelas") || "0", 10) || 0,
    p_valor_parcela: tabela ? null : (numeroBR(texto(f, "valor_parcela")) ?? 0),
    p_meio: tabela ? null : texto(f, "meio"),
    p_entrada_como: texto(f, "entrada_como"),
    p_primeira_parcela: texto(f, "primeira_parcela") || null,
    p_referido: f.get("referido") === "sim",
  });
  if (error) return { erro: mensagemDeErro(error) };
  revalidatePath("/clientes", "layout");
  revalidatePath("/acompanhamento");
  revalidatePath("/relatorios", "layout");
  revalidatePath("/comissoes");
  revalidatePath("/painel-vendas");
  return pronto("Venda corrigida.");
}

export async function marcarPerdido(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doQuadro();
  if (!sessao) return { erro: "Sem permissão." };
  const { error } = await sessao.supabase.rpc("marcar_perdido", {
    p_lead: texto(f, "lead"),
    p_motivo: texto(f, "motivo"),
    p_obs: texto(f, "obs"),
    p_followup: texto(f, "followup"),
    p_zoom: f.get("zoom") === "sim",
  });
  if (error) return { erro: mensagemDeErro(error) };
  // Perdido antes da call libera o horário na agenda Google.
  await refletirCall(texto(f, "lead"));
  return pronto("Marcado como perdido.");
}

export async function salvarFicha(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doQuadro();
  if (!sessao) return { erro: "Sem permissão." };
  const { error } = await sessao.supabase.rpc("salvar_ficha", {
    p_lead: texto(f, "lead"),
    p_nome: texto(f, "nome"),
    p_whatsapp: texto(f, "whatsapp"),
    p_instagram: usuarioDoInstagram(texto(f, "instagram")),
    p_email: "",
    p_proposta: numeroBR(texto(f, "proposta")),
    p_obs_closer: texto(f, "obs_closer"),
  });
  if (error) return { erro: mensagemDeErro(error) };
  return pronto("Ficha salva.");
}

export type LinhaDoHistorico = { quando: string; quem: string; texto: string };

// Histórico do lead, lido quando a ficha abre (o banco só devolve o de leads visíveis).
export async function historicoDoLead(lead: string): Promise<LinhaDoHistorico[]> {
  const sessao = await doQuadro();
  if (!sessao) return [];
  const [{ data }, { nomes }] = await Promise.all([
    sessao.supabase
      .from("lead_eventos")
      .select("tipo, de_status, para_status, detalhe, quem, criado_em")
      .eq("lead_id", lead)
      .order("criado_em", { ascending: false }),
    equipeDeVendas(sessao.supabase, sessao.perfil?.papel === "admin"),
  ]);
  return (data ?? []).map((e) => ({
    quando: e.criado_em,
    quem: e.quem
      ? (nomes[e.quem] ?? "")
      : e.detalhe?.origem === "google"
        ? "Google Agenda"
        : e.detalhe?.origem === "automatico"
          ? "Automático"
          : "",
    texto: textoDoEvento(e, nomes),
  }));
}

// Remarcar pelo closer (Ricardo, 11/12/2026): horários livres da agenda do
// closer da call nos próximos 14 dias, lidos da mesma fonte da tela da SDR.
export async function horariosParaRemarcar(lead: string): Promise<{ erro?: string; horarios?: string[] }> {
  const sessao = await doQuadro();
  if (!sessao) return { erro: "Sem permissão." };
  const { data: call } = await sessao.supabase
    .from("leads")
    .select("closer_id, inicio, status")
    .eq("id", lead)
    .maybeSingle();
  if (!call?.closer_id || call.status !== "agendado") return { erro: "Essa call não está mais agendada. Recarregue a página." };
  // Compromisso novo no Google ocupa o horário: lê a agenda antes de mostrar.
  await atualizarAgendas([call.closer_id], 0.5);
  const dia = hoje();
  const { data, error } = await sessao.supabase.rpc("horarios", { p_de: dia, p_ate: somarDias(dia, DIAS_DA_AGENDA) });
  if (error) return { erro: mensagemDeErro(error) };
  return {
    horarios: ((data ?? []) as Horario[])
      .filter((h) => h.closer_id === call.closer_id && h.situacao === "livre")
      .map((h) => h.inicio)
      .sort(),
  };
}

export async function remarcarPeloCloser(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doQuadro();
  if (!sessao) return { erro: "Sem permissão." };
  const lead = texto(f, "lead");
  const inicio = texto(f, "inicio");
  if (!inicio) return { erro: "Escolha o novo horário." };
  const { error } = await sessao.supabase.rpc("remarcar_pelo_closer", {
    p_lead: lead,
    p_inicio: inicio,
    p_motivo: texto(f, "motivo"),
  });
  if (error) return { erro: mensagemDeErro(error) };
  // Muda o horário do evento na Google Agenda (o lead convidado recebe o aviso).
  await refletirCall(lead);
  revalidatePath("/prospeccao", "layout");
  return pronto("Call remarcada. A agenda do Google já foi atualizada.");
}
