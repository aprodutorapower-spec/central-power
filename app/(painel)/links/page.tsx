import { redirect } from "next/navigation";
import { obterSessao } from "@/lib/sessao";
import { reais } from "@/lib/vendas";
import { AcoesDoAdmin, Copiar, NovoLink, type Link } from "./pecas";

// Links de venda (no molde da Central Comercial do PMM): um bloco por produto,
// uma linha por checkout, com o botão Copiar para mandar ao lead.
export default async function LinksPage() {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin" && perfil?.papel !== "closer") redirect("/");
  const admin = perfil.papel === "admin";

  const { data } = await supabase
    .from("links_venda")
    .select("id, produto, valor, condicao, gateway, url, ativo")
    .order("ordem")
    .order("valor", { ascending: false });
  const links = ((data ?? []) as Link[])
    .map((l) => ({ ...l, valor: Number(l.valor) }))
    .filter((l) => admin || l.ativo);
  const produtos = [...new Set(links.map((l) => l.produto))];

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-apagado">Vendas</p>
          <h1 className="text-2xl font-semibold">Links de venda</h1>
        </div>
        {admin ? <NovoLink /> : null}
      </div>

      {!links.length ? (
        <p className="mt-6 rounded-xl border border-borda bg-cartao p-6 text-sm text-apagado">
          Nenhum link cadastrado ainda.
        </p>
      ) : null}

      {produtos.map((produto) => (
        <section key={produto} className="mt-6 overflow-hidden rounded-xl border border-borda bg-cartao">
          <div className="flex items-baseline gap-3 bg-power px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-white/70">Produto</span>
            <span className="text-lg font-semibold text-white">{produto}</span>
          </div>
          {/* Cabeçalho só do tablet para cima; no celular cada link vira uma ficha. */}
          <div className="hidden grid-cols-[8rem_1fr_6rem_7rem] gap-4 border-b border-borda px-4 py-2 text-xs text-apagado md:grid">
            <span>Valor</span>
            <span>Condição e link</span>
            <span>Gateway</span>
            <span />
          </div>
          <ul>
            {links
              .filter((l) => l.produto === produto)
              .map((l, i) => (
                <li
                  key={l.id}
                  className={`border-b border-borda px-4 py-3 last:border-b-0 ${i % 2 ? "bg-cartao-2/40" : ""}`}
                >
                  <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 md:grid-cols-[8rem_1fr_6rem_7rem]">
                    <span className={`text-lg font-semibold tabular-nums ${l.ativo ? "" : "opacity-50"}`}>
                      {reais(l.valor)}
                    </span>
                    <div className={`col-span-2 row-start-2 min-w-0 md:col-span-1 md:row-start-auto ${l.ativo ? "" : "opacity-50"}`}>
                      <p className="text-sm">
                        {l.condicao || "—"}
                        {!l.ativo ? (
                          <span className="ml-2 rounded-full border border-borda px-2 py-0.5 text-[10px] uppercase text-apagado">
                            Inativo
                          </span>
                        ) : null}
                      </p>
                      <a
                        href={l.url}
                        target="_blank"
                        rel="noreferrer"
                        title={l.url}
                        className="block truncate text-xs text-power-claro hover:underline"
                      >
                        {l.url}
                      </a>
                    </div>
                    <span className="hidden text-sm text-apagado md:block">{l.gateway}</span>
                    <div className="col-start-2 row-start-1 flex justify-end md:col-start-auto md:row-start-auto">
                      <Copiar url={l.url} />
                    </div>
                  </div>
                  {admin ? (
                    <div className="mt-2">
                      <AcoesDoAdmin link={l} />
                    </div>
                  ) : null}
                </li>
              ))}
          </ul>
        </section>
      ))}

      <p className="mt-4 text-center text-xs text-apagado">
        Toque em Copiar e cole o link na conversa com o lead.
      </p>
    </div>
  );
}
