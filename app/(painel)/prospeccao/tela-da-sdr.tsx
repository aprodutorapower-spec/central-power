"use client";

import { useEffect, useState } from "react";
import {
  CHECKLIST,
  ROTULO_TOQUE,
  TIPOS_TOQUE,
  contar,
  envios,
  enviosPorHora,
  grupoFeito,
  horaSP,
  META_ENVIOS_DIA,
  metaAte,
  PERFIS_TOQUE,
  ehPerfil,
  porPerfil,
  proximoPrazo,
  relatorioDaSdr,
  type PerfilToque,
  type TipoToque,
  type Transferencias,
} from "@/lib/prospeccao";
import {
  desfazerUltimoToque,
  marcadosDeHoje,
  marcarItem,
  registrarToque,
  toquesDeHoje,
  type ToqueDoDia,
} from "./actions";

type Props = {
  nome: string;
  dia: string;
  horaInicial: number;
  toquesIniciais: ToqueDoDia[];
  marcadosIniciais: string[];
  transferencias: Transferencias;
};

const ABAS = [
  ["registrar", "Registrar"],
  ["checklist", "Checklist"],
  ["relatorio", "Relatório"],
] as const;

export function TelaDaSdr({ nome, dia, horaInicial, toquesIniciais, marcadosIniciais, transferencias }: Props) {
  const [aba, setAba] = useState<(typeof ABAS)[number][0]>("registrar");
  const [hora, setHora] = useState(horaInicial);
  // A tela é a fonte da verdade enquanto tudo grava bem: cada clique muda na
  // hora e o servidor grava por trás. A tela só relê o banco quando algo falha;
  // trocar pelo que o servidor devolve a cada clique fazia o check piscar quando
  // a SDR clicava rápido (a resposta de um clique chegava depois do seguinte).
  const [toques, setToques] = useState<ToqueDoDia[]>(toquesIniciais);
  const [marcados, setMarcados] = useState(() => new Set(marcadosIniciais));
  const [erro, setErro] = useState("");
  // Perfil do Instagram em uso: fica guardado no aparelho até a SDR trocar.
  const [perfilAtual, setPerfilAtual] = useState<PerfilToque | null>(null);

  useEffect(() => {
    const guardado = localStorage.getItem(CHAVE_PERFIL);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lido do aparelho só depois de montar
    if (ehPerfil(guardado)) setPerfilAtual(guardado);
  }, []);

  function escolherPerfil(p: PerfilToque) {
    setPerfilAtual(p);
    localStorage.setItem(CHAVE_PERFIL, p);
  }

  useEffect(() => {
    const relogio = setInterval(() => setHora(horaSP(new Date()).hora), 60_000);
    return () => clearInterval(relogio);
  }, []);

  const c = contar(toques);
  const total = envios(c);
  const esperado = metaAte(hora);
  const barras = enviosPorHora(toques);
  const maiorBarra = Math.max(ENVIOS_ESCALA, ...barras.map((b) => b.envios));
  const prazo = proximoPrazo(marcados);

  async function falhou(mensagem: string) {
    setErro(mensagem);
    setToques(await toquesDeHoje());
  }

  const perfis = porPerfil(toques);

  async function tocar(tipo: TipoToque) {
    if (!perfilAtual) {
      setErro("Escolha primeiro de qual perfil você está prospectando.");
      return;
    }
    setErro("");
    setToques((t) => [...t, { tipo, criado_em: new Date().toISOString(), perfil: perfilAtual }]);
    const resposta = await registrarToque(tipo, perfilAtual);
    if (resposta.erro) await falhou(resposta.erro);
  }

  const podeDesfazer = toques.some((t) => t.tipo !== "agendamento");
  async function desfazer() {
    setErro("");
    setToques((t) => {
      let i = t.length - 1;
      while (i >= 0 && t[i].tipo === "agendamento") i--;
      return i < 0 ? t : [...t.slice(0, i), ...t.slice(i + 1)];
    });
    const resposta = await desfazerUltimoToque();
    if (resposta.erro) await falhou(resposta.erro);
  }

  return (
    <div className="mx-auto max-w-xl">
      <section className="rounded-xl border border-borda bg-cartao p-4 sm:p-5">
        <div className="flex items-baseline gap-2">
          <span className="text-4xl font-semibold tabular-nums">{total}</span>
          <span className="text-apagado">de {META_ENVIOS_DIA} envios</span>
        </div>
        <p className="mt-1 text-sm text-apagado">
          {c.agendamento} {c.agendamento === 1 ? "call agendada" : "calls agendadas"} hoje
        </p>
        <p className={`mt-1 text-sm ${total >= esperado ? "text-ok" : "text-atencao"}`}>
          {esperado === 0
            ? "O ritmo começa a contar às 9h"
            : `${total >= esperado ? "No ritmo" : "Abaixo do ritmo"} · esperado até ${hora}h: ${esperado}`}
        </p>

        <div className="mt-3 grid h-10 grid-cols-10 items-end gap-1" aria-hidden="true">
          {barras.map((b) => (
            <div key={b.hora} className="flex h-full flex-col justify-end">
              <div
                className={`rounded-sm ${b.hora === hora ? "bg-power" : "bg-borda"}`}
                style={{ height: `${Math.max(4, (b.envios / maiorBarra) * 100)}%` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-10 gap-1 text-center text-[10px] text-apagado">
          {barras.map((b) => (
            <span key={b.hora}>{b.hora}</span>
          ))}
        </div>

        {prazo ? (
          <p className="mt-3 rounded-lg bg-cartao-2 px-3 py-2 text-sm">
            Próximo prazo: <span className="font-semibold">{prazo.prazo}</span> · {prazo.titulo}
          </p>
        ) : (
          <p className="mt-3 rounded-lg bg-cartao-2 px-3 py-2 text-sm text-ok">Checklist de hoje completo.</p>
        )}
      </section>

      <nav className="mt-3 grid grid-cols-3 rounded-xl border border-borda bg-cartao p-1 text-sm">
        {ABAS.map(([id, rotulo]) => (
          <button
            key={id}
            type="button"
            onClick={() => setAba(id)}
            aria-pressed={aba === id}
            className={`touch-manipulation rounded-lg py-2 ${aba === id ? "bg-cartao-2 font-semibold" : "text-apagado"}`}
          >
            {rotulo}
          </button>
        ))}
      </nav>

      {erro ? (
        <p className="mt-3 text-sm text-power-claro" role="alert">
          {erro}
        </p>
      ) : null}

      {aba === "registrar" ? (
        <section className="mt-3">
          <div className="rounded-xl border border-borda bg-cartao p-3">
            <p className="text-sm text-apagado">Prospectando pelo perfil</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {PERFIS_TOQUE.map(([id, rotulo]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={perfilAtual === id}
                  onClick={() => escolherPerfil(id)}
                  className={`touch-manipulation select-none rounded-lg border py-2 text-sm ${
                    perfilAtual === id ? "border-power bg-cartao-2 font-semibold" : "border-borda text-apagado"
                  }`}
                >
                  {rotulo}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-apagado">
              {perfis.map((p) => `${p.nome}: ${envios(p.c)} envios, ${p.c.conversao} conv.`).join(" · ")}
            </p>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {TIPOS_TOQUE.map((tipo) => (
              <button
                key={tipo}
                type="button"
                onClick={() => tocar(tipo)}
                className="min-h-20 touch-manipulation select-none rounded-xl border border-borda bg-cartao p-4 text-left transition active:scale-[0.97] active:border-power"
              >
                <span className="block text-3xl font-semibold tabular-nums">{c[tipo]}</span>
                <span className="text-sm text-apagado">{ROTULO_TOQUE[tipo]}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={desfazer}
            disabled={!podeDesfazer}
            className="mt-4 w-full touch-manipulation rounded-lg py-2 text-sm text-apagado hover:text-texto disabled:opacity-40"
          >
            Desfazer o último touch point
          </button>
          <p className="mt-2 text-center text-xs text-apagado">
            Envio = fria + quente + follow-up. Conversão é o lead respondendo e não conta como envio.
          </p>
        </section>
      ) : null}

      {aba === "checklist" ? (
        <Checklist
          marcados={marcados}
          aoMudar={async (item, feito) => {
            setErro("");
            setMarcados((m) => {
              const novo = new Set(m);
              if (feito) novo.add(item);
              else novo.delete(item);
              return novo;
            });
            const resposta = await marcarItem(item, feito);
            if (resposta.erro) {
              setErro(resposta.erro);
              setMarcados(new Set(await marcadosDeHoje()));
            }
          }}
        />
      ) : null}

      {aba === "relatorio" ? <Relatorio texto={relatorioDaSdr(nome, dia, c, transferencias, perfis)} /> : null}
    </div>
  );
}

const CHAVE_PERFIL = "central-perfil-prospeccao";

// Escala mínima das barras: com poucos envios, uma barra não enche sozinha.
const ENVIOS_ESCALA = 20;

function Checklist({
  marcados,
  aoMudar,
}: {
  marcados: Set<string>;
  aoMudar: (item: string, feito: boolean) => void;
}) {
  return (
    <section className="mt-4 space-y-4">
      {CHECKLIST.map((grupo) => {
        const feitos = grupo.itens.filter(([id]) => marcados.has(id)).length;
        return (
          <div key={grupo.id} className="rounded-xl border border-borda bg-cartao p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-borda px-2 py-0.5 text-xs tabular-nums">
                {grupo.prazo}
              </span>
              <h2 className="font-semibold">{grupo.titulo}</h2>
              <span
                className={`ml-auto text-xs ${grupoFeito(grupo, marcados) ? "text-ok" : "text-apagado"}`}
              >
                {grupoFeito(grupo, marcados) ? "feito" : `${feitos} de ${grupo.itens.length}`}
              </span>
            </div>
            <ul className="mt-2">
              {grupo.itens.map(([id, texto]) => (
                <li key={id}>
                  <label className="flex cursor-pointer touch-manipulation select-none gap-3 border-t border-borda py-3 text-sm first:border-t-0">
                    <input
                      type="checkbox"
                      checked={marcados.has(id)}
                      onChange={(e) => aoMudar(id, e.target.checked)}
                      className="mt-0.5 h-5 w-5 shrink-0 accent-power"
                    />
                    <span className={marcados.has(id) ? "text-apagado" : ""}>{texto}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <p className="text-center text-xs text-apagado">
        Cada grupo fica feito ou pendente. O checklist de dias anteriores fica travado.
      </p>
    </section>
  );
}

function Relatorio({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);

  return (
    <section className="mt-4">
      <pre className="whitespace-pre-wrap rounded-xl border border-borda bg-cartao p-4 font-mono text-sm leading-relaxed">
        {texto}
      </pre>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(texto);
          setCopiado(true);
        }}
        className="mt-3 w-full rounded-lg bg-power py-3 font-semibold hover:brightness-125"
      >
        {copiado ? "Copiado. Cole no grupo Funis" : "Copiar relatório"}
      </button>
    </section>
  );
}
