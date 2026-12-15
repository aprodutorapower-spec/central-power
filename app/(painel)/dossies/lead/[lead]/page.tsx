import { notFound, redirect } from "next/navigation";
import { obterSessao } from "@/lib/sessao";

// Atalho do CRM: abre o dossiê do cliente a partir do lead da venda.
export default async function DossieDoLead({ params }: PageProps<"/dossies/lead/[lead]">) {
  const { supabase, perfil } = await obterSessao();
  if (!perfil) redirect("/");
  const { lead } = await params;
  const { data } = await supabase.rpc("dossies_da_equipe");
  const achado = ((data ?? []) as { id: string; lead_id: string | null }[]).find((d) => d.lead_id === lead);
  if (!achado) notFound();
  redirect(`/dossies/${achado.id}`);
}
