import Link from "next/link";
import { redirect } from "next/navigation";
import type { LinhaCloser, LinhaSdr } from "@/lib/comissoes";
import { calcularComissoes } from "@/lib/comissoes-servidor";
import { formatarData, hoje, somarDias } from "@/lib/datas";
import { entradaDaVenda, type Venda } from "@/lib/relatorios";
import { obterSessao } from "@/lib/sessao";
import { formatarQuando, reais } from "@/lib/vendas";
import { equipeDeVendas } from "../dados-vendas";
import { pct, Tabela } from "../relatorios/pecas";
import { FecharMes, MarcarParcela, ReabrirMes } from "./pecas";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;

// Comissões do mês (só admin). Mês aberto é calculado na hora; mês fechado
// mostra o que foi gravado no fechamento.
export default async function ComissoesPage({ searchParams }: PageProps<"/comissoes">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") redirect("/");
  const params = await searchParams;
  const dia = hoje();
  const mesAtual = dia.slice(0, 7);
  const mes = typeof params.mes === "string" && /^\d{4}-\d{2}$/.test(params.mes) && params.mes <= mesAtual ? params.mes : mesAtual;
  const anterior = somarDias(`${mes}-01`, -1).slice(0, 7);
  const seguinte = somarDias(`${mes}-01`, 32).slice(0, 7);

  const [{ data: situacao }, { data: historico }, { data: gravadas }, { data: vendas }, { nomes }] = await Promise.all([
    supabase.from("comissao_meses").select("status, fechado_em, fechado_por, total").eq("mes", `${mes}-01`).maybeSingle(),
    supabase.from("comissao_eventos").select("tipo, quem, motivo, total, criado_em").eq("mes", `${mes}-01`).order("criado_em", { ascending: false }),
    supabase.from("comissao_linhas").select("papel, valor, detalhe").eq("mes", `${mes}-01`),
    supabase
      .from("leads")
      .select("id, nome, sdr_id, closer_id, vendido_em, venda, primeira_parcela_paga_em")
      .eq("status", "venda")
      .order("vendido_em", { ascending: false }),
    equipeDeVendas(supabase, true),
  ]);
  const fechado = situacao?.status === "fechado";
  const calculo = fechado
    ? {
        closers: (gravadas ?? []).filter((l) => l.papel === "closer").map((l) => l.detalhe as LinhaCloser),
        sdrs: (gravadas ?? []).filter((l) => l.papel === "sdr").map((l) => l.detalhe as LinhaSdr),
        total: Number(situacao?.total ?? 0),
      }
    : await calcularComissoes(mes);
  const terminou = mes < mesAtual;
  const aguardando = (vendas ?? []).filter((v) => !v.primeira_parcela_paga_em);
  const pagasNoMes = (vendas ?? []).filter((v) => v.primeira_parcela_paga_em?.startsWith(mes));

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Comissões</h1>
        <Link href="/comissoes/regras" className="text-sm text-apagado hover:text-texto">
          Regras da comissão
        </Link>
      </div>
      <p className="mt-1 text-sm text-apagado">
        Só a comissão do mês, sobre a entrada (ou o 1º pagamento, sem entrada). As parcelas seguintes ficam fora. Só o
        admin vê esta tela.
      </p>

      <nav className="mt-6 flex items-center justify-between text-sm">
        <Link href={`/comissoes?mes=${anterior}`} className="rounded-lg border border-borda px-3 py-1.5 hover:border-power">
          ← Mês anterior
        </Link>
        <span className="inline-block font-semibold first-letter:uppercase">{nomeDoMes(mes)}</span>
        {mes < mesAtual ? (
          <Link href={`/comissoes?mes=${seguinte}`} className="rounded-lg border border-borda px-3 py-1.5 hover:border-power">
            Mês seguinte →
          </Link>
        ) : (
          <span />
        )}
      </nav>

      <section className={`mt-4 rounded-xl border bg-cartao p-4 ${fechado ? "border-ok/50" : "border-borda"}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm">
              {fechado ? (
                <>
                  <span className="font-semibold text-ok">Fechado</span>
                  <span className="text-apagado">
                    {" "}em {formatarQuando(situacao!.fechado_em!)}
                    {situacao!.fechado_por ? ` por ${nomes[situacao!.fechado_por] ?? "admin"}` : " (automático, dia 1)"}. Os valores não mudam mais.
                  </span>
                </>
              ) : (
                <>
                  <span className="font-semibold">{situacao?.status === "reaberto" ? "Reaberto" : terminou ? "Esperando o fechamento" : "Em andamento"}</span>
                  <span className="text-apagado">
                    {" "}· calculado agora, pode mudar até fechar.{" "}
                    {terminou ? "" : "Fecha sozinho no dia 1 às 00h05."}
                  </span>
                </>
              )}
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{reais(calculo.total)}</p>
          </div>
          {fechado ? <ReabrirMes mes={mes} /> : terminou ? <FecharMes mes={mes} /> : null}
        </div>
        {historico?.length ? (
          <ul className="mt-3 border-t border-borda pt-2 text-xs text-apagado">
            {historico.map((h, i) => (
              <li key={i}>
                {formatarQuando(h.criado_em)}: {h.tipo === "fechou" ? "fechado" : "reaberto"}
                {h.quem ? ` por ${nomes[h.quem] ?? "admin"}` : " automaticamente"}
                {h.total !== null ? ` (${reais(Number(h.total))})` : ""}
                {h.motivo ? `. Motivo: ${h.motivo}` : ""}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="mt-10">
        <h2 className="font-semibold">Closers</h2>
        {calculo.closers.length ? (
          <>
            <Tabela
              cabecalho={["Closer", "Calls realizadas", "Vendas", "Conversão", "Vendas cheias", "Faixa", "Comissão"]}
              linhas={calculo.closers.map((c) => [c.nome, c.realizadas, c.vendas, pct(c.conversao), pct(c.cheias), pct(c.percentual), reais(c.valor)])}
            />
            {calculo.closers.map((c) =>
              c.trava || c.vendasDoMes.length ? (
                <details key={c.perfil_id} className="mt-2 rounded-xl border border-borda bg-cartao p-3 text-sm">
                  <summary className="cursor-pointer">
                    {c.nome}: {c.vendasDoMes.length} {c.vendasDoMes.length === 1 ? "venda" : "vendas"}
                    {c.trava ? <span className="text-atencao"> · {c.trava}</span> : null}
                  </summary>
                  <ul className="mt-2 space-y-0.5 text-apagado">
                    {c.vendasDoMes.map((v) => (
                      <li key={v.lead_id}>
                        {v.lead}: {pct(v.percentual)} de {reais(v.base)} = {reais(v.valor)}
                        {v.referido ? " (lead referido)" : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null,
            )}
          </>
        ) : (
          <p className="mt-2 text-sm text-apagado">Nenhuma closer no mês.</p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="font-semibold">SDRs</h2>
        <p className="text-sm text-apagado">
          Venda entra no mês em que a 1ª parcela é marcada como paga. Bônus por semana (domingo a sábado) que termina no mês.
        </p>
        {calculo.sdrs.length ? (
          <div className="mt-2 space-y-3">
            {calculo.sdrs.map((s) => (
              <div key={s.perfil_id} className="rounded-xl border border-borda bg-cartao p-4 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="font-semibold">{s.nome}</span>
                  <span className="font-semibold tabular-nums">{reais(s.valor)}</span>
                </div>
                <p className="mt-1 text-apagado">
                  Vendas pagas no mês:{" "}
                  {s.vendasPagas.length
                    ? s.vendasPagas.map((v) => `${v.lead} (${reais(v.valor)}${v.indicacao ? ", indicação" : ""})`).join("; ")
                    : "nenhuma"}
                  {s.aguardando.length ? ` · ${s.aguardando.length} aguardando a 1ª parcela` : ""}
                </p>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[480px] text-xs">
                    <thead>
                      <tr className="text-left text-apagado">
                        <th className="py-1 font-normal">Semana</th>
                        <th className="py-1 text-right font-normal">Agendados</th>
                        <th className="py-1 text-right font-normal">Comparecimento</th>
                        <th className="py-1 text-right font-normal">Bônus</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.semanas.map((w) => (
                        <tr key={w.de} className="border-t border-borda">
                          <td className="py-1">
                            {formatarData(w.de).slice(0, 5)} a {formatarData(w.ate).slice(0, 5)}
                            {w.emAndamento ? <span className="text-atencao"> · em andamento, pode mudar</span> : null}
                          </td>
                          <td className="py-1 text-right tabular-nums">{w.agendados}</td>
                          <td className="py-1 text-right tabular-nums">{pct(w.comparecimento)}</td>
                          <td className="py-1 text-right tabular-nums">
                            {w.zerada ? <span className="text-power-claro">zerado (abaixo de 70%)</span> : reais(w.valor)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-apagado">Nenhuma SDR no mês.</p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="font-semibold">1ª parcela das vendas</h2>
        <p className="text-sm text-apagado">
          Marque o dia em que o cliente pagou a 1ª parcela: é o que libera a comissão da SDR naquele mês.
        </p>
        {aguardando.length || pagasNoMes.length ? (
          <ul className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
            {[...aguardando, ...pagasNoMes].map((v) => {
              const venda = v.venda as (Venda & { primeira_parcela?: string }) | null;
              return (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <span>
                    <span className="font-semibold">{v.nome}</span>
                    <span className="text-apagado">
                      {" "}· venda em {v.vendido_em ? formatarQuando(v.vendido_em).split(", ")[0] : "—"} · SDR {nomes[v.sdr_id] ?? "—"} · entrada{" "}
                      {reais(entradaDaVenda(venda))}
                      {venda?.primeira_parcela ? ` · 1ª parcela prevista ${formatarData(venda.primeira_parcela)}` : ""}
                    </span>
                  </span>
                  <MarcarParcela lead={v.id} hoje={dia} paga={v.primeira_parcela_paga_em} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-apagado">Nenhuma venda esperando a 1ª parcela.</p>
        )}
      </section>
    </div>
  );
}
