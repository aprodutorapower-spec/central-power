"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import { BotaoEnviar } from "@/app/botao-enviar";
import { NOME_STATUS_ENTREGA, STATUS_ENTREGA, type StatusEntrega } from "@/lib/entregas";
import {
  adicionarClienteAntigo,
  definirApoio,
  marcarPasso,
  registrarContato,
  salvarObjetivo,
  salvarGuia,
  apagarCall,
  apagarExtra,
  registrarExtra,
  invalidarIndicacao,
  marcarConcluida,
  registrarIndicacao,
  marcarAvisosLidos,
  mudarEntrega,
  mudarStatusParceria,
  registrarCall,
  reordenarModelo,
  salvarModelo,
  salvarObservacao,
  tirarModelo,
  trocarEstrategista,
  type Resultado,
} from "./actions";

const VAZIO: Resultado = {};

// Envia o formulário sem o React limpar os campos depois da ação. Com
// <form action>, um <select> volta ao primeiro item mesmo controlado (era o
// apoio aparecendo como "Sem apoio" depois de salvar).
function enviarSemLimpar(e: React.FormEvent<HTMLFormElement>, acao: (f: FormData) => void) {
  e.preventDefault();
  const dados = new FormData(e.currentTarget);
  startTransition(() => acao(dados));
}
const CAMPO = "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power";

function Retorno({ r }: { r: Resultado }) {
  if (r.erro) return <p className="text-sm text-power-claro" role="alert">{r.erro}</p>;
  if (r.ok) return <p className="text-sm text-ok" role="status">{r.ok}</p>;
  return null;
}

// Uma linha do checklist: três botões de situação e uma anotação.
export function LinhaEntrega({
  parceria,
  id,
  status,
  observacao,
  podeMexer,
}: {
  parceria: string;
  id: string;
  status: StatusEntrega;
  observacao: string;
  podeMexer: boolean;
}) {
  const [atual, setAtual] = useState(status);
  const [obs, setObs] = useState(observacao);
  const [abrirObs, setAbrirObs] = useState(false);
  const [r, setR] = useState<Resultado>(VAZIO);
  const [indo, ir] = useTransition();

  const mudar = (novo: StatusEntrega) =>
    ir(async () => {
      const antes = atual;
      setAtual(novo);
      const resp = await mudarEntrega(parceria, id, novo, null);
      if (resp.erro) setAtual(antes);
      setR(resp.erro ? resp : VAZIO);
    });

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-borda text-xs" role="group" aria-label="Situação da entrega">
          {STATUS_ENTREGA.map((s) => (
            <button
              key={s}
              type="button"
              disabled={!podeMexer || indo}
              aria-pressed={atual === s}
              onClick={() => atual !== s && mudar(s)}
              className={`toque-livre px-3 py-1.5 ${
                atual === s
                  ? s === "feito"
                    ? "bg-ok/20 text-ok"
                    : s === "fazendo"
                      ? "bg-power/30 text-texto"
                      : "bg-cartao-2 text-texto"
                  : "text-apagado hover:text-texto"
              } disabled:cursor-default`}
            >
              {NOME_STATUS_ENTREGA[s]}
            </button>
          ))}
        </div>
        {podeMexer ? (
          <button type="button" onClick={() => setAbrirObs((v) => !v)} className="text-xs text-apagado hover:text-texto">
            {obs ? "Editar anotação" : "Anotar"}
          </button>
        ) : null}
      </div>
      {obs && !abrirObs ? <p className="whitespace-pre-line text-sm text-apagado">{obs}</p> : null}
      {abrirObs ? (
        <div className="space-y-2">
          <textarea
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            maxLength={2000}
            rows={2}
            aria-label="Anotação da entrega"
            className={CAMPO}
          />
          <button
            type="button"
            disabled={indo}
            onClick={() =>
              ir(async () => {
                const resp = await mudarEntrega(parceria, id, atual, obs);
                setR(resp);
                if (!resp.erro) setAbrirObs(false);
              })
            }
            className="rounded-lg border border-borda px-3 py-1 text-sm hover:border-power disabled:opacity-50"
          >
            Salvar anotação
          </button>
        </div>
      ) : null}
      <Retorno r={r} />
    </div>
  );
}

