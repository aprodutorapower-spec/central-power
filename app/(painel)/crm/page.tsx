import Link from "next/link";
import { redirect } from "next/navigation";
import { diasDaSemana, segundaDa } from "@/lib/calendario-crm";
import { hoje, somarDias } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import { formatarQuando, linkDoWhatsapp, statusEfetivo } from "@/lib/vendas";
import { CAMPOS_LEAD, diasAtras, equipeDeVendas, type LeadLido } from "../dados-vendas";
import { Calendario } from "./calendario";
import { Quadro, type CondicaoDaVenda, type OfertaDaVenda } from "./quadro";

// Venda fechada e Perdido mostram só o que mudou nos últimos dias, para o
// quadro não crescer para sempre (o relatório da etapa E mostra tudo).
const DIAS_FECHADOS = 30;

export default async function CrmPage({ searchParams }: PageProps<"/crm">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "closer" && perfil?.papel !== "admin") redirect("/");
  const admin = perfil.papel === "admin";
  const params = await searchParams;
  const filtro = admin && typeof params.closer === "string" ? params.closer : "";
  // ?lead=<id> abre a ficha direto, mesmo venda antiga que já saiu do quadro
  // (link "Editar venda" da ficha do cliente de parceria).
  const abrir =
    typeof params.lead === "string" && /^[0-9a-f-]{36}$/.test(params.lead) ? params.lead : "";
  // Visão de calendário (Ricardo, 11/12/2026): a semana escolhida, de segunda a domingo.
  const calendario = params.ver === "calendario";
  const dia = hoje();
  const segunda = segundaDa(typeof params.semana === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.semana) ? params.semana : dia);
  const dias = diasDaSemana(segunda);

  const desde = diasAtras(DIAS_FECHADOS);
  let consulta = supabase
    .from("leads")
    .select(CAMPOS_LEAD)
    .not("status", "in", "(aceitou,desistiu)")
    .order("inicio", { ascending: true });
  consulta = calendario
    ? consulta.gte("inicio", `${segunda}T00:00:00-03:00`).lt("inicio", `${somarDias(segunda, 7)}T00:00:00-03:00`)
    : consulta.or(
        `status.in.(agendado,realizada,contrato,noshow,remarcar),atualizado_em.gte."${desde}"${abrir ? `,id.eq.${abrir}` : ""}`,
      );
  if (filtro) consulta = consulta.eq("closer_id", filtro);
  else if (!admin) consulta = consulta.eq("closer_id", perfil.id);

  const [{ data }, { pessoas, nomes }, { data: ofertas }, { data: pedidos }, { data: motivos }, aceitaram] =
    await Promise.all([
      consulta,
      equipeDeVendas(supabase, admin),
      supabase
        .from("ofertas")
        .select(
          "id, nome, tag, oferta_condicoes(id, nome, entrada, parcelas, valor_parcela, carencia_meses, meio, padrao, mais_fecha, entrada_no_cartao, ativa, ordem)",
        )
        .eq("ativa", true)
        .order("ordem"),
      supabase
        .from("pedidos_condicao")
        .select("id, oferta_id, closer_id, entrada, parcelas, valor_parcela, meio")
        .eq("status", "aprovado_unico"),
      supabase.from("motivos_perda").select("id, texto, sem_call").eq("ativo", true).order("ordem"),
      admin
        ? supabase
            .from("leads")
            .select("id, nome, whatsapp, sdr_id, retomar_em")
            .eq("status", "aceitou")
            .order("retomar_em", { ascending: true, nullsFirst: false })
        : Promise.resolve({ data: null }),
    ]);

  const agora = new Date();
  const leads = ((data ?? []) as LeadLido[]).map((l) => ({
    ...l,
    efetivo: statusEfetivo(l.status, l.inicio, agora),
    quando: formatarQuando(l.inicio),
    sdr: nomes[l.sdr_id] ?? "SDR",
    closer: l.closer_id ? (nomes[l.closer_id] ?? "") : "",
  }));
  const ofertasDaVenda: OfertaDaVenda[] = (ofertas ?? []).map((o) => ({
    id: o.id,
    nome: o.nome,
    condicoes: ((o.oferta_condicoes ?? []) as CondicaoDaVenda[])
      .filter((c) => c.ativa)
      .sort((a, b) => a.ordem - b.ordem),
  }));
  const closers = pessoas.filter((p) => p.papel === "closer");
  // Endereço do CRM mantendo o filtro de closer e a visão.
  const link = (mudar: { ver?: string; semana?: string; closer?: string }) => {
    const q = new URLSearchParams();
    const closer = mudar.closer ?? filtro;
    const ver = mudar.ver ?? (calendario ? "calendario" : "");
    if (closer) q.set("closer", closer);
    if (ver) q.set("ver", ver);
    const semana = mudar.semana ?? segunda;
    if (ver && semana !== segundaDa(dia)) q.set("semana", semana);
    const texto = q.toString();
    return texto ? `/crm?${texto}` : "/crm";
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{admin ? "CRM dos closers" : "Meu CRM"}</h1>
          <Link href="/crm/novo-lead" className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power">
            + Novo lead
          </Link>
          <Link href="/crm/novo-cliente" className="rounded-lg bg-power px-3 py-1.5 text-sm font-semibold hover:brightness-125">
            + Novo cliente
          </Link>
        </div>
        {admin && closers.length ? (
          <nav className="flex flex-wrap gap-2 text-sm">
            <Filtro href={link({ closer: "" })} ativo={!filtro}>
              Todos
            </Filtro>
            {closers.map((c) => (
              <Filtro key={c.id} href={link({ closer: c.id })} ativo={filtro === c.id}>
                {c.nome}
              </Filtro>
            ))}
          </nav>
        ) : null}
      </div>
      <nav aria-label="Visão" className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <Filtro href={link({ ver: "" })} ativo={!calendario}>
          Quadro
        </Filtro>
        <Filtro href={link({ ver: "calendario" })} ativo={calendario}>
          Calendário
        </Filtro>
        {calendario ? (
          <span className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <Link href={link({ semana: somarDias(segunda, -7) })} className="rounded-lg border border-borda px-3 py-1 hover:border-power">
              ← Semana anterior
            </Link>
            {segunda !== segundaDa(dia) ? (
              <Link href={link({ semana: segundaDa(dia) })} className="rounded-lg border border-borda px-3 py-1 hover:border-power">
                Esta semana
              </Link>
            ) : null}
            <Link href={link({ semana: somarDias(segunda, 7) })} className="rounded-lg border border-borda px-3 py-1 hover:border-power">
              Próxima semana →
            </Link>
          </span>
        ) : null}
      </nav>
      <p className="mt-2 text-sm text-apagado">
        {calendario
          ? `Semana de ${dias[0].slice(8)}/${dias[0].slice(5, 7)} a ${dias[6].slice(8)}/${dias[6].slice(5, 7)}, horário de Brasília. Clique na call para abrir a ficha.`
          : `Toque no card para abrir a ficha e mudar o status. No computador, dá para arrastar o card de uma coluna para outra. Venda fechada e Perdido mostram os últimos ${DIAS_FECHADOS} dias.`}
      </p>

      {calendario ? (
        <Calendario
          leads={leads}
          dias={dias}
          hoje={dia}
          ofertas={ofertasDaVenda}
          pedidos={pedidos ?? []}
          motivos={motivos ?? []}
          mostrarCloser={admin && !filtro}
        />
      ) : (
        <Quadro
          leads={leads}
          ofertas={ofertasDaVenda}
          pedidos={pedidos ?? []}
          motivos={motivos ?? []}
          hoje={dia}
          mostrarCloser={admin && !filtro}
          abrir={abrir}
        />
      )}

      {admin ? (
        <section className="mx-auto mt-10 max-w-3xl">
          <h2 className="font-semibold">
            Aceitaram sem agenda{" "}
            <span className="text-sm font-normal text-apagado">{aceitaram.data?.length ?? 0}</span>
          </h2>
          <p className="text-sm text-apagado">Leads com as SDRs, esperando horário. Não entram no quadro.</p>
          {aceitaram.data?.length ? (
            <ul className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao">
              {aceitaram.data.map((l) => (
                <li key={l.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 p-3 text-sm">
                  <span>
                    <span className="font-semibold">{l.nome}</span> ·{" "}
                    <a href={linkDoWhatsapp(l.whatsapp)} target="_blank" rel="noreferrer" className="text-apagado hover:text-texto">
                      {l.whatsapp}
                    </a>
                  </span>
                  <span className="text-apagado">
                    {nomes[l.sdr_id] ?? "SDR"} · {l.retomar_em ? `retomar ${formatarQuando(l.retomar_em)}` : "sem data"}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function Filtro({ href, ativo, children }: { href: string; ativo: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={ativo ? "page" : undefined}
      className={`rounded-full border px-3 py-1 ${ativo ? "border-power bg-cartao-2 font-semibold" : "border-borda text-apagado hover:text-texto"}`}
    >
      {children}
    </Link>
  );
}
