// Rodízio de calls dos clientes de parceria (Ricardo, 20/12/2026).
// Do 4º ao 12º mês depois da venda o cliente faz call com estrategistas
// variados. Regras dele:
// - no máximo 2 calls no mês (o contrato prevê 1; a 2ª só se o expert pedir);
// - nunca 2 calls no mesmo mês com o mesmo estrategista;
// - o mesmo estrategista não faz 3 meses seguidos (2 seguidos pode).
// Os meses 1 a 3 contam como do titular (ele fez a implementação), por isso o
// titular não faz o mês 4 e pode voltar no mês 5.
// Comissão: R$ 50 por call feita, mais R$ 50 se a call gerou 2 ou mais
// indicações (profissional liberal, com call agendada com eles).
// Documentação (Ricardo, 20/12/2026): depois de assumir, o estrategista marca o
// dia e o horário combinados com o cliente; depois da call, registra quando ela
// aconteceu e o link da gravação (aberto para todos). Sem resumo (Ricardo). Cada passo vai
// para o histórico do cliente.
// As mesmas regras estão nas migrations 20261226000001 e 20261227000001 (mudar nos dois).

import { formatarData, somarDias } from "./datas.ts";
import { formatarQuando } from "./vendas.ts";

export const MES_PRIMEIRA_CALL = 4;
export const MES_ULTIMA_CALL = 12;
export const MESES_DA_IMPLEMENTACAO = 3;
export const CALLS_NO_CONTRATO = 1;
export const MAX_CALLS_NO_MES = 2;
export const MAX_MESES_SEGUIDOS = 2;
export const VALOR_POR_CALL = 50;
export const VALOR_POR_INDICACOES = 50;

export const MESES_DO_RODIZIO = Array.from(
  { length: MES_ULTIMA_CALL - MES_PRIMEIRA_CALL + 1 },
  (_, i) => MES_PRIMEIRA_CALL + i,
);

export type StatusCall = "assumida" | "feita";
export type CallRodizio = {
  id: string;
  parceria_id: string;
  mes: number;
  estrategista_id: string | null;
  status: StatusCall;
  dia: string | null;
  indicacoes: boolean;
  assunto: string;
  marcada_para: string | null;
  realizada_em: string | null;
  gravacao: string | null;
};

// Link da gravação: endereço completo da internet.
export function gravacaoValida(link: string) {
  return /^https?:\/\/\S+\.\S+/.test(link.trim());
}

// Hora "HH:MM" de um instante, no horário de Brasília.
export function horaDe(instante: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    new Date(instante),
  );
}

// Soma meses a uma data AAAA-MM-DD como o Postgres (date + interval):
// 31/01 + 1 mês = 28/02 (ou 29/02).
export function somarMeses(data: string, meses: number) {
  const [a, m, d] = data.split("-").map(Number);
  const total = a * 12 + (m - 1) + meses;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}

// Mês N do cliente: do dia da venda + (N-1) meses até a véspera de + N meses.
export function janelaDoMes(inicio: string, mes: number) {
  return { de: somarMeses(inicio, mes - 1), ate: somarDias(somarMeses(inicio, mes), -1) };
}

// Em que mês do contrato o cliente está hoje (1 = mês da venda).
export function mesAtual(inicio: string, hoje: string) {
  if (hoje < inicio) return 1;
  let mes = 1;
  while (janelaDoMes(inicio, mes).ate < hoje) mes++;
  return mes;
}

// Quem "ocupa" cada mês: o titular nos meses da implementação e quem tem
// call (assumida ou feita) nos outros.
function ocupantes(titular: string | null, calls: Pick<CallRodizio, "mes" | "estrategista_id">[], mes: number) {
  const gente = new Set<string>();
  if (mes >= 1 && mes <= MESES_DA_IMPLEMENTACAO && titular) gente.add(titular);
  for (const c of calls) if (c.mes === mes && c.estrategista_id) gente.add(c.estrategista_id);
  return gente;
}

// Faria o estrategista passar de MAX_MESES_SEGUIDOS seguidos se entrar no mês?
export function seguidosDemais(
  titular: string | null,
  calls: Pick<CallRodizio, "mes" | "estrategista_id">[],
  mes: number,
  estrategista: string,
) {
  const tem = (m: number) => m === mes || ocupantes(titular, calls, m).has(estrategista);
  let antes = 0;
  for (let m = mes - 1; m >= 1 && tem(m); m--) antes++;
  let depois = 0;
  for (let m = mes + 1; m <= MES_ULTIMA_CALL && tem(m); m++) depois++;
  return antes + 1 + depois > MAX_MESES_SEGUIDOS;
}

