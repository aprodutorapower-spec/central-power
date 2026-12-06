"use client";

import { useActionState, useState, useTransition } from "react";
import { somarDias } from "@/lib/datas";
import { apagarAusencia, registrarAusencia, remanejar, type Resultado } from "./actions";

const VAZIO: Resultado = {};
const CAMPO =
  "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power";

function Retorno({ r }: { r: Resultado }) {
  if (r.erro)
    return (
      <p className="text-sm text-power-claro" role="alert">
        {r.erro}
      </p>
    );
  if (r.ok)
    return (
      <p className="text-sm text-ok" role="status">
        {r.ok}
      </p>
    );
  return null;
}

export function NovaAusencia({ closers, hoje }: { closers: { id: string; nome: string }[]; hoje: string }) {
  const [r, acao, enviando] = useActionState(registrarAusencia, VAZIO);
  return (
    <form action={acao} className="mt-3 space-y-3 rounded-xl border border-borda bg-cartao p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block text-apagado">Closer</span>
          <select name="closer" required defaultValue="" className={CAMPO}>
            <option value="" disabled>
              Escolha
            </option>
            {closers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-[1.4fr_1fr] gap-2 text-sm">
          <label>
            <span className="mb-1 block text-apagado">De</span>
            <input name="de_dia" type="date" required min={hoje} defaultValue={somarDias(hoje, 1)} className={CAMPO} />
          </label>
          <label>
            <span className="mb-1 block text-apagado">às</span>
            <input name="de_hora" type="time" defaultValue="00:00" className={CAMPO} />
          </label>
        </div>
        <div className="grid grid-cols-[1.4fr_1fr] gap-2 text-sm">
          <label>
            <span className="mb-1 block text-apagado">Até</span>
            <input name="ate_dia" type="date" required min={hoje} defaultValue={somarDias(hoje, 1)} className={CAMPO} />
          </label>
          <label>
            <span className="mb-1 block text-apagado">às</span>
            <input name="ate_hora" type="time" defaultValue="23:59" className={CAMPO} />
          </label>
        </div>
      </div>
      <input name="motivo" placeholder="Motivo (opcional)" aria-label="Motivo" className={CAMPO} />
      <button disabled={enviando} className="rounded-lg bg-power px-4 py-2 text-sm font-semibold disabled:opacity-50">
        {enviando ? "Salvando…" : "Marcar ausência"}
      </button>
      <Retorno r={r} />
    </form>
  );
}

export function ApagarAusencia({ id }: { id: string }) {
  const [r, setR] = useState<Resultado>(VAZIO);
  const [apagando, apagar] = useTransition();
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        disabled={apagando}
        onClick={() => apagar(async () => setR(await apagarAusencia(id)))}
        className="text-apagado hover:text-power-claro disabled:opacity-50"
      >
        Apagar
      </button>
      {r.erro ? <Retorno r={r} /> : null}
    </span>
  );
}

export function Remanejar({ closer }: { closer: string }) {
  const [r, setR] = useState<Resultado>(VAZIO);
  const [indo, ir] = useTransition();
  return (
    <div className="mt-3 space-y-2">
      <button
        type="button"
        disabled={indo}
        onClick={() => ir(async () => setR(await remanejar(closer)))}
        className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125 disabled:opacity-50"
      >
        {indo ? "Remanejando…" : "Remanejar"}
      </button>
      <Retorno r={r} />
    </div>
  );
}
