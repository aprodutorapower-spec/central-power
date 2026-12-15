"use server";

import { revalidatePath } from "next/cache";
import { hoje } from "@/lib/datas";
import {
  CAMPOS_DOSSIE,
  CAMPOS_RESPOSTA,
  proximoCodigoFonte,
  proximoCodigoPergunta,
  SECOES,
  STATUS_FOLLOWUP,
  STATUS_RESPOSTA,
  USOS,
  type CampoResposta,
} from "@/lib/dossie";
import { obterSessao } from "@/lib/sessao";

// Quem pode gravar é decidido no banco (titular, apoio e admin); aqui só
// conferimos o formato. Os campos salvam sozinhos, um por vez, sem recarregar
// a página; só o que cria ou apaga linha recarrega.

export type Salvo = { erro?: string };

const ERRO = "Não consegui salvar. Confira a internet e tente de novo.";
const SEM_PERMISSAO = "Só o titular, o apoio e o admin editam o dossiê.";

async function sessao() {
  const { supabase, perfil } = await obterSessao();
  return perfil ? { supabase, perfil } : null;
}

function erroDoBanco(e: { code?: string; message?: string } | null): Salvo {
  if (!e) return {};
  if (e.code === "42501" || /row-level security/i.test(e.message ?? "")) return { erro: SEM_PERMISSAO };
  return { erro: ERRO };
}

const agora = () => new Date().toISOString();

type Sessao = NonNullable<Awaited<ReturnType<typeof sessao>>>;

// "Última atualização" da lista de dossiês: toda gravação marca a ficha.
async function marcar(s: Sessao, parceria: string) {
  await s.supabase.from("dossies").upsert({ parceria_id: parceria, atualizado_em: agora(), atualizado_por: s.perfil.id });
}

export async function salvarDossie(parceria: string, campo: string, valor: string): Promise<Salvo> {
  const s = await sessao();
  if (!s) return { erro: SEM_PERMISSAO };
  if (!CAMPOS_DOSSIE.includes(campo)) return { erro: ERRO };
  const { error } = await s.supabase
    .from("dossies")
    .upsert({ parceria_id: parceria, [campo]: valor.slice(0, 20000), atualizado_em: agora(), atualizado_por: s.perfil.id });
  return erroDoBanco(error);
}

export async function salvarResposta(
  parceria: string,
  codigo: string,
  secao: string,
  campo: CampoResposta,
  valor: string | string[],
): Promise<Salvo> {
  const s = await sessao();
  if (!s) return { erro: SEM_PERMISSAO };
  if (!CAMPOS_RESPOSTA.includes(campo) || !/^P\d{2,3}$/.test(codigo) || !SECOES.some((x) => x.letra === secao)) return { erro: ERRO };
  if (campo === "status" && !STATUS_RESPOSTA.some(([c]) => c === valor)) return { erro: ERRO };
  if (campo === "followup_status" && !STATUS_FOLLOWUP.some(([c]) => c === valor)) return { erro: ERRO };
  if (campo === "usos" && (!Array.isArray(valor) || valor.some((u) => !USOS.some(([c]) => c === u)))) return { erro: ERRO };
  const { error } = await s.supabase
    .from("dossie_respostas")
    .upsert({ parceria_id: parceria, codigo, secao, [campo]: valor, atualizado_em: agora(), atualizado_por: s.perfil.id });
  if (!error) await marcar(s, parceria);
  return erroDoBanco(error);
}

export async function novaPergunta(parceria: string, secao: string, texto: string): Promise<Salvo> {
  const s = await sessao();
  if (!s) return { erro: SEM_PERMISSAO };
  const pergunta = texto.trim().slice(0, 500);
  if (!pergunta || !SECOES.some((x) => x.letra === secao)) return { erro: "Escreva a pergunta." };
  const { data } = await s.supabase.from("dossie_respostas").select("codigo").eq("parceria_id", parceria);
  const codigo = proximoCodigoPergunta((data ?? []).map((r) => r.codigo as string));
  const { error } = await s.supabase
    .from("dossie_respostas")
    .insert({ parceria_id: parceria, codigo, secao, pergunta, atualizado_por: s.perfil.id });
  if (!error) revalidatePath(`/dossies/${parceria}`);
  return erroDoBanco(error);
}

