import { redirect } from "next/navigation";

// Endereço antigo: a tela mora dentro do CRM desde 15/12/2026 (Ricardo).
export default function Antigo() {
  redirect("/crm/novo-cliente");
}
