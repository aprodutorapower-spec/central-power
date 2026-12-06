"use client";

import { useActionState, useEffect, useState } from "react";
import { somarDias } from "@/lib/datas";
import {
  gradeDeHorarios,
  ORIGENS,
  PERFIS_ORIGEM,
  retomarPadrao,
  situacaoDoHorario,
} from "@/lib/vendas";
import { agendar, horariosOcupados, type Resultado } from "../calls-actions";

const VAZIO: Resultado = {};
const CAMPO =
  "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 outline-none focus:border-power";
const ROTULO = "mb-1 block text-sm text-apagado";
const DIAS_A_FRENTE = 14;
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

type Props = {
  closers: { id: string; nome: string }[];
  hoje: string;
  lead: { id: string; closer_id: string | null } | null;
  remarcar: boolean;
};

export function FormularioAgendar({ closers, hoje, lead, remarcar }: Props) {
  const [resultado, acao, enviando] = useActionState(agendar, VAZIO);
  const [modo, setModo] = useState<"horario" | "sem-horario">("horario");
  const [closer, setCloser] = useState(
    lead?.closer_id && closers.some((c) => c.id === lead.closer_id) ? lead.closer_id : (closers[0]?.id ?? ""),
  );
  const [dia, setDia] = useState(hoje);
  const [hora, setHora] = useState("");
  const [ocupados, setOcupados] = useState<{ closer_id: string; inicio: string }[]>([]);
  const [agora, setAgora] = useState(() => new Date());
  const retomar = retomarPadrao(hoje);

  useEffect(() => {
    let vivo = true;
    horariosOcupados(dia).then((lista) => {
      if (vivo) {
        setOcupados(lista);
        setAgora(new Date());
      }
    });
    return () => {
      vivo = false;
    };
  }, [dia]);

  const daCloser = ocupados.filter((o) => o.closer_id === closer).map((o) => o.inicio);
  const grade = gradeDeHorarios().map((h) => ({ hora: h, situacao: situacaoDoHorario(dia, h, daCloser, agora) }));
  const dias = Array.from({ length: DIAS_A_FRENTE }, (_, i) => somarDias(hoje, i));
  const novo = !lead;

  return (
    <form action={acao} className="mt-6 space-y-5">
      {lead ? <input type="hidden" name="lead" value={lead.id} /> : null}
      {remarcar ? <input type="hidden" name="remarcar" value="sim" /> : null}
      <input type="hidden" name="modo" value={modo} />

      {novo ? (
        <section className="space-y-3 rounded-xl border border-borda bg-cartao p-4">
          <h2 className="font-semibold">Dados do lead</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className={ROTULO}>Nome *</span>
              <input name="nome" required className={CAMPO} />
            </label>
            <label>
              <span className={ROTULO}>WhatsApp *</span>
              <input name="whatsapp" required inputMode="tel" className={CAMPO} />
            </label>
            <label>
              <span className={ROTULO}>Instagram</span>
              <input name="instagram" placeholder="@" className={CAMPO} />
            </label>
            <label>
              <span className={ROTULO}>E-mail (recebe o convite da call)</span>
              <input name="email" type="email" className={CAMPO} />
            </label>
            <label>
              <span className={ROTULO}>Origem</span>
              <select name="origem" defaultValue="seguidor" className={CAMPO}>
                {ORIGENS.map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={ROTULO}>Perfil</span>
              <select name="perfil" defaultValue="" className={CAMPO}>
                <option value="">Sem perfil</option>
                {PERFIS_ORIGEM.map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block">
            <span className={ROTULO}>Observação</span>
            <textarea name="observacao" rows={2} className={CAMPO} />
          </label>
        </section>
      ) : remarcar ? (
        <label className="block">
          <span className={ROTULO}>Motivo da remarcação</span>
          <input name="motivo" placeholder="Ex.: pediu para mudar o dia" className={CAMPO} />
        </label>
      ) : null}

      {novo ? (
        <div className="grid grid-cols-2 rounded-xl border border-borda bg-cartao p-1 text-sm">
          {(
            [
              ["horario", "Escolheu horário"],
              ["sem-horario", "Aceitou, sem horário"],
            ] as const
          ).map(([id, rotulo]) => (
            <button
              key={id}
              type="button"
              aria-pressed={modo === id}
              onClick={() => setModo(id)}
              className={`rounded-lg py-2 ${modo === id ? "bg-cartao-2 font-semibold" : "text-apagado"}`}
            >
              {rotulo}
            </button>
          ))}
        </div>
      ) : null}

      {modo === "horario" ? (
        <section className="space-y-4 rounded-xl border border-borda bg-cartao p-4">
          <h2 className="font-semibold">Horário da call</h2>
          <label className="block">
            <span className={ROTULO}>Closer</span>
            <select name="closer" value={closer} onChange={(e) => setCloser(e.target.value)} className={CAMPO}>
              {closers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
          <div>
            <span className={ROTULO}>Dia</span>
            <input type="hidden" name="dia" value={dia} />
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {dias.map((d) => {
                const data = new Date(`${d}T12:00:00Z`);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={dia === d}
                    onClick={() => {
                      setDia(d);
                      setHora("");
                    }}
                    className={`toque-livre flex min-h-14 min-w-14 shrink-0 flex-col items-center justify-center rounded-lg border text-sm ${
                      dia === d ? "border-power bg-cartao-2 font-semibold" : "border-borda text-apagado"
                    }`}
                  >
                    <span className="text-xs">{d === hoje ? "Hoje" : SEMANA[data.getUTCDay()]}</span>
                    <span>{d.slice(8)}/{d.slice(5, 7)}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <span className={ROTULO}>Horário (de Brasília)</span>
            <input type="hidden" name="hora" value={hora} />
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {grade.map(({ hora: h, situacao }) => (
                <button
                  key={h}
                  type="button"
                  disabled={situacao !== "livre"}
                  aria-pressed={hora === h}
                  onClick={() => setHora(h)}
                  title={situacao === "ocupado" ? "Closer com call nesse horário" : undefined}
                  className={`toque-livre min-h-11 rounded-lg border text-sm tabular-nums disabled:cursor-not-allowed ${
                    hora === h
                      ? "border-power bg-power font-semibold"
                      : situacao === "livre"
                        ? "border-borda hover:border-power"
                        : situacao === "ocupado"
                          ? "border-borda text-apagado line-through opacity-60"
                          : "border-transparent text-apagado opacity-30"
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-apagado">
              Riscado: a closer já tem call perto desse horário. Apagado: menos de 2 horas daqui.
            </p>
          </div>
        </section>
      ) : (
        <section className="grid gap-3 rounded-xl border border-borda bg-cartao p-4 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Quando retomar a conversa</h2>
          <label>
            <span className={ROTULO}>Dia</span>
            <input name="retomar_dia" type="date" defaultValue={retomar.data} min={hoje} className={CAMPO} />
          </label>
          <label>
            <span className={ROTULO}>Hora</span>
            <input name="retomar_hora" type="time" defaultValue={retomar.hora} className={CAMPO} />
          </label>
          <p className="text-xs text-apagado sm:col-span-2">
            O lead fica com você em Minhas calls, em &quot;Aceitaram sem agenda&quot;.
          </p>
        </section>
      )}

      {resultado.erro ? (
        <p className="text-sm text-power-claro" role="alert">
          {resultado.erro}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={enviando || (modo === "horario" && !hora)}
        className="w-full rounded-lg bg-power py-3 font-semibold hover:brightness-125 disabled:opacity-50"
      >
        {enviando
          ? "Salvando…"
          : modo === "sem-horario"
            ? "Registrar aceite"
            : remarcar
              ? "Remarcar call"
              : hora
                ? `Agendar para ${dia.slice(8)}/${dia.slice(5, 7)} às ${hora}`
                : "Escolha um horário"}
      </button>
    </form>
  );
}
