import Link from "next/link";
import { redirect } from "next/navigation";
import { proximoMes, regrasDoMes, type Regras } from "@/lib/comissoes";
import { formatarData, hoje } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import { FormRegras } from "./form";

// Regras da comissão (só admin). Mudança vale a partir do mês seguinte.
export default async function RegrasPage() {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") redirect("/");
  const { data } = await supabase.from("regras_comissao").select("vigente_desde, regras").order("vigente_desde", { ascending: false });
  const versoes = (data ?? []) as { vigente_desde: string; regras: Regras }[];
  const dia = hoje();
  const agora = regrasDoMes(versoes, dia.slice(0, 7));
  const proxima = proximoMes(dia);
  const programada = versoes.find((v) => v.vigente_desde === `${proxima}-01`);
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/comissoes" className="text-sm text-apagado hover:text-texto">
        ← Comissões
      </Link>
      <h1 className="text-2xl font-semibold">Regras da comissão</h1>
      <p className="mt-1 text-sm text-apagado">
        Mudança vale a partir de {formatarData(`${proxima}-01`)}: o mês corrente nunca muda.
        {programada ? " Já existe uma mudança salva para o mês que vem; o formulário mostra ela." : ""}
      </p>
      <FormRegras regras={programada ? regrasDoMes(versoes, proxima) : agora} />
    </div>
  );
}
