// Papéis de quem entra na Central. Uma pessoa tem um papel só.
// Admin e estrategista cuidam dos lançamentos; SDR, closer e gerente, da
// venda das parcerias (vindo do Power Desk). Financeiro fica para depois.
export type Papel = "admin" | "estrategista" | "sdr" | "closer" | "gerente" | "financeiro";

export const PAPEIS_DA_EQUIPE = ["sdr", "closer", "gerente"] as const;
export type PapelDaEquipe = (typeof PAPEIS_DA_EQUIPE)[number];

export const NOME_DO_PAPEL: Record<Papel, string> = {
  admin: "Admin",
  estrategista: "Estrategista",
  sdr: "SDR",
  closer: "Closer",
  gerente: "Gerente",
  financeiro: "Financeiro",
};

// Telas de experts e lançamentos.
export function veLancamentos(papel: Papel | undefined) {
  return papel === "admin" || papel === "estrategista";
}

// Rotina das SDRs e números da equipe de vendas.
export function gereVendas(papel: Papel | undefined) {
  return papel === "admin" || papel === "gerente";
}
