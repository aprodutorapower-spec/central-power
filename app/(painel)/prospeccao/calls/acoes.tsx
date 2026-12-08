"use client";

import { useActionState, useState, useTransition } from "react";
import { somarDias } from "@/lib/datas";
import { desistir, marcarPreparo, mudarRetomar, salvarGrupoLink, soltarReserva, transferir, type Resultado } from "../calls-actions";

const VAZIO: Resultado = {};
const CAMPO =
  "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power";
const BOTAO = "rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power";

function Retorno({ r }: { r: Resultado }) {
  if (r.erro)
    return (
      <p className="text-sm text-power-claro" role="alert">
        {r.erro}
      </p>
    );
  if (r.ok)
    return (
      <p className="text-sm text-apagado" role="status">
        {r.ok}
      </p>
    );
  return null;
}

// Abre um pequeno formulário logo abaixo dos botões da linha.
function Abre({ rotulo, children }: { rotulo: string; children: (fechar: () => void) => React.ReactNode }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" className={BOTAO} aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
        {rotulo}
      </button>
      {aberto ? <div className="basis-full">{children(() => setAberto(false))}</div> : null}
    </>
  );
}

export function AcoesDoAceite({
  lead,
  motivos,
  hoje,
}: {
  lead: string;
  motivos: { id: string; texto: string }[];
  hoje: string;
}) {
  const [retomar, acaoRetomar, salvando] = useActionState(mudarRetomar, VAZIO);
  const [desistencia, acaoDesistir, marcando] = useActionState(desistir, VAZIO);

  return (
    <>
      <Abre rotulo="Mudar retomar">
        {() => (
          <form action={acaoRetomar} className="mt-1 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input type="hidden" name="lead" value={lead} />
            <input name="dia" type="date" min={hoje} defaultValue={somarDias(hoje, 1)} aria-label="Dia" className={CAMPO} />
            <input name="hora" type="time" defaultValue="10:00" aria-label="Hora" className={CAMPO} />
            <button disabled={salvando} className="rounded-lg bg-power px-4 py-2 text-sm font-semibold disabled:opacity-50">
              Salvar
            </button>
            <div className="sm:col-span-3">
              <Retorno r={retomar} />
            </div>
          </form>
        )}
      </Abre>
      <Abre rotulo="Desistiu">
        {() => (
          <form action={acaoDesistir} className="mt-1 grid gap-2 sm:grid-cols-[1fr_auto]">
            <input type="hidden" name="lead" value={lead} />
            <select name="motivo" required defaultValue="" aria-label="Motivo" className={CAMPO}>
              <option value="" disabled>
                Motivo
              </option>
              {motivos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.texto}
                </option>
              ))}
            </select>
            <button disabled={marcando} className="rounded-lg bg-power px-4 py-2 text-sm font-semibold disabled:opacity-50">
              Confirmar
            </button>
            <div className="sm:col-span-2">
              <Retorno r={desistencia} />
            </div>
          </form>
        )}
      </Abre>
    </>
  );
}

export function Transferir({ lead, sdrs }: { lead: string; sdrs: { id: string; nome: string }[] }) {
  const [r, acao, enviando] = useActionState(transferir, VAZIO);
  if (!sdrs.length) return null;
  return (
    <Abre rotulo="Transferir">
      {() => (
        <form action={acao} className="mt-1 grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
          <input type="hidden" name="lead" value={lead} />
          <select name="para" required defaultValue="" aria-label="Para qual SDR" className={CAMPO}>
            <option value="" disabled>
              Para quem
            </option>
            {sdrs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
          <input name="recado" placeholder="Recado (opcional)" aria-label="Recado" className={CAMPO} />
          <button disabled={enviando} className="rounded-lg bg-power px-4 py-2 text-sm font-semibold disabled:opacity-50">
            Transferir
          </button>
          <div className="sm:col-span-3">
            <Retorno r={r} />
          </div>
        </form>
      )}
    </Abre>
  );
}

export function SoltarReserva({ id }: { id: string }) {
  const [r, setR] = useState<Resultado>(VAZIO);
  const [soltando, soltar] = useTransition();
  return (
    <>
      <button
        type="button"
        disabled={soltando}
        onClick={() => soltar(async () => setR(await soltarReserva(id)))}
        className={BOTAO}
      >
        {soltando ? "Soltando…" : "Soltar horário"}
      </button>
      {r.erro ? <Retorno r={r} /> : null}
    </>
  );
}

// Preparação da call: a SDR marca cada passo; o closer vê no CRM.
const PASSOS_PREPARO = [
  ["grupo", "Grupo criado"],
  ["link", "Link da call enviado"],
  ["confirmada", "Call confirmada"],
] as const;
type ItemPreparo = (typeof PASSOS_PREPARO)[number][0];

export function Preparo({
  lead,
  inicial,
  grupoLink,
}: {
  lead: string;
  inicial: Record<ItemPreparo, boolean>;
  grupoLink: string;
}) {
  const [feito, setFeito] = useState(inicial);
  const [erro, setErro] = useState("");
  const [, ir] = useTransition();
  const [r, salvar] = useActionState(salvarGrupoLink, VAZIO);
  const [link, setLink] = useState(grupoLink);

  function trocar(item: ItemPreparo) {
    const novo = !feito[item];
    setFeito((f) => ({ ...f, [item]: novo }));
    setErro("");
    ir(async () => {
      const res = await marcarPreparo(lead, item, novo);
      if (res.erro) {
        setFeito((f) => ({ ...f, [item]: !novo }));
        setErro(res.erro);
      }
    });
  }

  return (
    <div className="basis-full space-y-2 rounded-lg bg-cartao-2 p-3">
      <p className="text-xs text-apagado">Preparação da call</p>
      <div className="flex flex-wrap gap-2">
        {PASSOS_PREPARO.map(([item, rotulo]) => (
          <button
            key={item}
            type="button"
            aria-pressed={feito[item]}
            onClick={() => trocar(item)}
            className={`touch-manipulation select-none rounded-lg border px-3 py-1.5 text-sm ${
              feito[item] ? "border-ok/60 text-ok" : "border-borda text-apagado hover:border-power"
            }`}
          >
            {feito[item] ? "✓ " : "○ "}
            {rotulo}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const dados = new FormData(e.currentTarget);
          ir(() => salvar(dados));
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <input type="hidden" name="lead" value={lead} />
        <input
          name="link"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="Link do grupo de WhatsApp (opcional)"
          className={`${CAMPO} min-w-0 flex-1`}
        />
        <button type="submit" className={BOTAO}>
          Salvar link
        </button>
      </form>
      {erro ? <p className="text-sm text-power-claro">{erro}</p> : <Retorno r={r} />}
    </div>
  );
}
