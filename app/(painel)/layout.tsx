import Link from "next/link";
import { redirect } from "next/navigation";
import { NOME_DO_PAPEL, VISAO_LANCAMENTOS, type Papel } from "@/lib/papeis";
import { obterSessao } from "@/lib/sessao";
import { supabaseConfigurado } from "@/lib/supabase/server";
import { AvisoConfiguracao } from "../aviso-configuracao";
import { sair } from "../login/actions";
import { BotaoEnviar } from "@/app/botao-enviar";
import { AtualizarAoVoltar, ConviteInstalar, MenuInferior, MenuLateral } from "./interacoes";

export default async function PainelLayout({ children }: LayoutProps<"/">) {
  if (!supabaseConfigurado()) return <AvisoConfiguracao />;

  const { logado, perfil } = await obterSessao();
  if (!logado) redirect("/login");

  const menu = menuDoPapel(perfil?.papel);

  const subtitulo = perfil?.papel === "estrategista" ? "Parcerias e lançamentos" : "Parcerias";
  const conta = (
    <Link href="/conta" className="block min-w-0 truncate text-sm text-apagado hover:text-texto">
      {perfil?.nome ?? "Minha conta"}
      {perfil && perfil.papel !== "estrategista" ? ` · ${NOME_DO_PAPEL[perfil.papel]}` : ""}
    </Link>
  );
  const botaoSair = (
    <form action={sair}>
      <BotaoEnviar className="rounded-lg border border-borda px-3 py-1.5 text-sm hover:border-power">Sair</BotaoEnviar>
    </form>
  );

  return (
    <>
      <AtualizarAoVoltar />
      {/* Tablet e computador: menu lateral fixo à esquerda. */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-borda bg-cartao md:flex">
        <Link href="/" className="block px-6 pb-5 pt-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-power.png" alt="Power" className="h-6 w-auto" />
          <span className="mt-2 block text-xs text-apagado">{subtitulo}</span>
        </Link>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          {perfil && menu.length > 1 ? <MenuLateral itens={menu} /> : null}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-borda px-4 py-4">
          {conta}
          {botaoSair}
        </div>
      </aside>

      <div className="flex min-h-full flex-1 flex-col md:pl-64">
        {/* Celular: só a logo, a conta e o sair; quem navega é a barra de baixo. */}
        <header className="border-b border-borda bg-cartao pt-[env(safe-area-inset-top)] md:hidden">
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <Link href="/" className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-power.png" alt="Power" className="h-6 w-auto" />
            </Link>
            <div className="flex min-w-0 items-center gap-3">
              {conta}
              {botaoSair}
            </div>
          </div>
        </header>
        {/* No celular o fim da página sobra acima da barra de baixo. */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 md:px-8 md:py-8">
          {perfil ? (
            <>
              <ConviteInstalar />
              {children}
            </>
          ) : (
            <div className="rounded-xl border border-borda bg-cartao p-8">
              <h1 className="text-xl font-semibold">Acesso ainda não liberado</h1>
              <p className="mt-2 text-sm text-apagado">
                Seu login funciona, mas seu usuário ainda não foi liberado no
                sistema. Fale com o Ricardo.
              </p>
            </div>
          )}
        </main>
      </div>
      {perfil && menu.length > 1 ? <MenuInferior itens={menu} /> : null}
    </>
  );
}

// Pastas do menu do admin (Ricardo, 06/12/2026, no molde da Central Comercial do PMM).
const LANCAMENTOS = { rotulo: "Lançamentos", icone: "lancamentos" as const, recolhida: true };
const VENDAS = { rotulo: "Vendas", icone: "crm" as const };
const GESTAO = { rotulo: "Gestão", icone: "relatorios" as const };

// Cada papel vê só a própria parte. Admin vê lançamentos e vendas.
function menuDoPapel(papel: Papel | undefined) {
  switch (papel) {
    case "admin":
      // Ricardo, 14/12/2026: Vendas e Gestão em cima; Lançamentos (legado) numa
      // pasta recolhida no fim. Clientes de parceria foi para Gestão.
      return [
        { href: "/painel-vendas", rotulo: "Painel de vendas", curto: "Painel", icone: "relatorios" as const, grupo: VENDAS },
        { href: "/crm", rotulo: "CRM", icone: "crm" as const, grupo: VENDAS },
        { href: "/agendas", rotulo: "Agendas", icone: "agendar" as const, grupo: VENDAS },
        { href: "/horarios-livres", rotulo: "Horários livres", curto: "Livres", icone: "agendar" as const, grupo: VENDAS },
        { href: "/ofertas", rotulo: "Ofertas", icone: "ofertas" as const, grupo: VENDAS },
        { href: "/links", rotulo: "Links de venda", curto: "Links", icone: "links" as const, grupo: VENDAS },
        { href: "/rotina", rotulo: "Rotina das SDRs", curto: "SDRs", icone: "rotina" as const, grupo: VENDAS },
        { href: "/tarefas", rotulo: "Minhas tarefas", curto: "Tarefas", icone: "tarefas" as const, grupo: GESTAO },
        { href: "/clientes", rotulo: "Clientes de parceria", curto: "Clientes", icone: "clientes" as const, grupo: GESTAO },
        { href: "/dossies", rotulo: "Dossiês", icone: "modelos" as const, grupo: GESTAO },
        { href: "/acompanhamento", rotulo: "Entrega", icone: "modelos" as const, grupo: GESTAO },
        { href: "/rodizio", rotulo: "Rodízio de calls", curto: "Rodízio", icone: "calls" as const, grupo: GESTAO },
        { href: "/relatorios", rotulo: "Relatórios", icone: "relatorios" as const, grupo: GESTAO },
        { href: "/comissoes", rotulo: "Comissões", icone: "comissoes" as const, grupo: GESTAO },
        { href: "/equipe", rotulo: "Equipe de vendas", curto: "Equipe", icone: "equipe" as const, grupo: GESTAO },
        { href: VISAO_LANCAMENTOS, rotulo: "Visão geral", curto: "Visão", icone: "inicio" as const, grupo: LANCAMENTOS },
        { href: "/experts", rotulo: "Experts", icone: "experts" as const, grupo: LANCAMENTOS },
        { href: "/estrategistas", rotulo: "Estrategistas", curto: "Estrateg.", icone: "pessoas" as const, grupo: LANCAMENTOS },
        { href: "/modelos", rotulo: "Modelos de checkpoint", curto: "Modelos", icone: "modelos" as const, grupo: LANCAMENTOS },
      ];
    case "estrategista":
      return [
        { href: "/tarefas", rotulo: "Minhas tarefas", curto: "Tarefas", icone: "tarefas" as const },
        { href: "/clientes", rotulo: "Meus clientes de parceria", curto: "Clientes", icone: "clientes" as const },
        { href: "/rodizio", rotulo: "Rodízio de calls", curto: "Rodízio", icone: "calls" as const },
        { href: "/dossies", rotulo: "Dossiês", icone: "modelos" as const },
        { href: VISAO_LANCAMENTOS, rotulo: "Meus lançamentos", curto: "Lançamentos", icone: "inicio" as const, grupo: LANCAMENTOS },
        { href: "/experts", rotulo: "Meus experts", curto: "Experts", icone: "experts" as const, grupo: LANCAMENTOS },
      ];
    case "sdr":
      return [
        { href: "/prospeccao", rotulo: "Minha prospecção", curto: "Prospecção", icone: "toques" as const },
        { href: "/prospeccao/agendar", rotulo: "Agendar call", curto: "Agendar", icone: "agendar" as const },
        { href: "/prospeccao/calls", rotulo: "Minhas calls", curto: "Calls", icone: "calls" as const },
        { href: "/dossies", rotulo: "Dossiês", icone: "modelos" as const },
        { href: "/horarios-livres", rotulo: "Horários livres", curto: "Livres", icone: "agendar" as const },
      ];
    case "closer":
      return [
        { href: "/crm", rotulo: "Meu CRM", curto: "CRM", icone: "crm" as const },
        { href: "/dossies", rotulo: "Dossiês", icone: "modelos" as const },
        { href: "/horarios", rotulo: "Meus horários", curto: "Horários", icone: "agendar" as const },
        { href: "/meu-relatorio", rotulo: "Meu relatório", curto: "Relatório", icone: "relatorios" as const },
        { href: "/ofertas", rotulo: "Ofertas", icone: "ofertas" as const },
        { href: "/links", rotulo: "Links de venda", curto: "Links", icone: "links" as const },
      ];
    default:
      return [{ href: "/", rotulo: "Início", icone: "inicio" as const }];
  }
}
