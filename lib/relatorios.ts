// Relatórios e funil das parcerias (etapa E). Só contas, sem banco: testadas
// em relatorios.test.ts. As telas leem os dados e passam para cá.
//
// Definições (documento do Power Desk, seção 3 e 8):
//   call realizada = Realizada, Contrato enviado, Venda fechada e Perdido com
//     motivo depois da call; não comparecimento = Não compareceu e Perdido com
//     o motivo "Não compareceu";
//   comparecimento = realizadas ÷ (realizadas + não compareceu);
//   conversão = vendas ÷ calls realizadas;
//   call conta pelo dia do horário da call; agendamento pelo dia em que foi
//   marcado; venda pelo dia da venda; perda pelo dia em que virou Perdido;
//   na gestão, a call conta para a SDR dona atual do lead.
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).
import { diaDe, somarDias } from "./datas.ts";

export type Venda = {
  entrada?: number;
  parcelas?: number;
  valor_parcela?: number;
  total?: number;
  cheia?: boolean;
  referido?: boolean;
};

export type LeadDoRelatorio = {
  id: string;
  nome: string;
  sdr_id: string;
  closer_id: string | null;
  origem: string;
  perfil: string | null;
  status: string;
  inicio: string | null;
  agendado_em: string | null;
  vendido_em: string | null;
  perdido_em: string | null;
  venda: Venda | null;
  perda_motivo_id: string | null;
  primeira_parcela_paga_em?: string | null;
};

export type Motivo = { id: string; texto: string; sem_call: boolean; nao_compareceu: boolean };
export type Toque = { sdr_id: string; dia: string; tipo: string; total: number; perfil?: string | null };
export type Pessoa = { id: string; nome: string; papel: string };
export type Periodo = { de: string; ate: string };

const motivoDe = (l: LeadDoRelatorio, motivos: Map<string, Motivo>) =>
  l.perda_motivo_id ? motivos.get(l.perda_motivo_id) : undefined;

export function realizada(l: LeadDoRelatorio, motivos: Map<string, Motivo>) {
  if (["realizada", "contrato", "venda"].includes(l.status)) return true;
  return l.status === "perdido" && motivoDe(l, motivos)?.sem_call === false;
}

export function naoCompareceu(l: LeadDoRelatorio, motivos: Map<string, Motivo>) {
  if (l.status === "noshow") return true;
  return l.status === "perdido" && motivoDe(l, motivos)?.nao_compareceu === true;
}

export const dentro = (instante: string | null | undefined, p: Periodo) => {
  if (!instante) return false;
  const dia = instante.length === 10 ? instante : diaDe(instante);
  return dia >= p.de && dia <= p.ate;
};

export const fracao = (parte: number, todo: number) => (todo > 0 ? parte / todo : null);

// Entrada da venda; sem entrada, o 1º pagamento (base da comissão).
export const entradaDaVenda = (v: Venda | null) =>
  Number(v?.entrada ?? 0) > 0 ? Number(v?.entrada) : Number(v?.valor_parcela ?? 0);

// ---------- Períodos ----------

export const PERIODOS = [
  { chave: "hoje", rotulo: "Hoje" },
  { chave: "7d", rotulo: "7 dias" },
  { chave: "30d", rotulo: "30 dias" },
  { chave: "mes", rotulo: "Este mês" },
  { chave: "mes-passado", rotulo: "Mês passado" },
] as const;

