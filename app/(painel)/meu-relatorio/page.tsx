import Link from "next/link";
import { redirect } from "next/navigation";
import { diaDe, hoje } from "@/lib/datas";
import { numeros, periodoDe } from "@/lib/relatorios";
import { obterSessao } from "@/lib/sessao";
import { formatarQuando, NOME_STATUS, reais, statusEfetivo } from "@/lib/vendas";
import { dadosDesde } from "../dados-relatorios";
import { diasAtras, equipeDeVendas } from "../dados-vendas";
import { Cartao, pct, SeletorDePeriodo, textoDoPeriodo } from "../relatorios/pecas";

// Relatório da closer: faturamento, calls, comparecimento, conversão,
// contratos em aberto e a agenda do dia. O admin abre o de qualquer closer.
export default async function MeuRelatorioPage({ searchParams }: PageProps<"/meu-relatorio">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "closer" && perfil?.papel !== "admin") redirect("/");
  const admin = perfil.papel === "admin";
  const params = await searchParams;
  const texto = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : "");

  const { pessoas } = await equipeDeVendas(supabase, admin);
  const alvoId = admin ? texto("closer") || perfil.id : perfil.id;
  const alvo = pessoas.find((p) => p.id === alvoId && p.papel === "closer");
  if (!alvo) redirect(admin ? "/relatorios" : "/");

  const chave = texto("periodo") || "mes";
  const dia = hoje();
  const { atual, anterior } = periodoDe(chave, dia, texto("de"), texto("ate"));
  const { leads, motivos } = await dadosDesde(supabase, anterior.de < dia ? anterior.de : dia, false);
  const agora = numeros(atual, leads, [], motivos, { closer: alvo.id });
  const antes = numeros(anterior, leads, [], motivos, { closer: alvo.id });
  const contratos = leads.filter((l) => l.closer_id === alvo.id && l.status === "contrato");
  const instante = new Date(diasAtras(0));
  const doDia = leads
    .filter((l) => l.closer_id === alvo.id && l.inicio && diaDe(l.inicio) === dia)
    .sort((a, b) => (a.inicio ?? "").localeCompare(b.inicio ?? ""));

  return (
    <div className="mx-auto max-w-3xl">
      {admin ? (
        <Link href="/relatorios" className="text-sm text-apagado hover:text-texto">
          ← Relatórios
        </Link>
      ) : null}
      <h1 className="text-2xl font-semibold">{admin && alvo.id !== perfil.id ? `Relatório de ${alvo.nome}` : "Meu relatório"}</h1>
      <SeletorDePeriodo
        base="/meu-relatorio"
        chave={chave}
        atual={atual}
        extra={admin ? { closer: alvo.id } : {}}
      />
      <p className="mt-2 text-sm text-apagado">
        {textoDoPeriodo(atual)}, comparado com {textoDoPeriodo(anterior)}.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Cartao titulo="Faturamento (contratos)" valor={reais(agora.faturamento)} diferenca={reais(antes.faturamento)} nota={`entradas: ${reais(agora.entradas)}`} />
        <Cartao titulo="Vendas" valor={String(agora.vendas)} diferenca={String(antes.vendas)} nota={agora.vendas ? `${agora.cheias} cheias` : undefined} />
        <Cartao titulo="Calls realizadas" valor={String(agora.realizadas)} diferenca={String(antes.realizadas)} nota={`de ${agora.calls} marcadas`} />
        <Cartao titulo="Comparecimento" valor={pct(agora.comparecimento)} diferenca={pct(antes.comparecimento)} />
        <Cartao titulo="Conversão" valor={pct(agora.conversao)} diferenca={pct(antes.conversao)} nota="vendas ÷ calls realizadas" />
        <Cartao titulo="Contratos em aberto" valor={String(contratos.length)} nota="hoje, em Contrato enviado" />
      </div>

      <section className="mt-10">
        <h2 className="font-semibold">Agenda de hoje</h2>
        {doDia.length ? (
          <ul className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
            {doDia.map((l) => (
              <li key={l.id} className="flex justify-between gap-4 p-3">
                <span>{l.nome}</span>
                <span className="text-apagado">
                  {formatarQuando(l.inicio).split(", ")[1]} · {NOME_STATUS[statusEfetivo(l.status, l.inicio, instante)]}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-apagado">Nenhuma call hoje.</p>
        )}
      </section>
    </div>
  );
}
