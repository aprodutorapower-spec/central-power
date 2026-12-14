"use client";

import { useActionState, useState, useTransition } from "react";
import {
  DIAS_SEMANA,
  FAIXA_PADRAO,
  horariosDaFaixa,
  juntarFaixas,
  MAXIMO_FAIXAS_DIA,
  PASSO_MINUTOS,
  type Faixa,
} from "@/lib/agenda-closers";
import { somarDias } from "@/lib/datas";
import { bloquear, desbloquear, liberarNoDia, salvarHorarios, tirarLiberacao, type Resultado } from "./actions";

const VAZIO: Resultado = {};
const CAMPO =
  "rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power";
// Segunda primeiro, domingo por último.
const ORDEM = [1, 2, 3, 4, 5, 6, 0];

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

type Linha = Faixa & { chave: number };

export function EditorDeHorarios({
  closer,
  iniciais,
  duracao: duracaoInicial,
  intervalo: intervaloInicial,
}: {
  closer: string;
  iniciais: Faixa[];
  duracao: number;
  intervalo: number;
}) {
  const [linhas, setLinhas] = useState<Linha[]>(() => iniciais.map((f, i) => ({ ...f, chave: i })));
  const [duracao, setDuracao] = useState(duracaoInicial);
  const [intervalo, setIntervalo] = useState(intervaloInicial);
  const [proxima, setProxima] = useState(iniciais.length);
  const [r, setR] = useState<Resultado>(VAZIO);
  const [salvando, salvar] = useTransition();
  const semFaixas = linhas.length === 0;

  const mudar = (chave: number, campo: "inicio" | "fim", valor: string) =>
    setLinhas((l) => l.map((x) => (x.chave === chave ? { ...x, [campo]: valor } : x)));
  const adicionar = (dia: number) => {
    const doDia = linhas.filter((l) => l.dia === dia);
    const ultima = doDia.at(-1);
    setLinhas((l) => [
      ...l,
      ultima
        ? { dia, inicio: ultima.fim, fim: ultima.fim < "23:00" ? `${String(Number(ultima.fim.slice(0, 2)) + 1).padStart(2, "0")}${ultima.fim.slice(2)}` : "23:55", chave: proxima }
        : { dia, ...FAIXA_PADRAO, chave: proxima },
    ]);
    setProxima((p) => p + 1);
    setR(VAZIO);
  };
  const tirar = (chave: number) => setLinhas((l) => l.filter((x) => x.chave !== chave));

  function enviar() {
    setR(VAZIO);
    const faixas = linhas.map(({ dia, inicio, fim }) => ({ dia, inicio, fim }));
    salvar(async () => {
      const resposta = await salvarHorarios(closer, faixas, duracao, intervalo);
      setR(resposta);
      if (resposta.ok) {
        // Mostra as faixas como o banco guardou (juntas).
        const juntas = juntarFaixas(faixas);
        setLinhas(juntas.map((f, i) => ({ ...f, chave: i })));
        setProxima(juntas.length);
      }
    });
  }

  return (
    <section className="mt-6 space-y-4">
      <div className="flex flex-wrap gap-4 rounded-xl border border-borda bg-cartao p-4">
        <label className="text-sm">
          <span className="mb-1 block text-apagado">Duração da call (min)</span>
          <input
            type="number"
            min={15}
            max={180}
            step={5}
            value={duracao}
            onChange={(e) => setDuracao(Number(e.target.value))}
            className={`${CAMPO} w-28`}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-apagado">Intervalo depois (min)</span>
          <input
            type="number"
            min={0}
            max={60}
            step={5}
            value={intervalo}
            onChange={(e) => setIntervalo(Number(e.target.value))}
            className={`${CAMPO} w-28`}
          />
        </label>
      </div>

      {semFaixas ? (
        <p className="rounded-lg bg-cartao-2 px-3 py-2 text-sm text-apagado">
          Nenhuma faixa salva: vale segunda a sexta das 9h às 19h. Adicione faixas para mudar.
        </p>
      ) : null}

      <ul className="divide-y divide-borda rounded-xl border border-borda bg-cartao">
        {ORDEM.map((dia) => {
          const doDia = linhas.filter((l) => l.dia === dia);
          const horarios = juntarFaixas(doDia).flatMap((f) => horariosDaFaixa(f.inicio, f.fim, duracao, intervalo));
          return (
            <li key={dia} className="p-4" aria-label={DIAS_SEMANA[dia]}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">{DIAS_SEMANA[dia]}</h3>
                <button
                  type="button"
                  disabled={doDia.length >= MAXIMO_FAIXAS_DIA}
                  onClick={() => adicionar(dia)}
                  className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power disabled:opacity-40"
                >
                  + Faixa
                </button>
              </div>
              {doDia.length ? (
                <div className="mt-2 space-y-2">
                  {doDia.map((l) => (
                    <div key={l.chave} className="flex flex-wrap items-center gap-2 text-sm">
                      das
                      <input
                        type="time"
                        step={PASSO_MINUTOS * 60}
                        value={l.inicio}
                        onChange={(e) => mudar(l.chave, "inicio", e.target.value)}
                        aria-label={`${DIAS_SEMANA[dia]}: início`}
                        className={CAMPO}
                      />
                      às
                      <input
                        type="time"
                        step={PASSO_MINUTOS * 60}
                        value={l.fim}
                        onChange={(e) => mudar(l.chave, "fim", e.target.value)}
                        aria-label={`${DIAS_SEMANA[dia]}: fim`}
                        className={CAMPO}
                      />
                      <button
                        type="button"
                        onClick={() => tirar(l.chave)}
                        className="px-2 py-1 text-apagado hover:text-power-claro"
                      >
                        Tirar
                      </button>
                    </div>
                  ))}
                  <p className="text-xs text-apagado">
                    {horarios.length
                      ? `Calls às ${horarios.join(", ")}`
                      : "Nenhuma call cabe nessas faixas."}
                  </p>
                </div>
              ) : (
                <p className="mt-1 text-sm text-apagado">{semFaixas && dia >= 1 && dia <= 5 ? "9h às 19h (padrão)" : "Sem atendimento"}</p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-apagado">
        Horários de {PASSO_MINUTOS} em {PASSO_MINUTOS} minutos. As calls começam no início de cada faixa e só entram
        se couberem inteiras. Faixas que se encostam viram uma ao salvar.
      </p>
      <button
        type="button"
        onClick={enviar}
        disabled={salvando}
        className="w-full rounded-lg bg-power py-3 font-semibold hover:brightness-125 disabled:opacity-50"
      >
        {salvando ? "Salvando…" : "Salvar horários"}
      </button>
      <Retorno r={r} />
    </section>
  );
}

export function Bloqueios({
  closer,
  hoje,
  lista,
}: {
  closer: string;
  hoje: string;
  lista: { id: string; texto: string }[];
}) {
  const [r, acao, enviando] = useActionState(bloquear, VAZIO);
  const [rTirar, setRTirar] = useState<Resultado>(VAZIO);
  const [tirando, tirar] = useTransition();

  return (
    <section className="mt-10">
      <h2 className="font-semibold">Bloquear horário</h2>
      <p className="text-sm text-apagado">
        Para tirar um horário de um dia só (consulta, compromisso). Com a Google Agenda conectada, o bloqueio
        também vira um evento &quot;Bloqueado&quot; lá, e o que for bloqueado direto no Google aparece aqui.
      </p>
      <form action={acao} className="mt-3 grid gap-2 rounded-xl border border-borda bg-cartao p-4 sm:grid-cols-[1.2fr_1fr_1fr_1.5fr_auto]">
        <input type="hidden" name="closer" value={closer} />
        <input name="dia" type="date" required min={hoje} defaultValue={somarDias(hoje, 1)} aria-label="Dia" className={CAMPO} />
        <input name="de" type="time" required defaultValue="12:00" aria-label="Das" className={CAMPO} />
        <input name="ate" type="time" required defaultValue="13:00" aria-label="Até" className={CAMPO} />
        <input name="motivo" placeholder="Motivo (opcional)" aria-label="Motivo" className={CAMPO} />
        <button disabled={enviando} className="rounded-lg bg-power px-4 py-2 text-sm font-semibold disabled:opacity-50">
          Bloquear
        </button>
        <div className="sm:col-span-5">
          <Retorno r={r} />
        </div>
      </form>
      {lista.length ? (
        <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
          {lista.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-4 p-3">
              <span>{b.texto}</span>
              <button
                type="button"
                disabled={tirando}
                onClick={() => tirar(async () => setRTirar(await desbloquear(b.id)))}
                className="text-apagado hover:text-power-claro disabled:opacity-50"
              >
                Desbloquear
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-2">
        <Retorno r={rTirar} />
      </div>
    </section>
  );
}

// Horário extra num dia só: as faixas acima valem toda semana; isto vale só no
// dia escolhido (pedido do time, 14/12/2026).
export function LiberarNoDia({
  closer,
  hoje,
  lista,
}: {
  closer: string;
  hoje: string;
  lista: { id: string; texto: string }[];
}) {
  const [r, acao, enviando] = useActionState(liberarNoDia, VAZIO);
  const [rTirar, setRTirar] = useState<Resultado>(VAZIO);
  const [tirando, tirar] = useTransition();

  return (
    <section className="mt-10">
      <h2 className="font-semibold">Liberar horário só num dia</h2>
      <p className="text-sm text-apagado">
        Para abrir um horário extra só naquele dia, sem mexer nos horários da semana acima. As calls se encaixam nesse
        período pela duração e pelo intervalo de sempre.
      </p>
      <form action={acao} className="mt-3 grid gap-2 rounded-xl border border-borda bg-cartao p-4 sm:grid-cols-[1.2fr_1fr_1fr_auto]">
        <input type="hidden" name="closer" value={closer} />
        <input name="dia" type="date" required min={hoje} defaultValue={somarDias(hoje, 1)} aria-label="Dia" className={CAMPO} />
        <input name="de" type="time" required defaultValue="18:00" aria-label="Das" className={CAMPO} />
        <input name="ate" type="time" required defaultValue="20:00" aria-label="Até" className={CAMPO} />
        <button disabled={enviando} className="rounded-lg bg-power px-4 py-2 text-sm font-semibold disabled:opacity-50">
          Liberar
        </button>
        <div className="sm:col-span-4">
          <Retorno r={r} />
        </div>
      </form>
      {lista.length ? (
        <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
          {lista.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-4 p-3">
              <span className="text-ok">{b.texto}</span>
              <button
                type="button"
                disabled={tirando}
                onClick={() => tirar(async () => setRTirar(await tirarLiberacao(b.id)))}
                className="text-apagado hover:text-power-claro disabled:opacity-50"
              >
                Tirar
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-2">
        <Retorno r={rTirar} />
      </div>
    </section>
  );
}
