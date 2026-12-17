// Perfil do Instagram do lead. No banco fica só o usuário (o que vem depois de
// www.instagram.com/); as telas mostram o endereço completo. Nada aqui corrige
// o que foi digitado: só tira o "@" ou o link colado por cima.

export const PREFIXO_INSTAGRAM = "www.instagram.com/";

const LINK = /^(?:https?:\/\/)?(?:[a-z]+\.)?instagram\.com\//i;

/** O usuário, a partir de "ana.silva", "@ana.silva" ou do link copiado do perfil. */
export function usuarioDoInstagram(valor: string | null | undefined) {
  const v = (valor ?? "").trim();
  if (!LINK.test(v)) return v.replace(/^@/, "");
  return v.replace(LINK, "").replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/^@/, "");
}

/** Endereço completo do perfil; sem link quando o texto não é um usuário (ex.: nome com espaço). */
export function perfilDoInstagram(valor: string | null | undefined): { texto: string; url: string | null } | null {
  const usuario = usuarioDoInstagram(valor);
  if (!usuario) return null;
  if (!/^[\w.]+$/.test(usuario)) return { texto: usuario, url: null };
  const texto = PREFIXO_INSTAGRAM + usuario;
  return { texto, url: `https://${texto}` };
}

/** Desliga a correção e o preenchimento automático do teclado e do navegador num campo. */
export const SEM_CORRECAO = { autoCorrect: "off", autoComplete: "off", spellCheck: false } as const;