const primeiroDoMes = (dia: string) => `${dia.slice(0, 7)}-01`;
export const ultimoDoMes = (dia: string) => {
  const [a, m] = dia.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${dia.slice(0, 7)}-${String(ultimo).padStart(2, "0")}`;
};
const mesAnterior = (dia: string) => primeiroDoMes(somarDias(primeiroDoMes(dia), -1));

// Período escolhido e o anterior de mesmo tamanho (para comparar).
export function periodoDe(chave: string, hoje: string, de?: string, ate?: string) {
  let atual: Periodo;
  if (chave === "personalizado" && de && ate && de <= ate) atual = { de, ate };
  else if (chave === "7d") atual = { de: somarDias(hoje, -6), ate: hoje };
  else if (chave === "30d") atual = { de: somarDias(hoje, -29), ate: hoje };
  else if (chave === "mes") atual = { de: primeiroDoMes(hoje), ate: hoje };
  else if (chave === "mes-passado") {
    const inicio = mesAnterior(hoje);
    atual = { de: inicio, ate: ultimoDoMes(inicio) };
    const antes = mesAnterior(inicio);
    return { atual, anterior: { de: antes, ate: ultimoDoMes(antes) } };
  } else atual = { de: hoje, ate: hoje };
  const dias = Math.round((Date.parse(atual.ate) - Date.parse(atual.de)) / 86_400_000) + 1;
  return { atual, anterior: { de: somarDias(atual.de, -dias), ate: somarDias(atual.de, -1) } };
}

// Semana de segunda a domingo e mês do dia 1 ao último (funil).
export function semanaDe(dia: string): Periodo {
  const dow = new Date(`${dia}T12:00:00Z`).getUTCDay();
  const de = somarDias(dia, -((dow + 6) % 7));
  return { de, ate: somarDias(de, 6) };
}
export const mesDe = (dia: string): Periodo => ({ de: primeiroDoMes(dia), ate: ultimoDoMes(dia) });

// ---------- Números do período ----------

export type Numeros = {
  envios: number;
  frias: number;
  quentes: number;
  follows: number;
  conversoes: number;
  agendamentos: number;
  calls: number;
  realizadas: number;
  naoCompareceram: number;
  comparecimento: number | null;
  vendas: number;
  cheias: number;
  faturamento: number;
  entradas: number;
  conversao: number | null;
};

const VAZIO: Numeros = {
  envios: 0,
  frias: 0,
  quentes: 0,
  follows: 0,
  conversoes: 0,
  agendamentos: 0,
  calls: 0,
  realizadas: 0,
  naoCompareceram: 0,
  comparecimento: null,
  vendas: 0,
  cheias: 0,
  faturamento: 0,
  entradas: 0,
  conversao: null,
};

// Números de um período, de todos ou filtrados (por SDR dona ou por closer).
export function numeros(
  p: Periodo,
  leads: LeadDoRelatorio[],
  toques: Toque[],
  motivos: Map<string, Motivo>,
  filtro: { sdr?: string; closer?: string; perfil?: string } = {},
): Numeros {
  const n = { ...VAZIO };
  for (const t of toques) {
    if (filtro.closer || (filtro.sdr && t.sdr_id !== filtro.sdr) || !dentro(t.dia, p)) continue;
    // Por perfil: o toque de agendamento não tem perfil; quem conta é o lead (abaixo).
    if (filtro.perfil && (t.perfil !== filtro.perfil || t.tipo === "agendamento")) continue;
    const total = Number(t.total);
    if (t.tipo === "fria") n.frias += total;
    else if (t.tipo === "quente") n.quentes += total;
    else if (t.tipo === "follow") n.follows += total;
    else if (t.tipo === "conversao") n.conversoes += total;
    else if (t.tipo === "agendamento") n.agendamentos += total;
  }
  n.envios = n.frias + n.quentes + n.follows;
  for (const l of leads) {
    if (filtro.sdr && l.sdr_id !== filtro.sdr) continue;
    if (filtro.closer && l.closer_id !== filtro.closer) continue;
    if (filtro.perfil) {
      if (l.perfil !== filtro.perfil) continue;
      if (l.status !== "aceitou" && dentro(l.agendado_em, p)) n.agendamentos += 1;
    }
    if (l.closer_id && dentro(l.inicio, p) && !["aceitou", "desistiu"].includes(l.status)) {
      n.calls += 1;
      if (realizada(l, motivos)) n.realizadas += 1;
      if (naoCompareceu(l, motivos)) n.naoCompareceram += 1;
    }
    if (l.status === "venda" && dentro(l.vendido_em, p)) {
      n.vendas += 1;
      if (l.venda?.cheia) n.cheias += 1;
      n.faturamento += Number(l.venda?.total ?? 0);
      n.entradas += entradaDaVenda(l.venda);
    }
  }
  n.comparecimento = fracao(n.realizadas, n.realizadas + n.naoCompareceram);
  n.conversao = fracao(n.vendas, n.realizadas);
  return n;
}

// Variação contra o período anterior, para o cartão ("+3", "-12%").
export function variacao(atual: number | null, anterior: number | null, emPontos = false) {
  if (atual === null || anterior === null) return null;
  if (emPontos) return Math.round((atual - anterior) * 100);
  return atual - anterior;
}

// ---------- Perdas ----------

export function porQuePerdemos(p: Periodo, leads: LeadDoRelatorio[], motivos: Map<string, Motivo>) {
  const contagem = new Map<string, number>();
  for (const l of leads) {
    if (l.status !== "perdido" || !dentro(l.perdido_em, p)) continue;
    const texto = motivoDe(l, motivos)?.texto ?? "Sem motivo";
    contagem.set(texto, (contagem.get(texto) ?? 0) + 1);
  }
  return [...contagem].map(([motivo, total]) => ({ motivo, total })).sort((a, b) => b.total - a.total);
}

// ---------- Aceitaram sem agenda e remarcadas ----------

export type EventoDoLead = { lead_id: string; tipo: string; criado_em: string; quem: string | null; detalhe: Record<string, unknown> | null };

export function aceites(p: Periodo, eventos: EventoDoLead[], leads: LeadDoRelatorio[]) {
  const status = new Map(leads.map((l) => [l.id, l.status]));
  const aceitou = eventos.filter((e) => e.tipo === "aceitou" && dentro(e.criado_em, p));
  let agendaram = 0;
  let dias = 0;
  for (const a of aceitou) {
    const marcou = eventos
      .filter((e) => e.lead_id === a.lead_id && e.tipo === "agendou" && e.criado_em > a.criado_em)
      .sort((x, y) => x.criado_em.localeCompare(y.criado_em))[0];
    if (marcou) {
      agendaram += 1;
      dias += (Date.parse(marcou.criado_em) - Date.parse(a.criado_em)) / 86_400_000;
    }
  }
  return {
    aceitaram: aceitou.length,
    agendaram,
    desistiram: aceitou.filter((a) => status.get(a.lead_id) === "desistiu").length,
    aguardando: aceitou.filter((a) => status.get(a.lead_id) === "aceitou").length,
    mediaDias: agendaram ? dias / agendaram : null,
  };
}

// Remarcações pedidas pelo lead (feitas pela SDR antes da call). As que a
// closer fez arrastando no Google não entram.
export const remarcadas = (p: Periodo, eventos: EventoDoLead[]) =>
  eventos.filter(
    (e) => (e.tipo === "remarcou" || e.tipo === "pediu_remarcar") && e.detalhe?.origem !== "google" && dentro(e.criado_em, p),
  ).length;

// ---------- Funil ----------

export type EtapaDoFunil = { etapa: string; total: number | null; quem: { nome: string; total: number }[]; nota?: string };

export function funil(
  p: Periodo,
  leads: LeadDoRelatorio[],
  toques: Toque[],
  motivos: Map<string, Motivo>,
  pessoas: Pessoa[],
): EtapaDoFunil[] {
  const nome = (id: string | null) => pessoas.find((x) => x.id === id)?.nome ?? "Sem nome";
  const somar = (pares: [string | null, number][]) => {
    const m = new Map<string, number>();
    for (const [id, v] of pares) if (v) m.set(nome(id), (m.get(nome(id)) ?? 0) + v);
    return [...m].map(([n, total]) => ({ nome: n, total })).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
  };
  const doPeriodo = toques.filter((t) => dentro(t.dia, p));
  const deToque = (tipos: string[]) => somar(doPeriodo.filter((t) => tipos.includes(t.tipo)).map((t) => [t.sdr_id, Number(t.total)]));
  const total = (q: { total: number }[]) => q.reduce((s, x) => s + x.total, 0);

  const comCall = leads.filter((l) => l.closer_id && dentro(l.inicio, p));
  const realizadas = comCall.filter((l) => realizada(l, motivos));
  const proposta = comCall.filter((l) => ["contrato", "venda"].includes(l.status));
  const vendas = leads.filter((l) => l.status === "venda" && dentro(l.vendido_em, p));

  const abordados = deToque(["fria", "quente"]);
  const responderam = deToque(["conversao"]);
  const agendados = deToque(["agendamento"]);
  const quemFechou = somar(vendas.map((l) => [l.closer_id, 1]));
  const quemAgendou = somar(vendas.map((l) => [l.sdr_id, 1]));
  return [
    { etapa: "Abordados", total: total(abordados), quem: abordados, nota: "Abordagens frias e quentes." },
    { etapa: "Responderam", total: total(responderam), quem: responderam, nota: "Conversões registradas pela SDR." },
    { etapa: "Conversa qualificada", total: null, quem: [], nota: "Ainda sem registro: falta decidir como a SDR marca." },
    { etapa: "Agendados", total: total(agendados), quem: agendados },
    { etapa: "Calls realizadas", total: realizadas.length, quem: somar(realizadas.map((l) => [l.closer_id, 1])) },
    { etapa: "Proposta enviada", total: proposta.length, quem: somar(proposta.map((l) => [l.closer_id, 1])), nota: "Contrato enviado ou venda." },
    {
      etapa: "Vendas fechadas",
      total: vendas.length,
      quem: [
        ...quemFechou.map((q) => ({ nome: `${q.nome} (fechou)`, total: q.total })),
        ...quemAgendou.map((q) => ({ nome: `${q.nome} (agendou)`, total: q.total })),
      ],
    },
  ];
}

// ---------- Relatório do dia para o grupo Funis ----------

export const PERFIS: Record<string, string> = { eusouomac: "Eusouomac", arthur: "Arthur" };

// Ranking com empate na mesma posição: 1º, 1º, 3º.
export function ranking<T>(itens: T[], valor: (t: T) => number) {
  const ordenados = [...itens].sort((a, b) => valor(b) - valor(a));
  return ordenados.map((item, i) => ({
    item,
    posicao: ordenados.findIndex((x) => valor(x) === valor(item)) + 1 || i + 1,
  }));
}

export function relatorioDoDia(
  dia: string,
  leads: LeadDoRelatorio[],
  toques: Toque[],
  motivos: Map<string, Motivo>,
  pessoas: Pessoa[],
) {
  const p = { de: dia, ate: dia };
  const sdrs = pessoas.filter((x) => x.papel === "sdr");
  const closers = pessoas.filter((x) => x.papel === "closer");
  const geral = numeros(p, leads, toques, motivos);
  const porSdr = sdrs.map((s) => ({ s, n: numeros(p, leads, toques, motivos, { sdr: s.id }) }));
  const marcadosHoje = leads.filter((l) => l.status !== "aceitou" && dentro(l.agendado_em, p));
  const perfis = new Map<string, number>();
  for (const l of marcadosHoje) {
    const k = l.perfil ? (PERFIS[l.perfil] ?? l.perfil) : "Sem perfil";
    perfis.set(k, (perfis.get(k) ?? 0) + 1);
  }
  const [a, m, d] = dia.split("-");
  const linhas = [
    `RELATÓRIO DO DIA ${d}/${m}/${a}`,
    "",
    "AGENDAMENTOS",
    ...porSdr.map(({ s, n }) => `${s.nome.toUpperCase()}: ${n.agendamentos}`),
    `Total: ${geral.agendamentos}`,
    "",
    `Abordagens: ${geral.frias + geral.quentes} (${geral.frias} frias e ${geral.quentes} quentes)`,
    `Follows: ${geral.follows}`,
    `Conversões: ${geral.conversoes}`,
  ];
  const porPerfil = Object.entries(PERFIS).map(([id, nome]) => ({ nome, n: numeros(p, leads, toques, motivos, { perfil: id }) }));
  if (perfis.size || porPerfil.some((x) => x.n.envios)) {
    linhas.push("", "Por perfil");
    for (const { nome, n } of porPerfil) {
      if (!n.envios && !n.agendamentos && !n.conversoes) continue;
      linhas.push(`${nome}: ${n.envios} envios, ${n.conversoes} ${n.conversoes === 1 ? "conversão" : "conversões"}, ${n.agendamentos} ${n.agendamentos === 1 ? "agendamento" : "agendamentos"}`);
    }
    if (perfis.get("Sem perfil")) linhas.push(`Agendamentos sem perfil: ${perfis.get("Sem perfil")}`);
  }
  if (closers.length) {
    linhas.push("", "Reuniões dos closers");
    for (const c of closers) {
      const n = numeros(p, leads, toques, motivos, { closer: c.id });
      linhas.push(`${c.nome}: ${n.calls} ${n.calls === 1 ? "agendada" : "agendadas"}, ${n.realizadas} ${n.realizadas === 1 ? "realizada" : "realizadas"}`);
    }
  }
  if (porSdr.length) {
    linhas.push("", "Ranking do dia");
    for (const { item, posicao } of ranking(porSdr, (x) => x.n.agendamentos)) {
      linhas.push(`${posicao}º ${item.s.nome.toUpperCase()} (${item.n.agendamentos})`);
    }
  }
  return linhas.join("\n");
}
