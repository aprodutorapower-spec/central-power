import { criarClienteAdmin } from "@/lib/supabase/admin";

// Avisos da manhã do playbook (agendada no vercel.json): entrega a 7 dias do
// prazo avisa o titular; entrega vencida avisa o titular e os admins; call ou
// conferência (tipo gate) vencida sem check avisa o titular; D75 sem conclusão avisa os admins.
// Cada aviso sai uma vez só (a função marca o que já avisou).
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return new Response("Não autorizado", { status: 401 });
  }
  const admin = criarClienteAdmin();
  const { data, error } = await admin.rpc("avisos_da_entrega");
  if (error) return Response.json({ erro: error.message }, { status: 500 });
  await admin.from("rotinas").upsert({ nome: "entrega", ultima_execucao: new Date().toISOString() });
  return Response.json({ avisos: data });
}
