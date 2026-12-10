// O que vira tarefa no Asana do Ricardo: rotina parada e conexão quebrada.
// A rotina de avisos (uma tarefa agendada do Claude, com o conector do Asana)
// lê esta lista e cria uma tarefa para cada item novo.
//
// Imports com ".ts" pelo mesmo motivo de urgencia.ts: os testes rodam no Node.
import {
  avisosDeConexao,
  horasDesde,
  HORAS_SEM_ROTINA,
  quando,
  verbaParada,
} from "./conexoes.ts";
import { linhasDasDiferencas, type Diferenca } from "./conferencia-agenda.ts";
import { janelaDeVendas } from "./urgencia.ts";
import type { Lancamento } from "./marcos";

export const SITE = "https://central-power.vercel.app";

// "a rotina da Berry", "a rotina do Meta Ads"...
export const ROTINAS = {
  berry: "da Berry",
  meta: "do Meta Ads",
  avisos: "de avisos no Asana",
  google: "da Google Agenda dos closers",
  paginas: "de conferência das páginas de agendamento dos closers",
} as const;
export type NomeRotina = keyof typeof ROTINAS;
export type Rotina = { nome: string; ultima_execucao: string };

export type Aviso = {
  chave: string;
  lancamento_id: string | null;
  titulo: string;
  detalhe: string;
};

// Rotinas que perderam uma rodada (mais de 16 horas sem rodar).
export function rotinasParadas(rotinas: Rotina[], agora: Date) {
  return rotinas
    .filter(
      (r): r is Rotina & { nome: NomeRotina } =>
        r.nome in ROTINAS && horasDesde(r.ultima_execucao, agora) > HORAS_SEM_ROTINA,
    )
    .map((r) => ({
      nome: r.nome,
      texto: `A rotina ${ROTINAS[r.nome]} não roda desde ${quando(r.ultima_execucao)}`,
    }));
}

const O_QUE_FAZER = {
  berry: {
    desconectado: "Abra o expert, entre em Berry, cole a chave de API e escolha o produto do ingresso.",
    erro: "Confira a chave de API da Berry do expert (pode ter sido trocada ou apagada) e o produto escolhido.",
    parado: "A Berry deste lançamento perdeu uma rodada. Abra o lançamento e clique em “Atualizar pela Berry agora” para ver o erro.",
  },
  meta: {
    desconectado: "Em Editar lançamento, preencha a conta de anúncios e as palavras do nome das campanhas (só o admin).",
    erro: "Confira a conta de anúncios e as palavras do filtro em Editar lançamento, e se o conector do Meta Ads tem acesso a essa conta.",
    parado: "O Meta Ads deste lançamento perdeu uma rodada. Confira a rotina em https://claude.ai/code/routines.",
  },
} as const;

const VERBA_PARADA =
  "O Meta Ads está sendo lido normalmente, a captação está aberta e o investido não sobe. Confira no Gerenciador de Anúncios se as campanhas estão ativas e se a forma de pagamento da conta está em dia.";

const DETALHE_ROTINA: Record<Exclude<NomeRotina, "avisos">, string> = {
  berry:
    "Nenhum lançamento está recebendo ingressos e receita. O agendador fica no banco (Supabase, tarefa berry-3x-ao-dia). Peça ao Claude para conferir.",
  meta: "Nenhum lançamento está recebendo a verba. Confira em https://claude.ai/code/routines se a rotina “Central Power: verba do Meta Ads” está ligada e se o conector do Meta Ads continua conectado.",
  google:
    "A Central não está lendo a Google Agenda dos closers: as SDRs podem ver horários livres que já estão ocupados. O agendador fica no banco (Supabase, tarefa google-15-min). Peça ao Claude para conferir.",
  paginas:
    "A conferência diária das agendas com as páginas de agendamento do Google parou. Ela roda no GitHub (aba Actions do repositório central-power, tarefa “Conferir agendas”); o GitHub desliga tarefas agendadas de repositórios sem mudanças há 60 dias. Peça ao Claude para conferir.",
};

