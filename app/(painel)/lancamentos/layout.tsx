import { redirect } from "next/navigation";
import { veLancamentos } from "@/lib/papeis";
import { obterSessao } from "@/lib/sessao";

// Experts e lançamentos são de admin e estrategista; a equipe de vendas
// volta para a própria tela. Os dados já são protegidos pelo banco.
export default async function Layout({ children }: { children: React.ReactNode }) {
  const { perfil } = await obterSessao();
  if (perfil && !veLancamentos(perfil.papel)) redirect("/");
  return children;
}
