"use client";

import { useActionState, useState } from "react";
import { BotaoEnviar } from "@/app/botao-enviar";
import { responderNps, type RespostaNps } from "./actions";

export function FormularioNps({ token }: { token: string }) {
  const [r, acao] = useActionState(responderNps, {} as RespostaNps);
  const [nota, setNota] = useState<number | null>(null);
  if (r.ok)
    return (
      <p className="mt-8 rounded-xl border border-borda bg-cartao p-6 text-center">
        Obrigado pela resposta! Ela vai direto para o time da Power.
      </p>
    );
  return (
    <form action={acao} className="mt-8 space-y-6">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="nota" value={nota ?? ""} />
      <fieldset>
        <legend className="sr-only">Nota de 0 a 10</legend>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-11">
          {Array.from({ length: 11 }, (_, n) => (
            <button
              key={n}
              type="button"
              aria-pressed={nota === n}
              onClick={() => setNota(n)}
              className={`rounded-lg border py-3 text-lg font-semibold tabular-nums ${
                nota === n ? "border-power bg-power" : "border-borda bg-cartao hover:border-power"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-xs text-apagado">
          <span>0 = não recomendaria</span>
          <span>10 = recomendaria com certeza</span>
        </div>
      </fieldset>
      <label className="block text-sm">
        <span className="text-apagado">Quer contar o motivo da nota? (opcional)</span>
        <textarea
          name="comentario"
          rows={4}
          maxLength={2000}
          className="mt-1 w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 outline-none focus:border-power"
        />
      </label>
      {nota == null ? (
        <p className="text-sm text-apagado">Escolha uma nota para enviar.</p>
      ) : (
        <BotaoEnviar className="w-full rounded-lg bg-power py-3 font-semibold hover:brightness-125">Enviar resposta</BotaoEnviar>
      )}
      {r.erro ? (
        <p className="text-sm text-power-claro" role="alert">
          {r.erro}
        </p>
      ) : null}
    </form>
  );
}
