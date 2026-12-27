import type {
  Assignment,
  Requirement,
  Room,
  Subject,
  Teacher,
} from "./schedule";

export type Placement = {
  s: string;
  l: number;
  t: string;
  r: string;
  h: number;
};
export type Config = {
  periods: string[];
  teachers: Teacher[];
  places?: Room[];
  rules?: Record<string, Requirement[]>;
  grade?: { include: boolean; moved: boolean; at: Placement[] };
  catalog?: "cc" | "si";
};

export const pack = (rows: Assignment[]): Placement[] =>
  rows.map((a) => ({
    s: a.subject.name,
    l: a.lesson,
    t: a.teacher.name,
    r: a.room.code,
    h: a.slot,
  }));

/** Remonta a grade guardada. Se algo mudou e não bate, não remonta nada. */
export function unpack(
  at: Placement[],
  offered: Subject[],
  teachers: Teacher[],
  places: Room[],
): Assignment[] | undefined {
  const rows: Assignment[] = [];
  for (const p of at) {
    const subject = offered.find((s) => s.name === p.s);
    const teacher = teachers.find((t) => t.name === p.t);
    const room = places.find((r) => r.code === p.r);
    if (!subject || !teacher || !room || !(p.l < subject.lessons.length))
      return;
    rows.push({
      subject,
      teacher,
      room,
      slot: p.h,
      lesson: p.l,
      rank: teacher.choices.indexOf(subject.name),
    });
  }
  return rows;
}

export type Shared = { course: string; config: Config };

export function toLink(value: Shared): string {
  let bytes = "";
  for (const b of new TextEncoder().encode(JSON.stringify(value)))
    bytes += String.fromCharCode(b);
  return (
    "#grade=" +
    btoa(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
  );
}

const text = (v: unknown): v is string =>
  typeof v === "string" && v.length < 100;
const list = <T>(v: unknown, item: (x: T) => boolean) =>
  Array.isArray(v) && v.length <= 300 && v.every(item);
const slot = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;

/** Lê o link. Qualquer formato inesperado é ignorado. */
export function fromLink(hash: string, courses: string[]): Shared | undefined {
  if (!hash.startsWith("#grade=") || hash.length > 40000) return;
  try {
    const bytes = atob(hash.slice(7).replace(/-/g, "+").replace(/_/g, "/"));
    const value = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0))),
    ) as Shared;
    const c = value.config;
    const ok =
      courses.includes(value.course) &&
      list<string>(c.periods, (p) => /^\d\d:\d\d às \d\d:\d\d$/.test(p)) &&
      c.periods.length > 0 &&
      list<Teacher>(
        c.teachers,
        (t) =>
          text(t.name) &&
          list<string>(t.choices, text) &&
          list<number>(t.available, slot) &&
          typeof t.approved === "boolean" &&
          slot(t.limit),
      ) &&
      c.teachers.length > 0 &&
      (c.places === undefined ||
        list<Room>(
          c.places,
          (r) =>
            text(r.code) &&
            slot(r.capacity) &&
            typeof r.lab === "boolean" &&
            (r.available === undefined || list<number>(r.available, slot)),
        )) &&
      Object.values(c.rules ?? {}).every(
        (r) => list<string>(r, text) && r.length > 0,
      ) &&
      (c.grade === undefined ||
        list<Placement>(
          c.grade.at,
          (p) => text(p.s) && text(p.t) && text(p.r) && slot(p.l) && slot(p.h),
        )) &&
      [undefined, "cc", "si"].includes(c.catalog);
    return ok ? value : undefined;
  } catch {
    return;
  }
}
