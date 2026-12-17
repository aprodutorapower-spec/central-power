"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { SEM_CORRECAO } from "@/lib/instagram";
import {
  ehVendaCheia,
  ENTRADA_COMO,
  numeroBR,
  ORIGENS,
  PERFIS_ORIGEM,
  primeiraParcelaSugerida,
  reais,
  textoDaCondicao,
  totalDaCondicao,
} from "@/lib/vendas";
import { CampoInstagram } from "../../instagram";
import { lancarLead, type Resultado } from "./actions";

type Pessoa = { id: string; nome: string };
type Condicao = {
  id: string;
  nome: string;
  entrada: number;
  parcelas: number;
  valor_parcela: number;
  carencia_meses: number;
  meio: string;
  padrao: boolean;
};
export type OfertaDoForm = { id: string; nome: string; condicoes: Condicao[] };

const CAMPO = "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power";
const ROTULO = "mb-1 block text-sm text-apagado";
const SECAO = "space-y-3 rounded-xl border border-borda bg-cartao p-4";

// Novo lead: vai para uma call ou está em follow-up. Quem já fechou entra pelo
// Novo cliente (Ricardo, 14/12/2026: "lead é só lead mesmo").
const SITUACOES = [
  ["agendado", "Call marcada, ainda vai acontecer"],
  ["realizada", "Call feita, em follow-up"],
  ["contrato", "Contrato enviado, aguardando"],
] as const;

export type Modo = "lead" | "cliente";

export function FormNovoLead(props: {
  modo: Modo;
  papel: "sdr" | "closer" | "admin";
  sdrs: Pessoa[];
  closers: Pessoa[];
  ofertas: OfertaDoForm[];
  hoje: string;
}) {
  // Depois de lançar, o formulário nasce de novo vazio para o próximo lead.
  const [rodada, setRodada] = useState(0);
  return <Formulario key={rodada} {...props} outro={() => setRodada((n) => n + 1)} />;
}

