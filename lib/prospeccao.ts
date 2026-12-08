// Regras da rotina das SDRs (vindas do Power Desk do Haron). Os números são
// decisão de negócio: mudam aqui, em um lugar só.
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).
import { formatarData } from "./datas.ts";
import { PERFIS_ORIGEM } from "./vendas.ts";

export const META_ENVIOS_DIA = 160;
// Ritmo: 16 envios por hora a partir das 9h (às 9h espera 16, às 11h, 48).
export const ENVIOS_POR_HORA = 16;
export const HORA_INICIO = 9;
// Grade das barras por hora: das 9h às 18h.
export const HORA_FIM_GRADE = 18;

export const TIPOS_TOQUE = ["fria", "quente", "follow", "conversao"] as const;
export type TipoToque = (typeof TIPOS_TOQUE)[number];

export const ROTULO_TOQUE: Record<TipoToque, string> = {
  fria: "Abordagem fria",
  quente: "Abordagem quente",
  follow: "Follow-up",
  conversao: "Conversão",
};

// Envio = fria + quente + follow. Conversão é o lead respondendo, não conta.
export function ehEnvio(tipo: string) {
  return tipo === "fria" || tipo === "quente" || tipo === "follow";
}

// Perfil do Instagram de onde a SDR está prospectando (o mesmo do lead).
export type PerfilToque = (typeof PERFIS_ORIGEM)[number][0];
export const PERFIS_TOQUE = PERFIS_ORIGEM;
export const ehPerfil = (p: unknown): p is PerfilToque => PERFIS_ORIGEM.some(([id]) => id === p);

export type Contagem = Record<TipoToque, number> & { agendamento: number };

export function contar(toques: { tipo: string }[]): Contagem {
  const c: Contagem = { fria: 0, quente: 0, follow: 0, conversao: 0, agendamento: 0 };
  for (const t of toques) if (t.tipo in c) c[t.tipo as keyof Contagem] += 1;
  return c;
}

export function envios(c: Contagem) {
  return c.fria + c.quente + c.follow;
}

// Hora e minuto em São Paulo.
export function horaSP(instante: Date) {
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instante);
  const valor = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value ?? 0);
  return { hora: valor("hour"), minuto: valor("minute") };
}

// Quantos envios eram esperados até a hora atual (a hora corrente já conta).
export function metaAte(hora: number) {
  if (hora < HORA_INICIO) return 0;
  return Math.min(META_ENVIOS_DIA, (hora - HORA_INICIO + 1) * ENVIOS_POR_HORA);
}

export function noRitmo(totalEnvios: number, hora: number) {
  return totalEnvios >= metaAte(hora);
}

// Envios por hora cheia, das 9h às 18h (envio antes das 9h entra às 9h; depois
// das 18h, às 18h), para as barras do topo.
export function enviosPorHora(toques: { tipo: string; criado_em: string }[]) {
  const barras = Array.from({ length: HORA_FIM_GRADE - HORA_INICIO + 1 }, (_, i) => ({
    hora: HORA_INICIO + i,
    envios: 0,
  }));
  for (const t of toques) {
    if (!ehEnvio(t.tipo)) continue;
    const { hora } = horaSP(new Date(t.criado_em));
    const i = Math.min(Math.max(hora, HORA_INICIO), HORA_FIM_GRADE) - HORA_INICIO;
    barras[i].envios += 1;
  }
  return barras;
}

