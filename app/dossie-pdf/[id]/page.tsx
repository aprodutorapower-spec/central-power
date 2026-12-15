import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { contarRespondidas, lacunas, nomeDoFollowup, nomeDoStatus, nomeDoUso, perguntasDaSecao, respostaVazia, SECOES, SINTESE } from "@/lib/dossie";
import { formatarData } from "@/lib/datas";
import { obterSessao } from "@/lib/sessao";
import { formatarQuando } from "@/lib/vendas";
import { lerDossie } from "@/app/(painel)/dossies/dados";
import { linhasDoCliente } from "@/app/(painel)/dossies/venda";
import { Imprimir } from "./imprimir";

export const metadata: Metadata = { title: "Dossiê" };

// Versão para imprimir ou salvar em PDF: fundo branco, só leitura, sem os acessos.
export default async function DossieEmPdf({ params }: PageProps<"/dossie-pdf/[id]">) {
  const { supabase, perfil } = await obterSessao();
  if (!perfil) redirect("/login");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await lerDossie(supabase, id);
  if (!d) notFound();
  const c = d.cabecalho;
  const mapa = new Map(d.respostas.map((r) => [r.codigo, r]));
  const perguntas = SECOES.flatMap((s) => perguntasDaSecao(s, d.respostas));
  const { respondidas, total } = contarRespondidas(d.respostas);
  const pendentes = lacunas(perguntas, mapa);
  const transcricoes = perguntas.filter((p) => mapa.get(p.codigo)?.transcricao.trim());

  return (
    <main className="dossie-pdf mx-auto w-full max-w-3xl bg-white px-8 py-10 text-[13px] leading-relaxed text-neutral-900 print:max-w-none print:px-0 print:py-0">
      <style>{`
        body { background: #fff !important; }
        body::before, body::after { display: none !important; }
        @page { size: A4; margin: 16mm 14mm; }
        .dossie-pdf h2 { break-after: avoid; }
        .dossie-pdf .bloco { break-inside: avoid; }
      `}</style>
      <Imprimir />

      <header className="border-b-2 border-[#9B0700] pb-4">
        <p className="text-xs font-semibold tracking-widest text-[#9B0700]">POWER · DOSSIÊ DO CLIENTE</p>
        <h1 className="mt-1 font-sans text-2xl font-bold text-neutral-900">{c.nome}</h1>
        <p className="mt-1 text-neutral-600">
          {respondidas} de {total} perguntas respondidas
          {d.atualizadoEm ? ` · última atualização ${formatarQuando(d.atualizadoEm)}` : ""} · exportado em {formatarData(new Date().toISOString().slice(0, 10))}
        </p>
      </header>

      <Secao titulo="Ficha">
        <Tabela
          linhas={[
            ["@ principal", d.ficha.arroba || "—"],
            ["Nicho / área", d.ficha.nicho || "—"],
            ["Modelo de parceria", d.ficha.modelo_parceria || "—"],
          ]}
        />
      </Secao>

      <Secao titulo="Cliente e venda">
        <Tabela linhas={linhasDoCliente(c)} />
      </Secao>

      <Secao titulo="Síntese para a operação">
        {SINTESE.map(([campo, nome]) => (
          <div key={campo} className="bloco mb-3">
            <h3 className="font-semibold">{nome}</h3>
            <Texto>{d.ficha[campo]}</Texto>
          </div>
        ))}
      </Secao>

      <Secao titulo="Banco de perguntas">
        {SECOES.map((s) => (
          <div key={s.letra} className="mb-4">
            <h3 className="mb-2 font-sans text-base font-bold text-[#9B0700]">
              {s.letra} · {s.nome}
            </h3>
            {perguntasDaSecao(s, d.respostas).map((p) => {
              const r = mapa.get(p.codigo) ?? respostaVazia(p.codigo, p.secao);
              return (
                <div key={p.codigo} className="bloco mb-3 border-l-2 border-neutral-300 pl-3">
                  <h4 className="font-semibold">
                    {p.codigo} · {p.texto}
                  </h4>
                  <p className="text-xs text-neutral-600">
                    {nomeDoStatus(r.status)}
                    {r.fonte ? ` · Fonte: ${r.fonte}` : ""}
                    {r.usos.length ? ` · Uso: ${r.usos.map(nomeDoUso).join(", ")}` : ""}
                  </p>
                  {r.resposta.trim() ? <Texto>{r.resposta}</Texto> : null}
                  {r.trechos.trim() ? (
                    <p className="mt-1 whitespace-pre-line italic text-neutral-700">“{r.trechos.trim()}”</p>
                  ) : null}
                  {r.observacoes.trim() ? <p className="mt-1 whitespace-pre-line text-neutral-700">Observações: {r.observacoes}</p> : null}
                </div>
              );
            })}
          </div>
        ))}
      </Secao>

      <Secao titulo="Painel de lacunas e follow-ups">
        {pendentes.length ? (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-neutral-100">
                <th className="border border-neutral-300 px-2 py-1">Pergunta</th>
                <th className="border border-neutral-300 px-2 py-1">Status</th>
                <th className="border border-neutral-300 px-2 py-1">Follow-up</th>
                <th className="border border-neutral-300 px-2 py-1">Situação</th>
              </tr>
            </thead>
            <tbody>
              {pendentes.map(({ pergunta: p, resposta: r }) => (
                <tr key={p.codigo} className="bloco">
                  <td className="border border-neutral-300 px-2 py-1">
                    {p.codigo} · {p.texto}
                  </td>
                  <td className="border border-neutral-300 px-2 py-1">{nomeDoStatus(r.status)}</td>
                  <td className="border border-neutral-300 px-2 py-1">{r.followup || "—"}</td>
                  <td className="border border-neutral-300 px-2 py-1">{r.followup ? nomeDoFollowup(r.followup_status) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>Nenhuma lacuna.</p>
        )}
      </Secao>

      <Secao titulo="Registro de fontes">
        {d.fontes.length ? (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-neutral-100">
                {["ID", "Data", "Tipo", "Arquivo / local", "Perguntas"].map((t) => (
                  <th key={t} className="border border-neutral-300 px-2 py-1">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.fontes.map((f) => (
                <tr key={f.id} className="bloco">
                  <td className="border border-neutral-300 px-2 py-1">{f.codigo}</td>
                  <td className="border border-neutral-300 px-2 py-1">{f.dia ? formatarData(f.dia) : "—"}</td>
                  <td className="border border-neutral-300 px-2 py-1">{f.tipo || "—"}</td>
                  <td className="border border-neutral-300 px-2 py-1 [overflow-wrap:anywhere]">{f.local || "—"}</td>
                  <td className="border border-neutral-300 px-2 py-1">{f.perguntas || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>Nenhuma fonte registrada.</p>
        )}
      </Secao>

      <Secao titulo="Anotações e links">
        {d.notas.length ? (
          d.notas.map((n) => (
            <div key={n.id} className="bloco mb-3">
              <h3 className="font-semibold">{n.titulo || "Sem título"}</h3>
              <Texto>{n.texto}</Texto>
            </div>
          ))
        ) : (
          <p>Nenhuma anotação.</p>
        )}
      </Secao>

      {transcricoes.length ? (
        <Secao titulo="Anexo · Transcrição por pergunta">
          {transcricoes.map((p) => (
            <div key={p.codigo} className="mb-3">
              <h3 className="font-semibold">
                {p.codigo} · {p.texto}
              </h3>
              <Texto>{mapa.get(p.codigo)?.transcricao}</Texto>
            </div>
          ))}
        </Secao>
      ) : null}
    </main>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="mb-3 border-b border-neutral-300 pb-1 font-sans text-lg font-bold text-neutral-900">{titulo}</h2>
      {children}
    </section>
  );
}

function Tabela({ linhas }: { linhas: [string, string][] }) {
  return (
    <table className="w-full border-collapse text-left">
      <tbody>
        {linhas.map(([rotulo, valor]) => (
          <tr key={rotulo} className="bloco">
            <th className="w-44 border border-neutral-300 bg-neutral-100 px-2 py-1 align-top font-semibold">{rotulo}</th>
            <td className="whitespace-pre-line border border-neutral-300 px-2 py-1 [overflow-wrap:anywhere]">{valor}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Texto({ children }: { children?: string }) {
  if (!children?.trim()) return <p className="text-neutral-500">—</p>;
  return <p className="mt-1 whitespace-pre-line [overflow-wrap:anywhere]">{children}</p>;
}
