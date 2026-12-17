// Testes do perfil do Instagram. Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { perfilDoInstagram, usuarioDoInstagram } from "./instagram.ts";

test("usuário: tira só o @ ou o link, sem mudar o que foi escrito", () => {
  for (const v of [
    "Anna.Sylva_",
    " @Anna.Sylva_ ",
    "www.instagram.com/Anna.Sylva_",
    "https://www.instagram.com/Anna.Sylva_/?igsh=abc123",
    "instagram.com/Anna.Sylva_#x",
    "https://m.instagram.com/@Anna.Sylva_/",
  ])
    assert.equal(usuarioDoInstagram(v), "Anna.Sylva_");
  assert.equal(usuarioDoInstagram(null), "");
  assert.equal(usuarioDoInstagram("www.instagram.com/"), "");
});

test("perfil: endereço completo e link; texto que não é usuário fica sem link", () => {
  assert.deepEqual(perfilDoInstagram("@ana"), { texto: "www.instagram.com/ana", url: "https://www.instagram.com/ana" });
  assert.deepEqual(perfilDoInstagram("Ana Souza"), { texto: "Ana Souza", url: null });
  assert.equal(perfilDoInstagram(""), null);
});
