import Link from "next/link";
import { redirect } from "next/navigation";
import { DIAS_DA_AGENDA } from "@/lib/agenda-closers";
import { diaDe, hoje, somarDias } from "@/lib/datas";
import { atualizarAgendas } from "@/lib/google-sincronia";
import { obterSessao } from "@/lib/sessao";
import { equipeDeVendas, horariosDaAgenda } from "../dados-vendas";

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
  await atualizarAgendas();

  const [{ pessoas }, { data }] = await Promise.all([
    equipeDeVendas(supabase, perfil.papel === "admin"),
    horariosDaAgenda(supabase, dia),
  ]);
  const closers = pessoas.filter((p) => p.papel === "closer" && p.ativo !== false);
  const closer = typeof params.closer === "string" && closers.some((c) => c.id === params.closer) ? params.closer : "";
  const livres = (data ?? []).filter((h) => h.situacao === "livre" && (!closer || h.closer_id === closer));

  // Visual da página de agendamento do Google (pedido do Ricardo, 08/12/2026):
  // uma coluna por dia, sete dias por vez, horários em botões redondos.
  const dias = Array.from({ length: DIAS_DA_AGENDA }, (_, i) => somarDias(dia, i));
  const semanas = Array.from({ length: DIAS_DA_AGENDA / 7 }, (_, i) => dias.slice(i * 7, i * 7 + 7));
  const ultimaSemana = semanas.length - 1;
  // No endereço a conta começa em 1 (?semana=2 é a próxima).
  const pedida = Math.trunc(Number(params.semana)) - 1;
  const semana = pedida > 0 ? Math.min(pedida, ultimaSemana) : 0;
  const nomeDe = new Map(closers.map((c) => [c.id, c.nome]));

  const link = (mudar: { closer?: string; semana?: number }) => {
    const q = new URLSearchParams();
    const c = mudar.closer ?? closer;
    if (c) q.set("closer", c);
    const s = mudar.semana ?? semana;
    if (s > 0) q.set("semana", String(s + 1));
    const texto = q.toString();
    return texto ? `/horarios-livres?${texto}` : "/horarios-livres";
  };
  const rotuloDia = (d: string) => ({
    semana: d === dia ? "HOJE" : `${DIA_SEMANA[new Date(`${d}T12:00:00-03:00`).getDay()].toUpperCase()}.`,
    numero: d.slice(8, 10),
  });
  const [primeiro, ultimo] = [semanas[semana][0], semanas[semana][6]];
  const periodo = `${primeiro.slice(8, 10)}/${primeiro.slice(5, 7)} a ${ultimo.slice(8, 10)}/${ultimo.slice(5, 7)}`;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Horários livres</h1>
        {perfil.papel === "sdr" ? (
          <Link href="/prospeccao/agendar" className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125">
            Agendar call
          </Link>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-apagado">
        Horários em que dá para marcar call (pelo menos 2 horas de antecedência). Já descontam calls marcadas, bloqueios,
        ausências, compromissos da Google Agenda e horários segurados por outra SDR.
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

      <div className="mt-5 flex items-center gap-2">
        <Link
          href={link({ semana: Math.max(0, semana - 1) })}
          aria-label="Semana anterior"
          aria-disabled={semana === 0}
          className={`flex size-9 items-center justify-center rounded-full border border-borda text-lg ${
            semana === 0 ? "pointer-events-none opacity-30" : "hover:border-power"
          }`}
        >
          ‹
        </Link>
        <Link
          href={link({ semana: Math.min(ultimaSemana, semana + 1) })}
          aria-label="Próxima semana"
          aria-disabled={semana === ultimaSemana}
          className={`flex size-9 items-center justify-center rounded-full border border-borda text-lg ${
            semana === ultimaSemana ? "pointer-events-none opacity-30" : "hover:border-power"
          }`}
        >
          ›
        </Link>
        <p className="ml-1 font-semibold tabular-nums">{periodo}</p>
        <p className="ml-auto text-xs text-apagado">Horário de Brasília</p>
      </div>

      {/* Uma grade só (Ricardo, 08/12/2026): todos os closers juntos, ou só o
          do filtro lá em cima. Cada horário mostra quem está livre nele. */}
      <section className="mt-4 rounded-xl border border-borda bg-cartao p-4 sm:p-5">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <div className="grid min-w-[42rem] grid-cols-7 gap-2">
            {semanas[semana].map((d) => {
              const r = rotuloDia(d);
              const porHora = new Map<string, string[]>();
              for (const h of livres) {
                if (diaDe(h.inicio) !== d) continue;
                const hh = hora(h.inicio);
                porHora.set(hh, [...(porHora.get(hh) ?? []), nomeDe.get(h.closer_id) ?? "Closer"]);
              }
              const horas = [...porHora.keys()].sort();
              return (
                <div key={d} className="flex flex-col items-stretch gap-2">
                  <div className="pb-1 text-center">
                    <p className="text-[11px] text-apagado">{r.semana}</p>
                    <p className="text-xl tabular-nums">{r.numero}</p>
                  </div>
                  {horas.length ? (
                    horas.map((hh) => (
                      <div
                        key={hh}
                        className="rounded-2xl border border-borda bg-cartao-2/40 px-1.5 py-2 text-center"
                      >
                        <p className="text-sm font-semibold tabular-nums">{hh}</p>
                        {closer ? null : (
                          <p className="mt-0.5 text-[11px] leading-tight text-apagado">
                            {porHora.get(hh)!.sort().join(" · ")}
                          </p>
                        )}
                      </div>
                    ))
                  ) : (
                    <span className="py-2 text-center text-apagado" aria-label="Sem horário livre">
                      —
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
      {closers.length === 0 ? <p className="mt-4 text-sm text-apagado">Nenhum closer ativo.</p> : null}
    </div>
  );
}
