// Regras da venda das parcerias (vindas do Power Desk do Haron).
// Os números de negócio que o banco também confere estão repetidos na
// migration 20261206000001 (mudar nos dois lugares).
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).
import { somarDias } from "./datas.ts";
import { perfilDoInstagram } from "./instagram.ts";

export const ANTECEDENCIA_MINUTOS = 120;
export const LIMITE_AGENDAMENTOS_HORA = 30;
// Venda cheia: contrato (entrada + parcelas) a partir deste valor.
export const VENDA_CHEIA = 28000;

export const ORIGENS = [
  ["seguidor", "Seguidor do Instagram"],
  ["lista_fria", "Lista fria"],
  ["grupo_whatsapp", "Grupo de WhatsApp"],
  ["indicacao", "Indicação"],
  ["formulario", "Formulário da página"],
] as const;

export const PERFIS_ORIGEM = [
  ["eusouomac", "Eusouomac"],
  ["arthur", "Arthur"],
] as const;

export const FOLLOWUPS = ["1 semana", "2 semanas", "1 mês", "2 meses", "não reaquecer"] as const;

// Como a entrada foi paga (parcelas são sempre PIX ou boleto; cartão só na entrada).
export const ENTRADA_COMO = ["PIX", "Boleto", "Cartão (até 12x)"] as const;


// Calls que aparecem nas agendas (Agendas, Meus horários): as marcadas e as que
// já aconteceram. Remarcar, perdido e desistiu saem da agenda.
export const STATUS_NA_AGENDA = ["agendado", "realizada", "contrato", "venda", "noshow"];

export const nomeDaOrigem = (id: string) => ORIGENS.find(([o]) => o === id)?.[1] ?? id;

export type StatusGravado =
  | "aceitou"
  | "agendado"
  | "realizada"
  | "contrato"
  | "venda"
  | "noshow"
  | "remarcar"
  | "perdido"
  | "desistiu";
export type StatusLead = StatusGravado | "aguardando";

export const NOME_STATUS: Record<StatusLead, string> = {
  aceitou: "Aceitou sem agenda",
  agendado: "Agendado",
  aguardando: "Aguardando confirmação",
  realizada: "Call realizada",
  contrato: "Contrato enviado",
  venda: "Venda fechada",
  noshow: "Não compareceu",
  remarcar: "Remarcar",
  perdido: "Perdido",
  desistiu: "Desistiu",
};

// Colunas do quadro da closer, na ordem.
export const COLUNAS_CRM: StatusLead[] = [
  "agendado",
  "aguardando",
  "realizada",
  "contrato",
  "venda",
  "noshow",
  "remarcar",
  "perdido",
];

// O que a closer pode escolher em "Mudar status" ("aguardando" é automático).
export const STATUS_DA_CLOSER: StatusGravado[] = [
  "agendado",
  "realizada",
  "contrato",
  "venda",
  "noshow",
  "remarcar",
  "perdido",
];

// "Aguardando confirmação" não é gravado: é a call agendada cujo horário passou.
export function statusEfetivo(status: string, inicio: string | null, agora: Date): StatusLead {
  if (status === "agendado" && inicio && new Date(inicio) <= agora) return "aguardando";
  return status as StatusLead;
}

type Condicao = { entrada: number; parcelas: number; valor_parcela: number };

export function totalDaCondicao(c: Condicao) {
  return Number(c.entrada) + Number(c.parcelas) * Number(c.valor_parcela);
}

export function ehVendaCheia(total: number) {
  return total >= VENDA_CHEIA;
}

// Real sem centavos quando o valor é redondo (R$ 3.500), com centavos se houver.
export function reais(valor: number) {
  const v = Number(valor);
  return v
    .toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
      minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
      maximumFractionDigits: 2,
    })
    .replace(/\u00a0/g, " ");
}

export function textoDaCondicao(c: Condicao) {
  const entrada = Number(c.entrada);
  const parcelas = Number(c.parcelas);
  if (!parcelas) return `${reais(entrada)} à vista`;
  const parte = `${parcelas}x de ${reais(Number(c.valor_parcela))}`;
  return entrada ? `Entrada de ${reais(entrada)} + ${parte}` : parte;
}

