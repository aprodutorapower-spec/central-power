// Peças comuns das telas de relatório (servidor).
import Link from "next/link";
import { formatarData } from "@/lib/datas";
import { PERIODOS, type Periodo } from "@/lib/relatorios";

export const pct = (v: number | null) => (v === null ? "—" : `${Math.floor(v * 1000 + 1e-6) / 10}%`.replace(".", ","));

export const textoDoPeriodo = (p: Periodo) =>
  p.de === p.ate ? formatarData(p.de) : `${formatarData(p.de)} a ${formatarData(p.ate)}`;

// Hoje, 7 dias, 30 dias, Este mês, Mês passado e um período escolhido.
export function SeletorDePeriodo({
  base,
  chave,
  atual,
  extra = {},
}: {
  base: string;
  chave: string;
  atual: Periodo;
  extra?: Record<string, string>;
}) {
  const link = (p: Record<string, string>) => `${base}?${new URLSearchParams({ ...extra, ...p })}`;
  return (
    <div className="mt-4 space-y-2">
      <div className="flex flex-wrap gap-2 text-sm">
        {PERIODOS.map((p) => (
          <Link
            key={p.chave}
            href={link({ periodo: p.chave })}
            className={`rounded-full border px-3 py-1 ${
              chave === p.chave ? "border-power bg-power/20" : "border-borda hover:border-power"
            }`}
          >
            {p.rotulo}
          </Link>
        ))}
      </div>
      <form action={base} className="flex flex-wrap items-center gap-2 text-sm">
        {Object.entries(extra).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <input type="hidden" name="periodo" value="personalizado" />
        <span className="text-apagado">De</span>
        <input
          type="date"
          name="de"
          defaultValue={atual.de}
          aria-label="De"
          className="rounded-lg border border-borda bg-cartao-2 px-2 py-1"
        />
        <span className="text-apagado">até</span>
        <input
          type="date"
          name="ate"
          defaultValue={atual.ate}
          aria-label="Até"
          className="rounded-lg border border-borda bg-cartao-2 px-2 py-1"
        />
        <button className={`rounded-lg border px-3 py-1 ${chave === "personalizado" ? "border-power" : "border-borda hover:border-power"}`}>
          Ver
        </button>
      </form>
    </div>
  );
}

// Cartão com o número do período e a diferença para o período anterior.
export function Cartao({
  titulo,
  valor,
  diferenca,
  nota,
}: {
  titulo: string;
  valor: string;
  diferenca?: string | null;
  nota?: string;
}) {
  return (
    <div className="rounded-xl border border-borda bg-cartao p-4">
      <p className="text-xs text-apagado">{titulo}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{valor}</p>
      {diferenca ? <p className="mt-0.5 text-xs text-apagado">{diferenca} no período anterior</p> : null}
      {nota ? <p className="mt-0.5 text-xs text-apagado">{nota}</p> : null}
    </div>
  );
}

export function Abas({ atual }: { atual: "resumo" | "funil" }) {
  const aba = (href: string, nome: string, ativo: boolean) => (
    <Link
      href={href}
      className={`border-b-2 px-1 pb-2 ${ativo ? "border-power" : "border-transparent text-apagado hover:text-texto"}`}
    >
      {nome}
    </Link>
  );
  return (
    <nav className="mt-4 flex gap-6 border-b border-borda text-sm">
      {aba("/relatorios", "Resumo", atual === "resumo")}
      {aba("/relatorios/funil", "Funil", atual === "funil")}
    </nav>
  );
}

// Tabela que rola de lado no celular.
export function Tabela({ cabecalho, linhas }: { cabecalho: string[]; linhas: (string | number)[][] }) {
  return (
    <div className="mt-2 overflow-x-auto rounded-xl border border-borda bg-cartao">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-borda text-left text-xs text-apagado">
            {cabecalho.map((c, i) => (
              <th key={c} className={`px-3 py-2 font-normal ${i ? "text-right" : ""}`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-borda">
          {linhas.map((l, i) => (
            <tr key={i}>
              {l.map((c, j) => (
                <td key={j} className={`px-3 py-2 ${j ? "text-right tabular-nums" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
