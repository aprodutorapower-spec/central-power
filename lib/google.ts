// Conversa com o Google: login da closer (OAuth) e chamadas à API da agenda.
// Só roda no servidor. O token de cada closer fica cifrado com GOOGLE_SEGREDO
// e nunca volta para a tela. Escopo mínimo: só os eventos da agenda.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { EventoDoGoogle } from "./google-regras";

export const ESCOPO_AGENDA = "https://www.googleapis.com/auth/calendar.events";
const API = "https://www.googleapis.com/calendar/v3/calendars/primary";
const LIMITE_MS = 10_000;

export function googleConfigurado() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_SEGREDO);
}

// A conexão caiu (senha trocada, acesso tirado, app removido): conectar de novo.
export class ConexaoCaiu extends Error {}

function segredo() {
  const valor = Buffer.from(process.env.GOOGLE_SEGREDO ?? "", "base64");
  if (valor.length !== 32) throw new Error("GOOGLE_SEGREDO não configurada");
  return valor;
}

export function cifrar(texto: string) {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", segredo(), iv);
  const corpo = Buffer.concat([cifra.update(texto, "utf8"), cifra.final()]);
  return [iv, cifra.getAuthTag(), corpo].map((b) => b.toString("base64")).join(".");
}

export function decifrar(texto: string) {
  const [iv, selo, corpo] = texto.split(".").map((p) => Buffer.from(p, "base64"));
  const cifra = createDecipheriv("aes-256-gcm", segredo(), iv);
  cifra.setAuthTag(selo);
  return Buffer.concat([cifra.update(corpo), cifra.final()]).toString("utf8");
}

export function linkDeAutorizacao(retorno: string, estado: string) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: retorno,
    response_type: "code",
    scope: ESCOPO_AGENDA,
    access_type: "offline",
    prompt: "consent",
    state: estado,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function pedirToken(corpo: Record<string, string>) {
  const resposta = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      ...corpo,
    }),
    signal: AbortSignal.timeout(LIMITE_MS),
  });
  const dados = (await resposta.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    scope?: string;
    error?: string;
  };
  return { ok: resposta.ok, ...dados };
}

// Volta do login: troca o código pelo token de longa duração.
export async function trocarCodigo(codigo: string, retorno: string) {
  const r = await pedirToken({ code: codigo, redirect_uri: retorno, grant_type: "authorization_code" });
  if (!r.ok || !r.refresh_token) throw new Error(r.error ?? "sem token");
  return { refresh: r.refresh_token, escopos: (r.scope ?? "").split(" ") };
}

export async function acessoDe(refreshCifrado: string) {
  const r = await pedirToken({ refresh_token: decifrar(refreshCifrado), grant_type: "refresh_token" });
  if (r.error === "invalid_grant" || r.error === "unauthorized_client") throw new ConexaoCaiu(r.error);
  if (!r.ok || !r.access_token) throw new Error(`Google respondeu ${r.error ?? "sem acesso"}`);
  return r.access_token;
}

export async function revogar(refreshCifrado: string) {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decifrar(refreshCifrado))}`, {
    method: "POST",
    signal: AbortSignal.timeout(LIMITE_MS),
  }).catch(() => null);
}

export class ErroDaAgenda extends Error {
  constructor(
    public situacao: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

async function chamar<T>(acesso: string, metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const resposta = await fetch(`${API}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${acesso}`, "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    signal: AbortSignal.timeout(LIMITE_MS),
  });
  if (resposta.status === 401) throw new ConexaoCaiu("401");
  if (!resposta.ok) {
    const texto = await resposta.text().catch(() => "");
    throw new ErroDaAgenda(resposta.status, `Google Agenda respondeu ${resposta.status}: ${texto.slice(0, 200)}`);
  }
  return (resposta.status === 204 ? null : await resposta.json()) as T;
}

export type Evento = EventoDoGoogle;

export async function listarEventos(acesso: string, de: Date, ate: Date) {
  const itens: Evento[] = [];
  let pagina: string | undefined;
  do {
    const p = new URLSearchParams({
      timeMin: de.toISOString(),
      timeMax: ate.toISOString(),
      singleEvents: "true",
      maxResults: "2500",
      ...(pagina ? { pageToken: pagina } : {}),
    });
    const r = await chamar<{ items?: Evento[]; nextPageToken?: string }>(acesso, "GET", `/events?${p}`);
    itens.push(...(r.items ?? []));
    pagina = r.nextPageToken;
  } while (pagina);
  return itens;
}

export const lerEvento = (acesso: string, id: string) =>
  chamar<Evento>(acesso, "GET", `/events/${encodeURIComponent(id)}`);

// Quem está no convite recebe o aviso; sem convidado, ninguém é avisado.
const avisar = (convidados: boolean) => `sendUpdates=${convidados ? "all" : "none"}`;

export function criarEvento(acesso: string, evento: Record<string, unknown>, comMeet: boolean, convidados: boolean) {
  const p = `${comMeet ? "conferenceDataVersion=1&" : ""}${avisar(convidados)}`;
  return chamar<Evento>(acesso, "POST", `/events?${p}`, evento);
}

export function mudarEvento(acesso: string, id: string, mudancas: Record<string, unknown>, convidados: boolean) {
  return chamar<Evento>(acesso, "PATCH", `/events/${encodeURIComponent(id)}?${avisar(convidados)}`, mudancas);
}

// Evento que já não existe conta como apagado.
export async function apagarEvento(acesso: string, id: string, convidados: boolean) {
  try {
    await chamar(acesso, "DELETE", `/events/${encodeURIComponent(id)}?${avisar(convidados)}`);
  } catch (erro) {
    if (erro instanceof ErroDaAgenda && (erro.situacao === 404 || erro.situacao === 410)) return;
    throw erro;
  }
}
