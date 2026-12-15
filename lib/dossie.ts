// Dossiê do cliente de parceria: o modelo da "Página de insumos" do Marco
// (15/12/2026) dentro da Central. As perguntas padrão e os campos da síntese
// moram aqui; o banco guarda só as respostas (tabelas dossie_*).

export type StatusResposta = "respondida" | "parcial" | "sem_resposta" | "divergencia";
export type Uso = "estrategia" | "pagina" | "escopo" | "playbook" | "conteudo";
export type StatusFollowup = "aberta" | "enviada" | "resolvida";

export const STATUS_RESPOSTA: [StatusResposta, string][] = [
  ["sem_resposta", "Sem resposta"],
  ["parcial", "Parcial"],
  ["respondida", "Respondida"],
  ["divergencia", "Divergência"],
];

export const USOS: [Uso, string][] = [
  ["estrategia", "Estratégia"],
  ["pagina", "Página"],
  ["escopo", "Escopo (produtos)"],
  ["playbook", "Playbook (vendas)"],
  ["conteudo", "Conteúdo"],
];

export const STATUS_FOLLOWUP: [StatusFollowup, string][] = [
  ["aberta", "Aberta"],
  ["enviada", "Enviada"],
  ["resolvida", "Resolvida"],
];

export const TIPOS_FONTE = ["Áudio", "Call", "WhatsApp", "Formulário", "Outro"];

export const MODELOS_PARCERIA = ["Implementação 3 meses + acompanhamento 9 meses", "Contrato antigo"];

export type Secao = { letra: string; nome: string; sugeridas: boolean; perguntas: [string, string][] };

export const SECOES: Secao[] = [
  {
    letra: "A",
    nome: "Trajetória e autoridade",
    sugeridas: false,
    perguntas: [
      ["P01", "Em quais áreas já trabalhou ou tem conhecimento relevante?"],
      ["P02", "Quais habilidades desenvolveu ao longo do tempo?"],
      ["P03", "Quais desafios pessoais já superou que poderiam inspirar ou ajudar outras pessoas?"],
      ["P04", "Quais experiências marcantes da sua vida podem servir de aprendizado para outras pessoas?"],
    ],
  },
  {
    letra: "B",
    nome: "Expertise, problema e diferencial",
    sugeridas: false,
    perguntas: [
      ["P05", "O que as pessoas frequentemente pedem sua ajuda para resolver?"],
      ["P06", "Existe alguma solução que você sabe oferecer melhor do que a maioria das pessoas?"],
      ["P07", "Qual problema ou dor que muitas pessoas enfrentam você poderia ajudar a resolver?"],
    ],
  },
  {
    letra: "C",
    nome: "Interesses e temas de conteúdo",
    sugeridas: false,
    perguntas: [
      ["P08", "Com quais assuntos passa horas pesquisando e consumindo conteúdo sem perceber o tempo passar?"],
      ["P09", "Sobre qual assunto poderia falar diariamente sem se cansar?"],
      ["P10", "Quais tópicos mais geram conversa e engajamento com amigos, família ou nas redes sociais?"],
    ],
  },
  {
    letra: "D",
    nome: "Público e persona",
    sugeridas: true,
    perguntas: [
      ["P11", "Quem é o cliente ideal hoje (momento de vida, idade, situação)?"],
      ["P12", "Quais dores, desejos e tentativas frustradas ele traz quando chega até você?"],
      ["P13", "Quais dúvidas ou objeções ele tem antes de comprar?"],
    ],
  },
  {
    letra: "E",
    nome: "Produtos e oferta",
    sugeridas: true,
    perguntas: [
      ["P14", "O que você vende hoje, por quanto, e qual resultado cada produto já teve?"],
      ["P15", "Que produto gostaria de criar ou vender mais?"],
      ["P16", "Quanto tempo quer dedicar ao atendimento individual daqui para frente?"],
    ],
  },
  {
    letra: "F",
    nome: "Vendas e provas",
    sugeridas: true,
    perguntas: [
      ["P17", "Como as vendas acontecem hoje (canal, quem atende, quanto tempo leva)?"],
      ["P18", "Quais depoimentos, casos, números ou conquistas você pode mostrar?"],
      ["P19", "O que te diferencia de outros profissionais que fazem algo parecido?"],
    ],
  },
  {
    letra: "G",
    nome: "Voz e posicionamento",
    sugeridas: true,
    perguntas: [
      ["P20", "Como quer ser visto nas redes? O que não quer de jeito nenhum?"],
      ["P21", "Quais expressões, bordões ou jeitos de falar são seus? O que nunca falaria?"],
    ],
  },
  {
    letra: "H",
    nome: "Objetivos e rotina",
    sugeridas: true,
    perguntas: [
      ["P22", "Qual é a meta financeira para os próximos 12 meses?"],
      ["P23", "Como é a sua rotina e quanto tempo tem por semana para gravar conteúdo?"],
    ],
  },
];

