"use client";

import { useState, useTransition } from "react";
import { atualizarGoogle, desconectarGoogle, type Resultado } from "./actions";

const VAZIO: Resultado = {};

export type EstadoGoogle = "nao-configurado" | "desconectada" | "conectada" | "caiu";

// Avisos da volta do login do Google (?google=).
const AVISOS: Record<string, { texto: string; ok?: boolean }> = {
  conectado: { texto: "Google Agenda conectada. As calls já marcadas foram para a sua agenda.", ok: true },
  cancelado: { texto: "A conexão foi cancelada na tela do Google. Tente de novo quando quiser." },
  "sem-permissao": {
    texto: "Na tela do Google, a permissão da agenda ficou desmarcada. Conecte de novo e deixe a caixa da agenda marcada.",
  },
  expirou: { texto: "A tela do Google demorou demais. Clique em Conectar de novo." },
  falhou: { texto: "O Google não confirmou a conexão. Tente de novo em alguns minutos." },
  "nao-configurado": { texto: "A ligação com o Google ainda não foi configurada pelo admin." },
  "so-closer": { texto: "Só quem atende calls conecta a Google Agenda." },
};

export function ConexaoGoogle({
  closer,
  propria,
  estado,
  lida,
  erro,
  aviso,
}: {
  closer: string;
  propria: boolean;
  estado: EstadoGoogle;
  lida: string;
  erro: string | null;
  aviso: string | null;
}) {
  const [r, setR] = useState<Resultado>(VAZIO);
  const [indo, ir] = useTransition();
  const [confirmar, setConfirmar] = useState(false);
  const voltaDoGoogle = aviso ? AVISOS[aviso] : null;

  return (
    <section
      className={`mt-6 rounded-xl border bg-cartao p-4 text-sm ${
        estado === "caiu" ? "border-power" : "border-borda"
      }`}
    >
      <h2 className="font-semibold">Google Agenda</h2>
      {voltaDoGoogle ? (
        <p className={`mt-1 ${voltaDoGoogle.ok ? "text-ok" : "text-power-claro"}`} role="status">
          {voltaDoGoogle.texto}
        </p>
      ) : null}

      {estado === "nao-configurado" ? (
        <p className="mt-1 text-apagado">A ligação com o Google ainda está sendo configurada. Por enquanto valem só as faixas abaixo.</p>
      ) : estado === "conectada" ? (
        <>
          <p className="mt-1">
            <span className="text-ok">Conectada</span>
            <span className="text-apagado"> · {lida}</span>
          </p>
          {erro ? <p className="mt-1 text-power-claro">Última leitura falhou: {erro}</p> : null}
        </>
      ) : estado === "caiu" ? (
        <p className="mt-1 text-power-claro" role="alert">
          A conexão com o Google caiu (senha trocada ou acesso tirado). {propria ? "Conecte de novo." : "Peça para ele conectar de novo."}
          {" "}Enquanto isso, valem só as faixas abaixo.
        </p>
      ) : (
        <p className="mt-1 text-apagado">
          {propria
            ? "Conecte a sua Google Agenda: as calls entram nela com o link do Meet, e os seus compromissos deixam o horário ocupado para as SDRs."
            : "Ele ainda não conectou a Google Agenda. Só ele consegue conectar, entrando com o login dele."}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {propria && (estado === "desconectada" || estado === "caiu") ? (
          // Link normal: o login do Google abre na mesma aba.
          <a href="/api/google/conectar" className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125">
            {estado === "caiu" ? "Conectar de novo" : "Conectar minha Google Agenda"}
          </a>
        ) : null}
        {estado === "conectada" ? (
          <button
            type="button"
            disabled={indo}
            onClick={() => ir(async () => setR(await atualizarGoogle(closer)))}
            className="rounded-lg border border-borda px-3 py-1.5 hover:border-power disabled:opacity-50"
          >
            {indo ? "Lendo…" : "Atualizar agora"}
          </button>
        ) : null}
        {propria && estado !== "desconectada" && estado !== "nao-configurado" ? (
          confirmar ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-apagado">As calls continuam marcadas aqui. Desconectar?</span>
              <button
                type="button"
                disabled={indo}
                onClick={() => ir(async () => setR(await desconectarGoogle()))}
                className="rounded-lg border border-power px-3 py-1.5 hover:bg-power/20 disabled:opacity-50"
              >
                Sim, desconectar
              </button>
              <button type="button" onClick={() => setConfirmar(false)} className="text-apagado hover:text-texto">
                Cancelar
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmar(true)} className="text-apagado hover:text-power-claro">
              Desconectar
            </button>
          )
        ) : null}
      </div>
      {r.erro ? (
        <p className="mt-2 text-power-claro" role="alert">
          {r.erro}
        </p>
      ) : r.ok ? (
        <p className="mt-2 text-ok" role="status">
          {r.ok}
        </p>
      ) : null}

      {estado !== "nao-configurado" ? (
        <details className="mt-3 text-apagado">
          <summary className="cursor-pointer hover:text-texto">Como usar pelo Google Agenda</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              Evento com o título <b className="text-texto">LIVRE</b> abre horário extra naquele dia, além das faixas.
            </li>
            <li>
              Evento <b className="text-texto">Bloqueado</b> (ou &quot;Bloqueado: motivo&quot;) tira o horário. O botão
              Bloquear daqui cria esse evento por você.
            </li>
            <li>Qualquer outro compromisso deixa o horário ocupado. O título só você e o admin veem.</li>
            <li>
              <b className="text-texto">#</b> no começo do título da call = o lead não compareceu. Tirar o # devolve a call.
            </li>
            <li>Arrastar a call para outro horário no Google remarca aqui também.</li>
            <li>Sem #, a call vira Realizada sozinha 2 horas depois do fim. Dá para corrigir no CRM.</li>
            <li>A Central lê a agenda a cada 15 minutos e sempre que alguém abre a agenda.</li>
          </ul>
        </details>
      ) : null}
    </section>
  );
}
