import Link from "next/link";
import { redirect } from "next/navigation";
import { DURACAO_PADRAO, INTERVALO_PADRAO, type Faixa } from "@/lib/agenda-closers";
import { hoje, somarDias } from "@/lib/datas";
import { googleConfigurado } from "@/lib/google";
import { lidaHa } from "@/lib/google-regras";
import { atualizarAgendas } from "@/lib/google-sincronia";
import { obterSessao } from "@/lib/sessao";
import { formatarQuando, NOME_STATUS, STATUS_NA_AGENDA, type StatusLead } from "@/lib/vendas";
import { diasAtras, equipeDeVendas } from "../dados-vendas";
import { Bloqueios, EditorDeHorarios, LiberarNoDia } from "./editor";
import { ConexaoGoogle, type EstadoGoogle } from "./google";
import { PaginaDeAgendamento } from "./pagina";
import { ConferenciaDaPagina } from "../agendas/conferencia";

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
  // Admin que atende calls abre a própria agenda sem ?closer=.
  const alvoId = admin
    ? typeof params.closer === "string"
      ? params.closer
      : closers.some((c) => c.id === perfil.id)
        ? perfil.id
        : ""
    : perfil.id;
  const alvo = closers.find((c) => c.id === alvoId);
  if (!alvo) {
    if (admin) redirect("/agendas");
    redirect("/");
  }

  const propria = alvo.id === perfil.id;
  // Agenda do Google lida há mais de 1 minuto: lê de novo antes de mostrar.
  await atualizarAgendas([alvo.id]);

  const dia = hoje();
  const fimDaSemana = `${somarDias(dia, SEMANA_DIAS)}T23:59:59-03:00`;
  const [{ data: situacoes }, { data: doGoogle }] = await Promise.all([
    supabase.rpc("situacao_google"),
    supabase
      .from("eventos_google")
      .select("evento_id, inicio, fim, titulo, tipo")
      .eq("closer_id", alvo.id)
      .in("tipo", ["compromisso", "livre"])
      .gte("fim", diasAtras(0))
      .lte("inicio", fimDaSemana)
      .order("inicio"),
  ]);
  const situacao = ((situacoes ?? []) as { perfil_id: string; lido_em: string | null; erro: string | null; reconectar: boolean }[])
    .find((g) => g.perfil_id === alvo.id);
  const estadoGoogle: EstadoGoogle = !googleConfigurado()
    ? "nao-configurado"
    : !situacao
      ? "desconectada"
      : situacao.reconectar
        ? "caiu"
        : "conectada";
  const agora = new Date(diasAtras(0));

  const [
    { data: config },
    { data: faixas },
    { data: bloqueios },
    { data: ausencias },
    { data: calls },
    { data: conferencia },
    { data: liberacoes },
  ] = await Promise.all([
      supabase
        .from("agenda_closer")
        .select("duracao_min, intervalo_min, pagina_agendamento")
        .eq("perfil_id", alvo.id)
        .maybeSingle(),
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
        .select("id, nome, inicio, meet_link, status")
        .eq("closer_id", alvo.id)
        .in("status", STATUS_NA_AGENDA)
        .gte("inicio", `${dia}T00:00:00-03:00`)
        .lte("inicio", fimDaSemana)
        .order("inicio"),
      supabase
        .from("conferencias_agenda")
        .select("conferido_em, horarios_pagina, diferencas, erro")
        .eq("closer_id", alvo.id)
        .maybeSingle(),
      supabase
        .from("liberacoes")
        .select("id, inicio, fim")
        .eq("closer_id", alvo.id)
        .gte("fim", diasAtras(0))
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

      <ConexaoGoogle
        closer={alvo.id}
        propria={propria}
        estado={estadoGoogle}
        lida={lidaHa(situacao?.lido_em ?? null, agora)}
        erro={situacao?.reconectar ? null : (situacao?.erro ?? null)}
        aviso={typeof params.google === "string" ? params.google : null}
      />

      <section className="mt-6 rounded-xl border border-borda bg-cartao p-4">
        <h2 className="font-semibold">Conferência com a página de agendamento do Google</h2>
        <p className="text-sm text-apagado">
          Três vezes por dia a Central abre esta página e confere se os horários de lá são os mesmos daqui. Se mudar a
          página do Google, mude também as faixas abaixo.
        </p>
        <PaginaDeAgendamento closer={alvo.id} link={config?.pagina_agendamento ?? ""} propria={propria} />
        {config?.pagina_agendamento ? <ConferenciaDaPagina conferencia={conferencia ?? null} /> : null}
      </section>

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

      <LiberarNoDia
        closer={alvo.id}
        hoje={dia}
        lista={(liberacoes ?? []).map((b) => ({
          id: b.id,
          texto: `${formatarQuando(b.inicio)} até ${formatarQuando(b.fim).split(", ")[1]}`,
        }))}
      />

      <Bloqueios
        closer={alvo.id}
        hoje={dia}
        lista={(bloqueios ?? []).map((b) => ({
          id: b.id,
          texto: `${formatarQuando(b.inicio)} até ${formatarQuando(b.fim).split(", ")[1]}${b.motivo ? ` · ${b.motivo}` : ""}`,
        }))}
      />

      {estadoGoogle === "conectada" ? (
        <section className="mt-10">
          <h2 className="font-semibold">Da Google Agenda nos próximos 7 dias</h2>
          <p className="text-sm text-apagado">
            Compromissos deixam o horário ocupado; LIVRE abre horário extra. Os títulos só {propria ? "você" : "ele"} e o admin
            veem.
          </p>
          {doGoogle?.length ? (
            <ul className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
              {doGoogle.map((e) => (
                <li key={e.evento_id} className="flex justify-between gap-4 p-3">
                  <span className={e.tipo === "livre" ? "text-ok" : ""}>
                    {e.tipo === "livre" ? "LIVRE (horário extra)" : e.titulo || "Compromisso sem título"}
                  </span>
                  <span className="shrink-0 text-apagado">
                    {formatarQuando(e.inicio)} até {formatarQuando(e.fim).split(", ")[1]}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-apagado">Nada na agenda além das calls.</p>
          )}
        </section>
      ) : null}

      <section className="mt-10">
        <h2 className="font-semibold">Calls de hoje e dos próximos 7 dias</h2>
        {calls?.length ? (
          <ul className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
            {calls.map((c) => (
              <li key={c.id} className="flex justify-between gap-4 p-3">
                <span>
                  {c.nome}
                  {c.meet_link ? (
                    <>
                      {" · "}
                      <a href={c.meet_link} target="_blank" rel="noreferrer" className="text-power-claro underline">
                        Meet
                      </a>
                    </>
                  ) : null}
                </span>
                <span className="text-apagado">
                  {formatarQuando(c.inicio)}
                  {c.status !== "agendado" ? ` · ${NOME_STATUS[c.status as StatusLead]}` : ""}
                </span>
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
