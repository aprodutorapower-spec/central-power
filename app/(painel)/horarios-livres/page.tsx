import Link from "next/link";
import { redirect } from "next/navigation";
import { DIAS_DA_AGENDA, type Horario } from "@/lib/agenda-closers";
import { diaDe, hoje, somarDias } from "@/lib/datas";
import { atualizarAgendas } from "@/lib/google-sincronia";
import { obterSessao } from "@/lib/sessao";
import { equipeDeVendas } from "../dados-vendas";

// Horários livres dos closers (pedido do Ricardo, 07/12/2026): só para ver,
// todos os closers por padrão, com filtro por closer. Mesma fonte da tela de
// agendar (função horarios() do banco), então o que aparece aqui livre é o que
// a SDR consegue marcar.
const DIA_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const hora = (instante: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    new Date(instante),
  );

export default async function HorariosLivresPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "sdr" && perfil?.papel !== "admin") redirect("/");
  const params = await searchParams;
  const dia = hoje();
  const fim = somarDias(dia, DIAS_DA_AGENDA - 1);
  await atualizarAgendas();

  const [{ pessoas }, { data }] = await Promise.all([
    equipeDeVendas(supabase, perfil.papel === "admin"),
    supabase.rpc("horarios", { p_de: dia, p_ate: fim }),
  ]);
  const closers = pessoas.filter((p) => p.papel === "closer" && p.ativo !== false);
  const closer = typeof params.closer === "string" && closers.some((c) => c.id === params.closer) ? params.closer : "";
  const livres = ((data ?? []) as Horario[]).filter((h) => h.situacao === "livre" && (!closer || h.closer_id === closer));

  const dias = Array.from({ length: DIAS_DA_AGENDA }, (_, i) => somarDias(dia, i));
  const contagem = new Map<string, number>();
  for (const h of livres) contagem.set(diaDe(h.inicio), (contagem.get(diaDe(h.inicio)) ?? 0) + 1);
  const pedido = typeof params.dia === "string" && dias.includes(params.dia) ? params.dia : null;
  const escolhido = pedido ?? dias.find((d) => contagem.get(d)) ?? dia;
  const doDia = livres.filter((h) => diaDe(h.inicio) === escolhido);
  const mostrados = closer ? closers.filter((c) => c.id === closer) : closers;

  const link = (mudar: { closer?: string; dia?: string }) => {
    const q = new URLSearchParams();
    const c = mudar.closer ?? closer;
    if (c) q.set("closer", c);
    q.set("dia", mudar.dia ?? escolhido);
    return `/horarios-livres?${q}`;
  };
  const rotuloDia = (d: string) => {
    const [, m, dd] = d.split("-");
    return { semana: d === dia ? "Hoje" : DIA_SEMANA[new Date(`${d}T12:00:00-03:00`).getDay()], data: `${dd}/${m}` };
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Horários livres</h1>
        {perfil.papel === "sdr" ? (
          <Link href="/prospeccao/agendar" className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125">
            Agendar call
          </Link>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-apagado">
        Horários em que dá para marcar call nas próximas duas semanas (pelo menos 2 horas de antecedência). Já descontam
        calls marcadas, bloqueios, ausências, compromissos da Google Agenda e horários segurados por outra SDR.
      </p>

      <nav className="mt-5 flex flex-wrap gap-2" aria-label="Closer">
        {[{ id: "", nome: "Todos os closers" }, ...closers].map((c) => (
          <Link
            key={c.id || "todos"}
            href={link({ closer: c.id })}
            aria-current={closer === c.id ? "page" : undefined}
            className={`rounded-lg border px-3 py-1.5 text-sm ${
              closer === c.id ? "border-power bg-cartao-2 font-semibold" : "border-borda text-apagado hover:border-power"
            }`}
          >
            {c.nome}
          </Link>
        ))}
      </nav>

      <nav className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Dia">
        {dias.map((d) => {
          const r = rotuloDia(d);
          const n = contagem.get(d) ?? 0;
          return (
            <Link
              key={d}
              href={link({ dia: d })}
              aria-current={d === escolhido ? "page" : undefined}
              className={`toque-livre flex min-h-16 min-w-14 shrink-0 flex-col items-center justify-center rounded-lg border text-sm ${
                d === escolhido ? "border-power bg-cartao-2" : "border-borda hover:border-power"
              } ${n ? "" : "opacity-50"}`}
            >
              <span>{r.semana}</span>
              <span className="font-semibold tabular-nums">{r.data}</span>
              <span className="text-[10px] text-apagado">{n} {n === 1 ? "livre" : "livres"}</span>
            </Link>
          );
        })}
      </nav>

      <ul className="mt-4 divide-y divide-borda rounded-xl border border-borda bg-cartao">
        {mostrados.map((c) => {
          const deste = doDia.filter((h) => h.closer_id === c.id);
          return (
            <li key={c.id} className="p-4">
              <p className="font-semibold">
                {c.nome}{" "}
                <span className="text-sm font-normal text-apagado">
                  · {deste.length} {deste.length === 1 ? "horário livre" : "horários livres"}
                </span>
              </p>
              {deste.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {deste.map((h) => (
                    <span key={h.inicio} className="rounded-lg border border-ok/40 px-2.5 py-1 text-sm tabular-nums text-ok">
                      {hora(h.inicio)}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-sm text-apagado">Sem horário livre neste dia.</p>
              )}
            </li>
          );
        })}
        {mostrados.length === 0 ? <li className="p-4 text-sm text-apagado">Nenhum closer ativo.</li> : null}
      </ul>
    </div>
  );
}
