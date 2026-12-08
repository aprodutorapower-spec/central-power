import { redirect } from "next/navigation";
import { formatarData, hoje, somarDias } from "@/lib/datas";
import {
  CHECKLIST,
  contar,
  envios,
  grupoFeito,
  horaSP,
  META_ENVIOS_DIA,
  metaAte,
  porPerfil,
} from "@/lib/prospeccao";
import { obterSessao } from "@/lib/sessao";

type Resumo = { sdr_id: string; dia: string; tipo: string; total: number };

// Quantos dias o histórico mostra.
const DIAS_DE_HISTORICO = 14;

const PRAZO_CURTO: Record<string, string> = {
  abertura: "9h",
  links1: "12h",
  links2: "18h",
  relatorio: "19h30",
};

export default async function RotinaPage() {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") redirect("/");

  const dia = hoje();
  const desde = somarDias(dia, -(DIAS_DE_HISTORICO - 1));
  const [{ data: sdrs }, { data: toques }, { data: resumo }, { data: marcas }] = await Promise.all([
    supabase.from("perfis").select("id, nome").eq("papel", "sdr").eq("ativo", true).order("nome"),
    supabase.from("toques").select("sdr_id, tipo, dia, criado_em, perfil").eq("dia", dia).order("criado_em"),
    // Dias anteriores já chegam somados pelo banco.
    supabase.rpc("resumo_toques", { p_desde: desde }),
    supabase.from("checklist_marcas").select("sdr_id, dia, item").gte("dia", desde),
  ]);

  const hora = horaSP(new Date()).hora;
  const esperado = metaAte(hora);
  const doDia = <T extends { sdr_id: string; dia: string }>(lista: T[] | null, sdr: string, d: string) =>
    (lista ?? []).filter((x) => x.sdr_id === sdr && x.dia === d);

  // Histórico: um registro por SDR e dia em que houve toque ou checklist.
  const historico = (sdrs ?? [])
    .flatMap((sdr) =>
      Array.from({ length: DIAS_DE_HISTORICO }, (_, i) => somarDias(dia, -i)).map((d) => {
        const linhas = doDia(resumo as Resumo[] | null, sdr.id, d);
        const m = new Set(doDia(marcas, sdr.id, d).map((x) => x.item));
        const c = contar(linhas.flatMap((l) => Array<{ tipo: string }>(Number(l.total)).fill(l)));
        return {
          d,
          sdr: sdr.nome,
          tem: linhas.length > 0 || m.size > 0,
          envios: envios(c),
          conversoes: c.conversao,
          agendamentos: c.agendamento,
          prazos: CHECKLIST.filter((g) => grupoFeito(g, m)).length,
        };
      }),
    )
    .filter((linha) => linha.tem && linha.d !== dia)
    .sort((a, b) => (a.d === b.d ? a.sdr.localeCompare(b.sdr) : b.d.localeCompare(a.d)));

  return (
    <>
      <h1 className="text-2xl font-semibold">Rotina das SDRs</h1>
      <p className="mt-1 text-apagado">
        Hoje, {formatarData(dia)}. Meta de {META_ENVIOS_DIA} envios por dia; às {hora}h o ritmo
        pede {esperado}.
      </p>

      {sdrs?.length ? null : (
        <p className="mt-6 rounded-xl border border-borda bg-cartao p-6 text-sm text-apagado">
          Nenhuma SDR cadastrada. O admin adiciona em Equipe de vendas.
        </p>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {(sdrs ?? []).map((sdr) => {
          const t = doDia(toques, sdr.id, dia);
          const m = new Set(doDia(marcas, sdr.id, dia).map((x) => x.item));
          const c = contar(t);
          const total = envios(c);
          const ultimo = t.at(-1);
          const noRitmo = total >= esperado;
          return (
            <section key={sdr.id} className="rounded-xl border border-borda bg-cartao p-5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-semibold">{sdr.nome}</h2>
                <span className="text-xs text-apagado">
                  {ultimo
                    ? `último touch point ${String(horaSP(new Date(ultimo.criado_em)).hora).padStart(2, "0")}:${String(horaSP(new Date(ultimo.criado_em)).minuto).padStart(2, "0")}`
                    : "nenhum touch point hoje"}
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-3">
                <span className="text-2xl font-semibold tabular-nums">
                  {total} <span className="text-sm font-normal text-apagado">/ {META_ENVIOS_DIA}</span>
                </span>
                <span className={`text-sm ${noRitmo ? "text-ok" : "text-atencao"}`}>
                  {noRitmo ? "no ritmo" : "abaixo do ritmo"}
                </span>
              </div>
              <div className="relative mt-2 h-2 rounded-full bg-cartao-2">
                <div
                  className="h-full rounded-full bg-power"
                  style={{ width: `${Math.min(100, (total / META_ENVIOS_DIA) * 100)}%` }}
                />
                <div
                  className="absolute -top-1 h-4 w-0.5 bg-texto"
                  style={{ left: `${(esperado / META_ENVIOS_DIA) * 100}%` }}
                  title={`Esperado até agora: ${esperado}`}
                />
              </div>
              <dl className="mt-4 grid grid-cols-4 gap-2 text-sm">
                {(
                  [
                    ["Frias", c.fria],
                    ["Quentes", c.quente],
                    ["Follows", c.follow],
                    ["Conversões", c.conversao],
                  ] as const
                ).map(([rotulo, valor]) => (
                  <div key={rotulo}>
                    <dt className="text-xs text-apagado">{rotulo}</dt>
                    <dd className="font-semibold tabular-nums">{valor}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-apagado">
                {porPerfil(t)
                  .map((p) => `${p.nome}: ${envios(p.c)} envios, ${p.c.conversao} conv.`)
                  .join(" · ")}
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {CHECKLIST.map((g) => {
                  const feito = grupoFeito(g, m);
                  return (
                    <span
                      key={g.id}
                      className={`rounded-full border px-2 py-0.5 text-xs ${feito ? "border-ok text-ok" : "border-borda text-apagado"}`}
                    >
                      {PRAZO_CURTO[g.id]} · {feito ? "feito" : "pendente"}
                    </span>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Histórico</h2>
        <p className="mt-1 text-sm text-apagado">Últimos {DIAS_DE_HISTORICO} dias, sem contar hoje.</p>
        {historico.length ? (
          <div className="mt-3 overflow-x-auto rounded-xl border border-borda bg-cartao">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-apagado">
                <tr>
                  <th className="px-4 py-2 font-normal">Dia</th>
                  <th className="px-4 py-2 font-normal">SDR</th>
                  <th className="px-4 py-2 text-right font-normal">Envios</th>
                  <th className="px-4 py-2 text-right font-normal">Conversões</th>
                  <th className="px-4 py-2 text-right font-normal">Agendamentos</th>
                  <th className="px-4 py-2 text-right font-normal">Prazos cumpridos</th>
                </tr>
              </thead>
              <tbody>
                {historico.map((l) => (
                  <tr key={`${l.d}-${l.sdr}`} className="border-t border-borda">
                    <td className="px-4 py-2 tabular-nums">{formatarData(l.d).slice(0, 5)}</td>
                    <td className="px-4 py-2">{l.sdr}</td>
                    <td className={`px-4 py-2 text-right tabular-nums ${l.envios < META_ENVIOS_DIA ? "text-atencao" : ""}`}>
                      {l.envios}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{l.conversoes}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{l.agendamentos}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {l.prazos} de {CHECKLIST.length}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 rounded-xl border border-dashed border-borda p-4 text-sm text-apagado">
            O histórico começa a aparecer a partir do primeiro dia de uso.
          </p>
        )}
      </section>
    </>
  );
}
