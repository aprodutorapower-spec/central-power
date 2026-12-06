import { NextResponse, type NextRequest } from "next/server";
import { cifrar, ESCOPO_AGENDA, googleConfigurado, trocarCodigo } from "@/lib/google";
import { primeiraLeitura } from "@/lib/google-sincronia";
import { obterSessao } from "@/lib/sessao";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Volta do login do Google: guarda o token cifrado e lê a agenda pela primeira vez.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const { perfil } = await obterSessao();
  const voltar = (motivo: string) => {
    const destino = new URL("/horarios", origin);
    if (perfil) destino.searchParams.set("closer", perfil.id);
    destino.searchParams.set("google", motivo);
    const resposta = NextResponse.redirect(destino);
    resposta.cookies.set("google_estado", "", { path: "/api/google", maxAge: 0 });
    return resposta;
  };

  if (!googleConfigurado()) return voltar("nao-configurado");
  if (!perfil) return NextResponse.redirect(new URL("/login", origin));
  const estado = request.cookies.get("google_estado")?.value;
  if (!estado || estado !== searchParams.get("state")) return voltar("expirou");
  if (searchParams.get("error")) return voltar("cancelado");
  const codigo = searchParams.get("code");
  if (!codigo) return voltar("cancelado");

  let token;
  try {
    token = await trocarCodigo(codigo, new URL("/api/google/retorno", origin).toString());
  } catch (erro) {
    console.error("Google: troca do código", erro);
    return voltar("falhou");
  }
  // Na tela do Google dá para desmarcar a permissão da agenda.
  if (!token.escopos.includes(ESCOPO_AGENDA)) return voltar("sem-permissao");

  const { error } = await criarClienteAdmin()
    .from("google_conexoes")
    .upsert({
      perfil_id: perfil.id,
      refresh_cifrado: cifrar(token.refresh),
      conectado_em: new Date().toISOString(),
      lido_em: null,
      erro: null,
      reconectar: false,
    });
  if (error) {
    console.error("Google: gravar conexão", error);
    return voltar("falhou");
  }
  await primeiraLeitura(perfil.id).catch((erro) => console.error("Google: primeira leitura", erro));
  return voltar("conectado");
}
