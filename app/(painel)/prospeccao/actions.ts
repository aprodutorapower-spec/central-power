"use server";

import { hoje } from "@/lib/datas";
import { ehPerfil, itemDoChecklist, TIPOS_TOQUE, type PerfilToque, type TipoToque } from "@/lib/prospeccao";
import { obterSessao } from "@/lib/sessao";

export type ToqueDoDia = { tipo: string; criado_em: string; perfil?: string | null };
export type Resposta = { erro?: string };

// A tela já mostrou o clique (atualização otimista); a ação só grava e avisa se
// falhou. Sem reler a lista a cada clique: era o que deixava o toque lento.
// Quem garante que é a própria SDR e que é "agora" é o banco.
export async function registrarToque(tipo: TipoToque, perfilDoToque: PerfilToque): Promise<Resposta> {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "sdr") return { erro: "Só a SDR registra touch points." };
  if (!TIPOS_TOQUE.includes(tipo)) return { erro: "Touch point inválido." };
  if (!ehPerfil(perfilDoToque)) return { erro: "Escolha o perfil do Instagram." };

  const { error } = await supabase.from("toques").insert({ sdr_id: perfil.id, tipo, perfil: perfilDoToque });
  return error ? { erro: "Não gravou. Confira a internet e clique de novo." } : {};
}

// Apaga o último toque de hoje (nunca um agendamento). As ações do Next rodam
// uma de cada vez, na ordem dos cliques: um toque ainda a caminho grava antes.
export async function desfazerUltimoToque(): Promise<Resposta> {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "sdr") return { erro: "Só a SDR desfaz touch points." };

  const { data: ultimo } = await supabase
    .from("toques")
    .select("id")
    .eq("sdr_id", perfil.id)
    .eq("dia", hoje())
    .neq("tipo", "agendamento")
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!ultimo) return { erro: "Nenhum touch point hoje para desfazer." };

  const { error } = await supabase.from("toques").delete().eq("id", ultimo.id);
  return error ? { erro: "Não foi possível desfazer." } : {};
}

// Lista do dia, para a tela se acertar com o banco depois de um erro.
export async function toquesDeHoje(): Promise<ToqueDoDia[]> {
  const { supabase, perfil } = await obterSessao();
  if (!perfil) return [];
  const { data } = await supabase
    .from("toques")
    .select("tipo, criado_em, perfil")
    .eq("sdr_id", perfil.id)
    .eq("dia", hoje())
    .order("criado_em");
  return data ?? [];
}

// Marca ou desmarca um item do checklist de hoje.
export async function marcarItem(item: string, feito: boolean): Promise<Resposta> {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "sdr") return { erro: "Só a SDR marca o checklist." };
  if (!itemDoChecklist(item)) return { erro: "Item inválido." };

  const dia = hoje();
  const { error } = feito
    ? await supabase
        .from("checklist_marcas")
        .upsert({ sdr_id: perfil.id, dia, item }, { ignoreDuplicates: true })
    : await supabase.from("checklist_marcas").delete().match({ sdr_id: perfil.id, dia, item });
  return error ? { erro: "Não gravou. Confira a internet e tente de novo." } : {};
}

export async function marcadosDeHoje(): Promise<string[]> {
  const { supabase, perfil } = await obterSessao();
  if (!perfil) return [];
  const { data } = await supabase
    .from("checklist_marcas")
    .select("item")
    .eq("sdr_id", perfil.id)
    .eq("dia", hoje());
  return (data ?? []).map((m) => m.item);
}
