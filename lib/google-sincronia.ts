// Liga a agenda Google de cada closer à Central, nos dois sentidos:
//   Google → Central: lê os eventos (LIVRE, Bloqueado, compromissos) e aplica o
//     que a closer mudou na call (# = não compareceu, horário novo = remarcou,
//     Realizada sozinha 2 horas depois).
//   Central → Google: cria o evento da call com Meet, muda horário e título,
//     e apaga quando a call deixa de ocupar a agenda.
// Vale a mudança mais recente (regras em google-regras.ts, testadas).
// Roda pela rotina de 15 em 15 minutos, quando alguém abre a agenda e depois
// de cada ação que mexe numa call.
import { perfilDoInstagram } from "./instagram";
import { criarClienteAdmin } from "./supabase/admin";
import {
  acessoDe,
  apagarEvento,
  ConexaoCaiu,
  criarEvento,
  ErroDaAgenda,
  googleConfigurado,
  lerEvento,
  listarEventos,
  mudarEvento,
  type Evento,
} from "./google";
import {
  acaoDoGoogle,
  DIAS_LIDOS_ANTES,
  DIAS_LIDOS_DEPOIS,
  eventoApagado,
  instanteDoEvento,
  lerTitulo,
  liberaAgenda,
  MINUTOS_LEITURA_VALE,
  precisaDeEvento,
  separarEventos,
  tituloDaCall,
  tituloDoBloqueio,
  tituloParaStatus,
} from "./google-regras";

const DIA = 86_400_000;
const CONEXAO_CAIU = "A conexão com o Google caiu. Conecte a agenda de novo.";
const CAMPOS_CALL =
  "id, nome, whatsapp, instagram, email, observacao, status, inicio, closer_id, sdr_id, atualizado_em, google_evento_id, google_closer_id, meet_link, sem_google";

type Call = {
  id: string;
  nome: string;
  whatsapp: string;
  instagram: string;
  email: string;
  observacao: string;
  status: string;
  inicio: string | null;
  closer_id: string | null;
  sdr_id: string;
  atualizado_em: string;
  google_evento_id: string | null;
  google_closer_id: string | null;
  meet_link: string;
  // Call lançada pelo Novo lead que já estava na agenda do closer: sem evento novo.
  sem_google: boolean;
};

type Admin = ReturnType<typeof criarClienteAdmin>;

// Uma execução: guarda o acesso de cada closer para não pedir duas vezes.
function contexto() {
  const admin = criarClienteAdmin();
  const acessos = new Map<string, Promise<string | null>>();
  const acesso = (closer: string) => {
    if (!acessos.has(closer)) acessos.set(closer, pedirAcesso(admin, closer));
    return acessos.get(closer)!;
  };
  return { admin, acesso };
}
type Contexto = ReturnType<typeof contexto>;

async function pedirAcesso(admin: Admin, closer: string) {
  if (!googleConfigurado()) return null;
  const { data } = await admin
    .from("google_conexoes")
    .select("refresh_cifrado, reconectar")
    .eq("perfil_id", closer)
    .maybeSingle();
  if (!data || data.reconectar) return null;
  try {
    return await acessoDe(data.refresh_cifrado);
  } catch (erro) {
    await anotarErro(admin, closer, erro);
    return null;
  }
}

async function anotarErro(admin: Admin, closer: string, erro: unknown) {
  const caiu = erro instanceof ConexaoCaiu;
  await admin
    .from("google_conexoes")
    .update({
      erro: caiu ? CONEXAO_CAIU : String(erro instanceof Error ? erro.message : erro).slice(0, 300),
      ...(caiu ? { reconectar: true } : {}),
    })
    .eq("perfil_id", closer);
}

