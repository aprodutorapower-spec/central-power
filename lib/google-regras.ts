// Google Agenda das closers (etapa D): o que cada evento da agenda significa e
// o que muda na call. Só regras, sem rede: testadas em google-regras.test.ts.
// O banco usa o resultado (migration 20261208000001).
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).

// Códigos no começo do título da call (espaços em volta não contam).
export const CODIGO_REMARCOU = "-";
export const CODIGO_NAO_COMPARECEU = "#";
// Títulos especiais (sem diferenciar maiúsculas e acento).
export const TITULO_LIVRE = "LIVRE";
export const TITULO_BLOQUEIO = "Bloqueado";
// Sem código, a call vira Realizada 2 horas depois do fim.
export const HORAS_PARA_REALIZADA = 2;
// Janela lida da agenda: alguns dias para trás (para o "#" e a Realizada) e
// um dia além do que a SDR enxerga (DIAS_DA_AGENDA): dia fora da leitura
// apareceria livre mesmo com compromisso.
export const DIAS_LIDOS_ANTES = 3;
export const DIAS_LIDOS_DEPOIS = 50;
// Quem abre a agenda relê o Google se a leitura tem mais de 1 minuto.
export const MINUTOS_LEITURA_VALE = 1;

const simples = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

export type Codigo = "remarcou" | "nao_compareceu" | null;

// Separa o código do resto do título.
export function lerTitulo(titulo: string): {
  especial: "livre" | "bloqueio" | null;
  codigo: Codigo;
  base: string;
  motivo: string;
} {
  const limpo = (titulo ?? "").trim();
  const s = simples(limpo);
  if (s === simples(TITULO_LIVRE)) return { especial: "livre", codigo: null, base: limpo, motivo: "" };
  const bloqueio = simples(TITULO_BLOQUEIO);
  if (s === bloqueio || s.startsWith(`${bloqueio}:`)) {
    const motivo = limpo.includes(":") ? limpo.slice(limpo.indexOf(":") + 1).trim() : "";
    return { especial: "bloqueio", codigo: null, base: limpo, motivo };
  }
  if (limpo.startsWith(CODIGO_NAO_COMPARECEU))
    return { especial: null, codigo: "nao_compareceu", base: limpo.slice(CODIGO_NAO_COMPARECEU.length).trim(), motivo: "" };
  if (limpo.startsWith(CODIGO_REMARCOU))
    return { especial: null, codigo: "remarcou", base: limpo.slice(CODIGO_REMARCOU.length).trim(), motivo: "" };
  return { especial: null, codigo: null, base: limpo, motivo: "" };
}

export const tituloDaCall = (lead: string, closer: string) => `Reunião ${lead} x ${closer}`;
export const tituloDoBloqueio = (motivo: string) =>
  motivo.trim() ? `${TITULO_BLOQUEIO}: ${motivo.trim()}` : TITULO_BLOQUEIO;

// Título que o evento da call deve ter para o status do CRM: "# " quando não
// compareceu; nos outros casos, o título sem "#" (o "-" da closer fica).
export function tituloParaStatus(atual: string, status: string) {
  const { codigo, base } = lerTitulo(atual);
  if (status === "noshow") return `${CODIGO_NAO_COMPARECEU} ${base}`;
  if (codigo === "nao_compareceu") return base;
  return atual.trim();
}

// Evento como vem da API do Google (só o que usamos).
export type EventoDoGoogle = {
  id: string;
  status?: string;
  summary?: string;
  updated?: string;
  transparency?: string;
  hangoutLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: { email?: string; self?: boolean; responseStatus?: string }[];
};

// Dia inteiro vale do começo do dia em Brasília ao começo do dia seguinte.
export const instanteDoEvento = (p?: { dateTime?: string; date?: string }) =>
  p?.dateTime ? new Date(p.dateTime).toISOString() : p?.date ? new Date(`${p.date}T00:00:00-03:00`).toISOString() : null;

export type EventoGuardado = {
  id: string;
  inicio: string;
  fim: string;
  titulo: string;
  tipo: "livre" | "compromisso" | "call";
  lead_id: string | null;
};
export type BloqueioDoGoogle = { id: string; inicio: string; fim: string; motivo: string };

