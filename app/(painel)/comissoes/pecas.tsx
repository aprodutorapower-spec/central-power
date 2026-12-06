"use client";

import { useActionState, useState, useTransition } from "react";
import { fechar, marcarParcela, reabrir, type Resultado } from "./actions";

const VAZIO: Resultado = {};
const CAMPO = "rounded-lg border border-borda bg-cartao-2 px-2 py-1 text-sm outline-none focus:border-power";

function Retorno({ r }: { r: Resultado }) {
  if (r.erro) return <p className="text-sm text-power-claro" role="alert">{r.erro}</p>;
  if (r.ok) return <p className="text-sm text-ok" role="status">{r.ok}</p>;
  return null;
}

export function MarcarParcela({ lead, hoje, paga }: { lead: string; hoje: string; paga: string | null }) {
  const [dia, setDia] = useState(paga ?? hoje);
  const [r, setR] = useState<Resultado>(VAZIO);
  const [indo, ir] = useTransition();
  return (
    <span className="flex flex-wrap items-center gap-2">
      <input type="date" value={dia} max={hoje} onChange={(e) => setDia(e.target.value)} aria-label="Dia em que a 1ª parcela foi paga" className={CAMPO} />
      <button
        type="button"
        disabled={indo || !dia}
        onClick={() => ir(async () => setR(await marcarParcela(lead, dia)))}
        className="rounded-lg border border-borda px-3 py-1 text-sm hover:border-power disabled:opacity-50"
      >
        {paga ? "Mudar data" : "Marcar paga"}
      </button>
      {paga ? (
        <button
          type="button"
          disabled={indo}
          onClick={() => ir(async () => setR(await marcarParcela(lead, null)))}
          className="text-sm text-apagado hover:text-power-claro"
        >
          Desfazer
        </button>
      ) : null}
      <Retorno r={r} />
    </span>
  );
}

export function FecharMes({ mes }: { mes: string }) {
  const [r, setR] = useState<Resultado>(VAZIO);
  const [indo, ir] = useTransition();
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={indo}
        onClick={() => ir(async () => setR(await fechar(mes)))}
        className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125 disabled:opacity-50"
      >
        {indo ? "Fechando…" : "Fechar o mês agora"}
      </button>
      <Retorno r={r} />
    </div>
  );
}

export function ReabrirMes({ mes }: { mes: string }) {
  const [aberto, setAberto] = useState(false);
  const [r, acao, indo] = useActionState(reabrir, VAZIO);
  if (!aberto)
    return (
      <button type="button" onClick={() => setAberto(true)} className="text-sm text-apagado hover:text-power-claro">
        Reabrir o mês
      </button>
    );
  return (
    <form action={acao} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="mes" value={mes} />
      <input name="motivo" required placeholder="Motivo (fica registrado)" aria-label="Motivo" className={`${CAMPO} min-w-64 flex-1`} />
      <button disabled={indo} className="rounded-lg border border-power px-3 py-1 text-sm hover:bg-power/20 disabled:opacity-50">
        Reabrir
      </button>
      <button type="button" onClick={() => setAberto(false)} className="text-sm text-apagado hover:text-texto">
        Cancelar
      </button>
      <Retorno r={r} />
    </form>
  );
}
