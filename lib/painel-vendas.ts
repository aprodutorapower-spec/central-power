// Painel de vendas do admin (Ricardo, 10/12/2026, no molde do painel das
// social sellers da Berry). Só contas, sem banco: testadas em
// painel-vendas.test.ts. As definições de call, realizada, não compareceu e
// conversão são as mesmas dos Relatórios (lib/relatorios.ts).
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).
import { diaDe, somarDias } from "./datas.ts";
import {
  dentro,
  fracao,
  mesDe,
  naoCompareceu,
  numeros,
  realizada,
  semanaDe,
  ultimoDoMes,
  type LeadDoRelatorio,
  type Motivo,
  type Numeros,
  type Periodo,
  type Toque,
} from "./relatorios.ts";
import { NOME_STATUS, PERFIS_ORIGEM, statusEfetivo, type StatusLead } from "./vendas.ts";

export type LeadDoPainel = LeadDoRelatorio & { instagram: string | null };
export type Filtro = { sdr?: string; closer?: string };

// Meta de conversão do closer (vendas ÷ calls realizadas), como no painel da
// Berry. Mudar aqui, num lugar só.
export const META_CONVERSAO_CLOSER = 0.3;

// ---------- Período ----------

export const PERIODOS_PAINEL = [
  { chave: "semana", rotulo: "Esta semana" },
  { chave: "semana-passada", rotulo: "Semana passada" },
  { chave: "mes", rotulo: "Este mês" },
  { chave: "mes-passado", rotulo: "Mês passado" },
  { chave: "28d", rotulo: "Últimos 28 dias" },
  { chave: "30d", rotulo: "Últimos 30 dias" },
] as const;

// Semana de segunda a domingo. Sem escolha, vale "Esta semana".
export function periodoDoPainel(chave: string | undefined, hoje: string, de?: string, ate?: string) {
  if (de && ate && /^\d{4}-\d{2}-\d{2}$/.test(de) && /^\d{4}-\d{2}-\d{2}$/.test(ate) && de <= ate)
    return { chave: "personalizado", periodo: { de, ate } };
  switch (chave) {
    case "semana-passada":
      return { chave, periodo: semanaDe(somarDias(semanaDe(hoje).de, -1)) };
    case "mes":
      return { chave, periodo: mesDe(hoje) };
    case "mes-passado": {
      const inicio = `${somarDias(`${hoje.slice(0, 7)}-01`, -1).slice(0, 7)}-01`;
      return { chave, periodo: { de: inicio, ate: ultimoDoMes(inicio) } };
    }
    case "28d":
      return { chave, periodo: { de: somarDias(hoje, -27), ate: hoje } };
    case "30d":
      return { chave, periodo: { de: somarDias(hoje, -29), ate: hoje } };
    default:
      return { chave: "semana", periodo: semanaDe(hoje) };
  }
}

const passa = (l: LeadDoRelatorio, f: Filtro) =>
  (!f.sdr || l.sdr_id === f.sdr) && (!f.closer || l.closer_id === f.closer);

// Lead que chegou a ter call marcada com um closer.
const teveCall = (l: LeadDoRelatorio) => l.closer_id != null && !["aceitou", "desistiu"].includes(l.status);

// ---------- Calls de hoje ----------

export type CallDoDia = { lead: LeadDoPainel; status: StatusLead };

export function callsDoDia(leads: LeadDoPainel[], dia: string, agora: Date): CallDoDia[] {
  return leads
    .filter((l) => teveCall(l) && l.inicio && diaDe(l.inicio) === dia)
    .sort((a, b) => (a.inicio ?? "").localeCompare(b.inicio ?? ""))
    .map((lead) => ({ lead, status: statusEfetivo(lead.status, lead.inicio, agora) }));
}

// ---------- Resumo do período ----------

export type Resumo = Numeros & {
  emNegociacao: number;
  contratos: number;
  perdidosDepoisDaCall: number;
};

export function resumo(
  p: Periodo,
  leads: LeadDoRelatorio[],
  toques: Toque[],
  motivos: Map<string, Motivo>,
  f: Filtro = {},
): Resumo {
  const n = numeros(p, leads, toques, motivos, f);
  let emNegociacao = 0;
  let contratos = 0;
  let perdidosDepoisDaCall = 0;
  for (const l of leads) {
    if (!passa(l, f)) continue;
    if (teveCall(l) && dentro(l.inicio, p)) {
      if (l.status === "realizada" || l.status === "contrato") emNegociacao += 1;
      if (l.status === "contrato") contratos += 1;
    }
    if (l.status === "perdido" && dentro(l.perdido_em, p) && realizada(l, motivos)) perdidosDepoisDaCall += 1;
  }
  return { ...n, emNegociacao, contratos, perdidosDepoisDaCall };
}

