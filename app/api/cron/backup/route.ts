import { del, list, put } from "@vercel/blob";
import { copiasVencidas, fecharCopia, nomeDaCopia } from "@/lib/backup";
import { hoje } from "@/lib/datas";
import { criarClienteAdmin } from "@/lib/supabase/admin";

// Cópia diária do banco (agendada no vercel.json, fora do Supabase de
// propósito: se o projeto do Supabase sumir, as cópias continuam). Guarda no
// Vercel Blob privado, criptografada, e apaga as que passaram do prazo.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return new Response("Não autorizado", { status: 401 });
  }
  const chave = process.env.BACKUP_SEGREDO;
  if (!chave || !process.env.BLOB_READ_WRITE_TOKEN) {
    return Response.json({ erro: "BACKUP_SEGREDO ou BLOB_READ_WRITE_TOKEN não configurados." }, { status: 500 });
  }

  const admin = criarClienteAdmin();
  const { data, error } = await admin.rpc("exportar_banco");
  if (error || !data) return Response.json({ erro: `Não consegui ler o banco: ${error?.message}` }, { status: 500 });

  const dia = hoje();
  const arquivo = fecharCopia(data, chave);
  await put(nomeDaCopia(dia), arquivo, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/octet-stream",
  });

  const { blobs } = await list({ prefix: "backups/" });
  const vencidas = copiasVencidas(blobs.map((b) => b.pathname), dia);
  if (vencidas.length) await del(blobs.filter((b) => vencidas.includes(b.pathname)).map((b) => b.url));

  await admin.from("rotinas").upsert({ nome: "backup", ultima_execucao: new Date().toISOString() });
  return Response.json({ dia, bytes: arquivo.length, guardadas: blobs.length - vencidas.length, apagadas: vencidas.length });
}
