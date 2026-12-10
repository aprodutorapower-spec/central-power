import { registrarRotina } from "@/lib/avisos-sincronia";
import { gravarConferencias, paginasParaConferir, type ResultadoDaPagina } from "@/lib/conferencia-sincronia";
import { tokenDoGitHubValido } from "@/lib/github-oidc";

// Porta da conferência das agendas. Quem chama é a tarefa agendada do GitHub
// deste repositório (.github/workflows/conferir-agendas.yml), identificada pelo
// token que o GitHub assina (lib/github-oidc.ts). GET: páginas a abrir.
// POST: horários lidos em cada página.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!(await tokenDoGitHubValido(request.headers.get("authorization")))) {
    return new Response("Não autorizado", { status: 401 });
  }
  return Response.json(await paginasParaConferir());
}

export async function POST(request: Request) {
  if (!(await tokenDoGitHubValido(request.headers.get("authorization")))) {
    return new Response("Não autorizado", { status: 401 });
  }
  const corpo = (await request.json().catch(() => null)) as { resultados?: unknown } | null;
  if (!Array.isArray(corpo?.resultados) || corpo.resultados.length > 50) {
    return Response.json({ situacao: "erro", erro: "Pedido inválido." }, { status: 400 });
  }
  const resultados = (corpo.resultados as Record<string, unknown>[]).map(
    (r): ResultadoDaPagina => ({
      closer_id: String(r.closer_id ?? ""),
      horarios: Array.isArray(r.horarios) ? r.horarios.slice(0, 2000).map(String) : [],
      duracao: typeof r.duracao === "number" ? r.duracao : null,
      erro: r.erro ? String(r.erro) : null,
    }),
  );
  const conferidas = await gravarConferencias(resultados);
  await registrarRotina("paginas");
  return Response.json({ situacao: "ok", conferidas });
}
