"use client";

import { useEffect } from "react";

/** Abre a janela de impressão sozinha; lá a pessoa escolhe "Salvar como PDF". */
export function Imprimir() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-neutral-300 bg-neutral-50 p-3 text-sm print:hidden">
      <span>Na janela de impressão, escolha &quot;Salvar como PDF&quot; no destino.</span>
      <button type="button" onClick={() => window.print()} className="rounded-md bg-[#9B0700] px-3 py-1.5 font-semibold text-white">
        Salvar PDF
      </button>
    </div>
  );
}
