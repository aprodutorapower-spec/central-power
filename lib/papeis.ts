// Papéis de quem entra na Central. Uma pessoa tem um papel só.
// Admin e estrategista cuidam dos lançamentos; SDR e closer, da venda das
// parcerias (vindo do Power Desk). Decisão do Ricardo (06/12/2026): na venda,
// só admin, SDR e closer (sem gerente nem financeiro).
export type Papel = "admin" | "estrategista" | "sdr" | "closer";

export const PAPEIS_DA_EQUIPE = ["sdr", "closer"] as const;
export type PapelDaEquipe = (typeof PAPEIS_DA_EQUIPE)[number];

export const NOME_DO_PAPEL: Record<Papel, string> = {
  admin: "Admin",
  estrategista: "Estrategista",
  sdr: "SDR",
  closer: "Closer",
};

// Telas de experts e lançamentos.
export function veLancamentos(papel: Papel | undefined) {
  return papel === "admin" || papel === "estrategista";
}

// Visão geral dos lançamentos do admin. Desde 14/12/2026 o "/" do admin é o
// painel de vendas e os lançamentos ficam numa pasta recolhida no fim do menu.
export const VISAO_LANCAMENTOS = "/lancamentos/visao-geral";
