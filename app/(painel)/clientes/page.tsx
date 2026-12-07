import Link from "next/link";
import { redirect } from "next/navigation";
import { formatarData, hoje as hojeSP } from "@/lib/datas";
import {
  NOME_STATUS_PARCERIA,
  ordenarClientes,
  resumirEntregas,
  somarExtras,
  textoDoTempo,
  type Extra,
  situacaoDaEntrega,
  textoDoPrazo,
} from "@/lib/entregas";
import { obterSessao } from "@/lib/sessao";
import { FaixaDeAvisos } from "./avisos";
import { avisosNaoLidos, CAMPOS_CLIENTE, estrategistasAtivos, nomeDoCliente, type ClienteLido } from "./dados";

// Lista dos clientes de parceria. Estrategista vê os dele; admin vê todos e
// filtra por estrategista. Uma linha por cliente, todas iguais.
export default async function ClientesPage({ searchParams }: PageProps<"/clientes">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin" && perfil?.papel !== "estrategista") redirect("/");
  const admin = perfil.papel === "admin";
  const params = await searchParams;
  const ver = params.ver === "fechados" ? "fechados" : "andamento";
  const filtro = admin && typeof params.estrategista === "string" ? params.estrategista : "";
  const hoje = hojeSP();

  let consulta = supabase.from("parcerias").select(`${CAMPOS_CLIENTE}, parceria_extras(minutos)`).order("inicio", { ascending: false });
  if (!admin) consulta = consulta.or(`estrategista_id.eq.${perfil.id},apoio_id.eq.${perfil.id}`);
  else if (filtro === "sem") consulta = consulta.is("estrategista_id", null);
  else if (filtro) consulta = consulta.eq("estrategista_id", filtro);

  const [{ data }, avisos, estrategistas] = await Promise.all([
    consulta,
    avisosNaoLidos(supabase, perfil.id),
    admin ? estrategistasAtivos(supabase) : Promise.resolve([]),
  ]);
  const nomes: Record<string, string> = Object.fromEntries(estrategistas.map((e) => [e.id, e.nome]));
  const novos = new Set(avisos.map((a) => a.parceria_id));

  const todos = ordenarClientes(
    ((data ?? []) as unknown as (ClienteLido & { parceria_extras: Extra[] | null })[]).map((c) => ({
      ...c,
      nome: nomeDoCliente(c),
      resumo: resumirEntregas(c.parceria_entregas ?? [], hoje),
      extras: somarExtras(c.parceria_extras ?? []),
    })),
  );
  const lista = todos.filter((c) => (ver === "andamento" ? c.status === "ativa" : c.status !== "ativa"));
  const semEstrategista = admin ? todos.filter((c) => c.status === "ativa" && !c.estrategista_id).length : 0;

  const link = (p: Record<string, string>) => {
    const q = new URLSearchParams({ ...(filtro ? { estrategista: filtro } : {}), ...(ver === "fechados" ? { ver } : {}), ...p });
    for (const [k, v] of [...q.entries()]) if (!v) q.delete(k);
    const s = q.toString();
    return s ? `/clientes?${s}` : "/clientes";
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold">{admin ? "Clientes de parceria" : "Meus clientes"}</h1>
        {admin ? (
          <span className="flex flex-wrap gap-4 text-sm">
            <Link href="/clientes/antigo" className="text-apagado hover:text-texto">
              + Adicionar cliente antigo
            </Link>
            <Link href="/clientes/modelo" className="text-apagado hover:text-texto">
              Entregas padrão →
            </Link>
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-apagado">
        Toda venda registrada no CRM vira um cliente aqui, já com o estrategista e o checklist das entregas.
      </p>

      <div className="mt-6">
        <FaixaDeAvisos avisos={avisos} />
      </div>

      {semEstrategista ? (
        <p className="mb-4 rounded-xl border border-power p-3 text-sm">
          {semEstrategista === 1 ? "1 cliente está" : `${semEstrategista} clientes estão`} sem estrategista.{" "}
          <Link href={link({ estrategista: "sem" })} className="underline underline-offset-4">
            Ver e escolher quem cuida
          </Link>
        </p>
      ) : null}

      <nav className="flex flex-wrap gap-2 text-sm">
        <Filtro href={link({ ver: "" })} ativo={ver === "andamento"}>
          Em andamento
        </Filtro>
        <Filtro href={link({ ver: "fechados" })} ativo={ver === "fechados"}>
          Encerrados
        </Filtro>
        {admin ? (
          <>
            <span className="mx-1 self-center text-borda">|</span>
            <Filtro href={link({ estrategista: "" })} ativo={!filtro}>
              Todos
            </Filtro>
            {estrategistas.map((e) => (
              <Filtro key={e.id} href={link({ estrategista: e.id })} ativo={filtro === e.id}>
                {e.nome}
              </Filtro>
            ))}
            <Filtro href={link({ estrategista: "sem" })} ativo={filtro === "sem"}>
              Sem estrategista
            </Filtro>
          </>
        ) : null}
      </nav>

      {lista.length ? (
        <ul className="mt-4 divide-y divide-borda rounded-xl border border-borda bg-cartao">
          {lista.map((c) => {
            const prox = c.resumo.proxima;
            const situacao = prox ? situacaoDaEntrega(prox, hoje) : null;
            const pct = c.resumo.total ? Math.round((c.resumo.feitas / c.resumo.total) * 100) : 0;
            return (
              <li key={c.id}>
                <Link href={`/clientes/${c.id}`} className="block px-4 py-3 hover:bg-cartao-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="font-medium">
                      {c.nome}
                      {novos.has(c.id) ? (
                        <span className="ml-2 rounded-full bg-power px-2 py-0.5 text-xs font-semibold">Novo</span>
                      ) : null}
                    </span>
                    <span className="text-xs text-apagado">
                      Venda em {formatarData(c.inicio)}
                      {admin ? ` · ${c.estrategista_id ? (nomes[c.estrategista_id] ?? "estrategista inativo") : "sem estrategista"}` : ""}
                      {admin && c.apoio_id ? ` (apoio: ${nomes[c.apoio_id] ?? "—"})` : ""}
                      {!admin && c.apoio_id === perfil.id ? " · você é o apoio" : ""}
                      {c.status !== "ativa" ? ` · ${NOME_STATUS_PARCERIA[c.status]}` : ""}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-cartao-2" aria-hidden>
                      <div className="h-full bg-power" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs tabular-nums text-apagado">
                      {c.resumo.feitas}/{c.resumo.total} entregas
                      {c.extras.quantidade ? (
                        <span className="text-texto">
                          {" "}
                          · {c.extras.quantidade} {c.extras.quantidade === 1 ? "extra" : "extras"}
                          {c.extras.minutos ? ` (${textoDoTempo(c.extras.minutos)})` : ""}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm">
                    {prox ? (
                      <>
                        <span className="text-apagado">Próxima: </span>
                        {prox.titulo}
                        {textoDoPrazo(prox, hoje) ? (
                          <span
                            className={
                              situacao === "atrasada"
                                ? "text-power-claro"
                                : situacao === "vence_hoje" || situacao === "vence_logo"
                                  ? "text-atencao"
                                  : "text-apagado"
                            }
                          >
                            {" "}· {textoDoPrazo(prox, hoje)}
                          </span>
                        ) : null}
                        {c.resumo.atrasadas > 1 ? (
                          <span className="text-power-claro"> · {c.resumo.atrasadas} atrasadas</span>
                        ) : null}
                      </>
                    ) : c.resumo.total ? (
                      <span className="text-ok">Todas as entregas feitas</span>
                    ) : (
                      <span className="text-apagado">Sem entregas no checklist</span>
                    )}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-6 rounded-xl border border-borda bg-cartao p-6 text-sm text-apagado">
          {ver === "andamento"
            ? "Nenhum cliente em andamento. Quando uma closer registrar uma venda no CRM, o cliente aparece aqui na hora."
            : "Nenhum cliente encerrado."}
        </p>
      )}
    </div>
  );
}

function Filtro({ href, ativo, children }: { href: string; ativo: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`rounded-full border px-3 py-1 ${ativo ? "border-power bg-power/20" : "border-borda hover:border-power"}`}
    >
      {children}
    </Link>
  );
}
