"use client";

import { useActionState } from "react";
import {
  decidirPedido,
  pedirCondicao,
  salvarCondicao,
  salvarMotivo,
  salvarOferta,
  type Resultado,
} from "./actions";

const VAZIO: Resultado = {};
const CAMPO =
  "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power";
const ROTULO = "mb-1 block text-xs text-apagado";
const BOTAO = "rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125 disabled:opacity-50";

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

function Marca({ nome, rotulo, ligado }: { nome: string; rotulo: string; ligado?: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={nome} value="sim" defaultChecked={ligado} className="h-5 w-5 accent-power" />
      {rotulo}
    </label>
  );
}

type Oferta = { id: string; nome: string; tag: string; entregaveis: string[]; ativa: boolean };

export function EditarOferta({ oferta }: { oferta?: Oferta }) {
  const [r, acao, salvando] = useActionState(salvarOferta, VAZIO);
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-sm text-apagado hover:text-texto">
        {oferta ? "Editar oferta" : "+ Nova oferta"}
      </summary>
      <form action={acao} className="mt-2 space-y-3 rounded-lg border border-borda p-3">
        {oferta ? <input type="hidden" name="id" value={oferta.id} /> : null}
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <label>
            <span className={ROTULO}>Nome</span>
            <input name="nome" required defaultValue={oferta?.nome} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Etiqueta</span>
            <input name="tag" defaultValue={oferta?.tag} placeholder="ex.: downsell" className={CAMPO} />
          </label>
        </div>
        <label className="block">
          <span className={ROTULO}>O que entrega (um item por linha)</span>
          <textarea name="entregaveis" rows={5} defaultValue={oferta?.entregaveis.join("\n")} className={CAMPO} />
        </label>
        {oferta ? <Marca nome="ativa" rotulo="Oferta ativa (aparece para o closer)" ligado={oferta.ativa} /> : null}
        <button disabled={salvando} className={BOTAO}>
          {salvando ? "Salvando…" : oferta ? "Salvar oferta" : "Criar oferta"}
        </button>
        <Retorno r={r} />
      </form>
    </details>
  );
}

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
  ativa: boolean;
};

const brl = (n: number | undefined) => (n ? String(n).replace(".", ",") : "");

export function EditarCondicao({ ofertaId, condicao }: { ofertaId: string; condicao?: Condicao }) {
  const [r, acao, salvando] = useActionState(salvarCondicao, VAZIO);
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-sm text-apagado hover:text-texto">
        {condicao ? "Editar condição" : "+ Nova condição"}
      </summary>
      <form action={acao} className="mt-2 space-y-3 rounded-lg border border-borda p-3">
        <input type="hidden" name="oferta_id" value={ofertaId} />
        {condicao ? <input type="hidden" name="id" value={condicao.id} /> : null}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <label className="col-span-2 sm:col-span-1">
            <span className={ROTULO}>Nome</span>
            <input name="nome" required defaultValue={condicao?.nome} placeholder="Entrada + 12x" className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Entrada (R$)</span>
            <input name="entrada" inputMode="decimal" defaultValue={brl(condicao?.entrada)} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Parcelas</span>
            <input name="parcelas" inputMode="numeric" defaultValue={condicao?.parcelas || ""} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Valor da parcela (R$)</span>
            <input name="valor_parcela" inputMode="decimal" defaultValue={brl(condicao?.valor_parcela)} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Carência (meses)</span>
            <input name="carencia" inputMode="numeric" defaultValue={condicao?.carencia_meses || ""} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Meio</span>
            <input name="meio" defaultValue={condicao?.meio ?? "PIX/boleto"} className={CAMPO} />
          </label>
        </div>
        <label className="block">
          <span className={ROTULO}>Observação</span>
          <input name="observacao" defaultValue={condicao?.observacao} className={CAMPO} />
        </label>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Marca nome="padrao" rotulo="Padrão (já vem marcada)" ligado={condicao?.padrao} />
          <Marca nome="mais_fecha" rotulo="Mais fecha" ligado={condicao?.mais_fecha} />
          <Marca nome="entrada_no_cartao" rotulo="Entrada pode ir no cartão" ligado={condicao?.entrada_no_cartao} />
          {condicao ? <Marca nome="ativa" rotulo="Ativa" ligado={condicao.ativa} /> : null}
        </div>
        <button disabled={salvando} className={BOTAO}>
          {salvando ? "Salvando…" : "Salvar condição"}
        </button>
        <Retorno r={r} />
      </form>
    </details>
  );
}

