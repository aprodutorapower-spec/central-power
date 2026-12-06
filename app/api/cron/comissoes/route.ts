import { fecharMes } from "@/lib/comissoes-servidor";
import { hoje, somarDias } from "@/lib/datas";

// Dia 1 às 00h05 de Brasília o banco chama esta rotina, que fecha o mês
// anterior. Mês já fechado (ou reaberto pelo admin) não muda aqui.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return new Response("Não autorizado", { status: 401 });
  }
  const mes = somarDias(`${hoje().slice(0, 7)}-01`, -1).slice(0, 7);
  const fechou = await fecharMes(mes, null);
  return Response.json({ mes, fechou });
}
