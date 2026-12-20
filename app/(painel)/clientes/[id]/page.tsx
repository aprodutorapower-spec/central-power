import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { fimDoPrazo, META_INTERNA_DIAS, metaInterna, PRAZO_DIAS } from "@/lib/acompanhamento";
import { diasEntre } from "@/lib/datas";
import { formatarData, hoje as hojeSP } from "@/lib/datas";
import {
  NOME_STATUS_ENTREGA,
  NOME_STATUS_PARCERIA,
  resumirEntregas,
  situacaoDaEntrega,
  textoDoPrazo,
  type StatusEntrega,
} from "@/lib/entregas";
import { janelaDoMes, MESES_DO_RODIZIO } from "@/lib/rodizio";
import { obterSessao } from "@/lib/sessao";
import {
  formatarQuando,
  linkDoWhatsapp,
  nomeDaOrigem,
  PERFIS_ORIGEM,
  reais,
  textoDoEvento,
} from "@/lib/vendas";
import { LinkInstagram } from "../../instagram";
import { BotaoCopiar } from "../../interacoes";
import { CAMPOS_CLIENTE, CAMPOS_INDICACAO, estrategistasAtivos, nomeDoCliente, type ClienteLido, type IndicacaoLida, type PassoLido } from "../dados";
import {
  Anotacoes,
  ApagarExtra,
  CheckDoPasso,
  DefinirApoio,
  NovoContato,
  ObjetivoDoExpert,
  InvalidarIndicacao,
  MarcarConcluida,
  NovaIndicacao,
  LinhaEntrega,
  NovoExtra,
  StatusDaParceria,
  TrocarEstrategista,
} from "../pecas";

type Aba = "entregas" | "linha" | "venda" | "historico";
const ABAS: [Aba, string][] = [
  ["entregas", "Entregas"],
  ["linha", "Linha do tempo"],
  ["venda", "Cliente e venda"],
  ["historico", "Histórico"],
];

const CAMPOS_LEAD_FICHA =
  "id, nome, whatsapp, instagram, email, origem, perfil, observacao, sdr_id, sdr_origem_id, closer_id, inicio, agendado_em, proposta, obs_closer, venda, vendido_em, criado_em";

type LeadFicha = {
  id: string;
  nome: string;
  whatsapp: string;
  instagram: string;
  email: string;
  origem: string;
  perfil: string | null;
  observacao: string;
  sdr_id: string;
  sdr_origem_id: string;
  closer_id: string | null;
  inicio: string | null;
  agendado_em: string | null;
  proposta: number | null;
  obs_closer: string;
  venda: Record<string, unknown> | null;
  vendido_em: string | null;
  criado_em: string;
};

