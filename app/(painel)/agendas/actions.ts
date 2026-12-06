"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { acertarCalls } from "@/lib/google-sincronia";
import { obterSessao } from "@/lib/sessao";
import { instanteDeBrasilia, mensagemDeErro } from "@/lib/vendas";

export type Resultado = { erro?: string; ok?: string };

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "").trim();

async function doAdmin() {
  const sessao = await obterSessao();
  return sessao.perfil?.papel === "admin" ? sessao : null;
}

function pronto(ok: string): Resultado {
  revalidatePath("/agendas");
  revalidatePath("/crm");
  return { ok };
}

export async function registrarAusencia(_anterior: Resultado, f: FormData): Promise<Resultado> {
  const sessao = await doAdmin();
  if (!sessao) return { erro: "Só o admin marca ausência." };
  const de = texto(f, "de_dia");
  const ate = texto(f, "ate_dia");
  if (!texto(f, "closer") || !de || !ate) return { erro: "Escolha a closer e o período." };
  const { error } = await sessao.supabase.rpc("registrar_ausencia", {
    p_closer: texto(f, "closer"),
    p_de: instanteDeBrasilia(de, texto(f, "de_hora") || "00:00"),
    p_ate: instanteDeBrasilia(ate, texto(f, "ate_hora") || "23:59"),
    p_motivo: texto(f, "motivo"),
  });
  if (error) return { erro: mensagemDeErro(error) };
  return pronto("Ausência marcada. Se ela tinha calls no período, use Remanejar.");
}

export async function apagarAusencia(id: string): Promise<Resultado> {
  const sessao = await doAdmin();
  if (!sessao) return { erro: "Só o admin apaga ausência." };
  const { error } = await sessao.supabase.rpc("apagar_ausencia", { p_ausencia: id });
  if (error) return { erro: mensagemDeErro(error) };
  return pronto("Ausência apagada.");
}

export async function remanejar(closer: string): Promise<Resultado> {
  const sessao = await doAdmin();
  if (!sessao) return { erro: "Só o admin remaneja." };
  const { data, error } = await sessao.supabase.rpc("remanejar_calls", { p_closer: closer });
  if (error) return { erro: mensagemDeErro(error) };
  const { movidas = 0, devolvidas = 0 } = (data ?? {}) as { movidas?: number; devolvidas?: number };
  // O evento sai da agenda Google antiga e entra na nova (se ela estiver conectada).
  await acertarCalls();
  revalidatePath("/prospeccao", "layout");
  pronto("");
  // O alerta some depois de remanejar: o resultado vai para o topo da página.
  redirect(`/agendas?movidas=${movidas}&devolvidas=${devolvidas}`);
}
