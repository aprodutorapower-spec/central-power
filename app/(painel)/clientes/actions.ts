"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { obterSessao } from "@/lib/sessao";
import { mensagemDeErro } from "@/lib/vendas";
import type { StatusEntrega } from "@/lib/entregas";

export type Resultado = { erro?: string; ok?: string };

// Estrategista e admin mexem nas entregas; o banco confere se o cliente é dele.
async function daEntrega() {
  const sessao = await obterSessao();
  const papel = sessao.perfil?.papel;
  return papel === "admin" || papel === "estrategista" ? sessao : null;
}

function atualizar(parceria: string) {
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${parceria}`);
}

export async function mudarEntrega(
  parceria: string,
  entrega: string,
  status: StatusEntrega,
  obs: string | null,
): Promise<Resultado> {
  const sessao = await daEntrega();
  if (!sessao) return { erro: "Só o estrategista e o admin mexem nas entregas." };
  const { error } = await sessao.supabase.rpc("mudar_entrega", { p_entrega: entrega, p_status: status, p_obs: obs });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: "Salvo." };
}

export async function salvarObservacao(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daEntrega();
  if (!sessao) return { erro: "Sem permissão." };
  const parceria = String(f.get("parceria"));
  const { error } = await sessao.supabase.rpc("salvar_obs_parceria", {
    p_parceria: parceria,
    p_obs: String(f.get("observacao") ?? ""),
  });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: "Anotações salvas." };
}

export async function registrarCall(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daEntrega();
  if (!sessao) return { erro: "Sem permissão." };
  const parceria = String(f.get("parceria"));
  const { error } = await sessao.supabase.rpc("registrar_call_parceria", {
    p_parceria: parceria,
    p_dia: String(f.get("dia") ?? "") || null,
    p_estrategista: String(f.get("estrategista") ?? "") || null,
    p_assunto: String(f.get("assunto") ?? ""),
  });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: "Call registrada." };
}

export async function apagarCall(parceria: string, call: string): Promise<Resultado> {
  const sessao = await daEntrega();
  if (!sessao) return { erro: "Sem permissão." };
  const { error } = await sessao.supabase.rpc("apagar_call_parceria", { p_call: call });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: "Call apagada." };
}

// Entrega extra (overdelivery): o que foi feito a mais pelo cliente.
export async function registrarExtra(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daEntrega();
  if (!sessao) return { erro: "Sem permissão." };
  const parceria = String(f.get("parceria"));
  const descricao = String(f.get("descricao") ?? "").trim();
  if (!descricao) return { erro: "Escreva a tarefa feita a mais." };
  const { error } = await sessao.supabase.rpc("registrar_extra", {
    p_parceria: parceria,
    p_dia: String(f.get("dia") ?? "") || null,
    p_descricao: descricao,
    p_minutos: null,
  });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: "Tarefa extra registrada." };
}

export async function apagarExtra(parceria: string, extra: string): Promise<Resultado> {
  const sessao = await daEntrega();
  if (!sessao) return { erro: "Sem permissão." };
  const { error } = await sessao.supabase.rpc("apagar_extra", { p_extra: extra });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: "Tarefa extra apagada." };
}

export async function trocarEstrategista(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await obterSessao();
  if (sessao.perfil?.papel !== "admin") return { erro: "Só o admin troca o estrategista." };
  const parceria = String(f.get("parceria"));
  const { error } = await sessao.supabase.rpc("trocar_estrategista_parceria", {
    p_parceria: parceria,
    p_estrategista: String(f.get("estrategista") ?? ""),
  });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: "Estrategista trocado. Ele foi avisado." };
}

export async function mudarStatusParceria(parceria: string, status: "ativa" | "encerrada"): Promise<Resultado> {
  const sessao = await obterSessao();
  if (sessao.perfil?.papel !== "admin") return { erro: "Só o admin encerra ou reabre a parceria." };
  const { error } = await sessao.supabase.rpc("mudar_status_parceria", { p_parceria: parceria, p_status: status });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: status === "encerrada" ? "Parceria encerrada." : "Parceria reaberta." };
}

export async function marcarAvisosLidos(): Promise<void> {
  const sessao = await obterSessao();
  if (!sessao.perfil) return;
  await sessao.supabase.rpc("marcar_notificacoes_lidas", { p_parceria: null });
  revalidatePath("/", "layout");
}

// Modelo das entregas (só admin; o banco também confere).
export async function salvarModelo(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await obterSessao();
  if (sessao.perfil?.papel !== "admin") return { erro: "Só o admin muda o modelo." };
  const id = String(f.get("id") ?? "");
  const titulo = String(f.get("titulo") ?? "").trim();
  if (!titulo) return { erro: "Escreva o nome da entrega." };
  const prazoTexto = String(f.get("prazo_dias") ?? "").trim();
  const prazo = prazoTexto === "" ? null : Number(prazoTexto);
  if (prazo !== null && (!Number.isInteger(prazo) || prazo < 0 || prazo > 365))
    return { erro: "O prazo é um número de dias entre 0 e 365, ou em branco." };
  const dados = {
    titulo: titulo.slice(0, 120),
    descricao: String(f.get("descricao") ?? "").trim().slice(0, 500),
    prazo_dias: prazo,
  };
  const { error } = id
    ? await sessao.supabase.from("entrega_modelos").update(dados).eq("id", id)
    : await sessao.supabase.from("entrega_modelos").insert({ ...dados, ordem: Number(f.get("ordem") ?? 99) });
  if (error) return { erro: "Não foi possível salvar. Tente de novo." };
  revalidatePath("/clientes/modelo");
  return { ok: id ? "Entrega salva." : "Entrega adicionada." };
}

// Link da guia do playbook oficial para um D (em branco: tira o link).
export async function salvarGuia(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await obterSessao();
  if (sessao.perfil?.papel !== "admin") return { erro: "Só o admin muda as guias." };
  const dia = Number(f.get("dia"));
  if (!Number.isInteger(dia) || dia < 0 || dia > 365) return { erro: "Dia inválido." };
  const url = String(f.get("url") ?? "").trim();
  const { supabase } = sessao;
  if (!url) {
    const { error } = await supabase.from("playbook_guias").delete().eq("dia", dia);
    if (error) return { erro: "Não foi possível tirar o link. Tente de novo." };
    revalidatePath("/clientes", "layout");
    return { ok: "Link tirado." };
  }
  if (!url.startsWith("https://docs.google.com/")) return { erro: "Cole o link do documento do Google (docs.google.com)." };
  if (!url.includes("tab=")) return { erro: "Esse link abre o documento, não a guia. Na guia do D, use os três pontinhos > Copiar link." };
  const { error } = await supabase.from("playbook_guias").upsert({ dia, url, atualizado_em: new Date().toISOString() });
  if (error) return { erro: "Não foi possível salvar. Tente de novo." };
  revalidatePath("/clientes", "layout");
  return { ok: "Link salvo." };
}

// Grava a ordem da lista inteira (assim itens com a mesma ordem não travam).
export async function reordenarModelo(ids: string[]) {
  const sessao = await obterSessao();
  if (sessao.perfil?.papel !== "admin") return;
  for (const [i, id] of ids.entries()) {
    await sessao.supabase.from("entrega_modelos").update({ ordem: i + 1 }).eq("id", id);
  }
  revalidatePath("/clientes/modelo");
}

export async function tirarModelo(id: string) {
  const sessao = await obterSessao();
  if (sessao.perfil?.papel !== "admin") return;
  // Desativa em vez de apagar: quem já recebeu a entrega continua com ela.
  await sessao.supabase.from("entrega_modelos").update({ ativo: false }).eq("id", id);
  revalidatePath("/clientes/modelo");
}

// Indicação registrada na ficha: vira lead da SDR (origem Indicação).
export async function registrarIndicacao(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daEntrega();
  if (!sessao) return { erro: "Sem permissão." };
  const parceria = String(f.get("parceria"));
  const liberal = f.get("liberal");
  if (liberal !== "sim" && liberal !== "nao") return { erro: "Diga se a pessoa é profissional liberal." };
  const { error } = await sessao.supabase.rpc("registrar_indicacao", {
    p_parceria: parceria,
    p_nome: String(f.get("nome") ?? ""),
    p_whatsapp: String(f.get("whatsapp") ?? ""),
    p_profissao: String(f.get("profissao") ?? ""),
    p_liberal: liberal === "sim",
  });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  revalidatePath("/acompanhamento");
  return { ok: "Indicação registrada. Ela já está na fila das SDRs para agendar a call." };
}

export async function invalidarIndicacao(parceria: string, lead: string, invalida: boolean): Promise<Resultado> {
  const sessao = await obterSessao();
  if (sessao.perfil?.papel !== "admin") return { erro: "Só o admin tira uma indicação da conta." };
  const { error } = await sessao.supabase.rpc("invalidar_indicacao", { p_lead: lead, p_invalida: invalida });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  revalidatePath("/acompanhamento");
  return { ok: invalida ? "Indicação tirada da conta." : "Indicação voltou para a conta." };
}

export async function marcarConcluida(parceria: string, concluida: boolean): Promise<Resultado> {
  const sessao = await obterSessao();
  if (sessao.perfil?.papel !== "admin") return { erro: "Só o admin marca a implementação como concluída." };
  const { error } = await sessao.supabase.rpc("marcar_parceria_concluida", { p_parceria: parceria, p_concluida: concluida });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  revalidatePath("/acompanhamento");
  return { ok: concluida ? "Marcado como concluído." : "Conclusão desfeita." };
}

export async function adicionarClienteAntigo(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await obterSessao();
  if (sessao.perfil?.papel !== "admin") return { erro: "Só o admin adiciona cliente antigo." };
  const { data, error } = await sessao.supabase.rpc("adicionar_cliente_antigo", {
    p_nome: String(f.get("nome") ?? ""),
    p_whatsapp: String(f.get("whatsapp") ?? ""),
    p_inicio: String(f.get("inicio") ?? "") || null,
    p_estrategista: String(f.get("estrategista") ?? "") || null,
    p_feitas: f.getAll("feitas").map(String),
  });
  if (error) return { erro: mensagemDeErro(error) };
  revalidatePath("/clientes");
  revalidatePath("/acompanhamento");
  redirect(`/clientes/${data}`);
}

// Playbook: estrategista de apoio (admin), passos da linha do tempo, objetivo
// do expert e tentativas de contato.
export async function definirApoio(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await obterSessao();
  if (sessao.perfil?.papel !== "admin") return { erro: "Só o admin escolhe o apoio." };
  const parceria = String(f.get("parceria"));
  const { error } = await sessao.supabase.rpc("definir_apoio", {
    p_parceria: parceria,
    p_apoio: String(f.get("apoio") ?? "") || null,
  });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: "Apoio salvo." };
}

export async function marcarPasso(parceria: string, passo: string, feito: boolean): Promise<Resultado> {
  const sessao = await daEntrega();
  if (!sessao) return { erro: "Sem permissão." };
  const { error } = await sessao.supabase.rpc("marcar_passo", { p_passo: passo, p_feito: feito });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: "Salvo." };
}

export async function salvarObjetivo(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daEntrega();
  if (!sessao) return { erro: "Sem permissão." };
  const parceria = String(f.get("parceria"));
  const { error } = await sessao.supabase.rpc("salvar_objetivo", { p_parceria: parceria, p_objetivo: String(f.get("objetivo") ?? "") });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: "Objetivo salvo." };
}

export async function registrarContato(_a: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await daEntrega();
  if (!sessao) return { erro: "Sem permissão." };
  const parceria = String(f.get("parceria"));
  const { error } = await sessao.supabase.rpc("registrar_contato", {
    p_parceria: parceria,
    p_dia: String(f.get("dia") ?? "") || null,
    p_como: String(f.get("como") ?? ""),
    p_nota: String(f.get("nota") ?? ""),
  });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar(parceria);
  return { ok: "Tentativa registrada." };
}
