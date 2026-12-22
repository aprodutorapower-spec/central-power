// Faixa de avisos (cliente novo, troca de estrategista, venda desfeita).
// Aparece no início do estrategista e na lista de clientes, só quando há aviso.
import Link from "next/link";
import { formatarQuando } from "@/lib/vendas";
import type { Aviso } from "./dados";
import { MarcarTodosLidos } from "./pecas";

// `link`: mostra e limpa só os avisos daquela tela (o Rodízio usa "/rodizio").
export function FaixaDeAvisos({ avisos: todos, link }: { avisos: Aviso[]; link?: string }) {
  const avisos = link ? todos.filter((a) => a.link === link) : todos;
  if (!avisos.length) return null;
  return (
    <section className="mb-6 rounded-xl border border-power bg-power/10 p-4" aria-label="Avisos">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {avisos.length === 1 ? "1 aviso novo" : `${avisos.length} avisos novos`}
        </h2>
        <MarcarTodosLidos link={link} />
      </div>
      <ul className="mt-2 space-y-1.5 text-sm">
        {avisos.map((a) => (
          <li key={a.id} className="flex flex-wrap items-baseline gap-x-2">
            {a.link ? (
              <Link href={a.link} className="underline decoration-power underline-offset-4 hover:text-power-claro">
                {a.texto}
              </Link>
            ) : (
              <span>{a.texto}</span>
            )}
            <span className="text-xs text-apagado">{formatarQuando(a.criado_em)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
