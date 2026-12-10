// Conferência das agendas: compara os horários que a página de agendamento do
// Google de cada closer oferece com os que a Central oferece às SDRs.
// Só regras, sem rede: testadas em conferencia-agenda.test.ts.
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).

// Dias conferidos: de amanhã (hoje a página do Google pode esconder horários
// por antecedência mínima) até DIAS_CONFERIDOS dias para a frente.
export const DIAS_CONFERIDOS = 13;
// Sem conferência há mais que isso: a tarefa do GitHub parou.
export const HORAS_SEM_CONFERENCIA = 30;

export type SituacaoNaCentral = "livre" | "ocupado" | "ausente" | "passou" | string;

export type Diferenca =
  // A Central oferece e a página do Google não: a SDR pode marcar um horário
  // que o closer não atende. É o caso perigoso.
  | { tipo: "so_na_central"; inicio: string }
  // A página do Google oferece um horário que nem existe em Meus horários.
  | { tipo: "so_na_pagina"; inicio: string }
  // Duração da call diferente da página (o evento criado pela Central fica
  // com outro tamanho).
  | { tipo: "duracao"; pagina: number; central: number };

const ms = (iso: string) => new Date(iso).getTime();

// Horário que a página oferece e a Central tem na grade, mas ocupado: não é
// diferença. A Central é mais rígida de propósito (convite sem resposta,
// bloqueio, ausência, call recém-marcada).
export function compararAgenda(dados: {
  pagina: string[];
  grade: { inicio: string; situacao: SituacaoNaCentral }[];
  de: string;
  ate: string;
  duracaoPagina?: number | null;
  duracaoCentral?: number | null;
}): Diferenca[] {
  const de = ms(dados.de);
  const ate = ms(dados.ate);
  const dentro = (t: number) => t >= de && t < ate;
  const pagina = new Set(dados.pagina.map(ms).filter(dentro));
  const grade = new Map(dados.grade.map((g) => [ms(g.inicio), g.situacao]));
  const difs: Diferenca[] = [];
  for (const [t, situacao] of grade) {
    if (dentro(t) && situacao === "livre" && !pagina.has(t)) {
      difs.push({ tipo: "so_na_central", inicio: new Date(t).toISOString() });
    }
  }
  for (const t of pagina) {
    if (!grade.has(t)) difs.push({ tipo: "so_na_pagina", inicio: new Date(t).toISOString() });
  }
  difs.sort((a, b) => ("inicio" in a ? ms(a.inicio) : 0) - ("inicio" in b ? ms(b.inicio) : 0));
  if (dados.duracaoPagina && dados.duracaoCentral && dados.duracaoPagina !== dados.duracaoCentral) {
    difs.unshift({ tipo: "duracao", pagina: dados.duracaoPagina, central: dados.duracaoCentral });
  }
  return difs;
}

const DIA_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
function partes(iso: string) {
  const d = new Date(new Date(iso).getTime() - 3 * 3_600_000); // Brasília, sem horário de verão
  return {
    dia: `${DIA_SEMANA[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
    hora: `${String(d.getUTCHours()).padStart(2, "0")}h${d.getUTCMinutes() ? String(d.getUTCMinutes()).padStart(2, "0") : ""}`,
  };
}

// Linhas para a tela e para a tarefa do Asana, agrupadas por dia.
export function linhasDasDiferencas(difs: Diferenca[]) {
  const linhas: string[] = [];
  const duracao = difs.find((d) => d.tipo === "duracao");
  if (duracao && duracao.tipo === "duracao") {
    linhas.push(`Duração da call: ${duracao.pagina} min na página do Google, ${duracao.central} min na Central.`);
  }
  for (const [tipo, rotulo] of [
    ["so_na_central", "A Central oferece e a página do Google não"],
    ["so_na_pagina", "A página do Google oferece e não está em Meus horários"],
  ] as const) {
    const porDia = new Map<string, string[]>();
    for (const d of difs) {
      if (d.tipo !== tipo) continue;
      const { dia, hora } = partes(d.inicio);
      porDia.set(dia, [...(porDia.get(dia) ?? []), hora]);
    }
    if (!porDia.size) continue;
    linhas.push(`${rotulo}: ${[...porDia].map(([dia, horas]) => `${dia} ${horas.join(", ")}`).join("; ")}.`);
  }
  return linhas;
}

// Período conferido: de amanhã até DIAS_CONFERIDOS dias depois (datas de Brasília).
export function periodoConferido(hoje: string) {
  const somar = (n: number) => {
    const d = new Date(`${hoje}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  return { de: somar(1), ate: somar(DIAS_CONFERIDOS) };
}

// Instantes (em Brasília) de começo e fim do período, para comparar.
export const inicioDoDia = (dia: string) => `${dia}T00:00:00-03:00`;
export const fimDoDia = (dia: string) => new Date(new Date(`${dia}T00:00:00-03:00`).getTime() + 86_400_000).toISOString();
