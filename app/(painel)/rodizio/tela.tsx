"use client";

import Link from "next/link";
import { useActionState, useRef, useState, useTransition } from "react";
import { BotaoEnviar } from "@/app/botao-enviar";
import { diaDe, formatarData } from "@/lib/datas";
import {
  alertasDoCliente,
  comissaoDoMes,
  horaDe,
  janelaDoMes,
  MAX_CALLS_NO_MES,
  mesAtual,
  MESES_DO_RODIZIO,
  motivoParaRecusar,
  NOME_DA_RECUSA,
  oportunidades,
  VALOR_POR_CALL,
  VALOR_POR_INDICACOES,
  type CallRodizio,
} from "@/lib/rodizio";
import { formatarQuando } from "@/lib/vendas";
import { assumirCall, concluirCall, definirQuemFaz, marcarCall, tirarCall, type Resultado } from "./actions";

type Cliente = { id: string; nome: string; titular_id: string | null; inicio: string };
type Pessoa = { id: string; nome: string; papel: string; faz: boolean };

const VAZIO: Resultado = {};
const CAMPO = "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power";
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const curta = (data: string) => formatarData(data).slice(0, 5);

function Retorno({ r }: { r: Resultado }) {
  if (r.erro) return <p className="mt-1 text-sm text-power-claro" role="alert">{r.erro}</p>;
  if (r.ok) return <p className="mt-1 text-sm text-ok" role="status">{r.ok}</p>;
  return null;
}