// Valor digitado no jeito brasileiro ("3.500", "3500,50", "R$ 8.000") para número.
// Vazio ou inválido vira null.
export function numeroBR(texto: string) {
  const limpo = texto.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  if (!limpo) return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

// Soma meses a um dia "AAAA-MM-DD"; dia 31 cai no último dia do mês mais curto.
export function somarMeses(dia: string, meses: number) {
  const [a, m, d] = dia.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

// Sugestão da 1ª parcela (a closer pode trocar na hora da venda):
// sem carência, no dia da venda; com carência de N meses, N + 1 meses depois
// (carência de 2 meses = 1ª parcela por volta do dia 91, o formato que mais fecha).
// Sem parcelas (à vista), não há 1ª parcela.
export function primeiraParcelaSugerida(diaVenda: string, carenciaMeses: number, parcelas: number) {
  if (!parcelas) return null;
  return carenciaMeses ? somarMeses(diaVenda, carenciaMeses + 1) : diaVenda;
}

// Data e hora digitadas (horário de Brasília) para o instante gravado no banco.
export function instanteDeBrasilia(data: string, hora: string) {
  return new Date(`${data}T${hora}:00-03:00`).toISOString();
}

const DIA_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// "Seg 07/12, 14:00" no horário de Brasília.
export function formatarQuando(instante: string | null) {
  if (!instante) return "sem horário";
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(instante));
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? "";
  const dia = `${p("year")}-${p("month")}-${p("day")}`;
  const semana = DIA_SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()];
  return `${semana} ${p("day")}/${p("month")}, ${p("hour")}:${p("minute")}`;
}

// Link para abrir a conversa; número brasileiro sem o 55 ganha o 55.
export function linkDoWhatsapp(numero: string) {
  const digitos = numero.replace(/\D/g, "");
  return `https://wa.me/${digitos.length <= 11 ? `55${digitos}` : digitos}`;
}

// Sugestão de "retomar em": amanhã às 10h.
export function retomarPadrao(hoje: string) {
  return { data: somarDias(hoje, 1), hora: "10:00" };
}

type LeadDaSdr = {
  status: string;
  perda_retomar_em: string | null;
  retomar_em: string | null;
  perda_motivo_id?: string | null;
};

// Perdido com motivo de "não compareceu" é no-show: volta para a SDR na hora,
// como o status Não compareceu (Ricardo, 08/12/2026).
export function perdidoPorFalta(lead: LeadDaSdr, motivosDeFalta: ReadonlySet<string>) {
  return lead.status === "perdido" && lead.perda_motivo_id != null && motivosDeFalta.has(lead.perda_motivo_id);
}

// O que voltou para a SDR marcar de novo: não compareceu (pelo status ou pelo
// motivo do perdido), remarcar, aceitou sem agenda e perdido cujo follow-up chegou.
export function voltouParaMarcar(lead: LeadDaSdr, hoje: string, motivosDeFalta: ReadonlySet<string> = new Set()) {
  if (lead.status === "noshow" || lead.status === "remarcar" || lead.status === "aceitou") return true;
  if (perdidoPorFalta(lead, motivosDeFalta)) return true;
  return lead.status === "perdido" && lead.perda_retomar_em != null && lead.perda_retomar_em <= hoje;
}

type Evento = {
  tipo: string;
  de_status: string | null;
  para_status: string | null;
  detalhe: Record<string, unknown> | null;
};

const nomeDoStatus = (s: string | null) => (s ? (NOME_STATUS[s as StatusLead] ?? s) : "");

