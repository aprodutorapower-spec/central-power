import type { Metadata } from "next";

export const metadata: Metadata = { title: "Termos de uso · Central Power" };

// Página pública exigida pelo Google para a conexão com a Google Agenda.
export default function TermosPage() {
  return (
    <main className="mx-auto max-w-2xl p-6 py-12 text-sm leading-relaxed">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-power.png" alt="Power" className="h-8 w-auto" />
      <h1 className="mt-8 text-2xl font-semibold">Termos de uso</h1>
      <p className="mt-1 text-apagado">Central Power, sistema interno da Power. Atualizados em 06/12/2026.</p>
      <ul className="mt-6 list-disc space-y-2 pl-5">
        <li>A Central Power é de uso restrito da equipe da Power. O acesso é pessoal e criado por convite do administrador.</li>
        <li>Cada pessoa vê e altera só o que o papel dela permite (SDR, closer ou administrador).</li>
        <li>
          A conexão com a Google Agenda é opcional e pode ser desligada a qualquer momento em &quot;Meus horários&quot;.
          Ela serve só para mostrar os horários livres e criar os eventos das calls.
        </li>
        <li>O acesso pode ser desativado pelo administrador a qualquer momento, por exemplo quando a pessoa deixa a equipe.</li>
        <li>Detalhes sobre os dados estão na Política de privacidade, em /privacidade.</li>
      </ul>
    </main>
  );
}
