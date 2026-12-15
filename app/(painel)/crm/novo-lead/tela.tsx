import Link from "next/link";
import { redirect } from "next/navigation";
import { hoje } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import { equipeDeVendas } from "../../dados-vendas";
import { FormNovoLead, type Modo, type OfertaDoForm } from "./formulario";

// Novo lead e Novo cliente (Ricardo, 14/12/2026): SDR, closer e admin cadastram
// quem não nasceu pelo "Agendar call". Lead vai para uma call ou está em
// follow-up; cliente já fechou e vira cliente de parceria na hora.
export async function TelaDeCadastro({ modo }: { modo: Modo }) {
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
      <h1 className="mt-2 text-2xl font-semibold">{modo === "cliente" ? "Novo cliente" : "Novo lead"}</h1>
      <p className="mt-1 text-sm text-apagado">
        {modo === "cliente"
          ? "Para quem já fechou e não passou pela venda na Central (venda no WhatsApp, call de antes da Central etc.). O cliente entra em Clientes de parceria com as entregas e a linha do tempo contadas do dia da venda, e o estrategista é avisado."
          : "Para lead que não passou pelo Agendar call: call marcada antes da Central ou por fora, ou lead em follow-up depois da call. Quem já fechou entra pelo Novo cliente."}
      </p>
      <FormNovoLead
        modo={modo}
        papel={papel}
        sdrs={ativos.filter((p) => p.papel === "sdr").map(({ id, nome }) => ({ id, nome }))}
        closers={ativos.filter((p) => p.papel === "closer").map(({ id, nome }) => ({ id, nome }))}
        ofertas={ofertasDoForm}
        hoje={hoje()}
      />
    </div>
  );
}
