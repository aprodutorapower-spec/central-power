"use server";

import { hoje } from "@/lib/datas";
import { itemDoChecklist, TIPOS_TOQUE, type TipoToque } from "@/lib/prospeccao";
import { obterSessao } from "@/lib/sessao";

export type ToqueDoDia = { tipo: string; criado_em: string };
export type RespostaToques = { toques?: ToqueDoDia[]; erro?: string };

async function toquesDeHoje() {
  const { supabase, perfil } = await obterSessao();
  const { data } = await supabase
    .from("toques")
    .select("tipo, criado_em")
    .eq("sdr_id", perfil!.id)
    .eq("dia", hoje())
    .order("criado_em");
  return data ?? [];
}

// Cada clique grava um toque e devolve a lista do dia, para a tela acertar a
// contagem com o banco. Quem garante que é a própria SDR e que é "agora" é o banco.
export async function registrarToque(tipo: TipoToque): Promise<RespostaToques> {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "sdr") return { erro: "Só a SDR registra toques." };
  if (!TIPOS_TOQUE.includes(tipo)) return { erro: "Toque inválido." };

  const { error } = await supabase.from("toques").insert({ sdr_id: perfil.id, tipo });
  if (error) return { erro: "Não gravou. Confira a internet e toque de novo." };
  return { toques: await toquesDeHoje() };
}

// Apaga o último toque de hoje (nunca um agendamento).
export async function desfazerUltimoToque(): Promise<RespostaToques> {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "sdr") return { erro: "Só a SDR desfaz toques." };

  const { data: ultimo } = await supabase
    .from("toques")
    .select("id")
    .eq("sdr_id", perfil.id)
    .eq("dia", hoje())
    .neq("tipo", "agendamento")
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!ultimo) return { erro: "Nenhum toque hoje para desfazer.", toques: await toquesDeHoje() };

  const { error } = await supabase.from("toques").delete().eq("id", ultimo.id);
  if (error) return { erro: "Não foi possível desfazer." };
  return { toques: await toquesDeHoje() };
}

// Marca ou desmarca um item do checklist de hoje.
export async function marcarItem(item: string, feito: boolean): Promise<{ marcados?: string[]; erro?: string }> {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "sdr") return { erro: "Só a SDR marca o checklist." };
  if (!itemDoChecklist(item)) return { erro: "Item inválido." };

  const dia = hoje();
  const { error } = feito
    ? await supabase
        .from("checklist_marcas")
        .upsert({ sdr_id: perfil.id, dia, item }, { ignoreDuplicates: true })
    : await supabase.from("checklist_marcas").delete().match({ sdr_id: perfil.id, dia, item });
  if (error) return { erro: "Não gravou. Confira a internet e tente de novo." };

  const { data } = await supabase
    .from("checklist_marcas")
    .select("item")
    .eq("sdr_id", perfil.id)
    .eq("dia", dia);
  return { marcados: (data ?? []).map((m) => m.item) };
}
