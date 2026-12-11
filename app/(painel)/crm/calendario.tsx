"use client";

// Visão de calendário do CRM (Ricardo, 11/12/2026): a semana com as calls nos
// horários. Clicar abre a mesma ficha do quadro. No celular vira lista por dia.
import { useState } from "react";
import { callsDoDia, faixaDeHoras, MINUTOS_DA_CALL } from "@/lib/calendario-crm";
import { NOME_STATUS } from "@/lib/vendas";
import { Ficha, type LeadDoQuadro, type Motivo, type OfertaDaVenda, type Pedido } from "./quadro";

const ALTURA_HORA = 56; // px por hora na grade
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const HORA_BR = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

// Cor pelo status: a call que ainda vai acontecer em destaque; o que já foi, discreto.
function estilo(l: LeadDoQuadro) {
  if (l.efetivo === "agendado") return "border-power bg-power/25";
  if (l.efetivo === "aguardando") return "border-power/60 bg-cartao-2";
  if (l.efetivo === "venda") return "border-texto/60 bg-cartao-2 font-semibold";
  if (l.efetivo === "perdido" || l.efetivo === "noshow" || l.efetivo === "remarcar") return "border-borda bg-cartao-2 opacity-50";
  return "border-borda bg-cartao-2";
}

function Cartao({
  l,
  compacto,
  abrir,
  mostrarCloser,
}: {
  l: LeadDoQuadro;
  compacto?: boolean;
  abrir: (id: string) => void;
  mostrarCloser: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => abrir(l.id)}
      title={`${l.nome} · ${NOME_STATUS[l.efetivo]}`}
      className={`h-full w-full overflow-hidden rounded-md border px-1.5 py-1 text-left text-xs leading-tight hover:border-power ${estilo(l)}`}
    >
      <span className="block tabular-nums text-apagado">{l.inicio ? HORA_BR.format(new Date(l.inicio)) : ""}</span>
      <span className="block truncate font-semibold">{l.nome}</span>
      {compacto ? null : (
        <span className="block truncate text-apagado">
          {NOME_STATUS[l.efetivo]}
          {mostrarCloser && l.closer ? ` · ${l.closer}` : ""}
        </span>
      )}
    </button>
  );
}

type Props = {
  leads: LeadDoQuadro[];
  dias: string[];
  hoje: string;
  ofertas: OfertaDaVenda[];
  pedidos: Pedido[];
  motivos: Motivo[];
  mostrarCloser: boolean;
};

export function Calendario({ leads, dias, hoje, ofertas, pedidos, motivos, mostrarCloser }: Props) {
  const [aberto, setAberto] = useState<string | null>(null);
  const lead = aberto ? leads.find((l) => l.id === aberto) : undefined;
  const { de, ate } = faixaDeHoras(leads.flatMap((l) => (l.inicio ? [l.inicio] : [])));
  const horas = Array.from({ length: ate - de }, (_, i) => de + i);
  const porDia = dias.map((d) => ({ dia: d, ...callsDoDia(leads, d) }));
  const rotuloDia = (d: string) => `${SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8)}/${d.slice(5, 7)}`;

  return (
    <>
      {/* Computador e tablet: grade da semana. */}
      <div className="mt-4 hidden overflow-x-auto rounded-xl border border-borda bg-cartao md:block">
        <div className="grid min-w-[56rem] grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]">
          <div className="border-b border-borda" />
          {dias.map((d) => (
            <div
              key={d}
              className={`border-b border-l border-borda px-2 py-2 text-center text-sm font-semibold ${d === hoje ? "text-power-claro" : ""}`}
            >
              {rotuloDia(d)}
            </div>
          ))}
          <div className="relative" style={{ height: horas.length * ALTURA_HORA }}>
            {horas.map((h, i) => (
              <span key={h} className="absolute right-2 -translate-y-1/2 text-xs tabular-nums text-apagado" style={{ top: i * ALTURA_HORA }}>
                {i === 0 ? "" : `${String(h).padStart(2, "0")}h`}
              </span>
            ))}
          </div>
          {porDia.map(({ dia, calls, colunas }) => (
            <div key={dia} className={`relative border-l border-borda ${dia === hoje ? "bg-power/5" : ""}`} style={{ height: horas.length * ALTURA_HORA }}>
              {horas.map((h, i) => (
                <div key={h} className="absolute inset-x-0 border-t border-borda/60" style={{ top: i * ALTURA_HORA }} />
              ))}
              {calls.map(({ call, minutos, coluna }) => (
                <div
                  key={call.id}
                  className="absolute p-0.5"
                  style={{
                    top: ((minutos - de * 60) / 60) * ALTURA_HORA,
                    height: (MINUTOS_DA_CALL / 60) * ALTURA_HORA,
                    left: `${(coluna / colunas) * 100}%`,
                    width: `${100 / colunas}%`,
                  }}
                >
                  <Cartao l={call} compacto={colunas > 2} abrir={setAberto} mostrarCloser={mostrarCloser} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Celular: lista por dia. */}
      <div className="mt-4 space-y-3 md:hidden">
        {porDia.map(({ dia, calls }) => (
          <section key={dia} className="rounded-xl border border-borda bg-cartao">
            <h2 className={`border-b border-borda px-3 py-2 text-sm font-semibold ${dia === hoje ? "text-power-claro" : ""}`}>
              {rotuloDia(dia)}
              {dia === hoje ? " · hoje" : ""}
            </h2>
            {calls.length ? (
              <ul className="space-y-2 p-2">
                {calls.map(({ call }) => (
                  <li key={call.id} className="h-16">
                    <Cartao l={call} abrir={setAberto} mostrarCloser={mostrarCloser} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-3 py-2 text-sm text-apagado">Nenhuma call.</p>
            )}
          </section>
        ))}
      </div>

      {lead ? (
        <Ficha
          key={lead.id}
          lead={lead}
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