function Formulario({
  modo,
  papel,
  sdrs,
  closers,
  ofertas,
  hoje,
  outro,
}: {
  modo: Modo;
  papel: "sdr" | "closer" | "admin";
  sdrs: Pessoa[];
  closers: Pessoa[];
  ofertas: OfertaDoForm[];
  hoje: string;
  outro: () => void;
}) {
  const cliente = modo === "cliente";
  const [r, acao, enviando] = useActionState(lancarLead, {} as Resultado);
  const [status, setStatus] = useState<string>(cliente ? "venda" : "agendado");
  const [ofertaId, setOfertaId] = useState(ofertas[0]?.id ?? "");
  const oferta = ofertas.find((o) => o.id === ofertaId);
  const padrao = (o?: OfertaDoForm) => {
    const c = o?.condicoes.find((x) => x.padrao) ?? o?.condicoes[0];
    return c ? `c:${c.id}` : "outra";
  };
  const [chave, setChave] = useState(() => padrao(oferta));
  const [diaVenda, setDiaVenda] = useState(hoje);
  const [manual, setManual] = useState({ entrada: "", parcelas: "", valor: "" });
  const venda = status === "venda";
  const futura = status === "agendado";

  const escolhida =
    chave === "outra"
      ? {
          entrada: numeroBR(manual.entrada) ?? 0,
          parcelas: Number.parseInt(manual.parcelas || "0", 10) || 0,
          valor_parcela: numeroBR(manual.valor) ?? 0,
          carencia_meses: 0,
        }
      : oferta?.condicoes.find((c) => `c:${c.id}` === chave);
  const total = escolhida ? totalDaCondicao(escolhida) : 0;
  const sugerida = escolhida
    ? primeiraParcelaSugerida(diaVenda || hoje, Number(escolhida.carencia_meses), Number(escolhida.parcelas))
    : null;

  if (r.ok)
    return (
      <div className="mt-6 space-y-4 rounded-xl border border-borda bg-cartao p-5">
        <p className="text-ok" role="status">
          {r.ok}
        </p>
        <div className="flex flex-wrap gap-3">
          <button onClick={outro} className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125">
            {cliente ? "Cadastrar outro cliente" : "Lançar outro lead"}
          </button>
          {papel !== "sdr" ? (
            <Link href="/crm" className="rounded-lg border border-borda px-4 py-2 hover:border-power">
              Ir para o CRM
            </Link>
          ) : null}
          {papel === "admin" && r.venda ? (
            <Link href="/clientes" className="rounded-lg border border-borda px-4 py-2 hover:border-power">
              Ver clientes de parceria
            </Link>
          ) : null}
        </div>
      </div>
    );

  return (
    <form
      onSubmit={(e) => {
        // Sem limpar: se o banco recusar, nada do que foi digitado se perde.
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        startTransition(() => acao(dados));
      }}
      className="mt-6 space-y-5"
    >
      <section className={SECAO}>
        <h2 className="text-lg font-semibold">Lead</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className={ROTULO}>Nome *</span>
            <input name="nome" required maxLength={120} {...SEM_CORRECAO} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>WhatsApp *</span>
            <input name="whatsapp" required maxLength={30} inputMode="tel" autoComplete="off" className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Instagram</span>
            <CampoInstagram />
          </label>
          <label>
            <span className={ROTULO}>E-mail</span>
            <input name="email" type="email" maxLength={120} {...SEM_CORRECAO} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Como chegou *</span>
            <select name="origem" required defaultValue="" className={CAMPO}>
              <option value="" disabled>
                Escolha…
              </option>
              {ORIGENS.map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={ROTULO}>Perfil do Instagram que abordou</span>
            <select name="perfil" defaultValue="" className={CAMPO}>
              <option value="">Nenhum</option>
              {PERFIS_ORIGEM.map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block">
          <span className={ROTULO}>Observação da SDR (contexto do lead, o que conversaram)</span>
          <textarea name="observacao" rows={3} maxLength={2000} className={CAMPO} />
        </label>
      </section>

      <section className={SECAO}>
        <h2 className="text-lg font-semibold">{cliente ? "Call de venda" : "Call"}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {papel !== "sdr" ? (
            <label>
              <span className={ROTULO}>SDR que trouxe *</span>
              <select name="sdr" required defaultValue="" className={CAMPO}>
                <option value="" disabled>
                  Escolha…
                </option>
                {sdrs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {papel !== "closer" ? (
            <label>
              <span className={ROTULO}>Closer da call *</span>
              <select name="closer" required defaultValue="" className={CAMPO}>
                <option value="" disabled>
                  Escolha…
                </option>
                {closers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label>
            <span className={ROTULO}>Dia da call *</span>
            <input name="dia_call" type="date" required {...(futura ? { min: hoje } : { max: hoje })} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Horário (Brasília) *</span>
            <input name="hora_call" type="time" required className={CAMPO} />
          </label>
        </div>
        {cliente ? (
          <input type="hidden" name="status" value="venda" />
        ) : (
        <fieldset>
          <legend className={ROTULO}>Situação *</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {SITUACOES.map(([valor, rotulo]) => (
              <label
                key={valor}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm ${
                  status === valor ? "border-power" : "border-borda"
                }`}
              >
                <input
                  type="radio"
                  name="status"
                  value={valor}
                  checked={status === valor}
                  onChange={() => setStatus(valor)}
                  className="accent-power"
                />
                {rotulo}
              </label>
            ))}
          </div>
        </fieldset>
        )}
        {futura ? (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="criar_evento" value="sim" className="mt-0.5 h-5 w-5 accent-power" />
            <span>
              Criar o evento com Meet na agenda do Google do closer
              <span className="block text-apagado">
                Deixe desmarcado se a call já está na agenda dele (marcada antes da Central), para não duplicar.
              </span>
            </span>
          </label>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className={ROTULO}>Proposta apresentada (R$)</span>
            <input name="proposta" inputMode="decimal" placeholder="Ex.: 8.000" className={CAMPO} />
          </label>
        </div>
        <label className="block">
          <span className={ROTULO}>Anotações do closer (o que aconteceu na call, objeções, combinados)</span>
          <textarea name="obs_closer" rows={3} maxLength={2000} className={CAMPO} />
        </label>
      </section>

      {venda ? (
        <>
          <section className={SECAO}>
            <h2 className="text-lg font-semibold">Venda</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className={ROTULO}>Dia da venda *</span>
                <input
                  name="dia_venda"
                  type="date"
                  required
                  max={hoje}
                  value={diaVenda}
                  onChange={(e) => setDiaVenda(e.target.value)}
                  className={CAMPO}
                />
              </label>
              <label>
                <span className={ROTULO}>Oferta *</span>
                <select
                  name="oferta"
                  value={ofertaId}
                  onChange={(e) => {
                    setOfertaId(e.target.value);
                    setChave(padrao(ofertas.find((o) => o.id === e.target.value)));
                  }}
                  className={CAMPO}
                >
                  {ofertas.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nome}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <input type="hidden" name="condicao" value={chave} />
            <fieldset>
              <legend className={ROTULO}>Condição *</legend>
              <div className="space-y-2">
                {(oferta?.condicoes ?? []).map((c) => (
                  <label
                    key={c.id}
                    className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${
                      chave === `c:${c.id}` ? "border-power" : "border-borda"
                    }`}
                  >
                    <input
                      type="radio"
                      checked={chave === `c:${c.id}`}
                      onChange={() => setChave(`c:${c.id}`)}
                      className="mt-0.5 accent-power"
                    />
                    <span>
                      <span className="font-semibold">{c.nome}</span>
                      <span className="block text-apagado">
                        {textoDaCondicao(c)} · total {reais(totalDaCondicao(c))}
                        {c.carencia_meses ? ` · carência de ${c.carencia_meses} meses` : ""}
                      </span>
                    </span>
                  </label>
                ))}
                <label
                  className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${
                    chave === "outra" ? "border-power" : "border-borda"
                  }`}
                >
                  <input
                    type="radio"
                    checked={chave === "outra"}
                    onChange={() => setChave("outra")}
                    className="mt-0.5 accent-power"
                  />
                  <span>
                    <span className="font-semibold">Outra condição combinada</span>
                    <span className="block text-apagado">Digite a entrada e as parcelas que foram fechadas.</span>
                  </span>
                </label>
              </div>
            </fieldset>
            {chave === "outra" ? (
              <div className="grid gap-3 sm:grid-cols-4">
                <label>
                  <span className={ROTULO}>Entrada (R$)</span>
                  <input
                    name="entrada"
                    inputMode="decimal"
                    value={manual.entrada}
                    onChange={(e) => setManual({ ...manual, entrada: e.target.value })}
                    className={CAMPO}
                  />
                </label>
                <label>
                  <span className={ROTULO}>Parcelas</span>
                  <input
                    name="parcelas"
                    type="number"
                    min={0}
                    max={60}
                    value={manual.parcelas}
                    onChange={(e) => setManual({ ...manual, parcelas: e.target.value })}
                    className={CAMPO}
                  />
                </label>
                <label>
                  <span className={ROTULO}>Valor da parcela (R$)</span>
                  <input
                    name="valor_parcela"
                    inputMode="decimal"
                    value={manual.valor}
                    onChange={(e) => setManual({ ...manual, valor: e.target.value })}
                    className={CAMPO}
                  />
                </label>
                <label>
                  <span className={ROTULO}>Parcelas no</span>
                  <input name="meio" defaultValue="PIX/boleto" maxLength={40} className={CAMPO} />
                </label>
              </div>
            ) : null}
            {escolhida && total > 0 ? (
              <p className="text-sm">
                Total do contrato: <span className="font-semibold">{reais(total)}</span>
                {ehVendaCheia(total) ? <span className="ml-2 text-power-claro">venda cheia</span> : null}
              </p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              {escolhida && Number(escolhida.entrada) > 0 ? (
                <label>
                  <span className={ROTULO}>Entrada paga no</span>
                  <select name="entrada_como" defaultValue="PIX" className={CAMPO}>
                    {ENTRADA_COMO.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              {escolhida && Number(escolhida.parcelas) > 0 ? (
                <label>
                  <span className={ROTULO}>1ª parcela *</span>
                  <input
                    key={`${chave}-${diaVenda}`}
                    name="primeira_parcela"
                    type="date"
                    required
                    defaultValue={sugerida ?? ""}
                    className={CAMPO}
                  />
                </label>
              ) : null}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="referido" value="sim" className="h-5 w-5 accent-power" />
              Lead referido (indicado por cliente)
            </label>
          </section>

          <section className={SECAO}>
            <h2 className="text-lg font-semibold">Para o estrategista da entrega</h2>
            <p className="text-sm text-apagado">
              Vai direto para a ficha do cliente de parceria, para quem fizer a entrega já começar sabendo.
            </p>
            <label className="block">
              <span className={ROTULO}>Objetivo do expert</span>
              <textarea
                name="objetivo"
                rows={3}
                maxLength={2000}
                placeholder="O que ele quer alcançar com a parceria"
                className={CAMPO}
              />
            </label>
            <label className="block">
              <span className={ROTULO}>Contexto para a entrega</span>
              <textarea
                name="contexto"
                rows={4}
                maxLength={4000}
                placeholder="Nicho, o que já vende, o que foi prometido na call, pontos de atenção"
                className={CAMPO}
              />
            </label>
          </section>
        </>
      ) : null}

      {r.erro ? (
        <p className="text-sm text-power-claro" role="alert">
          {r.erro}
        </p>
      ) : null}
      <button
        disabled={enviando || (venda && (!escolhida || total <= 0))}
        className="w-full rounded-lg bg-power py-3 font-semibold hover:brightness-125 disabled:opacity-50"
      >
        {enviando ? "Salvando…" : venda ? "Registrar venda e criar cliente de parceria" : "Lançar lead"}
      </button>
    </form>
  );
}
