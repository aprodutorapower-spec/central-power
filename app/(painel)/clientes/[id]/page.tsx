import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatarData, hoje as hojeSP } from "@/lib/datas";
import {
  NOME_STATUS_ENTREGA,
  NOME_STATUS_PARCERIA,
  resumirEntregas,
  situacaoDaEntrega,
  textoDoPrazo,
  type StatusEntrega,
} from "@/lib/entregas";
import { obterSessao } from "@/lib/sessao";
import {
  formatarQuando,
  linkDoWhatsapp,
  nomeDaOrigem,
  PERFIS_ORIGEM,
  reais,
  textoDoEvento,
} from "@/lib/vendas";
import { CAMPOS_CLIENTE, estrategistasAtivos, type ClienteLido } from "../dados";
import {
  Anotacoes,
  ApagarCall,
  LinhaEntrega,
  NovaCall,
  StatusDaParceria,
  TrocarEstrategista,
} from "../pecas";

type Aba = "entregas" | "venda" | "historico";
const ABAS: [Aba, string][] = [
  ["entregas", "Entregas"],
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

  const [{ data: leadBruto }, { data: pessoas }, { data: calls }, { data: eventosLead }, { data: eventosParceria }, estrategistas] =
    await Promise.all([
      supabase.from("leads").select(CAMPOS_LEAD_FICHA).eq("id", cliente.lead_id).maybeSingle(),
      supabase.rpc("pessoas_da_parceria", { p_parceria: id }),
      supabase.from("parceria_calls").select("id, dia, estrategista_id, assunto").eq("parceria_id", id).order("dia", { ascending: false }),
      supabase.from("lead_eventos").select("id, quem, tipo, de_status, para_status, detalhe, criado_em").eq("lead_id", cliente.lead_id),
      supabase.from("parceria_eventos").select("id, quem, tipo, detalhe, criado_em").eq("parceria_id", id),
      admin ? estrategistasAtivos(supabase) : Promise.resolve(null),
    ]);
  const lead = leadBruto as LeadFicha | null;
  const gente = (pessoas ?? []) as { id: string; nome: string; papel: string; ativo: boolean }[];
  const nomes: Record<string, string> = Object.fromEntries(gente.map((p) => [p.id, p.nome]));
  const ativos = estrategistas ?? gente.filter((p) => p.papel === "estrategista" && p.ativo).map(({ id, nome }) => ({ id, nome }));

  const entregas = [...(cliente.parceria_entregas ?? [])].sort((a, b) => a.ordem - b.ordem);
  const resumo = resumirEntregas(entregas, hoje);
  const ativa = cliente.status === "ativa";
  const podeMexer = ativa;
  const nome = lead?.nome ?? cliente.leads?.nome ?? "Cliente";

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/clientes" className="text-sm text-apagado hover:text-texto">
        ← {admin ? "Clientes de parceria" : "Meus clientes"}
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">{nome}</h1>
      <p className="mt-1 text-sm text-apagado">
        Venda em {formatarData(cliente.inicio)} ·{" "}
        {cliente.estrategista_id ? `Estrategista: ${nomes[cliente.estrategista_id] ?? "—"}` : "Sem estrategista"} ·{" "}
        <span className={ativa ? "" : "text-power-claro"}>{NOME_STATUS_PARCERIA[cliente.status]}</span>
      </p>
      {cliente.status === "cancelada" ? (
        <p className="mt-3 rounded-xl border border-power p-3 text-sm">
          A venda desse cliente foi desfeita no CRM. O que foi feito fica guardado; se a venda for registrada de novo, a
          parceria reabre sozinha.
        </p>
      ) : null}

      {admin ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-borda bg-cartao p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-apagado">Quem cuida:</span>
            <TrocarEstrategista parceria={id} atual={cliente.estrategista_id} estrategistas={ativos} />
          </div>
          {cliente.status !== "cancelada" ? <StatusDaParceria parceria={id} status={cliente.status} /> : null}
        </div>
      ) : null}

      <nav className="mt-6 flex gap-6 border-b border-borda text-sm" aria-label="Partes da ficha">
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
            <h2 className="text-lg font-semibold">Calls mensais</h2>
            <p className="mt-1 text-sm text-apagado">
              O expert pode pedir uma call por mês para ver conteúdos, produto e o que precisar, com diferentes
              estrategistas. Registre aqui cada call feita.
            </p>
            {(calls ?? []).length ? (
              <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
                {(calls ?? []).map((c) => (
                  <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5">
                    <span>
                      <span className="tabular-nums text-apagado">{formatarData(c.dia)}</span> · {c.assunto}
                      <span className="text-apagado"> · {c.estrategista_id ? (nomes[c.estrategista_id] ?? "—") : "—"}</span>
                    </span>
                    {podeMexer ? <ApagarCall parceria={id} id={c.id} /> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-apagado">Nenhuma call registrada.</p>
            )}
            {podeMexer ? (
              <div className="mt-4 rounded-xl border border-borda bg-cartao p-4">
                <NovaCall parceria={id} hoje={hoje} eu={perfil.id} estrategistas={ativos} />
              </div>
            ) : null}
          </section>

          <section>
            <h2 className="text-lg font-semibold">Anotações sobre o cliente</h2>
            <div className="mt-3">
              <Anotacoes parceria={id} texto={cliente.observacao} podeMexer={podeMexer} />
            </div>
          </section>
        </div>
      ) : null}

      {aba === "venda" ? <AbaVenda lead={lead} nomes={nomes} /> : null}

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

function AbaVenda({ lead, nomes }: { lead: LeadFicha | null; nomes: Record<string, string> }) {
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
          {lead.instagram ? (
            <a
              href={`https://instagram.com/${lead.instagram.replace(/^@/, "")}`}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-power underline-offset-4"
            >
              @{lead.instagram.replace(/^@/, "")}
            </a>
          ) : (
            "—"
          )}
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
        <Linha rotulo="Anotação da closer">
          <span className="whitespace-pre-line">{texto(lead.obs_closer)}</span>
        </Linha>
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