// Checklist do dia. Cada grupo é só "feito" ou "pendente": passar do horário
// não muda nada (decisão do Haron: nada de "atrasado" na tela).
export const CHECKLIST = [
  {
    id: "abertura",
    prazo: "até 9h",
    titulo: "Abertura",
    itens: [
      ["abertura-1", "Confirmar as calls de hoje no grupo de cada lead."],
      ["abertura-2", "Responder todas as mensagens pendentes do Direct (ninguém fica sem resposta da noite anterior)."],
      ["abertura-3", "Ver mensagens de anúncio, novos seguidores e comentários. Separar quem vira abordagem quente do dia."],
      ["abertura-4", "Montar a lista quente do dia (40 nomes): Direct antigo, curtidas de posts, comentários e lives antigas."],
    ],
  },
  {
    id: "links1",
    prazo: "até 12h",
    titulo: "Links dos grupos (1ª rodada)",
    itens: [
      ["links1-1", "Mac, Haron e Arthur adicionados em todos os grupos de call criados desde ontem."],
      ["links1-2", "Mandar no grupo Funis o link de todos os grupos de call em que o lead já entrou."],
    ],
  },
  {
    id: "links2",
    prazo: "até 18h",
    titulo: "Links dos grupos (2ª rodada)",
    itens: [["links2-1", "Mandar no grupo Funis os links dos grupos criados à tarde em que o lead já entrou."]],
  },
  {
    id: "relatorio",
    prazo: "até 19h30",
    titulo: "Relatório do dia",
    itens: [
      ["relatorio-1", "Mandar o relatório no grupo Funis (modelo pronto na aba Relatório)."],
      ["relatorio-2", "Preencher a planilha de métricas diárias."],
    ],
  },
] as const;

export function grupoFeito(grupo: (typeof CHECKLIST)[number], marcados: Set<string>) {
  return grupo.itens.every(([id]) => marcados.has(id));
}

// Primeiro grupo ainda pendente, na ordem do dia.
export function proximoPrazo(marcados: Set<string>) {
  return CHECKLIST.find((g) => !grupoFeito(g, marcados)) ?? null;
}

export function itemDoChecklist(id: string) {
  return CHECKLIST.some((g) => g.itens.some(([item]) => item === id));
}

// Texto para colar no WhatsApp (modelo do Power Desk).
export type Transferencias = {
  recebidos: { lead: string; outra: string }[];
  transferidos: { lead: string; outra: string }[];
};

// Contagem por perfil (toques sem perfil ficam de fora).
export function porPerfil(toques: { tipo: string; perfil?: string | null }[]) {
  return PERFIS_ORIGEM.map(([id, nome]) => ({ id, nome, c: contar(toques.filter((t) => t.perfil === id)) }));
}

export function relatorioDaSdr(
  nome: string,
  dia: string,
  c: Contagem,
  t: Transferencias = { recebidos: [], transferidos: [] },
  perfis: { nome: string; c: Contagem }[] = [],
) {
  const linhasPerfil = perfis
    .filter((p) => envios(p.c) + p.c.conversao > 0)
    .map((p) => `${p.nome}: ${envios(p.c)} envios (${p.c.fria} frias, ${p.c.quente} quentes, ${p.c.follow} follows) e ${p.c.conversao} ${p.c.conversao === 1 ? "conversão" : "conversões"}`);
  const lista = (itens: Transferencias["recebidos"], palavra: string) =>
    itens.map((i) => `${i.lead}, ${palavra} ${i.outra}`).join("; ");
  return [
    `RELATÓRIO DE PROSPECÇÃO ${formatarData(dia)}`,
    nome,
    "",
    `Agendamentos: ${c.agendamento}`,
    ...(t.recebidos.length
      ? [`Recebidos por transferência: ${t.recebidos.length} (${lista(t.recebidos, "de")})`]
      : []),
    ...(t.transferidos.length
      ? [`Transferidos: ${t.transferidos.length} (${lista(t.transferidos, "para")})`]
      : []),
    "",
    "Sendo:",
    `${c.fria + c.quente} abordagens (${c.fria} ${c.fria === 1 ? "fria" : "frias"} e ${c.quente} ${c.quente === 1 ? "quente" : "quentes"})`,
    `${c.follow} ${c.follow === 1 ? "follow" : "follows"}`,
    `${c.conversao} ${c.conversao === 1 ? "conversão" : "conversões"}`,
    "",
    `Total de envios: ${envios(c)} de ${META_ENVIOS_DIA}`,
    ...(linhasPerfil.length ? ["", "Por perfil", ...linhasPerfil] : []),
  ].join("\n");
}
