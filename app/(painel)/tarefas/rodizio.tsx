// Bloco do rodízio de calls em Minhas tarefas (Ricardo, 20/12/2026): calls em
// aberto que a pessoa pode assumir e o que falta nas que ela já assumiu.
// Aparece só quando há alguma coisa.
import Link from "next/link";
import { formatarData } from "@/lib/datas";
import type { Oportunidade, Pendencia } from "@/lib/rodizio";

export function BlocoDoRodizio({ abertas, pendencias }: { abertas: Oportunidade[]; pendencias: Pendencia[] }) {
  if (!abertas.length && !pendencias.length) return null;
  return (
    <section className="mt-6 rounded-xl border border-power/60 bg-cartao p-4" aria-label="Rodízio de calls">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Rodízio de calls</h2>
        <Link href="/rodizio" className="text-sm text-power-claro hover:underline">
          Abrir o rodízio
        </Link>
      </div>
      {abertas.length ? (
        <div className="mt-3">
          <p className="text-sm">
            {abertas.length === 1 ? "1 call em aberto que você pode assumir:" : `${abertas.length} calls em aberto que você pode assumir:`}
          </p>
          <ul className="mt-1 space-y-1 text-sm text-apagado">
            {abertas.map((o) => (
              <li key={`${o.cliente.id}:${o.mes}`}>
                <Link href="/rodizio#em-aberto" className="hover:text-texto">
                  <span className="text-texto">{o.cliente.nome}</span> · mês {o.mes}, de {formatarData(o.de)} a {formatarData(o.ate)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {pendencias.length ? (
        <div className="mt-3">
          <p className="text-sm">Nas calls que você assumiu:</p>
          <ul className="mt-1 space-y-1 text-sm text-apagado">
            {pendencias.map((p) => (
              <li key={p.call.id}>
                <Link href="/rodizio" className="hover:text-texto">
                  <span className="text-texto">{p.cliente.nome}</span> · mês {p.call.mes} ·{" "}
                  <span className="text-atencao">
                    {p.falta === "horario" ? "marcar o dia e o horário com o cliente" : "registrar a call feita e a gravação"}
                  </span>{" "}
                  (até {formatarData(p.ate)})
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
