"use server";

import { revalidatePath } from "next/cache";
import { refletirCall } from "@/lib/google-sincronia";
import { usuarioDoInstagram } from "@/lib/instagram";
import { obterSessao } from "@/lib/sessao";
import { instanteDeBrasilia, mensagemDeErro, numeroBR } from "@/lib/vendas";

export type Resultado = { erro?: string; ok?: string; venda?: boolean };

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "").trim();
const inteiro = (v: string) => (v === "" ? null : Number.parseInt(v, 10));

// Lead lançado de uma vez (call marcada antes da Central, call feita, contrato ou venda). Quem confere tudo é o
// banco (lancar_lead): a SDR só lança no próprio nome, o closer também.
export async function lancarLead(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const { supabase, perfil } = await obterSessao();
  if (!perfil || !["sdr", "closer", "admin"].includes(perfil.papel)) return { erro: "Sem permissão." };
  const status = texto(f, "status");
  const venda = status === "venda";
  const dia = texto(f, "dia_call");
  const hora = texto(f, "hora_call");
  // "c:<id>" é condição da oferta; "outra" é condição combinada, digitada.
  const escolha = texto(f, "condicao");
  const outra = venda && escolha === "outra";

  const criarEvento = status === "agendado" && f.get("criar_evento") === "sim";
  const { data: lead, error } = await supabase.rpc("lancar_lead", {
    p_nome: texto(f, "nome"),
    p_whatsapp: texto(f, "whatsapp"),
    p_instagram: usuarioDoInstagram(texto(f, "instagram")),
    p_email: texto(f, "email"),
    p_origem: texto(f, "origem"),
    p_perfil: texto(f, "perfil"),
    p_observacao: texto(f, "observacao"),
    p_sdr: texto(f, "sdr") || null,
    p_closer: texto(f, "closer") || null,
    p_inicio: dia && hora ? instanteDeBrasilia(dia, hora) : null,
    p_status: status,
    p_obs_closer: texto(f, "obs_closer"),
    p_proposta: numeroBR(texto(f, "proposta")),
    p_oferta: venda ? texto(f, "oferta") || null : null,
    p_condicao: venda && escolha.startsWith("c:") ? escolha.slice(2) : null,
    p_entrada: outra ? (numeroBR(texto(f, "entrada")) ?? 0) : null,
    p_parcelas: outra ? (inteiro(texto(f, "parcelas")) ?? 0) : null,
    p_valor_parcela: outra ? (numeroBR(texto(f, "valor_parcela")) ?? 0) : null,
    p_meio: outra ? texto(f, "meio") : null,
    p_entrada_como: venda ? texto(f, "entrada_como") : null,
    p_primeira_parcela: venda ? texto(f, "primeira_parcela") || null : null,
    p_referido: venda && f.get("referido") === "sim",
    p_dia_venda: venda ? texto(f, "dia_venda") || null : null,
    p_objetivo: venda ? texto(f, "objetivo") : null,
    p_contexto: venda ? texto(f, "contexto") : null,
    p_criar_evento: criarEvento,
  });
  if (error) return { erro: mensagemDeErro(error) };
  // Call que ainda não estava no Google: cria o evento com Meet na agenda do closer.
  if (criarEvento && typeof lead === "string") await refletirCall(lead);
  revalidatePath("/crm");
  revalidatePath("/prospeccao", "layout");
  revalidatePath("/clientes", "layout");
  revalidatePath("/acompanhamento");
  return venda
    ? {
        ok: "Venda registrada. O cliente já entrou em Clientes de parceria, com as entregas e a linha do tempo contadas do dia da venda, e o estrategista foi avisado.",
        venda: true,
      }
    : status === "agendado"
      ? {
          ok: criarEvento
            ? "Call lançada. Ela já aparece no CRM do closer e o evento com Meet foi criado na agenda do Google dele."
            : "Call lançada. Ela já aparece no CRM do closer; a agenda do Google dele não foi mexida.",
        }
      : { ok: "Lead lançado. Ele já aparece no CRM do closer." };
}
