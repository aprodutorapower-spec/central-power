// Números por perfil do Instagram (relatórios). Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { numeros } from "./relatorios.ts";

test("números por perfil: toques pelo perfil do toque, agendamentos pelo perfil do lead", () => {
  const p = { de: "2026-12-07", ate: "2026-12-07" };
  const toques = [
    { sdr_id: "s1", dia: "2026-12-07", tipo: "fria", total: 5, perfil: "eusouomac" },
    { sdr_id: "s1", dia: "2026-12-07", tipo: "follow", total: 2, perfil: "arthur" },
    { sdr_id: "s1", dia: "2026-12-07", tipo: "fria", total: 9, perfil: null },
    { sdr_id: "s1", dia: "2026-12-07", tipo: "agendamento", total: 3, perfil: null },
  ];
  const lead = (id: string, perfil: string | null) => ({
    id, nome: id, sdr_id: "s1", closer_id: "c1", origem: "seguidor", perfil, status: "agendado",
    inicio: "2026-12-09T13:00:00-03:00", agendado_em: "2026-12-07T10:00:00-03:00",
    vendido_em: null, perdido_em: null, venda: null, perda_motivo_id: null,
  });
  const leads = [lead("a", "eusouomac"), lead("b", "eusouomac"), lead("c", null)];
  const mac = numeros(p, leads, toques, new Map(), { perfil: "eusouomac" });
  assert.equal(mac.envios, 5);
  assert.equal(mac.agendamentos, 2);
  const arthur = numeros(p, leads, toques, new Map(), { perfil: "arthur" });
  assert.equal(arthur.envios, 2);
  assert.equal(arthur.agendamentos, 0);
  assert.equal(numeros(p, leads, toques, new Map()).envios, 16);
});
