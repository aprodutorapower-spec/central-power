// Painel do dia a dia da entrega (Ricardo, 08/12/2026): todos os clientes em
// andamento, do mais urgente para o menos, e a carteira de cada estrategista.
// Só contas: testadas em painel-entrega.test.ts.
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).
import { diasEntre } from "./datas.ts";
import { DIAS_VENCE_LOGO, resumirEntregas, situacaoDaEntrega, type Entrega } from "./entregas.ts";

// Uma call ou conferência da linha do tempo ainda sem check.
export type PassoAberto = { titulo: string; tipo: "passo" | "call" | "gate"; prazo: string };

export type ClienteDoPainel = {
  id: string;
  nome: string;
  estrategista_id: string | null;
  inicio: string;
  entregas: Entrega[];
  passos: PassoAberto[];
};

export type Grupo = "atrasado" | "perto" | "em_dia";
export const NOME_GRUPO: Record<Grupo, string> = {
  atrasado: "Atrasados",
  perto: `Prazo nos próximos ${DIAS_VENCE_LOGO} dias`,
  em_dia: "Em dia",
};

// Algo com prazo: entrega do contrato ou call/conferência da linha do tempo.
export type Item = { titulo: string; prazo: string; dias: number; tipo: "entrega" | "call" | "gate" };

export type LinhaDoPainel = ClienteDoPainel & {
  grupo: Grupo;
  diaDoContrato: number;
  feitas: number;
  total: number;
  atrasados: Item[];
  perto: Item[];
  // A entrega em que o cliente está (a próxima em aberto) e a posição dela.
  atual: { titulo: string; posicao: number; prazo: string | null } | null;
  // Para ordenar: o atraso mais antigo (dias negativos) ou o prazo mais perto.
  chave: number;
};

export function linhaDoPainel(c: ClienteDoPainel, hoje: string): LinhaDoPainel {
  const entregas = [...c.entregas].sort((a, b) => a.ordem - b.ordem);
  const resumo = resumirEntregas(entregas, hoje);
  const itens: Item[] = [
    ...entregas
      .filter((e) => e.status !== "feito" && e.prazo)
      .map((e) => ({ titulo: e.titulo, prazo: e.prazo!, dias: diasEntre(hoje, e.prazo!), tipo: "entrega" as const })),
    ...c.passos
      .filter((p) => p.tipo === "call" || p.tipo === "gate")
      .map((p) => ({ titulo: p.titulo, prazo: p.prazo, dias: diasEntre(hoje, p.prazo), tipo: p.tipo as "call" | "gate" })),
  ].sort((a, b) => a.dias - b.dias);
  const atrasados = itens.filter((i) => i.dias < 0);
  const perto = itens.filter((i) => i.dias >= 0 && i.dias <= DIAS_VENCE_LOGO);
  const grupo: Grupo = atrasados.length ? "atrasado" : perto.length ? "perto" : "em_dia";
  const proxima = resumo.proxima;
  return {
    ...c,
    entregas,
    grupo,
    diaDoContrato: diasEntre(c.inicio, hoje),
    feitas: resumo.feitas,
    total: resumo.total,
    atrasados,
    perto,
    atual: proxima ? { titulo: proxima.titulo, posicao: entregas.findIndex((e) => e.id === proxima.id) + 1, prazo: proxima.prazo } : null,
    chave: itens[0]?.dias ?? Number.MAX_SAFE_INTEGER,
  };
}

// Do mais urgente para o menos: atrasados (o atraso mais antigo primeiro),
// prazo perto (o mais perto primeiro), em dia (o próximo prazo primeiro).
const PESO: Record<Grupo, number> = { atrasado: 0, perto: 1, em_dia: 2 };
export function painelDaEntrega(clientes: ClienteDoPainel[], hoje: string) {
  return clientes
    .map((c) => linhaDoPainel(c, hoje))
    .sort((a, b) => PESO[a.grupo] - PESO[b.grupo] || a.chave - b.chave || a.inicio.localeCompare(b.inicio) || a.nome.localeCompare(b.nome));
}

// Situação de cada entrega para a fileira de bolinhas.
export const bolinha = (e: Entrega, hoje: string) => {
  const s = situacaoDaEntrega(e, hoje);
  if (s === "feita") return "feita";
  if (s === "atrasada") return "atrasada";
  if (s === "vence_hoje" || s === "vence_logo") return "perto";
  return e.status === "fazendo" ? "fazendo" : "a_fazer";
};

export type Carteira = { id: string; clientes: number; entraram: number; atrasados: number; perto: number };

// Carteira por estrategista titular. Todo estrategista da lista aparece, mesmo
// com zero; cliente sem titular vira a linha de id "".
export function carteiras(linhas: LinhaDoPainel[], estrategistas: string[], mes: string): Carteira[] {
  const mapa = new Map<string, Carteira>(estrategistas.map((id) => [id, { id, clientes: 0, entraram: 0, atrasados: 0, perto: 0 }]));
  for (const l of linhas) {
    const id = l.estrategista_id ?? "";
    const c = mapa.get(id) ?? { id, clientes: 0, entraram: 0, atrasados: 0, perto: 0 };
    c.clientes++;
    if (l.inicio.slice(0, 7) === mes) c.entraram++;
    if (l.grupo === "atrasado") c.atrasados++;
    if (l.grupo === "perto") c.perto++;
    mapa.set(id, c);
  }
  return [...mapa.values()];
}

export function textoDosDias(dias: number) {
  if (dias < 0) return `atrasado há ${-dias} dia${dias === -1 ? "" : "s"}`;
  if (dias === 0) return "vence hoje";
  if (dias === 1) return "vence amanhã";
  return `vence em ${dias} dias`;
}
