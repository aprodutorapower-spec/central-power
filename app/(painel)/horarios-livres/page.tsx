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

  // Visual da página de agendamento do Google (pedido do Ricardo, 08/12/2026):
  // uma coluna por dia, sete dias por vez, horários em botões redondos.
  const dias = Array.from({ length: DIAS_DA_AGENDA }, (_, i) => somarDias(dia, i));
  const semanas = [dias.slice(0, 7), dias.slice(7, 14)];
  const semana = params.semana === "2" ? 1 : 0;
  const mostrados = closer ? closers.filter((c) => c.id === closer) : closers;

  const link = (mudar: { closer?: string; semana?: number }) => {
    const q = new URLSearchParams();
    const c = mudar.closer ?? closer;
    if (c) q.set("closer", c);
    if ((mudar.semana ?? semana) === 1) q.set("semana", "2");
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
          href={link({ semana: 0 })}
          aria-label="Semana anterior"
          aria-disabled={semana === 0}
          className={`flex size-9 items-center justify-center rounded-full border border-borda text-lg ${
            semana === 0 ? "pointer-events-none opacity-30" : "hover:border-power"
          }`}
        >
          ‹
        </Link>
        <Link
          href={link({ semana: 1 })}
          aria-label="Próxima semana"
          aria-disabled={semana === 1}
          className={`flex size-9 items-center justify-center rounded-full border border-borda text-lg ${
            semana === 1 ? "pointer-events-none opacity-30" : "hover:border-power"
          }`}
        >
          ›
        </Link>
        <p className="ml-1 font-semibold tabular-nums">{periodo}</p>
        <p className="ml-auto text-xs text-apagado">Horário de Brasília</p>
      </div>

      {mostrados.map((c) => {
        const deste = livres.filter((h) => h.closer_id === c.id);
        const naSemana = deste.filter((h) => semanas[semana].includes(diaDe(h.inicio))).length;
        return (
          <section key={c.id} className="mt-4 rounded-xl border border-borda bg-cartao p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-full bg-power font-semibold">
                {c.nome.slice(0, 1).toUpperCase()}
              </span>
              <h2 className="text-lg font-semibold">{c.nome}</h2>
              <span className="text-sm text-apagado">
                · {naSemana} {naSemana === 1 ? "horário livre" : "horários livres"} na semana
              </span>
            </div>
            <div className="-mx-1 mt-4 overflow-x-auto px-1 pb-1">
              <div className="grid min-w-[42rem] grid-cols-7 gap-2">
                {semanas[semana].map((d) => {
                  const r = rotuloDia(d);
                  const doDia = deste.filter((h) => diaDe(h.inicio) === d);
                  return (
                    <div key={d} className="flex flex-col items-stretch gap-2">
                      <div className="pb-1 text-center">
                        <p className="text-[11px] text-apagado">{r.semana}</p>
                        <p className="text-xl tabular-nums">{r.numero}</p>
                      </div>
                      {doDia.length ? (
                        doDia.map((h) => (
                          <span
                            key={h.inicio}
                            className="rounded-full border border-borda bg-cartao-2/40 py-2 text-center text-sm tabular-nums text-texto"
                          >
                            {hora(h.inicio)}
                          </span>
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
        );
      })}
      {mostrados.length === 0 ? <p className="mt-4 text-sm text-apagado">Nenhum closer ativo.</p> : null}
    </div>
  );
}
