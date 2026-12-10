// Lado do servidor da conferência das agendas (regras em conferencia-agenda.ts).
// A tarefa do GitHub pede a lista de páginas, abre cada uma e devolve os
// horários que leu; aqui a Central compara com a própria grade e guarda.
import { hoje } from "./datas";
import { compararAgenda, fimDoDia, inicioDoDia, periodoConferido } from "./conferencia-agenda";
import { atualizarAgendas } from "./google-sincronia";
import { criarClienteAdmin } from "./supabase/admin";

export type ResultadoDaPagina = {
  closer_id: string;
  horarios?: string[];
  duracao?: number | null;
  erro?: string | null;
};

// O que a tarefa precisa abrir.
export async function paginasParaConferir() {
  const admin = criarClienteAdmin();
  const { data } = await admin
    .from("agenda_closer")
    .select("perfil_id, pagina_agendamento, perfis!inner(nome, ativo)")
    .not("pagina_agendamento", "is", null);
  const periodo = periodoConferido(hoje());
  return {
    de: inicioDoDia(periodo.de),
    ate: fimDoDia(periodo.ate),
    paginas: ((data ?? []) as unknown as { perfil_id: string; pagina_agendamento: string; perfis: { nome: string; ativo: boolean } }[])
      .filter((a) => a.perfis.ativo !== false)
      .map((a) => ({ closer_id: a.perfil_id, nome: a.perfis.nome, link: a.pagina_agendamento })),
  };
}

// Recebe o que a tarefa leu, compara com a Central e guarda.
export async function gravarConferencias(resultados: ResultadoDaPagina[]) {
  const admin = criarClienteAdmin();
  const periodo = periodoConferido(hoje());
  const { data: cadastradas } = await admin
    .from("agenda_closer")
    .select("perfil_id, duracao_min")
    .not("pagina_agendamento", "is", null);
  const duracoes = new Map((cadastradas ?? []).map((a) => [a.perfil_id, a.duracao_min as number]));
  const validos = resultados.filter((r) => duracoes.has(r.closer_id));
  if (!validos.length) return 0;

  // A agenda do Google precisa estar lida agora, senão um compromisso novo
  // pareceria diferença.
  await atualizarAgendas(validos.map((r) => r.closer_id), 0);
  const { data: grade, error } = await admin.rpc("grade_para_conferencia", { p_de: periodo.de, p_ate: periodo.ate });
  if (error) throw new Error(error.message);
  const linhas = (grade ?? []) as { closer_id: string; inicio: string; situacao: string }[];

  for (const r of validos) {
    const erro = r.erro ? String(r.erro).slice(0, 300) : null;
    const horarios = (r.horarios ?? []).filter((h) => !Number.isNaN(new Date(h).getTime()));
    const diferencas = erro
      ? []
      : compararAgenda({
          pagina: horarios,
          grade: linhas.filter((l) => l.closer_id === r.closer_id),
          de: inicioDoDia(periodo.de),
          ate: fimDoDia(periodo.ate),
          duracaoPagina: r.duracao ?? null,
          duracaoCentral: duracoes.get(r.closer_id),
        });
    await admin.from("conferencias_agenda").upsert({
      closer_id: r.closer_id,
      conferido_em: new Date().toISOString(),
      de: periodo.de,
      ate: periodo.ate,
      horarios_pagina: horarios.length,
      duracao_pagina: r.duracao ?? null,
      diferencas,
      erro,
    });
  }
  return validos.length;
}