// ---------- Funil agora (fotografia, não depende do período) ----------

// Ordem e nomes das fatias de "Onde os leads estão agora".
export const ORDEM_AGORA: StatusLead[] = [
  "aceitou",
  "agendado",
  "aguardando",
  "realizada",
  "contrato",
  "venda",
  "noshow",
  "remarcar",
  "perdido",
  "desistiu",
];

export function fotografia(leads: LeadDoRelatorio[], motivos: Map<string, Motivo>, agora: Date, f: Filtro = {}) {
  const porStatus = new Map<StatusLead, number>();
  let total = 0;
  const acumulado = { leads: 0, agendadas: 0, realizadas: 0, contratos: 0, vendas: 0, perdidos: 0 };
  for (const l of leads) {
    if (!passa(l, f)) continue;
    const s = statusEfetivo(l.status, l.inicio, agora);
    porStatus.set(s, (porStatus.get(s) ?? 0) + 1);
    total += 1;
    acumulado.leads += 1;
    if (teveCall(l)) acumulado.agendadas += 1;
    if (realizada(l, motivos)) acumulado.realizadas += 1;
    if (l.status === "contrato" || l.status === "venda") acumulado.contratos += 1;
    if (l.status === "venda") acumulado.vendas += 1;
    if (l.status === "perdido") acumulado.perdidos += 1;
  }
  const fatias = ORDEM_AGORA.filter((s) => porStatus.get(s)).map((s) => ({
    status: s,
    nome: NOME_STATUS[s],
    total: porStatus.get(s) ?? 0,
    parte: fracao(porStatus.get(s) ?? 0, total) ?? 0,
  }));
  const conta = (s: StatusLead) => porStatus.get(s) ?? 0;
  return {
    total,
    fatias,
    cartoes: {
      proximas: conta("agendado"),
      aguardando: conta("aguardando"),
      emNegociacao: conta("realizada") + conta("contrato"),
      vendas: conta("venda"),
    },
    acumulado,
  };
}

// ---------- Por perfil do Instagram ----------

export type LinhaDePerfil = {
  perfil: string;
  nomePerfil: string;
  sdr: string;
  envios: number;
  conversoes: number;
  agendamentos: number;
  realizadas: number;
  vendas: number;
};

const nomeDoPerfil = (p: string) => PERFIS_ORIGEM.find(([id]) => id === p)?.[1] ?? (p || "Sem perfil");

// Uma linha por perfil e SDR. Touch points pelo perfil do touch point;
// agendamentos, calls e vendas pelo perfil do lead (como nos Relatórios).
export function porPerfil(
  p: Periodo,
  leads: LeadDoRelatorio[],
  toques: Toque[],
  motivos: Map<string, Motivo>,
  f: Filtro = {},
): LinhaDePerfil[] {
  const linhas = new Map<string, LinhaDePerfil>();
  const linha = (perfil: string, sdr: string) => {
    const chave = `${perfil}|${sdr}`;
    let l = linhas.get(chave);
    if (!l) {
      l = { perfil, nomePerfil: nomeDoPerfil(perfil), sdr, envios: 0, conversoes: 0, agendamentos: 0, realizadas: 0, vendas: 0 };
      linhas.set(chave, l);
    }
    return l;
  };
  if (!f.closer) {
    for (const t of toques) {
      if (!t.perfil || (f.sdr && t.sdr_id !== f.sdr) || !dentro(t.dia, p)) continue;
      const total = Number(t.total);
      if (t.tipo === "fria" || t.tipo === "quente" || t.tipo === "follow") linha(t.perfil, t.sdr_id).envios += total;
      else if (t.tipo === "conversao") linha(t.perfil, t.sdr_id).conversoes += total;
    }
  }
  for (const l of leads) {
    if (!l.perfil || !passa(l, f)) continue;
    if (l.status !== "aceitou" && dentro(l.agendado_em, p)) linha(l.perfil, l.sdr_id).agendamentos += 1;
    if (teveCall(l) && dentro(l.inicio, p) && realizada(l, motivos)) linha(l.perfil, l.sdr_id).realizadas += 1;
    if (l.status === "venda" && dentro(l.vendido_em, p)) linha(l.perfil, l.sdr_id).vendas += 1;
  }
  return [...linhas.values()].sort((a, b) => b.envios - a.envios || b.agendamentos - a.agendamentos);
}

