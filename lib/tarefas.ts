// Minhas tarefas (Ricardo, 15/12/2026, a partir do pedido do Marco): o que cada
// estrategista precisa fazer, numa lista só, com tarefa, prazo, projeto e
// descrição. Junta o que a Central já sabe (entregas e linha do tempo das
// parcerias, checkpoints dos lançamentos) com as tarefas criadas à mão.
// Só regras, sem banco: testadas em tarefas.test.ts.
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).
import { diasEntre } from "./datas.ts";

export type Origem = "minha" | "entrega" | "passo" | "checkpoint";
export type StatusTarefa = "a_fazer" | "fazendo" | "feito";

export type Tarefa = {
  // Chave única na tela: origem + id da linha de origem.
  chave: string;
  origem: Origem;
  id: string;
  titulo: string;
  descricao: string;
  prazo: string | null;
  status: StatusTarefa;
  projeto: { tipo: "parceria" | "lancamento"; id: string; nome: string } | null;
  // Onde abrir o detalhe (ficha do cliente, página do lançamento).
  link: string | null;
};

export const NOME_ORIGEM: Record<Origem, string> = {
  minha: "Minha tarefa",
  entrega: "Entrega da parceria",
  passo: "Linha do tempo",
  checkpoint: "Checkpoint do lançamento",
};

// Só tarefa criada à mão e entrega da parceria têm "fazendo"; passo da linha do
// tempo e checkpoint são feito ou não.
export const temAndamento = (origem: Origem) => origem === "minha" || origem === "entrega";

// Tarefas feitas ficam visíveis por alguns dias, para dar para desfazer.
export const DIAS_FEITAS_VISIVEIS = 7;

export type Grupo = "atrasada" | "hoje" | "amanha" | "semana" | "depois" | "sem_prazo" | "feita";

export const GRUPOS: { chave: Grupo; nome: string }[] = [
  { chave: "atrasada", nome: "Atrasadas" },
  { chave: "hoje", nome: "Hoje" },
  { chave: "amanha", nome: "Amanhã" },
  { chave: "semana", nome: "Próximos 7 dias" },
  { chave: "depois", nome: "Mais para frente" },
  { chave: "sem_prazo", nome: "Sem prazo" },
  { chave: "feita", nome: "Feitas nos últimos dias" },
];

export function grupoDaTarefa(t: Pick<Tarefa, "prazo" | "status">, hoje: string): Grupo {
  if (t.status === "feito") return "feita";
  if (!t.prazo) return "sem_prazo";
  const dias = diasEntre(hoje, t.prazo);
  if (dias < 0) return "atrasada";
  if (dias === 0) return "hoje";
  if (dias === 1) return "amanha";
  if (dias <= 7) return "semana";
  return "depois";
}

// Mais urgente primeiro: prazo mais cedo, sem prazo no fim, depois pelo título.
export function ordenar(tarefas: Tarefa[]) {
  return [...tarefas].sort(
    (a, b) =>
      (a.prazo ?? "9999-12-31").localeCompare(b.prazo ?? "9999-12-31") || a.titulo.localeCompare(b.titulo, "pt-BR"),
  );
}

export function agrupar(tarefas: Tarefa[], hoje: string) {
  const ordenadas = ordenar(tarefas);
  return GRUPOS.map((g) => ({ ...g, tarefas: ordenadas.filter((t) => grupoDaTarefa(t, hoje) === g.chave) })).filter(
    (g) => g.tarefas.length,
  );
}

const simples = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// Passo da linha do tempo é de quem aparece no campo "quem" do playbook
// ("Titular", "Apoio", "Titular e apoio", "Ricardo"…). O titular vê os do
// titular, o apoio os do apoio, e qualquer um vê os que citam o nome dele.
export function passoEhMeu(quem: string, papel: "titular" | "apoio" | null, primeiroNome: string) {
  const q = simples(quem);
  if (papel === "titular" && q.includes("titular")) return true;
  if (papel === "apoio" && q.includes("apoio")) return true;
  const nome = simples(primeiroNome.trim());
  return nome.length > 1 && q.split(/[^a-z]+/).includes(nome);
}

// Prazo para a tela: "hoje", "amanhã", "ontem", "há 3 dias", "em 5 dias" e a data.
export function textoDoPrazo(prazo: string | null, hoje: string) {
  if (!prazo) return "Sem prazo";
  const dias = diasEntre(hoje, prazo);
  const data = `${prazo.slice(8, 10)}/${prazo.slice(5, 7)}`;
  if (dias === 0) return `Hoje · ${data}`;
  if (dias === 1) return `Amanhã · ${data}`;
  if (dias === -1) return `Ontem · ${data}`;
  if (dias < 0) return `Venceu há ${-dias} dias · ${data}`;
  return `Em ${dias} dias · ${data}`;
}
