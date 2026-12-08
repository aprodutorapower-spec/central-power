import Link from "next/link";
import { redirect } from "next/navigation";
import { obterSessao } from "@/lib/sessao";
import { FormGuia, FormModelo, MoverModelo, TirarModelo, type ItemModelo } from "../pecas";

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
  const [{ data: passos }, { data: guiasBrutas }] = await Promise.all([
    supabase.from("passo_modelos").select("dia").eq("ativo", true),
    supabase.from("playbook_guias").select("dia, url"),
  ]);
  const guias = new Map(((guiasBrutas ?? []) as { dia: number; url: string }[]).map((g) => [g.dia, g.url]));
  const dias = [...new Set([...(passos ?? []).map((p) => p.dia as number), ...guias.keys()])].sort((a, b) => a - b);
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

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Guias do playbook por dia</h2>
        <p className="mt-1 text-sm text-apagado">
          Na linha do tempo, todo passo de um D com guia ganha o botão &quot;Abrir playbook&quot;, que abre direto a guia
          daquele D. Para pegar o link: no documento do playbook, passe o mouse na guia do D, clique nos três pontinhos
          e em &quot;Copiar link&quot;. Apagar o link e salvar tira o botão.
        </p>
        <div className="mt-4 space-y-2 rounded-xl border border-borda bg-cartao p-4">
          {dias.map((d) => (
            <FormGuia key={d} dia={d} url={guias.get(d) ?? ""} />
          ))}
        </div>
      </section>
    </div>
  );
}
