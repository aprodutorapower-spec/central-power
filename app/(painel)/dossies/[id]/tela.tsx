"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import {
  lacunas,
  MODELOS_PARCERIA,
  nomeDoFollowup,
  nomeDoStatus,
  nomeDoUso,
  perguntasDaSecao,
  respostaVazia,
  SECOES,
  SINTESE,
  STATUS_FOLLOWUP,
  STATUS_RESPOSTA,
  TIPOS_FONTE,
  USOS,
  type CampoResposta,
  type Pergunta,
  type Resposta,
  type StatusResposta,
  type Uso,
} from "@/lib/dossie";
import type { Ficha, Fonte, Nota } from "../dados";
import {
  apagarFonte,
  apagarNota,
  apagarPergunta,
  novaFonte,
  novaNota,
  novaPergunta,
  salvarAcessos,
  salvarDossie,
  salvarFonte,
  salvarNota,
  salvarResposta,
  type Salvo,
} from "../actions";

const CAMPO = "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power";
const ROTULO = "mb-1 block text-sm text-apagado";

type Estado = "parado" | "salvando" | "salvo" | "erro";

/** Campo que salva sozinho: 1,2 s depois de parar de digitar e ao sair do campo. */
function CampoSalvo({
  rotulo,
  valor,
  salvar,
  podeEditar,
  linhas = 3,
  curto = false,
  dica,
  lista,
}: {
  rotulo: string;
  valor: string;
  salvar: (v: string) => Promise<Salvo>;
  podeEditar: boolean;
  linhas?: number;
  curto?: boolean;
  dica?: string;
  lista?: string[];
}) {
  const [estado, setEstado] = useState<Estado>("parado");
  const [erro, setErro] = useState("");
  const ultimo = useRef(valor);
  const atual = useRef(valor);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idLista = useId();

  async function gravar() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const v = atual.current;
    if (v === ultimo.current) return;
    setEstado("salvando");
    const r = await salvar(v);
    if (r.erro) {
      setEstado("erro");
      setErro(r.erro);
    } else {
      ultimo.current = v;
      setEstado("salvo");
    }
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  if (!podeEditar) {
    return (
      <div>
        <p className={ROTULO}>{rotulo}</p>
        <TextoComLinks texto={valor} />
      </div>
    );
  }

  const props = {
    defaultValue: valor,
    "aria-label": rotulo,
    placeholder: dica,
    className: CAMPO,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      atual.current = e.target.value;
      setEstado("parado");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(gravar, 1200);
    },
    onBlur: gravar,
  };
  return (
    <label className="block">
      <span className="mb-1 flex items-baseline justify-between gap-2 text-sm text-apagado">
        <span>{rotulo}</span>
        <Situacao estado={estado} erro={erro} />
      </span>
      {curto ? (
        <>
          <input {...props} list={lista ? idLista : undefined} maxLength={500} />
          {lista ? (
            <datalist id={idLista}>
              {lista.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          ) : null}
        </>
      ) : (
        <textarea {...props} rows={linhas} />
      )}
    </label>
  );
}

function Situacao({ estado, erro }: { estado: Estado; erro: string }) {
  if (estado === "salvando") return <span className="text-xs">Salvando…</span>;
  if (estado === "salvo") return <span className="text-xs text-ok">Salvo</span>;
  if (estado === "erro")
    return (
      <span className="text-xs text-power-claro" role="alert">
        {erro}
      </span>
    );
  return null;
}

