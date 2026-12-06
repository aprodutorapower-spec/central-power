import { revalidatePath } from "next/cache";
import { registrarRotina } from "@/lib/avisos-sincronia";
import { sincronizarTudo } from "@/lib/google-sincronia";

// Rotina de 15 em 15 minutos: lê a agenda Google de cada closer conectada e
// acerta as calls. Quem chama é o próprio banco (pg_cron), com o CRON_SECRET.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return new Response("Não autorizado", { status: 401 });
  }
  const resultado = await sincronizarTudo();
  await registrarRotina("google");
  revalidatePath("/", "layout");
  return Response.json(resultado);
}
