import { redirect } from "next/navigation";
import { obterSessao } from "@/lib/sessao";
import { ehVendaCheia, formatarQuando, reais, textoDaCondicao, totalDaCondicao } from "@/lib/vendas";
import { equipeDeVendas } from "../dados-vendas";
import {
  DecidirPedido,
  EditarCondicao,
  EditarMotivo,
  EditarOferta,
  PedirCondicao,
} from "./formularios";

const SITUACAO_PEDIDO: Record<string, string> = {
  pendente: "Esperando o admin",
  recusado: "Recusado",
  aprovado_unico: "Aprovado para uma venda (use em Registrar venda)",
  aprovado_fixo: "Aprovado como condição fixa da oferta",
  usado: "Usado numa venda",
};

type Condicao = {
  id: string;
  nome: string;
  entrada: number;
  parcelas: number;
  valor_parcela: number;
  carencia_meses: number;
  meio: string;
  padrao: boolean;
  mais_fecha: boolean;
  entrada_no_cartao: boolean;
  observacao: string;
  pedida_por_closer: boolean;
  ativa: boolean;
  ordem: number;
};

export default async function OfertasPage() {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin" && perfil?.papel !== "closer") redirect("/");
  const admin = perfil.papel === "admin";

  const [{ data: ofertas }, { data: pedidos }, { data: motivos }, { nomes }] = await Promise.all([
    supabase
      .from("ofertas")
      .select("id, nome, tag, entregaveis, ativa, ordem, oferta_condicoes(*)")
      .order("ativa", { ascending: false })
      .order("ordem"),
    supabase
      .from("pedidos_condicao")
      .select("id, oferta_id, closer_id, entrada, parcelas, valor_parcela, meio, motivo, status, criado_em")
      .order("criado_em", { ascending: false })
      .limit(50),
    admin
      ? supabase.from("motivos_perda").select("id, texto, sem_call, ativo").order("ordem")
      : Promise.resolve({ data: null }),
    equipeDeVendas(supabase, admin),
  ]);
  const lista = (ofertas ?? []).filter((o) => admin || o.ativa);
  const nomeDaOferta = Object.fromEntries((ofertas ?? []).map((o) => [o.id, o.nome]));
  const pendentes = (pedidos ?? []).filter((p) => p.status === "pendente");
  const decididos = (pedidos ?? []).filter((p) => p.status !== "pendente");

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">Ofertas</h1>
      <p className="mt-1 text-sm text-apagado">
        Parcelas sempre no PIX ou boleto; cartão só na entrada (até 12x, a Power recebe à vista).
        Venda cheia: contrato a partir de {reais(28000)}.
      </p>

      {admin && pendentes.length ? (
        <section className="mt-6 rounded-xl border border-power/60 bg-cartao p-4">
          <h2 className="font-semibold">Pedidos de condição esperando você</h2>
          <ul className="mt-2 divide-y divide-borda">
            {pendentes.map((p) => (
              <li key={p.id} className="py-3 text-sm">
                <p>
                  <span className="font-semibold">{nomes[p.closer_id] ?? "Closer"}</span> pediu em{" "}
                  {nomeDaOferta[p.oferta_id]}: {textoDaCondicao(p)} · total {reais(totalDaCondicao(p))} · {p.meio}
                </p>
                <p className="mt-1 text-apagado">&quot;{p.motivo}&quot;</p>
                <DecidirPedido pedido={p.id} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!admin ? <PedirCondicao ofertas={lista.map((o) => ({ id: o.id, nome: o.nome }))} /> : null}

      <ul className="mt-6 space-y-4">
        {lista.map((o) => {
          const condicoes = ((o.oferta_condicoes ?? []) as Condicao[])
            .filter((c) => admin || c.ativa)
            .sort((a, b) => Number(b.ativa) - Number(a.ativa) || a.ordem - b.ordem);
          return (
            <li key={o.id} className={`rounded-xl border border-borda bg-cartao p-4 ${o.ativa ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="text-lg font-semibold">{o.nome}</h2>
                {o.tag ? <span className="text-sm text-power-claro">{o.tag}</span> : null}
                {!o.ativa ? <span className="text-sm text-apagado">desativada</span> : null}
              </div>
              <ul className="mt-3 space-y-2">
                {condicoes.map((c) => (
                  <li key={c.id} className={`rounded-lg bg-cartao-2 p-3 text-sm ${c.ativa ? "" : "opacity-60"}`}>
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold">{c.nome}</span>
                      {c.padrao ? <Selo>padrão</Selo> : null}
                      {c.mais_fecha ? <Selo>mais fecha</Selo> : null}
                      {c.pedida_por_closer ? <Selo>pedida por closer</Selo> : null}
                      {!c.ativa ? <Selo>desativada</Selo> : null}
                    </p>
                    <p className="text-apagado">
                      {textoDaCondicao(c)}
                      {c.carencia_meses ? ` · carência de ${c.carencia_meses} meses` : ""} · {c.meio}
                      {c.entrada_no_cartao ? " · entrada pode ir no cartão" : ""}
                    </p>
                    <p>
                      Total {reais(totalDaCondicao(c))}
                      {ehVendaCheia(totalDaCondicao(c)) ? " · venda cheia" : ""}
                      {c.observacao ? ` · ${c.observacao}` : ""}
                    </p>
                    {admin ? <EditarCondicao ofertaId={o.id} condicao={c} /> : null}
                  </li>
                ))}
              </ul>
              {admin ? <EditarCondicao ofertaId={o.id} /> : null}
              {o.entregaveis?.length ? (
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer text-apagado">O que entrega ({o.entregaveis.length})</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {o.entregaveis.map((e: string) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
              {admin ? (
                <EditarOferta
                  oferta={{ id: o.id, nome: o.nome, tag: o.tag, entregaveis: o.entregaveis ?? [], ativa: o.ativa }}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {admin ? <EditarOferta /> : null}

      {decididos.length || (!admin && pendentes.length) ? (
        <section className="mt-10">
          <h2 className="font-semibold">{admin ? "Pedidos decididos" : "Meus pedidos"}</h2>
          <ul className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao">
            {(admin ? decididos : (pedidos ?? [])).map((p) => (
              <li key={p.id} className="p-3 text-sm">
                <p>
                  {admin ? `${nomes[p.closer_id] ?? "Closer"} · ` : ""}
                  {nomeDaOferta[p.oferta_id]}: {textoDaCondicao(p)} · {p.meio}
                </p>
                <p className={p.status === "recusado" ? "text-power-claro" : p.status === "pendente" ? "text-apagado" : "text-ok"}>
                  {SITUACAO_PEDIDO[p.status]} · pedido {formatarQuando(p.criado_em)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {admin ? (
        <section className="mt-10">
          <h2 className="font-semibold">Motivos de perda</h2>
          <p className="text-sm text-apagado">
            O closer escolhe um destes ao marcar Perdido. &quot;Antes da call&quot; não conta como call realizada.
          </p>
          <ul className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao">
            {(motivos ?? []).map((m) => (
              <li key={m.id} className={`p-3 text-sm ${m.ativo ? "" : "opacity-60"}`}>
                <EditarMotivo motivo={m} />
              </li>
            ))}
            <li className="p-3 text-sm">
              <EditarMotivo />
            </li>
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Selo({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-borda px-2 text-xs text-apagado">{children}</span>;
}
