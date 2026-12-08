import Link from "next/link";
import { redirect } from "next/navigation";
import { hoje } from "@/lib/datas";
import { aceites, numeros, PERFIS, periodoDe, porQuePerdemos, relatorioDoDia, remarcadas } from "@/lib/relatorios";
import { obterSessao } from "@/lib/sessao";
import { reais } from "@/lib/vendas";
import { BotaoCopiar } from "../interacoes";
import { dadosDesde } from "../dados-relatorios";
import { equipeDeVendas } from "../dados-vendas";
import { Abas, Cartao, pct, SeletorDePeriodo, Tabela, textoDoPeriodo } from "./pecas";

// Relatórios das parcerias (admin): relatório do dia para o grupo Funis,
// números do período comparados com o anterior, por SDR, por closer, aceites,
// remarcações e por que perdemos.
export default async function RelatoriosPage({ searchParams }: PageProps<"/relatorios">) {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") redirect("/");
  const params = await searchParams;
  const texto = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : "");
  const chave = texto("periodo") || "7d";
  const dia = hoje();
  const { atual, anterior } = periodoDe(chave, dia, texto("de"), texto("ate"));

  const [{ pessoas }, dados] = await Promise.all([
    equipeDeVendas(supabase, true),
    dadosDesde(supabase, anterior.de < dia ? anterior.de : dia),
  ]);
  const { leads, toques, motivos, eventos } = dados;
  const agora = numeros(atual, leads, toques, motivos);
  const antes = numeros(anterior, leads, toques, motivos);
  const sdrs = pessoas.filter((p) => p.papel === "sdr");
  const closers = pessoas.filter((p) => p.papel === "closer");

  const porSdr = sdrs
    .map((s) => ({ s, n: numeros(atual, leads, toques, motivos, { sdr: s.id }) }))
    .filter(({ s, n }) => s.ativo || n.envios || n.agendamentos || n.calls || n.vendas);
  const porCloser = closers
    .map((c) => ({
      c,
      n: numeros(atual, leads, toques, motivos, { closer: c.id }),
      contratos: leads.filter((l) => l.closer_id === c.id && l.status === "contrato").length,
    }))
    .filter(({ c, n, contratos }) => c.ativo || n.calls || n.vendas || contratos);
  const porPerfil = Object.entries(PERFIS).map(([id, nome]) => ({ nome, n: numeros(atual, leads, toques, motivos, { perfil: id }) }));
  const aceite = aceites(atual, eventos, leads);
  const perdas = porQuePerdemos(atual, leads, motivos);
  const doDia = relatorioDoDia(dia, leads, toques, motivos, pessoas.filter((p) => p.ativo));

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold">Relatórios</h1>
      <p className="mt-1 text-sm text-apagado">
        Call conta pelo dia do horário da call; agendamento, pelo dia em que foi marcado; venda, pelo dia da venda. A
        call conta para a SDR que está com o lead hoje.
      </p>
      <Abas atual="resumo" />

      <section className="mt-6 rounded-xl border border-borda bg-cartao p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Relatório de hoje para o grupo Funis</h2>
          <BotaoCopiar texto={doDia} className="rounded-lg bg-power px-4 py-2 text-sm font-semibold hover:brightness-125">
            Copiar relatório
          </BotaoCopiar>
        </div>
        <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-cartao-2 p-3 text-xs">{doDia}</pre>
      </section>

      <SeletorDePeriodo base="/relatorios" chave={chave} atual={atual} />
      <p className="mt-2 text-sm text-apagado">
        {textoDoPeriodo(atual)}, comparado com {textoDoPeriodo(anterior)}.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Cartao titulo="Agendamentos" valor={String(agora.agendamentos)} diferenca={String(antes.agendamentos)} />
        <Cartao titulo="Calls realizadas" valor={String(agora.realizadas)} diferenca={String(antes.realizadas)} nota={`de ${agora.calls} marcadas no período`} />
        <Cartao titulo="Comparecimento" valor={pct(agora.comparecimento)} diferenca={pct(antes.comparecimento)} />
        <Cartao titulo="Conversão" valor={pct(agora.conversao)} diferenca={pct(antes.conversao)} nota="vendas ÷ calls realizadas" />
        <Cartao titulo="Vendas" valor={String(agora.vendas)} diferenca={String(antes.vendas)} nota={agora.vendas ? `${agora.cheias} cheias` : undefined} />
        <Cartao titulo="Faturamento (contratos)" valor={reais(agora.faturamento)} diferenca={reais(antes.faturamento)} nota={`entradas: ${reais(agora.entradas)}`} />
      </div>

      <section className="mt-10">
        <h2 className="font-semibold">Por SDR</h2>
        {porSdr.length ? (
          <Tabela
            cabecalho={["SDR", "Envios", "Abordagens", "Follows", "Conversões", "Agendamentos", "Comparecimento", "Vendas"]}
            linhas={porSdr.map(({ s, n }) => [
              s.nome,
              n.envios,
              n.frias + n.quentes,
              n.follows,
              n.conversoes,
              n.agendamentos,
              pct(n.comparecimento),
              n.vendas,
            ])}
          />
        ) : (
          <p className="mt-2 text-sm text-apagado">Nenhuma SDR com movimento.</p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="font-semibold">Por perfil do Instagram</h2>
        <Tabela
          cabecalho={["Perfil", "Envios", "Abordagens frias", "Abordagens quentes", "Follows", "Conversões", "Agendamentos", "Calls realizadas", "Vendas"]}
          linhas={porPerfil.map(({ nome, n }) => [
            nome,
            n.envios,
            n.frias,
            n.quentes,
            n.follows,
            n.conversoes,
            n.agendamentos,
            n.realizadas,
            n.vendas,
          ])}
        />
        <p className="mt-2 text-xs text-apagado">
          Envios e conversões pelo perfil que a SDR escolheu ao registrar o touch point (os de antes de 07/12/2026 ficaram sem
          perfil). Agendamentos, calls e vendas pelo perfil marcado no lead.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="font-semibold">Por closer</h2>
        {porCloser.length ? (
          <>
            <Tabela
              cabecalho={["Closer", "Calls", "Realizadas", "Não compareceu", "Comparecimento", "Conversão", "Vendas", "Faturamento", "Contratos em aberto"]}
              linhas={porCloser.map(({ c, n, contratos }) => [
                c.nome,
                n.calls,
                n.realizadas,
                n.naoCompareceram,
                pct(n.comparecimento),
                pct(n.conversao),
                n.vendas,
                reais(n.faturamento),
                contratos,
              ])}
            />
            <p className="mt-2 flex flex-wrap gap-2 text-sm">
              {porCloser.map(({ c }) => (
                <Link
                  key={c.id}
                  href={`/meu-relatorio?closer=${c.id}&periodo=${chave}${chave === "personalizado" ? `&de=${atual.de}&ate=${atual.ate}` : ""}`}
                  className="rounded-full border border-borda px-3 py-1 hover:border-power"
                >
                  Relatório de {c.nome}
                </Link>
              ))}
            </p>
          </>
        ) : (
          <p className="mt-2 text-sm text-apagado">Nenhum closer com movimento.</p>
        )}
      </section>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <section>
          <h2 className="font-semibold">Aceitaram sem agenda</h2>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1 rounded-xl border border-borda bg-cartao p-4 text-sm">
            <dt className="text-apagado">Aceitaram no período</dt>
            <dd className="text-right tabular-nums">{aceite.aceitaram}</dd>
            <dt className="text-apagado">Já agendaram</dt>
            <dd className="text-right tabular-nums">{aceite.agendaram}</dd>
            <dt className="text-apagado">Desistiram</dt>
            <dd className="text-right tabular-nums">{aceite.desistiram}</dd>
            <dt className="text-apagado">Ainda aguardando</dt>
            <dd className="text-right tabular-nums">{aceite.aguardando}</dd>
            <dt className="text-apagado">Média entre aceitar e agendar</dt>
            <dd className="text-right tabular-nums">
              {aceite.mediaDias === null ? "—" : `${aceite.mediaDias.toFixed(1).replace(".", ",")} dias`}
            </dd>
          </dl>
          <p className="mt-3 text-sm">
            <span className="text-apagado">Remarcadas a pedido do lead (antes da call):</span>{" "}
            <span className="tabular-nums">{remarcadas(atual, eventos)}</span>
          </p>
        </section>
        <section>
          <h2 className="font-semibold">Por que perdemos</h2>
          {perdas.length ? (
            <ul className="mt-2 divide-y divide-borda rounded-xl border border-borda bg-cartao text-sm">
              {perdas.map((p) => (
                <li key={p.motivo} className="flex justify-between gap-4 px-4 py-2">
                  <span>{p.motivo}</span>
                  <span className="tabular-nums">{p.total}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-apagado">Nenhuma perda no período.</p>
          )}
          <p className="mt-2 text-xs text-apagado">Perda conta pelo dia em que o lead foi marcado como Perdido.</p>
        </section>
      </div>
    </div>
  );
}
