import Link from "next/link";
import { redirect } from "next/navigation";
import { DURACAO_PADRAO, INTERVALO_PADRAO, type Faixa } from "@/lib/agenda-closers";
import { hoje, somarDias } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import { formatarQuando } from "@/lib/vendas";
import { diasAtras, equipeDeVendas } from "../dados-vendas";
import { Bloqueios, EditorDeHorarios } from "./editor";

const SEMANA_DIAS = 6;

// Meus horários: a closer define as faixas de cada dia da semana, a duração da
// call e o intervalo, e bloqueia horários pontuais. O admin abre a de qualquer
// closer por ?closer=.
export default async function HorariosPage({ searchParams }: PageProps<"/horarios">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "closer" && perfil?.papel !== "admin") redirect("/");
  const admin = perfil.papel === "admin";
  const params = await searchParams;

  const { pessoas } = await equipeDeVendas(supabase, admin);
  const closers = pessoas.filter((p) => p.papel === "closer");
  const alvoId = admin ? (typeof params.closer === "string" ? params.closer : "") : perfil.id;
  const alvo = closers.find((c) => c.id === alvoId);
  if (!alvo) {
    if (admin) redirect("/agendas");
    redirect("/");
  }

  const dia = hoje();
  const [{ data: config }, { data: faixas }, { data: bloqueios }, { data: ausencias }, { data: calls }] =
    await Promise.all([
      supabase.from("agenda_closer").select("duracao_min, intervalo_min").eq("perfil_id", alvo.id).maybeSingle(),
      supabase.from("faixas_horario").select("dia_semana, inicio, fim").eq("closer_id", alvo.id),
      supabase
        .from("bloqueios")
        .select("id, inicio, fim, motivo")
        .eq("closer_id", alvo.id)
        .gte("fim", diasAtras(0))
        .order("inicio"),
      supabase
        .from("ausencias")
        .select("id, de, ate, motivo")
        .eq("closer_id", alvo.id)
        .gte("ate", diasAtras(0))
        .order("de"),
      supabase
        .from("leads")
        .select("id, nome, inicio")
        .eq("closer_id", alvo.id)
        .eq("status", "agendado")
        .gte("inicio", `${dia}T00:00:00-03:00`)
        .lte("inicio", `${somarDias(dia, SEMANA_DIAS)}T23:59:59-03:00`)
        .order("inicio"),
    ]);

  const iniciais: Faixa[] = (faixas ?? []).map((f) => ({
    dia: f.dia_semana,
    inicio: String(f.inicio).slice(0, 5),
    fim: String(f.fim).slice(0, 5),
  }));

  return (
    <div className="mx-auto max-w-3xl">
      {admin ? (
        <Link href="/agendas" className="text-sm text-apagado hover:text-texto">
          ← Agendas
        </Link>
      ) : null}
      <h1 className="text-2xl font-semibold">{admin ? `Horários de ${alvo.nome}` : "Meus horários"}</h1>
      <p className="mt-1 text-sm text-apagado">
        As SDRs só conseguem marcar call nos horários que saem destas faixas. Sem nenhuma faixa
        salva, vale segunda a sexta das 9h às 19h.
      </p>

      {ausencias?.length ? (
        <section className="mt-6 rounded-xl border border-atencao/50 bg-cartao p-4 text-sm">
          <h2 className="font-semibold">Ausências marcadas pelo admin</h2>
          <ul className="mt-1 text-apagado">
            {ausencias.map((a) => (
              <li key={a.id}>
                De {formatarQuando(a.de)} até {formatarQuando(a.ate)}
                {a.motivo ? ` · ${a.motivo}` : ""}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <EditorDeHorarios
        closer={alvo.id}
        iniciais={iniciais}
        duracao={config?.duracao_min ?? DURACAO_PADRAO}
        intervalo={config?.intervalo_min ?? INTERVALO_PADRAO}
      />

      <Bloqueios
        closer={alvo.id}
        hoje={dia}
        lista={(bloqueios ?? []).map((b) => ({
          id: b.id,
          texto: `${formatarQuando(b.inicio)} até ${formatarQuando(b.fim).split(", ")[1]}${b.motivo ? ` · ${b.motivo}` : ""}`,
        }))}
      />

      <section className="mt-10">
        <h2 className="font-semibold">Calls marcadas nos próximos 7 dias</h2>
        {calls?.length ? (
          <ul className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
            {calls.map((c) => (
              <li key={c.id} className="flex justify-between gap-4 p-3">
                <span>{c.nome}</span>
                <span className="text-apagado">{formatarQuando(c.inicio)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-apagado">Nenhuma call marcada.</p>
        )}
      </section>
    </div>
  );
}