export function Anotacoes({ parceria, texto, podeMexer }: { parceria: string; texto: string; podeMexer: boolean }) {
  const [r, acao] = useActionState(salvarObservacao, VAZIO);
  // Campo controlado: o React limpa campos soltos do formulário depois da ação
  // e eles voltariam ao valor antigo (como o apoio voltando a "Sem apoio").
  const [valor, setValor] = useState(texto);
  if (!podeMexer) return <p className="whitespace-pre-line text-sm">{texto || "—"}</p>;
  return (
    <form action={acao} className="space-y-2">
      <input type="hidden" name="parceria" value={parceria} />
      <textarea
        name="observacao"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        maxLength={4000}
        rows={4}
        placeholder="O que é importante saber sobre esse cliente"
        aria-label="Anotações sobre o cliente"
        className={CAMPO}
      />
      <BotaoEnviar className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power">
        Salvar anotações
      </BotaoEnviar>
      <Retorno r={r} />
    </form>
  );
}

export function NovaCall({
  parceria,
  hoje,
  eu,
  estrategistas,
}: {
  parceria: string;
  hoje: string;
  eu: string;
  estrategistas: { id: string; nome: string }[];
}) {
  const [r, acao] = useActionState(registrarCall, VAZIO);
  return (
    <form action={acao} className="grid gap-2 sm:grid-cols-[auto_1fr]">
      <input type="hidden" name="parceria" value={parceria} />
      <label className="text-sm">
        <span className="text-apagado">Dia</span>
        <input type="date" name="dia" defaultValue={hoje} required className={`${CAMPO} mt-1`} />
      </label>
      <label className="text-sm">
        <span className="text-apagado">Quem atendeu</span>
        <select name="estrategista" defaultValue={estrategistas.some((e) => e.id === eu) ? eu : ""} className={`${CAMPO} mt-1`}>
          {estrategistas.some((e) => e.id === eu) ? null : <option value="">Eu</option>}
          {estrategistas.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm sm:col-span-2">
        <span className="text-apagado">Assunto</span>
        <input
          name="assunto"
          required
          maxLength={500}
          placeholder="Ex.: revisão dos conteúdos do mês"
          className={`${CAMPO} mt-1`}
        />
      </label>
      <div className="sm:col-span-2">
        <BotaoEnviar className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125">
          Registrar call
        </BotaoEnviar>
        <Retorno r={r} />
      </div>
    </form>
  );
}

export function ApagarCall({ parceria, id }: { parceria: string; id: string }) {
  const [indo, ir] = useTransition();
  const [r, setR] = useState<Resultado>(VAZIO);
  return (
    <>
      <button
        type="button"
        disabled={indo}
        onClick={() => {
          if (confirm("Apagar essa call?")) ir(async () => setR(await apagarCall(parceria, id)));
        }}
        className="text-xs text-apagado hover:text-power-claro"
      >
        Apagar
      </button>
      {r.erro ? <Retorno r={r} /> : null}
    </>
  );
}

export function TrocarEstrategista({
  parceria,
  atual,
  estrategistas,
}: {
  parceria: string;
  atual: string | null;
  estrategistas: { id: string; nome: string }[];
}) {
  const [r, acao, salvando] = useActionState(trocarEstrategista, VAZIO);
  const [escolhido, setEscolhido] = useState(atual ?? "");
  return (
    <form onSubmit={(e) => enviarSemLimpar(e, acao)} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="parceria" value={parceria} />
      <select name="estrategista" value={escolhido} onChange={(e) => setEscolhido(e.target.value)} aria-label="Estrategista responsável" className={`${CAMPO} w-auto`}>
        {atual ? null : <option value="">Escolha…</option>}
        {estrategistas.map((e) => (
          <option key={e.id} value={e.id}>
            {e.nome}
          </option>
        ))}
      </select>
      <button disabled={salvando} className="rounded-lg border border-borda px-3 py-2 text-sm hover:border-power disabled:opacity-50">
        {salvando ? "Trocando…" : "Trocar"}
      </button>
      <Retorno r={r} />
    </form>
  );
}

export function StatusDaParceria({ parceria, status }: { parceria: string; status: "ativa" | "encerrada" }) {
  const [indo, ir] = useTransition();
  const [r, setR] = useState<Resultado>(VAZIO);
  const encerrar = status === "ativa";
  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={indo}
        onClick={() => {
          const pergunta = encerrar
            ? "Encerrar a parceria? O cliente sai da lista em andamento do estrategista. Dá para reabrir depois."
            : "Reabrir a parceria?";
          if (confirm(pergunta)) ir(async () => setR(await mudarStatusParceria(parceria, encerrar ? "encerrada" : "ativa")));
        }}
        className="text-sm text-apagado hover:text-power-claro"
      >
        {encerrar ? "Encerrar parceria" : "Reabrir parceria"}
      </button>
      <Retorno r={r} />
    </div>
  );
}

