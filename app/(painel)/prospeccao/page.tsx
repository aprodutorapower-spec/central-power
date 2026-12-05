import { redirect } from "next/navigation";
import { hoje } from "@/lib/datas";
import { horaSP } from "@/lib/prospeccao";
import { obterSessao } from "@/lib/sessao";
import { TelaDaSdr } from "./tela-da-sdr";

// Tela da SDR: botões de toque, checklist do dia e relatório para o grupo.
export default async function ProspeccaoPage() {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "sdr") redirect("/");

  const dia = hoje();
  const [{ data: toques }, { data: marcas }] = await Promise.all([
    supabase
      .from("toques")
      .select("tipo, criado_em")
      .eq("sdr_id", perfil.id)
      .eq("dia", dia)
      .order("criado_em"),
    supabase.from("checklist_marcas").select("item").eq("sdr_id", perfil.id).eq("dia", dia),
  ]);

  return (
    <TelaDaSdr
      nome={perfil.nome}
      dia={dia}
      horaInicial={horaSP(new Date()).hora}
      toquesIniciais={toques ?? []}
      marcadosIniciais={(marcas ?? []).map((m) => m.item)}
    />
  );
}
