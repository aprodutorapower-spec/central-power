// Entrega das parcerias (etapa F). Só contas: testadas em entregas.test.ts.
// Toda venda vira uma parceria com um estrategista e o checklist das entregas
// (copiado de entrega_modelos na hora da venda; o admin edita o modelo).
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).
import { diasEntre } from "./datas.ts";

export type StatusEntrega = "a_fazer" | "fazendo" | "feito";
export const STATUS_ENTREGA: StatusEntrega[] = ["a_fazer", "fazendo", "feito"];
export const NOME_STATUS_ENTREGA: Record<StatusEntrega, string> = {
  a_fazer: "A fazer",
  fazendo: "Em andamento",
  feito: "Feito",
};

export type StatusParceria = "ativa" | "encerrada" | "cancelada";
export const NOME_STATUS_PARCERIA: Record<StatusParceria, string> = {
  ativa: "Em andamento",
  encerrada: "Encerrada",
  cancelada: "Venda desfeita",
};

export type Entrega = {
  id: string;
  titulo: string;
  ordem: number;
  prazo: string | null;
  status: StatusEntrega;
};

// Situação de uma entrega no dia, pelo semáforo do playbook: amarelo quando
// faltam 7 dias ou menos, vermelho quando venceu.
export const DIAS_VENCE_LOGO = 7;
export type Situacao = "feita" | "atrasada" | "vence_hoje" | "vence_logo" | "no_prazo" | "sem_prazo";

export function situacaoDaEntrega(e: Pick<Entrega, "prazo" | "status">, hoje: string): Situacao {
  if (e.status === "feito") return "feita";
  if (!e.prazo) return "sem_prazo";
  const faltam = diasEntre(hoje, e.prazo);
  if (faltam < 0) return "atrasada";
  if (faltam === 0) return "vence_hoje";
  if (faltam <= DIAS_VENCE_LOGO) return "vence_logo";
  return "no_prazo";
}

export function textoDoPrazo(e: Pick<Entrega, "prazo" | "status">, hoje: string) {
  if (!e.prazo || e.status === "feito") return "";
  const faltam = diasEntre(hoje, e.prazo);
  if (faltam < 0) return `atrasada há ${-faltam} dia${faltam === -1 ? "" : "s"}`;
  if (faltam === 0) return "vence hoje";
  if (faltam === 1) return "vence amanhã";
  return `vence em ${faltam} dias`;
}

export type Resumo = {
  total: number;
  feitas: number;
  atrasadas: number;
  // A próxima entrega em aberto: a atrasada mais antiga, senão a de prazo mais
  // perto, senão a primeira em aberto da lista.
  proxima: Entrega | null;
};

export function resumirEntregas(entregas: Entrega[], hoje: string): Resumo {
  const abertas = entregas
    .filter((e) => e.status !== "feito")
    .sort((a, b) => a.ordem - b.ordem);
  const comPrazo = abertas
    .filter((e) => e.prazo)
    .sort((a, b) => (a.prazo! < b.prazo! ? -1 : a.prazo! > b.prazo! ? 1 : a.ordem - b.ordem));
  return {
    total: entregas.length,
    feitas: entregas.length - abertas.length,
    atrasadas: abertas.filter((e) => situacaoDaEntrega(e, hoje) === "atrasada").length,
    proxima: comPrazo[0] ?? abertas[0] ?? null,
  };
}

// Ordem da lista de clientes: em andamento primeiro; dentro delas, quem tem
// entrega atrasada, depois o prazo mais perto, depois a venda mais antiga.
export type ClienteParaOrdem = {
  status: StatusParceria;
  inicio: string;
  resumo: Resumo;
};

const PESO_STATUS: Record<StatusParceria, number> = { ativa: 0, encerrada: 1, cancelada: 2 };

export function ordenarClientes<T extends ClienteParaOrdem>(lista: T[]): T[] {
  const prazo = (c: T) => c.resumo.proxima?.prazo ?? "9999-12-31";
  return [...lista].sort(
    (a, b) =>
      PESO_STATUS[a.status] - PESO_STATUS[b.status] ||
      Number(b.resumo.atrasadas > 0) - Number(a.resumo.atrasadas > 0) ||
      prazo(a).localeCompare(prazo(b)) ||
      a.inicio.localeCompare(b.inicio),
  );
}

// Entregas extras (overdelivery): o que o estrategista fez a mais por cliente.
// O tempo é opcional; a medida é a quantidade de extras e as horas somadas.
export type Extra = { minutos: number | null };

export function somarExtras(extras: Extra[]) {
  return {
    quantidade: extras.length,
    minutos: extras.reduce((s, e) => s + (e.minutos ?? 0), 0),
  };
}

// "45 min", "1h", "1h30". Zero ou vazio vira "".
export function textoDoTempo(minutos: number) {
  if (!minutos) return "";
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (!h) return `${m} min`;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

// O que o estrategista digita no campo de tempo: "45", "45 min", "1h",
// "1h30", "1:30", "1,5h". Vazio = null (sem tempo); o que não der para ler = NaN.
export function lerTempo(texto: string): number | null {
  const t = texto.trim().toLowerCase().replace(/\s+/g, "");
  if (!t) return null;
  let m = t.match(/^(\d+)(?:min|m)?$/);
  if (m) return Number(m[1]);
  m = t.match(/^(\d+)(?:h|:)(\d{1,2})?(?:min|m)?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2] ?? 0);
  m = t.match(/^(\d+)[,.](\d+)h$/);
  if (m) return Math.round(Number(`${m[1]}.${m[2]}`) * 60);
  return NaN;
}