export function MarcarTodosLidos() {
  const [indo, ir] = useTransition();
  return (
    <button
      type="button"
      disabled={indo}
      onClick={() => ir(() => marcarAvisosLidos())}
      className="text-sm text-apagado hover:text-texto disabled:opacity-50"
    >
      Marcar como lidos
    </button>
  );
}

// Modelo das entregas (admin).
export type ItemModelo = { id: string; titulo: string; descricao: string; prazo_dias: number | null };

// Link da guia de um D do playbook oficial. Campo controlado: depois de salvar
// continua mostrando o link salvo.
export function FormGuia({ dia, url }: { dia: number; url: string }) {
  const [r, acao] = useActionState(salvarGuia, VAZIO);
  const [valor, setValor] = useState(url);
  return (
    <form onSubmit={(e) => enviarSemLimpar(e, acao)} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="dia" value={dia} />
      <span className="w-10 shrink-0 text-sm font-semibold tabular-nums">D{dia}</span>
      <input
        name="url"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        placeholder="Sem guia: cole aqui o link da guia deste D"
        className={`${CAMPO} min-w-0 flex-1`}
      />
      <button type="submit" className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power">
        Salvar
      </button>
      <Retorno r={r} />
    </form>
  );
}

export function FormModelo({ item, ordem }: { item?: ItemModelo; ordem?: number }) {
  const [r, acao] = useActionState(salvarModelo, VAZIO);
  return (
    <form action={acao} className="grid gap-2 sm:grid-cols-[1fr_8rem]">
      {item ? <input type="hidden" name="id" value={item.id} /> : <input type="hidden" name="ordem" value={ordem ?? 99} />}
      <label className="text-sm">
        <span className="text-apagado">Entrega</span>
        <input name="titulo" required maxLength={120} defaultValue={item?.titulo} className={`${CAMPO} mt-1`} />
      </label>
      <label className="text-sm">
        <span className="text-apagado">Prazo (dias após a venda)</span>
        <input
          name="prazo_dias"
          inputMode="numeric"
          defaultValue={item?.prazo_dias ?? ""}
          placeholder="sem prazo"
          className={`${CAMPO} mt-1`}
        />
      </label>
      <label className="text-sm sm:col-span-2">
        <span className="text-apagado">Explicação para o estrategista (opcional)</span>
        <input name="descricao" maxLength={500} defaultValue={item?.descricao} className={`${CAMPO} mt-1`} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <BotaoEnviar className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power">
          {item ? "Salvar" : "Adicionar entrega"}
        </BotaoEnviar>
        <Retorno r={r} />
      </div>
    </form>
  );
}