export function DecidirPedido({ pedido }: { pedido: string }) {
  const [r, acao, salvando] = useActionState(decidirPedido, VAZIO);
  return (
    <form action={acao} className="mt-2 flex flex-wrap gap-2">
      <input type="hidden" name="pedido" value={pedido} />
      <button name="decisao" value="aprovado_unico" disabled={salvando} className={BOTAO}>
        Aprovar só para esta venda
      </button>
      <button
        name="decisao"
        value="aprovado_fixo"
        disabled={salvando}
        className="rounded-lg border border-borda px-4 py-2 text-sm hover:border-power disabled:opacity-50"
      >
        Aprovar como fixa
      </button>
      <button
        name="decisao"
        value="recusado"
        disabled={salvando}
        className="rounded-lg px-4 py-2 text-sm text-apagado hover:text-texto disabled:opacity-50"
      >
        Recusar
      </button>
      <div className="basis-full">
        <Retorno r={r} />
      </div>
    </form>
  );
}

export function PedirCondicao({ ofertas }: { ofertas: { id: string; nome: string }[] }) {
  const [r, acao, enviando] = useActionState(pedirCondicao, VAZIO);
  return (
    <details className="mt-6 rounded-xl border border-borda bg-cartao p-4">
      <summary className="cursor-pointer font-semibold">Pedir condição especial</summary>
      <form action={acao} key={r.ok ?? "pedido"} className="mt-3 space-y-3">
        <label className="block">
          <span className={ROTULO}>Oferta</span>
          <select name="oferta" required className={CAMPO}>
            {ofertas.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label>
            <span className={ROTULO}>Entrada (R$)</span>
            <input name="entrada" inputMode="decimal" className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Parcelas</span>
            <input name="parcelas" inputMode="numeric" className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Valor da parcela</span>
            <input name="valor_parcela" inputMode="decimal" className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Meio</span>
            <input name="meio" defaultValue="PIX/boleto" className={CAMPO} />
          </label>
        </div>
        <label className="block">
          <span className={ROTULO}>Motivo (por que o lead precisa dessa condição)</span>
          <textarea name="motivo" required rows={2} className={CAMPO} />
        </label>
        <p className="text-xs text-apagado">
          Condição especial não tem carência: a 1ª parcela é a data que você informar ao registrar a venda.
        </p>
        <button disabled={enviando} className={BOTAO}>
          {enviando ? "Enviando…" : "Enviar pedido"}
        </button>
      </form>
      <div className="mt-2">
        <Retorno r={r} />
      </div>
    </details>
  );
}

type Motivo = { id: string; texto: string; sem_call: boolean; ativo: boolean };

export function EditarMotivo({ motivo }: { motivo?: Motivo }) {
  const [r, acao, salvando] = useActionState(salvarMotivo, VAZIO);
  return (
    <form action={acao} key={motivo ? motivo.id : (r.ok ?? "novo")} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {motivo ? <input type="hidden" name="id" value={motivo.id} /> : null}
      <input
        name="texto"
        required
        defaultValue={motivo?.texto}
        placeholder="Novo motivo"
        aria-label="Motivo"
        className={`${CAMPO} min-w-48 flex-1`}
      />
      <Marca nome="sem_call" rotulo="Antes da call" ligado={motivo?.sem_call} />
      {motivo ? <Marca nome="ativo" rotulo="Ativo" ligado={motivo.ativo} /> : null}
      <button
        disabled={salvando}
        className="rounded-lg border border-borda px-3 py-2 text-sm hover:border-power disabled:opacity-50"
      >
        {salvando ? "…" : motivo ? "Salvar" : "Adicionar"}
      </button>
      <div className="basis-full empty:hidden">
        <Retorno r={r} />
      </div>
    </form>
  );
}
