"use server";

import { revalidatePath } from "next/cache";
import { obterSessao } from "@/lib/sessao";
import type { Origem, StatusTarefa } from "@/lib/tarefas";
import { mensagemDeErro } from "@/lib/vendas";

export type Resultado = { ok?: string; erro?: string };

const STATUS: StatusTarefa[] = ["a_fazer", "fazendo", "feito"];

function atualizar() {
  revalidatePath("/tarefas");
}

function lerCampos(f: FormData) {
  const titulo = String(f.get("titulo") ?? "").trim();
  const descricao = String(f.get("descricao") ?? "").trim();
  const prazo = String(f.get("prazo") ?? "") || null;
  const projeto = String(f.get("projeto") ?? "");
  const [tipo, id] = projeto.split(":");
  return {
    titulo,
    descricao,
    prazo: prazo && /^\d{4}-\d{2}-\d{2}$/.test(prazo) ? prazo : null,
    parceria_id: tipo === "parceria" && id ? id : null,
    lancamento_id: tipo === "lancamento" && id ? id : null,
  };
}

export async function salvarTarefa(f: FormData): Promise<Resultado> {
  const { supabase, perfil } = await obterSessao();
  if (!perfil) return { erro: "Sua sessão expirou. Entre de novo." };
  const campos = lerCampos(f);
  if (!campos.titulo) return { erro: "Escreva a tarefa." };
  if (campos.titulo.length > 200) return { erro: "Tarefa com no máximo 200 letras. Use a descrição para o resto." };
  const id = String(f.get("id") ?? "");
  const { error } = id
    ? await supabase.from("tarefas").update(campos).eq("id", id).eq("dono_id", perfil.id)
    : await supabase.from("tarefas").insert({ ...campos, dono_id: perfil.id });
  if (error) return { erro: mensagemDeErro(error) };
  atualizar();
  return { ok: id ? "Tarefa salva." : "Tarefa criada." };
}

export async function apagarTarefa(id: string): Promise<Resultado> {
  const { supabase, perfil } = await obterSessao();
  if (!perfil) return { erro: "Sua sessão expirou. Entre de novo." };
  const { error } = await supabase.from("tarefas").delete().eq("id", id).eq("dono_id", perfil.id);
  if (error) return { erro: mensagemDeErro(error) };
  atualizar();
  return { ok: "Tarefa apagada." };
}

// Muda o andamento de qualquer item da lista, gravando na origem dele: a
// entrega na ficha do cliente, o passo na linha do tempo, o checkpoint no
// lançamento. Assim marcar aqui ou lá dá no mesmo.
export async function mudarStatus(origem: Origem, id: string, status: StatusTarefa): Promise<Resultado> {
  if (!STATUS.includes(status)) return { erro: "Situação inválida." };
  const { supabase, perfil } = await obterSessao();
  if (!perfil) return { erro: "Sua sessão expirou. Entre de novo." };
  const feito = status === "feito";
  let error: { message?: string } | null = null;

  if (origem === "minha") {
    ({ error } = await supabase
      .from("tarefas")
      .update({ status, feito_em: feito ? new Date().toISOString() : null })
      .eq("id", id)
      .eq("dono_id", perfil.id));
  } else if (origem === "entrega") {
    ({ error } = await supabase.rpc("mudar_entrega", { p_entrega: id, p_status: status, p_obs: null }));
  } else if (origem === "passo") {
    ({ error } = await supabase.rpc("marcar_passo", { p_passo: id, p_feito: feito }));
  } else if (origem === "checkpoint") {
    ({ error } = await supabase
      .from("checkpoints")
      .update({
        estado: feito ? "feito" : "pendente",
        feito_em: feito ? new Date().toISOString() : null,
        feito_por: feito ? perfil.id : null,
        feito_por_nome: feito ? perfil.nome : null,
      })
      .eq("id", id));
  } else {
    return { erro: "Tarefa desconhecida." };
  }
  if (error) return { erro: mensagemDeErro(error) };
  atualizar();
  if (origem === "entrega" || origem === "passo") revalidatePath("/clientes", "layout");
  if (origem === "checkpoint") revalidatePath("/lancamentos", "layout");
  return { ok: "Salvo." };
}
