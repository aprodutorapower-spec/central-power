"use client";

import { perfilDoInstagram, PREFIXO_INSTAGRAM, SEM_CORRECAO, usuarioDoInstagram } from "@/lib/instagram";

/** Campo com "www.instagram.com/" fixo na frente: digita-se só o usuário. */
export function CampoInstagram({ valor, className = "" }: { valor?: string; className?: string }) {
  return (
    <span className={`flex items-center rounded-lg border border-borda bg-cartao-2 focus-within:border-power ${className}`}>
      <span className="shrink-0 pl-3 text-sm text-apagado">{PREFIXO_INSTAGRAM}</span>
      <input
        name="instagram"
        aria-label="Instagram"
        defaultValue={usuarioDoInstagram(valor)}
        maxLength={200}
        {...SEM_CORRECAO}
        autoCapitalize="none"
        onChange={(e) => {
          // Colou o link inteiro ou digitou o @: fica só o usuário, sem repetir o começo.
          const usuario = usuarioDoInstagram(e.target.value);
          if (/^@|instagram\.com\//i.test(e.target.value.trim())) e.target.value = usuario;
        }}
        className="w-full min-w-0 bg-transparent py-2 pr-3 outline-none"
      />
    </span>
  );
}

export function LinkInstagram({ valor }: { valor: string }) {
  const perfil = perfilDoInstagram(valor);
  if (!perfil) return null;
  if (!perfil.url) return <>{perfil.texto}</>;
  return (
    <a href={perfil.url} target="_blank" rel="noreferrer" className="break-all underline underline-offset-4 hover:text-texto">
      {perfil.texto}
    </a>
  );
}
