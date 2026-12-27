import { describe, expect, it } from "vitest";
import { plan, periods, rooms, initial, subjects } from "./schedule";
import { books } from "./courses";
import { apply, options } from "./moves";
import { fromLink, pack, toLink, unpack } from "./saved";

const slots = 6 * periods.length;
const solve = (b = books.cc) =>
  plan(b.teachers, b.subjects, b.rooms, periods.length, b.extra);

describe("troca à mão", () => {
  const { assignments } = plan(initial);
  const valid = (rows: typeof assignments) => {
    for (const a of rows) {
      expect(a.teacher.available).toContain(a.slot);
      for (const b of rows.filter((b) => b !== a && b.slot === a.slot)) {
        expect(b.room.code).not.toBe(a.room.code);
        expect(b.teacher).not.toBe(a.teacher);
        expect(
          a.subject.students.some((s) => b.subject.students.includes(s)),
        ).toBe(false);
      }
    }
  };
  it("só oferece mover ou trocar quando a grade continua válida", () => {
    let moved = 0;
    for (const a of assignments)
      for (const option of options(assignments, a, rooms, slots)) {
        if (option.kind === "move" || option.kind === "swap") {
          moved++;
          valid(apply(assignments, a, option));
        }
        if (option.kind === "blocked")
          expect(option.reasons.length).toBeGreaterThan(0);
      }
    expect(moved).toBeGreaterThan(0);
  });
  it("explica o bloqueio pelo nome do docente", () => {
    const a = assignments.find((a) => a.subject.name === "Algoritmos")!;
    const closed = options(assignments, a, rooms, slots)[3];
    expect(closed.kind).toBe("blocked");
    if (closed.kind === "blocked")
      expect(closed.reasons[0]).toContain("Ana Lima não está livre");
  });
  it("troca duas aulas quando uma só impede a outra", () => {
    const teacher = (name: string, i: number) => ({
      name,
      choices: [subjects[i].name],
      available: [0, 1],
      approved: true,
      limit: 1,
    });
    const rows = plan(
      [teacher("A", 0), teacher("B", 1)],
      subjects.slice(0, 2),
      [{ code: "X", capacity: 40, lab: true }],
    ).assignments;
    const first = rows.find((a) => a.slot === 0)!;
    const option = options(rows, first, [rows[0].room], slots)[1];
    expect(option.kind).toBe("swap");
    const next = apply(rows, first, option);
    expect(next.map((a) => a.slot)).toEqual(rows.map((a) => 1 - a.slot));
  });
});

describe("segundo curso", () => {
  it("tem turmas, docentes e salas próprios e fecha a grade", () => {
    const names = books.si.subjects.map((s) => s.name);
    expect(names).not.toContain("Algoritmos");
    const result = solve(books.si);
    expect(result.total).toBe(6);
    expect(result.suggestion).toBeDefined();
  });
});

describe("grade guardada e link", () => {
  const value = {
    course: "Sistemas de Informação",
    config: {
      catalog: "si" as const,
      periods,
      teachers: books.si.teachers,
      grade: {
        include: false,
        moved: true,
        at: pack(solve(books.si).assignments),
      },
    },
  };
  it("o link devolve exatamente a mesma grade", () => {
    const read = fromLink(toLink(value), [value.course])!;
    expect(read).toEqual(value);
    const rows = unpack(
      read.config.grade!.at,
      books.si.subjects,
      books.si.teachers,
      books.si.rooms,
    )!;
    expect(pack(rows)).toEqual(value.config.grade.at);
  });
  it("ignora link quebrado ou adulterado", () => {
    expect(fromLink("#grade=%%%", [value.course])).toBeUndefined();
    expect(fromLink("#grade=eyJ9", [value.course])).toBeUndefined();
    expect(fromLink(toLink(value), ["Outro"])).toBeUndefined();
    const bad = { ...value, config: { ...value.config, teachers: [{}] } };
    expect(fromLink(toLink(bad as never), [value.course])).toBeUndefined();
  });
});
