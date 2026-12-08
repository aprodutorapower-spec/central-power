import FichaDoCliente from "../../../../clientes/[id]/page";
import { JanelaDaFicha } from "../../../janela";

// A mesma ficha da página /clientes/[id], dentro do pop-up.
export default function FichaNaJanela(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <JanelaDaFicha>
      <FichaDoCliente {...(props as Parameters<typeof FichaDoCliente>[0])} />
    </JanelaDaFicha>
  );
}
