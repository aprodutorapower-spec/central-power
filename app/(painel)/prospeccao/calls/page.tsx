import Link from "next/link";
import { redirect } from "next/navigation";
import { hoje } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import {
  formatarQuando,
  linkDoWhatsapp,
  NOME_STATUS,
  perdidoPorFalta,
  statusEfetivo,
  textoNovaCall,
  voltouParaMarcar,
} from "@/lib/vendas";
import { LinkInstagram } from "../../instagram";
import { BotaoCopiar } from "../../interacoes";
import { CAMPOS_LEAD, diasAtras, equipeDeVendas, type LeadLido } from "../../dados-vendas";
import { tempoRestante } from "@/lib/agenda-closers";
import { AcoesDoAceite, Preparo, SoltarReserva, Transferir } from "./acoes";

const AVISOS: Record<string, string> = {
  agendada: "Call agendada. Ela já aparece no CRM do closer.",
  remarcada: "Call remarcada. Na Google Agenda do closer o horário já mudou também.",
  liberada: "Horário liberado na agenda do closer. O lead está em \"Calls para marcar\" até escolher outro horário.",
  aceite: "Aceite registrado. O lead está em \"Aceitaram sem agenda\".",
  transferido: "Lead transferido. Ele agora aparece nas calls da outra SDR.",
  desistiu: "Marcado como desistiu.",
};
// "Acompanhar" mostra só o que mudou nos últimos dias.
const DIAS_ACOMPANHAR = 30;

