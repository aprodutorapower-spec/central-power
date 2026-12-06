"use server";

import { revalidatePath } from "next/cache";
import { refletirCall } from "@/lib/google-sincronia";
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
  await refletirCall(texto(f, "lead"));
  return pronto("Venda registrada.");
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
    p_instagram: texto(f, "instagram"),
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
