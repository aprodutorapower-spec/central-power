import Link from "next/link";
import { redirect } from "next/navigation";
import { formatarData } from "@/lib/datas";
import { NOME_STATUS_PARCERIA } from "@/lib/entregas";
import { obterSessao } from "@/lib/sessao";

type Linha = {
  id: string;
  nome: string;
  status: string;
  inicio: string;
  titular: string | null;
  apoio: string | null;
  atualizado_em: string | null;
};

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export default async function Dossies({ searchParams }: PageProps<"/dossies">) {
  const { supabase, perfil } = await obterSessao();
  if (!perfil) redirect("/");
  const { q } = await searchParams;
  const busca = typeof q === "string" ? q.trim() : "";
  const { data, error } = await supabase.rpc("dossies_da_equipe");
  const todos = (data ?? []) as Linha[];
  const lista = busca
    ? todos.filter((d) => semAcento(`${d.nome} ${d.titular ?? ""} ${d.apoio ?? ""}`).includes(semAcento(busca)))
    : todos;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dossiês</h1>
        <p className="mt-1 text-sm text-apagado">
          Tudo sobre cada cliente de parceria: venda, respostas do expert, síntese, anotações e links. Toda a equipe lê; o titular, o apoio e o
          admin escrevem.
        </p>
      </div>
      <form className="flex gap-2">
        <input
          name="q"
          defaultValue={busca}
          placeholder="Buscar cliente ou estrategista"
          aria-label="Buscar"
          className="w-full rounded-lg border border-borda bg-cartao-2 px-3 py-2 text-sm outline-none focus:border-power"
        />
        <button type="submit" className="rounded-lg border border-borda px-4 py-2 text-sm hover:border-power">
          Buscar
        </button>
      </form>
      {error ? <p className="text-power-claro">Não consegui ler os dossiês. Recarregue a página.</p> : null}
      {lista.length ? (
        <ul className="divide-y divide-borda overflow-hidden rounded-xl border border-borda bg-cartao">
          {lista.map((d) => (
            <li key={d.id}>
              <Link href={`/dossies/${d.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-cartao-2">
                <span className="font-medium">{d.nome}</span>
                <span className="text-xs text-apagado">
                  {d.titular ?? "Sem estrategista"}
                  {d.apoio ? ` + ${d.apoio}` : ""} · desde {formatarData(d.inicio)}
                  {d.status !== "ativa" ? ` · ${NOME_STATUS_PARCERIA[d.status as keyof typeof NOME_STATUS_PARCERIA] ?? d.status}` : ""}
                  {d.atualizado_em ? "" : " · não preenchido"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-borda bg-cartao p-5 text-sm text-apagado">
          {busca ? "Nenhum cliente com esse nome." : "Ainda não há clientes de parceria."}
        </p>
      )}
    </div>
  );
}
