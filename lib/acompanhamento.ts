// Acompanhamento da entrega (metas da bonificação do Ricardo). Só contas:
// testadas em acompanhamento.test.ts. A tela mostra só as métricas, sem valores.
//
// A turma do mês = clientes cujos 90 dias, contados da compra, vencem no mês.
// Os três números são calculados sobre a turma e fecham no fim do mês:
//   * no prazo: o admin marcou "concluído" até o 90º dia;
//   * indicações: média de indicações qualificadas por cliente da turma
//     (profissional liberal, com nome e WhatsApp, e call agendada até o fim do mês);
//   * NPS: clientes da turma com nota 8 ou mais; quem não respondeu conta contra.
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).
import { diasEntre, somarDias } from "./datas.ts";

export const PRAZO_DIAS = 90;
// Meta interna do playbook: última entrega aprovada até o D75 (15 dias de folga).
export const META_INTERNA_DIAS = 75;
export const PRAZO_IDEAL_DIAS = 70;
export const DIAS_ALERTA = 15;
export const META_NO_PRAZO = 1;
export const META_INDICACOES = 2;
export const META_NPS = 0.9;
export const NOTA_BOA = 8;

export const fimDoPrazo = (inicio: string) => somarDias(inicio, PRAZO_DIAS);
export const mesDoFim = (inicio: string) => fimDoPrazo(inicio).slice(0, 7);
export const metaInterna = (inicio: string) => somarDias(inicio, META_INTERNA_DIAS);

export function ultimoDiaDoMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

export type Indicacao = {
  profissional_liberal: boolean | null;
  indicacao_invalida: boolean;
  criado_em: string; // dia (AAAA-MM-DD) ou instante
  agendado_em: string | null;
};

export type ClienteDaTurma = {
  id: string;
  estrategista_id: string | null;
  inicio: string;
  status: "ativa" | "encerrada" | "cancelada";
  concluida_em: string | null; // dia em São Paulo
  nps_nota: number | null;
  nps_respondido_em: string | null; // dia em São Paulo
  entregas: { feitas: number; total: number };
  indicacoes: Indicacao[];
};

// Indicação qualificada até um dia (fim do mês da turma).
export function qualificada(i: Indicacao, ate: string) {
  return (
    i.profissional_liberal === true &&
    !i.indicacao_invalida &&
    i.criado_em.slice(0, 10) <= ate &&
    i.agendado_em != null &&
    i.agendado_em.slice(0, 10) <= ate
  );
}

export type Situacao = "concluido" | "pronto" | "andamento";
export function situacao(c: Pick<ClienteDaTurma, "concluida_em" | "entregas">): Situacao {
  if (c.concluida_em) return "concluido";
  if (c.entregas.total > 0 && c.entregas.feitas === c.entregas.total) return "pronto";
  return "andamento";
}

export function linhaDoCliente(c: ClienteDaTurma, mes: string, hoje: string) {
  const fim = fimDoPrazo(c.inicio);
  const ate = ultimoDiaDoMes(mes);
  const diasLevados = c.concluida_em ? diasEntre(c.inicio, c.concluida_em) : null;
  const npsValido = c.nps_respondido_em != null && c.nps_respondido_em <= ate ? c.nps_nota : null;
  return {
    fim,
    meta: metaInterna(c.inicio),
    diasParaMeta: diasEntre(hoje, metaInterna(c.inicio)),
    diasFaltando: diasEntre(hoje, fim),
    diasLevados,
    noPrazo: c.concluida_em != null && c.concluida_em <= fim,
    situacao: situacao(c),
    indicacoesRegistradas: c.indicacoes.filter((i) => !i.indicacao_invalida && i.criado_em.slice(0, 10) <= ate).length,
    indicacoesQualificadas: c.indicacoes.filter((i) => qualificada(i, ate)).length,
    nota: npsValido,
    npsBom: npsValido != null && npsValido >= NOTA_BOA,
  };
}

export type Metricas = {
  clientes: number;
  noPrazo: number;
  indicacoes: number;
  mediaIndicacoes: number | null;
  npsBom: number;
  npsRespondidos: number;
};

export function metricas(linhas: ReturnType<typeof linhaDoCliente>[]): Metricas {
  const n = linhas.length;
  const indicacoes = linhas.reduce((s, l) => s + l.indicacoesQualificadas, 0);
  return {
    clientes: n,
    noPrazo: linhas.filter((l) => l.noPrazo).length,
    indicacoes,
    mediaIndicacoes: n ? indicacoes / n : null,
    npsBom: linhas.filter((l) => l.npsBom).length,
    npsRespondidos: linhas.filter((l) => l.nota != null).length,
  };
}

export const bateu = {
  prazo: (m: Metricas) => m.clientes > 0 && m.noPrazo / m.clientes >= META_NO_PRAZO,
  indicacoes: (m: Metricas) => m.mediaIndicacoes != null && m.mediaIndicacoes >= META_INDICACOES,
  nps: (m: Metricas) => m.clientes > 0 && m.npsBom / m.clientes >= META_NPS - 1e-9,
};

// A turma do mês: venda desfeita fica de fora.
export function turmaDoMes<T extends Pick<ClienteDaTurma, "inicio" | "status">>(clientes: T[], mes: string) {
  return clientes.filter((c) => c.status !== "cancelada" && mesDoFim(c.inicio) === mes);
}
