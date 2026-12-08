import Link from "next/link";
import { redirect } from "next/navigation";
import { NOME_DO_PAPEL, type Papel } from "@/lib/papeis";
import { obterSessao } from "@/lib/sessao";
import { supabaseConfigurado } from "@/lib/supabase/server";
import { AvisoConfiguracao } from "../aviso-configuracao";
import { sair } from "../login/actions";
import { BotaoEnviar } from "@/app/botao-enviar";
import { AtualizarAoVoltar, ConviteInstalar, Menu, MenuInferior } from "./interacoes";

export default async function PainelLayout({ children }: LayoutProps<"/">) {
  if (!supabaseConfigurado()) return <AvisoConfiguracao />;

  const { logado, perfil } = await obterSessao();
  if (!logado) redirect("/login");

  const admin = perfil?.papel === "admin";
  const menu = menuDoPapel(perfil?.papel);

  return (
    <>
      <AtualizarAoVoltar />
      <header className="border-b border-borda bg-cartao pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6 md:py-4">
          <Link href="/" className="flex shrink-0 items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-power.png" alt="Power" className="h-6 w-auto" />
            <span className="hidden text-sm text-apagado md:inline">
              {admin || perfil?.papel === "estrategista" ? "Controle de Lançamentos" : "Parcerias"}
            </span>
          </Link>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-4 text-sm">
            <Link href="/conta" className="min-w-0 truncate text-apagado hover:text-texto">
              {perfil?.nome ?? "Minha conta"}
              {perfil && perfil.papel !== "estrategista" ? ` · ${NOME_DO_PAPEL[perfil.papel]}` : ""}
            </Link>
            <form action={sair}>
              <BotaoEnviar className="rounded-lg border border-borda px-3 py-1.5 hover:border-power">
                Sair
              </BotaoEnviar>
            </form>
          </div>
          {/* Com uma tela só, menu não ajuda: some. */}
          {perfil && menu.length > 1 ? <Menu itens={menu} /> : null}
        </div>
      </header>
      {/* No celular o fim da página sobra acima da barra de baixo. */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 md:py-8">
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
      {perfil && menu.length > 1 ? <MenuInferior itens={menu} /> : null}
    </>
  );
}

// Pastas do menu do admin (Ricardo, 06/12/2026, no molde da Central Comercial do PMM).
const LANCAMENTOS = { rotulo: "Lançamentos", icone: "lancamentos" as const };
const VENDAS = { rotulo: "Vendas", icone: "crm" as const };
const GESTAO = { rotulo: "Gestão", icone: "relatorios" as const };

// Cada papel vê só a própria parte. Admin vê lançamentos e vendas.
function menuDoPapel(papel: Papel | undefined) {
  switch (papel) {
    case "admin":
      return [
        { href: "/", rotulo: "Visão geral", curto: "Início", icone: "inicio" as const, grupo: LANCAMENTOS },
        { href: "/experts", rotulo: "Experts", icone: "experts" as const, grupo: LANCAMENTOS },
        { href: "/estrategistas", rotulo: "Estrategistas", curto: "Estrateg.", icone: "pessoas" as const, grupo: LANCAMENTOS },
        { href: "/modelos", rotulo: "Modelos de checkpoint", curto: "Modelos", icone: "modelos" as const, grupo: LANCAMENTOS },
        { href: "/clientes", rotulo: "Clientes de parceria", curto: "Clientes", icone: "clientes" as const },
        { href: "/crm", rotulo: "CRM", icone: "crm" as const, grupo: VENDAS },
        { href: "/agendas", rotulo: "Agendas", icone: "agendar" as const, grupo: VENDAS },
        { href: "/horarios-livres", rotulo: "Horários livres", curto: "Livres", icone: "agendar" as const, grupo: VENDAS },
        { href: "/ofertas", rotulo: "Ofertas", icone: "ofertas" as const, grupo: VENDAS },
        { href: "/links", rotulo: "Links de venda", curto: "Links", icone: "links" as const, grupo: VENDAS },
        { href: "/rotina", rotulo: "Rotina das SDRs", curto: "SDRs", icone: "rotina" as const, grupo: VENDAS },
        { href: "/acompanhamento", rotulo: "Acompanhamento da entrega", curto: "Entrega", icone: "modelos" as const, grupo: GESTAO },
        { href: "/relatorios", rotulo: "Relatórios", icone: "relatorios" as const, grupo: GESTAO },
        { href: "/comissoes", rotulo: "Comissões", icone: "comissoes" as const, grupo: GESTAO },
        { href: "/equipe", rotulo: "Equipe de vendas", curto: "Equipe", icone: "equipe" as const, grupo: GESTAO },
      ];
    case "estrategista":
      return [
        { href: "/", rotulo: "Meus lançamentos", curto: "Lançamentos", icone: "inicio" as const },
        { href: "/experts", rotulo: "Meus experts", curto: "Experts", icone: "experts" as const },
        { href: "/clientes", rotulo: "Meus clientes de parceria", curto: "Clientes", icone: "clientes" as const },
      ];
    case "sdr":
      return [
        { href: "/prospeccao", rotulo: "Minha prospecção", curto: "Prospecção", icone: "toques" as const },
        { href: "/prospeccao/agendar", rotulo: "Agendar call", curto: "Agendar", icone: "agendar" as const },
        { href: "/prospeccao/calls", rotulo: "Minhas calls", curto: "Calls", icone: "calls" as const },
        { href: "/horarios-livres", rotulo: "Horários livres", curto: "Livres", icone: "agendar" as const },
      ];
    case "closer":
      return [
        { href: "/crm", rotulo: "Meu CRM", curto: "CRM", icone: "crm" as const },
        { href: "/horarios", rotulo: "Meus horários", curto: "Horários", icone: "agendar" as const },
        { href: "/meu-relatorio", rotulo: "Meu relatório", curto: "Relatório", icone: "relatorios" as const },
        { href: "/ofertas", rotulo: "Ofertas", icone: "ofertas" as const },
        { href: "/links", rotulo: "Links de venda", curto: "Links", icone: "links" as const },
      ];
    default:
      return [{ href: "/", rotulo: "Início", icone: "inicio" as const }];
  }
}