export function avisosParaAsana(dados: {
  lancamentos: (Lancamento & { experts: { nome: string } })[];
  rotinas: Rotina[];
  // Fotos de métricas dos lançamentos ativos (para o aviso de verba parada).
  fotos?: { lancamento_id: string; criado_em: string; verba_investida: number | null }[];
  // Última conferência de cada closer com a página de agendamento do Google.
  agendas?: { closer_id: string; nome: string; diferencas: Diferenca[]; erro: string | null }[];
  hoje: string;
  agora: Date;
}): Aviso[] {
  // A rotina de avisos é quem cria as tarefas: não tem como avisar de si mesma.
  const paradas = rotinasParadas(dados.rotinas, dados.agora).filter((r) => r.nome !== "avisos");
  const avisos: Aviso[] = paradas.map((rotina) => ({
    chave: `rotina:${rotina.nome}`,
    lancamento_id: null,
    titulo: `Central Power: ${rotina.texto.charAt(0).toLowerCase()}${rotina.texto.slice(1)}`,
    detalhe: DETALHE_ROTINA[rotina.nome as Exclude<NomeRotina, "avisos">],
  }));

  // Conferência das agendas com as páginas de agendamento do Google: uma
  // tarefa por closer com diferença (ou que não deu para ler).
  for (const c of dados.agendas ?? []) {
    if (c.erro) {
      avisos.push({
        chave: `agenda:${c.closer_id}:erro`,
        lancamento_id: null,
        titulo: `Central Power: não consegui abrir a página de agendamento do Google de ${c.nome}`,
        detalhe: `${c.erro}\n\nConfira se o link cadastrado em Meus horários ainda funciona: ${SITE}/horarios?closer=${c.closer_id}`,
      });
    } else if (c.diferencas.length) {
      avisos.push({
        chave: `agenda:${c.closer_id}:diferente`,
        lancamento_id: null,
        titulo: `Central Power: a agenda de ${c.nome} na Central está diferente da página de agendamento do Google`,
        detalhe: `${linhasDasDiferencas(c.diferencas).join("\n")}\n\nAcerte os horários em Meus horários (${SITE}/horarios?closer=${c.closer_id}) ou a página do Google, e confira em ${SITE}/agendas.`,
      });
    }
  }

  for (const l of dados.lancamentos) {
    if (l.situacao !== "ativo") continue;
    const vendendo = janelaDeVendas(l).inicio <= dados.hoje;
    const parada = verbaParada(
      l,
      (dados.fotos ?? [])
        .filter((f) => f.lancamento_id === l.id)
        .sort((a, b) => a.criado_em.localeCompare(b.criado_em)),
      dados.hoje,
    );
    if (parada) {
      avisos.push({
        chave: `${l.id}:meta:verba_parada`,
        lancamento_id: l.id,
        titulo: `Central Power: ${l.experts.nome} · ${l.nome}: ${parada.texto}`,
        detalhe: `${VERBA_PARADA}\n\nLançamento: ${SITE}/lancamentos/${l.id}`,
      });
    }
    for (const aviso of avisosDeConexao(l, dados.hoje, dados.agora)) {
      if (aviso.tipo === "aguardando" || aviso.tipo === "verba_parada") continue;
      // Falha de uma rodada só: espera a próxima antes de virar tarefa.
      if (aviso.passageiro) continue;
      // Lançamento que ainda não vende não precisa estar conectado.
      // Nem o que já fechou o carrinho: aí a sugestão é encerrar.
      if (aviso.tipo === "desconectado" && (!vendendo || dados.hoje > l.dfc)) continue;
      // Rotina inteira parada: uma tarefa só, não uma por lançamento.
      if (aviso.tipo === "parado" && paradas.some((r) => r.nome === aviso.fonte)) continue;
      avisos.push({
        chave: `${l.id}:${aviso.fonte}:${aviso.tipo}`,
        lancamento_id: l.id,
        titulo: `Central Power: ${l.experts.nome} · ${l.nome}: ${aviso.texto}`,
        detalhe: `${O_QUE_FAZER[aviso.fonte][aviso.tipo]}\n\nLançamento: ${SITE}/lancamentos/${l.id}`,
      });
    }
  }
  return avisos;
}

// Depois do último marco e do último checkpoint, o lançamento pode ser
// encerrado (é isso que desliga as atualizações automáticas dele).
export function podeEncerrar(
  l: Pick<Lancamento, "situacao" | "dfc" | "d0">,
  checkpoints: { data: string }[],
  hoje: string,
) {
  if (l.situacao !== "ativo") return null;
  const ultimo = [l.dfc, l.d0, ...checkpoints.map((c) => c.data)].sort().at(-1)!;
  return hoje > ultimo ? ultimo : null;
}
