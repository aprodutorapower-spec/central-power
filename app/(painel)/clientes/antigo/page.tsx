import Link from "next/link";
import { redirect } from "next/navigation";
import { hoje } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import { estrategistasAtivos } from "../dados";
import { FormClienteAntigo } from "../pecas";

// Clientes vendidos antes da Central (só admin). Entram com o checklist do
// modelo, já marcando o que foi feito, e contam no acompanhamento pelo dia da compra.
export default async function ClienteAntigo() {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") redirect("/clientes");
  const [estrategistas, { data: modelos }] = await Promise.all([
    estrategistasAtivos(supabase),
    supabase.from("entrega_modelos").select("id, titulo").eq("ativo", true).order("ordem"),
  ]);

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/clientes" className="text-sm text-apagado hover:text-texto">
        ← Clientes de parceria
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">Adicionar cliente antigo</h1>
      <p className="mt-1 text-sm text-apagado">
        Para quem comprou a parceria antes da Central. O prazo de 90 dias conta da data da compra, e o cliente entra no
        acompanhamento do mês em que esse prazo vence. O estrategista é avisado.
      </p>
      <div className="mt-6 rounded-xl border border-borda bg-cartao p-4">
        <FormClienteAntigo estrategistas={estrategistas} entregas={modelos ?? []} hoje={hoje()} />
      </div>
    </div>
  );
}
