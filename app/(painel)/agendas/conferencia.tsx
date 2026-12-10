import { HORAS_SEM_CONFERENCIA, linhasDasDiferencas, type Diferenca } from "@/lib/conferencia-agenda";
import { formatarQuando } from "@/lib/vendas";

export type Conferencia = {
  conferido_em: string;
  horarios_pagina: number;
  diferencas: Diferenca[];
  erro: string | null;
};

// Resultado da última conferência de um closer com a página do Google.
export function ConferenciaDaPagina({ conferencia, agora = new Date() }: { conferencia: Conferencia | null; agora?: Date }) {
  if (!conferencia) {
    return <p className="mt-2 text-sm text-apagado">Ainda não conferida. A próxima conferência sai em algumas horas.</p>;
  }
  const velha = agora.getTime() - new Date(conferencia.conferido_em).getTime() > HORAS_SEM_CONFERENCIA * 3_600_000;
  const quando = `Conferida em ${formatarQuando(conferencia.conferido_em)}`;
  if (conferencia.erro) {
    return (
      <p className="mt-2 text-sm text-power-claro">
        {quando}: não consegui ler a página ({conferencia.erro}). Confira se o link ainda abre.
      </p>
    );
  }
  const linhas = linhasDasDiferencas(conferencia.diferencas);
  return (
    <div className="mt-2 text-sm">
      {linhas.length ? (
        <>
          <p className="font-semibold text-power-claro">{quando}: diferente da página do Google.</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {linhas.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-ok">
          {quando}: igual à página do Google ({conferencia.horarios_pagina} horários nos próximos dias).
        </p>
      )}
      {velha ? (
        <p className="mt-1 text-power-claro">A última conferência é antiga: a conferência automática pode ter parado.</p>
      ) : null}
    </div>
  );
}
