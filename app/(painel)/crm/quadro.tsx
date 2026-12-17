"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { diaDe } from "@/lib/datas";
import { SEM_CORRECAO } from "@/lib/instagram";
import {
  COLUNAS_CRM,
  ehVendaCheia,
  ENTRADA_COMO,
  FOLLOWUPS,
  formatarQuando,
  linkDoWhatsapp,
  nomeDaOrigem,
  NOME_STATUS,
  primeiraParcelaSugerida,
  reais,
  STATUS_DA_CLOSER,
  textoDaCondicao,
  totalDaCondicao,
  type StatusLead,
} from "@/lib/vendas";
import type { LeadLido } from "../dados-vendas";
import { CampoInstagram, LinkInstagram } from "../instagram";
import {
  editarVenda,
  historicoDoLead,
  horariosParaRemarcar,
  marcarPerdido,
  mudarStatus,
  registrarVenda,
  remarcarPeloCloser,
  salvarFicha,
  type LinhaDoHistorico,
  type Resultado,
} from "./actions";

export type CondicaoDaVenda = {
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
  ativa: boolean;
  ordem: number;
};
export type OfertaDaVenda = { id: string; nome: string; condicoes: CondicaoDaVenda[] };
export type Pedido = {
  id: string;
  oferta_id: string;
  closer_id: string;
  entrada: number;
  parcelas: number;
  valor_parcela: number;
  meio: string;
};
export type Motivo = { id: string; texto: string; sem_call: boolean };
export type LeadDoQuadro = LeadLido & { efetivo: StatusLead; quando: string; sdr: string; closer: string };

// O que a SDR já marcou na preparação da call.
function resumoPreparo(l: LeadLido) {
  const marca = (feito: string | null, rotulo: string) => `${feito ? "✓" : "○"} ${rotulo}`;
  return [
    marca(l.grupo_criado_em, "Grupo"),
    marca(l.link_enviado_em, "Link"),
    marca(l.confirmada_em, "Confirmada"),
  ].join(" · ");
}

const VAZIO: Resultado = {};
const CAMPO =
  "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power";
const ROTULO = "mb-1 block text-sm text-apagado";

type Props = {
  leads: LeadDoQuadro[];
  ofertas: OfertaDaVenda[];
  pedidos: Pedido[];
  motivos: Motivo[];
  hoje: string;
  mostrarCloser: boolean;
  abrir?: string;
};

