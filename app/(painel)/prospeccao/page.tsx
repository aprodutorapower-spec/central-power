import { redirect } from "next/navigation";
import { hoje } from "@/lib/datas";
import { horaSP, type Transferencias } from "@/lib/prospeccao";
import { instanteDeBrasilia } from "@/lib/vendas";
import { equipeDeVendas } from "../dados-vendas";
import { obterSessao } from "@/lib/sessao";
import { TelaDaSdr } from "./tela-da-sdr";

// Tela da SDR: botões de toque, checklist do dia e relatório para o grupo.
export default async function ProspeccaoPage() {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "sdr") redirect("/");

  const dia = hoje();
  const [{ data: toques }, { data: marcas }, { data: eventos }, { nomes }] = await Promise.all([
    supabase
      .from("toques")
      .select("tipo, criado_em, perfil")
      .eq("sdr_id", perfil.id)
      .eq("dia", dia)
      .order("criado_em"),
    supabase.from("checklist_marcas").select("item").eq("sdr_id", perfil.id).eq("dia", dia),
    supabase
      .from("lead_eventos")
      .select("detalhe, leads(nome)")
      .eq("tipo", "transferiu")
      .gte("criado_em", instanteDeBrasilia(dia, "00:00"))
      .order("criado_em"),
    equipeDeVendas(supabase, false),
  ]);

  // Transferências de hoje, para o relatório do grupo Funis.
  const transferencias: Transferencias = { recebidos: [], transferidos: [] };
  for (const e of eventos ?? []) {
    const d = (e.detalhe ?? {}) as { de?: string; para?: string };
    const lead = (e.leads as unknown as { nome: string } | null)?.nome ?? "lead";
    if (d.para === perfil.id) transferencias.recebidos.push({ lead, outra: nomes[d.de ?? ""] ?? "outra SDR" });
    if (d.de === perfil.id) transferencias.transferidos.push({ lead, outra: nomes[d.para ?? ""] ?? "outra SDR" });
  }

  return (
    <TelaDaSdr
      nome={perfil.nome}
      dia={dia}
      horaInicial={horaSP(new Date()).hora}
      toquesIniciais={toques ?? []}
      marcadosIniciais={(marcas ?? []).map((m) => m.item)}
      transferencias={transferencias}
    />
  );
}
