// Agenda das closers (etapa C, sem Google). O banco é o ponto de verdade
// (_slots e _situacao na migration 20261207000001); aqui ficam a prévia que a
// closer vê ao editar "Meus horários" e a sugestão de horário para a SDR.
// Os números estão repetidos na migration (mudar nos dois).
//
// Imports com ".ts" porque os testes rodam no Node puro (npm test).
import { somarDias } from "./datas.ts";
import { formatarQuando } from "./vendas.ts";

export const DURACAO_PADRAO = 45;
export const INTERVALO_PADRAO = 15;
export const MAXIMO_FAIXAS_DIA = 12;
export const PASSO_MINUTOS = 5;
// Sem faixa salva, vale seg a sex das 9h às 19h.
export const FAIXA_PADRAO = { inicio: "09:00", fim: "19:00" };
export const RESERVA_MINUTOS = [15, 30, 60, 120] as const;
export const RESERVA_PADRAO = 30;
export const MAXIMO_RESERVAS = 3;
// A SDR vê sete semanas para a frente, sempre a partir de hoje (Ricardo,
// 17/12/2026: com duas semanas, janeiro não aparecia). A leitura da Google Agenda
// (DIAS_LIDOS_DEPOIS em google-regras.ts) precisa ir além disso.
export const DIAS_DA_AGENDA = 49;
// O banco aceita no máximo 15 dias por consulta e devolve até 1.000 linhas:
// período maior é lido em blocos.
export const DIAS_POR_CONSULTA = 14;

export function blocosDeDias(de: string, dias: number) {
  const blocos: { de: string; ate: string }[] = [];
  for (let i = 0; i < dias; i += DIAS_POR_CONSULTA)
    blocos.push({ de: somarDias(de, i), ate: somarDias(de, Math.min(i + DIAS_POR_CONSULTA, dias) - 1) });
  return blocos;
}

export const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export type Faixa = { dia: number; inicio: string; fim: string };

const minutos = (hora: string) => {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
};
const hora = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

// Junta faixas do mesmo dia que se encostam ou se sobrepõem (o banco faz o mesmo ao salvar).
export function juntarFaixas(faixas: Faixa[]): Faixa[] {
  const validas = faixas
    .filter((f) => minutos(f.fim) > minutos(f.inicio))
    .sort((a, b) => a.dia - b.dia || minutos(a.inicio) - minutos(b.inicio));
  const juntas: Faixa[] = [];
  for (const f of validas) {
    const ultima = juntas.at(-1);
    if (ultima && ultima.dia === f.dia && minutos(f.inicio) <= minutos(ultima.fim)) {
      if (minutos(f.fim) > minutos(ultima.fim)) ultima.fim = f.fim;
    } else {
      juntas.push({ ...f });
    }
  }
  return juntas;
}

// Horários de call de uma faixa: começam no início, andam de (duração +
// intervalo) e só entram se a call cabe inteira.
export function horariosDaFaixa(inicio: string, fim: string, duracao: number, intervalo: number) {
  const lista: string[] = [];
  for (let m = minutos(inicio); m + duracao <= minutos(fim); m += duracao + intervalo) lista.push(hora(m));
  return lista;
}

export type Horario = {
  closer_id: string;
  inicio: string;
  situacao: "livre" | "ocupado" | "passou" | "reservado" | "ausente";
  reserva_id: string | null;
  reservado_por: string | null;
  minha: boolean;
};

const diaDeBrasilia = (instante: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(instante));

// Sugestão para a SDR: o horário livre mais próximo entre todas as closers.
// Empate no mesmo horário: a closer com menos calls no dia, depois a ordem alfabética.
export function sugerirHorario(horarios: Horario[], nomes: Record<string, string>) {
  const ocupadasNoDia = new Map<string, number>();
  for (const h of horarios) {
    if (h.situacao !== "ocupado") continue;
    const chave = `${h.closer_id}|${diaDeBrasilia(h.inicio)}`;
    ocupadasNoDia.set(chave, (ocupadasNoDia.get(chave) ?? 0) + 1);
  }
  const carga = (h: Horario) => ocupadasNoDia.get(`${h.closer_id}|${diaDeBrasilia(h.inicio)}`) ?? 0;
  return (
    horarios
      .filter((h) => h.situacao === "livre")
      .sort(
        (a, b) =>
          a.inicio.localeCompare(b.inicio) ||
          carga(a) - carga(b) ||
          (nomes[a.closer_id] ?? "").localeCompare(nomes[b.closer_id] ?? "", "pt-BR"),
      )[0] ?? null
  );
}

// "Sua reserva vence em 12 min" / "venceu".
export function tempoRestante(expiraEm: string, agora: Date) {
  const min = Math.ceil((new Date(expiraEm).getTime() - agora.getTime()) / 60_000);
  if (min <= 0) return "venceu";
  return min >= 60 ? `vence em ${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60} min` : ""}` : `vence em ${min} min`;
}

export const rotuloDoHorario = (h: Pick<Horario, "inicio">, nome: string) =>
  `${formatarQuando(h.inicio)} com ${nome}`;
