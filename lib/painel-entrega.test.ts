// Testes do painel do dia a dia da entrega. Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entrega } from "./entregas.ts";
import { bolinha, carteiras, painelDaEntrega, textoDosDias, type ClienteDoPainel } from "./painel-entrega.ts";

const HOJE = "2026-12-10";
const e = (id: string, ordem: number, prazo: string | null, status: Entrega["status"] = "a_fazer"): Entrega => ({ id, titulo: id, ordem, prazo, status });
const cliente = (id: string, over: Partial<ClienteDoPainel> = {}): ClienteDoPainel => ({
  id, nome: id, estrategista_id: "ana", inicio: "2026-12-01", entregas: [], passos: [], ...over,
});

test("grupos: atrasado, perto e em dia", () => {
  const lista = painelDaEntrega(
    [
      cliente("emdia", { entregas: [e("Produto", 1, "2026-12-30")] }),
      cliente("perto", { entregas: [e("Produto", 1, "2026-12-15")] }),
      cliente("atrasado", { entregas: [e("Produto", 1, "2026-12-08"), e("Oferta", 2, "2026-12-20")] }),
    ],
    HOJE,
  );
  assert.deepEqual(lista.map((l) => [l.id, l.grupo]), [["atrasado", "atrasado"], ["perto", "perto"], ["emdia", "em_dia"]]);
  assert.equal(lista[0].atrasados[0].dias, -2);
  assert.deepEqual(lista[0].atual, { titulo: "Produto", posicao: 1, prazo: "2026-12-08" });
});

test("call ou conferência vencida também atrasa; passo comum não", () => {
  const [l] = painelDaEntrega(
    [cliente("a", { entregas: [e("Produto", 1, "2026-12-30")], passos: [{ titulo: "Call 1", tipo: "call", prazo: "2026-12-09" }, { titulo: "Grupo", tipo: "passo", prazo: "2026-12-02" }] })],
    HOJE,
  );
  assert.equal(l.grupo, "atrasado");
  assert.deepEqual(l.atrasados.map((i) => i.titulo), ["Call 1"]);
});

test("entrega feita não conta, e o mais atrasado vem primeiro", () => {
  const lista = painelDaEntrega(
    [
      cliente("pouco", { entregas: [e("Produto", 1, "2026-12-09")] }),
      cliente("muito", { entregas: [e("Produto", 1, "2026-12-01")] }),
      cliente("feito", { entregas: [e("Produto", 1, "2026-12-01", "feito")] }),
    ],
    HOJE,
  );
  assert.deepEqual(lista.map((l) => l.id), ["muito", "pouco", "feito"]);
  assert.equal(lista[2].grupo, "em_dia");
  assert.equal(lista[2].feitas, 1);
});

test("carteira por estrategista, com quem está zerado e sem titular", () => {
  const linhas = painelDaEntrega(
    [
      cliente("a", { entregas: [e("Produto", 1, "2026-12-01")] }),
      cliente("b", { inicio: "2026-11-20" }),
      cliente("c", { estrategista_id: null }),
    ],
    HOJE,
  );
  const c = carteiras(linhas, ["ana", "bia"], "2026-12");
  assert.deepEqual(c.find((x) => x.id === "ana"), { id: "ana", clientes: 2, entraram: 1, atrasados: 1, perto: 0 });
  assert.deepEqual(c.find((x) => x.id === "bia"), { id: "bia", clientes: 0, entraram: 0, atrasados: 0, perto: 0 });
  assert.equal(c.find((x) => x.id === "")?.clientes, 1);
});

test("bolinhas e textos", () => {
  assert.equal(bolinha(e("x", 1, "2026-12-01", "feito"), HOJE), "feita");
  assert.equal(bolinha(e("x", 1, "2026-12-09"), HOJE), "atrasada");
  assert.equal(bolinha(e("x", 1, "2026-12-12"), HOJE), "perto");
  assert.equal(bolinha(e("x", 1, "2026-12-30", "fazendo"), HOJE), "fazendo");
  assert.equal(bolinha(e("x", 1, null), HOJE), "a_fazer");
  assert.equal(textoDosDias(-1), "atrasado há 1 dia");
  assert.equal(textoDosDias(0), "vence hoje");
  assert.equal(textoDosDias(3), "vence em 3 dias");
});