export default async function MinhasCallsPage({ searchParams }: PageProps<"/prospeccao/calls">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "sdr") redirect("/");
  const { ok, nova } = await searchParams;

  const desde = diasAtras(DIAS_ACOMPANHAR);
  const [{ pessoas, nomes }, { data }, { data: motivos }, { data: reservas }] = await Promise.all([
    equipeDeVendas(supabase, false),
    supabase
      .from("leads")
      .select(CAMPOS_LEAD)
      .eq("sdr_id", perfil.id)
      .or(`status.in.(aceitou,agendado,noshow,remarcar,perdido),atualizado_em.gte."${desde}"`)
      .order("inicio", { ascending: true, nullsFirst: false }),
    supabase.from("motivos_perda").select("id, texto, ativo, nao_compareceu").order("ordem"),
    supabase
      .from("reservas")
      .select("id, closer_id, inicio, expira_em, nome, whatsapp")
      .eq("sdr_id", perfil.id)
      .eq("status", "ativa")
      .gt("expira_em", diasAtras(0))
      .order("inicio"),
  ]);
  const leads = (data ?? []) as LeadLido[];
  const dia = hoje();
  const agora = new Date();
  const outrasSdrs = pessoas.filter((p) => p.papel === "sdr" && p.id !== perfil.id);

  const motivosDeFalta = new Set((motivos ?? []).filter((m) => m.nao_compareceu).map((m) => m.id));
  const motivosAtivos = (motivos ?? []).filter((m) => m.ativo);
  const paraMarcar = leads.filter((l) => l.status !== "aceitou" && voltouParaMarcar(l, dia, motivosDeFalta));
  // Calls que voltaram porque o closer apagou o evento da agenda Google.
  const remarcar = paraMarcar.filter((l) => l.status === "remarcar").map((l) => l.id);
  const { data: apagadas } = remarcar.length
    ? await supabase
        .from("lead_eventos")
        .select("lead_id, criado_em, detalhe")
        .in("lead_id", remarcar)
        .eq("para_status", "remarcar")
        .order("criado_em", { ascending: false })
    : { data: [] };
  const tiradaDaAgenda = new Set<string>();
  const vistos = new Set<string>();
  for (const e of apagadas ?? []) {
    if (vistos.has(e.lead_id)) continue;
    vistos.add(e.lead_id);
    if ((e.detalhe as { origem?: string } | null)?.origem === "google_apagado") tiradaDaAgenda.add(e.lead_id);
  }
  const aceitaram = leads
    .filter((l) => l.status === "aceitou")
    .sort((a, b) => (a.retomar_em ?? "").localeCompare(b.retomar_em ?? ""));
  const proximas = leads.filter((l) => statusEfetivo(l.status, l.inicio, agora) === "agendado");
  const usados = new Set([...paraMarcar, ...aceitaram, ...proximas].map((l) => l.id));
  const acompanhar = leads
    .filter((l) => !usados.has(l.id) && (l.status !== "perdido" || l.atualizado_em >= desde))
    .sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em));

  const closer = (l: LeadLido) => (l.closer_id ? (nomes[l.closer_id] ?? "closer") : "");

  const callNova = typeof nova === "string" ? leads.find((l) => l.id === nova && l.status === "agendado") : undefined;
  const quadro = callNova
    ? textoNovaCall({ ...callNova, seller: perfil.nome, closer: closer(callNova) || "closer" })
    : null;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Minhas calls</h1>
        <span className="flex flex-wrap gap-2">
          <Link href="/crm/novo-lead" className="rounded-lg border border-borda px-4 py-2 hover:border-power">
            + Novo lead
          </Link>
          <Link href="/crm/novo-cliente" className="rounded-lg border border-borda px-4 py-2 hover:border-power">
            + Novo cliente
          </Link>
          <Link href="/prospeccao/agendar" className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125">
            Agendar call
          </Link>
        </span>
      </div>
      {typeof ok === "string" && AVISOS[ok] ? (
        <p className="mt-4 rounded-lg border border-ok/40 bg-cartao px-3 py-2 text-sm text-ok" role="status">
          {AVISOS[ok]}
        </p>
      ) : null}

      {quadro ? (
        <section className="mt-4 rounded-xl border border-borda bg-cartao p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Copie e mande no grupo</h2>
            <BotaoCopiar texto={quadro} className="rounded-lg bg-power px-3 py-1.5 text-sm font-semibold hover:brightness-125">
              Copiar
            </BotaoCopiar>
          </div>
          <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-borda bg-fundo p-3 font-sans text-sm">{quadro}</pre>
        </section>
      ) : null}

      {reservas?.length ? (
        <Secao titulo="Minhas reservas" vazio="">
          {reservas.map((r) => (
            <li key={r.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div>
                  <p className="font-semibold">{r.nome || "Lead sem nome"}</p>
                  <p className="text-sm text-apagado">
                    {formatarQuando(r.inicio)} com {nomes[r.closer_id] ?? "closer"}
                  </p>
                </div>
                <p className="text-sm text-atencao">{tempoRestante(r.expira_em, agora)}</p>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={`/prospeccao/agendar?reserva=${r.id}`} className="rounded-lg bg-power px-3 py-1.5 text-sm font-semibold hover:brightness-125">
                  Agendar
                </Link>
                <SoltarReserva id={r.id} />
              </div>
            </li>
          ))}
        </Secao>
      ) : null}

      <Secao titulo="Calls para marcar" vazio="Nada voltou para você marcar.">
        {paraMarcar.map((l) => (
          <Linha key={l.id} lead={l} detalhe={
            tiradaDaAgenda.has(l.id)
              ? `${closer(l) || "O closer"} tirou a call de ${formatarQuando(l.inicio)} da agenda dele. Combine um novo horário com o lead.`
              : `${perdidoPorFalta(l, motivosDeFalta) ? NOME_STATUS.noshow : NOME_STATUS[l.status as "noshow"]}${closer(l) ? ` com ${closer(l)}` : ""}`
          }>
            <Link href={`/prospeccao/agendar?lead=${l.id}`} className="rounded-lg bg-power px-3 py-1.5 text-sm font-semibold hover:brightness-125">
              Marcar de novo
            </Link>
            <Transferir lead={l.id} sdrs={outrasSdrs} />
          </Linha>
        ))}
      </Secao>

      <Secao titulo="Aceitaram sem agenda" vazio="Nenhum lead esperando horário.">
        {aceitaram.map((l) => {
          const atrasado = l.retomar_em != null && new Date(l.retomar_em) <= agora;
          return (
            <Linha
              key={l.id}
              lead={l}
              detalhe={l.retomar_em ? `Retomar ${formatarQuando(l.retomar_em)}` : "Sem data para retomar"}
              destaque={atrasado}
            >
              <Link href={`/prospeccao/agendar?lead=${l.id}`} className="rounded-lg bg-power px-3 py-1.5 text-sm font-semibold hover:brightness-125">
                Agendar
              </Link>
              <AcoesDoAceite lead={l.id} motivos={motivosAtivos} hoje={dia} />
              <Transferir lead={l.id} sdrs={outrasSdrs} />
            </Linha>
          );
        })}
      </Secao>

      <Secao titulo="Próximas calls" vazio="Nenhuma call marcada.">
        {proximas.map((l) => (
          <Linha key={l.id} lead={l} detalhe={`${formatarQuando(l.inicio)} com ${closer(l)}`}>
            {l.meet_link ? (
              <a
                href={l.meet_link}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power"
              >
                Link do Meet
              </a>
            ) : null}
            <BotaoCopiar
              texto={textoNovaCall({ ...l, seller: perfil.nome, closer: closer(l) || "closer" })}
              className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power"
            >
              Copiar resumo
            </BotaoCopiar>
            <Link
              href={`/prospeccao/agendar?lead=${l.id}&remarcar=sim`}
              className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power"
            >
              Remarcar
            </Link>
            <Transferir lead={l.id} sdrs={outrasSdrs} />
            <Preparo
              lead={l.id}
              grupoLink={l.grupo_link}
              inicial={{ grupo: Boolean(l.grupo_criado_em), link: Boolean(l.link_enviado_em), confirmada: Boolean(l.confirmada_em) }}
            />
          </Linha>
        ))}
      </Secao>

      <Secao titulo={`Acompanhar (últimos ${DIAS_ACOMPANHAR} dias)`} vazio="Nada por aqui ainda.">
        {acompanhar.map((l) => (
          <Linha
            key={l.id}
            lead={l}
            detalhe={`${NOME_STATUS[statusEfetivo(l.status, l.inicio, agora)]}${
              l.inicio ? ` · call ${formatarQuando(l.inicio)}` : ""
            }${closer(l) ? ` com ${closer(l)}` : ""}${l.sdr_id !== l.sdr_origem_id ? " · recebido" : ""}`}
          >
            {l.status === "agendado" ? (
              <Link
                href={`/prospeccao/agendar?lead=${l.id}&remarcar=sim`}
                className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power"
              >
                Remarcar
              </Link>
            ) : null}
          </Linha>
        ))}
      </Secao>
    </div>
  );
}

