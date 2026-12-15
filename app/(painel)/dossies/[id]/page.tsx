import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatarQuando } from "@/lib/vendas";
import { contarRespondidas } from "@/lib/dossie";
import { NOME_STATUS_PARCERIA } from "@/lib/entregas";
import { obterSessao } from "@/lib/sessao";
import { lerDossie } from "../dados";
import { linhasDoCliente } from "../venda";
import { TelaDossie } from "./tela";

export default async function PaginaDossie({ params }: PageProps<"/dossies/[id]">) {
  const { supabase, perfil } = await obterSessao();
  if (!perfil) redirect("/");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const dossie = await lerDossie(supabase, id);
  if (!dossie) notFound();
  const { cabecalho: c } = dossie;
  const { respondidas, total } = contarRespondidas(dossie.respostas);
  const daEntrega = perfil.papel === "admin" || perfil.papel === "estrategista";

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-apagado">
            <Link href="/dossies" className="underline hover:text-texto">
              Dossiês
            </Link>{" "}
            · {NOME_STATUS_PARCERIA[c.status as keyof typeof NOME_STATUS_PARCERIA] ?? c.status}
          </p>
          <h1 className="mt-1 text-2xl font-semibold">Dossiê · {c.nome}</h1>
          <p className="mt-1 text-sm text-apagado">
            {respondidas} de {total} perguntas respondidas
            {dossie.atualizadoEm ? ` · última atualização ${formatarQuando(dossie.atualizadoEm)}` : " · ainda não preenchido"}
            {c.pode_editar ? "" : " · só leitura"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/dossie-pdf/${id}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125"
          >
            Exportar PDF
          </a>
          {daEntrega && c.pode_editar ? (
            <Link href={`/clientes/${id}`} className="rounded-lg border border-borda px-4 py-2 text-sm hover:border-power">
              Ficha do cliente
            </Link>
          ) : null}
        </div>
      </div>

      <details className="rounded-xl border border-borda bg-cartao p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Como preencher o dossiê</summary>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-apagado">
          <li>Toda transcrição de áudio, call ou conversa do expert entra aqui. O dossiê organiza o que foi dito para qualquer pessoa usar sem reler tudo.</li>
          <li>Registre a transcrição em &quot;Registro de fontes&quot; (F1, F2…) com a data, o tipo, o link do arquivo e as perguntas que ela cobre.</li>
          <li>Em cada pergunta respondida, preencha status, fonte, uso na operação, resposta organizada, trechos literais e observações.</li>
          <li>Resposta organizada: tópicos curtos, na ordem em que o expert falou, com fatos, números, nomes e exemplos. Não interprete nem complete.</li>
          <li>Trechos literais: de 1 a 3 frases fortes, do jeito que ele falou. Viram gancho de conteúdo, texto de página e argumento de venda.</li>
          <li>Se ele responder uma pergunta dentro de outra, coloque na pergunta certa e anote &quot;(dito dentro da Pxx)&quot;.</li>
          <li>Pergunta nova: &quot;+ Pergunta extra&quot; no fim da seção que mais combina. Ela ganha o próximo número livre.</li>
          <li>Resposta que muda: não apague, acrescente com a nova fonte. Se contradiz a anterior, marque Divergência até confirmar com o expert.</li>
          <li>Sem resposta ou vaga: marque Sem resposta ou Parcial e escreva o follow-up. Ela aparece no Painel de lacunas.</li>
          <li>Informação pessoal ou delicada (saúde, família, dinheiro, casos de clientes): escreva CONFIRMAR ANTES DE USAR EM PÚBLICO nas observações.</li>
          <li>Por último, atualize a Síntese para a operação.</li>
        </ol>
      </details>

      <section className="rounded-xl border border-borda bg-cartao p-5">
        <h2 className="text-lg font-semibold">Cliente e venda</h2>
        <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {linhasDoCliente(c).map(([rotulo, valor]) => (
            <div key={rotulo} className="min-w-0">
              <dt className="text-xs text-apagado">{rotulo}</dt>
              <dd className="whitespace-pre-line text-sm [overflow-wrap:anywhere]">{valor}</dd>
            </div>
          ))}
        </dl>
      </section>

      <TelaDossie
        parceria={id}
        podeEditar={c.pode_editar}
        ficha={dossie.ficha}
        respostas={dossie.respostas}
        fontes={dossie.fontes}
        notas={dossie.notas}
        acessos={dossie.acessos}
      />
    </div>
  );
}
