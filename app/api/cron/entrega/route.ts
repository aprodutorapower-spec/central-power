import { criarClienteAdmin } from "@/lib/supabase/admin";

// Avisos da manhã do playbook (agendada no vercel.json): entrega a 7 dias do
// prazo avisa o titular; entrega vencida avisa o titular e os admins; call ou
// conferência (tipo gate) vencida sem check avisa o titular; D75 sem conclusão avisa os admins.
// Cada aviso sai uma vez só (a função marca o que já avisou). Também avisa as
// oportunidades do rodízio de calls (avisos_do_rodizio).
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
  // Rodízio de calls: avisa quem pode assumir a call de um mês que abriu sem ninguém.
  const rodizio = await admin.rpc("avisos_do_rodizio");
  if (rodizio.error) return Response.json({ erro: rodizio.error.message }, { status: 500 });
  await admin.from("rotinas").upsert({ nome: "entrega", ultima_execucao: new Date().toISOString() });
  return Response.json({ avisos: data, rodizio: rodizio.data });
}
