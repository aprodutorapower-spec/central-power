import { redirect } from "next/navigation";
import { hoje, somarDias } from "@/lib/datas";
import { MAX_CALLS_NO_MES, type CallRodizio } from "@/lib/rodizio";
import { obterSessao } from "@/lib/sessao";
import { TelaDoRodizio } from "./tela";

// Rodízio de calls (Ricardo, 20/12/2026): do 4º ao 12º mês depois da venda,
// cada cliente de parceria faz call com estrategistas variados. O estrategista
// assume as calls que quer fazer; o admin acompanha, escala quem faltar e vê a
// comissão das calls feitas. As regras ficam em lib/rodizio.ts e no banco.
export default async function RodizioPage({ searchParams }: PageProps<"/rodizio">) {
  const { supabase, perfil } = await obterSessao();
  if (!perfil) redirect("/login");
  if (perfil.papel !== "admin" && perfil.papel !== "estrategista") redirect("/");
  const params = await searchParams;
  const dia = hoje();
  const mesAtual = dia.slice(0, 7);
  const mes = typeof params.mes === "string" && /^\d{4}-\d{2}$/.test(params.mes) ? params.mes : mesAtual;

  const [clientes, pessoas, calls] = await Promise.all([
    supabase.rpc("rodizio_clientes"),
    supabase.rpc("rodizio_pessoas"),
    supabase
      .from("rodizio_calls")
      .select("id, parceria_id, mes, estrategista_id, status, dia, indicacoes, assunto, marcada_para, realizada_em, gravacao")
      .order("mes"),
  ]);
  const erro = clientes.error || pessoas.error || calls.error;

  return (
    <div>
      <h1 className="text-2xl font-semibold">Rodízio de calls</h1>
      <p className="mt-1 max-w-3xl text-sm text-apagado">
        Do 4º ao 12º mês depois da venda, cada cliente faz call com estrategistas diferentes. No máximo {MAX_CALLS_NO_MES}{" "}
        calls no mês (o contrato prevê 1; a 2ª só se o expert pedir), nunca duas com a mesma pessoa no mesmo mês e nunca a
        mesma pessoa três meses seguidos. Os meses 1 a 3 são do titular, que por isso não faz o mês 4. Quem assume marca o
        dia e o horário combinados com o cliente e, depois da call, registra quando ela aconteceu, o link da gravação e o
        resumo. Tudo fica no histórico do cliente.
      </p>
      {erro ? <p className="mt-4 text-power-claro">Não consegui ler tudo agora. Recarregue a página.</p> : null}
      <TelaDoRodizio
        hoje={dia}
        eu={perfil.id}
        admin={perfil.papel === "admin"}
        clientes={(clientes.data ?? []) as { id: string; nome: string; titular_id: string | null; inicio: string }[]}
        pessoas={(pessoas.data ?? []) as { id: string; nome: string; papel: string; faz: boolean }[]}
        calls={(calls.data ?? []) as CallRodizio[]}
        mes={mes}
        mesAnterior={somarDias(`${mes}-01`, -1).slice(0, 7)}
        mesSeguinte={somarDias(`${mes}-01`, 32).slice(0, 7)}
      />
    </div>
  );
}
