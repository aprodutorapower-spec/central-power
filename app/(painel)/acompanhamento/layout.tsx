// O Acompanhamento abre a ficha do cliente num pop-up por cima da tela
// (pedido do Ricardo, 08/12/2026). O pop-up é a rota /clientes/[id]
// interceptada no espaço "modal"; aberta direto pelo endereço, a ficha
// continua sendo a página inteira.
export default function AcompanhamentoLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  return (
    <>
      {children}
      {modal}
    </>
  );
}
