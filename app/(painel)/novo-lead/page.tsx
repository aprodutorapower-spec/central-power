import Link from "next/link";
import { redirect } from "next/navigation";
import { hoje } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import { equipeDeVendas } from "../dados-vendas";
import { FormNovoLead, type OfertaDoForm } from "./formulario";

// Novo lead (Ricardo, 14/12/2026): SDR, closer e admin lançam de uma vez um lead
// que não nasceu pelo "Agendar call" (call marcada por fora, venda fechada no
// WhatsApp), com call, negociação e venda. Venda vira cliente de parceria.
export default async function NovoLeadPage() {
  const { supabase, perfil } = await obterSessao();
  const papel = perfil?.papel;
  if (!perfil || (papel !== "sdr" && papel !== "closer" && papel !== "admin")) redirect("/");
  const admin = papel === "admin";

  const [{ pessoas }, { data: ofertas }] = await Promise.all([
    equipeDeVendas(supabase, admin),
    supabase
      .from("ofertas")
      .select("id, nome, oferta_condicoes(id, nome, entrada, parcelas, valor_parcela, carencia_meses, meio, padrao, ativa, ordem)")
      .eq("ativa", true)
      .order("ordem"),
  ]);
  const ativos = pessoas.filter((p) => p.ativo);
  const ofertasDoForm: OfertaDoForm[] = (ofertas ?? []).map((o) => ({
    id: o.id,
    nome: o.nome,
    condicoes: ((o.oferta_condicoes ?? []) as (OfertaDoForm["condicoes"][number] & { ativa: boolean; ordem: number })[])
      .filter((c) => c.ativa)
      .sort((a, b) => a.ordem - b.ordem),
  }));
  const voltar = papel === "sdr" ? { href: "/prospeccao/calls", rotulo: "Minhas calls" } : { href: "/crm", rotulo: "CRM" };

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={voltar.href} className="text-sm text-apagado hover:text-texto">
        ← {voltar.rotulo}
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">Novo lead</h1>
      <p className="mt-1 text-sm text-apagado">
        Para lead que não passou pelo Agendar call: call marcada antes da Central ou por fora, venda fechada no WhatsApp etc. Preencha tudo
        o que souber. Se for venda, o cliente já entra em Clientes de parceria com as entregas e a linha do tempo, e o
        estrategista é avisado.
      </p>
      <FormNovoLead
        papel={papel}
        sdrs={ativos.filter((p) => p.papel === "sdr").map(({ id, nome }) => ({ id, nome }))}
        closers={ativos.filter((p) => p.papel === "closer").map(({ id, nome }) => ({ id, nome }))}
        ofertas={ofertasDoForm}
        hoje={hoje()}
      />
    </div>
  );
}
