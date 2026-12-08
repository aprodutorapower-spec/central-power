import Link from "next/link";
import { redirect } from "next/navigation";
import { hoje } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import { formatarQuando, linkDoWhatsapp, statusEfetivo } from "@/lib/vendas";
import { CAMPOS_LEAD, diasAtras, equipeDeVendas, type LeadLido } from "../dados-vendas";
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

  const desde = diasAtras(DIAS_FECHADOS);
  let consulta = supabase
    .from("leads")
    .select(CAMPOS_LEAD)
    .or(`status.in.(agendado,realizada,contrato,noshow,remarcar),atualizado_em.gte."${desde}"`)
    .not("status", "in", "(aceitou,desistiu)")
    .order("inicio", { ascending: true });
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

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{admin ? "CRM dos closers" : "Meu CRM"}</h1>
        {admin && closers.length ? (
          <nav className="flex flex-wrap gap-2 text-sm">
            <Filtro href="/crm" ativo={!filtro}>
              Todas
            </Filtro>
            {closers.map((c) => (
              <Filtro key={c.id} href={`/crm?closer=${c.id}`} ativo={filtro === c.id}>
                {c.nome}
              </Filtro>
            ))}
          </nav>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-apagado">
        Toque no card para abrir a ficha e mudar o status. No computador, dá para arrastar o card
        de uma coluna para outra. Venda fechada e Perdido mostram os últimos {DIAS_FECHADOS} dias.
      </p>

      <Quadro
        leads={leads}
        ofertas={ofertasDaVenda}
        pedidos={pedidos ?? []}
        motivos={motivos ?? []}
        hoje={hoje()}
        mostrarCloser={admin && !filtro}
      />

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
