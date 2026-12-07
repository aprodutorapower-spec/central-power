import Link from "next/link";
import { redirect } from "next/navigation";
import {
  bateu,
  DIAS_ALERTA,
  linhaDoCliente,
  META_INDICACOES,
  META_INTERNA_DIAS,
  META_NPS,
  metricas,
  NOTA_BOA,
  PRAZO_DIAS,
  PRAZO_IDEAL_DIAS,
  turmaDoMes,
  type ClienteDaTurma,
} from "@/lib/acompanhamento";
import { diaDe, formatarData, hoje as hojeSP } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import { CAMPOS_CLIENTE, CAMPOS_INDICACAO, nomeDoCliente, type ClienteLido, type IndicacaoLida } from "../clientes/dados";
import { MarcarConcluida } from "../clientes/pecas";

// Acompanhamento das metas da entrega (só admin). Só métricas, sem valores
// de bônus. A turma do mês = clientes cujos 90 dias vencem no mês.
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
function andarMes(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const media = (v: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));

export default async function AcompanhamentoPage({ searchParams }: PageProps<"/acompanhamento">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") redirect("/");
  const hoje = hojeSP();
  const params = await searchParams;
  const mes = typeof params.mes === "string" && /^\d{4}-\d{2}$/.test(params.mes) ? params.mes : hoje.slice(0, 7);

  const [{ data: parcerias }, { data: indicacoesBrutas }, { data: pessoas }, { data: extrasBrutos }] = await Promise.all([
    supabase.from("parcerias").select(CAMPOS_CLIENTE),
    supabase.from("leads").select(CAMPOS_INDICACAO).not("parceria_indicou_id", "is", null),
    supabase.from("perfis").select("id, nome, papel, ativo").in("papel", ["estrategista", "admin"]),
    supabase.from("parceria_extras").select("dia, feito_por, parceria_id"),
  ]);
  const nomes: Record<string, string> = Object.fromEntries((pessoas ?? []).map((p) => [p.id, p.nome]));

  // Tarefas extras (overdelivery) por quem fez: no mês escolhido e desde o início.
  // Entram todos os estrategistas ativos, mesmo com zero.
  const extras = (extrasBrutos ?? []) as { dia: string; feito_por: string | null; parceria_id: string }[];
  const porPessoa = new Map<string, { mes: number; total: number; clientes: Set<string> }>();
  for (const p of pessoas ?? []) if (p.papel === "estrategista" && p.ativo) porPessoa.set(p.id, { mes: 0, total: 0, clientes: new Set() });
  for (const x of extras) {
    const quem = x.feito_por ?? "";
    const linha = porPessoa.get(quem) ?? { mes: 0, total: 0, clientes: new Set<string>() };
    linha.total++;
    if (x.dia.slice(0, 7) === mes) {
      linha.mes++;
      linha.clientes.add(x.parceria_id);
    }
    porPessoa.set(quem, linha);
  }
  const extrasPorEstrategista = [...porPessoa.entries()]
    .map(([id, v]) => ({ id, nome: id ? (nomes[id] ?? "Ex-estrategista") : "Sem nome", ...v }))
    .sort((a, b) => b.mes - a.mes || b.total - a.total || a.nome.localeCompare(b.nome));
  const extrasNoMes = extrasPorEstrategista.reduce((s, e) => s + e.mes, 0);
  const porParceria = new Map<string, IndicacaoLida[]>();
  for (const i of (indicacoesBrutas ?? []) as IndicacaoLida[]) {
    porParceria.set(i.parceria_indicou_id, [...(porParceria.get(i.parceria_indicou_id) ?? []), i]);
  }

  const clientes = ((parcerias ?? []) as unknown as ClienteLido[]).map((c) => {
    const entregas = c.parceria_entregas ?? [];
    const dados: ClienteDaTurma = {
      id: c.id,
      estrategista_id: c.estrategista_id,
      inicio: c.inicio,
      status: c.status,
      concluida_em: c.concluida_em ? diaDe(c.concluida_em) : null,
      nps_nota: c.nps_nota,
      nps_respondido_em: c.nps_respondido_em ? diaDe(c.nps_respondido_em) : null,
      entregas: { feitas: entregas.filter((e) => e.status === "feito").length, total: entregas.length },
      indicacoes: (porParceria.get(c.id) ?? []).map((i) => ({
        profissional_liberal: i.profissional_liberal,
        indicacao_invalida: i.indicacao_invalida,
        criado_em: diaDe(i.criado_em),
        agendado_em: i.agendado_em ? diaDe(i.agendado_em) : null,
      })),
    };
    return { ...dados, nome: nomeDoCliente(c), concluida: Boolean(c.concluida_em) };
  });

  const turma = turmaDoMes(clientes, mes)
    .map((c) => ({ c, l: linhaDoCliente(c, mes, hoje) }))
    .sort((a, b) => a.l.diasFaltando - b.l.diasFaltando || a.c.nome.localeCompare(b.c.nome));
  const geral = metricas(turma.map((t) => t.l));
  const estrategistas = [...new Set(turma.map((t) => t.c.estrategista_id ?? ""))]
    .map((id) => ({ id, nome: id ? (nomes[id] ?? "Estrategista inativo") : "Sem estrategista", m: metricas(turma.filter((t) => (t.c.estrategista_id ?? "") === id).map((t) => t.l)) }))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  const prontos = turma.filter((t) => t.l.situacao === "pronto").length;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold">Acompanhamento da entrega</h1>
        <nav className="flex items-center gap-3 text-sm">
          <Link href={`/acompanhamento?mes=${andarMes(mes, -1)}`} className="rounded-lg border border-borda px-3 py-1 hover:border-power">
            ← {nomeDoMes(andarMes(mes, -1))}
          </Link>
          <Link href={`/acompanhamento?mes=${andarMes(mes, 1)}`} className="rounded-lg border border-borda px-3 py-1 hover:border-power">
            {nomeDoMes(andarMes(mes, 1))} →
          </Link>
        </nav>
      </div>
      <p className="mt-1 text-sm text-apagado">
        <span className="inline-block font-semibold text-texto first-letter:uppercase">{nomeDoMes(mes)}</span>: clientes cujos{" "}
        {PRAZO_DIAS} dias (contados da compra) vencem neste mês. Os números fecham no último dia do mês.
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Cartao
          titulo="Implementações no prazo"
          valor={geral.clientes ? `${geral.noPrazo} de ${geral.clientes}` : "—"}
          nota={`${pct(geral.noPrazo, geral.clientes)} · meta: 100% concluídas em até ${PRAZO_DIAS} dias`}
          ok={bateu.prazo(geral)}
          vazio={!geral.clientes}
        />
        <Cartao
          titulo="Indicações por cliente"
          valor={media(geral.mediaIndicacoes)}
          nota={`${geral.indicacoes} qualificadas · meta: média de ${META_INDICACOES}`}
          ok={bateu.indicacoes(geral)}
          vazio={!geral.clientes}
        />
        <Cartao
          titulo={`NPS com nota ${NOTA_BOA} ou mais`}
          valor={geral.clientes ? `${geral.npsBom} de ${geral.clientes}` : "—"}
          nota={`${pct(geral.npsBom, geral.clientes)} · ${geral.clientes - geral.npsRespondidos} sem resposta · meta: ${Math.round(META_NPS * 100)}%`}
          ok={bateu.nps(geral)}
          vazio={!geral.clientes}
        />
      </div>

      <div className="mt-8 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Tarefas extras por estrategista</h2>
        <span className="text-sm text-apagado">
          {extrasNoMes} em {nomeDoMes(mes)}
        </span>
      </div>
      <p className="mt-1 text-sm text-apagado">
        O overdelivery: tarefas feitas além das entregas do contrato, registradas na ficha de cada cliente.
      </p>
      <div className="mt-2 overflow-x-auto rounded-xl border border-borda bg-cartao">
        <table className="w-full min-w-[480px] text-sm">
          <thead>
            <tr className="border-b border-borda text-left text-xs text-apagado">
              <th className="px-3 py-2 font-normal">Estrategista</th>
              <th className="px-3 py-2 text-right font-normal">No mês</th>
              <th className="px-3 py-2 text-right font-normal">Clientes no mês</th>
              <th className="px-3 py-2 text-right font-normal">Desde o início</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {extrasPorEstrategista.map((e) => (
              <tr key={e.id || "sem"}>
                <td className="px-3 py-2">{e.nome}</td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{e.mes}</td>
                <td className="px-3 py-2 text-right tabular-nums text-apagado">{e.clientes.size}</td>
                <td className="px-3 py-2 text-right tabular-nums text-apagado">{e.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {turma.length ? (
        <>
          <h2 className="mt-8 text-lg font-semibold">Metas por estrategista</h2>
          <div className="mt-2 overflow-x-auto rounded-xl border border-borda bg-cartao">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-borda text-left text-xs text-apagado">
                  <th className="px-3 py-2 font-normal">Estrategista</th>
                  <th className="px-3 py-2 text-right font-normal">Clientes</th>
                  <th className="px-3 py-2 text-right font-normal">No prazo</th>
                  <th className="px-3 py-2 text-right font-normal">Indicações por cliente</th>
                  <th className="px-3 py-2 text-right font-normal">NPS 8+</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {estrategistas.map((e) => (
                  <tr key={e.id || "sem"}>
                    <td className="px-3 py-2">{e.nome}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{e.m.clientes}</td>
                    <Celula ok={bateu.prazo(e.m)}>{`${e.m.noPrazo} de ${e.m.clientes}`}</Celula>
                    <Celula ok={bateu.indicacoes(e.m)}>{media(e.m.mediaIndicacoes)}</Celula>
                    <Celula ok={bateu.nps(e.m)}>{`${e.m.npsBom} de ${e.m.clientes}`}</Celula>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-xs text-apagado">Em vermelho, o que está abaixo da meta.</p>

          <div className="mt-8 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">Clientes da turma</h2>
            {prontos ? (
              <span className="text-sm text-atencao">
                {prontos} pronto{prontos > 1 ? "s" : ""} para conferir
              </span>
            ) : null}
          </div>
          <ul className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao">
            {turma.map(({ c, l }) => (
              <li key={c.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <Link href={`/clientes/${c.id}`} className="font-medium hover:text-power-claro">
                      {c.nome}
                    </Link>
                    <span className="text-xs text-apagado">
                      {c.estrategista_id ? (nomes[c.estrategista_id] ?? "—") : "Sem estrategista"} · compra em {formatarData(c.inicio)} · prazo{" "}
                      {formatarData(l.fim)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <Prazo l={l} />
                    <span className={l.situacao === "concluido" || c.entregas.feitas === c.entregas.total ? "" : "text-apagado"}>
                      Entregas {c.entregas.feitas}/{c.entregas.total}
                    </span>
                    <span className={l.indicacoesQualificadas >= META_INDICACOES ? "text-ok" : "text-apagado"}>
                      Indicações {l.indicacoesQualificadas}
                      {l.indicacoesRegistradas > l.indicacoesQualificadas ? ` (+${l.indicacoesRegistradas - l.indicacoesQualificadas} sem call)` : ""}
                    </span>
                    <span className={l.nota == null ? "text-apagado" : l.npsBom ? "text-ok" : "text-power-claro"}>
                      {l.nota == null ? "NPS sem resposta" : `NPS ${l.nota}`}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3 sm:justify-end">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs ${
                      l.situacao === "concluido"
                        ? "bg-ok/15 text-ok"
                        : l.situacao === "pronto"
                          ? "bg-atencao/15 text-atencao"
                          : "bg-cartao-2 text-apagado"
                    }`}
                  >
                    {l.situacao === "concluido" ? "Concluído" : l.situacao === "pronto" ? "Pronto para conferir" : "Em andamento"}
                  </span>
                  <MarcarConcluida parceria={c.id} concluida={c.concluida} compacto />
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-8 rounded-xl border border-borda bg-cartao p-6 text-sm text-apagado">
          Nenhum cliente com os {PRAZO_DIAS} dias vencendo em {nomeDoMes(mes)}. Clientes vendidos antes da Central entram
          pelo &quot;+ Adicionar cliente antigo&quot;, em Clientes de parceria.
        </p>
      )}
    </div>
  );
}

function Cartao({ titulo, valor, nota, ok, vazio }: { titulo: string; valor: string; nota: string; ok: boolean; vazio: boolean }) {
  return (
    <div className={`rounded-xl border bg-cartao p-4 ${vazio ? "border-borda" : ok ? "border-ok/50" : "border-power"}`}>
      <p className="text-xs text-apagado">{titulo}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{valor}</p>
      <p className="mt-0.5 text-xs text-apagado">{nota}</p>
      {vazio ? null : <p className={`mt-2 text-xs font-semibold ${ok ? "text-ok" : "text-power-claro"}`}>{ok ? "Meta batida" : "Abaixo da meta"}</p>}
    </div>
  );
}

function Celula({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <td className={`px-3 py-2 text-right tabular-nums ${ok ? "" : "text-power-claro"}`}>{children}</td>;
}

function Prazo({ l }: { l: ReturnType<typeof linhaDoCliente> }) {
  if (l.diasLevados != null)
    return (
      <span className={l.noPrazo ? (l.diasLevados <= PRAZO_IDEAL_DIAS ? "text-ok" : "") : "text-power-claro"}>
        Concluído em {l.diasLevados} dias{l.noPrazo ? "" : " (fora do prazo)"}
      </span>
    );
  if (l.diasFaltando < 0) return <span className="text-power-claro">Contrato venceu há {-l.diasFaltando} dias</span>;
  const meta =
    l.diasParaMeta < 0 ? `passou da meta D${META_INTERNA_DIAS}` : l.diasParaMeta === 0 ? `meta D${META_INTERNA_DIAS} hoje` : `${l.diasParaMeta} para a meta D${META_INTERNA_DIAS}`;
  return (
    <span className={l.diasParaMeta < 0 ? "text-power-claro" : l.diasFaltando <= DIAS_ALERTA ? "text-atencao" : "text-apagado"}>
      {l.diasFaltando === 0 ? "Contrato vence hoje" : `Faltam ${l.diasFaltando} dias`} ({meta})
    </span>
  );
}
