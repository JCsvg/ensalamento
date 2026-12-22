import { it, expect } from "vitest";
import { plan, initial, subjects, periods } from "./schedule";
it("mantém seis blocos de 100 minutos", () => {
  expect(periods).toHaveLength(6);
  for (const block of periods) {
    const [a, b] = block
      .split(" às ")
      .map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
    expect(b - a).toBe(100);
  }
  expect(periods[5]).toContain("22:00");
});
it("aloca as turmas respeitando matrículas, capacidade, horários, salas e docentes", () => {
  const { assignments: all, suggestion } = plan(initial);
  expect(all.length).toBe(subjects.length);
  expect(suggestion).toBeDefined();
  for (const a of all) {
    expect(a.teacher.available).toContain(a.slot);
    expect(a.room.capacity).toBeGreaterThanOrEqual(a.subject.students.length);
    if (a.subject.lessons[a.lesson] === "lab") expect(a.room.lab).toBe(true);
    expect(
      all.filter((b) => a.teacher === b.teacher).length,
    ).toBeLessThanOrEqual(a.teacher.limit);
    for (const b of all.filter((b) => b !== a && a.slot === b.slot)) {
      expect(b.room).not.toBe(a.room);
      expect(b.teacher).not.toBe(a.teacher);
      expect(
        a.subject.students.some((s) => b.subject.students.includes(s)),
      ).toBe(false);
    }
  }
});
it("exclui pendentes e aponta insuficiência de salas", () => {
  expect(
    plan(initial.map((t) => ({ ...t, approved: false }))).pending,
  ).toHaveLength(6);
  expect(plan(initial, subjects, []).assignments).toHaveLength(0);
});
it("evita colisão de alunos mesmo com dois docentes e salas diferentes", () => {
  const result = plan(
    initial.map((t) => ({ ...t, available: [0] })),
    subjects.slice(0, 2),
  );
  expect(result.assignments).toHaveLength(1);
});
import { parseBlock, formatBlocks, remap } from "./blocks";
it("valida o padrão, duração e sobreposições", () => {
  expect(formatBlocks(periods.map(parseBlock))).toEqual(periods);
  expect(() =>
    formatBlocks([
      { start: "08:20", minutes: 140 },
      { start: "10:30", minutes: 80 },
    ]),
  ).toThrow();
  expect(() => formatBlocks([{ start: "23:20", minutes: 60 }])).toThrow();
  expect(() => formatBlocks([])).toThrow();
});
it("preserva apenas horários idênticos no mesmo dia e exige revisão", () => {
  const after = periods.slice(1);
  const t = remap(initial, periods, after)[0];
  expect(t.available).toEqual([0, 10, 20]);
  expect(t.approved).toBe(false);
});
it("oferece o sétimo bloco de sábado quando configurado", () => {
  const teacher = { ...initial[0], available: [41] };
  expect(
    plan([teacher], subjects.slice(0, 1), undefined, 7).assignments[0].slot,
  ).toBe(41);
  expect(plan([teacher], subjects.slice(0, 1)).assignments).toHaveLength(0);
});

import { rooms, extra, type Subject } from "./schedule";
it("aloca teoria e prática com o mesmo professor e respeita bloqueios de sala", () => {
  const subject: Subject = { ...subjects[0], lessons: ["classroom", "lab"] };
  const result = plan(
    initial,
    [subject],
    [rooms[0], { ...rooms[2], available: [1] }],
  );
  expect(result.total).toBe(1);
  const [theory, practice] = result.assignments;
  expect(theory.room.lab).toBe(false);
  expect(practice.room.lab).toBe(true);
  expect(practice.slot).toBe(1);
  expect(theory.slot).not.toBe(1);
  expect(theory.teacher).toBe(practice.teacher);
});
it("não cria uma turma pela metade se as duas aulas exigem laboratório", () => {
  const subject: Subject = { ...subjects[0], lessons: ["lab", "lab"] };
  for (const room of [
    { ...rooms[2], available: [0] },
    { ...rooms[2], enabled: false },
    { ...rooms[2], capacity: 29 },
  ]) {
    const result = plan(initial, [subject], [rooms[0], room]);
    expect(result.assignments).toHaveLength(0);
    expect(result.pending).toHaveLength(1);
  }
  const result = plan(initial, [subject]);
  expect(result.assignments).toHaveLength(2);
  expect(result.assignments.every((a) => a.room.lab)).toBe(true);
});
it("não substitui uma sala específica nem excede carga de um professor", () => {
  const subject: Subject = { ...subjects[1], lessons: ["room:B-202", "any"] };
  expect(plan(initial, [subject], [{ ...rooms[0], capacity: 50 }]).total).toBe(
    0,
  );
  expect(
    plan(
      initial.map((t) => ({ ...t, limit: 1 })),
      [subject],
    ).total,
  ).toBe(0);
  expect(plan(initial, [subject]).assignments[0].room.code).toBe("B-202");
});
it("só sugere oferta adicional quando todos os encontros cabem", () => {
  const more: Subject = { ...extra, lessons: ["lab", "lab"] };
  expect(
    plan(initial, [], [{ ...rooms[2], available: [0] }], 6, more).suggestion,
  ).toBeUndefined();
  expect(plan(initial, [], rooms, 6, more).suggestions).toHaveLength(2);
});
