"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import {
  DIAS_DA_AGENDA,
  RESERVA_MINUTOS,
  RESERVA_PADRAO,
  sugerirHorario,
  type Horario,
} from "@/lib/agenda-closers";
import { diaDe, somarDias } from "@/lib/datas";
import { SEM_CORRECAO } from "@/lib/instagram";
import { formatarQuando, ORIGENS, PERFIS_ORIGEM, retomarPadrao } from "@/lib/vendas";
import { CampoInstagram } from "../../instagram";
import { agendar, liberarHorario, reservar, type Resultado } from "../calls-actions";

const VAZIO: Resultado = {};
const CAMPO =
  "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 outline-none focus:border-power";
const ROTULO = "mb-1 block text-sm text-apagado";
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const diaMes = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const horaDe = (instante: string) => formatarQuando(instante).split(", ")[1];

type Props = {
  closers: { id: string; nome: string }[];
  horarios: Horario[];
  hoje: string;
  lead: { id: string } | null;
  remarcar: boolean;
  reserva: { id: string; closer_id: string; inicio: string; nome: string; whatsapp: string } | null;
};

export function FormularioAgendar({ closers, horarios, hoje, lead, remarcar, reserva }: Props) {
  const [resultado, acao, enviando] = useActionState(agendar, VAZIO);
  // A reserva não usa o envio do formulário: o React limparia os campos depois,
  // e a SDR perderia nome e WhatsApp antes de agendar.
  const formulario = useRef<HTMLFormElement>(null);
  const [reservado, setReservado] = useState<Resultado>(VAZIO);
  const [reservando, iniciarReserva] = useTransition();
  const segurar = () =>
    iniciarReserva(async () => {
      if (formulario.current) setReservado(await reservar(VAZIO, new FormData(formulario.current)));
    });
  const [modo, setModo] = useState<"horario" | "sem-horario">("horario");
  const [filtro, setFiltro] = useState("");
  const [escolhido, setEscolhido] = useState<{ closer: string; inicio: string } | null>(
    reserva ? { closer: reserva.closer_id, inicio: reserva.inicio } : null,
  );
  const [dia, setDia] = useState(reserva ? diaDe(reserva.inicio) : hoje);
  const retomar = retomarPadrao(hoje);
  const novo = !lead;
  const nomes = Object.fromEntries(closers.map((c) => [c.id, c.nome]));

  const visiveis = horarios.filter((h) => (!filtro || h.closer_id === filtro) && nomes[h.closer_id]);
  const sugestao = sugerirHorario(visiveis, nomes);
  const dias = Array.from({ length: DIAS_DA_AGENDA }, (_, i) => somarDias(hoje, i));
  // Sete dias por vez; mudar de semana já cai no primeiro dia com horário livre.
  const semana = Math.max(0, Math.floor(dias.indexOf(dia) / 7));
  const diasDaSemana = dias.slice(semana * 7, semana * 7 + 7);
  const irParaSemana = (s: number) => {
    const alvo = dias.slice(s * 7, s * 7 + 7);
    setDia(alvo.find((d) => livresNoDia(d) > 0) ?? alvo[0]);
  };
  const doDia = visiveis.filter((h) => diaDe(h.inicio) === dia && h.situacao !== "passou");
  const livresNoDia = (d: string) =>
    visiveis.filter((h) => diaDe(h.inicio) === d && (h.situacao === "livre")).length;
  const porCloser = closers
    .filter((c) => !filtro || c.id === filtro)
    .map((c) => ({ ...c, horarios: doDia.filter((h) => h.closer_id === c.id) }));
  const erro = resultado.erro ?? reservado.erro;

  return (
    <form ref={formulario} action={acao} className="mt-6 space-y-5">
      {lead ? <input type="hidden" name="lead" value={lead.id} /> : null}
      {remarcar ? <input type="hidden" name="remarcar" value="sim" /> : null}
      <input type="hidden" name="modo" value={modo} />
      <input type="hidden" name="closer" value={escolhido?.closer ?? ""} />
      <input type="hidden" name="inicio" value={escolhido?.inicio ?? ""} />

      {novo ? (
        <section className="space-y-3 rounded-xl border border-borda bg-cartao p-4">
          <h2 className="font-semibold">Dados do lead</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className={ROTULO}>Nome *</span>
              <input name="nome" required {...SEM_CORRECAO} defaultValue={reserva?.nome} className={CAMPO} />
            </label>
            <label>
              <span className={ROTULO}>WhatsApp *</span>
              <input name="whatsapp" required inputMode="tel" autoComplete="off" defaultValue={reserva?.whatsapp} className={CAMPO} />
            </label>
            <label>
              <span className={ROTULO}>Instagram</span>
              <CampoInstagram />
            </label>
            <label>
              <span className={ROTULO}>E-mail (recebe o convite da call)</span>
              <input name="email" type="email" {...SEM_CORRECAO} className={CAMPO} />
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
            <textarea name="observacao" rows={2} {...SEM_CORRECAO} className={CAMPO} />
          </label>
        </section>
      ) : remarcar ? (
        <label className="block">
          <span className={ROTULO}>Motivo da remarcação</span>
          <input name="motivo" placeholder="Ex.: pediu para mudar o dia" className={CAMPO} />
        </label>
      ) : null}

      {novo && !reserva ? (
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
            <select value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Closer" className={CAMPO}>
              <option value="">Todos os closers</option>
              {closers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>

          {sugestao ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-cartao-2 px-3 py-2 text-sm">
              <span>
                Mais próximo livre: <span className="font-semibold">{formatarQuando(sugestao.inicio)}</span> com{" "}
                {nomes[sugestao.closer_id]}
              </span>
              <button
                type="button"
                onClick={() => {
                  setEscolhido({ closer: sugestao.closer_id, inicio: sugestao.inicio });
                  setDia(diaDe(sugestao.inicio));
                }}
                className="rounded-lg border border-borda px-3 py-1.5 hover:border-power"
              >
                Usar este
              </button>
            </div>
          ) : (
            <p className="rounded-lg bg-cartao-2 px-3 py-2 text-sm text-apagado">
              Nenhum horário livre nas próximas sete semanas.
            </p>
          )}

          <div>
            <span className={ROTULO}>Dia</span>
            <div className="mb-2 flex items-center gap-2">
              <button
                type="button"
                aria-label="Semana anterior"
                disabled={semana === 0}
                onClick={() => irParaSemana(semana - 1)}
                className="toque-livre flex size-11 items-center justify-center rounded-full border border-borda text-lg hover:border-power disabled:opacity-30"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Próxima semana"
                disabled={(semana + 1) * 7 >= dias.length}
                onClick={() => irParaSemana(semana + 1)}
                className="toque-livre flex size-11 items-center justify-center rounded-full border border-borda text-lg hover:border-power disabled:opacity-30"
              >
                ›
              </button>
              <span className="text-sm font-semibold tabular-nums">
                {diaMes(diasDaSemana[0])} a {diaMes(diasDaSemana[diasDaSemana.length - 1])}
              </span>
            </div>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {diasDaSemana.map((d) => {
                const livres = livresNoDia(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={dia === d}
                    onClick={() => setDia(d)}
                    className={`toque-livre flex min-h-16 min-w-14 shrink-0 flex-col items-center justify-center rounded-lg border text-sm ${
                      dia === d ? "border-power bg-cartao-2 font-semibold" : "border-borda text-apagado"
                    } ${livres ? "" : "opacity-50"}`}
                  >
                    <span className="text-xs">{d === hoje ? "Hoje" : SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]}</span>
                    <span>
                      {diaMes(d)}
                    </span>
                    <span className="text-[10px] font-normal">{livres} livres</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4">
            {porCloser.map((c) => (
              <div key={c.id}>
                <p className="mb-1 text-sm font-semibold">{c.nome}</p>
                {c.horarios.length ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {c.horarios.map((h) => {
                      const ativo = escolhido?.closer === h.closer_id && escolhido.inicio === h.inicio;
                      const pode = h.situacao === "livre";
                      return (
                        <button
                          key={h.inicio}
                          type="button"
                          disabled={!pode}
                          aria-pressed={ativo}
                          onClick={() => setEscolhido({ closer: h.closer_id, inicio: h.inicio })}
                          title={h.situacao === "reservado" ? `Reservado por ${h.reservado_por}` : undefined}
                          className={`toque-livre flex min-h-11 flex-col items-center justify-center rounded-lg border px-1 text-sm tabular-nums disabled:cursor-not-allowed ${
                            ativo
                              ? "border-power bg-power font-semibold"
                              : h.minha
                                ? "border-power"
                                : pode
                                  ? "border-borda hover:border-power"
                                  : "border-borda text-apagado opacity-60"
                          }`}
                        >
                          <span className={h.situacao === "ocupado" ? "line-through" : ""}>{horaDe(h.inicio)}</span>
                          {h.minha ? <span className="text-[10px]">sua reserva</span> : null}
                          {h.situacao === "reservado" ? (
                            <span className="max-w-full truncate text-[10px]">{h.reservado_por}</span>
                          ) : null}
                          {h.situacao === "ausente" ? <span className="text-[10px]">ausente</span> : null}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-apagado">Sem horários neste dia.</p>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-apagado">
            Riscado: já tem call. Com nome embaixo: outra SDR está segurando. Horários a menos de 2 horas não aparecem.
          </p>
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

      {erro ? (
        <p className="text-sm text-power-claro" role="alert">
          {erro}
        </p>
      ) : null}
      {reservado.ok && !resultado.erro ? (
        <p className="text-sm text-ok" role="status">
          {reservado.ok}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={enviando || reservando || (modo === "horario" && !escolhido)}
        className="w-full rounded-lg bg-power py-3 font-semibold hover:brightness-125 disabled:opacity-50"
      >
        {enviando
          ? "Salvando…"
          : modo === "sem-horario"
            ? "Registrar aceite"
            : !escolhido
              ? "Escolha um horário"
              : `${remarcar ? "Remarcar" : "Agendar"} para ${formatarQuando(escolhido.inicio)} com ${nomes[escolhido.closer]}`}
      </button>

      {modo === "horario" && novo ? (
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
          <span className="text-apagado">Lead ainda decidindo?</span>
          <select name="minutos" defaultValue={RESERVA_PADRAO} aria-label="Por quanto tempo" className="rounded-lg border border-borda bg-cartao-2 px-2 py-1.5">
            {RESERVA_MINUTOS.map((m) => (
              <option key={m} value={m}>
                {m < 60 ? `${m} min` : `${m / 60}h`}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={segurar}
            disabled={!escolhido || reservando || enviando}
            className="rounded-lg border border-borda px-3 py-1.5 hover:border-power disabled:opacity-50"
          >
            {reservando ? "Reservando…" : "Segurar este horário"}
          </button>
        </div>
      ) : null}
    </form>
  );
}

// Remarcação sem horário novo: o lead ainda vai ver outro dia.
export function LiberarHorario({ lead }: { lead: string }) {
  const [estado, acao, enviando] = useActionState<Resultado, FormData>(liberarHorario, {});
  const [aberto, setAberto] = useState(false);
  return (
    <section className="mt-8 rounded-xl border border-borda bg-cartao p-4">
      <h2 className="font-semibold">O lead ainda não escolheu outro horário?</h2>
      <p className="mt-1 text-sm text-apagado">
        Libere o horário: a call sai da agenda do closer (e da Google Agenda dele) e o lead fica em &quot;Calls para
        marcar&quot; até você combinar o novo horário.
      </p>
      {aberto ? (
        <form action={acao} className="mt-3 space-y-3">
          <input type="hidden" name="lead" value={lead} />
          <label className="block">
            <span className={ROTULO}>Motivo</span>
            <input name="motivo" placeholder="Ex.: vai ver a agenda e me avisa" className={CAMPO} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={enviando} className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125 disabled:opacity-60">
              {enviando ? "Liberando..." : "Sim, liberar o horário"}
            </button>
            <button type="button" onClick={() => setAberto(false)} className="rounded-lg border border-borda px-4 py-2 hover:border-power">
              Cancelar
            </button>
          </div>
          {estado.erro ? <p className="text-sm text-power-claro">{estado.erro}</p> : null}
        </form>
      ) : (
        <button type="button" onClick={() => setAberto(true)} className="mt-3 rounded-lg border border-borda px-4 py-2 text-sm hover:border-power">
          Liberar o horário e marcar depois
        </button>
      )}
    </section>
  );
}