export type Recusa = "mes" | "passou" | "repetido" | "cheio" | "seguidos";

export const NOME_DA_RECUSA: Record<Recusa, string> = {
  mes: "O rodízio vai do mês 4 ao mês 12.",
  passou: "Esse mês já passou.",
  repetido: "Já tem call com essa pessoa neste mês.",
  cheio: "Este mês já tem 2 calls.",
  seguidos: "Seriam 3 meses seguidos com a mesma pessoa.",
};

// Motivo para a pessoa NÃO poder entrar no mês, ou null se pode.
// `podePassado`: o admin consegue lançar mês que já passou.
export function motivoParaRecusar(c: {
  inicio: string;
  titular: string | null;
  calls: Pick<CallRodizio, "mes" | "estrategista_id">[];
  mes: number;
  estrategista: string;
  hoje: string;
  podePassado?: boolean;
}): Recusa | null {
  if (c.mes < MES_PRIMEIRA_CALL || c.mes > MES_ULTIMA_CALL) return "mes";
  if (!c.podePassado && janelaDoMes(c.inicio, c.mes).ate < c.hoje) return "passou";
  const doMes = c.calls.filter((x) => x.mes === c.mes);
  if (doMes.some((x) => x.estrategista_id === c.estrategista)) return "repetido";
  if (doMes.length >= MAX_CALLS_NO_MES) return "cheio";
  if (seguidosDemais(c.titular, c.calls, c.mes, c.estrategista)) return "seguidos";
  return null;
}

// O que precisa de atenção do admin num cliente.
export type Alerta = { mes: number; texto: string };
export function alertasDoCliente(c: { inicio: string; calls: CallRodizio[]; hoje: string; agora?: Date }): Alerta[] {
  const agora = mesAtual(c.inicio, c.hoje);
  const instante = c.agora ?? new Date();
  const alertas: Alerta[] = [];
  for (const x of c.calls) {
    if (x.status !== "assumida" || x.mes < agora || x.mes > agora + 1) continue;
    if (!x.marcada_para) alertas.push({ mes: x.mes, texto: `Mês ${x.mes}: call assumida sem dia e horário marcados.` });
    else if (new Date(x.marcada_para) < instante)
      alertas.push({ mes: x.mes, texto: `Mês ${x.mes}: a call de ${formatarQuando(x.marcada_para)} já passou e não foi registrada como feita.` });
  }
  for (const mes of MESES_DO_RODIZIO) {
    if (mes > agora) break;
    const doMes = c.calls.filter((x) => x.mes === mes);
    if (mes < agora) {
      if (!doMes.some((x) => x.status === "feita")) alertas.push({ mes, texto: `O mês ${mes} terminou sem call feita.` });
    } else if (!doMes.length) {
      alertas.push({ mes, texto: `Mês ${mes} em andamento e ninguém assumiu a call.` });
    }
  }
  if (agora + 1 >= MES_PRIMEIRA_CALL && agora + 1 <= MES_ULTIMA_CALL && !c.calls.some((x) => x.mes === agora + 1)) {
    alertas.push({ mes: agora + 1, texto: `Mês ${agora + 1} começa em ${formatarData(janelaDoMes(c.inicio, agora + 1).de)} e ainda não tem ninguém.` });
  }
  return alertas;
}

// Comissão das calls feitas num mês do calendário (AAAA-MM), pelo dia da call.
export type LinhaComissao = { estrategista_id: string; calls: number; comIndicacoes: number; valor: number };
export function comissaoDoMes(calls: CallRodizio[], mesCalendario: string): LinhaComissao[] {
  const porPessoa = new Map<string, LinhaComissao>();
  for (const c of calls) {
    if (c.status !== "feita" || !c.dia || !c.estrategista_id || !c.dia.startsWith(mesCalendario)) continue;
    const l = porPessoa.get(c.estrategista_id) ?? { estrategista_id: c.estrategista_id, calls: 0, comIndicacoes: 0, valor: 0 };
    l.calls++;
    l.valor += VALOR_POR_CALL;
    if (c.indicacoes) {
      l.comIndicacoes++;
      l.valor += VALOR_POR_INDICACOES;
    }
    porPessoa.set(c.estrategista_id, l);
  }
  return [...porPessoa.values()];
}

