import { FaixaDeAvisos } from "../clientes/avisos";
import { avisosNaoLidos } from "../clientes/dados";
import Link from "next/link";
import { redirect } from "next/navigation";
import { hoje, formatarData } from "@/lib/datas";
import {
  callsDoDia,
  doCloser,
  fotografia,
  META_CONVERSAO_CLOSER,
  periodoDoPainel,
  PERIODOS_PAINEL,
  porPerfil,
  resumo,
  textoDoResumo,
  totaisPorPerfil,
  type LeadDoPainel,
} from "@/lib/painel-vendas";
import type { Motivo, Toque } from "@/lib/relatorios";
import { obterSessao } from "@/lib/sessao";
import { NOME_STATUS, type StatusLead } from "@/lib/vendas";
import { equipeDeVendas } from "../dados-vendas";
import { LinkInstagram } from "../instagram";
import { BotaoCopiar } from "../interacoes";

// Painel de vendas do admin (Ricardo, 10/12/2026, a partir do painel das
// social sellers da Berry). Do painel de lá só "Calls de hoje" veio da parte
// de cima; o resto segue os quadros de baixo (resumo, funil, perfis, closers).
// Contas em lib/painel-vendas.ts.

const CAMPOS =
  "id, nome, instagram, sdr_id, closer_id, origem, perfil, status, inicio, agendado_em, vendido_em, perdido_em, venda, perda_motivo_id";
const PAGINA = 1000;

// Cor de cada situação no gráfico de rosca (vermelho da logo, tons de cinza e
// o verde do semáforo só para venda).
const COR: Record<StatusLead, string> = {
  aceitou: "rgb(255 255 255 / 0.22)",
  agendado: "#9b0700",
  aguardando: "#e5383b",
  realizada: "rgb(255 255 255 / 0.8)",
  contrato: "rgb(255 255 255 / 0.5)",
  venda: "#22c55e",
  noshow: "#6b6b6b",
  remarcar: "#474747",
  perdido: "#5a1410",
  desistiu: "#2f2f2f",
};

const pct = (v: number | null) => (v === null ? "—" : `${Math.floor(v * 1000 + 1e-6) / 10}%`.replace(".", ","));
const parte = (a: number, b: number) => (b > 0 ? ` (${pct(a / b)})` : "");
const hora = (instante: string | null) =>
  instante
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(instante))
    : "";
const diaCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export default async function PainelDeVendasPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") redirect("/");
  const q = await searchParams;
  const texto = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : undefined);

  const dia = hoje();
  const agora = new Date();
  const { chave, periodo } = periodoDoPainel(texto("periodo"), dia, texto("de"), texto("ate"));

  const lerLeads = async () => {
    const linhas: LeadDoPainel[] = [];
    for (let de = 0; ; de += PAGINA) {
      const { data } = await supabase.from("leads").select(CAMPOS).order("id").range(de, de + PAGINA - 1);
      linhas.push(...((data ?? []) as LeadDoPainel[]));
      if (!data || data.length < PAGINA) return linhas;
    }
  };
  const [leads, { data: dadosMotivos }, { data: dadosToques }, { pessoas, nomes }] = await Promise.all([
    lerLeads(),
    supabase.from("motivos_perda").select("id, texto, sem_call, nao_compareceu"),
    supabase.rpc("resumo_toques", { p_desde: periodo.de }),
    equipeDeVendas(supabase, true),
  ]);
  const motivos = new Map(((dadosMotivos ?? []) as Motivo[]).map((m) => [m.id, m]));
  const toques = (dadosToques ?? []) as Toque[];

  const sdrs = pessoas.filter((p) => p.papel === "sdr");
  const closers = pessoas.filter((p) => p.papel === "closer" && p.ativo !== false);
  const sdr = sdrs.some((p) => p.id === texto("sdr")) ? texto("sdr") : undefined;
  const closer = closers.some((p) => p.id === texto("closer")) ? texto("closer") : undefined;
  const filtro = { sdr, closer };
  const nome = (id: string | null | undefined) => (id ? (nomes[id] ?? "—") : "—");

  // Link que mantém o que já foi escolhido e troca só o pedido.
  const link = (mudar: Record<string, string | undefined>) => {
    const atual: Record<string, string | undefined> = {
      periodo: chave === "personalizado" ? undefined : chave,
      de: chave === "personalizado" ? periodo.de : undefined,
      ate: chave === "personalizado" ? periodo.ate : undefined,
      sdr,
      closer,
      aba: texto("aba"),
    };
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...atual, ...mudar })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/painel-vendas?${s}` : "/painel-vendas";
  };

  const calls = callsDoDia(leads, dia, agora);
  const r = resumo(periodo, leads, toques, motivos, filtro);
  const foto = fotografia(leads, motivos, agora, filtro);
  const perfis = porPerfil(periodo, leads, toques, motivos, filtro);
  const totaisPerfil = totaisPorPerfil(perfis);
  const aba = closers.some((c) => c.id === texto("aba")) ? (texto("aba") as string) : "todos";
  const daAba = doCloser(periodo, leads, motivos, agora, aba === "todos" ? null : aba, { sdr });
  const porCloser = closers
    .filter((c) => !closer || c.id === closer)
    .map((c) => ({ closer: c, d: doCloser(periodo, leads, motivos, agora, c.id, { sdr }) }));

  const textoPeriodo = `${diaCurto(periodo.de)} a ${diaCurto(periodo.ate)}`;
  const textoFiltro = [sdr ? `Seller ${nome(sdr)}` : "", closer ? `Closer ${nome(closer)}` : ""].filter(Boolean).join(" · ");

  // Rosca: fatias em graus para o conic-gradient.
  const rosca = foto.fatias
    .map((f, i) => {
      const ini = foto.fatias.slice(0, i).reduce((s, x) => s + x.parte * 360, 0);
      return `${COR[f.status]} ${ini}deg ${ini + f.parte * 360}deg`;
    })
    .join(", ");

  // Avisos de parceria (venda sem estrategista etc.): o admin começa por aqui.
  const avisos = await avisosNaoLidos(supabase, perfil.id);
  return (
    <div>
      <FaixaDeAvisos avisos={avisos} />
      <h1 className="text-2xl font-semibold">Painel de vendas</h1>
      <p className="mt-1 text-sm text-apagado">
        As calls de hoje e o funil das parcerias: quanto as sellers prospectaram, quantas calls viraram venda e onde cada lead
        está agora.
      </p>

      {/* Calls de hoje: não depende dos filtros. */}
      <section className="mt-6 rounded-xl border border-borda bg-cartao p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Calls de hoje · {diaCurto(dia)}</h2>
          <p className="text-sm text-apagado">
            {calls.length} {calls.length === 1 ? "call" : "calls"}
          </p>
        </div>
        <p className="text-sm text-apagado">Agenda do dia, em horário de Brasília. Muda sozinha a cada dia.</p>
        {calls.length ? (
          <ul className="mt-3 divide-y divide-borda">
            {calls.map(({ lead, status }) => (
              <li key={lead.id} className="flex items-center gap-4 py-3">
                <span className="w-14 shrink-0 text-lg font-semibold tabular-nums text-power-claro">{hora(lead.inicio)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {lead.nome}
                    {lead.instagram ? (
                      <span className="font-normal text-apagado">
                        {" · "}
                        <LinkInstagram valor={lead.instagram} />
                      </span>
                    ) : null}
                  </p>
                  <p className="text-sm text-apagado">
                    Seller {nome(lead.sdr_id)} · Closer {nome(lead.closer_id)}
                  </p>
                </div>
                <SeloStatus status={status} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-apagado">Nenhuma call marcada para hoje.</p>
        )}
      </section>

      {/* Filtros: valem para tudo daqui para baixo. */}
      <form action="/painel-vendas" className="mt-8 flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-apagado">Social seller</span>
          <select name="sdr" defaultValue={sdr ?? ""} className="min-w-44 rounded-lg border border-borda bg-cartao-2 px-3 py-2">
            <option value="">Todas as sellers</option>
            {sdrs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-apagado">Closer</span>
          <select name="closer" defaultValue={closer ?? ""} className="min-w-44 rounded-lg border border-borda bg-cartao-2 px-3 py-2">
            <option value="">Todos os closers</option>
            {closers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-apagado">De</span>
          <input type="date" name="de" defaultValue={periodo.de} className="rounded-lg border border-borda bg-cartao-2 px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-apagado">Até</span>
          <input type="date" name="ate" defaultValue={periodo.ate} className="rounded-lg border border-borda bg-cartao-2 px-3 py-2" />
        </label>
        <button className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125">Ver</button>
        <Link href="/painel-vendas" className="px-2 py-2 text-apagado hover:text-texto">
          Limpar
        </Link>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-apagado">Período:</span>
        {PERIODOS_PAINEL.map((p) => (
          <Link
            key={p.chave}
            href={link({ periodo: p.chave, de: undefined, ate: undefined })}
            className={`rounded-full border px-3 py-1 ${chave === p.chave ? "border-power bg-power/20" : "border-borda hover:border-power"}`}
          >
            {p.rotulo}
          </Link>
        ))}
      </div>

      {/* Resumo geral do período. */}
      <section className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-semibold">Resumo geral</h2>
          <p className="text-sm text-apagado">
            {formatarData(periodo.de)} a {formatarData(periodo.ate)}
            {textoFiltro ? ` · ${textoFiltro}` : ""}
          </p>
        </div>
        <p className="mt-1 text-sm text-apagado">
          O que aconteceu no período. Cada linha é uma contagem separada: não se somam entre si.
        </p>
        <div className="mt-3 rounded-xl border border-borda bg-cartao p-5">
          <div className="flex justify-end">
            <BotaoCopiar
              texto={textoDoResumo(r, textoPeriodo, textoFiltro)}
              className="rounded-lg bg-power px-3 py-1.5 text-sm font-semibold hover:brightness-125"
            >
              Copiar
            </BotaoCopiar>
          </div>
          <dl className="mt-2 grid gap-x-10 sm:grid-cols-2">
            {[
              ["Touch points enviados", r.envios],
              ["Conversões (responderam)", r.conversoes],
              ["Calls agendadas", r.agendamentos],
              ["Calls no período", r.calls],
              ["Calls realizadas", r.realizadas],
              ["Não compareceram", r.naoCompareceram],
              ["Comparecimento", pct(r.comparecimento)],
              ["Em negociação", r.emNegociacao],
              ["Contratos enviados", r.contratos],
              ["Vendas", r.vendas],
              ["Perdidos depois da call", r.perdidosDepoisDaCall],
              ["Conversão (vendas ÷ realizadas)", pct(r.conversao)],
            ].map(([rotulo, valor]) => (
              <div key={rotulo} className="flex items-baseline justify-between border-b border-dashed border-borda py-2.5">
                <dt className="text-apagado">{rotulo}</dt>
                <dd className="text-lg font-semibold tabular-nums">{valor}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Funil agora: fotografia, não depende do período. */}
      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-semibold">Funil agora</h2>
          <p className="text-sm text-apagado">{foto.total} leads na Central</p>
        </div>
        <p className="mt-1 text-sm text-apagado">
          Fotografia de todos os leads neste momento: não muda com o período, só com a seller e o closer escolhidos.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Numero titulo="Próximas calls" valor={foto.cartoes.proximas} />
          <Numero titulo="Aguardando o closer registrar" valor={foto.cartoes.aguardando} />
          <Numero titulo="Em negociação" valor={foto.cartoes.emNegociacao} />
          <Numero titulo="Vendas fechadas" valor={foto.cartoes.vendas} />
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-borda bg-cartao p-5">
            <h3 className="font-semibold">Onde os leads estão agora</h3>
            <p className="text-sm text-apagado">Cada lead conta uma vez, na situação de hoje.</p>
            {foto.total ? (
              <div className="mt-4 flex flex-wrap items-center gap-6">
                <div
                  className="relative size-44 shrink-0 rounded-full"
                  style={{ background: `conic-gradient(${rosca})` }}
                  aria-hidden="true"
                >
                  <div className="absolute inset-7 flex flex-col items-center justify-center rounded-full bg-cartao">
                    <span className="text-xs text-apagado">Total</span>
                    <span className="text-2xl font-semibold tabular-nums">{foto.total}</span>
                  </div>
                </div>
                <ul className="min-w-48 flex-1 space-y-1.5 text-sm">
                  {foto.fatias.map((f) => (
                    <li key={f.status} className="flex items-center gap-2">
                      <span className="size-3 shrink-0 rounded-sm" style={{ background: COR[f.status] }} />
                      <span className="flex-1">{f.nome}</span>
                      <span className="tabular-nums">{f.total}</span>
                      <span className="w-12 text-right tabular-nums text-apagado">{pct(f.parte)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-3 text-sm text-apagado">Nenhum lead ainda.</p>
            )}
          </div>
          <div className="rounded-xl border border-borda bg-cartao p-5">
            <h3 className="font-semibold">Funil acumulado</h3>
            <p className="text-sm text-apagado">Quantos leads já passaram por cada etapa.</p>
            <p className="mt-3 rounded-lg border border-borda bg-cartao-2/40 px-3 py-2 text-sm">
              De {foto.acumulado.leads} leads: <span className="text-ok">{foto.acumulado.vendas} fecharam{parte(foto.acumulado.vendas, foto.acumulado.leads)}</span> ·{" "}
              <span className="text-power-claro">{foto.acumulado.perdidos} perdidos</span>
            </p>
            <Barras
              itens={[
                ["Leads", foto.acumulado.leads],
                ["Call agendada", foto.acumulado.agendadas],
                ["Call realizada", foto.acumulado.realizadas],
                ["Contrato enviado", foto.acumulado.contratos],
                ["Venda fechada", foto.acumulado.vendas],
              ]}
            />
          </div>
        </div>
      </section>

      {/* Por perfil do Instagram. */}
      <section className="mt-10">
        <h2 className="text-xl font-semibold">Por perfil de abordagem</h2>
        <p className="mt-1 text-sm text-apagado">
          De qual perfil do Instagram vieram os leads e quanto cada um converte, no período. Touch points contam pelo perfil
          escolhido na hora do envio; agendamentos, calls e vendas, pelo perfil do lead.
        </p>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-borda bg-cartao p-5">
            <h3 className="font-semibold">Calls agendadas por perfil</h3>
            {totaisPerfil.length ? (
              <Barras itens={totaisPerfil.map((t) => [t.nomePerfil, t.agendamentos])} />
            ) : (
              <p className="mt-3 text-sm text-apagado">Nada no período.</p>
            )}
          </div>
          <div className="rounded-xl border border-borda bg-cartao p-5">
            <h3 className="font-semibold">Conversão por perfil</h3>
            <p className="text-sm text-apagado">Vendas ÷ calls agendadas.</p>
            {totaisPerfil.length ? (
              <ul className="mt-3 space-y-3 text-sm">
                {[...totaisPerfil]
                  .sort((a, b) => (b.agendamentos ? b.vendas / b.agendamentos : 0) - (a.agendamentos ? a.vendas / a.agendamentos : 0))
                  .map((t) => {
                    const c = t.agendamentos ? t.vendas / t.agendamentos : 0;
                    return (
                      <li key={t.perfil}>
                        <div className="flex items-baseline justify-between">
                          <span>{t.nomePerfil}</span>
                          <span className="tabular-nums">
                            <strong>{pct(t.agendamentos ? c : null)}</strong>{" "}
                            <span className="text-apagado">
                              {t.vendas}/{t.agendamentos} fechados
                            </span>
                          </span>
                        </div>
                        <div className="mt-1 h-2 rounded-full bg-cartao-2">
                          <div className="h-2 rounded-full bg-ok" style={{ width: `${Math.min(100, c * 100)}%` }} />
                        </div>
                      </li>
                    );
                  })}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-apagado">Nada no período.</p>
            )}
          </div>
        </div>
        <div className="mt-3 overflow-x-auto rounded-xl border border-borda bg-cartao">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-borda text-left text-xs text-apagado">
                <th className="px-4 py-2.5 font-normal">Perfil</th>
                <th className="px-4 py-2.5 font-normal">Seller</th>
                <th className="px-4 py-2.5 text-right font-normal">Touch points</th>
                <th className="px-4 py-2.5 text-right font-normal">Conversões</th>
                <th className="px-4 py-2.5 text-right font-normal">Calls agendadas</th>
                <th className="px-4 py-2.5 text-right font-normal">Calls realizadas</th>
                <th className="px-4 py-2.5 text-right font-normal">Vendas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {perfis.map((l) => (
                <tr key={`${l.perfil}|${l.sdr}`}>
                  <td className="px-4 py-2.5 font-medium">{l.nomePerfil}</td>
                  <td className="px-4 py-2.5 text-apagado">{nome(l.sdr)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{l.envios}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {l.conversoes}
                    <span className="text-xs text-apagado">{parte(l.conversoes, l.envios)}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {l.agendamentos}
                    <span className="text-xs text-apagado">{parte(l.agendamentos, l.envios)}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{l.realizadas}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-ok">
                    {l.vendas}
                    <span className="text-xs text-apagado">{parte(l.vendas, l.agendamentos)}</span>
                  </td>
                </tr>
              ))}
              {perfis.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-3 text-apagado">
                    Nada no período.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-apagado">
          % de conversões e de calls agendadas sobre os touch points; % de vendas sobre as calls agendadas.
        </p>
      </section>

      {/* Por closer. */}
      <section className="mt-10">
        <h2 className="text-xl font-semibold">Por closer</h2>
        <div className="mt-3 rounded-xl border border-borda bg-cartao p-5">
          <nav className="flex flex-wrap gap-1 rounded-lg border border-borda bg-cartao-2/40 p-1 text-sm" aria-label="Closer">
            {[...closers.map((c) => ({ id: c.id, nome: c.nome })), { id: "todos", nome: "Todos" }].map((c) => (
              <Link
                key={c.id}
                href={link({ aba: c.id === "todos" ? undefined : c.id })}
                scroll={false}
                aria-current={aba === c.id ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 ${aba === c.id ? "bg-power font-semibold" : "text-apagado hover:text-texto"}`}
              >
                {c.nome}
              </Link>
            ))}
          </nav>
          <p className="mt-3 text-sm text-apagado">
            {formatarData(periodo.de)} a {formatarData(periodo.ate)}: vendas e perdas pelo dia em que aconteceram; calls pelo
            dia da call.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-ok/30 bg-ok/5 p-4">
              <p className="text-sm text-apagado">Ganhos</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums text-ok">{daAba.ganhos}</p>
            </div>
            <div className="rounded-xl border border-borda bg-cartao-2/40 p-4">
              <p className="text-sm text-apagado">Em andamento agora</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums">{daAba.andamento}</p>
            </div>
            <div className="rounded-xl border border-power/40 bg-power/5 p-4">
              <p className="text-sm text-apagado">Perdas</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums text-power-claro">{daAba.perdas}</p>
            </div>
          </div>
          <p className="mt-4">
            Conversão: <strong>{pct(daAba.conversao)}</strong>{" "}
            <span className="text-sm text-apagado">
              ({daAba.ganhos} de {daAba.realizadas} calls realizadas) · meta {pct(META_CONVERSAO_CLOSER)}
            </span>
          </p>
          <p className="mt-1 text-sm text-apagado">
            {daAba.realizadas === 0
              ? "Ainda sem call realizada no período."
              : daAba.faltam > 0
                ? `Para bater ${pct(META_CONVERSAO_CLOSER)}, ${aba === "todos" ? "o time" : nome(aba)} precisa fechar mais ${daAba.faltam} ${daAba.faltam === 1 ? "venda" : "vendas"}.`
                : `Meta de ${pct(META_CONVERSAO_CLOSER)} batida no período.`}
          </p>
          <h3 className="mt-5 text-sm text-apagado">Funil do período</h3>
          <Barras itens={daAba.funil.map((e) => [e.etapa, e.total])} />
        </div>

        <h3 className="mt-6 font-semibold">Calls de cada closer no período</h3>
        <p className="text-sm text-apagado">
          Como ler: calls marcadas no período · realizadas · vendas · conversão (vendas ÷ realizadas). Clique no nome para ver os
          leads.
        </p>
        <div className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao">
          {porCloser.map(({ closer: c, d }) => (
            <details key={c.id} className="group">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3">
                <span className="text-apagado transition group-open:rotate-90">›</span>
                <span className="flex-1 font-semibold">{c.nome}</span>
                <span className="text-sm tabular-nums text-apagado">
                  {d.calls} {d.calls === 1 ? "call" : "calls"} · {d.realizadas} {d.realizadas === 1 ? "realizada" : "realizadas"} ·{" "}
                  <span className="text-ok">{d.ganhos} {d.ganhos === 1 ? "venda" : "vendas"}</span> ·{" "}
                  <strong className="text-texto">{pct(d.conversao)}</strong>
                </span>
              </summary>
              {d.lista.length ? (
                <ul className="border-t border-borda px-5 py-2">
                  {d.lista.map(({ lead, status }) => (
                    <li key={lead.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                      <span className="min-w-0 truncate">
                        {lead.instagram ? <LinkInstagram valor={lead.instagram} /> : lead.nome}
                        {lead.instagram ? <span className="text-apagado"> · {lead.nome}</span> : null}
                      </span>
                      <span className="shrink-0 text-xs text-apagado tabular-nums">
                        {lead.inicio ? `${diaCurto(lead.inicio.slice(0, 10))} ` : ""}
                      </span>
                      <SeloStatus status={status} pequeno />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="border-t border-borda px-5 py-3 text-sm text-apagado">Nenhuma call no período.</p>
              )}
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

function Numero({ titulo, valor }: { titulo: string; valor: number }) {
  return (
    <div className="rounded-xl border border-borda bg-cartao p-4">
      <p className="text-sm text-apagado">{titulo}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{valor}</p>
    </div>
  );
}

// Barras horizontais com o número à direita; a maior ocupa a largura toda.
function Barras({ itens }: { itens: [string, number][] }) {
  const maior = Math.max(1, ...itens.map(([, n]) => n));
  return (
    <ul className="mt-3 space-y-3 text-sm">
      {itens.map(([rotulo, n]) => (
        <li key={rotulo}>
          <div className="flex items-baseline justify-between">
            <span>{rotulo}</span>
            <span className="font-semibold tabular-nums">{n}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-cartao-2">
            <div className="h-2 rounded-full bg-power" style={{ width: `${(n / maior) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function SeloStatus({ status, pequeno }: { status: StatusLead; pequeno?: boolean }) {
  const cor =
    status === "venda"
      ? "text-ok"
      : status === "noshow" || status === "perdido"
        ? "text-power-claro"
        : status === "aguardando"
          ? "text-texto"
          : "text-apagado";
  return <span className={`shrink-0 ${pequeno ? "text-xs" : "text-sm"} ${cor}`}>{NOME_STATUS[status]}</span>;
}