// Lê a agenda de uma closer, guarda e acerta as calls dela.
async function lerAgenda(ctx: Contexto, closer: string) {
  const acesso = await ctx.acesso(closer);
  if (!acesso) return false;
  const { admin } = ctx;
  const agora = new Date();
  const de = new Date(agora.getTime() - DIAS_LIDOS_ANTES * DIA);
  const ate = new Date(agora.getTime() + DIAS_LIDOS_DEPOIS * DIA);
  try {
    const itens = await listarEventos(acesso, de, ate);
    const { data } = await admin
      .from("leads")
      .select(CAMPOS_CALL)
      .eq("google_closer_id", closer)
      .not("google_evento_id", "is", null);
    const calls = (data ?? []) as Call[];
    const { eventos, bloqueios } = separarEventos(
      itens,
      new Map(calls.map((c) => [c.google_evento_id!, c.id])),
    );
    const { error } = await admin.rpc("gravar_leitura_google", {
      p_closer: closer,
      p_de: de.toISOString(),
      p_ate: ate.toISOString(),
      p_eventos: eventos,
      p_bloqueios: bloqueios,
    });
    if (error) throw new Error(error.message);

    const porId = new Map(itens.map((i) => [i.id, i]));
    for (const call of calls) {
      let ev = porId.get(call.google_evento_id!) ?? null;
      // Fora da lista: confere direto se o evento foi apagado no Google (a
      // lista não traz eventos apagados nem os que estão fora da janela lida).
      if (!ev && eventoApagado(call, null, agora)) {
        try {
          ev = await lerEvento(acesso, call.google_evento_id!);
        } catch (erro) {
          if (!(erro instanceof ErroDaAgenda && (erro.situacao === 404 || erro.situacao === 410))) throw erro;
        }
      }
      if (eventoApagado(call, ev, agora)) {
        await admin.rpc("aplicar_google", { p_lead: call.id, p_acao: "apagado", p_inicio: null });
        continue;
      }
      if (!ev || ev.status === "cancelled") continue;
      const acao = acaoDoGoogle(call, ev, agora);
      if (acao) {
        await admin.rpc("aplicar_google", {
          p_lead: call.id,
          p_acao: acao.tipo,
          p_inicio: acao.tipo === "remarcou" ? acao.inicio : null,
        });
        continue;
      }
      if (!call.meet_link && ev.hangoutLink) {
        await admin.from("leads").update({ meet_link: ev.hangoutLink }).eq("id", call.id);
      }
      // O CRM mudou depois do evento: leva a mudança para o Google.
      if (new Date(call.atualizado_em) > new Date(ev.updated ?? 0)) await refletir(ctx, call, ev);
    }
    return true;
  } catch (erro) {
    await anotarErro(admin, closer, erro);
    return false;
  }
}

async function nomeEDuracao(admin: Admin, closer: string, sdr: string) {
  const [{ data: pessoas }, { data: config }] = await Promise.all([
    admin.from("perfis").select("id, nome").in("id", [closer, sdr]),
    admin.from("agenda_closer").select("duracao_min").eq("perfil_id", closer).maybeSingle(),
  ]);
  const nome = (id: string) => pessoas?.find((p) => p.id === id)?.nome ?? "";
  return { closer: nome(closer), sdr: nome(sdr), duracao: config?.duracao_min ?? 45 };
}

const somarMinutos = (iso: string, minutos: number) => new Date(new Date(iso).getTime() + minutos * 60_000).toISOString();

