"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { diasEntre, somarDias } from "@/lib/datas";
import {
  agrupar,
  grupoDaTarefa,
  NOME_ORIGEM,
  ordenar,
  temAndamento,
  textoDoPrazo,
  type Origem,
  type StatusTarefa,
  type Tarefa,
} from "@/lib/tarefas";
import { apagarTarefa, mudarStatus, salvarTarefa } from "./actions";
import type { Projeto } from "./dados";

type Visao = "lista" | "quadro" | "semana";
const VISOES: { chave: Visao; nome: string }[] = [
  { chave: "lista", nome: "Lista" },
  { chave: "quadro", nome: "Quadro" },
  { chave: "semana", nome: "Semana" },
];
const COLUNAS: { chave: StatusTarefa; nome: string }[] = [
  { chave: "a_fazer", nome: "A fazer" },
  { chave: "fazendo", nome: "Fazendo" },
  { chave: "feito", nome: "Feito" },
];
const GUARDA_VISAO = "tarefas:visao";
const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

const CAMPO = "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power";
const ROTULO = "mb-1 block text-sm text-apagado";

export function TelaDeTarefas({ hoje, tarefas, projetos }: { hoje: string; tarefas: Tarefa[]; projetos: Projeto[] }) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [visao, setVisao] = useState<Visao>("lista");
  const [filtroProjeto, setFiltroProjeto] = useState("");
  const [filtroOrigem, setFiltroOrigem] = useState<"" | Origem>("");
  const [mudancas, setMudancas] = useState<Record<string, StatusTarefa>>({});
  const [erro, setErro] = useState("");
  const [editando, setEditando] = useState<Tarefa | "nova" | null>(null);

  // A escolha da visão fica guardada no aparelho.
  useEffect(() => {
    const guardada = localStorage.getItem(GUARDA_VISAO);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lê uma preferência do aparelho uma vez
    if (guardada === "lista" || guardada === "quadro" || guardada === "semana") setVisao(guardada);
  }, []);
  function escolherVisao(v: Visao) {
    setVisao(v);
    localStorage.setItem(GUARDA_VISAO, v);
  }

  // Muda na tela na hora; a ação só grava. Se der erro, relê do banco.
  const comMudancas = useMemo(
    () => tarefas.map((t) => (mudancas[t.chave] ? { ...t, status: mudancas[t.chave] } : t)),
    [tarefas, mudancas],
  );
  const visiveis = comMudancas.filter(
    (t) =>
      (!filtroOrigem || t.origem === filtroOrigem) &&
      (!filtroProjeto || (filtroProjeto === "sem" ? !t.projeto : `${t.projeto?.tipo}:${t.projeto?.id}` === filtroProjeto)),
  );

  function mudar(t: Tarefa, status: StatusTarefa) {
    setErro("");
    setMudancas((m) => ({ ...m, [t.chave]: status }));
    iniciar(async () => {
      const r = await mudarStatus(t.origem, t.id, status);
      if (r.erro) {
        setErro(r.erro);
        setMudancas((m) => {
          const resto = { ...m };
          delete resto[t.chave];
          return resto;
        });
        router.refresh();
      }
    });
  }

  const pendentes = comMudancas.filter((t) => t.status !== "feito");
  const atrasadas = pendentes.filter((t) => grupoDaTarefa(t, hoje) === "atrasada").length;
  const deHoje = pendentes.filter((t) => grupoDaTarefa(t, hoje) === "hoje").length;
  const projetosNaLista = projetos.filter((p) => tarefas.some((t) => t.projeto?.id === p.id));

  return (
    <div className="mt-6 space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border border-borda p-0.5" role="tablist" aria-label="Como ver">
          {VISOES.map((v) => (
            <button
              key={v.chave}
              type="button"
              role="tab"
              aria-selected={visao === v.chave}
              onClick={() => escolherVisao(v.chave)}
              className={`rounded-md px-3 py-1.5 text-sm ${visao === v.chave ? "bg-power font-semibold text-white" : "text-apagado hover:text-texto"}`}
            >
              {v.nome}
            </button>
          ))}
        </div>
        <select
          aria-label="Projeto"
          value={filtroProjeto}
          onChange={(e) => setFiltroProjeto(e.target.value)}
          className="rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm"
        >
          <option value="">Todos os projetos</option>
          {projetosNaLista.map((p) => (
            <option key={p.id} value={`${p.tipo}:${p.id}`}>
              {p.nome}
            </option>
          ))}
          <option value="sem">Sem projeto</option>
        </select>
        <select
          aria-label="Tipo de tarefa"
          value={filtroOrigem}
          onChange={(e) => setFiltroOrigem(e.target.value as "" | Origem)}
          className="rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm"
        >
          <option value="">Todos os tipos</option>
          {(Object.keys(NOME_ORIGEM) as Origem[]).map((o) => (
            <option key={o} value={o}>
              {NOME_ORIGEM[o]}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setEditando("nova")}
          className="ml-auto rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125"
        >
          + Nova tarefa
        </button>
      </div>

      <p className="text-sm">
        <span className={atrasadas ? "font-semibold text-power-claro" : "text-apagado"}>
          {atrasadas} {atrasadas === 1 ? "atrasada" : "atrasadas"}
        </span>
        <span className="text-apagado"> · </span>
        <span className={deHoje ? "font-semibold text-atencao" : "text-apagado"}>{deHoje} para hoje</span>
        <span className="text-apagado"> · {pendentes.length} por fazer no total</span>
      </p>

      {erro ? (
        <p className="text-power-claro" role="alert">
          {erro}
        </p>
      ) : null}

      {visiveis.length === 0 ? (
        <p className="rounded-xl border border-borda bg-cartao p-5 text-apagado">
          Nada por aqui. Use “+ Nova tarefa” para anotar o que precisa fazer.
        </p>
      ) : visao === "lista" ? (
        <Lista tarefas={visiveis} hoje={hoje} mudar={mudar} editar={setEditando} />
      ) : visao === "quadro" ? (
        <Quadro tarefas={visiveis} hoje={hoje} mudar={mudar} editar={setEditando} />
      ) : (
        <Semana tarefas={visiveis} hoje={hoje} mudar={mudar} editar={setEditando} />
      )}

      {editando ? (
        <JanelaTarefa
          tarefa={editando === "nova" ? null : editando}
          projetos={projetos}
          hoje={hoje}
          fechar={() => setEditando(null)}
        />
      ) : null}
    </div>
  );
}

type Props = { tarefas: Tarefa[]; hoje: string; mudar: (t: Tarefa, s: StatusTarefa) => void; editar: (t: Tarefa) => void };

function Lista({ tarefas, hoje, mudar, editar }: Props) {
  return (
    <div className="space-y-6">
      {agrupar(tarefas, hoje).map((g) => {
        const titulo = `${g.nome} · ${g.tarefas.length}`;
        const lista = (
          <ul className="divide-y divide-borda overflow-hidden rounded-xl border border-borda bg-cartao">
            {g.tarefas.map((t) => (
              <li key={t.chave}>
                <Item tarefa={t} hoje={hoje} mudar={mudar} editar={editar} />
              </li>
            ))}
          </ul>
        );
        // O que é para depois da semana e o que já foi feito fica recolhido:
        // a lista começa pelo que precisa de atenção agora.
        if (g.chave === "depois" || g.chave === "feita")
          return (
            <details key={g.chave}>
              <summary className="mb-2 cursor-pointer text-sm font-semibold uppercase tracking-wide text-apagado hover:text-texto">
                {titulo}
              </summary>
              {lista}
            </details>
          );
        return (
          <section key={g.chave}>
            <h2 className={`mb-2 text-sm font-semibold uppercase tracking-wide ${g.chave === "atrasada" ? "text-power-claro" : "text-apagado"}`}>
              {titulo}
            </h2>
            {lista}
          </section>
        );
      })}
    </div>
  );
}

function Quadro({ tarefas, hoje, mudar, editar }: Props) {
  const ordenadas = ordenar(tarefas);
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {COLUNAS.map((c) => {
        const daColuna = ordenadas.filter((t) => t.status === c.chave);
        return (
          <section key={c.chave} className="rounded-xl border border-borda bg-cartao p-3">
            <h2 className="mb-3 text-sm font-semibold">
              {c.nome} <span className="text-apagado">· {daColuna.length}</span>
            </h2>
            <ul className="space-y-2">
              {daColuna.map((t) => (
                <li key={t.chave} className="rounded-lg border border-borda bg-cartao-2">
                  <Item tarefa={t} hoje={hoje} mudar={mudar} editar={editar} compacto />
                  <MoverNoQuadro tarefa={t} mudar={mudar} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function MoverNoQuadro({ tarefa, mudar }: { tarefa: Tarefa; mudar: Props["mudar"] }) {
  const opcoes = COLUNAS.filter(
    (c) => c.chave !== tarefa.status && (temAndamento(tarefa.origem) || c.chave !== "fazendo"),
  );
  return (
    <div className="flex flex-wrap gap-2 border-t border-borda px-3 py-2">
      {opcoes.map((c) => (
        <button
          key={c.chave}
          type="button"
          onClick={() => mudar(tarefa, c.chave)}
          className="rounded-md border border-borda px-2 py-1 text-xs text-apagado hover:border-power hover:text-texto"
        >
          → {c.nome}
        </button>
      ))}
    </div>
  );
}

function Semana({ tarefas, hoje, mudar, editar }: Props) {
  const ordenadas = ordenar(tarefas.filter((t) => t.status !== "feito"));
  const atrasadas = ordenadas.filter((t) => t.prazo && t.prazo < hoje);
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(hoje, i));
  const semPrazo = ordenadas.filter((t) => !t.prazo || diasEntre(hoje, t.prazo) > 6);
  const colunas = [
    ...(atrasadas.length ? [{ chave: "atrasadas", nome: "Atrasadas", tarefas: atrasadas, alerta: true }] : []),
    ...dias.map((d, i) => ({
      chave: d,
      nome: `${i === 0 ? "Hoje" : i === 1 ? "Amanhã" : DIAS_SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`,
      tarefas: ordenadas.filter((t) => t.prazo === d),
      alerta: false,
    })),
  ];
  return (
    <div className="space-y-4">
      <div className="divide-y divide-borda overflow-hidden rounded-xl border border-borda bg-cartao">
        {colunas.map((c) => (
          <section key={c.chave} className="flex flex-col gap-2 p-3 md:flex-row md:gap-4">
            <h2 className={`shrink-0 text-sm font-semibold md:w-32 md:pt-3 ${c.alerta ? "text-power-claro" : ""}`}>
              {c.nome} <span className="font-normal text-apagado">· {c.tarefas.length}</span>
            </h2>
            {c.tarefas.length ? (
              <ul className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {c.tarefas.map((t) => (
                  <li key={t.chave} className="min-w-0 rounded-lg border border-borda bg-cartao-2">
                    <Item tarefa={t} hoje={hoje} mudar={mudar} editar={editar} compacto semPrazo />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-apagado md:pt-3">Nada para este dia.</p>
            )}
          </section>
        ))}
      </div>
      {semPrazo.length ? (
        <p className="text-sm text-apagado">
          Mais {semPrazo.length} {semPrazo.length === 1 ? "tarefa" : "tarefas"} sem prazo ou para depois desta semana: veja na Lista.
        </p>
      ) : null}
    </div>
  );
}

function corDoPrazo(t: Tarefa, hoje: string) {
  if (t.status === "feito" || !t.prazo) return "text-apagado";
  const dias = diasEntre(hoje, t.prazo);
  if (dias < 0) return "text-power-claro";
  if (dias <= 1) return "text-atencao";
  return "text-apagado";
}

function Item({
  tarefa: t,
  hoje,
  mudar,
  editar,
  compacto = false,
  semPrazo = false,
}: {
  tarefa: Tarefa;
  hoje: string;
  mudar: Props["mudar"];
  editar: Props["editar"];
  compacto?: boolean;
  semPrazo?: boolean;
}) {
  const feito = t.status === "feito";
  return (
    <div className={`flex gap-3 ${compacto ? "p-3" : "px-4 py-3"}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={feito}
        aria-label={feito ? `Desmarcar ${t.titulo}` : `Marcar ${t.titulo} como feita`}
        onClick={() => mudar(t, feito ? "a_fazer" : "feito")}
        className={`toque-livre relative mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded border after:absolute after:-inset-3 ${feito ? "border-ok bg-ok text-black" : "border-apagado hover:border-power"}`}
      >
        {feito ? "✓" : ""}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <p className={`min-w-0 [overflow-wrap:anywhere] ${feito ? "text-apagado line-through" : "font-medium"}`}>{t.titulo}</p>
          {t.status === "fazendo" ? <span className="text-xs text-atencao">Fazendo</span> : null}
        </div>
        <p className="mt-0.5 text-xs text-apagado">
          {semPrazo ? null : <span className={corDoPrazo(t, hoje)}>{textoDoPrazo(t.prazo, hoje)} · </span>}
          {t.projeto ? <span className="text-texto/80">{t.projeto.nome}</span> : "Sem projeto"}
          {compacto ? null : <> · {NOME_ORIGEM[t.origem]}</>}
        </p>
        {t.descricao && !compacto ? <p className="mt-1 whitespace-pre-line text-sm text-apagado">{t.descricao}</p> : null}
        <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
          {t.origem === "minha" ? (
            <button type="button" onClick={() => editar(t)} className="text-apagado underline hover:text-texto">
              Editar
            </button>
          ) : null}
          {t.link ? (
            <Link href={t.link} className="text-apagado underline hover:text-texto">
              {t.projeto?.tipo === "lancamento" ? "Abrir lançamento" : "Abrir cliente"}
            </Link>
          ) : null}
          {!compacto && temAndamento(t.origem) && t.status === "a_fazer" ? (
            <button type="button" onClick={() => mudar(t, "fazendo")} className="text-apagado underline hover:text-texto">
              Comecei
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function JanelaTarefa({
  tarefa,
  projetos,
  hoje,
  fechar,
}: {
  tarefa: Tarefa | null;
  projetos: Projeto[];
  hoje: string;
  fechar: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [erro, setErro] = useState("");
  const [enviando, iniciar] = useTransition();

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    setErro("");
    iniciar(async () => {
      const r = await salvarTarefa(dados);
      if (r.erro) setErro(r.erro);
      else ref.current?.close();
    });
  }

  function apagar() {
    if (!tarefa || !confirm(`Apagar a tarefa "${tarefa.titulo}"? Não tem volta.`)) return;
    iniciar(async () => {
      const r = await apagarTarefa(tarefa.id);
      if (r.erro) setErro(r.erro);
      else ref.current?.close();
    });
  }

  const projetoAtual = tarefa?.projeto ? `${tarefa.projeto.tipo}:${tarefa.projeto.id}` : "";
  const clientes = projetos.filter((p) => p.tipo === "parceria");
  const lancamentos = projetos.filter((p) => p.tipo === "lancamento");

  return (
    <dialog
      ref={ref}
      aria-label={tarefa ? "Editar tarefa" : "Nova tarefa"}
      onClose={fechar}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
      className="fixed inset-0 m-auto h-fit max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-borda bg-fundo p-0 text-texto backdrop:bg-black/70"
    >
      <form onSubmit={enviar} className="space-y-4 p-5">
        <h2 className="text-lg font-semibold">{tarefa ? "Editar tarefa" : "Nova tarefa"}</h2>
        {tarefa ? <input type="hidden" name="id" value={tarefa.id} /> : null}
        <label className="block">
          <span className={ROTULO}>Tarefa *</span>
          <input name="titulo" required maxLength={200} defaultValue={tarefa?.titulo ?? ""} autoFocus className={CAMPO} />
        </label>
        <label className="block">
          <span className={ROTULO}>Descrição</span>
          <textarea name="descricao" rows={4} maxLength={4000} defaultValue={tarefa?.descricao ?? ""} className={CAMPO} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className={ROTULO}>Prazo</span>
            <input name="prazo" type="date" defaultValue={tarefa?.prazo ?? hoje} className={CAMPO} />
          </label>
          <label className="block">
            <span className={ROTULO}>Projeto</span>
            <select name="projeto" defaultValue={projetoAtual} className={CAMPO}>
              <option value="">Sem projeto</option>
              {clientes.length ? (
                <optgroup label="Clientes de parceria">
                  {clientes.map((p) => (
                    <option key={p.id} value={`parceria:${p.id}`}>
                      {p.nome}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {lancamentos.length ? (
                <optgroup label="Lançamentos">
                  {lancamentos.map((p) => (
                    <option key={p.id} value={`lancamento:${p.id}`}>
                      {p.nome}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </label>
        </div>
        {erro ? (
          <p className="text-sm text-power-claro" role="alert">
            {erro}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={enviando} className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125 disabled:opacity-60">
            {enviando ? "Salvando…" : tarefa ? "Salvar" : "Criar tarefa"}
          </button>
          <button type="button" onClick={() => ref.current?.close()} className="rounded-lg border border-borda px-4 py-2 hover:border-power">
            Cancelar
          </button>
          {tarefa ? (
            <button type="button" onClick={apagar} disabled={enviando} className="ml-auto text-sm text-apagado underline hover:text-power-claro">
              Apagar tarefa
            </button>
          ) : null}
        </div>
      </form>
    </dialog>
  );
}