export function TelaDoRodizio({
  hoje,
  eu,
  admin,
  clientes,
  pessoas,
  calls,
  mes,
  mesAnterior,
  mesSeguinte,
}: {
  hoje: string;
  eu: string;
  admin: boolean;
  clientes: Cliente[];
  pessoas: Pessoa[];
  calls: CallRodizio[];
  mes: string;
  mesAnterior: string;
  mesSeguinte: string;
}) {
  const nomes = Object.fromEntries(pessoas.map((p) => [p.id, p.nome]));
  const nome = (id: string | null) => (id ? (nomes[id] ?? "Ex-estrategista") : "Ex-estrategista");
  const fazem = pessoas.filter((p) => p.faz);
  const euFaco = fazem.some((p) => p.id === eu);
  const porCliente = new Map(clientes.map((c) => [c.id, calls.filter((x) => x.parceria_id === c.id)]));
  const ctx = { hoje, eu, admin, nome, fazem, euFaco };

  const minhas = calls
    .filter((c) => c.estrategista_id === eu)
    .map((c) => ({ call: c, cliente: clientes.find((x) => x.id === c.parceria_id) }))
    .filter((x): x is { call: CallRodizio; cliente: Cliente } => !!x.cliente)
    .sort((a, b) => janelaDoMes(a.cliente.inicio, a.call.mes).de.localeCompare(janelaDoMes(b.cliente.inicio, b.call.mes).de));

  const abertas = euFaco ? oportunidades({ clientes, calls, pessoa: eu, hoje }) : [];

  return (
    <div className="mt-6 space-y-10">
      {euFaco ? <Oportunidades lista={abertas} nome={nome} /> : null}

      {euFaco || minhas.length ? (
        <section>
          <h2 className="text-lg font-semibold">Minhas calls do rodízio</h2>
          {minhas.length ? (
            <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
              {minhas.map(({ call, cliente }) => (
                <MinhaCall key={call.id} call={call} cliente={cliente} hoje={hoje} admin={admin} />
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-apagado">
              Você ainda não assumiu nenhuma call. Na tabela abaixo, clique num mês com &quot;+ Assumir&quot;.
            </p>
          )}
        </section>
      ) : null}

      {admin ? <Atencao clientes={clientes} porCliente={porCliente} hoje={hoje} /> : null}

      <section>
        <h2 className="text-lg font-semibold">Clientes</h2>
        <p className="mt-1 text-sm text-apagado">
          Clique num mês para ver quem está nele{admin ? ", escalar alguém ou tirar" : " e assumir a call"}. ✓ = call feita.
        </p>
        {clientes.length ? (
          <div className="mt-3 overflow-x-auto rounded-xl border border-borda bg-cartao">
            <table className="w-full min-w-[60rem] table-fixed text-sm">
              <thead>
                <tr className="border-b border-borda text-left text-xs text-apagado">
                  <th className="w-56 px-3 py-2 font-normal">Cliente</th>
                  {MESES_DO_RODIZIO.map((m) => (
                    <th key={m} className="px-1 py-2 text-center font-normal">
                      Mês {m}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {clientes.map((c) => (
                  <LinhaCliente key={c.id} cliente={c} calls={porCliente.get(c.id) ?? []} ctx={ctx} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-sm text-apagado">Nenhum cliente de parceria ativo.</p>
        )}
      </section>

      {admin ? (
        <Comissao calls={calls} mes={mes} anterior={mesAnterior} seguinte={mesSeguinte} nome={nome} />
      ) : null}
      {admin ? <QuemFaz pessoas={pessoas} /> : null}
    </div>
  );
}

function Oportunidades({ lista, nome }: { lista: ReturnType<typeof oportunidades>; nome: (id: string | null) => string }) {
  const [indo, ir] = useTransition();
  const [r, setR] = useState<Resultado>(VAZIO);
  return (
    <section id="em-aberto">
      <h2 className="text-lg font-semibold">Calls que você pode assumir</h2>
      <p className="mt-1 text-sm text-apagado">
        Meses de clientes que já começaram (ou começam nos próximos 7 dias) sem ninguém, e que as regras deixam você fazer.
        Assumiu, a call sai daqui para todo mundo.
      </p>
      {lista.length ? (
        <ul className="mt-3 divide-y divide-borda rounded-xl border border-power/60 bg-cartao text-sm">
          {lista.map((o) => (
            <li key={`${o.cliente.id}:${o.mes}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span>
                <span className="font-medium">{o.cliente.nome}</span>
                <span className="text-apagado">
                  {" "}
                  · mês {o.mes}, de {formatarData(o.de)} a {formatarData(o.ate)} · titular{" "}
                  {o.cliente.titular_id ? nome(o.cliente.titular_id) : "sem titular"}
                </span>
              </span>
              <button
                type="button"
                disabled={indo}
                onClick={() => ir(async () => setR(await assumirCall(o.cliente.id, o.mes, null)))}
                className="rounded-lg bg-power px-4 py-1.5 font-semibold hover:brightness-125 disabled:opacity-50"
              >
                Assumir
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-apagado">Nenhuma call em aberto para você agora.</p>
      )}
      <Retorno r={r} />
    </section>
  );
}

type Ctx = {
  hoje: string;
  eu: string;
  admin: boolean;
  nome: (id: string | null) => string;
  fazem: Pessoa[];
  euFaco: boolean;
};

function LinhaCliente({ cliente, calls, ctx }: { cliente: Cliente; calls: CallRodizio[]; ctx: Ctx }) {
  const agora = mesAtual(cliente.inicio, ctx.hoje);
  const abreFicha = ctx.admin || cliente.titular_id === ctx.eu;
  return (
    <tr>
      <td className="px-3 py-2 align-top">
        {abreFicha ? (
          <Link href={`/clientes/${cliente.id}`} className="font-medium hover:text-power-claro">
            {cliente.nome}
          </Link>
        ) : (
          <span className="font-medium">{cliente.nome}</span>
        )}
        <span className="block text-xs text-apagado">
          Titular: {cliente.titular_id ? ctx.nome(cliente.titular_id) : "sem titular"} · {agora > 12 ? "contrato terminou" : `mês ${agora} agora`}
        </span>
      </td>
      {MESES_DO_RODIZIO.map((m) => (
        <Celula key={m} cliente={cliente} mes={m} calls={calls} agora={agora} ctx={ctx} />
      ))}
    </tr>
  );
}

function Celula({
  cliente,
  mes,
  calls,
  agora,
  ctx,
}: {
  cliente: Cliente;
  mes: number;
  calls: CallRodizio[];
  agora: number;
  ctx: Ctx;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const doMes = calls.filter((c) => c.mes === mes);
  const janela = janelaDoMes(cliente.inicio, mes);
  const passou = mes < agora;
  const atual = mes === agora;
  const semFeita = passou && !doMes.some((c) => c.status === "feita");
  const recusaMinha = ctx.euFaco
    ? motivoParaRecusar({ inicio: cliente.inicio, titular: cliente.titular_id, calls, mes, estrategista: ctx.eu, hoje: ctx.hoje, podePassado: ctx.admin })
    : "mes";
  const titulo = `${cliente.nome} · Mês ${mes}`;

  return (
    <td className="px-1 py-1.5 align-top">
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        aria-label={`${titulo}: ${doMes.length ? doMes.map((c) => ctx.nome(c.estrategista_id)).join(", ") : "ninguém"}`}
        className={`toque-livre flex min-h-12 w-full flex-col items-center justify-center rounded-lg border px-1 py-1 text-xs hover:border-power ${
          atual ? "border-power/70 bg-power/10" : "border-borda"
        } ${passou ? "opacity-60" : ""}`}
      >
        <span className="text-[10px] text-apagado">{curta(janela.de)}</span>
        {doMes.length ? (
          doMes.map((c) => (
            <span key={c.id} className="leading-tight">
              {ctx.nome(c.estrategista_id)}
              {c.status === "feita" ? <span className="text-ok"> ✓</span> : null}
              {c.realizada_em ?? c.marcada_para ? (
                <span className="block text-[10px] text-apagado">{formatarQuando(c.realizada_em ?? c.marcada_para).slice(4)}</span>
              ) : null}
            </span>
          ))
        ) : semFeita ? (
          <span className="text-power-claro">sem call</span>
        ) : !recusaMinha ? (
          <span className="text-apagado">+ Assumir</span>
        ) : (
          <span className="text-apagado">—</span>
        )}
      </button>
      <dialog
        ref={ref}
        aria-label={titulo}
        onClick={(e) => {
          if (e.target === ref.current) ref.current?.close();
        }}
        className="fixed inset-0 m-auto h-fit max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-borda bg-fundo p-0 text-left text-texto backdrop:bg-black/70"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-borda bg-cartao px-5 py-4">
          <h2 className="font-semibold">{titulo}</h2>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power"
          >
            Fechar
          </button>
        </div>
        <PainelDoMes cliente={cliente} mes={mes} calls={calls} ctx={ctx} recusaMinha={recusaMinha} />
      </dialog>
    </td>
  );
}

function PainelDoMes({
  cliente,
  mes,
  calls,
  ctx,
  recusaMinha,
}: {
  cliente: Cliente;
  mes: number;
  calls: CallRodizio[];
  ctx: Ctx;
  recusaMinha: ReturnType<typeof motivoParaRecusar>;
}) {
  const [indo, ir] = useTransition();
  const [r, setR] = useState<Resultado>(VAZIO);
  const doMes = calls.filter((c) => c.mes === mes);
  const janela = janelaDoMes(cliente.inicio, mes);
  const fazer = (f: () => Promise<Resultado>) => ir(async () => setR(await f()));

  return (
    <div className="space-y-4 p-5 text-sm">
      <p className="text-apagado">
        De {formatarData(janela.de)} a {formatarData(janela.ate)}. Titular:{" "}
        {cliente.titular_id ? ctx.nome(cliente.titular_id) : "sem titular"}.
      </p>

      {doMes.length ? (
        <ul className="divide-y divide-borda rounded-lg border border-borda bg-cartao">
          {doMes.map((c) => {
            const minha = c.estrategista_id === ctx.eu;
            const podeTirar = ctx.admin || (minha && c.status === "assumida");
            return (
              <li key={c.id} className="px-3 py-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span>
                    <span className="font-medium">{ctx.nome(c.estrategista_id)}</span>{" "}
                    <span className="text-apagado">
                      {c.status === "feita"
                        ? `· feita: ${formatarQuando(c.realizada_em)}${c.indicacoes ? " · gerou 2+ indicações" : ""}`
                        : c.marcada_para
                          ? `· marcada: ${formatarQuando(c.marcada_para)}`
                          : "· ainda sem dia e horário"}
                    </span>
                  </span>
                  {podeTirar ? (
                    <button
                      type="button"
                      disabled={indo}
                      onClick={() => {
                        if (confirm(minha ? "Desistir desta call?" : `Tirar ${ctx.nome(c.estrategista_id)} deste mês?`))
                          fazer(() => tirarCall(c.id));
                      }}
                      className="text-xs text-apagado hover:text-power-claro"
                    >
                      {minha && !ctx.admin ? "Desistir" : "Tirar"}
                    </button>
                  ) : null}
                </div>
                {c.status === "feita" ? (
                  <p className="mt-0.5 text-xs">
                    <Gravacao call={c} />
                  </p>
                ) : null}
                {c.assunto ? <p className="mt-0.5 whitespace-pre-line text-xs text-apagado">{c.assunto}</p> : null}
                {ctx.admin && c.status === "assumida" ? (
                  <>
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs text-apagado hover:text-texto">Marcar dia e horário</summary>
                      <MarcarCall call={c} janela={janela} admin />
                    </details>
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-apagado hover:text-texto">Registrar a call feita</summary>
                      <ConcluirCall call={c} janela={janela} hoje={ctx.hoje} admin />
                    </details>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-apagado">Ninguém neste mês ainda.</p>
      )}
      {doMes.length === 1 ? (
        <p className="text-xs text-apagado">A 2ª call do mês só se o expert pedir.</p>
      ) : null}

      {!ctx.admin && ctx.euFaco ? (
        recusaMinha ? (
          doMes.some((c) => c.estrategista_id === ctx.eu) ? null : (
            <p className="text-apagado">Você não pode assumir este mês: {NOME_DA_RECUSA[recusaMinha].toLowerCase()}</p>
          )
        ) : (
          <button
            type="button"
            disabled={indo}
            onClick={() => fazer(() => assumirCall(cliente.id, mes, null))}
            className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125 disabled:opacity-50"
          >
            {indo ? "Salvando…" : "Assumir esta call"}
          </button>
        )
      ) : null}

      {ctx.admin ? (
        <div>
          <h3 className="text-xs uppercase tracking-wide text-apagado">Escalar</h3>
          <ul className="mt-2 space-y-1.5">
            {ctx.fazem.map((p) => {
              const recusa = motivoParaRecusar({
                inicio: cliente.inicio,
                titular: cliente.titular_id,
                calls,
                mes,
                estrategista: p.id,
                hoje: ctx.hoje,
                podePassado: true,
              });
              if (recusa === "repetido") return null;
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{p.nome}</span>
                  {recusa ? (
                    <span className="text-xs text-apagado">{NOME_DA_RECUSA[recusa]}</span>
                  ) : (
                    <button
                      type="button"
                      disabled={indo}
                      onClick={() => fazer(() => assumirCall(cliente.id, mes, p.id))}
                      className="rounded-lg border border-borda px-3 py-1 text-xs hover:border-power disabled:opacity-50"
                    >
                      Pôr neste mês
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {doMes.length >= MAX_CALLS_NO_MES ? <p className="mt-2 text-xs text-apagado">{NOME_DA_RECUSA.cheio}</p> : null}
        </div>
      ) : null}
      <Retorno r={r} />
    </div>
  );
}

function Gravacao({ call }: { call: CallRodizio }) {
  if (!call.gravacao) return null;
  return (
    <a href={call.gravacao} target="_blank" rel="noreferrer" className="text-power-claro underline-offset-2 hover:underline">
      Ver gravação
    </a>
  );
}

function MinhaCall({ call, cliente, hoje, admin }: { call: CallRodizio; cliente: Cliente; hoje: string; admin: boolean }) {
  const janela = janelaDoMes(cliente.inicio, call.mes);
  const [indo, ir] = useTransition();
  const [r, setR] = useState<Resultado>(VAZIO);
  const comecou = janela.de <= hoje;
  const passou = janela.ate < hoje;
  const podeMexer = !passou || admin;
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span>
          <span className="font-medium">{cliente.nome}</span>
          <span className="text-apagado">
            {" "}
            · mês {call.mes}, de {formatarData(janela.de)} a {formatarData(janela.ate)}
          </span>
        </span>
        {call.status === "feita" ? (
          <span className="text-ok">
            Feita: {formatarQuando(call.realizada_em)}
            {call.indicacoes ? " · 2+ indicações" : ""}
          </span>
        ) : passou ? (
          <span className="text-power-claro">O mês terminou sem a call registrada</span>
        ) : call.marcada_para ? (
          <span className={new Date(call.marcada_para) < new Date() ? "text-atencao" : ""}>
            Marcada: {formatarQuando(call.marcada_para)}
          </span>
        ) : (
          <span className="text-atencao">Falta marcar o dia e o horário</span>
        )}
      </div>

      {call.status === "feita" ? (
        <div className="mt-1 text-sm">
          <Gravacao call={call} />
          {call.assunto ? <p className="mt-1 whitespace-pre-line text-apagado">{call.assunto}</p> : null}
          {podeMexer ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-apagado hover:text-texto">Corrigir o registro</summary>
              <ConcluirCall call={call} janela={janela} hoje={hoje} admin={admin} />
            </details>
          ) : null}
        </div>
      ) : (
        <div className="mt-2 space-y-2">
          {podeMexer ? (
            call.marcada_para ? (
              <details>
                <summary className="cursor-pointer text-sm text-apagado hover:text-texto">Mudar o dia e o horário</summary>
                <MarcarCall call={call} janela={janela} admin={admin} />
              </details>
            ) : (
              <div>
                <p className="text-sm text-apagado">Combine com o cliente e marque aqui quando a call vai acontecer.</p>
                <MarcarCall call={call} janela={janela} admin={admin} />
              </div>
            )
          ) : null}
          {comecou && podeMexer ? (
            <details open={!!call.marcada_para && new Date(call.marcada_para) < new Date()}>
              <summary className="cursor-pointer text-sm text-apagado hover:text-texto">Registrar a call feita</summary>
              <ConcluirCall call={call} janela={janela} hoje={hoje} admin={admin} />
            </details>
          ) : null}
          <button
            type="button"
            disabled={indo}
            onClick={() => {
              if (confirm("Desistir desta call? O mês volta a ficar livre.")) ir(async () => setR(await tirarCall(call.id)));
            }}
            className="text-sm text-apagado hover:text-power-claro"
          >
            Desistir
          </button>
        </div>
      )}
      <Retorno r={r} />
    </li>
  );
}

function MarcarCall({ call, janela, admin }: { call: CallRodizio; janela: { de: string; ate: string }; admin: boolean }) {
  const [r, acao] = useActionState(marcarCall, VAZIO);
  return (
    <form action={acao} className="mt-2 flex flex-wrap items-end gap-2">
      <input type="hidden" name="call" value={call.id} />
      <label className="text-sm">
        <span className="text-apagado">Dia</span>
        <input
          type="date"
          name="data"
          required
          defaultValue={call.marcada_para ? diaDe(call.marcada_para) : ""}
          min={admin ? undefined : janela.de}
          max={admin ? undefined : janela.ate}
          className={`${CAMPO} mt-1`}
        />
      </label>
      <label className="text-sm">
        <span className="text-apagado">Horário (Brasília)</span>
        <input
          type="time"
          name="hora"
          required
          defaultValue={call.marcada_para ? horaDe(call.marcada_para) : ""}
          className={`${CAMPO} mt-1`}
        />
      </label>
      <BotaoEnviar className="rounded-lg border border-borda px-4 py-2 text-sm hover:border-power">Salvar dia e horário</BotaoEnviar>
      <div className="basis-full">
        <Retorno r={r} />
      </div>
    </form>
  );
}

function ConcluirCall({
  call,
  janela,
  hoje,
  admin,
}: {
  call: CallRodizio;
  janela: { de: string; ate: string };
  hoje: string;
  admin: boolean;
}) {
  const [r, acao] = useActionState(concluirCall, VAZIO);
  const max = janela.ate < hoje ? janela.ate : hoje;
  const base = call.realizada_em ?? call.marcada_para;
  return (
    <form action={acao} className="mt-2 grid gap-2 sm:grid-cols-2">
      <input type="hidden" name="call" value={call.id} />
      <label className="text-sm">
        <span className="text-apagado">Dia em que aconteceu</span>
        <input
          type="date"
          name="data"
          required
          defaultValue={base ? diaDe(base) : max}
          min={admin ? undefined : janela.de}
          max={admin ? hoje : max}
          className={`${CAMPO} mt-1`}
        />
      </label>
      <label className="text-sm">
        <span className="text-apagado">Horário (Brasília)</span>
        <input type="time" name="hora" required defaultValue={base ? horaDe(base) : ""} className={`${CAMPO} mt-1`} />
      </label>
      <label className="text-sm sm:col-span-2">
        <span className="text-apagado">Link da gravação</span>
        <input
          type="url"
          name="gravacao"
          required
          maxLength={500}
          defaultValue={call.gravacao ?? ""}
          placeholder="https://"
          className={`${CAMPO} mt-1`}
        />
        <span className="mt-1 block text-xs text-apagado">Deixe o link aberto para todos da Power conseguirem assistir.</span>
      </label>
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="indicacoes" defaultChecked={call.indicacoes} className="mt-1" />
        <span>
          A call gerou 2 ou mais indicações
          <span className="block text-xs text-apagado">
            O cliente indicou 2 ou mais profissionais liberais e você agendou call com eles.
          </span>
        </span>
      </label>
      <div className="sm:col-span-2">
        <BotaoEnviar className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125">
          {call.status === "feita" ? "Salvar correção" : "Registrar call feita"}
        </BotaoEnviar>
        <Retorno r={r} />
      </div>
    </form>
  );
}

function Atencao({
  clientes,
  porCliente,
  hoje,
}: {
  clientes: Cliente[];
  porCliente: Map<string, CallRodizio[]>;
  hoje: string;
}) {
  const lista = clientes
    .map((c) => ({ cliente: c, alertas: alertasDoCliente({ inicio: c.inicio, calls: porCliente.get(c.id) ?? [], hoje }) }))
    .filter((x) => x.alertas.length);
  return (
    <section>
      <h2 className="text-lg font-semibold">Precisa de atenção</h2>
      {lista.length ? (
        <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
          {lista.map(({ cliente, alertas }) => (
            <li key={cliente.id} className="px-4 py-2.5">
              <span className="font-medium">{cliente.nome}</span>
              <ul className="mt-0.5 text-apagado">
                {alertas.map((a, i) => (
                  <li key={i}>{a.texto}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-apagado">
          Nada por enquanto. Aparece aqui o mês que começou sem ninguém, o próximo mês ainda vazio, a call sem dia e
          horário marcados, a call cujo horário passou sem registro e o mês que terminou sem call feita.
        </p>
      )}
    </section>
  );
}

function Comissao({
  calls,
  mes,
  anterior,
  seguinte,
  nome,
}: {
  calls: CallRodizio[];
  mes: string;
  anterior: string;
  seguinte: string;
  nome: (id: string | null) => string;
}) {
  const linhas = comissaoDoMes(calls, mes).sort((a, b) => nome(a.estrategista_id).localeCompare(nome(b.estrategista_id)));
  const total = linhas.reduce((s, l) => s + l.valor, 0);
  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Comissão das calls</h2>
        <div className="flex items-center gap-2 text-sm">
          <Link href={`/rodizio?mes=${anterior}`} aria-label="Mês anterior" className="rounded-lg border border-borda px-2.5 py-1 hover:border-power">
            ‹
          </Link>
          <span className="min-w-36 text-center capitalize">{nomeDoMes(mes)}</span>
          <Link href={`/rodizio?mes=${seguinte}`} aria-label="Mês seguinte" className="rounded-lg border border-borda px-2.5 py-1 hover:border-power">
            ›
          </Link>
        </div>
      </div>
      <p className="mt-1 text-sm text-apagado">
        {reais(VALOR_POR_CALL)} por call feita no mês (pelo dia da call), mais {reais(VALOR_POR_INDICACOES)} quando a call gerou 2
        ou mais indicações.
      </p>
      {linhas.length ? (
        <div className="mt-3 overflow-x-auto rounded-xl border border-borda bg-cartao">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-borda text-left text-xs text-apagado">
                <th className="px-4 py-2 font-normal">Estrategista</th>
                <th className="px-4 py-2 text-right font-normal">Calls feitas</th>
                <th className="px-4 py-2 text-right font-normal">Com 2+ indicações</th>
                <th className="px-4 py-2 text-right font-normal">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {linhas.map((l) => (
                <tr key={l.estrategista_id}>
                  <td className="px-4 py-2">{nome(l.estrategista_id)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{l.calls}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{l.comIndicacoes}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{reais(l.valor)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="px-4 py-2">Total</td>
                <td className="px-4 py-2 text-right tabular-nums">{linhas.reduce((s, l) => s + l.calls, 0)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{linhas.reduce((s, l) => s + l.comIndicacoes, 0)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{reais(total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-2 text-sm text-apagado">Nenhuma call feita em {nomeDoMes(mes)}.</p>
      )}
    </section>
  );
}

function QuemFaz({ pessoas }: { pessoas: Pessoa[] }) {
  const [indo, ir] = useTransition();
  const [r, setR] = useState<Resultado>(VAZIO);
  return (
    <section>
      <h2 className="text-lg font-semibold">Quem faz as calls do rodízio</h2>
      <p className="mt-1 text-sm text-apagado">Só quem estiver marcado aparece para assumir ou ser escalado.</p>
      <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
        {pessoas.map((p) => (
          <li key={p.id} className="px-4 py-2">
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                defaultChecked={p.faz}
                disabled={indo}
                onChange={(e) => {
                  const faz = e.currentTarget.checked;
                  ir(async () => setR(await definirQuemFaz(p.id, faz)));
                }}
              />
              <span>
                {p.nome}
                <span className="text-apagado"> · {p.papel === "admin" ? "admin" : "estrategista"}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <Retorno r={r} />
    </section>
  );
}
