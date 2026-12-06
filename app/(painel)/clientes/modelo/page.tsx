import Link from "next/link";
import { redirect } from "next/navigation";
import { obterSessao } from "@/lib/sessao";
import { FormModelo, MoverModelo, TirarModelo, type ItemModelo } from "../pecas";

// Entregas padrão da parceria (só admin). Cada venda nova copia esta lista;
// mudar aqui não altera clientes que já começaram.
export default async function ModeloDeEntregas() {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") redirect("/clientes");
  const { data } = await supabase
    .from("entrega_modelos")
    .select("id, titulo, descricao, prazo_dias, ordem")
    .eq("ativo", true)
    .order("ordem")
    .order("criado_em");
  const itens = (data ?? []) as (ItemModelo & { ordem: number })[];
  const ids = itens.map((i) => i.id);

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/clientes" className="text-sm text-apagado hover:text-texto">
        ← Clientes de parceria
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">Entregas padrão</h1>
      <p className="mt-1 text-sm text-apagado">
        Toda venda nova recebe esta lista, nesta ordem. O prazo conta em dias a partir da venda; em branco, a entrega
        fica sem prazo. Mudar aqui não muda clientes que já começaram.
      </p>

      <ol className="mt-6 space-y-3">
        {itens.map((item, i) => (
          <li key={item.id} className="rounded-xl border border-borda bg-cartao p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-sm text-apagado">{i + 1}ª entrega</span>
              <span className="flex items-center gap-3">
                <MoverModelo ids={ids} indice={i} />
                <TirarModelo id={item.id} titulo={item.titulo} />
              </span>
            </div>
            <FormModelo item={item} />
          </li>
        ))}
      </ol>

      <section className="mt-8 rounded-xl border border-dashed border-borda p-4">
        <h2 className="mb-3 font-semibold">Nova entrega</h2>
        <FormModelo ordem={itens.length + 1} />
      </section>
    </div>
  );
}
