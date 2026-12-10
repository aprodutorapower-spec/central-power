// Testes de quem pode falar com /api/cron/paginas. Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { claimsValidos, EMISSOR, PUBLICO, REPOSITORIO } from "./github-oidc.ts";

const agora = new Date("2026-12-10T12:00:00Z");
const s = agora.getTime() / 1000;
const bom = {
  iss: EMISSOR,
  aud: PUBLICO,
  repository: REPOSITORIO,
  ref: "refs/heads/main",
  event_name: "schedule",
  exp: s + 300,
  nbf: s - 10,
};

test("token da tarefa agendada deste repositório vale", () => {
  assert.equal(claimsValidos(bom, agora), true);
  assert.equal(claimsValidos({ ...bom, event_name: "workflow_dispatch" }, agora), true);
  assert.equal(claimsValidos({ ...bom, event_name: "push" }, agora), true);
});

test("outro repositório, outra branch, pull request ou token vencido não valem", () => {
  assert.equal(claimsValidos({ ...bom, repository: "alguem/central-power" }, agora), false);
  assert.equal(claimsValidos({ ...bom, ref: "refs/heads/teste" }, agora), false);
  assert.equal(claimsValidos({ ...bom, event_name: "pull_request" }, agora), false);
  assert.equal(claimsValidos({ ...bom, exp: s - 1 }, agora), false);
  assert.equal(claimsValidos({ ...bom, aud: "outro" }, agora), false);
  assert.equal(claimsValidos({ ...bom, iss: "https://exemplo.com" }, agora), false);
});