// Uma linha do histórico do lead, em português.
export function textoDoEvento(e: Evento, nomes: Record<string, string>) {
  const d = e.detalhe ?? {};
  const nome = (id: unknown) => (typeof id === "string" ? (nomes[id] ?? "alguém") : "alguém");
  const quando = (v: unknown) => (typeof v === "string" ? formatarQuando(v) : "");
  switch (e.tipo) {
    case "agendou":
      return `Call agendada com ${nome(d.closer_id)} para ${quando(d.inicio)}`;
    case "remarcou":
      return `Remarcada de ${quando(d.de_inicio)} para ${quando(d.inicio)} com ${nome(d.closer_id)}${
        d.motivo ? ` (${d.motivo})` : ""
      }${d.origem === "google" ? ", pela Google Agenda" : ""}`;
    case "pediu_remarcar":
      return `Lead pediu para remarcar a call de ${quando(d.de_inicio)}, sem novo horário${d.motivo ? ` (${d.motivo})` : ""}`;
    case "aceitou":
      return "Aceitou a call, sem horário";
    case "desistiu":
      return "Desistiu antes de marcar";
    case "transferiu":
      return `Transferido de ${nome(d.de)} para ${nome(d.para)}${d.recado ? `: "${d.recado}"` : ""}`;
    case "remanejou":
      return `Remanejada de ${nome(d.de_closer_id)} para ${nome(d.closer_id)} (closer ausente)`;
    case "devolvida":
      return `Devolvida para a SDR remarcar: ${nome(d.de_closer_id)} ausente`;
    case "lancou":
      return `Lead lançado direto no CRM (${nomeDoStatus(e.para_status)}), call com ${nome(d.closer_id)} em ${quando(d.inicio)}`;
    case "venda":
      return `Venda fechada: ${reais(Number(d.total))}`;
    case "editou_venda":
      return `Venda corrigida: ${reais(Number(d.total_antes))} → ${reais(Number(d.total))}${
        d.dia_antes !== d.dia && typeof d.dia === "string" ? `, dia da venda ${d.dia.split("-").reverse().join("/")}` : ""
      }`;
    case "perdido":
      return `Perdido${d.followup ? ` (reaquecer: ${d.followup})` : ""}`;
    default:
      return `${nomeDoStatus(e.de_status)} → ${nomeDoStatus(e.para_status)}${
        d.origem === "google"
          ? " (pela Google Agenda)"
          : d.origem === "automatico"
            ? " (sozinha, 2 horas depois da call)"
            : ""
      }`;
  }
}

