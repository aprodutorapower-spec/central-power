// Abre uma cópia do banco guardada no Vercel Blob e salva o conteúdo em JSON.
// Uso (na pasta de build): node --env-file=.env.local scripts/abrir-copia.mjs [AAAA-MM-DD] [pasta]
// Sem dia, abre a mais recente. Precisa de BLOB_READ_WRITE_TOKEN e da chave
// BACKUP_SEGREDO (no .env.local ou em ~/.config/supabase-power/backup_segredo).
// O JSON tem uma lista por tabela ("public.leads", "auth.users"...): é dele que
// se restaura o banco num projeto novo, depois de recriar as tabelas pelas migrations.
import { list, get } from "@vercel/blob";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { abrirCopia } from "../lib/backup.ts";

const [dia, pasta = join(homedir(), "central-power-copias")] = process.argv.slice(2);
const segredo =
  process.env.BACKUP_SEGREDO ?? readFileSync(join(homedir(), ".config/supabase-power/backup_segredo"), "utf8").trim();

const { blobs } = await list({ prefix: "backups/" });
const escolhida = blobs
  .filter((b) => !dia || b.pathname.includes(dia))
  .sort((a, b) => b.pathname.localeCompare(a.pathname))[0];
if (!escolhida) {
  console.error(dia ? `Nenhuma cópia do dia ${dia}.` : "Nenhuma cópia guardada ainda.");
  process.exit(1);
}
const resposta = await get(escolhida.pathname, { access: "private" });
if (!resposta || resposta.statusCode !== 200) throw new Error("Não consegui baixar a cópia.");
const arquivo = Buffer.from(await new Response(resposta.stream).arrayBuffer());
const conteudo = abrirCopia(arquivo, segredo);

mkdirSync(pasta, { recursive: true, mode: 0o700 });
const destino = join(pasta, escolhida.pathname.replace("backups/", "").replace(".bin", ".json"));
writeFileSync(destino, JSON.stringify(conteudo, null, 1), { mode: 0o600 });
console.log(`Cópia de ${conteudo.gerado_em} aberta em ${destino}`);
for (const [tabela, linhas] of Object.entries(conteudo.tabelas)) console.log(`  ${tabela}: ${linhas.length}`);
console.log(`(${blobs.length} cópia(s) guardada(s) no total)`);
