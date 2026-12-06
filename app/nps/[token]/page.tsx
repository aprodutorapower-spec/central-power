import type { Metadata } from "next";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { FormularioNps } from "./formulario";

export const metadata: Metadata = { title: "Pesquisa de satisfação · Power", robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Pesquisa de satisfação do fim da implementação (pública, sem login). Cada
// cliente tem o próprio link; mostramos só o primeiro nome dele.
export default async function NpsPage({ params }: PageProps<"/nps/[token]">) {
  const { token } = await params;
  const { data } = UUID.test(token)
    ? await criarClienteAdmin()
        .from("parcerias")
        .select("nps_respondido_em, cliente_nome, leads!parcerias_lead_id_fkey(nome)")
        .eq("nps_token", token)
        .maybeSingle()
    : { data: null };
  const lead = data?.leads as unknown as { nome: string } | null;
  const primeiro = (lead?.nome ?? data?.cliente_nome ?? "").trim().split(/\s+/)[0];

  return (
    <main className="mx-auto max-w-xl p-6 py-12">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-power.png" alt="Power" className="h-8 w-auto" />
      {!data ? (
        <p className="mt-10 text-apagado">Esse link não existe. Confira com quem te enviou.</p>
      ) : data.nps_respondido_em ? (
        <p className="mt-10 rounded-xl border border-borda bg-cartao p-6 text-center">
          Você já respondeu essa pesquisa. Obrigado!
        </p>
      ) : (
        <>
          <h1 className="mt-10 text-2xl font-semibold">{primeiro ? `${primeiro}, uma pergunta rápida` : "Uma pergunta rápida"}</h1>
          <p className="mt-3 text-lg">
            De 0 a 10, o quanto você recomendaria a parceria da Power para um amigo ou colega?
          </p>
          <FormularioNps token={token} />
        </>
      )}
    </main>
  );
}