export function Quadro({ leads, ofertas, pedidos, motivos, hoje, mostrarCloser, abrir }: Props) {
  const [aberto, setAberto] = useState<{ id: string; status?: string } | null>(abrir ? { id: abrir } : null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [movendo, mover] = useTransition();
  // Card arrastado aparece na coluna nova enquanto o banco grava.
  const [movidos, setMovidos] = useState<Record<string, StatusLead>>({});

  const lead = aberto ? leads.find((l) => l.id === aberto.id) : undefined;
  const colunaDe = (l: LeadDoQuadro) => movidos[l.id] ?? l.efetivo;

  function soltar(status: StatusLead) {
    const id = arrastando;
    setArrastando(null);
    if (!id || status === "aguardando") return;
    const alvo = leads.find((l) => l.id === id);
    if (!alvo || alvo.status === status) return;
    if (status === "venda" || status === "perdido") {
      setAberto({ id, status });
      return;
    }
    setErro("");
    setMovidos((m) => ({ ...m, [id]: status }));
    mover(async () => {
      const r = await mudarStatus(id, status);
      if (r.erro) setErro(r.erro);
      setMovidos((m) => {
        const resto = { ...m };
        delete resto[id];
        return resto;
      });
    });
  }

  return (
    <>
      {erro ? (
        <p className="mt-3 text-sm text-power-claro" role="alert">
          {erro}
        </p>
      ) : null}
      <div className="-mx-4 mt-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">
        {COLUNAS_CRM.map((coluna) => {
          const cards = leads.filter((l) => colunaDe(l) === coluna);
          return (
            <section
              key={coluna}
              aria-label={NOME_STATUS[coluna]}
              onDragOver={(e) => {
                if (coluna !== "aguardando") e.preventDefault();
              }}
              onDrop={() => soltar(coluna)}
              className={`flex w-72 shrink-0 snap-start flex-col rounded-xl border bg-cartao ${
                arrastando && coluna !== "aguardando" ? "border-power/50" : "border-borda"
              } ${movendo ? "cursor-progress" : ""}`}
            >
              <h2 className="flex items-baseline justify-between border-b border-borda px-3 py-2 text-sm font-semibold">
                {NOME_STATUS[coluna]}
                <span className="font-normal text-apagado">{cards.length}</span>
              </h2>
              <ul className="flex min-h-24 flex-col gap-2 p-2">
                {cards.map((l) => (
                  <li
                    key={l.id}
                    draggable
                    onDragStart={() => setArrastando(l.id)}
                    onDragEnd={() => setArrastando(null)}
                  >
                    <button
                      type="button"
                      onClick={() => setAberto({ id: l.id })}
                      className="w-full rounded-lg border border-borda bg-cartao-2 p-3 text-left text-sm hover:border-power"
                    >
                      <span className="block font-semibold">{l.nome}</span>
                      <span className="block text-apagado">{l.quando}</span>
                      <span className="block text-xs text-apagado">
                        SDR {l.sdr}
                        {mostrarCloser && l.closer ? ` · ${l.closer}` : ""}
                      </span>
                      {l.efetivo === "agendado" || l.efetivo === "aguardando" ? (
                        <span className="mt-1 block text-xs text-apagado">{resumoPreparo(l)}</span>
                      ) : null}
                      {l.venda ? (
                        <span className="mt-1 block text-xs font-semibold">
                          {reais(Number(l.venda.total))}
                          {l.venda.cheia ? " · venda cheia" : ""}
                        </span>
                      ) : l.proposta ? (
                        <span className="mt-1 block text-xs">Proposta {reais(l.proposta)}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {lead ? (
        <Ficha
          key={lead.id}
          lead={lead}
          statusInicial={aberto?.status}
          ofertas={ofertas}
          pedidos={pedidos.filter((p) => p.closer_id === lead.closer_id)}
          motivos={motivos}
          hoje={hoje}
          fechar={() => setAberto(null)}
        />
      ) : null}
    </>
  );
}

export function Ficha({
  lead,
  statusInicial,
  ofertas,
  pedidos,
  motivos,
  hoje,
  fechar,
}: {
  lead: LeadDoQuadro;
  statusInicial?: string;
  ofertas: OfertaDaVenda[];
  pedidos: Pedido[];
  motivos: Motivo[];
  hoje: string;
  fechar: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState(statusInicial ?? lead.status);
  const [historico, setHistorico] = useState<LinhaDoHistorico[] | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    let vivo = true;
    historicoDoLead(lead.id).then((h) => vivo && setHistorico(h));
    return () => {
      vivo = false;
    };
    // Recarrega o histórico quando o status gravado muda.
  }, [lead.id, lead.status, lead.atualizado_em]);

  const motivo = motivos.find((m) => m.id === lead.perda_motivo_id);
  const venda = lead.venda as Record<string, string | number | boolean | null> | null;

  return (
    <dialog
      ref={ref}
      aria-label={lead.nome}
      onClose={fechar}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
      className="fixed inset-0 m-auto h-fit max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-xl border border-borda bg-fundo p-0 text-texto backdrop:bg-black/70"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-borda bg-cartao px-5 py-4">
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{lead.nome}</h2>
          <p className="text-sm text-apagado">{NOME_STATUS[lead.efetivo]}</p>
        </div>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power"
        >
          Fechar
        </button>
      </div>

      <div className="space-y-6 p-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-apagado">WhatsApp</dt>
          <dd>
            <a href={linkDoWhatsapp(lead.whatsapp)} target="_blank" rel="noreferrer" className="underline">
              {lead.whatsapp}
            </a>
          </dd>
          {lead.instagram ? (
            <>
              <dt className="text-apagado">Instagram</dt>
              <dd>
                <LinkInstagram valor={lead.instagram} />
              </dd>
            </>
          ) : null}
          {lead.email ? (
            <>
              <dt className="text-apagado">E-mail</dt>
              <dd className="break-all">{lead.email}</dd>
            </>
          ) : null}
          <dt className="text-apagado">Call</dt>
          <dd>
            {formatarQuando(lead.inicio)}
            {lead.closer ? ` com ${lead.closer}` : ""}
          </dd>
          {lead.meet_link ? (
            <>
              <dt className="text-apagado">Meet</dt>
              <dd>
                <a href={lead.meet_link} target="_blank" rel="noreferrer" className="break-all underline">
                  {lead.meet_link.replace("https://", "")}
                </a>
              </dd>
            </>
          ) : null}
          <dt className="text-apagado">Preparação</dt>
          <dd>{resumoPreparo(lead)}</dd>
          {lead.grupo_link ? (
            <>
              <dt className="text-apagado">Grupo</dt>
              <dd>
                <a href={lead.grupo_link} target="_blank" rel="noreferrer" className="break-all underline">
                  Abrir o grupo de WhatsApp
                </a>
              </dd>
            </>
          ) : null}
          <dt className="text-apagado">Origem</dt>
          <dd>
            {nomeDaOrigem(lead.origem)}
            {lead.perfil ? ` · ${lead.perfil === "eusouomac" ? "Eusouomac" : "Arthur"}` : ""} · SDR {lead.sdr}
          </dd>
          {lead.observacao ? (
            <>
              <dt className="text-apagado">Obs. da SDR</dt>
              <dd className="whitespace-pre-wrap">{lead.observacao}</dd>
            </>
          ) : null}
        </dl>

        {venda ? (
          <div className="rounded-lg border border-borda bg-cartao p-3 text-sm">
            <p className="font-semibold">
              Venda: {reais(Number(venda.total))}
              {venda.cheia ? " · venda cheia" : ""}
            </p>
            <p className="text-apagado">
              {String(venda.oferta)} · {String(venda.condicao)}
              {venda.entrada_como ? ` · entrada no ${String(venda.entrada_como)}` : ""}
              {venda.primeira_parcela ? ` · 1ª parcela ${String(venda.primeira_parcela).split("-").reverse().join("/")}` : ""}
              {venda.referido ? " · referido" : ""}
            </p>
            {lead.vendido_em ? (
              <p className="text-apagado">Dia da venda: {diaDe(lead.vendido_em).split("-").reverse().join("/")}</p>
            ) : null}
            {lead.status === "venda" ? (
              <a href={`/dossies/lead/${lead.id}`} className="mt-1 inline-block underline decoration-power underline-offset-4">
                Abrir dossiê do cliente
              </a>
            ) : null}
            {lead.status === "venda" ? (
              <EditarVenda lead={lead} venda={venda} ofertas={ofertas} />
            ) : null}
          </div>
        ) : null}
        {lead.status === "perdido" && motivo ? (
          <div className="rounded-lg border border-borda bg-cartao p-3 text-sm">
            <p className="font-semibold">Perdido: {motivo.texto}</p>
            <p className="text-apagado">
              Reaquecer: {lead.perda_followup}
              {lead.perda_zoom ? " · comprou o Zoom" : ""}
            </p>
            {lead.perda_obs ? <p className="mt-1 whitespace-pre-wrap">{lead.perda_obs}</p> : null}
          </div>
        ) : null}

        {lead.status === "agendado" ? <FormRemarcar lead={lead.id} closer={lead.closer} /> : null}

        <section>
          <label className="block">
            <span className={ROTULO}>Mudar status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={CAMPO}>
              {STATUS_DA_CLOSER.map((s) => (
                <option key={s} value={s}>
                  {NOME_STATUS[s]}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-3">
            {status === "venda" && lead.status !== "venda" ? (
              <FormVenda lead={lead.id} ofertas={ofertas} pedidos={pedidos} hoje={hoje} />
            ) : status === "perdido" && lead.status !== "perdido" ? (
              <FormPerdido lead={lead.id} motivos={motivos} />
            ) : status !== lead.status ? (
              <SalvarStatus lead={lead.id} status={status} />
            ) : null}
          </div>
        </section>

        <FormFicha lead={lead} />

        <section>
          <h3 className="text-sm font-semibold">Histórico</h3>
          {historico === null ? (
            <p className="mt-1 text-sm text-apagado">Carregando…</p>
          ) : (
            <ol className="mt-2 space-y-1 text-sm">
              {historico.map((h, i) => (
                <li key={i} className="flex flex-wrap gap-x-2">
                  <span className="text-apagado tabular-nums">{formatarQuando(h.quando)}</span>
                  <span>{h.texto}</span>
                  {h.quem ? <span className="text-apagado">· {h.quem}</span> : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </dialog>
  );
}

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

const DIA_BR = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
});
const HORA_BR = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

// Remarcar pelo closer (Ricardo, 11/12/2026): escolhe outro horário livre da
// agenda do closer da call; a call continua com ele e com a mesma SDR.
function FormRemarcar({ lead, closer }: { lead: string; closer: string }) {
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState<string[] | null>(null);
  const [erroLista, setErroLista] = useState("");
  const [escolhido, setEscolhido] = useState("");
  // Deu certo: fecha a lista e deixa só a confirmação.
  const [r, enviar, enviando] = useActionState(async (anterior: Resultado, f: FormData) => {
    const resposta = await remarcarPeloCloser(anterior, f);
    if (resposta.ok) setAberto(false);
    return resposta;
  }, VAZIO);

  async function abrir() {
    setAberto(true);
    setLista(null);
    setErroLista("");
    setEscolhido("");
    const resposta = await horariosParaRemarcar(lead);
    if (resposta.erro) setErroLista(resposta.erro);
    setLista(resposta.horarios ?? []);
  }

  if (!aberto)
    return (
      <section className="space-y-2">
        <button
          type="button"
          onClick={abrir}
          className="w-full rounded-lg border border-borda py-2 font-semibold hover:border-power"
        >
          Remarcar para outro horário
        </button>
        <Retorno r={r} />
      </section>
    );

  const porDia = new Map<string, string[]>();
  for (const h of lista ?? []) {
    const dia = DIA_BR.format(new Date(h));
    porDia.set(dia, [...(porDia.get(dia) ?? []), h]);
  }

  return (
    <section className="rounded-lg border border-borda bg-cartao p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Remarcar {closer ? `na agenda de ${closer}` : "a call"}</h3>
        <button type="button" onClick={() => setAberto(false)} className="text-sm text-apagado hover:text-texto">
          Cancelar
        </button>
      </div>
      <p className="mt-1 text-sm text-apagado">
        Só aparecem horários livres, com pelo menos 2 horas de antecedência. O evento muda na Google Agenda e o lead
        recebe o aviso do Google.
      </p>
      {lista === null ? (
        <p className="mt-3 text-sm text-apagado">Carregando os horários livres…</p>
      ) : erroLista ? (
        <p className="mt-3 text-sm text-power-claro">{erroLista}</p>
      ) : porDia.size === 0 ? (
        <p className="mt-3 text-sm text-apagado">Nenhum horário livre nas próximas sete semanas.</p>
      ) : (
        <form action={enviar} className="mt-3 space-y-3">
          <input type="hidden" name="lead" value={lead} />
          <input type="hidden" name="inicio" value={escolhido} />
          <div className="max-h-64 space-y-2 overflow-y-auto">
            {[...porDia].map(([dia, horas]) => (
              <div key={dia}>
                <p className="text-xs capitalize text-apagado">{dia}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {horas.map((h) => (
                    <button
                      key={h}
                      type="button"
                      aria-pressed={escolhido === h}
                      onClick={() => setEscolhido(h)}
                      className={`rounded-md border px-2.5 py-1 text-sm tabular-nums ${
                        escolhido === h ? "border-power bg-power/20" : "border-borda hover:border-power"
                      }`}
                    >
                      {HORA_BR.format(new Date(h))}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <label className="block">
            <span className={ROTULO}>Motivo (opcional)</span>
            <input name="motivo" maxLength={300} className={CAMPO} placeholder="Ex.: o lead pediu para mudar" />
          </label>
          <button
            type="submit"
            disabled={!escolhido || enviando}
            className="w-full rounded-lg bg-power py-2 font-semibold hover:brightness-125 disabled:opacity-50"
          >
            {enviando
              ? "Remarcando…"
              : escolhido
                ? `Remarcar para ${DIA_BR.format(new Date(escolhido))}, ${HORA_BR.format(new Date(escolhido))}`
                : "Escolha o novo horário"}
          </button>
          <Retorno r={r} />
        </form>
      )}
    </section>
  );
}

function SalvarStatus({ lead, status }: { lead: string; status: string }) {
  const [r, setR] = useState<Resultado>(VAZIO);
  const [salvando, salvar] = useTransition();
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={salvando}
        onClick={() => salvar(async () => setR(await mudarStatus(lead, status)))}
        className="w-full rounded-lg bg-power py-2 font-semibold hover:brightness-125 disabled:opacity-50"
      >
        {salvando ? "Salvando…" : `Mudar para ${NOME_STATUS[status as StatusLead]}`}
      </button>
      <Retorno r={r} />
    </div>
  );
}

function FormVenda({
  lead,
  ofertas,
  pedidos,
  hoje,
}: {
  lead: string;
  ofertas: OfertaDaVenda[];
  pedidos: Pedido[];
  hoje: string;
}) {
  const [r, acao, enviando] = useActionState(registrarVenda, VAZIO);
  const [ofertaId, setOfertaId] = useState(ofertas[0]?.id ?? "");
  const oferta = ofertas.find((o) => o.id === ofertaId);
  const opcoes = [
    ...(oferta?.condicoes ?? []).map((c) => ({ chave: `c:${c.id}`, ...c })),
    ...pedidos
      .filter((p) => p.oferta_id === ofertaId)
      .map((p) => ({
        chave: `p:${p.id}`,
        nome: "Aprovada para esta venda",
        entrada: p.entrada,
        parcelas: p.parcelas,
        valor_parcela: p.valor_parcela,
        carencia_meses: 0,
        meio: p.meio,
        padrao: false,
        mais_fecha: false,
        entrada_no_cartao: false,
      })),
  ];
  const [chave, setChave] = useState(() => (opcoes.find((o) => o.padrao) ?? opcoes[0])?.chave ?? "");
  const escolhida = opcoes.find((o) => o.chave === chave);
  const total = escolhida ? totalDaCondicao(escolhida) : 0;
  const sugerida = escolhida
    ? primeiraParcelaSugerida(hoje, Number(escolhida.carencia_meses), Number(escolhida.parcelas))
    : null;

  return (
    <form action={acao} className="space-y-3 rounded-lg border border-borda bg-cartao p-3">
      <input type="hidden" name="lead" value={lead} />
      <input type="hidden" name="condicao" value={chave} />
      <label className="block">
        <span className={ROTULO}>Oferta</span>
        <select
          value={ofertaId}
          onChange={(e) => {
            setOfertaId(e.target.value);
            const nova = ofertas.find((o) => o.id === e.target.value);
            const padrao = nova?.condicoes.find((c) => c.padrao) ?? nova?.condicoes[0];
            setChave(padrao ? `c:${padrao.id}` : "");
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
      <fieldset>
        <legend className={ROTULO}>Condição</legend>
        <div className="space-y-2">
          {opcoes.map((o) => (
            <label
              key={o.chave}
              className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${
                chave === o.chave ? "border-power" : "border-borda"
              }`}
            >
              <input
                type="radio"
                checked={chave === o.chave}
                onChange={() => setChave(o.chave)}
                className="mt-0.5 accent-power"
              />
              <span>
                <span className="font-semibold">{o.nome}</span>
                {o.mais_fecha ? <span className="ml-2 text-xs text-power-claro">mais fecha</span> : null}
                <span className="block text-apagado">
                  {textoDaCondicao(o)} · total {reais(totalDaCondicao(o))}
                  {o.carencia_meses ? ` · carência de ${o.carencia_meses} meses` : ""}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {escolhida ? (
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
            <span className={ROTULO}>1ª parcela</span>
            <input
              key={chave}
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
      <p className="pt-1 text-sm font-semibold">Para o estrategista da entrega</p>
      <label className="block">
        <span className={ROTULO}>Objetivo do expert</span>
        <textarea name="objetivo" rows={2} maxLength={2000} className={CAMPO} />
      </label>
      <label className="block">
        <span className={ROTULO}>Contexto para a entrega (nicho, o que foi prometido, pontos de atenção)</span>
        <textarea name="contexto" rows={3} maxLength={4000} className={CAMPO} />
      </label>
      <button
        disabled={enviando || !escolhida}
        className="w-full rounded-lg bg-power py-2 font-semibold hover:brightness-125 disabled:opacity-50"
      >
        {enviando ? "Registrando…" : "Registrar venda"}
      </button>
      <Retorno r={r} />
    </form>
  );
}

// Corrigir uma venda já registrada (Ricardo, 15/12/2026): oferta, condição,
// entrada, 1ª parcela, referido e dia da venda. Começa com o que está gravado.
function EditarVenda({
  lead,
  venda,
  ofertas,
}: {
  lead: LeadDoQuadro;
  venda: Record<string, string | number | boolean | null>;
  ofertas: OfertaDaVenda[];
}) {
  const [aberto, setAberto] = useState(false);
  const [r, setR] = useState<Resultado>(VAZIO);
  const [enviando, iniciar] = useTransition();
  const ofertaAtual = String(venda.oferta_id ?? "");
  // A oferta da venda pode ter sido desativada depois: continua na lista.
  const lista =
    ofertas.some((o) => o.id === ofertaAtual) || !ofertaAtual
      ? ofertas
      : [...ofertas, { id: ofertaAtual, nome: `${String(venda.oferta)} (desativada)`, condicoes: [] }];
  const [ofertaId, setOfertaId] = useState(ofertaAtual || lista[0]?.id || "");
  const oferta = lista.find((o) => o.id === ofertaId);
  const igual = (c: CondicaoDaVenda) =>
    c.nome === venda.condicao &&
    Number(c.entrada) === Number(venda.entrada) &&
    Number(c.parcelas) === Number(venda.parcelas) &&
    Number(c.valor_parcela) === Number(venda.valor_parcela);
  const [chave, setChave] = useState(() => {
    const c = oferta?.condicoes.find(igual);
    return c ? `c:${c.id}` : "outra";
  });
  const numero = (v: unknown) => (Number(v) ? String(v).replace(".", ",") : "0");
  const [manual, setManual] = useState({
    entrada: numero(venda.entrada),
    parcelas: String(Number(venda.parcelas) || 0),
    valor: numero(venda.valor_parcela),
  });
  const escolhida = oferta?.condicoes.find((c) => `c:${c.id}` === chave);
  const valorManual = (t: string) => Number(t.replace(/\./g, "").replace(",", ".")) || 0;
  const total = escolhida
    ? totalDaCondicao(escolhida)
    : valorManual(manual.entrada) + (Number.parseInt(manual.parcelas || "0", 10) || 0) * valorManual(manual.valor);
  const dia = typeof venda.dia === "string" ? venda.dia : lead.vendido_em ? diaDe(lead.vendido_em) : "";

  if (!aberto)
    return (
      <div className="mt-2">
        <button type="button" onClick={() => setAberto(true)} className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power">
          Editar venda
        </button>
        {r.ok ? <p className="mt-2 text-sm text-ok">{r.ok}</p> : null}
      </div>
    );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        iniciar(async () => {
          const resposta = await editarVenda(VAZIO, dados);
          setR(resposta);
          if (resposta.ok) setAberto(false);
        });
      }}
      className="mt-3 space-y-3 border-t border-borda pt-3"
    >
      <p className="font-semibold">Editar venda</p>
      <input type="hidden" name="lead" value={lead.id} />
      <input type="hidden" name="condicao" value={chave} />
      <label className="block">
        <span className={ROTULO}>Dia da venda</span>
        <input name="dia_venda" type="date" required defaultValue={dia} className={CAMPO} />
        <span className="mt-1 block text-xs text-apagado">
          Mudar o dia anda junto os prazos e a linha do tempo do cliente de parceria.
        </span>
      </label>
      <label className="block">
        <span className={ROTULO}>Oferta</span>
        <select
          name="oferta"
          value={ofertaId}
          onChange={(e) => {
            setOfertaId(e.target.value);
            const nova = lista.find((o) => o.id === e.target.value);
            const padrao = nova?.condicoes.find((c) => c.padrao) ?? nova?.condicoes[0];
            setChave(padrao ? `c:${padrao.id}` : "outra");
          }}
          className={CAMPO}
        >
          {lista.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend className={ROTULO}>Condição</legend>
        <div className="space-y-2">
          {(oferta?.condicoes ?? []).map((c) => (
            <label key={c.id} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${chave === `c:${c.id}` ? "border-power" : "border-borda"}`}>
              <input type="radio" checked={chave === `c:${c.id}`} onChange={() => setChave(`c:${c.id}`)} className="mt-0.5 accent-power" />
              <span>
                <span className="font-semibold">{c.nome}</span>
                <span className="block text-apagado">
                  {textoDaCondicao(c)} · total {reais(totalDaCondicao(c))}
                </span>
              </span>
            </label>
          ))}
          <label className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${chave === "outra" ? "border-power" : "border-borda"}`}>
            <input type="radio" checked={chave === "outra"} onChange={() => setChave("outra")} className="mt-0.5 accent-power" />
            <span className="font-semibold">Outra condição (digitar os valores)</span>
          </label>
        </div>
      </fieldset>
      {chave === "outra" ? (
        <div className="grid gap-3 sm:grid-cols-4">
          <label>
            <span className={ROTULO}>Entrada (R$)</span>
            <input name="entrada" inputMode="decimal" value={manual.entrada} onChange={(e) => setManual({ ...manual, entrada: e.target.value })} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Parcelas</span>
            <input name="parcelas" inputMode="numeric" value={manual.parcelas} onChange={(e) => setManual({ ...manual, parcelas: e.target.value })} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Valor da parcela (R$)</span>
            <input name="valor_parcela" inputMode="decimal" value={manual.valor} onChange={(e) => setManual({ ...manual, valor: e.target.value })} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Meio</span>
            <input name="meio" defaultValue={String(venda.meio ?? "PIX/boleto")} maxLength={40} className={CAMPO} />
          </label>
        </div>
      ) : null}
      <p>
        Total do contrato: <span className="font-semibold">{reais(total)}</span>
        {ehVendaCheia(total) ? <span className="ml-2 text-power-claro">venda cheia</span> : null}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className={ROTULO}>Entrada paga no</span>
          <select name="entrada_como" defaultValue={String(venda.entrada_como || "PIX")} className={CAMPO}>
            {ENTRADA_COMO.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={ROTULO}>1ª parcela</span>
          <input name="primeira_parcela" type="date" defaultValue={String(venda.primeira_parcela ?? "")} className={CAMPO} />
        </label>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="referido" value="sim" defaultChecked={Boolean(venda.referido)} className="h-5 w-5 accent-power" />
        Lead referido (indicado por cliente)
      </label>
      <div className="flex flex-wrap gap-3">
        <button disabled={enviando} className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125 disabled:opacity-50">
          {enviando ? "Salvando…" : "Salvar correção"}
        </button>
        <button type="button" onClick={() => setAberto(false)} className="rounded-lg border border-borda px-4 py-2 hover:border-power">
          Cancelar
        </button>
      </div>
      <Retorno r={r} />
    </form>
  );
}

function FormPerdido({ lead, motivos }: { lead: string; motivos: Motivo[] }) {
  const [r, acao, enviando] = useActionState(marcarPerdido, VAZIO);
  return (
    <form action={acao} className="space-y-3 rounded-lg border border-borda bg-cartao p-3">
      <input type="hidden" name="lead" value={lead} />
      <label className="block">
        <span className={ROTULO}>Motivo</span>
        <select name="motivo" required defaultValue="" className={CAMPO}>
          <option value="" disabled>
            Escolha
          </option>
          {motivos.map((m) => (
            <option key={m.id} value={m.id}>
              {m.texto}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className={ROTULO}>O que o lead disse</span>
        <textarea name="obs" rows={2} className={CAMPO} />
      </label>
      <fieldset>
        <legend className={ROTULO}>Reaquecer em</legend>
        <div className="flex flex-wrap gap-2">
          {FOLLOWUPS.map((f, i) => (
            <label key={f} className="flex items-center gap-2 rounded-lg border border-borda px-3 py-2 text-sm">
              <input type="radio" name="followup" value={f} required defaultChecked={i === 0} className="accent-power" />
              {f}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="zoom" value="sim" className="h-5 w-5 accent-power" />
        Comprou o Zoom de R$ 49,90
      </label>
      <button
        disabled={enviando}
        className="w-full rounded-lg bg-power py-2 font-semibold hover:brightness-125 disabled:opacity-50"
      >
        {enviando ? "Salvando…" : "Marcar como perdido"}
      </button>
      <Retorno r={r} />
    </form>
  );
}

function FormFicha({ lead }: { lead: LeadDoQuadro }) {
  const [r, acao, enviando] = useActionState(salvarFicha, VAZIO);
  return (
    <form action={acao} className="space-y-3">
      <h3 className="text-sm font-semibold">Ficha</h3>
      <input type="hidden" name="lead" value={lead.id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className={ROTULO}>Nome</span>
          <input name="nome" required {...SEM_CORRECAO} defaultValue={lead.nome} className={CAMPO} />
        </label>
        <label>
          <span className={ROTULO}>WhatsApp</span>
          <input name="whatsapp" required defaultValue={lead.whatsapp} className={CAMPO} />
        </label>
        <label>
          <span className={ROTULO}>Instagram</span>
          <CampoInstagram valor={lead.instagram} className="text-sm" />
        </label>
        <label>
          <span className={ROTULO}>Proposta (R$)</span>
          <input
            name="proposta"
            inputMode="decimal"
            defaultValue={lead.proposta != null ? String(lead.proposta).replace(".", ",") : ""}
            className={CAMPO}
          />
        </label>
      </div>
      <label className="block">
        <span className={ROTULO}>Anotações da call</span>
        <textarea name="obs_closer" rows={3} defaultValue={lead.obs_closer} className={CAMPO} />
      </label>
      <button
        disabled={enviando}
        className="rounded-lg border border-borda px-4 py-2 text-sm hover:border-power disabled:opacity-50"
      >
        {enviando ? "Salvando…" : "Salvar ficha"}
      </button>
      <Retorno r={r} />
    </form>
  );
}
