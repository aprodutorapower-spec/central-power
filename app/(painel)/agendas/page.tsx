import Link from "next/link";
import { redirect } from "next/navigation";
import type { Horario } from "@/lib/agenda-closers";
import { diaDe, hoje, somarDias } from "@/lib/datas";
import { googleConfigurado } from "@/lib/google";
import { lidaHa } from "@/lib/google-regras";
import { atualizarAgendas } from "@/lib/google-sincronia";
import { obterSessao } from "@/lib/sessao";
import { formatarQuando, NOME_STATUS, STATUS_NA_AGENDA, type StatusLead } from "@/lib/vendas";
import { diasAtras, equipeDeVendas } from "../dados-vendas";
import { ConferenciaDaPagina, type Conferencia } from "./conferencia";
import { ApagarAusencia, NovaAusencia, Remanejar } from "./pecas";

const DIAS = 7;
const SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const horaDe = (instante: string) => formatarQuando(instante).split(", ")[1];

// Agendas (admin): a semana de todas as closers, ausências e remanejar.
export default async function AgendasPage({ searchParams }: PageProps<"/agendas">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") redirect("/");
  const params = await searchParams;
  const dia = hoje();
  const inicio =
    typeof params.inicio === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.inicio) ? params.inicio : dia;
  const fim = somarDias(inicio, DIAS - 1);
  await atualizarAgendas();

  const [
    { pessoas, nomes },
    { data: horarios },
    { data: calls },
    { data: ausencias },
    { data: situacoes },
    { data: compromissos },
  ] = await Promise.all([
    equipeDeVendas(supabase, true),
    supabase.rpc("horarios", { p_de: inicio, p_ate: fim }),
    supabase
      .from("leads")
      .select("id, nome, closer_id, inicio, status")
      // As que já aconteceram continuam na agenda (Haron, 14/12/2026: "as calls
      // estão sumindo da agenda, as que já foram feitas").
      .in("status", STATUS_NA_AGENDA)
      .gte("inicio", `${inicio}T00:00:00-03:00`)
      .lte("inicio", `${fim}T23:59:59-03:00`)
      .order("inicio"),
    supabase.from("ausencias").select("id, closer_id, de, ate, motivo").gte("ate", diasAtras(0)).order("de"),
    supabase.rpc("situacao_google"),
    supabase
      .from("eventos_google")
      .select("closer_id, evento_id, inicio, fim, titulo")
      .eq("tipo", "compromisso")
      .gte("fim", `${inicio}T00:00:00-03:00`)
      .lte("inicio", `${fim}T23:59:59-03:00`)
      .order("inicio"),
  ]);
  const agora = new Date(diasAtras(0));
  const google = new Map(
    ((situacoes ?? []) as { perfil_id: string; lido_em: string | null; reconectar: boolean }[]).map((g) => [
      g.perfil_id,
      g,
    ]),
  );
  const closers = pessoas.filter((p) => p.papel === "closer");
  // Selo: a leitura mais antiga entre as closers conectadas.
  const leituras = closers
    .map((c) => google.get(c.id))
    .filter((g) => g && !g.reconectar)
    .map((g) => g!.lido_em);
  const maisAntiga = leituras.length
    ? leituras.reduce((a, b) => (!a || !b ? null : a < b ? a : b), leituras[0])
    : undefined;
  const textoGoogle = (id: string) => {
    if (!googleConfigurado()) return "";
    const g = google.get(id);
    return !g ? " · Google não conectada" : g.reconectar ? " · conexão com o Google caiu" : " · Google conectada";
  };
  const lista = (horarios ?? []) as Horario[];
  // Mesmo instante pode vir escrito de jeitos diferentes: compara pelo ISO.
  const chave = (closer: string, instante: string) => `${closer}|${new Date(instante).toISOString()}`;
  const callDe = new Map((calls ?? []).map((c) => [chave(c.closer_id ?? "", c.inicio ?? ""), c]));

  // Closer ausente com call marcada no período da ausência: pede remanejar.
  const { data: callsFuturas } = await supabase
    .from("leads")
    .select("closer_id, inicio")
    .eq("status", "agendado")
    .gte("inicio", diasAtras(0));
  const alertas = closers
    .map((c) => ({
      ...c,
      calls: (callsFuturas ?? []).filter(
        (l) =>
          l.closer_id === c.id &&
          (ausencias ?? []).some(
            (a) =>
              a.closer_id === c.id &&
              new Date(a.de) <= new Date(l.inicio!) &&
              new Date(a.ate) > new Date(l.inicio!),
          ),
      ).length,
    }))
    .filter((c) => c.calls > 0);

  const dias = Array.from({ length: DIAS }, (_, i) => somarDias(inicio, i));

  // Conferência diária com as páginas de agendamento do Google.
  const [{ data: paginas }, { data: conferencias }] = await Promise.all([
    supabase.from("agenda_closer").select("perfil_id, pagina_agendamento"),
    supabase.from("conferencias_agenda").select("closer_id, conferido_em, horarios_pagina, diferencas, erro"),
  ]);
  const linkDe = new Map((paginas ?? []).map((p) => [p.perfil_id, p.pagina_agendamento as string | null]));
  const conferenciaDe = new Map(((conferencias ?? []) as (Conferencia & { closer_id: string })[]).map((c) => [c.closer_id, c]));

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-semibold">Agendas</h1>
      <p className="mt-1 text-sm text-apagado">
        Horários de cada closer na semana. Para mudar as faixas de alguém, abra &quot;Horários&quot; ao lado do nome.
      </p>
      {maisAntiga !== undefined ? <p className="mt-1 text-xs text-apagado">Google Agenda {lidaHa(maisAntiga, agora)}.</p> : null}

      {typeof params.movidas === "string" ? (
        <p className="mt-4 rounded-lg border border-ok/40 bg-cartao px-3 py-2 text-sm text-ok" role="status">
          Remanejado: {params.movidas} {params.movidas === "1" ? "call foi" : "calls foram"} para outro closer;{" "}
          {String(params.devolvidas ?? 0)} {params.devolvidas === "1" ? "voltou" : "voltaram"} para as SDRs remarcarem.
        </p>
      ) : null}

      <section className="mt-6 rounded-xl border border-borda bg-cartao p-4">
        <h2 className="font-semibold">Conferência com as páginas de agendamento do Google</h2>
        <p className="text-sm text-apagado">
          Três vezes por dia a Central abre a página de agendamento de cada closer e confere se os horários são os mesmos
          daqui. Diferença também vira tarefa no Asana.
        </p>
        <ul className="mt-2 divide-y divide-borda">
          {closers.map((c) => (
            <li key={c.id} className="py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{c.nome}</span>
                <Link href={`/horarios?closer=${c.id}`} className="text-sm text-apagado hover:text-texto">
                  {linkDe.get(c.id) ? "Horários e link da página" : "Cadastrar o link da página"}
                </Link>
              </div>
              {linkDe.get(c.id) ? (
                <ConferenciaDaPagina conferencia={conferenciaDe.get(c.id) ?? null} agora={agora} />
              ) : (
                <p className="mt-1 text-sm text-power-claro">Sem link da página de agendamento: esta agenda não é conferida.</p>
              )}
            </li>
          ))}
        </ul>
      </section>

      {alertas.map((c) => (
        <section key={c.id} className="mt-4 rounded-xl border border-power/60 bg-cartao p-4">
          <p className="font-semibold">
            {c.nome} está ausente e tem {c.calls} {c.calls === 1 ? "call marcada" : "calls marcadas"} no período.
          </p>
          <p className="text-sm text-apagado">
            Remanejar passa cada call para outro closer livre no mesmo horário (quem tem menos calls no dia
            primeiro). A que não couber volta para a SDR remarcar.
          </p>
          <Remanejar closer={c.id} />
        </section>
      ))}

      {closers.length === 0 ? (
        <p className="mt-6 rounded-xl border border-borda bg-cartao p-4 text-sm">
          Nenhum closer ativo. Cadastre em Equipe de vendas.
        </p>
      ) : (
        <>
          <ul className="mt-6 flex flex-wrap gap-2 text-sm">
            {closers.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/horarios?closer=${c.id}`}
                  className={`inline-block rounded-full border px-3 py-1 hover:border-power ${
                    google.get(c.id)?.reconectar ? "border-power" : "border-borda"
                  }`}
                >
                  Horários de {c.nome}
                  <span className="text-apagado">{textoGoogle(c.id)}</span>
                </Link>
              </li>
            ))}
          </ul>

          <nav className="mt-6 flex items-center justify-between text-sm">
            <Link href={`/agendas?inicio=${somarDias(inicio, -DIAS)}`} className="rounded-lg border border-borda px-3 py-1.5 hover:border-power">
              ← Semana anterior
            </Link>
            {inicio !== dia ? (
              <Link href="/agendas" className="text-apagado hover:text-texto">
                Hoje
              </Link>
            ) : null}
            <Link href={`/agendas?inicio=${somarDias(inicio, DIAS)}`} className="rounded-lg border border-borda px-3 py-1.5 hover:border-power">
              Próxima semana →
            </Link>
          </nav>

          <div className="mt-4 space-y-4">
            {dias.map((d) => {
              const doDia = lista.filter((h) => diaDe(h.inicio) === d);
              // Sábado e domingo só aparecem se alguém tiver horário.
              if (!doDia.length && [0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) return null;
              return (
                <section key={d} className="rounded-xl border border-borda bg-cartao">
                  <h2 className="border-b border-borda px-4 py-2 font-semibold">
                    {SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]}, {d.slice(8)}/{d.slice(5, 7)}
                  </h2>
                  <ul className="divide-y divide-borda">
                    {closers.map((c) => {
                      const daCloser = doDia.filter((h) => h.closer_id === c.id);
                      const livres = daCloser.filter((h) => h.situacao === "livre").length;
                      const doGoogle = (compromissos ?? []).filter(
                        (e) =>
                          e.closer_id === c.id &&
                          diaDe(e.inicio) <= d &&
                          diaDe(new Date(new Date(e.fim).getTime() - 1).toISOString()) >= d,
                      );
                      return (
                        <li key={c.id} className="px-4 py-3">
                          <p className="text-sm">
                            <span className="font-semibold">{c.nome}</span>{" "}
                            <span className="text-apagado">
                              · {daCloser.length ? `${livres} livres de ${daCloser.length}` : "sem horários"}
                            </span>
                          </p>
                          {daCloser.length ? (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {daCloser.map((h) => {
                                const call = callDe.get(chave(h.closer_id, h.inicio));
                                return (
                                  <span
                                    key={h.inicio}
                                    title={
                                      call
                                        ? call.nome
                                        : h.situacao === "reservado"
                                          ? `Reservado por ${h.reservado_por}`
                                          : undefined
                                    }
                                    className={`rounded-md border px-2 py-1 text-xs tabular-nums ${
                                      call
                                        ? "border-power bg-power/20"
                                        : h.situacao === "livre"
                                          ? "border-borda"
                                          : "border-borda text-apagado opacity-60"
                                    }`}
                                  >
                                    {horaDe(h.inicio)}
                                    {call ? ` · ${call.nome.split(" ")[0]}` : ""}
                                    {call && call.status !== "agendado"
                                      ? ` (${NOME_STATUS[call.status as StatusLead].toLowerCase()})`
                                      : ""}
                                    {!call && h.situacao === "reservado" ? ` · reservado (${h.reservado_por})` : ""}
                                    {!call && h.situacao === "ocupado" ? " · bloqueado" : ""}
                                    {h.situacao === "ausente" ? " · ausente" : ""}
                                    {h.situacao === "passou" && !call ? " · passou" : ""}
                                  </span>
                                );
                              })}
                            </div>
                          ) : null}
                          {doGoogle.length ? (
                            <ul className="mt-2 space-y-0.5 text-xs text-apagado">
                              {doGoogle.map((e) => (
                                <li key={e.evento_id}>
                                  Google: {horaDe(e.inicio)} até {horaDe(e.fim)} · {e.titulo || "compromisso"}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>

          <section className="mt-10">
            <h2 className="font-semibold">Ausências</h2>
            <p className="text-sm text-apagado">Férias, folga, doença: o closer some da agenda das SDRs no período.</p>
            <NovaAusencia closers={closers} hoje={dia} />
            {ausencias?.length ? (
              <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
                {ausencias.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                    <span>
                      <span className="font-semibold">{nomes[a.closer_id] ?? "Closer"}</span> · de{" "}
                      {formatarQuando(a.de)} até {formatarQuando(a.ate)}
                      {a.motivo ? ` · ${a.motivo}` : ""}
                    </span>
                    <ApagarAusencia id={a.id} />
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}
