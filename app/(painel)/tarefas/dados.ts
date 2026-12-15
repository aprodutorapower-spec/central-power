// Junta, para quem está logado, tudo o que precisa fazer: entregas e linha do
// tempo das parcerias, checkpoints dos lançamentos e as tarefas criadas à mão.
// O admin enxerga todas as parcerias pelo banco, por isso o filtro por
// titular/apoio é feito aqui, explicitamente.
import { diaDe, hoje as hojeBrasil, somarDias } from "@/lib/datas";
import type { Perfil, obterSessao } from "@/lib/sessao";
import { DIAS_FEITAS_VISIVEIS, passoEhMeu, type StatusTarefa, type Tarefa } from "@/lib/tarefas";

type Supabase = Awaited<ReturnType<typeof obterSessao>>["supabase"];

type ParceriaLida = {
  id: string;
  estrategista_id: string | null;
  apoio_id: string | null;
  cliente_nome: string | null;
  leads: { nome: string } | null;
  parceria_entregas: { id: string; titulo: string; descricao: string; prazo: string | null; status: StatusTarefa; feito_em: string | null }[];
  parceria_passos: { id: string; dia: number; titulo: string; quem: string; tipo: string; prazo: string; feito_em: string | null }[];
};

type LancamentoLido = {
  id: string;
  nome: string;
  experts: { nome: string; estrategista_id: string | null } | null;
  checkpoints: { id: string; titulo: string; descricao: string; data: string; estado: string; feito_em: string | null }[];
};

export type Projeto = { tipo: "parceria" | "lancamento"; id: string; nome: string };

export async function dadosDasTarefas(supabase: Supabase, perfil: Perfil) {
  const hoje = hojeBrasil();
  const corte = somarDias(hoje, -DIAS_FEITAS_VISIVEIS);
  const recente = (feito: string | null) => !feito || diaDe(feito) >= corte;
  const primeiroNome = perfil.nome.split(" ")[0] ?? "";

  const [parcerias, lancamentos, minhas] = await Promise.all([
    supabase
      .from("parcerias")
      .select(
        "id, estrategista_id, apoio_id, cliente_nome, leads!parcerias_lead_id_fkey(nome), parceria_entregas(id, titulo, descricao, prazo, status, feito_em), parceria_passos(id, dia, titulo, quem, tipo, prazo, feito_em)",
      )
      .eq("status", "ativa"),
    supabase
      .from("lancamentos")
      .select("id, nome, experts!inner(nome, estrategista_id), checkpoints(id, titulo, descricao, data, estado, feito_em)")
      .eq("situacao", "ativo")
      .eq("experts.estrategista_id", perfil.id),
    supabase
      .from("tarefas")
      .select("id, titulo, descricao, prazo, status, parceria_id, lancamento_id, feito_em")
      .eq("dono_id", perfil.id)
      .or(`status.neq.feito,feito_em.gte.${corte}T03:00:00Z`),
  ]);

  const tarefas: Tarefa[] = [];
  const projetos: Projeto[] = [];
  const nomes = new Map<string, Projeto>();

  for (const p of (parcerias.data ?? []) as unknown as ParceriaLida[]) {
    const papel = p.estrategista_id === perfil.id ? "titular" : p.apoio_id === perfil.id ? "apoio" : null;
    const projeto: Projeto = { tipo: "parceria", id: p.id, nome: p.leads?.nome ?? p.cliente_nome ?? "Cliente" };
    const link = `/clientes/${p.id}`;
    const passos = p.parceria_passos.filter((x) => recente(x.feito_em) && passoEhMeu(x.quem, papel, primeiroNome));
    if (papel) {
      projetos.push(projeto);
      nomes.set(p.id, projeto);
    }
    if (papel === "titular") {
      for (const e of p.parceria_entregas) {
        if (!recente(e.status === "feito" ? e.feito_em : null)) continue;
        tarefas.push({
          chave: `entrega:${e.id}`,
          origem: "entrega",
          id: e.id,
          titulo: e.titulo,
          descricao: e.descricao ?? "",
          prazo: e.prazo,
          status: e.status,
          projeto,
          link,
        });
      }
    }
    for (const x of passos) {
      tarefas.push({
        chave: `passo:${x.id}`,
        origem: "passo",
        id: x.id,
        titulo: x.tipo === "gate" ? `Conferência D${x.dia}: ${x.titulo}` : x.titulo,
        descricao: `D${x.dia} da linha do tempo · ${x.quem}`,
        prazo: x.prazo,
        status: x.feito_em ? "feito" : "a_fazer",
        projeto,
        link,
      });
    }
  }

  for (const l of (lancamentos.data ?? []) as unknown as LancamentoLido[]) {
    const projeto: Projeto = { tipo: "lancamento", id: l.id, nome: `${l.experts?.nome ?? "Expert"} · ${l.nome}` };
    projetos.push(projeto);
    nomes.set(l.id, projeto);
    for (const c of l.checkpoints) {
      if (c.estado === "nao_se_aplica") continue;
      if (!recente(c.estado === "feito" ? c.feito_em : null)) continue;
      tarefas.push({
        chave: `checkpoint:${c.id}`,
        origem: "checkpoint",
        id: c.id,
        titulo: c.titulo,
        descricao: c.descricao ?? "",
        prazo: c.data,
        status: c.estado === "feito" ? "feito" : "a_fazer",
        projeto,
        link: `/lancamentos/${l.id}`,
      });
    }
  }

  type Minha = { id: string; titulo: string; descricao: string; prazo: string | null; status: StatusTarefa; parceria_id: string | null; lancamento_id: string | null };
  for (const t of (minhas.data ?? []) as Minha[]) {
    const ref = t.parceria_id ?? t.lancamento_id;
    const projeto = ref ? (nomes.get(ref) ?? null) : null;
    tarefas.push({
      chave: `minha:${t.id}`,
      origem: "minha",
      id: t.id,
      titulo: t.titulo,
      descricao: t.descricao ?? "",
      prazo: t.prazo,
      status: t.status,
      projeto,
      link: projeto ? (projeto.tipo === "parceria" ? `/clientes/${projeto.id}` : `/lancamentos/${projeto.id}`) : null,
    });
  }

  projetos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return { hoje, tarefas, projetos, erro: parcerias.error ?? lancamentos.error ?? minhas.error };
}