export const TOTAL_PADRAO = SECOES.reduce((n, s) => n + s.perguntas.length, 0);

export type CampoSintese = "posicionamento" | "publico" | "diferenciais" | "historia" | "produto" | "pilares" | "ganchos" | "atencao";

export const SINTESE: [CampoSintese, string][] = [
  ["posicionamento", "Posicionamento em uma frase"],
  ["publico", "Público e dores principais"],
  ["diferenciais", "Diferenciais e autoridade"],
  ["historia", "História do expert (para conteúdo e página)"],
  ["produto", "Ideias de produto e escopo"],
  ["pilares", "Pilares e temas de conteúdo"],
  ["ganchos", "Ganchos e frases na voz do expert"],
  ["atencao", "Pontos de atenção (o que não usar ou confirmar)"],
];

export const CAMPOS_FICHA = ["arroba", "nicho", "modelo_parceria"] as const;
export const CAMPOS_DOSSIE: readonly string[] = [...CAMPOS_FICHA, ...SINTESE.map(([c]) => c)];

export const CAMPOS_RESPOSTA = [
  "status",
  "fonte",
  "usos",
  "resposta",
  "trechos",
  "observacoes",
  "followup",
  "followup_status",
  "transcricao",
] as const;
export type CampoResposta = (typeof CAMPOS_RESPOSTA)[number];

export type Resposta = {
  codigo: string;
  secao: string;
  pergunta: string | null;
  status: StatusResposta;
  fonte: string;
  usos: Uso[];
  resposta: string;
  trechos: string;
  observacoes: string;
  followup: string;
  followup_status: StatusFollowup;
  transcricao: string;
  atualizado_em: string;
};

export type Pergunta = { codigo: string; secao: string; texto: string; extra: boolean };

export function respostaVazia(codigo: string, secao: string, pergunta: string | null = null): Resposta {
  return {
    codigo,
    secao,
    pergunta,
    status: "sem_resposta",
    fonte: "",
    usos: [],
    resposta: "",
    trechos: "",
    observacoes: "",
    followup: "",
    followup_status: "aberta",
    transcricao: "",
    atualizado_em: "",
  };
}

const numero = (codigo: string) => Number(codigo.replace(/\D/g, "")) || 0;

/** Perguntas de uma seção: as padrão e, no fim, as extras do cliente na ordem do número. */
export function perguntasDaSecao(secao: Secao, respostas: Resposta[]): Pergunta[] {
  const padrao = secao.perguntas.map(([codigo, texto]) => ({ codigo, secao: secao.letra, texto, extra: false }));
  const extras = respostas
    .filter((r) => r.secao === secao.letra && r.pergunta)
    .sort((a, b) => numero(a.codigo) - numero(b.codigo))
    .map((r) => ({ codigo: r.codigo, secao: r.secao, texto: r.pergunta as string, extra: true }));
  return [...padrao, ...extras];
}

/** Próximo número livre para pergunta extra (P24, P25…), sem renumerar as antigas. */
export function proximoCodigoPergunta(codigosUsados: string[]): string {
  const maior = Math.max(TOTAL_PADRAO, ...codigosUsados.map(numero));
  return `P${String(maior + 1).padStart(2, "0")}`;
}

/** Próximo código do registro de fontes (F1, F2…). */
export function proximoCodigoFonte(codigosUsados: string[]): string {
  return `F${Math.max(0, ...codigosUsados.map(numero)) + 1}`;
}

/** "x de y": respondidas (inteiras) sobre o total de perguntas do cliente. */
export function contarRespondidas(respostas: Resposta[]) {
  const extras = respostas.filter((r) => r.pergunta).length;
  const respondidas = respostas.filter((r) => r.status === "respondida").length;
  return { respondidas, total: TOTAL_PADRAO + extras };
}

/** Painel de lacunas: tudo que não está respondido por inteiro, ou que tem follow-up em aberto. */
export function lacunas(perguntas: Pergunta[], respostas: Map<string, Resposta>) {
  return perguntas
    .map((p) => ({ pergunta: p, resposta: respostas.get(p.codigo) ?? respostaVazia(p.codigo, p.secao) }))
    .filter(
      ({ resposta: r }) =>
        r.status !== "respondida" || (r.followup.trim() !== "" && r.followup_status !== "resolvida"),
    );
}

export function nomeDoStatus(s: StatusResposta) {
  return STATUS_RESPOSTA.find(([c]) => c === s)?.[1] ?? s;
}
export function nomeDoUso(u: Uso) {
  return USOS.find(([c]) => c === u)?.[1] ?? u;
}
export function nomeDoFollowup(s: StatusFollowup) {
  return STATUS_FOLLOWUP.find(([c]) => c === s)?.[1] ?? s;
}
