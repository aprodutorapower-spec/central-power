import { formatarData } from "@/lib/datas";
import { perfilDoInstagram } from "@/lib/instagram";
import { formatarQuando, nomeDaOrigem, reais } from "@/lib/vendas";
import type { Cabecalho } from "./dados";

/** Linhas de "Cliente e venda", iguais na tela e no PDF. */
export function linhasDoCliente(c: Cabecalho): [string, string][] {
  const v = c.venda ?? {};
  const parcelas = Number(v.parcelas ?? 0);
  const linhas: [string, string][] = [
    ["WhatsApp", c.whatsapp || "—"],
    ["Instagram", perfilDoInstagram(c.instagram)?.texto ?? "—"],
    ["E-mail", c.email || "—"],
    ["Titular", c.titular ?? "Sem estrategista"],
    ["Apoio", c.apoio ?? "—"],
    ["Início da parceria", formatarData(c.inicio)],
    ["Objetivo do expert", c.objetivo || "—"],
  ];
  if (c.antigo) return [...linhas, ["Contrato", "Cliente antigo (de antes da Central)"]];
  return [
    ...linhas,
    ["Como chegou", c.origem ? nomeDaOrigem(c.origem) : "—"],
    ["SDR", c.sdr ?? "—"],
    ["Closer", c.closer ?? "—"],
    ["Venda fechada em", c.vendido_em ? formatarQuando(c.vendido_em) : "—"],
    ["Oferta", v.oferta ? String(v.oferta) : "—"],
    ["Condição", v.condicao ? String(v.condicao) : "—"],
    ["Total", v.total != null ? reais(Number(v.total)) : "—"],
    [
      "Pagamento",
      [
        v.entrada != null ? `entrada de ${reais(Number(v.entrada))}` : "",
        parcelas ? `${parcelas}x de ${reais(Number(v.valor_parcela ?? 0))}` : "à vista",
        v.meio ? String(v.meio) : "",
      ]
        .filter(Boolean)
        .join(" · "),
    ],
    ["Anotação da SDR", c.obs_sdr || "—"],
    ["Anotação do closer", c.obs_closer || "—"],
    ["Para o estrategista", c.observacao || "—"],
  ];
}
