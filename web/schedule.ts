export const days = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const periods = [
  "08:20 às 10:00",
  "10:20 às 12:00",
  "14:00 às 15:40",
  "16:00 às 17:40",
  "18:20 às 20:00",
  "20:20 às 22:00",
];
export type Teacher = {
  name: string;
  choices: string[];
  available: number[];
  approved: boolean;
  limit: number;
};
export type Subject = {
  name: string;
  students: number[];
  lessons: Requirement[];
  semester: number;
};
export type Requirement = "any" | "lab" | "classroom" | `room:${string}`;
export type Room = {
  code: string;
  capacity: number;
  lab: boolean;
  enabled?: boolean;
  available?: number[];
};
export type Assignment = {
  subject: Subject;
  teacher: Teacher;
  room: Room;
  slot: number;
  rank: number;
  lesson: number;
};
export const rooms: Room[] = [
  { code: "B-201", capacity: 30, lab: false },
  { code: "B-202", capacity: 40, lab: false },
  { code: "L-101", capacity: 32, lab: true },
];
export function section(
  name: string,
  start: number,
  n: number,
  semester: number,
  lab = false,
): Subject {
  return {
    name,
    students: Array.from({ length: n }, (_, i) => start + i),
    semester,
    lessons: [lab ? "lab" : "any"],
  };
}
export const subjects = [
  section("Algoritmos", 1, 30, 1, true),
  section("Cálculo I", 1, 38, 1),
  section("Sistemas digitais", 1, 28, 1),
  section("Banco de dados", 30, 26, 3, true),
  section("Redes", 39, 25, 3),
  section("Engenharia de software", 39, 34, 3),
];
export const extra = section("Estruturas de dados", 13, 20, 2, true);
export const initial: Teacher[] = [
  {
    name: "Ana Lima",
    choices: ["Algoritmos", "Banco de dados", "Estruturas de dados"],
    available: [0, 1, 6, 12, 13, 25],
    approved: true,
    limit: 3,
  },
  {
    name: "Carlos Santos",
    choices: ["Cálculo I", "Sistemas digitais", "Redes"],
    available: [0, 1, 7, 14, 20, 21],
    approved: true,
    limit: 2,
  },
  {
    name: "Lia Prado",
    choices: ["Redes", "Engenharia de software", "Sistemas digitais"],
    available: [0, 2, 6, 9, 14, 16, 22, 23],
    approved: true,
    limit: 2,
  },
  {
    name: "Beto Costa",
    choices: ["Banco de dados", "Estruturas de dados", "Algoritmos"],
    available: [0, 7, 8, 11, 12, 17, 25],
    approved: true,
    limit: 2,
  },
];
export function allows(room: Room, rule: Requirement) {
  if (room.enabled === false) return false;
  if (rule === "lab") return room.lab;
  if (rule === "classroom") return !room.lab;
  return rule === "any" || rule === "room:" + room.code;
}
function choices(
  subject: Subject,
  teachers: Teacher[],
  places: Room[],
  slotsPerDay: number,
) {
  const count = subject.lessons.length;
  const compatible = subject.lessons.map((rule) =>
    places.filter(
      (r) => allows(r, rule) && r.capacity >= subject.students.length,
    ),
  );
  const faculty = teachers.filter(
    (t) => t.approved && t.choices.includes(subject.name),
  );
  const options = faculty
    .map((teacher) => {
      const rank = teacher.choices.indexOf(subject.name);
      const slots = teacher.available.filter(
        (slot) =>
          Number.isInteger(slot) &&
          slot >= 0 &&
          slot < days.length * slotsPerDay,
      );
      const byLesson = compatible.map((rooms, lesson) =>
        slots
          .flatMap((slot) =>
            rooms
              .filter(
                (room) => !room.available || room.available.includes(slot),
              )
              .map((room) => ({ room, slot, teacher, subject, rank, lesson })),
          )
          .sort(
            (a, b) =>
              a.slot - b.slot ||
              Number(a.room.lab) - Number(b.room.lab) ||
              a.room.capacity - b.room.capacity,
          ),
      );
      return { teacher, rank, byLesson };
    })
    .filter(
      (o) =>
        o.teacher.limit >= count && o.byLesson.every((list) => list.length > 0),
    )
    .sort((a, b) => a.rank - b.rank);
  const missing = compatible.findIndex((r) => !r.length);
  const reason =
    missing >= 0
      ? "Aula " +
        (missing + 1) +
        " sem " +
        (subject.lessons[missing] === "lab"
          ? "laboratório"
          : "sala compatível") +
        " para " +
        subject.students.length +
        " alunos"
      : !faculty.length
        ? "Sem docente aprovado"
        : !faculty.some((t) => t.limit >= count && t.available.length >= count)
          ? "Carga ou disponibilidade docente insuficiente"
          : !options.length
            ? "Sala e docente sem horário em comum"
            : "Conflito entre horários, salas, matrículas ou carga docente";
  return { subject, options, reason };
}
export function fits(a: Assignment, selected: Assignment[]) {
  return !selected.some(
    (b) =>
      a.slot === b.slot &&
      (a.teacher === b.teacher ||
        a.room.code === b.room.code ||
        b.subject.students.some((s) => a.subject.students.includes(s))),
  );
}
// A busca só contabiliza uma turma depois de reservar todos os seus encontros.
export function plan(
  teachers: Teacher[],
  offered = subjects,
  places = rooms,
  slotsPerDay = periods.length,
  additional = extra,
) {
  const rows = offered
    .map((s) => choices(s, teachers, places, slotsPerDay))
    .sort(
      (a, b) =>
        a.options.length - b.options.length ||
        b.subject.lessons.length - a.subject.lessons.length,
    );
  const minimum = Array<number>(rows.length + 1).fill(0);
  for (let i = rows.length - 1; i >= 0; i--)
    minimum[i] = minimum[i + 1] + (rows[i].options[0]?.rank ?? Infinity);
  const chosen: Assignment[] = [];
  let best: Assignment[] = [],
    total = 0,
    penalty = Infinity,
    nodes = 0;
  const limit = 30000;
  function visit(
    row: ReturnType<typeof choices>,
    occupied: Assignment[],
    accept: () => boolean,
  ) {
    for (const { teacher, byLesson } of row.options) {
      if (
        occupied.filter((a) => a.teacher === teacher).length + byLesson.length >
        teacher.limit
      )
        continue;
      function place(i: number): boolean {
        if (i === byLesson.length) return accept();
        for (const a of byLesson[i]) {
          if (++nodes > limit) return true;
          if (!fits(a, occupied)) continue;
          // Encontros com a mesma exigência são intercambiáveis.
          if (
            occupied.some(
              (b) =>
                a.subject === b.subject &&
                a.subject.lessons[i] === b.subject.lessons[b.lesson] &&
                a.slot <= b.slot,
            )
          )
            continue;
          occupied.push(a);
          const stop = place(i + 1);
          occupied.pop();
          if (stop) return true;
        }
        return false;
      }
      if (place(0)) return;
    }
  }
  function solve(i: number, n: number, cost: number) {
    const possible = n + rows.length - i;
    if (
      nodes > limit ||
      possible < total ||
      (possible === total && cost + minimum[i] >= penalty)
    )
      return;
    if (i === rows.length) {
      best = chosen.slice();
      total = n;
      penalty = cost;
      return;
    }
    visit(rows[i], chosen, () => {
      solve(i + 1, n + 1, cost + chosen.at(-1)!.rank);
      return possible === total && cost + minimum[i] >= penalty;
    });
    solve(i + 1, n, cost);
  }
  solve(0, 0, 0);
  const limited = nodes > limit;
  const pending = rows
    .filter((r) => !best.some((a) => a.subject === r.subject))
    .map(({ subject, reason }) => ({ name: subject.name, reason }));
  const suggestions: Assignment[] = [];
  if (!offered.some((s) => s.name === additional.name)) {
    nodes = 0;
    const occupied = best.slice();
    visit(choices(additional, teachers, places, slotsPerDay), occupied, () => {
      suggestions.push(...occupied.slice(best.length));
      return true;
    });
  }
  return {
    assignments: best,
    total,
    pending,
    suggestion: suggestions[0],
    suggestions,
    limited,
  };
}
