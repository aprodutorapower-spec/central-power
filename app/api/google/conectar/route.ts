import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { googleConfigurado, linkDeAutorizacao } from "@/lib/google";
import { obterSessao } from "@/lib/sessao";

export const dynamic = "force-dynamic";

// A closer clica em "Conectar minha Google Agenda": vai para o login do Google.
// Só quem atende calls conecta, e só a própria agenda.
export async function GET(request: NextRequest) {
  const voltar = (motivo: string) =>
    NextResponse.redirect(new URL(`/horarios?google=${motivo}`, request.nextUrl.origin));
  if (!googleConfigurado()) return voltar("nao-configurado");

  const { supabase, perfil } = await obterSessao();
  if (!perfil) return NextResponse.redirect(new URL("/login", request.nextUrl.origin));
  const { data: equipe } = await supabase.rpc("equipe_vendas");
  const atende = ((equipe ?? []) as { id: string; papel: string }[]).some(
    (p) => p.id === perfil.id && p.papel === "closer",
  );
  if (!atende) return voltar("so-closer");

  const estado = randomBytes(24).toString("base64url");
  const resposta = NextResponse.redirect(
    linkDeAutorizacao(new URL("/api/google/retorno", request.nextUrl.origin).toString(), estado),
  );
  resposta.cookies.set("google_estado", estado, {
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax",
    path: "/api/google",
    maxAge: 600,
  });
  return resposta;
}
