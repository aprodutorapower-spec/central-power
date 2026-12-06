import { redirect } from "next/navigation";
import { DIAS_DA_AGENDA, type Horario } from "@/lib/agenda-closers";
import { hoje, somarDias } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import { formatarQuando, NOME_STATUS, type StatusLead } from "@/lib/vendas";
import { equipeDeVendas } from "../../dados-vendas";
import { FormularioAgendar } from "./formulario-agendar";

// Agendar call: lead novo, lead que voltou para marcar (?lead=), remarcação a
// pedido do lead (?lead=&remarcar=sim) ou a partir de uma reserva (?reserva=).
// Os horários vêm da agenda das closers (função horarios() do banco).
export default async function AgendarPage({ searchParams }: PageProps<"/prospeccao/agendar">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "sdr") redirect("/");

  const params = await searchParams;
  const leadId = typeof params.lead === "string" ? params.lead : null;
  const reservaId = typeof params.reserva === "string" ? params.reserva : null;
  const remarcar = params.remarcar === "sim";
  const dia = hoje();

  const [{ pessoas }, { data: lead }, { data: horarios }, { data: reserva }] = await Promise.all([
    equipeDeVendas(supabase, false),
    leadId
      ? supabase
          .from("leads")
          .select("id, nome, whatsapp, status, closer_id, inicio")
          .eq("id", leadId)
          .eq("sdr_id", perfil.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.rpc("horarios", { p_de: dia, p_ate: somarDias(dia, DIAS_DA_AGENDA - 1) }),
    reservaId
      ? supabase
          .from("reservas")
          .select("id, closer_id, inicio, nome, whatsapp")
          .eq("id", reservaId)
          .eq("status", "ativa")
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const closers = pessoas.filter((p) => p.papel === "closer");
  const titulo = remarcar ? "Remarcar call" : lead ? "Marcar de novo" : "Agendar call";

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold">{titulo}</h1>
      {lead ? (
        <p className="mt-1 text-sm text-apagado">
          {lead.nome} · {lead.whatsapp} · {NOME_STATUS[lead.status as StatusLead] ?? lead.status}
          {remarcar && lead.inicio ? ` · marcada para ${formatarQuando(lead.inicio)}` : ""}
        </p>
      ) : (
        <p className="mt-1 text-sm text-apagado">
          Nome e WhatsApp são obrigatórios. A call precisa de pelo menos 2 horas de antecedência.
        </p>
      )}
      {leadId && !lead ? (
        <p className="mt-6 rounded-xl border border-borda bg-cartao p-4 text-sm">
          Esse lead não está mais com você. Volte para Minhas calls.
        </p>
      ) : closers.length === 0 ? (
        <p className="mt-6 rounded-xl border border-borda bg-cartao p-4 text-sm">
          Ainda não há closer ativa na Central. Fale com o Ricardo.
        </p>
      ) : (
        <FormularioAgendar
          closers={closers}
          horarios={(horarios ?? []) as Horario[]}
          hoje={dia}
          lead={lead ? { id: lead.id } : null}
          remarcar={remarcar && lead?.status === "agendado"}
          reserva={reserva}
        />
      )}
    </div>
  );
}