// Leva o estado da call na Central para a agenda Google.
async function refletir(ctx: Contexto, call: Call, conhecido?: Evento) {
  const { admin } = ctx;
  const agora = new Date();
  const convidados = Boolean(call.email);
  let evento = call.google_evento_id;
  const dono = call.google_closer_id;

  // A call saiu da agenda (remarcar, perdido antes da call) ou mudou de closer.
  if (evento && (liberaAgenda(call.status, call.inicio, agora) || call.closer_id !== dono)) {
    const acesso = dono ? await ctx.acesso(dono) : null;
    if (acesso) await apagarEvento(acesso, evento, convidados);
    await admin
      .from("leads")
      .update({ google_evento_id: null, google_closer_id: null, meet_link: "" })
      .eq("id", call.id);
    evento = null;
  }

  if (evento && dono) {
    const acesso = await ctx.acesso(dono);
    if (!acesso) return;
    let ev = conhecido;
    if (!ev) {
      try {
        ev = await lerEvento(acesso, evento);
      } catch (erro) {
        // Apagado no Google: fica como está (a closer apagou de propósito).
        if (erro instanceof ErroDaAgenda && (erro.situacao === 404 || erro.situacao === 410)) return;
        throw erro;
      }
    }
    if (ev.status === "cancelled") return;
    const mudancas: Record<string, unknown> = {};
    const titulo = tituloParaStatus(ev.summary ?? "", call.status);
    if (titulo !== (ev.summary ?? "").trim()) mudancas.summary = titulo;
    const inicio = instanteDoEvento(ev.start);
    const fim = instanteDoEvento(ev.end);
    if (call.inicio && inicio && fim && new Date(inicio).getTime() !== new Date(call.inicio).getTime()) {
      const duracao = (new Date(fim).getTime() - new Date(inicio).getTime()) / 60_000;
      mudancas.start = { dateTime: new Date(call.inicio).toISOString(), timeZone: "America/Sao_Paulo" };
      mudancas.end = { dateTime: somarMinutos(call.inicio, duracao), timeZone: "America/Sao_Paulo" };
    }
    if (Object.keys(mudancas).length) {
      // O lead só é avisado quando o horário muda.
      await mudarEvento(acesso, evento, mudancas, convidados && Boolean(mudancas.start));
    }
    return;
  }

  if (call.closer_id && call.inicio && !call.sem_google && precisaDeEvento(call.status, call.inicio, agora)) {
    const acesso = await ctx.acesso(call.closer_id);
    if (!acesso) return;
    const { closer, sdr, duracao } = await nomeEDuracao(admin, call.closer_id, call.sdr_id);
    const instagram = perfilDoInstagram(call.instagram);
    const linhas = [
      "Call de parceria da Power, marcada pela Central Power.",
      `WhatsApp do lead: ${call.whatsapp}`,
      ...(instagram ? [`Instagram: ${instagram.url ?? instagram.texto}`] : []),
      ...(sdr ? [`Agendada por: ${sdr}`] : []),
      ...(call.observacao ? [`Observação da SDR: ${call.observacao}`] : []),
      "",
      "Se o lead não comparecer, escreva # no começo do título.",
    ];
    const criado = await criarEvento(
      acesso,
      {
        summary: tituloDaCall(call.nome, closer),
        description: linhas.join("\n"),
        start: { dateTime: new Date(call.inicio).toISOString(), timeZone: "America/Sao_Paulo" },
        end: { dateTime: somarMinutos(call.inicio, duracao), timeZone: "America/Sao_Paulo" },
        ...(call.email ? { attendees: [{ email: call.email }] } : {}),
        conferenceData: {
          createRequest: { requestId: `${call.id}-${Date.now()}`, conferenceSolutionKey: { type: "hangoutsMeet" } },
        },
      },
      true,
      convidados,
    );
    await admin
      .from("leads")
      .update({ google_evento_id: criado.id, google_closer_id: call.closer_id, meet_link: criado.hangoutLink ?? "" })
      .eq("id", call.id);
  }
}

// Depois de uma ação que mexeu numa call (agendar, remarcar, status, venda,
// perdido). Erro no Google não desfaz a ação: a rotina tenta de novo.
export async function refletirCall(lead: string) {
  if (!googleConfigurado()) return;
  try {
    const ctx = contexto();
    const { data } = await ctx.admin.from("leads").select(CAMPOS_CALL).eq("id", lead).maybeSingle();
    if (data) await refletir(ctx, data as Call);
  } catch (erro) {
    console.error("Google Agenda: não consegui refletir a call", lead, erro);
  }
}

// Calls sem evento (closer acabou de conectar, falha anterior) ou que mudaram
// de closer / deixaram de ocupar a agenda.
async function refletirPendentes(ctx: Contexto, conectadas: Set<string>, incluirRecentes = false) {
  const agora = new Date();
  const { data } = await ctx.admin
    .from("leads")
    .select(CAMPOS_CALL)
    .or("google_evento_id.not.is.null,status.eq.agendado")
    .gte("inicio", new Date(agora.getTime() - DIAS_LIDOS_ANTES * DIA).toISOString());
  // Ação de agora há pouco: quem fez a ação já está cuidando dela.
  const recente = agora.getTime() - 2 * 60_000;
  for (const call of (data ?? []) as Call[]) {
    if (!incluirRecentes && new Date(call.atualizado_em).getTime() > recente) continue;
    const sair =
      call.google_evento_id && (liberaAgenda(call.status, call.inicio, agora) || call.closer_id !== call.google_closer_id);
    const criar =
      !call.google_evento_id &&
      !call.sem_google &&
      call.closer_id &&
      conectadas.has(call.closer_id) &&
      precisaDeEvento(call.status, call.inicio, agora);
    if (!sair && !criar) continue;
    try {
      await refletir(ctx, call);
    } catch (erro) {
      console.error("Google Agenda: call pendente", call.id, erro);
    }
  }
}

async function conectadas(ctx: Contexto, closers?: string[]) {
  let consulta = ctx.admin.from("google_conexoes").select("perfil_id, lido_em").eq("reconectar", false);
  if (closers) consulta = consulta.in("perfil_id", closers);
  const { data } = await consulta;
  return data ?? [];
}

