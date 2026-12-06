"use client";

import { useActionState } from "react";
import type { Regras } from "@/lib/comissoes";
import { salvarRegras, type Resultado } from "../actions";

const VAZIO: Resultado = {};
const CAMPO = "w-24 rounded-lg border border-borda bg-cartao-2 px-2 py-1 text-right text-sm outline-none focus:border-power";
const p = (v: number) => String(Math.round(v * 10000) / 100);

function Campo({ nome, rotulo, valor, sufixo }: { nome: string; rotulo: string; valor: string; sufixo: string }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span>{rotulo}</span>
      <span className="flex items-center gap-1">
        {sufixo === "R$" ? <span className="text-apagado">R$</span> : null}
        <input name={nome} defaultValue={valor} inputMode="decimal" required className={CAMPO} />
        {sufixo !== "R$" ? <span className="w-8 text-apagado">{sufixo}</span> : null}
      </span>
    </label>
  );
}

export function FormRegras({ regras: r }: { regras: Regras }) {
  const [res, acao, indo] = useActionState(salvarRegras, VAZIO);
  return (
    <form action={acao} className="mt-6 space-y-6">
      <section className="rounded-xl border border-borda bg-cartao p-4">
        <h2 className="font-semibold">Closer: % sobre a entrada, pela conversão do mês</h2>
        <Campo nome="faixa0_pct" rotulo="Abaixo da 2ª faixa" valor={p(r.faixas[0].percentual)} sufixo="%" />
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex flex-wrap items-center justify-between gap-2 border-t border-borda py-1">
            <Campo nome={`faixa${i}_de`} rotulo={`Faixa ${i + 1}: conversão a partir de`} valor={p(r.faixas[i]?.aPartirDe ?? 0)} sufixo="%" />
            <Campo nome={`faixa${i}_pct`} rotulo="paga" valor={p(r.faixas[i]?.percentual ?? 0)} sufixo="%" />
          </div>
        ))}
        <div className="border-t border-borda pt-1">
          <Campo nome="minimoCalls" rotulo="Mínimo de calls realizadas para sair da 1ª faixa" valor={String(r.minimoCalls)} sufixo="calls" />
          <Campo nome="cheiasParaTopo" rotulo="Vendas cheias para chegar à última faixa" valor={p(r.cheiasParaTopo)} sufixo="%" />
          <Campo nome="percentualReferido" rotulo="Lead referido" valor={p(r.percentualReferido)} sufixo="%" />
        </div>
      </section>
      <section className="rounded-xl border border-borda bg-cartao p-4">
        <h2 className="font-semibold">SDR</h2>
        <Campo nome="sdrPorVenda" rotulo="Por venda (1ª parcela paga)" valor={String(r.sdrPorVenda)} sufixo="R$" />
        <Campo nome="sdrPorVendaIndicacao" rotulo="Por venda de lead de Indicação" valor={String(r.sdrPorVendaIndicacao)} sufixo="R$" />
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-wrap items-center justify-between gap-2 border-t border-borda py-1">
            <Campo nome={`ag${i}_min`} rotulo={`Bônus ${i + 1}: agendados na semana, a partir de`} valor={String(r.bonusAgendados[i]?.minimo ?? 0)} sufixo="" />
            <Campo nome={`ag${i}_valor`} rotulo="paga" valor={String(r.bonusAgendados[i]?.valor ?? 0)} sufixo="R$" />
          </div>
        ))}
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-wrap items-center justify-between gap-2 border-t border-borda py-1">
            <Campo nome={`comp${i}_min`} rotulo={`Comparecimento da semana a partir de`} valor={p(r.bonusComparecimento[i]?.minimo ?? 0)} sufixo="%" />
            <Campo nome={`comp${i}_valor`} rotulo="soma" valor={String(r.bonusComparecimento[i]?.valor ?? 0)} sufixo="R$" />
          </div>
        ))}
        <div className="border-t border-borda pt-1">
          <Campo nome="comparecimentoQueZera" rotulo="Comparecimento abaixo disso zera o bônus da semana" valor={p(r.comparecimentoQueZera)} sufixo="%" />
        </div>
        <p className="mt-2 text-xs text-apagado">Bônus de agendados: vale o nível mais alto. Bônus de comparecimento: os dois somam.</p>
      </section>
      <button disabled={indo} className="w-full rounded-lg bg-power py-3 font-semibold hover:brightness-125 disabled:opacity-50">
        {indo ? "Salvando…" : "Salvar regras para o mês que vem"}
      </button>
      {res.erro ? <p className="text-sm text-power-claro" role="alert">{res.erro}</p> : null}
      {res.ok ? <p className="text-sm text-ok" role="status">{res.ok}</p> : null}
    </form>
  );
}