// Os mesmos números somados por perfil (para os dois quadros de cima).
export function totaisPorPerfil(linhas: LinhaDePerfil[]) {
  const t = new Map<string, LinhaDePerfil>();
  for (const l of linhas) {
    const s = t.get(l.perfil) ?? { ...l, sdr: "", envios: 0, conversoes: 0, agendamentos: 0, realizadas: 0, vendas: 0 };
    s.envios += l.envios;
    s.conversoes += l.conversoes;
    s.agendamentos += l.agendamentos;
    s.realizadas += l.realizadas;
    s.vendas += l.vendas;
    t.set(l.perfil, s);
  }
  return [...t.values()].sort((a, b) => b.agendamentos - a.agendamentos);
}

// ---------- Por closer ----------

export type LeadDoCloser = { lead: LeadDoPainel; status: StatusLead };

export function doCloser(
  p: Periodo,
  leads: LeadDoPainel[],
  motivos: Map<string, Motivo>,
  agora: Date,
  closer: string | null,
  f: Filtro = {},
) {
  const deste = leads.filter((l) => (!closer || l.closer_id === closer) && passa(l, f) && teveCall(l));
  const calls = deste.filter((l) => dentro(l.inicio, p));
  const realizadas = calls.filter((l) => realizada(l, motivos)).length;
  const ganhos = deste.filter((l) => l.status === "venda" && dentro(l.vendido_em, p)).length;
  const perdas = deste.filter((l) => l.status === "perdido" && dentro(l.perdido_em, p)).length;
  const andamento = deste.filter((l) =>
    ["agendado", "aguardando", "realizada", "contrato"].includes(statusEfetivo(l.status, l.inicio, agora)),
  ).length;
  const conversao = fracao(ganhos, realizadas);
  // Quantas vendas a mais para a conversão chegar à meta, com as calls de hoje.
  const faltam = Math.max(0, Math.ceil(META_CONVERSAO_CLOSER * realizadas - ganhos - 1e-9));
  const funil = [
    { etapa: "Call agendada", total: calls.length },
    { etapa: "Call realizada", total: realizadas },
    { etapa: "Contrato enviado", total: calls.filter((l) => l.status === "contrato").length },
    { etapa: "Venda fechada", total: calls.filter((l) => l.status === "venda").length },
    { etapa: "Não compareceu", total: calls.filter((l) => naoCompareceu(l, motivos)).length },
    { etapa: "Perdido na call", total: calls.filter((l) => l.status === "perdido" && realizada(l, motivos)).length },
  ];
  const lista: LeadDoCloser[] = calls
    .map((lead) => ({ lead, status: statusEfetivo(lead.status, lead.inicio, agora) }))
    .sort((a, b) => ORDEM_AGORA.indexOf(b.status) - ORDEM_AGORA.indexOf(a.status) || (b.lead.inicio ?? "").localeCompare(a.lead.inicio ?? ""));
  return { calls: calls.length, realizadas, ganhos, perdas, andamento, conversao, faltam, funil, lista };
}

// ---------- Texto para copiar ----------

const p100 = (v: number | null) => (v === null ? "—" : `${Math.floor(v * 1000 + 1e-6) / 10}%`.replace(".", ","));

export function textoDoResumo(r: Resumo, periodo: string, filtro: string) {
  return [
    `RESUMO DE VENDAS · ${periodo}${filtro ? ` · ${filtro}` : ""}`,
    "",
    `Touch points enviados: ${r.envios}`,
    `Conversões (responderam): ${r.conversoes}`,
    `Calls agendadas: ${r.agendamentos}`,
    `Calls no período: ${r.calls}`,
    `Calls realizadas: ${r.realizadas}`,
    `Não compareceram: ${r.naoCompareceram}`,
    `Comparecimento: ${p100(r.comparecimento)}`,
    `Em negociação: ${r.emNegociacao}`,
    `Contratos enviados: ${r.contratos}`,
    `Vendas: ${r.vendas}`,
    `Perdidos depois da call: ${r.perdidosDepoisDaCall}`,
    `Conversão (vendas ÷ realizadas): ${p100(r.conversao)}`,
  ].join("\n");
}