// Separa a agenda lida em: calls (eventos ligados a leads), LIVRE, bloqueios e
// compromissos. Evento marcado como "livre" no Google, cancelado ou recusado
// pela closer não ocupa horário.
export function separarEventos(itens: EventoDoGoogle[], leadDoEvento: Map<string, string>) {
  const eventos: EventoGuardado[] = [];
  const bloqueios: BloqueioDoGoogle[] = [];
  for (const ev of itens) {
    if (ev.status === "cancelled") continue;
    const inicio = instanteDoEvento(ev.start);
    const fim = instanteDoEvento(ev.end);
    if (!inicio || !fim || fim <= inicio) continue;
    const titulo = (ev.summary ?? "").trim();
    const lead = leadDoEvento.get(ev.id);
    if (lead) {
      eventos.push({ id: ev.id, inicio, fim, titulo, tipo: "call", lead_id: lead });
      continue;
    }
    const { especial, motivo } = lerTitulo(titulo);
    if (especial === "livre") eventos.push({ id: ev.id, inicio, fim, titulo, tipo: "livre", lead_id: null });
    else if (especial === "bloqueio") bloqueios.push({ id: ev.id, inicio, fim, motivo });
    else if (ev.transparency === "transparent") continue;
    else if (ev.attendees?.some((a) => a.self && a.responseStatus === "declined")) continue;
    else eventos.push({ id: ev.id, inicio, fim, titulo, tipo: "compromisso", lead_id: null });
  }
  return { eventos, bloqueios };
}

export type CallParaGoogle = {
  status: string;
  inicio: string | null;
  atualizado_em: string;
};
export type AcaoDoGoogle =
  | { tipo: "nao_compareceu" }
  | { tipo: "voltou" }
  | { tipo: "remarcou"; inicio: string }
  | { tipo: "realizada" };

const ms = (v: string | null | undefined) => (v ? new Date(v).getTime() : NaN);

// O que a closer mudou no Google vale quando é mais recente que a última
// mudança no CRM. A Realizada automática só depende do relógio.
export function acaoDoGoogle(call: CallParaGoogle, ev: EventoDoGoogle, agora: Date): AcaoDoGoogle | null {
  const inicio = instanteDoEvento(ev.start);
  const fim = instanteDoEvento(ev.end);
  if (!inicio || !fim || ev.status === "cancelled") return null;
  const maisNovo = ms(ev.updated) > ms(call.atualizado_em);
  const { codigo } = lerTitulo(ev.summary ?? "");
  if (call.status === "agendado") {
    if (maisNovo && codigo === "nao_compareceu") return { tipo: "nao_compareceu" };
    if (maisNovo && ms(inicio) !== ms(call.inicio)) return { tipo: "remarcou", inicio };
    if (
      codigo !== "nao_compareceu" &&
      ms(inicio) === ms(call.inicio) &&
      agora.getTime() >= ms(fim) + HORAS_PARA_REALIZADA * 3_600_000
    )
      return { tipo: "realizada" };
    return null;
  }
  // "#" escrito depois de a call ter virado Realizada sozinha (14/12/2026: o
  // closer marcava mais de 2 horas depois e a Central ignorava).
  if (call.status === "realizada" && maisNovo && codigo === "nao_compareceu") return { tipo: "nao_compareceu" };
  if (call.status === "noshow" && maisNovo && codigo !== "nao_compareceu") return { tipo: "voltou" };
  return null;
}

// O closer apagou o evento da call no Google (Ricardo, 10/12/2026: calls da
// Central que não estavam na agenda). Call marcada e ainda por acontecer cujo
// evento sumiu ou foi cancelado volta para a SDR remarcar: a Central nunca
// mostra uma call que não está na agenda do closer. Call que já passou fica
// como está (pode ter acontecido).
export function eventoApagado(call: { status: string; inicio: string | null }, ev: EventoDoGoogle | null, agora: Date) {
  if (call.status !== "agendado" || !(ms(call.inicio) > agora.getTime())) return false;
  return !ev || ev.status === "cancelled";
}

// Call que não ocupa mais a agenda: o evento sai do Google.
export function liberaAgenda(status: string, inicio: string | null, agora: Date) {
  return (
    status === "remarcar" ||
    status === "desistiu" ||
    (status === "perdido" && ms(inicio) > agora.getTime())
  );
}

// Call que precisa de evento no Google: marcada, no futuro, com closer conectada.
export function precisaDeEvento(status: string, inicio: string | null, agora: Date) {
  return status === "agendado" && ms(inicio) > agora.getTime();
}

// Há quanto tempo a agenda foi lida, para o selo da tela.
export function lidaHa(lidoEm: string | null, agora: Date) {
  if (!lidoEm) return "ainda não lida";
  const min = Math.max(0, Math.floor((agora.getTime() - ms(lidoEm)) / 60_000));
  if (min < 1) return "lida agora";
  if (min < 60) return `lida há ${min} min`;
  const horas = Math.floor(min / 60);
  return `lida há ${horas} ${horas === 1 ? "hora" : "horas"}`;
}