export async function apagarPergunta(parceria: string, codigo: string): Promise<Salvo> {
  const s = await sessao();
  if (!s) return { erro: SEM_PERMISSAO };
  // Só as perguntas extras saem; as padrão ficam sempre no dossiê.
  const { error } = await s.supabase
    .from("dossie_respostas")
    .delete()
    .eq("parceria_id", parceria)
    .eq("codigo", codigo)
    .not("pergunta", "is", null);
  if (!error) revalidatePath(`/dossies/${parceria}`);
  return erroDoBanco(error);
}

export async function novaFonte(parceria: string): Promise<Salvo> {
  const s = await sessao();
  if (!s) return { erro: SEM_PERMISSAO };
  const { data } = await s.supabase.from("dossie_fontes").select("codigo").eq("parceria_id", parceria);
  const codigo = proximoCodigoFonte((data ?? []).map((r) => r.codigo as string));
  const { error } = await s.supabase.from("dossie_fontes").insert({ parceria_id: parceria, codigo, dia: hoje(), tipo: "Áudio" });
  if (!error) revalidatePath(`/dossies/${parceria}`);
  return erroDoBanco(error);
}

const CAMPOS_FONTE = ["dia", "tipo", "local", "perguntas"];

export async function salvarFonte(parceria: string, id: string, campo: string, valor: string): Promise<Salvo> {
  const s = await sessao();
  if (!s) return { erro: SEM_PERMISSAO };
  if (!CAMPOS_FONTE.includes(campo)) return { erro: ERRO };
  if (campo === "dia" && valor && !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return { erro: "Data inválida." };
  const { data, error } = await s.supabase
    .from("dossie_fontes")
    .update({ [campo]: campo === "dia" ? valor || null : valor.slice(0, 1000) })
    .eq("id", id)
    .select("id");
  if (!error && !data?.length) return { erro: SEM_PERMISSAO };
  if (!error) await marcar(s, parceria);
  return erroDoBanco(error);
}

export async function apagarFonte(parceria: string, id: string): Promise<Salvo> {
  const s = await sessao();
  if (!s) return { erro: SEM_PERMISSAO };
  const { error } = await s.supabase.from("dossie_fontes").delete().eq("id", id);
  if (!error) revalidatePath(`/dossies/${parceria}`);
  return erroDoBanco(error);
}

export async function novaNota(parceria: string): Promise<Salvo> {
  const s = await sessao();
  if (!s) return { erro: SEM_PERMISSAO };
  const { error } = await s.supabase.from("dossie_notas").insert({ parceria_id: parceria, criado_por: s.perfil.id });
  if (!error) revalidatePath(`/dossies/${parceria}`);
  return erroDoBanco(error);
}

export async function salvarNota(parceria: string, id: string, campo: "titulo" | "texto", valor: string): Promise<Salvo> {
  const s = await sessao();
  if (!s) return { erro: SEM_PERMISSAO };
  if (campo !== "titulo" && campo !== "texto") return { erro: ERRO };
  const { data, error } = await s.supabase
    .from("dossie_notas")
    .update({ [campo]: valor.slice(0, campo === "titulo" ? 200 : 20000), atualizado_em: agora() })
    .eq("id", id)
    .select("id");
  if (!error && !data?.length) return { erro: SEM_PERMISSAO };
  if (!error) await marcar(s, parceria);
  return erroDoBanco(error);
}

export async function apagarNota(parceria: string, id: string): Promise<Salvo> {
  const s = await sessao();
  if (!s) return { erro: SEM_PERMISSAO };
  const { error } = await s.supabase.from("dossie_notas").delete().eq("id", id);
  if (!error) revalidatePath(`/dossies/${parceria}`);
  return erroDoBanco(error);
}

export async function salvarAcessos(parceria: string, texto: string): Promise<Salvo> {
  const s = await sessao();
  if (!s) return { erro: SEM_PERMISSAO };
  const { error } = await s.supabase
    .from("dossie_acessos")
    .upsert({ parceria_id: parceria, texto: texto.slice(0, 10000), atualizado_em: agora() });
  return erroDoBanco(error);
}