const ERROS: Record<string, string> = {
  RODIZIO_SEM_PERMISSAO: "Você não pode fazer isso.",
  RODIZIO_NAO_FAZ: "Essa pessoa não está na lista de quem faz as calls do rodízio.",
  RODIZIO_CLIENTE: "Esse cliente não está ativo.",
  RODIZIO_MES: NOME_DA_RECUSA.mes,
  RODIZIO_PASSOU: NOME_DA_RECUSA.passou,
  RODIZIO_REPETIDO: NOME_DA_RECUSA.repetido,
  RODIZIO_CHEIO: NOME_DA_RECUSA.cheio,
  RODIZIO_SEGUIDOS: NOME_DA_RECUSA.seguidos,
  RODIZIO_DIA_FUTURO: "A call não pode ter dia no futuro.",
  RODIZIO_FORA_DO_MES: "O dia da call precisa estar dentro do mês do cliente.",
  RODIZIO_JA_FEITA: "Essa call já foi feita: só o admin tira.",
  RODIZIO_GRAVACAO: "Cole o link completo da gravação (começando com https://).",
  RODIZIO_HORARIO_FUTURO: "A call feita não pode ter horário no futuro.",
  RODIZIO_SEM_HORARIO: "Escolha o dia e o horário.",
};
export function erroDoRodizio(erro: { message?: string } | null | undefined) {
  const codigo = Object.keys(ERROS).find((c) => erro?.message?.includes(c));
  return codigo ? ERROS[codigo] : "Não foi possível salvar. Tente de novo.";
}

// Oportunidades (Ricardo, 20/12/2026): calls que a pessoa pode assumir agora,
// para os estrategistas acharem rápido o que fazer. Entra o mês sem ninguém que
// já começou ou começa em até DIAS_ANTES_DA_OPORTUNIDADE dias, e que a pessoa
// pode assumir pelas regras. A 2ª call do mês não é oportunidade: só se o
// expert pedir. O mesmo critério dispara o aviso da manhã (rodizio_avisos).
export const DIAS_ANTES_DA_OPORTUNIDADE = 7;

export type ClienteRodizio = { id: string; nome: string; titular_id: string | null; inicio: string };
export type Oportunidade = { cliente: ClienteRodizio; mes: number; de: string; ate: string };

export function oportunidades(c: { clientes: ClienteRodizio[]; calls: CallRodizio[]; pessoa: string; hoje: string }): Oportunidade[] {
  const lista: Oportunidade[] = [];
  for (const cliente of c.clientes) {
    const calls = c.calls.filter((x) => x.parceria_id === cliente.id);
    for (const mes of MESES_DO_RODIZIO) {
      const { de, ate } = janelaDoMes(cliente.inicio, mes);
      if (ate < c.hoje || somarDias(de, -DIAS_ANTES_DA_OPORTUNIDADE) > c.hoje) continue;
      if (calls.some((x) => x.mes === mes)) continue;
      if (motivoParaRecusar({ inicio: cliente.inicio, titular: cliente.titular_id, calls, mes, estrategista: c.pessoa, hoje: c.hoje }))
        continue;
      lista.push({ cliente, mes, de, ate });
    }
  }
  return lista.sort((a, b) => a.ate.localeCompare(b.ate));
}

// O que falta nas calls que a pessoa assumiu: marcar dia e horário ou
// registrar a call feita (com a gravação).
export type Pendencia = { call: CallRodizio; cliente: ClienteRodizio; falta: "horario" | "registro"; ate: string };
export function pendenciasDaPessoa(c: {
  clientes: ClienteRodizio[];
  calls: CallRodizio[];
  pessoa: string;
  hoje: string;
  agora?: Date;
}): Pendencia[] {
  const instante = c.agora ?? new Date();
  const lista: Pendencia[] = [];
  for (const call of c.calls) {
    if (call.estrategista_id !== c.pessoa || call.status !== "assumida") continue;
    const cliente = c.clientes.find((x) => x.id === call.parceria_id);
    if (!cliente) continue;
    const { ate } = janelaDoMes(cliente.inicio, call.mes);
    if (ate < c.hoje) continue;
    if (!call.marcada_para) lista.push({ call, cliente, falta: "horario", ate });
    else if (new Date(call.marcada_para) < instante) lista.push({ call, cliente, falta: "registro", ate });
  }
  return lista.sort((a, b) => a.ate.localeCompare(b.ate));
}
