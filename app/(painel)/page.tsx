import { redirect } from "next/navigation";
import { resumir } from "@/lib/painel";
import { obterSessao } from "@/lib/sessao";
import { carregarPainel } from "./dados-painel";
import { SeloFaixa } from "./lancamentos/painel-metas";
import { VisaoDoEstrategista } from "./visao-estrategista";
import { VisaoGeral } from "./visao-geral";

// Admin cai na visão geral; o estrategista, nos próprios lançamentos (a mesma
// tela que o admin vê dele, sem o botão de cobrança).
export default async function InicioPage() {
  const { perfil } = await obterSessao();
  if (!perfil) redirect("/login");
  if (perfil.papel === "admin") return <VisaoGeral />;
  // Equipe de vendas: cada papel tem a própria tela inicial.
  if (perfil.papel === "sdr") redirect("/prospeccao");
  if (perfil.papel === "gerente") redirect("/rotina");
  if (perfil.papel !== "estrategista") {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-borda bg-cartao p-8">
        <h1 className="text-xl font-semibold">Olá, {perfil.nome}</h1>
        <p className="mt-2 text-sm text-apagado">
          Seu acesso está liberado. A sua área na Central (agenda, calls e CRM) está
          sendo montada e aparece aqui assim que ficar pronta.
        </p>
      </div>
    );
  }

  // O banco só devolve os lançamentos dos experts de quem está logado.
  const { hoje, itens } = await carregarPainel();
  const grupo = { id: perfil.id, nome: perfil.nome, itens, resumo: resumir(itens) };

  return (
    <>
      <h1 className="flex flex-wrap items-baseline gap-x-3 text-2xl font-semibold">
        Meus lançamentos
        {grupo.resumo.faixa ? (
          <SeloFaixa faixa={grupo.resumo.faixa} className="text-base" />
        ) : null}
      </h1>
      <p className="mt-1 text-apagado">{grupo.resumo.motivo}.</p>

      <VisaoDoEstrategista grupo={grupo} hoje={hoje} quem={perfil.nome} admin={false} />
    </>
  );
}
