import Link from "next/link";
import { redirect } from "next/navigation";
import { hoje, somarDias } from "@/lib/datas";
import { funil, mesDe, semanaDe } from "@/lib/relatorios";
import { obterSessao } from "@/lib/sessao";
import { dadosDesde } from "../../dados-relatorios";
import { equipeDeVendas } from "../../dados-vendas";
import { Abas, pct, textoDoPeriodo } from "../pecas";

// Funil das parcerias (admin): esta semana (segunda a domingo) ou o mês, com
// quem fez cada etapa.
export default async function FunilPage({ searchParams }: PageProps<"/relatorios/funil">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") redirect("/");
  const params = await searchParams;
  const modo = params.modo === "mes" ? "mes" : "semana";
  const dia = hoje();
  const ref = typeof params.dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.dia) ? params.dia : dia;
  const p = modo === "mes" ? mesDe(ref) : semanaDe(ref);
  const anteriorRef = modo === "mes" ? somarDias(p.de, -1) : somarDias(p.de, -7);
  const seguinteRef = somarDias(p.ate, 1);

  const [{ pessoas }, dados] = await Promise.all([equipeDeVendas(supabase, true), dadosDesde(supabase, p.de)]);
  const etapas = funil(p, dados.leads, dados.toques, dados.motivos, pessoas);
  const maior = Math.max(1, ...etapas.map((e) => e.total ?? 0));

  const link = (extra: Record<string, string>) => `/relatorios/funil?${new URLSearchParams({ modo, ...extra })}`;
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">Relatórios</h1>
      <Abas atual="funil" />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex gap-2">
          {(["semana", "mes"] as const).map((m) => (
            <Link
              key={m}
              href={`/relatorios/funil?modo=${m}`}
              className={`rounded-full border px-3 py-1 ${modo === m ? "border-power bg-power/20" : "border-borda hover:border-power"}`}
            >
              {m === "semana" ? "Semana" : "Mês"}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Link href={link({ dia: anteriorRef })} className="rounded-lg border border-borda px-3 py-1 hover:border-power">
            ←
          </Link>
          <span className="text-apagado">{textoDoPeriodo(p)}</span>
          {p.ate < dia ? (
            <Link href={link({ dia: seguinteRef })} className="rounded-lg border border-borda px-3 py-1 hover:border-power">
              →
            </Link>
          ) : null}
        </div>
      </div>

      <ol className="mt-6 space-y-2">
        {etapas.map((e, i) => {
          const anterior = etapas.slice(0, i).reverse().find((x) => x.total !== null)?.total ?? null;
          return (
            <li key={e.etapa} className="rounded-xl border border-borda bg-cartao">
              <details>
                <summary className="cursor-pointer list-none p-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="font-semibold">{e.etapa}</span>
                    <span className="text-xl font-semibold tabular-nums">{e.total ?? "—"}</span>
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-cartao-2">
                    <div className="h-2 rounded-full bg-power" style={{ width: `${((e.total ?? 0) / maior) * 100}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-apagado">
                    {e.nota ? `${e.nota} ` : ""}
                    {i > 0 && e.total !== null && anterior ? `${pct(e.total / anterior)} da etapa anterior. ` : ""}
                    {e.quem.length ? "Toque para ver quem." : ""}
                  </p>
                </summary>
                {e.quem.length ? (
                  <ul className="border-t border-borda px-4 py-2 text-sm">
                    {e.quem.map((q) => (
                      <li key={q.nome} className="flex justify-between py-0.5">
                        <span>{q.nome}</span>
                        <span className="tabular-nums">{q.total}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </details>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