export function MoverModelo({ ids, indice }: { ids: string[]; indice: number }) {
  const [indo, ir] = useTransition();
  const mover = (para: number) => {
    const nova = [...ids];
    [nova[indice], nova[para]] = [nova[para], nova[indice]];
    ir(() => reordenarModelo(nova));
  };
  return (
    <span className="flex gap-1">
      <button type="button" disabled={indo || indice === 0} onClick={() => mover(indice - 1)} aria-label="Subir" className="rounded border border-borda px-2 text-sm disabled:opacity-30">
        ↑
      </button>
      <button type="button" disabled={indo || indice === ids.length - 1} onClick={() => mover(indice + 1)} aria-label="Descer" className="rounded border border-borda px-2 text-sm disabled:opacity-30">
        ↓
      </button>
    </span>
  );
}

export function TirarModelo({ id, titulo }: { id: string; titulo: string }) {
  const [indo, ir] = useTransition();
  return (
    <button
      type="button"
      disabled={indo}
      onClick={() => {
        if (confirm(`Tirar "${titulo}" do modelo? Clientes que já receberam essa entrega continuam com ela.`))
          ir(() => tirarModelo(id));
      }}
      className="text-sm text-apagado hover:text-power-claro"
    >
      Tirar do modelo
    </button>
  );
}

export function NovaIndicacao({ parceria }: { parceria: string }) {
  const [r, acao] = useActionState(registrarIndicacao, VAZIO);
  return (
    <form action={acao} className="grid gap-2 sm:grid-cols-2">
      <input type="hidden" name="parceria" value={parceria} />
      <label className="text-sm">
        <span className="text-apagado">Nome da pessoa indicada</span>
        <input name="nome" required maxLength={120} className={`${CAMPO} mt-1`} />
      </label>
      <label className="text-sm">
        <span className="text-apagado">WhatsApp</span>
        <input name="whatsapp" required maxLength={30} inputMode="tel" className={`${CAMPO} mt-1`} />
      </label>
      <label className="text-sm">
        <span className="text-apagado">Profissão</span>
        <input name="profissao" maxLength={80} placeholder="Ex.: dentista" className={`${CAMPO} mt-1`} />
      </label>
      <fieldset className="text-sm">
        <legend className="text-apagado">É profissional liberal?</legend>
        <div className="mt-2 flex gap-4">
          <label className="flex items-center gap-2">
            <input type="radio" name="liberal" value="sim" required /> Sim
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="liberal" value="nao" /> Não
          </label>
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <BotaoEnviar className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125">
          Registrar indicação
        </BotaoEnviar>
        <Retorno r={r} />
      </div>
    </form>
  );
}

export function InvalidarIndicacao({ parceria, lead, invalida }: { parceria: string; lead: string; invalida: boolean }) {
  const [indo, ir] = useTransition();
  const [r, setR] = useState<Resultado>(VAZIO);
  return (
    <>
      <button
        type="button"
        disabled={indo}
        onClick={() => ir(async () => setR(await invalidarIndicacao(parceria, lead, !invalida)))}
        className="text-xs text-apagado hover:text-power-claro"
      >
        {invalida ? "Voltar para a conta" : "Tirar da conta"}
      </button>
      {r.erro ? <Retorno r={r} /> : null}
    </>
  );
}

export function MarcarConcluida({ parceria, concluida, compacto = false }: { parceria: string; concluida: boolean; compacto?: boolean }) {
  const [indo, ir] = useTransition();
  const [r, setR] = useState<Resultado>(VAZIO);
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        disabled={indo}
        onClick={() => {
          if (concluida && !confirm("Desfazer a conclusão da implementação?")) return;
          ir(async () => setR(await marcarConcluida(parceria, !concluida)));
        }}
        className={
          concluida
            ? "text-sm text-apagado hover:text-power-claro"
            : `rounded-lg bg-power font-semibold hover:brightness-125 disabled:opacity-50 ${compacto ? "px-3 py-1 text-xs" : "px-3 py-1.5 text-sm"}`
        }
      >
        {concluida ? "Desfazer conclusão" : indo ? "Marcando…" : "Marcar concluído"}
      </button>
      {r.erro ? <Retorno r={r} /> : null}
    </span>
  );
}

