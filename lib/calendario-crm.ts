// Visão de calendário do CRM (Ricardo, 11/12/2026: "consegue colocar visão de
// calendário no crm da central?"). Semana de segunda a domingo, horário de
// Brasília. Regras puras para a tela e para os testes.
import { diaDe, somarDias } from "./datas.ts";

// Faixa mínima de horas mostrada; cresce se houver call antes ou depois.
export const HORA_INICIO_PADRAO = 8;
export const HORA_FIM_PADRAO = 21;
export const MINUTOS_DA_CALL = 60;

// Segunda-feira da semana do dia (domingo pertence à semana que começou na segunda anterior).
export function segundaDa(dia: string) {
  const semana = new Date(`${dia}T12:00:00Z`).getUTCDay();
  return somarDias(dia, semana === 0 ? -6 : 1 - semana);
}

export function diasDaSemana(segunda: string) {
  return Array.from({ length: 7 }, (_, i) => somarDias(segunda, i));
}

// Minutos desde a meia-noite de Brasília.
export function minutosDoDia(instante: string) {
  const [h, m] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(instante))
    .split(":")
    .map(Number);
  return h * 60 + m;
}

// Horas da grade: a padrão, alargada para caber todas as calls da semana.
export function faixaDeHoras(inicios: string[]) {
  let de = HORA_INICIO_PADRAO;
  let ate = HORA_FIM_PADRAO;
  for (const i of inicios) {
    const min = minutosDoDia(i);
    de = Math.min(de, Math.floor(min / 60));
    ate = Math.max(ate, Math.ceil((min + MINUTOS_DA_CALL) / 60));
  }
  return { de, ate: Math.min(ate, 24) };
}

// Calls do dia, em ordem, cada uma com a coluna (lado a lado quando se encostam).
export function callsDoDia<T extends { inicio: string | null }>(calls: T[], dia: string) {
  const doDia = calls
    .filter((c): c is T & { inicio: string } => !!c.inicio && diaDe(c.inicio) === dia)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const fimDaColuna: number[] = [];
  const posicionadas = doDia.map((c) => {
    const ini = minutosDoDia(c.inicio);
    let coluna = fimDaColuna.findIndex((fim) => fim <= ini);
    if (coluna === -1) coluna = fimDaColuna.length;
    fimDaColuna[coluna] = ini + MINUTOS_DA_CALL;
    return { call: c, minutos: ini, coluna };
  });
  return { calls: posicionadas, colunas: Math.max(1, fimDaColuna.length) };
}
