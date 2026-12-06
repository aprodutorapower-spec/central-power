"use server";

import { criarClienteAdmin } from "@/lib/supabase/admin";

export type RespostaNps = { erro?: string; ok?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Página pública: quem prova que é o cliente é o link (token próprio de cada
// parceria). Uma resposta só; o banco recusa a segunda.
export async function responderNps(_a: RespostaNps, f: FormData): Promise<RespostaNps> {
  const token = String(f.get("token") ?? "");
  const nota = Number(f.get("nota"));
  if (!UUID.test(token)) return { erro: "Link inválido." };
  if (!Number.isInteger(nota) || nota < 0 || nota > 10) return { erro: "Escolha uma nota de 0 a 10." };
  const { data, error } = await criarClienteAdmin().rpc("responder_nps", {
    p_token: token,
    p_nota: nota,
    p_comentario: String(f.get("comentario") ?? "").slice(0, 2000),
  });
  if (error) return { erro: "Não conseguimos registrar agora. Tente de novo em instantes." };
  if (!data) return { erro: "Essa pesquisa já foi respondida. Obrigado!" };
  return { ok: true };
}
