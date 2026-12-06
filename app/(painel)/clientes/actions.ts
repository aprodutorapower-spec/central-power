"use server";

import { revalidatePath } from "next/cache";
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