export default async function FichaDoCliente({ params, searchParams }: PageProps<"/clientes/[id]">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin" && perfil?.papel !== "estrategista") redirect("/");
  const admin = perfil.papel === "admin";
  const { id } = await params;
  const busca = await searchParams;
  const aba: Aba = ABAS.some(([a]) => a === busca.aba) ? (busca.aba as Aba) : "entregas";
  const hoje = hojeSP();

  const { data: bruto } = await supabase.from("parcerias").select(CAMPOS_CLIENTE).eq("id", id).maybeSingle();
  if (!bruto) notFound();
  const cliente = bruto as unknown as ClienteLido;

  // Abrir a ficha marca como lidos os avisos desse cliente.
  await supabase.rpc("marcar_notificacoes_lidas", { p_parceria: id });

  const lead_id = cliente.lead_id ?? "00000000-0000-0000-0000-000000000000";
  const [{ data: leadBruto }, { data: pessoas }, { data: rodizioBruto }, { data: eventosLead }, { data: eventosParceria }, estrategistas, { data: indicacoesBrutas }, cabecalhos, { data: passosBrutos }, { data: contatos }, { data: extrasBrutos }, { data: guiasBrutas }, { data: pessoasRodizio }] =
    await Promise.all([
      supabase.from("leads").select(CAMPOS_LEAD_FICHA).eq("id", lead_id).maybeSingle(),
      supabase.rpc("pessoas_da_parceria", { p_parceria: id }),
      supabase.from("rodizio_calls").select("id, mes, estrategista_id, status, dia, marcada_para, realizada_em, gravacao").eq("parceria_id", id).order("mes"),
      supabase.from("lead_eventos").select("id, quem, tipo, de_status, para_status, detalhe, criado_em").eq("lead_id", lead_id),
      supabase.from("parceria_eventos").select("id, quem, tipo, detalhe, criado_em").eq("parceria_id", id),
      admin ? estrategistasAtivos(supabase) : Promise.resolve(null),
      supabase.from("leads").select(CAMPOS_INDICACAO).eq("parceria_indicou_id", id).order("criado_em"),
      headers(),
      supabase.from("parceria_passos").select("id, dia, titulo, quem, tipo, ordem, prazo, feito_em, feito_por").eq("parceria_id", id).order("dia").order("ordem"),
      supabase.from("parceria_contatos").select("id, dia, como, nota, criado_por").eq("parceria_id", id).order("dia", { ascending: false }),
      supabase.from("parceria_extras").select("id, dia, descricao, feito_por").eq("parceria_id", id).order("dia", { ascending: false }).order("criado_em", { ascending: false }),
      supabase.from("playbook_guias").select("dia, url"),
      supabase.rpc("rodizio_pessoas"),
    ]);
  const extras = (extrasBrutos ?? []) as { id: string; dia: string; descricao: string; feito_por: string | null }[];

  const passos = (passosBrutos ?? []) as PassoLido[];
  const guias = new Map(((guiasBrutas ?? []) as { dia: number; url: string }[]).map((g) => [g.dia, g.url]));
  const meta = metaInterna(cliente.inicio);
  const faltamMeta = diasEntre(hoje, meta);
  const diaAtual = diasEntre(cliente.inicio, hoje);
  const indicacoes = (indicacoesBrutas ?? []) as IndicacaoLida[];
  const host = cabecalhos.get("x-forwarded-host") ?? cabecalhos.get("host") ?? "central-power.vercel.app";
  const linkNps = `${host.startsWith("localhost") ? "http" : "https"}://${host}/nps/${cliente.nps_token}`;
  const fim = fimDoPrazo(cliente.inicio);
  const faltam = diasEntre(hoje, fim);
  const lead = leadBruto as LeadFicha | null;
  const gente = (pessoas ?? []) as { id: string; nome: string; papel: string; ativo: boolean }[];
  const nomes: Record<string, string> = Object.fromEntries(gente.map((p) => [p.id, p.nome]));
  const rodizio = (rodizioBruto ?? []) as { id: string; mes: number; estrategista_id: string | null; status: string; dia: string | null; marcada_para: string | null; realizada_em: string | null; gravacao: string | null }[];
  for (const p of (pessoasRodizio ?? []) as { id: string; nome: string }[]) nomes[p.id] ??= p.nome;
  const ativos = estrategistas ?? gente.filter((p) => p.papel === "estrategista" && p.ativo).map(({ id, nome }) => ({ id, nome }));

  const entregas = [...(cliente.parceria_entregas ?? [])].sort((a, b) => a.ordem - b.ordem);
  const resumo = resumirEntregas(entregas, hoje);
  const ativa = cliente.status === "ativa";
  const podeMexer = ativa;
  const nome = lead?.nome ?? nomeDoCliente(cliente);
  const todasFeitas = resumo.total > 0 && resumo.feitas === resumo.total;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/clientes" className="text-sm text-apagado hover:text-texto">
        ← {admin ? "Clientes de parceria" : "Meus clientes"}
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">{nome}</h1>
      <p className="mt-1 text-sm text-apagado">
        Venda em {formatarData(cliente.inicio)} ·{" "}
        {cliente.estrategista_id ? `Titular: ${nomes[cliente.estrategista_id] ?? "—"}` : "Sem estrategista"} ·{" "}
        {cliente.apoio_id ? `Apoio: ${nomes[cliente.apoio_id] ?? "—"}` : "Sem apoio"} ·{" "}
        <span className={ativa ? "" : "text-power-claro"}>{NOME_STATUS_PARCERIA[cliente.status]}</span>
        {cliente.antigo ? " · Cliente antigo" : ""}
      </p>
      <p className="mt-1 text-sm">
        {cliente.concluida_em ? (
          <span className="text-ok">Implementação concluída em {formatarData(cliente.concluida_em.slice(0, 10))}</span>
        ) : (
          <>
            <span className="text-apagado">Hoje é o D{diaAtual} · </span>
            <span className="text-apagado">Meta interna D{META_INTERNA_DIAS}: </span>
            {formatarData(meta)}
            <span className={faltamMeta < 0 ? "text-power-claro" : faltamMeta <= 7 ? "text-atencao" : "text-apagado"}>
              {" "}({faltamMeta < 0 ? `passou há ${-faltamMeta} dia${faltamMeta === -1 ? "" : "s"}` : faltamMeta === 0 ? "hoje" : `faltam ${faltamMeta}`})
            </span>
            <span className="text-apagado"> · Contrato D{PRAZO_DIAS}: </span>
            {formatarData(fim)}
            <span className={faltam < 0 ? "text-power-claro" : "text-apagado"}>
              {" "}({faltam < 0 ? `passou há ${-faltam} dia${faltam === -1 ? "" : "s"}` : faltam === 0 ? "hoje" : `faltam ${faltam}`})
            </span>
          </>
        )}
      </p>
      {cliente.status === "cancelada" ? (
        <p className="mt-3 rounded-xl border border-power p-3 text-sm">
          A venda desse cliente foi desfeita no CRM. O que foi feito fica guardado; se a venda for registrada de novo, a
          parceria reabre sozinha.
        </p>
      ) : null}

      {admin ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-borda bg-cartao p-3">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-14 text-apagado">Titular:</span>
              <TrocarEstrategista parceria={id} atual={cliente.estrategista_id} estrategistas={ativos} />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-14 text-apagado">Apoio:</span>
              <DefinirApoio parceria={id} atual={cliente.apoio_id} titular={cliente.estrategista_id} estrategistas={ativos} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <MarcarConcluida parceria={id} concluida={Boolean(cliente.concluida_em)} />
            {cliente.status !== "cancelada" ? <StatusDaParceria parceria={id} status={cliente.status} /> : null}
          </div>
        </div>
      ) : null}

      <nav className="mt-6 flex gap-x-6 gap-y-2 overflow-x-auto whitespace-nowrap border-b border-borda text-sm" aria-label="Partes da ficha">
        {ABAS.map(([a, rotulo]) => (
          <Link
            key={a}
            href={a === "entregas" ? `/clientes/${id}` : `/clientes/${id}?aba=${a}`}
            aria-current={aba === a ? "page" : undefined}
            className={`border-b-2 px-1 pb-2 ${aba === a ? "border-power" : "border-transparent text-apagado hover:text-texto"}`}
          >
            {rotulo}
          </Link>
        ))}
        <Link href={`/dossies/${id}`} className="border-b-2 border-transparent px-1 pb-2 text-apagado hover:text-texto">
          Dossiê
        </Link>
      </nav>

      {aba === "entregas" ? (
        <div className="mt-6 space-y-8">
          <section>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Entregas</h2>
              <span className="text-sm text-apagado">
                {resumo.feitas} de {resumo.total} feitas
                {resumo.atrasadas ? <span className="text-power-claro"> · {resumo.atrasadas} atrasada{resumo.atrasadas > 1 ? "s" : ""}</span> : null}
              </span>
            </div>
            {entregas.length ? (
              <ol className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao">
                {entregas.map((e, i) => {
                  const situacao = situacaoDaEntrega(e, hoje);
                  const prazo = textoDoPrazo(e, hoje);
                  return (
                    <li key={e.id} className="px-4 py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <span className={`font-medium ${e.status === "feito" ? "text-apagado line-through" : ""}`}>
                          {i + 1}. {e.titulo}
                        </span>
                        <span className="text-xs text-apagado">
                          {e.prazo ? `Prazo ${formatarData(e.prazo)}` : "Sem prazo"}
                          {prazo ? (
                            <span
                              className={
                                situacao === "atrasada"
                                  ? "text-power-claro"
                                  : situacao === "vence_hoje" || situacao === "vence_logo"
                                    ? "text-atencao"
                                    : ""
                              }
                            >
                              {" "}· {prazo}
                            </span>
                          ) : null}
                          {e.status === "feito" && e.feito_em ? ` · feita em ${formatarData(e.feito_em.slice(0, 10))}` : ""}
                        </span>
                      </div>
                      {e.descricao ? <p className="mt-1 text-sm text-apagado">{e.descricao}</p> : null}
                      <LinhaEntrega
                        parceria={id}
                        id={e.id}
                        status={e.status as StatusEntrega}
                        observacao={e.observacao}
                        podeMexer={podeMexer}
                      />
                      {e.atualizado_em ? (
                        <p className="mt-1 text-xs text-apagado">
                          {NOME_STATUS_ENTREGA[e.status as StatusEntrega]} · atualizado por{" "}
                          {e.atualizado_por ? (nomes[e.atualizado_por] ?? "alguém") : "alguém"} em{" "}
                          {formatarQuando(e.atualizado_em)}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="mt-3 text-sm text-apagado">Nenhuma entrega no checklist.</p>
            )}
          </section>

          <section>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Entregas extras</h2>
              {extras.length ? (
                <span className="text-sm text-apagado">
                  {extras.length} {extras.length === 1 ? "tarefa a mais" : "tarefas a mais"}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-apagado">
              Registre cada tarefa feita além das entregas do contrato. A quantidade é o overdelivery da parceria.
            </p>
            {extras.length ? (
              <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
                {extras.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5">
                    <span className="min-w-0">
                      <span className="tabular-nums text-apagado">{formatarData(x.dia)}</span> · {x.descricao}
                      <span className="text-apagado">
                        {x.feito_por ? ` · ${nomes[x.feito_por] ?? "—"}` : ""}
                      </span>
                    </span>
                    {podeMexer ? <ApagarExtra parceria={id} id={x.id} /> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-apagado">Nenhuma tarefa extra registrada.</p>
            )}
            {podeMexer ? (
              <div className="mt-4 rounded-xl border border-borda bg-cartao p-4">
                <NovoExtra parceria={id} hoje={hoje} />
              </div>
            ) : null}
          </section>

          <section>
            <h2 className="text-lg font-semibold">Indicações</h2>
            <p className="mt-1 text-sm text-apagado">
              Peça indicações ao cliente (em geral na reunião de Planejamento do ano). Cada indicação vai para a fila das
              SDRs agendarem a call. Conta para a meta quando é profissional liberal e a call foi agendada.
            </p>
            {indicacoes.length ? (
              <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
                {indicacoes.map((i) => {
                  const conta = i.profissional_liberal && !i.indicacao_invalida && i.agendado_em;
                  return (
                    <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5">
                      <span className={i.indicacao_invalida ? "text-apagado line-through" : ""}>
                        {i.nome} · {i.whatsapp}
                        {i.profissao ? <span className="text-apagado"> · {i.profissao}</span> : null}
                        <span className="block text-xs text-apagado">
                          {i.profissional_liberal ? "Profissional liberal" : "Não é profissional liberal"} ·{" "}
                          {i.agendado_em ? `call agendada em ${formatarData(i.agendado_em.slice(0, 10))}` : "aguardando a SDR agendar"}
                          {i.indicacao_invalida ? " · tirada da conta pelo admin" : ""}
                        </span>
                      </span>
                      <span className="flex items-center gap-3">
                        {conta ? <span className="text-xs text-ok">Conta para a meta</span> : null}
                        {admin ? <InvalidarIndicacao parceria={id} lead={i.id} invalida={i.indicacao_invalida} /> : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-apagado">Nenhuma indicação registrada.</p>
            )}
            {podeMexer ? (
              <div className="mt-4 rounded-xl border border-borda bg-cartao p-4">
                <NovaIndicacao parceria={id} />
              </div>
            ) : null}
          </section>

          <section>
            <h2 className="text-lg font-semibold">Pesquisa de satisfação (NPS)</h2>
            {cliente.nps_respondido_em ? (
              <div className="mt-3 rounded-xl border border-borda bg-cartao p-4 text-sm">
                <p>
                  Nota <span className={`text-xl font-semibold ${(cliente.nps_nota ?? 0) >= 8 ? "text-ok" : "text-power-claro"}`}>{cliente.nps_nota}</span>
                  <span className="text-apagado"> · respondida em {formatarData(cliente.nps_respondido_em.slice(0, 10))}</span>
                </p>
                {cliente.nps_comentario ? <p className="mt-2 whitespace-pre-line text-apagado">“{cliente.nps_comentario}”</p> : null}
              </div>
            ) : todasFeitas || admin ? (
              <div className="mt-3 space-y-2 rounded-xl border border-borda bg-cartao p-4 text-sm">
                <p>
                  Pelo playbook, o NPS é coletado numa call com o expert, a partir do D72. Na call, mande este link e
                  peça que ele responda ali mesmo. É uma pergunta só e a resposta aparece aqui. Quem não responde
                  conta contra a meta, mesmo que a nota fosse baixa.
                </p>
                <p className="break-all text-apagado">{linkNps}</p>
                <BotaoCopiar texto={linkNps} className="rounded-lg border border-borda px-3 py-1.5 hover:border-power">
                  Copiar o link
                </BotaoCopiar>
                {!todasFeitas ? <p className="text-xs text-apagado">O estrategista vê este link quando todas as entregas estiverem feitas.</p> : null}
              </div>
            ) : (
              <p className="mt-3 text-sm text-apagado">O link da pesquisa aparece aqui quando todas as entregas estiverem feitas.</p>
            )}
          </section>

          <section>
            <h2 className="text-lg font-semibold">Anotações sobre o cliente</h2>
            <div className="mt-3">
              <Anotacoes parceria={id} texto={cliente.observacao} podeMexer={podeMexer} />
            </div>
          </section>
        </div>
      ) : null}

      {aba === "linha" ? (
        <div className="mt-6 space-y-8">
          <section>
            <h2 className="text-lg font-semibold">Objetivo do expert</h2>
            <p className="mt-1 text-sm text-apagado">Registrado na call 1: meta de faturamento em 12 meses e o produto de alto valor.</p>
            <div className="mt-3">
              <ObjetivoDoExpert parceria={id} texto={cliente.objetivo} podeMexer={podeMexer} />
            </div>
          </section>

          <section>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Passo a passo do playbook</h2>
              <span className="text-sm text-apagado">
                {passos.filter((p) => p.feito_em).length} de {passos.length} feitos
              </span>
            </div>
            <p className="mt-1 text-sm text-apagado">
              Dias corridos a partir da venda (D0). Calls e conferências vencidas sem check avisam o
              estrategista na manhã seguinte.
            </p>
            <ol className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao">
              {passos.map((p) => {
                const atrasado = !p.feito_em && p.prazo < hoje;
                const hojeOuLogo = !p.feito_em && !atrasado && diasEntre(hoje, p.prazo) <= 2;
                return (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                    <CheckDoPasso parceria={id} id={p.id} feito={Boolean(p.feito_em)} podeMexer={podeMexer} />
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm ${p.feito_em ? "text-apagado line-through" : ""}`}>
                        {p.tipo !== "passo" ? (
                          <span className={`mr-2 rounded px-1.5 py-0.5 text-xs ${p.tipo === "call" ? "bg-power/25" : "bg-cartao-2"}`}>
                            {p.tipo === "call" ? "Call" : "Conferência"}
                          </span>
                        ) : null}
                        {p.titulo}
                      </p>
                      <p className="mt-0.5 text-xs text-apagado">
                        D{p.dia} · {formatarData(p.prazo)}
                        {p.quem ? ` · ${p.quem}` : ""}
                        {p.feito_em ? (
                          ` · feito em ${formatarData(p.feito_em.slice(0, 10))}${p.feito_por ? ` por ${nomes[p.feito_por] ?? "alguém"}` : ""}`
                        ) : atrasado ? (
                          <span className="text-power-claro"> · atrasado</span>
                        ) : hojeOuLogo ? (
                          <span className="text-atencao"> · {p.prazo === hoje ? "hoje" : "nos próximos dias"}</span>
                        ) : null}
                      </p>
                    </div>
                    {guias.get(p.dia) ? (
                      <a
                        href={guias.get(p.dia)}
                        target="_blank"
                        rel="noreferrer"
                        className="toque-livre relative shrink-0 rounded-lg border border-borda px-3 py-1 text-xs after:absolute after:-inset-2 hover:border-power"
                      >
                        Abrir playbook
                      </a>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>

          <section>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Rodízio de calls</h2>
              <Link href="/rodizio" className="text-sm text-apagado hover:text-power-claro">
                Abrir o rodízio
              </Link>
            </div>
            <p className="mt-1 text-sm text-apagado">
              Depois da implementação, do 4º ao 12º mês, o cliente faz call com estrategistas variados. Quem assume marca o
              dia e o horário e, depois, a gravação e o resumo, na tela Rodízio de calls.
            </p>
            <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
              {MESES_DO_RODIZIO.map((m) => {
                const janela = janelaDoMes(cliente.inicio, m);
                const doMes = rodizio.filter((c) => c.mes === m);
                return (
                  <li key={m} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2">
                    <span>
                      Mês {m}{" "}
                      <span className="text-apagado">
                        · {formatarData(janela.de)} a {formatarData(janela.ate)}
                      </span>
                    </span>
                    <span className={`text-right ${doMes.length ? "" : "text-apagado"}`}>
                      {doMes.length
                        ? doMes.map((c) => (
                            <span key={c.id} className="block">
                              {c.estrategista_id ? (nomes[c.estrategista_id] ?? "—") : "—"}
                              {c.status === "feita" ? (
                                <>
                                  <span className="text-ok"> ✓ </span>
                                  <span className="text-apagado">{formatarQuando(c.realizada_em)}</span>
                                  {c.gravacao ? (
                                    <>
                                      {" · "}
                                      <a href={c.gravacao} target="_blank" rel="noreferrer" className="text-power-claro hover:underline">
                                        gravação
                                      </a>
                                    </>
                                  ) : null}
                                </>
                              ) : (
                                <span className="text-apagado">
                                  {" · "}
                                  {c.marcada_para ? `marcada: ${formatarQuando(c.marcada_para)}` : "sem dia e horário"}
                                </span>
                              )}
                            </span>
                          ))
                        : "ninguém ainda"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold">Tentativas de contato</h2>
            <p className="mt-1 text-sm text-apagado">
              Quando o expert some: lembrete no grupo com 2 dias, áudio com dois horários com 4, Ricardo entra com 7 e
              aviso ao Mac com 10. Registre cada tentativa: o histórico protege o prazo.
            </p>
            {(contatos ?? []).length ? (
              <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
                {(contatos ?? []).map((c) => (
                  <li key={c.id} className="px-4 py-2.5">
                    <span className="tabular-nums text-apagado">{formatarData(c.dia)}</span> · {c.como}
                    {c.nota ? ` · ${c.nota}` : ""}
                    <span className="text-apagado"> · {c.criado_por ? (nomes[c.criado_por] ?? "—") : "—"}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-apagado">Nenhuma tentativa registrada.</p>
            )}
            {podeMexer ? (
              <div className="mt-4 rounded-xl border border-borda bg-cartao p-4">
                <NovoContato parceria={id} hoje={hoje} />
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {aba === "venda" ? (
        cliente.antigo ? (
          <div className="mt-6 space-y-8">
            <Bloco titulo="Cliente antigo">
              <Linha rotulo="WhatsApp">
                {cliente.cliente_whatsapp ? (
                  <a href={linkDoWhatsapp(cliente.cliente_whatsapp)} target="_blank" rel="noreferrer" className="underline decoration-power underline-offset-4">
                    {cliente.cliente_whatsapp}
                  </a>
                ) : (
                  "—"
                )}
              </Linha>
              <Linha rotulo="Venda">{formatarData(cliente.inicio)}, antes da Central. Os dados da negociação não estão aqui.</Linha>
            </Bloco>
          </div>
        ) : (
          <AbaVenda lead={lead} nomes={nomes} admin={admin} />
        )
      ) : null}

      {aba === "historico" ? (
        <Historico
          nomes={nomes}
          eventosLead={(eventosLead ?? []) as EventoLead[]}
          eventosParceria={(eventosParceria ?? []) as EventoParceria[]}
        />
      ) : null}
    </div>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 px-4 py-2.5 sm:grid-cols-[12rem_1fr]">
      <dt className="text-sm text-apagado">{rotulo}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-semibold">{titulo}</h2>
      <dl className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao">{children}</dl>
    </section>
  );
}

const texto = (v: unknown) => (v == null || v === "" ? "—" : String(v));

function AbaVenda({ lead, nomes, admin }: { lead: LeadFicha | null; nomes: Record<string, string>; admin: boolean }) {
  if (!lead) return <p className="mt-6 text-sm text-apagado">Não consegui ler os dados da venda.</p>;
  const v = lead.venda ?? {};
  const nome = (id: string | null) => (id ? (nomes[id] ?? "—") : "—");
  const parcelas = Number(v.parcelas ?? 0);
  return (
    <div className="mt-6 space-y-8">
      <Bloco titulo="Contato">
        <Linha rotulo="WhatsApp">
          {lead.whatsapp ? (
            <a href={linkDoWhatsapp(lead.whatsapp)} target="_blank" rel="noreferrer" className="underline decoration-power underline-offset-4">
              {lead.whatsapp}
            </a>
          ) : (
            "—"
          )}
        </Linha>
        <Linha rotulo="Instagram">
          {lead.instagram ? <LinkInstagram valor={lead.instagram} /> : "—"}
        </Linha>
        <Linha rotulo="E-mail">{texto(lead.email)}</Linha>
      </Bloco>

      <Bloco titulo="Como chegou">
        <Linha rotulo="Origem">{nomeDaOrigem(lead.origem)}</Linha>
        <Linha rotulo="Perfil">{texto(PERFIS_ORIGEM.find(([p]) => p === lead.perfil)?.[1] ?? lead.perfil)}</Linha>
        <Linha rotulo="SDR que trouxe">{nome(lead.sdr_origem_id)}</Linha>
        {lead.sdr_id !== lead.sdr_origem_id ? <Linha rotulo="SDR atual">{nome(lead.sdr_id)}</Linha> : null}
        <Linha rotulo="Anotação da SDR">
          <span className="whitespace-pre-line">{texto(lead.observacao)}</span>
        </Linha>
      </Bloco>

      <Bloco titulo="Call">
        <Linha rotulo="Agendada em">{lead.agendado_em ? formatarQuando(lead.agendado_em) : "—"}</Linha>
        <Linha rotulo="Call no dia">{lead.inicio ? formatarQuando(lead.inicio) : "—"}</Linha>
        <Linha rotulo="Closer">{nome(lead.closer_id)}</Linha>
      </Bloco>

      <Bloco titulo="Negociação">
        <Linha rotulo="Fechada em">{lead.vendido_em ? formatarQuando(lead.vendido_em) : "—"}</Linha>
        <Linha rotulo="Oferta">{texto(v.oferta)}</Linha>
        <Linha rotulo="Condição">{texto(v.condicao)}</Linha>
        <Linha rotulo="Entrada">
          {v.entrada != null ? reais(Number(v.entrada)) : "—"}
          {v.entrada_como ? ` (${String(v.entrada_como)})` : ""}
        </Linha>
        <Linha rotulo="Parcelas">
          {parcelas ? `${parcelas}x de ${reais(Number(v.valor_parcela ?? 0))}` : "À vista"}
          {Number(v.carencia_meses ?? 0) ? ` · carência de ${Number(v.carencia_meses)} meses` : ""}
          {v.meio ? ` · ${String(v.meio)}` : ""}
        </Linha>
        <Linha rotulo="1ª parcela">{typeof v.primeira_parcela === "string" ? formatarData(v.primeira_parcela) : "—"}</Linha>
        <Linha rotulo="Total">{v.total != null ? reais(Number(v.total)) : "—"}</Linha>
        {lead.proposta != null ? <Linha rotulo="Proposta na call">{reais(Number(lead.proposta))}</Linha> : null}
        {v.referido ? <Linha rotulo="Indicação">Lead referido</Linha> : null}
        <Linha rotulo="Anotação do closer">
          <span className="whitespace-pre-line">{texto(lead.obs_closer)}</span>
        </Linha>
        {admin ? (
          <Link
            href={`/crm?lead=${lead.id}`}
            className="mt-3 inline-block rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power"
          >
            Editar venda no CRM
          </Link>
        ) : null}
      </Bloco>
    </div>
  );
}

type EventoLead = {
  id: number;
  quem: string | null;
  tipo: string;
  de_status: string | null;
  para_status: string | null;
  detalhe: Record<string, unknown> | null;
  criado_em: string;
};
type EventoParceria = { id: number; quem: string | null; tipo: string; detalhe: Record<string, unknown>; criado_em: string };

function textoDaParceria(e: EventoParceria, nomes: Record<string, string>) {
  const d = e.detalhe ?? {};
  const nome = (v: unknown) => (typeof v === "string" ? (nomes[v] ?? "outro estrategista") : "ninguém");
  switch (e.tipo) {
    case "criada":
      return d.estrategista_id ? `Cliente entregue a ${nome(d.estrategista_id)}` : "Cliente criado sem estrategista ativo";
    case "troca":
      return `Estrategista trocado: ${nome(d.de)} → ${nome(d.para)}`;
    case "entrega":
      return `${String(d.titulo ?? "Entrega")}: ${NOME_STATUS_ENTREGA[d.de as StatusEntrega] ?? d.de} → ${
        NOME_STATUS_ENTREGA[d.para as StatusEntrega] ?? d.para
      }`;
    case "extra":
      return `Tarefa extra: ${String(d.descricao ?? "")}`;
    case "call":
      return `Call mensal registrada (${typeof d.dia === "string" ? formatarData(d.dia) : ""})`;
    case "encerrada":
      return "Parceria encerrada";
    case "ativa":
      return "Parceria reaberta";
    case "cancelada":
      return "Venda desfeita no CRM: parceria cancelada";
    case "reaberta":
      return "Venda registrada de novo: parceria reaberta";
    case "indicacao":
      return `Indicação registrada: ${String(d.nome ?? "")}`;
    case "concluida":
      return "Implementação marcada como concluída";
    case "conclusao_desfeita":
      return "Conclusão da implementação desfeita";
    case "apoio":
      return d.para ? `Apoio: ${nome(d.para)}` : "Apoio retirado";
    case "antigo":
      return `Cliente antigo adicionado para ${nome(d.estrategista_id)}`;
    case "rodizio_assumiu":
      return `Rodízio, mês ${String(d.mes)}: call com ${nome(d.estrategista_id)}`;
    case "rodizio_marcou":
      return `Rodízio, mês ${String(d.mes)}: call de ${nome(d.estrategista_id)} marcada para ${formatarQuando(String(d.quando))}${
        d.antes ? ` (antes: ${formatarQuando(String(d.antes))})` : ""
      }`;
    case "rodizio_feita":
      return `Rodízio, mês ${String(d.mes)}: call de ${nome(d.estrategista_id)} ${d.corrigiu ? "corrigida" : "feita"} em ${formatarQuando(String(d.quando))}${
        d.indicacoes ? " · gerou 2+ indicações" : ""
      } · gravação: ${String(d.gravacao ?? "")}`;
    case "rodizio_tirou":
      return `Rodízio, mês ${String(d.mes)}: ${nome(d.estrategista_id)} saiu da call${d.era_feita ? " (já estava feita)" : ""}`;
    case "juntado":
      return `Cadastro duplicado juntado a este cliente (a cópia estava com ${nome(d.estrategista_duplicado)})`;
    default:
      return e.tipo;
  }
}

function Historico({
  nomes,
  eventosLead,
  eventosParceria,
}: {
  nomes: Record<string, string>;
  eventosLead: EventoLead[];
  eventosParceria: EventoParceria[];
}) {
  const linhas = [
    ...eventosLead.map((e) => ({ chave: `l${e.id}`, quando: e.criado_em, quem: e.quem, texto: textoDoEvento(e, nomes) })),
    ...eventosParceria.map((e) => ({ chave: `p${e.id}`, quando: e.criado_em, quem: e.quem, texto: textoDaParceria(e, nomes) })),
  ].sort((a, b) => b.quando.localeCompare(a.quando));
  if (!linhas.length) return <p className="mt-6 text-sm text-apagado">Nada registrado ainda.</p>;
  return (
    <ul className="mt-6 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
      {linhas.map((l) => (
        <li key={l.chave} className="px-4 py-2.5">
          <span>{l.texto}</span>
          <span className="block text-xs text-apagado">
            {formatarQuando(l.quando)}
            {l.quem ? ` · ${nomes[l.quem] ?? "alguém"}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}
