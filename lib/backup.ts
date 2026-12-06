// Cópia diária do banco: compacta e criptografa (AES-256-GCM) com a chave
// BACKUP_SEGREDO (32 bytes em base64; cópia em ~/.config/supabase-power/backup_segredo).
// Sem a chave, a cópia não abre. Testado em backup.test.ts.
//
// Imports com ".ts" não são necessários aqui (só node:), mas o arquivo roda no
// Node puro nos testes e no script de recuperação.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

const CABECALHO = Buffer.from("CPB1");

function chave(segredo: string) {
  const k = Buffer.from(segredo, "base64");
  if (k.length !== 32) throw new Error("BACKUP_SEGREDO precisa ter 32 bytes em base64.");
  return k;
}

export function fecharCopia(conteudo: unknown, segredo: string): Buffer {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chave(segredo), iv);
  const corpo = Buffer.concat([cifra.update(gzipSync(JSON.stringify(conteudo))), cifra.final()]);
  return Buffer.concat([CABECALHO, iv, cifra.getAuthTag(), corpo]);
}

export function abrirCopia(arquivo: Buffer, segredo: string): unknown {
  if (!arquivo.subarray(0, 4).equals(CABECALHO)) throw new Error("Arquivo não é uma cópia da Central.");
  const iv = arquivo.subarray(4, 16);
  const etiqueta = arquivo.subarray(16, 32);
  const decifra = createDecipheriv("aes-256-gcm", chave(segredo), iv);
  decifra.setAuthTag(etiqueta);
  const gz = Buffer.concat([decifra.update(arquivo.subarray(32)), decifra.final()]);
  return JSON.parse(gunzipSync(gz).toString("utf8"));
}

// Quantos dias de cópia ficam guardados; as mais velhas são apagadas.
export const DIAS_GUARDADOS = 60;

// Nome do arquivo do dia: backups/central-power-AAAA-MM-DD.bin
export const nomeDaCopia = (dia: string) => `backups/central-power-${dia}.bin`;

// As cópias que já passaram do prazo (pelo dia no nome).
export function copiasVencidas(nomes: string[], hoje: string, dias = DIAS_GUARDADOS) {
  const limite = new Date(`${hoje}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - dias);
  const corte = limite.toISOString().slice(0, 10);
  return nomes.filter((n) => {
    const dia = n.match(/(\d{4}-\d{2}-\d{2})\.bin$/)?.[1];
    return dia != null && dia < corte;
  });
}
