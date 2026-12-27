import {
  allows,
  days,
  type Assignment,
  type Subject,
  type Teacher,
  type Room,
} from "./schedule";
export const prerequisites: Record<string, string[]> = {
  "Estruturas de dados": ["Algoritmos"],
  "Banco de dados": ["Estruturas de dados"],
  Redes: ["Sistemas digitais"],
  "Engenharia de software": ["Algoritmos"],
  "Interação humano-computador": ["Programação web"],
  "Modelagem de processos": ["Fundamentos de SI"],
  "Gestão de projetos": ["Fundamentos de SI"],
  "Análise de dados": ["Matemática discreta"],
};
export function forecast(catalog: Subject[], done: string[], limit: number) {
  const completed = new Set(done);
  const terms: string[][] = [];
  while (true) {
    const available = catalog
      .filter(
        (s) =>
          !completed.has(s.name) &&
          (prerequisites[s.name] || []).every((p) => completed.has(p)),
      )
      .sort((a, b) => a.semester - b.semester)
      .slice(0, limit);
    if (!available.length) break;
    terms.push(available.map((s) => s.name));
    available.forEach((s) => completed.add(s.name));
  }
  return { terms, blocked: catalog.filter((s) => !completed.has(s.name)) };
}
export function quality(rows: Assignment[], n: number) {
  let gaps = 0;
  const groups = new Map<string, number[]>();
  for (const a of rows) {
    const key = a.teacher.name + ":" + Math.floor(a.slot / n);
    groups.set(key, [...(groups.get(key) ?? []), a.slot]);
  }
  for (const slots of groups.values())
    gaps += Math.max(...slots) - Math.min(...slots) + 1 - slots.length;
  const capacity = rows.reduce((v, a) => v + a.room.capacity, 0);
  return {
    gaps,
    usage: capacity
      ? Math.round(
          (rows.reduce((v, a) => v + a.subject.students.length, 0) * 100) /
            capacity,
        )
      : 0,
    first: rows.filter((a) => a.rank === 0 && a.lesson === 0).length,
  };
}
export function blockers(
  s: Subject,
  teachers: Teacher[],
  rooms: Room[],
  rows: Assignment[],
  periods: string[],
) {
  const reasons = new Set<string>();
  for (const t of teachers.filter(
    (t) => t.approved && t.choices.includes(s.name),
  )) {
    if (
      rows.filter((a) => a.teacher === t).length + s.lessons.length >
      t.limit
    ) {
      reasons.add(t.name + " atingiu o limite de aulas.");
      continue;
    }
    for (const slot of t.available) {
      const prefix =
        days[Math.floor(slot / periods.length)] +
        " " +
        periods[slot % periods.length];
      const simultaneous = rows.filter((a) => a.slot === slot);
      for (const a of simultaneous) {
        if (a.teacher === t)
          reasons.add(
            prefix + " · " + t.name + " já leciona " + a.subject.name,
          );
        const common = s.students.filter((id) =>
          a.subject.students.includes(id),
        ).length;
        if (common)
          reasons.add(
            prefix + " · " + common + " alunos em comum com " + a.subject.name,
          );
      }
      for (const rule of s.lessons) {
        const suitable = rooms.filter(
          (r) => allows(r, rule) && r.capacity >= s.students.length,
        );
        if (
          suitable.length &&
          suitable.every(
            (r) =>
              (r.available && !r.available.includes(slot)) ||
              simultaneous.some((a) => a.room.code === r.code),
          )
        )
          reasons.add(
            prefix + " · sem vaga em " + suitable.map((r) => r.code).join(", "),
          );
      }
    }
  }
  return [...reasons];
}