// Erros que o banco devolve, em português para a tela.
const ERROS: Record<string, string> = {
  SEM_PERMISSAO: "Você não tem permissão para isso.",
  CLOSER_INVALIDA: "Escolha um closer ativo.",
  ANTECEDENCIA: "A call precisa ser marcada com pelo menos 2 horas de antecedência.",
  LIMITE_HORA: "Limite de 30 agendamentos por hora atingido. Espere um pouco.",
  HORARIO_OCUPADO: "Esse closer já tem call nesse horário. Escolha outro.",
  NOME_WHATSAPP: "Nome e WhatsApp são obrigatórios.",
  LEAD_INVALIDO: "Esse lead não pode ser alterado por você agora. Recarregue a página.",
  STATUS_INVALIDO: "Status inválido.",
  CONDICAO_INVALIDA: "Escolha a oferta e a condição.",
  MOTIVO: "Escolha o motivo.",
  FOLLOWUP: "Escolha quando reaquecer.",
  SDR_INVALIDA: "Escolha outra SDR ativa.",
  OFERTA: "Oferta inválida.",
  PEDIDO: "Esse pedido já foi decidido.",
  DECISAO: "Decisão inválida.",
  HORARIO_FORA: "Esse horário não está liberado na agenda do closer.",
  CLOSER_AUSENTE: "O closer está ausente nesse horário.",
  HORARIO_RESERVADO: "Outra SDR está segurando esse horário. Escolha outro.",
  LIMITE_RESERVAS: "Você já tem 3 horários reservados. Solte um ou agende antes de reservar outro.",
  FAIXAS_DEMAIS: "No máximo 12 faixas por dia.",
  TEM_CALL: "Já tem call marcada nesse intervalo. Não dá para bloquear.",
  BLOQUEIO: "Esse bloqueio não existe mais. Recarregue a página.",
  AUSENCIA: "Essa ausência não existe mais. Recarregue a página.",
  RESERVA: "Essa reserva já venceu ou foi solta.",
  PERIODO: "Confira as datas e horários.",
  MES_FECHADO: "Esse mês de comissão já está fechado. Reabra o mês antes de mudar.",
  MES_ABERTO: "Esse mês não está fechado.",
  REGRAS: "Regras inválidas.",
  PARCERIA_INVALIDA: "Esse cliente não existe mais. Recarregue a página.",
  PARCERIA_FECHADA: "Essa parceria não está em andamento. Peça ao admin para reabrir.",
  PARCERIA_CANCELADA: "A venda desse cliente foi desfeita no CRM. Ela só volta se a venda for registrada de novo.",
  ENTREGA_INVALIDA: "Essa entrega não existe mais. Recarregue a página.",
  CALL_INVALIDA: "Essa call não existe mais. Recarregue a página.",
  ESTRATEGISTA: "Escolha um estrategista ativo.",
  ASSUNTO: "Escreva o assunto da call.",
  DIA: "Escolha o dia.",
  EXTRA_INVALIDO: "Esse extra não existe mais.",
  STATUS: "Situação inválida.",
  LIBERAL: "Diga se a pessoa é profissional liberal.",
  SEM_SDR: "Não há SDR ativa para receber a indicação. Cadastre uma em Equipe de vendas.",
  NOTA: "Escolha uma nota de 0 a 10.",
  PASSO_INVALIDO: "Esse passo não existe mais. Recarregue a página.",
  COMO: "Diga como foi a tentativa de contato.",
  APOIO_TITULAR: "O apoio precisa ser outro estrategista, não o titular.",
  CLOSER_INVALIDO: "Escolha o closer que fez a call.",
  CALL_FUTURA: "Esse horário ainda não chegou. Escolha a situação \"Call marcada, ainda vai acontecer\".",
  CALL_PASSADA: "Esse horário já passou. Escolha \"Call feita\", \"Contrato enviado\" ou \"Venda fechada\".",
  LIBERACAO: "Essa liberação não existe mais. Recarregue a página.",
  VENDA_DATA: "Confira o dia da venda (não pode ser depois de hoje).",
  SEM_VENDA: "Esse lead não está como venda fechada. Recarregue a página.",
};

export function mensagemDeErro(erro: { message?: string } | null | undefined) {
  const codigo = Object.keys(ERROS).find((c) => erro?.message?.includes(c));
  return codigo ? ERROS[codigo] : "Não foi possível salvar. Tente de novo.";
}

// Quadro para colar no grupo depois de agendar (Ricardo, 08/12/2026, no molde
// do formulário de reembolso da PMM). Campo vazio fica em branco.
export function textoNovaCall(c: {
  nome: string;
  instagram: string | null;
  email: string | null;
  whatsapp: string;
  seller: string;
  perfil: string | null;
  inicio: string | null;
  closer: string;
  origem?: string | null;
  meet_link?: string | null;
  observacao?: string | null;
}) {
  const perfil = PERFIS_ORIGEM.find(([chave]) => chave === c.perfil)?.[1] ?? c.perfil ?? "";
  const extras = [
    c.meet_link ? `Link da call: ${c.meet_link}` : null,
    c.observacao?.trim() ? `Observação: ${c.observacao.trim()}` : null,
  ].filter((l): l is string => l != null);
  return [
    "NOVA CALL AGENDADA",
    "",
    `Nome: ${c.nome}`,
    `Instagram: ${perfilDoInstagram(c.instagram)?.texto ?? ""}`,
    `Email: ${c.email ?? ""}`,
    `Número: ${c.whatsapp}`,
    `Como chegou: ${c.origem ? nomeDaOrigem(c.origem) : ""}`,
    "",
    `Seller: ${c.seller}`,
    `Perfil: ${perfil}`,
    "",
    `Closer: ${c.closer}`,
    `Data e horário: ${formatarQuando(c.inicio)} (horário de Brasília)`,
    ...extras,
  ]
    .map((l) => l.trimEnd())
    .join("\n");
}
