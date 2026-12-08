"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

// Pop-up retangular no meio da tela, com o fundo travado. Fechar (botão, Esc
// ou clique no fundo) volta para o Acompanhamento do jeito que estava, mesmo
// depois de trocar de aba dentro da ficha.
export function JanelaDaFicha({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const caminho = usePathname();
  const busca = useSearchParams().toString();
  const passos = useRef(0);
  const ultima = useRef<string | null>(null);
  const fechando = useRef(false);

  // Cada troca de aba dentro da ficha é um passo a mais no histórico.
  useEffect(() => {
    const atual = `${caminho}?${busca}`;
    if (ultima.current != null && ultima.current !== atual) passos.current++;
    ultima.current = atual;
  }, [caminho, busca]);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = antes;
    };
  }, []);

  function fechar() {
    if (fechando.current) return;
    fechando.current = true;
    if (window.history.length > 1) window.history.go(-(passos.current + 1));
    else router.push("/acompanhamento");
  }

  return (
    <dialog
      ref={ref}
      aria-label="Ficha do cliente"
      onCancel={(e) => {
        e.preventDefault();
        fechar();
      }}
      onClick={(e) => {
        if (e.target === ref.current) fechar();
      }}
      className="fixed inset-0 m-auto h-fit max-h-[90dvh] w-[calc(100%-1rem)] max-w-4xl overflow-y-auto rounded-xl border border-borda bg-fundo p-0 text-texto backdrop:bg-black/70"
    >
      <div className="sticky top-0 z-10 flex justify-end border-b border-borda bg-cartao px-4 py-2">
        <button type="button" onClick={fechar} className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power">
          Fechar
        </button>
      </div>
      <div className="p-4 sm:p-6">{children}</div>
    </dialog>
  );
}