// A rotina de 15 em 15 minutos.
export async function sincronizarTudo() {
  if (!googleConfigurado()) return { configurado: false, lidas: 0, falhas: 0 };
  const ctx = contexto();
  const lista = await conectadas(ctx);
  const resultados = await Promise.all(lista.map((c) => lerAgenda(ctx, c.perfil_id)));
  await refletirPendentes(ctx, new Set(lista.map((c) => c.perfil_id)));
  return {
    configurado: true,
    lidas: resultados.filter(Boolean).length,
    falhas: resultados.filter((r) => !r).length,
  };
}

// Quem abre a agenda (ou vai agendar) relê as agendas com leitura velha.
// Não segura a tela por mais de 8 segundos: depois disso vale a leitura guardada.
export async function atualizarAgendas(closers?: string[], minutos = MINUTOS_LEITURA_VALE) {
  if (!googleConfigurado()) return;
  try {
    const ctx = contexto();
    const limite = Date.now() - minutos * 60_000;
    const velhas = (await conectadas(ctx, closers)).filter(
      (c) => !c.lido_em || new Date(c.lido_em).getTime() < limite,
    );
    if (!velhas.length) return;
    await Promise.race([
      Promise.all(velhas.map((c) => lerAgenda(ctx, c.perfil_id))),
      new Promise((pronto) => setTimeout(pronto, 8_000)),
    ]);
  } catch (erro) {
    console.error("Google Agenda: leitura", erro);
  }
}

// Bloqueio pontual: vira evento "Bloqueado" na agenda (sem Meet, sem avisar ninguém).
export async function bloquearNoGoogle(bloqueio: string) {
  if (!googleConfigurado()) return "sem-google";
  const ctx = contexto();
  const { data: b } = await ctx.admin
    .from("bloqueios")
    .select("id, closer_id, inicio, fim, motivo, google_evento_id")
    .eq("id", bloqueio)
    .maybeSingle();
  if (!b || b.google_evento_id) return "ok";
  const acesso = await ctx.acesso(b.closer_id);
  if (!acesso) return "sem-google";
  try {
    const criado = await criarEvento(
      acesso,
      {
        summary: tituloDoBloqueio(b.motivo ?? ""),
        start: { dateTime: new Date(b.inicio).toISOString(), timeZone: "America/Sao_Paulo" },
        end: { dateTime: new Date(b.fim).toISOString(), timeZone: "America/Sao_Paulo" },
        transparency: "opaque",
        reminders: { useDefault: false },
      },
      false,
      false,
    );
    await ctx.admin.from("bloqueios").update({ google_evento_id: criado.id }).eq("id", b.id);
    return "ok";
  } catch (erro) {
    await anotarErro(ctx.admin, b.closer_id, erro);
    return "erro";
  }
}

// Desbloquear apaga o evento só se o título ainda for de bloqueio: nunca apaga
// outro compromisso da closer.
export async function desbloquearNoGoogle(closer: string, evento: string) {
  if (!googleConfigurado()) return;
  const ctx = contexto();
  const acesso = await ctx.acesso(closer);
  if (!acesso) return;
  try {
    const ev = await lerEvento(acesso, evento);
    if (ev.status !== "cancelled" && lerTitulo(ev.summary ?? "").especial === "bloqueio") {
      await apagarEvento(acesso, evento, false);
    }
  } catch (erro) {
    if (erro instanceof ErroDaAgenda && (erro.situacao === 404 || erro.situacao === 410)) return;
    await anotarErro(ctx.admin, closer, erro);
  }
}

// Depois de conectar: lê a agenda e cria os eventos das calls já marcadas.
export async function primeiraLeitura(closer: string) {
  const ctx = contexto();
  await lerAgenda(ctx, closer);
  await refletirPendentes(ctx, new Set([closer]));
}

// Depois de remanejar: leva as calls que mudaram de closer (ou voltaram para a
// SDR) para as agendas certas.
export async function acertarCalls() {
  if (!googleConfigurado()) return;
  try {
    const ctx = contexto();
    const lista = await conectadas(ctx);
    await refletirPendentes(ctx, new Set(lista.map((c) => c.perfil_id)), true);
  } catch (erro) {
    console.error("Google Agenda: acertar calls", erro);
  }
}

// Força a leitura agora (botão "Atualizar agora").
export async function lerAgora(closers: string[]) {
  if (!googleConfigurado()) return;
  const ctx = contexto();
  const lista = await conectadas(ctx, closers);
  await Promise.all(lista.map((c) => lerAgenda(ctx, c.perfil_id)));
}
