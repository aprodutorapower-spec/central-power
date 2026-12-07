"use server";

import { revalidatePath } from "next/cache";
import { obterSessao } from "@/lib/sessao";
import { numeroBR } from "@/lib/vendas";

export type Resultado = { erro?: string; ok?: string };

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "").trim();

// Só o admin grava; o banco confere de novo (política links_venda_admin).
export async function salvarLink(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") return { erro: "Só o admin edita os links." };
  const id = texto(f, "id");
  const valor = numeroBR(texto(f, "valor"));
  const url = texto(f, "url");
  if (!valor || valor <= 0) return { erro: "Informe o valor." };
  if (!/^https?:\/\/\S+$/.test(url)) return { erro: "Cole o link completo, começando com https://" };
  const dados = {
    produto: texto(f, "produto") || "Parceria Power",
    valor,
    condicao: texto(f, "condicao"),
    gateway: texto(f, "gateway") || "Berry",
    url,
    ativo: id ? f.get("ativo") === "sim" : true,
  };
  const { error } = id
    ? await supabase.from("links_venda").update(dados).eq("id", id)
    : await supabase.from("links_venda").insert({ ...dados, ordem: 100 });
  if (error) return { erro: "Não foi possível salvar o link." };
  revalidatePath("/links");
  return { ok: id ? "Link salvo." : "Link adicionado." };
}

export async function excluirLink(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") return { erro: "Só o admin exclui links." };
  const { error } = await supabase.from("links_venda").delete().eq("id", texto(f, "id"));
  if (error) return { erro: "Não foi possível excluir." };
  revalidatePath("/links");
  return { ok: "Link excluído." };
}
