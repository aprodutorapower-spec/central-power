import { redirect } from "next/navigation";
import { obterSessao } from "@/lib/sessao";

// Cada papel começa pela própria tela (Ricardo, 14/12/2026: lançamentos viraram
// legado). Admin no painel de vendas, estrategista nos clientes de parceria,
// SDR na prospecção e closer no CRM. Os lançamentos ficam em VISAO_LANCAMENTOS.
export default async function InicioPage() {
  const { perfil } = await obterSessao();
  if (!perfil) redirect("/login");
  if (perfil.papel === "admin") redirect("/painel-vendas");
  if (perfil.papel === "sdr") redirect("/prospeccao");
  if (perfil.papel === "closer") redirect("/crm");
  redirect("/clientes");
}
