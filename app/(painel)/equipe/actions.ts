"use server";

import { revalidatePath } from "next/cache";
import { PAPEIS_DA_EQUIPE, type PapelDaEquipe } from "@/lib/papeis";
import { obterSessao } from "@/lib/sessao";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export type Resultado = { erro?: string; ok?: string };

const ehDaEquipe = (papel: unknown): papel is PapelDaEquipe =>
  PAPEIS_DA_EQUIPE.includes(papel as PapelDaEquipe);

// Nova pessoa da equipe de vendas: nasce com nome, e-mail e papel, sem senha.
// O acesso nasce quando o admin define a senha.
export async function adicionarPessoa(_anterior: Resultado, formData: FormData): Promise<Resultado> {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") return { erro: "Só o admin pode fazer isso." };

  const nome = String(formData.get("nome") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const papel = formData.get("papel");
  if (!nome) return { erro: "Informe o nome." };
  if (!email.includes("@")) return { erro: "Informe o e-mail." };
  if (!ehDaEquipe(papel)) return { erro: "Escolha o papel." };

  const { error } = await supabase.from("perfis").insert({ nome, email, papel });
  if (error) {
    return {
      erro: error.code === "23505" ? "Esse e-mail já está cadastrado na Central." : "Não foi possível adicionar.",
    };
  }

  revalidatePath("/equipe");
  return { ok: `${nome} adicionado. Agora defina a senha na linha logo abaixo.` };
}

// Mesmo caminho do "Definir a senha dele" dos estrategistas: o admin digita a
// senha e manda por WhatsApp. Se a pessoa ainda não tem acesso, ele nasce aqui.
export async function definirSenhaDaEquipe(_anterior: Resultado, formData: FormData): Promise<Resultado> {
  const { perfil } = await obterSessao();
  if (perfil?.papel !== "admin") return { erro: "Só o admin pode fazer isso." };

  const senha = String(formData.get("senha") ?? "").trim();
  if (senha.length < 8) return { erro: "A senha precisa ter pelo menos 8 caracteres." };

  const admin = criarClienteAdmin();
  const { data: alvo } = await admin
    .from("perfis")
    .select("id, nome, email, user_id, papel")
    .eq("id", String(formData.get("perfil_id") ?? ""))
    .maybeSingle();
  // Nunca troca senha de admin ou de estrategista por aqui.
  if (!alvo || !ehDaEquipe(alvo.papel)) return { erro: "Pessoa não encontrada." };
  if (!alvo.email) return { erro: "Essa pessoa está sem e-mail." };

  if (alvo.user_id) {
    const { error } = await admin.auth.admin.updateUserById(alvo.user_id, {
      password: senha,
      email_confirm: true,
    });
    if (error) return { erro: "Não foi possível trocar a senha." };
  } else {
    const { data: criado, error } = await admin.auth.admin.createUser({
      email: alvo.email,
      password: senha,
      email_confirm: true,
    });
    if (error || !criado.user) {
      return { erro: "Não foi possível criar o acesso. Esse e-mail já pode ter login de outra pessoa." };
    }
    await admin.from("perfis").update({ user_id: criado.user.id }).eq("id", alvo.id);
  }

  revalidatePath("/equipe");
  return {
    ok: `Pronto. Mande para ${alvo.nome}: entrar em central-power.vercel.app com o e-mail ${alvo.email} e a senha que você definiu.`,
  };
}

// Desativar corta o acesso na hora (o banco confere em toda leitura e
// gravação) e guarda o histórico. Reativar devolve o acesso.
export async function alternarAtivo(_anterior: Resultado, formData: FormData): Promise<Resultado> {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") return { erro: "Só o admin pode fazer isso." };

  const ativo = formData.get("ativo") === "sim";
  const { data, error } = await supabase
    .from("perfis")
    .update({ ativo })
    .eq("id", String(formData.get("perfil_id") ?? ""))
    .in("papel", [...PAPEIS_DA_EQUIPE])
    .select("id");
  if (error || !data?.length) return { erro: "Não foi possível mudar o acesso." };

  revalidatePath("/equipe");
  return {};
}

// Admin que também atende calls (o Haron como closer coringa): aparece para as
// SDRs como closer e ganha agenda própria.
export async function alternarAtendeCalls(_anterior: Resultado, formData: FormData): Promise<Resultado> {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") return { erro: "Só o admin pode fazer isso." };

  const { data, error } = await supabase
    .from("perfis")
    .update({ atende_calls: formData.get("atende") === "sim" })
    .eq("id", String(formData.get("perfil_id") ?? ""))
    .eq("papel", "admin")
    .select("id");
  if (error || !data?.length) return { erro: "Não foi possível mudar." };

  revalidatePath("/equipe");
  return {};
}
