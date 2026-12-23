import { test, expect } from "vitest";
import { forecast, quality } from "./analysis";
import { subjects, extra, plan, initial, rooms } from "./schedule";
test("respeita os pré-requisitos antes da oferta seguinte", () => {
  const r = forecast([...subjects, extra], [], 6);
  expect(r.terms[2]).toContain("Banco de dados");
  expect(r.blocked).toEqual([]);
});
test("capacidade respeitada mesmo com laboratório fechado", () => {
  const p = plan(
    initial,
    subjects,
    rooms.filter((r) => !r.lab),
  );
  expect(p.pending.length).toBeGreaterThan(0);
  expect(quality(p.assignments, 6).usage).toBeLessThanOrEqual(100);
});
