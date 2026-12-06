// Comissão do mês das parcerias (etapa E). Só contas: testadas em
// comissoes.test.ts. Regras do documento do Power Desk (seção 11); os números
// ficam na tabela regras_comissao (o admin edita; vale a partir do mês seguinte)
// e o padrão está em REGRAS_PADRAO.
//
// Closer: % sobre a entrada (ou o 1º pagamento, sem entrada) das vendas
//   registradas no mês, pela faixa de conversão do mês. Menos de 60 calls
//   realizadas = primeira faixa; última faixa só com 80% de vendas cheias.
//   Lead referido: 8% daquela venda (se a SDR já trouxe como Indicação, a
//   closer recebe pela faixa normal).
// SDR: R$ 100 por venda (R$ 500 se a origem é Indicação), no mês em que a 1ª
//   parcela é marcada como paga. Bônus por semana (domingo a sábado) que
//   termina dentro do mês: por agendados e por comparecimento; abaixo de 70%
//   de comparecimento, a semana não tem bônus.
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).
import { somarDias } from "./datas.ts";
import {
  dentro,
  entradaDaVenda,
  fracao,
  naoCompareceu,
  realizada,
  ultimoDoMes,
  type LeadDoRelatorio,
  type Motivo,
  type Periodo,
  type Pessoa,
  type Toque,
} from "./relatorios.ts";

export type Regras = {
  // Faixas de conversão: de "a partir de" (fração) em diante vale o percentual.
  faixas: { aPartirDe: number; percentual: number }[];
  minimoCalls: number;
  cheiasParaTopo: number;
  percentualReferido: number;
  sdrPorVenda: number;
  sdrPorVendaIndicacao: number;
  bonusAgendados: { minimo: number; valor: number }[];
  bonusComparecimento: { minimo: number; valor: number }[];
  comparecimentoQueZera: number;
};

export const REGRAS_PADRAO: Regras = {
  faixas: [
    { aPartirDe: 0, percentual: 0.03 },
    { aPartirDe: 0.12, percentual: 0.04 },
    { aPartirDe: 0.15, percentual: 0.05 },
    { aPartirDe: 0.2, percentual: 0.06 },
  ],
  minimoCalls: 60,
  cheiasParaTopo: 0.8,
  percentualReferido: 0.08,
  sdrPorVenda: 100,
  sdrPorVendaIndicacao: 500,
  // Vale o nível mais alto alcançado.
  bonusAgendados: [
    { minimo: 30, valor: 100 },
    { minimo: 36, valor: 200 },
  ],
  // Somam: 75% dá 50; 80% dá mais 50.
  bonusComparecimento: [
    { minimo: 0.75, valor: 50 },
    { minimo: 0.8, valor: 50 },
  ],
  comparecimentoQueZera: 0.7,
};

const centavos = (v: number) => Math.round(v * 100) / 100;

export type VendaDaComissao = {
  lead_id: string;
  lead: string;
  base: number;
  percentual: number;
  valor: number;
  referido: boolean;
};

export type LinhaCloser = {
  perfil_id: string;
  nome: string;
  realizadas: number;
  vendas: number;
  conversao: number | null;
  cheias: number | null;
  percentual: number;
  trava: string | null;
  vendasDoMes: VendaDaComissao[];
  valor: number;
};

export function comissaoDaCloser(
  closer: Pessoa,
  mes: Periodo,
  leads: LeadDoRelatorio[],
  motivos: Map<string, Motivo>,
  r: Regras,
): LinhaCloser {
  const dela = leads.filter((l) => l.closer_id === closer.id);
  const realizadas = dela.filter((l) => dentro(l.inicio, mes) && realizada(l, motivos)).length;
  const vendas = dela.filter((l) => l.status === "venda" && dentro(l.vendido_em, mes));
  const conversao = fracao(vendas.length, realizadas);
  const cheias = fracao(vendas.filter((l) => l.venda?.cheia).length, vendas.length);

  const faixas = [...r.faixas].sort((a, b) => a.aPartirDe - b.aPartirDe);
  let indice = 0;
  faixas.forEach((f, i) => {
    if ((conversao ?? 0) >= f.aPartirDe) indice = i;
  });
  let trava: string | null = null;
  if (realizadas < r.minimoCalls && indice > 0) {
    indice = 0;
    trava = `Menos de ${r.minimoCalls} calls realizadas no mês: fica na primeira faixa.`;
  } else if (indice === faixas.length - 1 && indice > 0 && (cheias ?? 0) < r.cheiasParaTopo) {
    indice -= 1;
    trava = `Menos de ${Math.round(r.cheiasParaTopo * 100)}% de vendas cheias: segura na faixa anterior.`;
  }
  const percentual = faixas[indice]?.percentual ?? 0;

  const vendasDoMes = vendas.map((l) => {
    const referido = Boolean(l.venda?.referido) && l.origem !== "indicacao";
    const pct = referido ? r.percentualReferido : percentual;
    const base = entradaDaVenda(l.venda);
    return { lead_id: l.id, lead: l.nome, base, percentual: pct, valor: centavos(base * pct), referido };
  });
  return {
    perfil_id: closer.id,
    nome: closer.nome,
    realizadas,
    vendas: vendas.length,
    conversao,
    cheias,
    percentual,
    trava,
    vendasDoMes,
    valor: centavos(vendasDoMes.reduce((s, v) => s + v.valor, 0)),
  };
}

