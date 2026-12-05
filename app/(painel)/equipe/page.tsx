import { redirect } from "next/navigation";
import { NOME_DO_PAPEL, PAPEIS_DA_EQUIPE } from "@/lib/papeis";
import { obterSessao } from "@/lib/sessao";
import { LinhaDaEquipe, NovaPessoa } from "./linha-da-equipe";

const TITULO = { sdr: "SDRs", closer: "Closers", gerente: "Gerentes" } as const;

export default async function EquipePage() {
  const { supabase, perfil } = await obterSessao();
  if (perfil?.papel !== "admin") redirect("/");

  const { data: pessoas } = await supabase
    .from("perfis")
    .select("id, nome, email, papel, ativo, user_id")
    .in("papel", [...PAPEIS_DA_EQUIPE])
    .order("nome");

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">Equipe de vendas</h1>
      <p className="mt-2 text-sm text-apagado">
        Quem vende as parcerias: SDRs, closers e gerente. Cada um só vê a própria
        parte. Adicione a pessoa com nome, e-mail e papel; depois defina a senha
        na linha dela e mande por WhatsApp. Quem sair da equipe é desativado: o
        acesso acaba na hora e o histórico fica guardado.
      </p>

      <NovaPessoa />

      {PAPEIS_DA_EQUIPE.map((papel) => {
        const doPapel = (pessoas ?? []).filter((p) => p.papel === papel);
        return (
          <section key={papel} className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-apagado">
              {TITULO[papel]}
            </h2>
            {doPapel.length ? (
              <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-cartao">
                {doPapel.map((p) => (
                  <LinhaDaEquipe
                    key={p.id}
                    id={p.id}
                    nome={p.nome}
                    email={p.email}
                    papel={NOME_DO_PAPEL[p.papel as keyof typeof NOME_DO_PAPEL]}
                    situacao={!p.ativo ? "desativado" : p.user_id ? "ativo" : "sem-senha"}
                  />
                ))}
              </ul>
            ) : (
              <p className="mt-3 rounded-xl border border-dashed border-borda p-4 text-sm text-apagado">
                Ninguém com esse papel ainda.
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