function Secao({ titulo, vazio, children }: { titulo: string; vazio: string; children: React.ReactNode[] }) {
  return (
    <section className="mt-8">
      <h2 className="flex items-baseline gap-2 font-semibold">
        {titulo}
        <span className="text-sm font-normal text-apagado">{children.length}</span>
      </h2>
      {children.length ? (
        <ul className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao">{children}</ul>
      ) : (
        <p className="mt-2 text-sm text-apagado">{vazio}</p>
      )}
    </section>
  );
}

function Linha({
  lead,
  detalhe,
  destaque,
  children,
}: {
  lead: LeadLido;
  detalhe: string;
  destaque?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="font-semibold">{lead.nome}</p>
          <p className="text-sm text-apagado">
            <a href={linkDoWhatsapp(lead.whatsapp)} className="hover:text-texto" target="_blank" rel="noreferrer">
              {lead.whatsapp}
            </a>
            {lead.instagram ? (
              <>
                {" · "}
                <LinkInstagram valor={lead.instagram} />
              </>
            ) : null}
          </p>
        </div>
        <p className={`text-sm ${destaque ? "text-atencao" : "text-apagado"}`}>{detalhe}</p>
      </div>
      {children ? <div className="mt-3 flex flex-wrap items-start gap-2">{children}</div> : null}
    </li>
  );
}
