import { redirect } from "next/navigation";
import { resumir } from "@/lib/painel";
import { obterSessao } from "@/lib/sessao";
import { carregarPainel } from "../../dados-painel";
import { VisaoDoEstrategista } from "../../visao-estrategista";
import { VisaoGeral } from "../../visao-geral";
import { SeloFaixa } from "../painel-metas";

// Lançamentos (legado desde 14/12/2026, pasta recolhida no fim do menu). Admin vê
// a visão geral; o estrategista, os próprios lançamentos (a mesma tela que o
// admin vê dele, sem o botão de cobrança). Até essa data era o "/".
export default async function VisaoDosLancamentos() {
  const { perfil } = await obterSessao();
  if (!perfil) redirect("/login");
  if (perfil.papel === "admin") return <VisaoGeral />;
  if (perfil.papel !== "estrategista") redirect("/");
  // O banco só devolve os lançamentos dos experts de quem está logado.
  const { hoje, itens } = await carregarPainel();
  const grupo = { id: perfil.id, nome: perfil.nome, itens, resumo: resumir(itens) };

  return (
    <>
      <h1 className="flex flex-wrap items-baseline gap-x-3 text-2xl font-semibold">
        Meus lançamentos
        {grupo.resumo.faixa ? <SeloFaixa faixa={grupo.resumo.faixa} className="text-base" /> : null}
      </h1>
      <p className="mt-1 text-apagado">{grupo.resumo.motivo}.</p>

      <VisaoDoEstrategista grupo={grupo} hoje={hoje} quem={perfil.nome} admin={false} />
    </>
  );
}