/** Texto com os endereços (http…) clicáveis. */
export function TextoComLinks({ texto }: { texto: string }) {
  if (!texto.trim()) return <p className="text-sm text-apagado">—</p>;
  const partes = texto.split(/(https?:\/\/[^\s]+)/g);
  return (
    <p className="whitespace-pre-line text-sm [overflow-wrap:anywhere]">
      {partes.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer" className="underline decoration-power underline-offset-4">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </p>
  );
}

function Escolha<T extends string>({
  rotulo,
  valor,
  opcoes,
  salvar,
  podeEditar,
}: {
  rotulo: string;
  valor: T;
  opcoes: [T, string][];
  salvar: (v: T) => Promise<Salvo>;
  podeEditar: boolean;
}) {
  const [atual, setAtual] = useState(valor);
  const [estado, setEstado] = useState<Estado>("parado");
  const [erro, setErro] = useState("");
  if (!podeEditar)
    return (
      <div>
        <p className={ROTULO}>{rotulo}</p>
        <p className="text-sm">{opcoes.find(([c]) => c === valor)?.[1]}</p>
      </div>
    );
  return (
    <label className="block">
      <span className="mb-1 flex items-baseline justify-between gap-2 text-sm text-apagado">
        <span>{rotulo}</span>
        <Situacao estado={estado} erro={erro} />
      </span>
      <select
        value={atual}
        onChange={async (e) => {
          const v = e.target.value as T;
          const antes = atual;
          setAtual(v);
          setEstado("salvando");
          const r = await salvar(v);
          if (r.erro) {
            setAtual(antes);
            setEstado("erro");
            setErro(r.erro);
          } else setEstado("salvo");
        }}
        className={CAMPO}
      >
        {opcoes.map(([c, n]) => (
          <option key={c} value={c}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}

const COR_STATUS: Record<StatusResposta, string> = {
  respondida: "border-ok/60 text-ok",
  parcial: "border-atencao/60 text-atencao",
  sem_resposta: "border-borda text-apagado",
  divergencia: "border-power text-power-claro",
};

function Selo({ status }: { status: StatusResposta }) {
  return <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${COR_STATUS[status]}`}>{nomeDoStatus(status)}</span>;
}

type Props = {
  parceria: string;
  podeEditar: boolean;
  ficha: Ficha;
  respostas: Resposta[];
  fontes: Fonte[];
  notas: Nota[];
  acessos: string | null;
};

export function TelaDossie({ parceria, podeEditar, ficha, respostas, fontes, notas, acessos }: Props) {
  // Status mudado nesta tela aparece na hora no selo e nas lacunas.
  const [mapa, setMapa] = useState(() => new Map(respostas.map((r) => [r.codigo, r])));
  const perguntas = SECOES.flatMap((s) => perguntasDaSecao(s, respostas));
  const pendentes = lacunas(perguntas, mapa);

  function mudouLocal(p: Pergunta, campo: CampoResposta, valor: string | string[]) {
    setMapa((m) => {
      const novo = new Map(m);
      const r = novo.get(p.codigo) ?? respostaVazia(p.codigo, p.secao, p.extra ? p.texto : null);
      novo.set(p.codigo, { ...r, [campo]: valor });
      return novo;
    });
  }

  return (
    <div className="space-y-10">
      <nav aria-label="Partes do dossiê" className="flex flex-wrap gap-2 text-sm">
        {[
          ["sintese", "Síntese"],
          ["perguntas", "Perguntas"],
          ["lacunas", `Lacunas (${pendentes.length})`],
          ["fontes", "Fontes"],
          ["livres", "Anotações e links"],
          ...(acessos !== null ? [["acessos", "Acessos"]] : []),
        ].map(([ancora, nome]) => (
          <a key={ancora} href={`#${ancora}`} className="rounded-full border border-borda px-3 py-1 text-apagado hover:border-power hover:text-texto">
            {nome}
          </a>
        ))}
      </nav>

      <section className="space-y-3 rounded-xl border border-borda bg-cartao p-5">
        <h2 className="text-lg font-semibold">Ficha</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <CampoSalvo rotulo="@ principal" curto valor={ficha.arroba ?? ""} podeEditar={podeEditar} dica="@perfil" salvar={(v) => salvarDossie(parceria, "arroba", v)} />
          <CampoSalvo rotulo="Nicho / área" curto valor={ficha.nicho ?? ""} podeEditar={podeEditar} salvar={(v) => salvarDossie(parceria, "nicho", v)} />
          <CampoSalvo
            rotulo="Modelo de parceria"
            curto
            lista={MODELOS_PARCERIA}
            valor={ficha.modelo_parceria ?? ""}
            podeEditar={podeEditar}
            salvar={(v) => salvarDossie(parceria, "modelo_parceria", v)}
          />
        </div>
      </section>

      <section id="sintese" className="scroll-mt-24 space-y-4 rounded-xl border border-borda bg-cartao p-5">
        <div>
          <h2 className="text-lg font-semibold">Síntese para a operação</h2>
          <p className="text-sm text-apagado">A parte que todo mundo lê primeiro. Preencha por último, a partir das respostas.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {SINTESE.map(([campo, nome]) => (
            <CampoSalvo key={campo} rotulo={nome} valor={ficha[campo] ?? ""} podeEditar={podeEditar} salvar={(v) => salvarDossie(parceria, campo, v)} />
          ))}
        </div>
      </section>

      <section id="perguntas" className="scroll-mt-24 space-y-6">
        <div>
          <h2 className="text-lg font-semibold">Banco de perguntas</h2>
          <p className="text-sm text-apagado">Clique numa pergunta para abrir. Tudo salva sozinho.</p>
        </div>
        {SECOES.map((s) => (
          <div key={s.letra} className="space-y-2">
            <h3 className="font-semibold">
              {s.letra} · {s.nome}
              {s.sugeridas ? <span className="ml-2 text-xs font-normal text-apagado">perguntas sugeridas: use se a Power enviar, ou preencha com o que veio da call</span> : null}
            </h3>
            <ul className="space-y-2">
              {perguntasDaSecao(s, respostas).map((p) => (
                <li key={p.codigo} id={p.codigo} className="scroll-mt-24">
                  <BlocoPergunta
                    parceria={parceria}
                    pergunta={p}
                    resposta={mapa.get(p.codigo) ?? respostaVazia(p.codigo, p.secao)}
                    fontes={fontes}
                    podeEditar={podeEditar}
                    mudouLocal={(campo, valor) => mudouLocal(p, campo, valor)}
                  />
                </li>
              ))}
            </ul>
            {podeEditar ? <NovaPergunta parceria={parceria} secao={s.letra} /> : null}
          </div>
        ))}
      </section>

      <section id="lacunas" className="scroll-mt-24 space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Painel de lacunas e follow-ups</h2>
          <p className="text-sm text-apagado">O que ainda falta perguntar ao expert. Some daqui quando a pergunta fica respondida e o follow-up resolvido.</p>
        </div>
        {pendentes.length ? (
          <ul className="divide-y divide-borda overflow-hidden rounded-xl border border-borda bg-cartao">
            {pendentes.map(({ pergunta: p, resposta: r }) => (
              <li key={p.codigo} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
                <a href={`#${p.codigo}`} className="shrink-0 font-semibold underline decoration-borda underline-offset-4 hover:decoration-power sm:w-14">
                  {p.codigo}
                </a>
                <div className="min-w-0 flex-1 text-sm">
                  <p>{p.texto}</p>
                  {r.followup ? <p className="mt-1 text-apagado">Follow-up: {r.followup}</p> : null}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Selo status={r.status} />
                  {r.followup ? <span className="rounded-full border border-borda px-2 py-0.5 text-xs text-apagado">{nomeDoFollowup(r.followup_status)}</span> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-borda bg-cartao p-5 text-sm text-apagado">Nenhuma lacuna. Todas as perguntas estão respondidas.</p>
        )}
      </section>

      <section id="fontes" className="scroll-mt-24 space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Registro de fontes</h2>
          <p className="text-sm text-apagado">Cada transcrição, call ou conversa usada ganha um código (F1, F2…). Use o código no campo Fonte de cada pergunta.</p>
        </div>
        {fontes.length ? (
          <ul className="space-y-2">
            {fontes.map((f) => (
              <li key={f.id} className="grid gap-3 rounded-xl border border-borda bg-cartao p-4 sm:grid-cols-[3rem_9rem_9rem_1fr_10rem_auto] sm:items-end">
                <p className="font-semibold sm:pb-2">{f.codigo}</p>
                {podeEditar ? (
                  <>
                    <label className="block">
                      <span className={ROTULO}>Data</span>
                      <input
                        type="date"
                        defaultValue={f.dia ?? ""}
                        onChange={(e) => salvarFonte(parceria, f.id, "dia", e.target.value)}
                        className={CAMPO}
                      />
                    </label>
                    <label className="block">
                      <span className={ROTULO}>Tipo</span>
                      <select defaultValue={f.tipo} onChange={(e) => salvarFonte(parceria, f.id, "tipo", e.target.value)} className={CAMPO}>
                        {[...new Set([...TIPOS_FONTE, f.tipo].filter(Boolean))].map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </label>
                    <CampoSalvo rotulo="Arquivo / local (link)" curto valor={f.local} podeEditar salvar={(v) => salvarFonte(parceria, f.id, "local", v)} />
                    <CampoSalvo rotulo="Perguntas cobertas" curto valor={f.perguntas} podeEditar dica="P01 a P10" salvar={(v) => salvarFonte(parceria, f.id, "perguntas", v)} />
                    <BotaoApagar texto={`Apagar a fonte ${f.codigo}?`} acao={() => apagarFonte(parceria, f.id)} />
                  </>
                ) : (
                  <>
                    <p className="text-sm sm:pb-2">{f.dia ? f.dia.split("-").reverse().join("/") : "—"}</p>
                    <p className="text-sm sm:pb-2">{f.tipo || "—"}</p>
                    <TextoComLinks texto={f.local} />
                    <p className="text-sm sm:pb-2">{f.perguntas || "—"}</p>
                    <span />
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-apagado">Nenhuma fonte registrada ainda.</p>
        )}
        {podeEditar ? <BotaoCriar texto="+ Registrar fonte" acao={() => novaFonte(parceria)} /> : null}
      </section>

      <section id="livres" className="scroll-mt-24 space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Anotações e links</h2>
          <p className="text-sm text-apagado">Campos livres: o que mais você descobriu sobre o cliente, links úteis, materiais, combinados.</p>
        </div>
        {notas.length ? (
          <ul className="space-y-3">
            {notas.map((n) => (
              <li key={n.id} className="space-y-3 rounded-xl border border-borda bg-cartao p-4">
                {podeEditar ? (
                  <>
                    <div className="flex items-end gap-3">
                      <div className="flex-1">
                        <CampoSalvo rotulo="Título" curto valor={n.titulo} podeEditar dica="Ex.: Links do expert" salvar={(v) => salvarNota(parceria, n.id, "titulo", v)} />
                      </div>
                      <BotaoApagar texto="Apagar este campo?" acao={() => apagarNota(parceria, n.id)} />
                    </div>
                    <CampoSalvo rotulo="Texto" linhas={4} valor={n.texto} podeEditar salvar={(v) => salvarNota(parceria, n.id, "texto", v)} />
                    <LinksDoTexto texto={n.texto} />
                  </>
                ) : (
                  <>
                    <h3 className="font-semibold">{n.titulo || "Sem título"}</h3>
                    <TextoComLinks texto={n.texto} />
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-apagado">Nenhuma anotação ainda.</p>
        )}
        {podeEditar ? <BotaoCriar texto="+ Novo campo" acao={() => novaNota(parceria)} /> : null}
      </section>

      {acessos !== null ? (
        <section id="acessos" className="scroll-mt-24 space-y-3 rounded-xl border border-power/40 bg-cartao p-5">
          <div>
            <h2 className="text-lg font-semibold">Acessos do cliente</h2>
            <p className="text-sm text-apagado">
              Logins e senhas das contas do expert. Só o titular, o apoio e o admin enxergam este campo, e ele não vai no PDF.
            </p>
          </div>
          <CampoSalvo rotulo="Acessos" linhas={5} valor={acessos} podeEditar={podeEditar} salvar={(v) => salvarAcessos(parceria, v)} />
        </section>
      ) : null}
    </div>
  );
}

/** Abaixo do campo em edição, os links dele já clicáveis. */
function LinksDoTexto({ texto }: { texto: string }) {
  const links = texto.match(/https?:\/\/[^\s]+/g);
  if (!links) return null;
  return (
    <ul className="space-y-1 text-sm">
      {links.map((l, i) => (
        <li key={i} className="[overflow-wrap:anywhere]">
          <a href={l} target="_blank" rel="noreferrer" className="underline decoration-power underline-offset-4">
            {l}
          </a>
        </li>
      ))}
    </ul>
  );
}

function BlocoPergunta({
  parceria,
  pergunta: p,
  resposta: r,
  fontes,
  podeEditar,
  mudouLocal,
}: {
  parceria: string;
  pergunta: Pergunta;
  resposta: Resposta;
  fontes: Fonte[];
  podeEditar: boolean;
  mudouLocal: (campo: CampoResposta, valor: string | string[]) => void;
}) {
  const salvar = (campo: CampoResposta) => async (valor: string | string[]) => {
    const res = await salvarResposta(parceria, p.codigo, p.secao, campo, valor);
    if (!res.erro) mudouLocal(campo, valor);
    return res;
  };
  const resumo = r.resposta.trim().split("\n")[0];
  return (
    <details className="group rounded-xl border border-borda bg-cartao">
      <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-3">
        <span className="mt-0.5 shrink-0 font-semibold text-apagado">{p.codigo}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{p.texto}</span>
          {resumo ? <span className="mt-0.5 block truncate text-sm text-apagado group-open:hidden">{resumo}</span> : null}
        </span>
        <Selo status={r.status} />
      </summary>
      <div className="space-y-4 border-t border-borda px-4 py-4">
        <div className="grid gap-4 sm:grid-cols-[12rem_12rem_1fr]">
          <Escolha
            rotulo="Status"
            valor={r.status}
            opcoes={STATUS_RESPOSTA}
            podeEditar={podeEditar}
            salvar={(v) => salvar("status")(v)}
          />
          <CampoSalvo
            rotulo="Fonte"
            curto
            valor={r.fonte}
            podeEditar={podeEditar}
            dica="F1 · 15/12/2026"
            lista={fontes.map((f) => `${f.codigo}${f.dia ? ` · ${f.dia.split("-").reverse().join("/")}` : ""}`)}
            salvar={(v) => salvar("fonte")(v)}
          />
          <Usos valor={r.usos} podeEditar={podeEditar} salvar={(v) => salvar("usos")(v)} />
        </div>
        <CampoSalvo
          rotulo="Resposta organizada"
          linhas={5}
          valor={r.resposta}
          podeEditar={podeEditar}
          dica="Tópicos curtos, na ordem em que o expert falou, com fatos, números, nomes e exemplos. Não interprete nem complete o que ele não disse."
          salvar={(v) => salvar("resposta")(v)}
        />
        <CampoSalvo
          rotulo="Trechos literais"
          linhas={2}
          valor={r.trechos}
          podeEditar={podeEditar}
          dica="De 1 a 3 frases fortes, do jeito que o expert falou"
          salvar={(v) => salvar("trechos")(v)}
        />
        <CampoSalvo
          rotulo="Observações"
          linhas={2}
          valor={r.observacoes}
          podeEditar={podeEditar}
          dica="Dúvidas, divergências, pontos a confirmar antes de usar em público"
          salvar={(v) => salvar("observacoes")(v)}
        />
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <CampoSalvo
            rotulo="Follow-up (pergunta curta para mandar no grupo)"
            linhas={2}
            valor={r.followup}
            podeEditar={podeEditar}
            salvar={(v) => salvar("followup")(v)}
          />
          <Escolha
            rotulo="Situação do follow-up"
            valor={r.followup_status}
            opcoes={STATUS_FOLLOWUP}
            podeEditar={podeEditar}
            salvar={(v) => salvar("followup_status")(v)}
          />
        </div>
        <details className="rounded-lg border border-borda p-3">
          <summary className="cursor-pointer text-sm text-apagado">Transcrição desta pergunta{r.transcricao ? " (preenchida)" : ""}</summary>
          <div className="mt-3">
            <CampoSalvo
              rotulo="Transcrição, como o expert falou"
              linhas={8}
              valor={r.transcricao}
              podeEditar={podeEditar}
              dica="Tire só a propaganda do transcritor e frases que ele inventou"
              salvar={(v) => salvar("transcricao")(v)}
            />
          </div>
        </details>
        {p.extra && podeEditar ? <BotaoApagar texto={`Apagar a pergunta ${p.codigo} e tudo que foi escrito nela?`} rotulo="Apagar pergunta" acao={() => apagarPergunta(parceria, p.codigo)} /> : null}
      </div>
    </details>
  );
}

function Usos({ valor, podeEditar, salvar }: { valor: Uso[]; podeEditar: boolean; salvar: (v: Uso[]) => Promise<Salvo> }) {
  const [marcados, setMarcados] = useState(valor);
  const [estado, setEstado] = useState<Estado>("parado");
  const [erro, setErro] = useState("");
  if (!podeEditar)
    return (
      <div>
        <p className={ROTULO}>Uso na operação</p>
        <p className="text-sm">{valor.length ? valor.map(nomeDoUso).join(" · ") : "—"}</p>
      </div>
    );
  return (
    <fieldset>
      <legend className="mb-1 flex w-full items-baseline justify-between gap-2 text-sm text-apagado">
        <span>Uso na operação</span>
        <Situacao estado={estado} erro={erro} />
      </legend>
      <div className="flex flex-wrap gap-2">
        {USOS.map(([u, nome]) => {
          const ligado = marcados.includes(u);
          return (
            <button
              key={u}
              type="button"
              aria-pressed={ligado}
              onClick={async () => {
                const antes = marcados;
                const novo = ligado ? marcados.filter((x) => x !== u) : [...marcados, u];
                setMarcados(novo);
                setEstado("salvando");
                const r = await salvar(novo);
                if (r.erro) {
                  setMarcados(antes);
                  setEstado("erro");
                  setErro(r.erro);
                } else setEstado("salvo");
              }}
              className={`rounded-full border px-3 py-1 text-xs ${ligado ? "border-power bg-power/20 text-texto" : "border-borda text-apagado hover:text-texto"}`}
            >
              {nome}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function NovaPergunta({ parceria, secao }: { parceria: string; secao: string }) {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, iniciar] = useTransition();
  if (!aberto)
    return (
      <button type="button" onClick={() => setAberto(true)} className="text-sm text-apagado underline hover:text-texto">
        + Pergunta extra nesta seção
      </button>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          const r = await novaPergunta(parceria, secao, texto);
          if (r.erro) setErro(r.erro);
          else {
            setTexto("");
            setAberto(false);
          }
        });
      }}
      className="flex flex-wrap gap-2"
    >
      <input
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        autoFocus
        maxLength={500}
        placeholder="Escreva a pergunta"
        aria-label="Nova pergunta"
        className={`${CAMPO} min-w-0 flex-1`}
      />
      <button type="submit" disabled={enviando} className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125 disabled:opacity-60">
        Adicionar
      </button>
      <button type="button" onClick={() => setAberto(false)} className="rounded-lg border border-borda px-4 py-2 text-sm hover:border-power">
        Cancelar
      </button>
      {erro ? (
        <p className="w-full text-sm text-power-claro" role="alert">
          {erro}
        </p>
      ) : null}
    </form>
  );
}

function BotaoCriar({ texto, acao }: { texto: string; acao: () => Promise<Salvo> }) {
  const [enviando, iniciar] = useTransition();
  const [erro, setErro] = useState("");
  return (
    <div>
      <button
        type="button"
        disabled={enviando}
        onClick={() =>
          iniciar(async () => {
            const r = await acao();
            setErro(r.erro ?? "");
          })
        }
        className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power disabled:opacity-60"
      >
        {enviando ? "Criando…" : texto}
      </button>
      {erro ? (
        <p className="mt-1 text-sm text-power-claro" role="alert">
          {erro}
        </p>
      ) : null}
    </div>
  );
}

function BotaoApagar({ texto, rotulo = "Apagar", acao }: { texto: string; rotulo?: string; acao: () => Promise<Salvo> }) {
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, iniciar] = useTransition();
  const [erro, setErro] = useState("");
  if (!confirmando)
    return (
      <button type="button" onClick={() => setConfirmando(true)} className="pb-2 text-sm text-apagado underline hover:text-power-claro">
        {rotulo}
      </button>
    );
  return (
    <span className="flex flex-wrap items-center gap-2 pb-1 text-sm">
      <span>{texto}</span>
      <button
        type="button"
        disabled={enviando}
        onClick={() =>
          iniciar(async () => {
            const r = await acao();
            if (r.erro) setErro(r.erro);
          })
        }
        className="rounded-lg bg-power px-3 py-1 font-semibold hover:brightness-125 disabled:opacity-60"
      >
        Sim, apagar
      </button>
      <button type="button" onClick={() => setConfirmando(false)} className="rounded-lg border border-borda px-3 py-1 hover:border-power">
        Não
      </button>
      {erro ? <span className="text-power-claro">{erro}</span> : null}
    </span>
  );
}
