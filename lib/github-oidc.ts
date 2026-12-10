// Quem chama /api/cron/paginas é a tarefa agendada do GitHub deste repositório
// (.github/workflows/conferir-agendas.yml). Ela se identifica com o token OIDC
// que o próprio GitHub assina a cada execução: não há segredo guardado em
// lugar nenhum. A Central confere a assinatura (chaves públicas do GitHub) e
// de onde veio o token: este repositório, a branch main, execução agendada,
// manual ou por envio de código na main (nunca um pull request de fora, já
// que o repositório é público).
import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

export const EMISSOR = "https://token.actions.githubusercontent.com";
export const PUBLICO = "central-power";
export const REPOSITORIO = "aprodutorapower-spec/central-power";

export type Claims = {
  iss?: string;
  aud?: string | string[];
  repository?: string;
  ref?: string;
  event_name?: string;
  exp?: number;
  nbf?: number;
};

// Só regras, sem rede (testada em github-oidc.test.ts).
export function claimsValidos(c: Claims, agora: Date) {
  const s = agora.getTime() / 1000;
  const publico = Array.isArray(c.aud) ? c.aud.includes(PUBLICO) : c.aud === PUBLICO;
  return (
    c.iss === EMISSOR &&
    publico &&
    c.repository === REPOSITORIO &&
    c.ref === "refs/heads/main" &&
    (c.event_name === "schedule" || c.event_name === "workflow_dispatch" || c.event_name === "push") &&
    typeof c.exp === "number" &&
    c.exp > s &&
    (c.nbf === undefined || c.nbf <= s + 60)
  );
}

const base64url = (texto: string) => Buffer.from(texto, "base64url");

let chaves: { quando: number; lista: (JsonWebKey & { kid?: string })[] } | null = null;
async function chavesDoGitHub(kid: string) {
  if (!chaves || Date.now() - chaves.quando > 3_600_000 || !chaves.lista.some((k) => k.kid === kid)) {
    const r = await fetch(`${EMISSOR}/.well-known/jwks`, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error("Não consegui ler as chaves do GitHub");
    chaves = { quando: Date.now(), lista: ((await r.json()) as { keys: (JsonWebKey & { kid?: string })[] }).keys };
  }
  return chaves.lista.find((k) => k.kid === kid) ?? null;
}

// true só se o token for do GitHub, assinado e vindo desta tarefa.
export async function tokenDoGitHubValido(autorizacao: string | null) {
  try {
    const token = autorizacao?.startsWith("Bearer ") ? autorizacao.slice(7) : "";
    const [cab, corpo, assinatura] = token.split(".");
    if (!cab || !corpo || !assinatura) return false;
    const cabecalho = JSON.parse(base64url(cab).toString("utf8")) as { alg?: string; kid?: string };
    if (cabecalho.alg !== "RS256" || !cabecalho.kid) return false;
    const jwk = await chavesDoGitHub(cabecalho.kid);
    if (!jwk) return false;
    const ok = verify(
      "RSA-SHA256",
      Buffer.from(`${cab}.${corpo}`),
      createPublicKey({ key: jwk, format: "jwk" }),
      base64url(assinatura),
    );
    if (!ok) return false;
    return claimsValidos(JSON.parse(base64url(corpo).toString("utf8")) as Claims, new Date());
  } catch {
    return false;
  }
}
