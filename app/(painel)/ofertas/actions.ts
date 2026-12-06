"use server";

import { revalidatePath } from "next/cache";
import { obterSessao } from "@/lib/sessao";
import { mensagemDeErro, numeroBR } from "@/lib/vendas";

export type Resultado = { erro?: string; ok?: string };

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "").trim();
const marcado = (f: FormData, campo: string) => f.get(campo) === "sim";

async function doAdmin() {
  const sessao = await obterSessao();
  return sessao.perfil?.papel === "admin" ? sessao : null;
}

function pronto(ok: string): Resultado {
  revalidatePath("/ofertas");
  revalidatePath("/crm");
  return { ok };
}

// Oferta: nome, etiqueta, entregáveis (um por linha) e se está ativa.
export async function salvarOferta(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doAdmin();
  if (!sessao) return { erro: "Só o admin edita ofertas." };
  const id = texto(f, "id");
  const nome = texto(f, "nome");
  if (!nome) return { erro: "Informe o nome da oferta." };
  const dados = {
    nome,
    tag: texto(f, "tag"),
    entregaveis: texto(f, "entregaveis")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
    ativa: id ? marcado(f, "ativa") : true,
  };
  const { error } = id
    ? await sessao.supabase.from("ofertas").update(dados).eq("id", id)
    : await sessao.supabase.from("ofertas").insert({ ...dados, ordem: 50 });
  if (error) return { erro: "Não foi possível salvar a oferta." };
  return pronto(id ? "Oferta salva." : "Oferta criada. Agora adicione as condições.");
}

export async function salvarCondicao(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doAdmin();
  if (!sessao) return { erro: "Só o admin edita condições." };
  const id = texto(f, "id");
  const ofertaId = texto(f, "oferta_id");
  const entrada = numeroBR(texto(f, "entrada")) ?? 0;
  const parcelas = Math.round(numeroBR(texto(f, "parcelas")) ?? 0);
  const valor = numeroBR(texto(f, "valor_parcela")) ?? 0;
  if (!texto(f, "nome")) return { erro: "Dê um nome para a condição." };
  if (entrada <= 0 && (parcelas <= 0 || valor <= 0)) {
    return { erro: "Informe a entrada ou as parcelas com valor." };
  }
  const dados = {
    nome: texto(f, "nome"),
    entrada,
    parcelas,
    valor_parcela: parcelas ? valor : 0,
    carencia_meses: Math.round(numeroBR(texto(f, "carencia")) ?? 0),
    meio: texto(f, "meio") || "PIX/boleto",
    padrao: marcado(f, "padrao"),
    mais_fecha: marcado(f, "mais_fecha"),
    entrada_no_cartao: marcado(f, "entrada_no_cartao"),
    observacao: texto(f, "observacao"),
    ativa: id ? marcado(f, "ativa") : true,
  };
  const { supabase } = sessao;
  const { data, error } = id
    ? await supabase.from("oferta_condicoes").update(dados).eq("id", id).select("id").single()
    : await supabase
        .from("oferta_condicoes")
        .insert({ ...dados, oferta_id: ofertaId, ordem: 50 })
        .select("id")
        .single();
  if (error || !data) return { erro: "Não foi possível salvar. Confira os números." };
  // Só uma condição padrão por oferta (é a que já vem marcada na venda).
  if (dados.padrao) {
    await supabase
      .from("oferta_condicoes")
      .update({ padrao: false })
      .eq("oferta_id", ofertaId)
      .neq("id", data.id);
  }
  return pronto("Condição salva.");
}

export async function decidirPedido(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doAdmin();
  if (!sessao) return { erro: "Só o admin decide pedidos." };
  const { error } = await sessao.supabase.rpc("decidir_pedido", {
    p_pedido: texto(f, "pedido"),
    p_decisao: texto(f, "decisao"),
  });
  if (error) return { erro: mensagemDeErro(error) };
  return pronto("Decisão salva.");
}

export async function pedirCondicao(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await obterSessao();
  if (sessao.perfil?.papel !== "closer") return { erro: "Só a closer pede condição." };
  const motivo = texto(f, "motivo");
  if (!motivo) return { erro: "Explique o motivo do pedido." };
  const entrada = numeroBR(texto(f, "entrada")) ?? 0;
  const parcelas = Math.round(numeroBR(texto(f, "parcelas")) ?? 0);
  const valor = numeroBR(texto(f, "valor_parcela")) ?? 0;
  if (entrada <= 0 && (parcelas <= 0 || valor <= 0)) {
    return { erro: "Informe a entrada ou as parcelas com valor." };
  }
  const { error } = await sessao.supabase.rpc("pedir_condicao", {
    p_oferta: texto(f, "oferta"),
    p_entrada: entrada,
    p_parcelas: parcelas,
    p_valor: parcelas ? valor : 0,
    p_meio: texto(f, "meio"),
    p_motivo: motivo,
  });
  if (error) return { erro: mensagemDeErro(error) };
  return pronto("Pedido enviado. O admin decide e a resposta aparece em Meus pedidos.");
}

export async function salvarMotivo(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doAdmin();
  if (!sessao) return { erro: "Só o admin edita motivos." };
  const id = texto(f, "id");
  const textoDoMotivo = texto(f, "texto");
  if (!textoDoMotivo) return { erro: "Escreva o motivo." };
  const dados = { texto: textoDoMotivo, sem_call: marcado(f, "sem_call"), ativo: id ? marcado(f, "ativo") : true };
  const { error } = id
    ? await sessao.supabase.from("motivos_perda").update(dados).eq("id", id)
    : await sessao.supabase.from("motivos_perda").insert({ ...dados, ordem: 50 });
  if (error) return { erro: "Não foi possível salvar o motivo." };
  return pronto(id ? "Motivo salvo." : "Motivo adicionado.");
}
