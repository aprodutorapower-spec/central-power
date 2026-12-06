import type { Metadata } from "next";

export const metadata: Metadata = { title: "Política de privacidade · Central Power" };

// Página pública exigida pelo Google para a conexão com a Google Agenda.
export default function PrivacidadePage() {
  return (
    <main className="mx-auto max-w-2xl p-6 py-12 text-sm leading-relaxed">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-power.png" alt="Power" className="h-8 w-auto" />
      <h1 className="mt-8 text-2xl font-semibold">Política de privacidade</h1>
      <p className="mt-1 text-apagado">Central Power, sistema interno da Power. Atualizada em 06/12/2026.</p>

      <h2 className="mt-8 font-semibold">Quem usa</h2>
      <p className="mt-2">
        A Central Power é usada só pela equipe da Power. Não existe cadastro aberto: cada acesso é criado pelo
        administrador.
      </p>

      <h2 className="mt-6 font-semibold">O que fazemos com a sua Google Agenda</h2>
      <p className="mt-2">
        Quando uma closer conecta a própria Google Agenda, a Central pede só a permissão de ver e editar eventos
        da agenda principal. Com ela, a Central:
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>lê os eventos das próximas duas semanas (e dos últimos três dias) para saber quais horários estão livres;</li>
        <li>cria, muda e apaga os eventos das calls marcadas pela equipe, com o link do Google Meet;</li>
        <li>cria e apaga os eventos de bloqueio que a própria closer pede na Central.</li>
      </ul>
      <p className="mt-2">
        A Central não lê e-mails, contatos, arquivos nem outras agendas. Os títulos dos compromissos só aparecem
        para a própria closer e para o administrador; o resto da equipe vê o horário apenas como ocupado.
      </p>

      <h2 className="mt-6 font-semibold">Guarda e segurança</h2>
      <p className="mt-2">
        A autorização do Google fica guardada cifrada, só no servidor, e nunca é mostrada na tela. Os dados não
        são vendidos nem passados a terceiros e não são usados para publicidade. O uso das informações recebidas
        das APIs do Google segue a Política de Dados do Usuário dos Serviços de API do Google, incluindo os
        requisitos de uso limitado.
      </p>

      <h2 className="mt-6 font-semibold">Como desligar</h2>
      <p className="mt-2">
        Em &quot;Meus horários&quot;, o botão &quot;Desconectar&quot; apaga a autorização e os eventos lidos. Também dá
        para tirar o acesso em myaccount.google.com, em Segurança, Apps de terceiros com acesso à conta.
      </p>

      <h2 className="mt-6 font-semibold">Contato</h2>
      <p className="mt-2">Dúvidas: fale com o administrador da Central Power na Power.</p>
    </main>
  );
}
