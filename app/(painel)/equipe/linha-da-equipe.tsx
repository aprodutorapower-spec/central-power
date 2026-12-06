"use client";

import { useActionState, useState } from "react";
import { adicionarPessoa, alternarAtendeCalls, alternarAtivo, definirSenhaDaEquipe, type Resultado } from "./actions";

const VAZIO: Resultado = {};
const CAMPO =
  "w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 outline-none focus:border-power";

export function NovaPessoa() {
  const [resultado, acao, enviando] = useActionState(adicionarPessoa, VAZIO);

  return (
    <form action={acao} className="mt-6 rounded-xl border border-borda bg-cartao p-4">
      {/* Limpa os campos depois de adicionar. */}
      <div key={resultado.ok ?? "novo"} className="grid gap-2 sm:grid-cols-[1fr_1.3fr_auto_auto]">
        <input name="nome" required placeholder="Nome" aria-label="Nome" className={CAMPO} />
        <input
          name="email"
          type="email"
          required
          placeholder="E-mail"
          aria-label="E-mail"
          className={CAMPO}
        />
        <select name="papel" required defaultValue="" aria-label="Papel" className={CAMPO}>
          <option value="" disabled>
            Papel
          </option>
          <option value="sdr">SDR</option>
          <option value="closer">Closer</option>
        </select>
        <button
          type="submit"
          disabled={enviando}
          className="rounded-lg bg-power px-4 py-2 font-semibold hover:brightness-125 disabled:opacity-60"
        >
          {enviando ? "Adicionando…" : "Adicionar"}
        </button>
      </div>
      {resultado.erro ? (
        <p className="mt-2 text-sm text-power-claro" role="alert">
          {resultado.erro}
        </p>
      ) : null}
      {resultado.ok ? (
        <p className="mt-2 text-sm text-apagado" role="status">
          {resultado.ok}
        </p>
      ) : null}
    </form>
  );
}

const SITUACAO = {
  "sem-senha": { rotulo: "Sem senha", cor: "border-borda text-apagado" },
  ativo: { rotulo: "Ativo", cor: "border-power bg-power text-texto" },
  desativado: { rotulo: "Desativado", cor: "border-borda text-apagado line-through" },
};

type Props = {
  id: string;
  nome: string;
  email: string | null;
  papel: string;
  situacao: keyof typeof SITUACAO;
};

export function LinhaDaEquipe({ id, nome, email, papel, situacao }: Props) {
  const [senha, acaoSenha, salvando] = useActionState(definirSenhaDaEquipe, VAZIO);
  const [acesso, acaoAcesso, mudando] = useActionState(alternarAtivo, VAZIO);
  const [definindo, setDefinindo] = useState(false);
  const desativado = situacao === "desativado";

  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className={`font-semibold ${desativado ? "text-apagado" : ""}`}>{nome}</p>
          <p className="truncate text-sm text-apagado">
            {papel} · {email ?? "sem e-mail"}
          </p>
        </div>
        <span className={`rounded-full border px-2 py-0.5 text-xs ${SITUACAO[situacao].cor}`}>
          {SITUACAO[situacao].rotulo}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        {!desativado && !definindo ? (
          <button type="button" onClick={() => setDefinindo(true)} className="text-apagado hover:text-texto">
            {situacao === "sem-senha" ? "Definir a senha" : "Trocar a senha"}
          </button>
        ) : null}
        {!definindo ? (
          <form action={acaoAcesso}>
            <input type="hidden" name="perfil_id" value={id} />
            <input type="hidden" name="ativo" value={desativado ? "sim" : "nao"} />
            <button
              type="submit"
              disabled={mudando}
              className="text-apagado hover:text-power-claro disabled:opacity-60"
            >
              {desativado ? "Reativar acesso" : "Desativar acesso"}
            </button>
          </form>
        ) : null}
      </div>

      {definindo ? (
        <form action={acaoSenha} className="mt-3 flex flex-col gap-2 text-sm sm:flex-row">
          <input type="hidden" name="perfil_id" value={id} />
          <input
            name="senha"
            type="text"
            minLength={8}
            required
            autoComplete="off"
            placeholder="Senha (mínimo 8 caracteres)"
            aria-label={`Senha de ${nome}`}
            className={CAMPO}
          />
          <button
            type="submit"
            disabled={salvando}
            className="shrink-0 rounded-lg border border-borda px-4 py-2 hover:border-power disabled:opacity-60"
          >
            {salvando ? "Salvando…" : "Salvar senha"}
          </button>
          <button type="button" onClick={() => setDefinindo(false)} className="text-apagado hover:text-texto">
            Cancelar
          </button>
        </form>
      ) : null}

      {senha.erro || acesso.erro ? (
        <p className="mt-2 text-sm text-power-claro" role="alert">
          {senha.erro ?? acesso.erro}
        </p>
      ) : null}
      {senha.ok ? (
        <p className="mt-2 text-sm text-ok" role="status">
          {senha.ok}
        </p>
      ) : null}
    </li>
  );
}

export function AdminQueAtende({ id, nome, atende }: { id: string; nome: string; atende: boolean }) {
  const [r, acao, mudando] = useActionState(alternarAtendeCalls, VAZIO);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4">
      <div>
        <p className="font-semibold">{nome}</p>
        <p className="text-sm text-apagado">
          {atende ? "Atende calls: aparece para as SDRs como closer" : "Não atende calls"}
        </p>
        {r.erro ? (
          <p className="text-sm text-power-claro" role="alert">
            {r.erro}
          </p>
        ) : null}
      </div>
      <form action={acao}>
        <input type="hidden" name="perfil_id" value={id} />
        <input type="hidden" name="atende" value={atende ? "nao" : "sim"} />
        <button
          type="submit"
          disabled={mudando}
          className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power disabled:opacity-60"
        >
          {atende ? "Parar de atender calls" : "Passar a atender calls"}
        </button>
      </form>
    </li>
  );
}