export type SemanaDoBonus = {
  de: string;
  ate: string;
  agendados: number;
  comparecimento: number | null;
  valor: number;
  zerada: boolean;
  emAndamento: boolean;
};

export type LinhaSdr = {
  perfil_id: string;
  nome: string;
  vendasPagas: { lead_id: string; lead: string; valor: number; indicacao: boolean }[];
  aguardando: { lead_id: string; lead: string }[];
  semanas: SemanaDoBonus[];
  valor: number;
};

// Semanas de domingo a sábado que terminam dentro do mês.
export function semanasDoMes(mes: Periodo): Periodo[] {
  const semanas: Periodo[] = [];
  let sabado = mes.de;
  while (new Date(`${sabado}T12:00:00Z`).getUTCDay() !== 6) sabado = somarDias(sabado, 1);
  for (; sabado <= mes.ate; sabado = somarDias(sabado, 7)) semanas.push({ de: somarDias(sabado, -6), ate: sabado });
  return semanas;
}

export function comissaoDaSdr(
  sdr: Pessoa,
  mes: Periodo,
  leads: LeadDoRelatorio[],
  toques: Toque[],
  motivos: Map<string, Motivo>,
  r: Regras,
  hoje: string,
): LinhaSdr {
  const dela = leads.filter((l) => l.sdr_id === sdr.id);
  const vendasPagas = dela
    .filter((l) => l.status === "venda" && dentro(l.primeira_parcela_paga_em, mes))
    .map((l) => {
      const indicacao = l.origem === "indicacao";
      return { lead_id: l.id, lead: l.nome, indicacao, valor: indicacao ? r.sdrPorVendaIndicacao : r.sdrPorVenda };
    });
  const aguardando = dela
    .filter((l) => l.status === "venda" && !l.primeira_parcela_paga_em)
    .map((l) => ({ lead_id: l.id, lead: l.nome }));

  const semanas = semanasDoMes(mes).map((s) => {
    const agendados = toques
      .filter((t) => t.sdr_id === sdr.id && t.tipo === "agendamento" && dentro(t.dia, s))
      .reduce((soma, t) => soma + Number(t.total), 0);
    const calls = dela.filter((l) => l.closer_id && dentro(l.inicio, s));
    const sim = calls.filter((l) => realizada(l, motivos)).length;
    const nao = calls.filter((l) => naoCompareceu(l, motivos)).length;
    const comparecimento = fracao(sim, sim + nao);
    let valor = 0;
    for (const b of r.bonusAgendados) if (agendados >= b.minimo) valor = Math.max(valor, b.valor);
    for (const b of r.bonusComparecimento) if (comparecimento !== null && comparecimento >= b.minimo) valor += b.valor;
    const zerada = comparecimento !== null && comparecimento < r.comparecimentoQueZera && valor > 0;
    return { ...s, agendados, comparecimento, valor: zerada ? 0 : valor, zerada, emAndamento: s.ate >= hoje };
  });

  return {
    perfil_id: sdr.id,
    nome: sdr.nome,
    vendasPagas,
    aguardando,
    semanas,
    valor: centavos(vendasPagas.reduce((s, v) => s + v.valor, 0) + semanas.reduce((s, w) => s + w.valor, 0)),
  };
}

export const periodoDoMes = (mes: string): Periodo => ({ de: `${mes}-01`, ate: ultimoDoMes(`${mes}-01`) });

export function calcularMes(
  mes: string,
  dados: { leads: LeadDoRelatorio[]; toques: Toque[]; motivos: Map<string, Motivo>; pessoas: Pessoa[] },
  r: Regras,
  hoje: string,
) {
  const p = periodoDoMes(mes);
  const closers = dados.pessoas
    .filter((x) => x.papel === "closer")
    .map((c) => comissaoDaCloser(c, p, dados.leads, dados.motivos, r));
  const sdrs = dados.pessoas
    .filter((x) => x.papel === "sdr")
    .map((s) => comissaoDaSdr(s, p, dados.leads, dados.toques, dados.motivos, r, hoje));
  return { closers, sdrs, total: centavos([...closers, ...sdrs].reduce((s, l) => s + l.valor, 0)) };
}

// Regras que valem num mês: a versão mais recente que começou até ele.
export function regrasDoMes(versoes: { vigente_desde: string; regras: Regras }[], mes: string): Regras {
  const valida = versoes
    .filter((v) => v.vigente_desde <= `${mes}-01`)
    .sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0];
  return valida ? { ...REGRAS_PADRAO, ...valida.regras } : REGRAS_PADRAO;
}

// Mês que a regra nova passa a valer: sempre o seguinte.
export function proximoMes(hoje: string) {
  const [a, m] = hoje.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}