export function FormClienteAntigo({
  estrategistas,
  entregas,
  hoje,
}: {
  estrategistas: { id: string; nome: string }[];
  entregas: { id: string; titulo: string }[];
  hoje: string;
}) {
  const [r, acao] = useActionState(adicionarClienteAntigo, VAZIO);
  return (
    <form action={acao} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          <span className="text-apagado">Nome do cliente</span>
          <input name="nome" required maxLength={120} className={`${CAMPO} mt-1`} />
        </label>
        <label className="text-sm">
          <span className="text-apagado">WhatsApp</span>
          <input name="whatsapp" maxLength={30} inputMode="tel" className={`${CAMPO} mt-1`} />
        </label>
        <label className="text-sm">
          <span className="text-apagado">Data da compra</span>
          <input type="date" name="inicio" required max={hoje} className={`${CAMPO} mt-1`} />
        </label>
        <label className="text-sm">
          <span className="text-apagado">Estrategista que cuida</span>
          <select name="estrategista" required defaultValue="" className={`${CAMPO} mt-1`}>
            <option value="" disabled>
              Escolha…
            </option>
            {estrategistas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="text-sm">
        <legend className="text-apagado">Entregas que já foram feitas</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {entregas.map((e) => (
            <label key={e.id} className="flex items-center gap-2">
              <input type="checkbox" name="feitas" value={e.id} /> {e.titulo}
            </label>
          ))}
        </div>
      </fieldset>
      <BotaoEnviar className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125">
        Adicionar cliente
      </BotaoEnviar>
      <Retorno r={r} />
    </form>
  );
}

export function DefinirApoio({
  parceria,
  atual,
  titular,
  estrategistas,
}: {
  parceria: string;
  atual: string | null;
  titular: string | null;
  estrategistas: { id: string; nome: string }[];
}) {
  const [r, acao, salvando] = useActionState(definirApoio, VAZIO);
  const [escolhido, setEscolhido] = useState(atual ?? "");
  return (
    <form onSubmit={(e) => enviarSemLimpar(e, acao)} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="parceria" value={parceria} />
      <select name="apoio" value={escolhido} onChange={(e) => setEscolhido(e.target.value)} aria-label="Estrategista de apoio" className={`${CAMPO} w-auto`}>
        <option value="">Sem apoio</option>
        {estrategistas
          .filter((e) => e.id !== titular)
          .map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
      </select>
      <button disabled={salvando} className="rounded-lg border border-borda px-3 py-2 text-sm hover:border-power disabled:opacity-50">
        {salvando ? "Salvando…" : "Salvar apoio"}
      </button>
      <Retorno r={r} />
    </form>
  );
}

// Check de um passo da linha do tempo (otimista: marca na hora e desfaz se falhar).
export function CheckDoPasso({ parceria, id, feito, podeMexer }: { parceria: string; id: string; feito: boolean; podeMexer: boolean }) {
  const [marcado, setMarcado] = useState(feito);
  const [indo, ir] = useTransition();
  const [r, setR] = useState<Resultado>(VAZIO);
  return (
    <span className="inline-flex flex-col items-start">
      <input
        type="checkbox"
        checked={marcado}
        disabled={!podeMexer || indo}
        aria-label={marcado ? "Desmarcar passo" : "Marcar passo como feito"}
        onChange={(e) => {
          const novo = e.target.checked;
          setMarcado(novo);
          ir(async () => {
            const resp = await marcarPasso(parceria, id, novo);
            if (resp.erro) {
              setMarcado(!novo);
              setR(resp);
            } else setR(VAZIO);
          });
        }}
        className="h-5 w-5 accent-[var(--color-power)]"
      />
      {r.erro ? <Retorno r={r} /> : null}
    </span>
  );
}

export function ObjetivoDoExpert({ parceria, texto, podeMexer }: { parceria: string; texto: string; podeMexer: boolean }) {
  const [r, acao] = useActionState(salvarObjetivo, VAZIO);
  const [valor, setValor] = useState(texto);
  if (!podeMexer) return <p className="whitespace-pre-line text-sm">{texto || "—"}</p>;
  return (
    <form action={acao} className="space-y-2">
      <input type="hidden" name="parceria" value={parceria} />
      <textarea
        name="objetivo"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        maxLength={2000}
        rows={3}
        placeholder="Ex.: faturar R$ 50 mil por mês em 12 meses vendendo mentoria individual"
        aria-label="Objetivo do expert"
        className={CAMPO}
      />
      <BotaoEnviar className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power">Salvar objetivo</BotaoEnviar>
      <Retorno r={r} />
    </form>
  );
}

const FORMAS_DE_CONTATO = ["Mensagem no grupo", "Áudio", "Ligação", "Mensagem direta", "Aviso ao Ricardo", "Aviso ao Mac"];

export function NovoContato({ parceria, hoje }: { parceria: string; hoje: string }) {
  const [r, acao] = useActionState(registrarContato, VAZIO);
  return (
    <form action={acao} className="grid gap-2 sm:grid-cols-[auto_auto_1fr]">
      <input type="hidden" name="parceria" value={parceria} />
      <label className="text-sm">
        <span className="text-apagado">Dia</span>
        <input type="date" name="dia" defaultValue={hoje} max={hoje} required className={`${CAMPO} mt-1`} />
      </label>
      <label className="text-sm">
        <span className="text-apagado">Como</span>
        <select name="como" defaultValue={FORMAS_DE_CONTATO[0]} className={`${CAMPO} mt-1`}>
          {FORMAS_DE_CONTATO.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        <span className="text-apagado">O que foi dito ou pedido</span>
        <input name="nota" maxLength={500} placeholder="Ex.: cobrei a aprovação da oferta" className={`${CAMPO} mt-1`} />
      </label>
      <div className="sm:col-span-3">
        <BotaoEnviar className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power">Registrar tentativa</BotaoEnviar>
        <Retorno r={r} />
      </div>
    </form>
  );
}

// Entrega extra (overdelivery): o que foi feito a mais e quando.
export function NovoExtra({ parceria, hoje }: { parceria: string; hoje: string }) {
  const [r, acao] = useActionState(registrarExtra, VAZIO);
  return (
    <form action={acao} className="grid gap-2 sm:grid-cols-[1fr_auto]">
      <input type="hidden" name="parceria" value={parceria} />
      <label className="text-sm">
        <span className="text-apagado">Tarefa feita a mais</span>
        <input
          name="descricao"
          required
          maxLength={500}
          placeholder="Ex.: revisei a copy do anúncio que não estava no escopo"
          className={`${CAMPO} mt-1`}
        />
      </label>
      <label className="text-sm">
        <span className="text-apagado">Dia</span>
        <input type="date" name="dia" defaultValue={hoje} max={hoje} required className={`${CAMPO} mt-1`} />
      </label>
      <div className="sm:col-span-2">
        <BotaoEnviar className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125">
          Registrar tarefa extra
        </BotaoEnviar>
        <Retorno r={r} />
      </div>
    </form>
  );
}

export function ApagarExtra({ parceria, id }: { parceria: string; id: string }) {
  const [indo, ir] = useTransition();
  const [r, setR] = useState<Resultado>(VAZIO);
  return (
    <>
      <button
        type="button"
        disabled={indo}
        onClick={() => {
          if (confirm("Apagar essa tarefa extra?")) ir(async () => setR(await apagarExtra(parceria, id)));
        }}
        className="text-xs text-apagado hover:text-power-claro"
      >
        Apagar
      </button>
      {r.erro ? <Retorno r={r} /> : null}
    </>
  );
}
