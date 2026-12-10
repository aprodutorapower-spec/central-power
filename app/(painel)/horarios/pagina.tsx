"use client";

import { useState, useTransition } from "react";
import { salvarPagina, type Resultado } from "./actions";

// Link da página de agendamento do Google do closer. Campo controlado e envio
// por clique: com <form action> o React limparia o campo depois de salvar.
export function PaginaDeAgendamento({ closer, link, propria }: { closer: string; link: string; propria: boolean }) {
  const [valor, setValor] = useState(link);
  const [r, setR] = useState<Resultado>({});
  const [indo, ir] = useTransition();
  return (
    <div className="mt-3">
      <label className="block text-sm">
        <span className="text-apagado">
          Link da página de agendamento do Google {propria ? "que você manda" : "que ele manda"} para o lead escolher o horário
        </span>
        <div className="mt-1 flex flex-wrap gap-2">
          <input
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            placeholder="https://calendar.app.google/…"
            className="min-w-0 flex-1 rounded-lg border border-borda bg-cartao-2 px-3 py-2"
          />
          <button
            type="button"
            disabled={indo}
            onClick={() => ir(async () => setR(await salvarPagina(closer, valor)))}
            className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125 disabled:opacity-50"
          >
            {indo ? "Salvando…" : "Salvar link"}
          </button>
        </div>
      </label>
      {r.erro ? <p className="mt-2 text-sm text-power-claro">{r.erro}</p> : null}
      {r.ok ? <p className="mt-2 text-sm text-ok">{r.ok}</p> : null}
    </div>
  );
}
