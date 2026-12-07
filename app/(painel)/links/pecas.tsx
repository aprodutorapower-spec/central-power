"use client";

import { useActionState, useState } from "react";
import { excluirLink, salvarLink, type Resultado } from "./actions";

export type Link = {
  id: string;
  produto: string;
  valor: number;
  condicao: string;
  gateway: string;
  url: string;
  ativo: boolean;
};

const VAZIO: Resultado = {};
const CAMPO =
  "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power";
const ROTULO = "mb-1 block text-xs text-apagado";

export function Copiar({ url }: { url: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(url);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 2500);
      }}
      className={`w-28 shrink-0 touch-manipulation rounded-lg px-3 py-1.5 text-sm font-semibold ${
        copiado ? "bg-cartao-2 text-ok" : "bg-power hover:brightness-125"
      }`}
    >
      {copiado ? "✓ Copiado" : "Copiar"}
    </button>
  );
}

export function FormLink({ link, aoFechar }: { link?: Link; aoFechar?: () => void }) {
  const [r, acao, salvando] = useActionState(salvarLink, VAZIO);
  return (
    <form action={acao} className="space-y-3 rounded-lg border border-borda bg-cartao p-4">
      {link ? <input type="hidden" name="id" value={link.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className={ROTULO}>Valor (R$)</span>
          <input name="valor" required inputMode="decimal" defaultValue={link?.valor} placeholder="8.000" className={CAMPO} />
        </label>
        <label>
          <span className={ROTULO}>Condição</span>
          <input name="condicao" defaultValue={link?.condicao} placeholder="Pix ou até 12x com juros" className={CAMPO} />
        </label>
        <label>
          <span className={ROTULO}>Produto</span>
          <input name="produto" defaultValue={link?.produto ?? "Parceria Power"} className={CAMPO} />
        </label>
        <label>
          <span className={ROTULO}>Gateway</span>
          <input name="gateway" defaultValue={link?.gateway ?? "Berry"} className={CAMPO} />
        </label>
      </div>
      <label className="block">
        <span className={ROTULO}>Link do checkout</span>
        <input name="url" required type="url" defaultValue={link?.url} placeholder="https://checkout.berrypay.com.br/…" className={CAMPO} />
      </label>
      {link ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="ativo" value="sim" defaultChecked={link.ativo} className="h-5 w-5 accent-power" />
          Ativo (aparece para as closers)
        </label>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={salvando} className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125 disabled:opacity-50">
          {salvando ? "Salvando…" : link ? "Salvar link" : "Adicionar link"}
        </button>
        {aoFechar ? (
          <button type="button" onClick={aoFechar} className="text-sm text-apagado hover:text-texto">
            Fechar
          </button>
        ) : null}
        {r.erro ? <p className="text-sm text-power-claro" role="alert">{r.erro}</p> : null}
        {r.ok ? <p className="text-sm text-ok" role="status">{r.ok}</p> : null}
      </div>
    </form>
  );
}

export function NovoLink() {
  const [aberto, setAberto] = useState(false);
  if (!aberto)
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125"
      >
        + Novo link
      </button>
    );
  return (
    <div className="basis-full">
      <FormLink aoFechar={() => setAberto(false)} />
    </div>
  );
}

// Editar e excluir ficam numa linha abaixo do link, só para o admin.
export function AcoesDoAdmin({ link }: { link: Link }) {
  const [modo, setModo] = useState<"" | "editar" | "excluir">("");
  const [r, acao, excluindo] = useActionState(excluirLink, VAZIO);

  if (modo === "editar") return <FormLink link={link} aoFechar={() => setModo("")} />;
  if (modo === "excluir")
    return (
      <form action={acao} className="rounded-lg border border-power bg-cartao p-3 text-sm">
        <input type="hidden" name="id" value={link.id} />
        <p>
          Excluir o link de <span className="font-semibold">{link.condicao || "R$ " + link.valor}</span>? Para só
          esconder das closers, use Editar e desmarque “Ativo”.
        </p>
        <div className="mt-2 flex items-center gap-3">
          <button disabled={excluindo} className="rounded-lg bg-power px-3 py-1.5 font-semibold hover:brightness-125 disabled:opacity-60">
            {excluindo ? "Excluindo…" : "Sim, excluir"}
          </button>
          <button type="button" onClick={() => setModo("")} className="text-apagado hover:text-texto">
            Cancelar
          </button>
          {r.erro ? <span className="text-power-claro">{r.erro}</span> : null}
        </div>
      </form>
    );
  return (
    <div className="flex gap-4 text-xs">
      <button type="button" onClick={() => setModo("editar")} className="toque-livre text-apagado hover:text-texto">
        Editar
      </button>
      <button type="button" onClick={() => setModo("excluir")} className="toque-livre text-apagado hover:text-power-claro">
        Excluir
      </button>
    </div>
  );
}
