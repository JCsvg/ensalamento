import { allows, type Assignment, type Room, type Subject } from "./schedule";

export type Option =
  | { slot: number; kind: "here" }
  | { slot: number; kind: "move"; room: Room }
  | {
      slot: number;
      kind: "swap";
      room: Room;
      other: Assignment;
      otherRoom: Room;
    }
  | { slot: number; kind: "blocked"; reasons: string[] };

const shared = (a: Subject, b: Subject) =>
  a.students.filter((id) => b.students.includes(id)).length;
const fitting = (a: Assignment, places: Room[], only?: string) =>
  places
    .filter(
      (r) =>
        allows(r, a.subject.lessons[a.lesson]) &&
        r.capacity >= a.subject.students.length &&
        (!only || r.code === only),
    )
    // A sala atual primeiro, depois a menor que comporta a turma.
    .sort(
      (x, y) =>
        Number(y.code === a.room.code) - Number(x.code === a.room.code) ||
        x.capacity - y.capacity,
    );

/** Sala para a aula no horário, ou os motivos que impedem. */
function check(
  a: Assignment,
  slot: number,
  others: Assignment[],
  places: Room[],
  only?: string,
): { room?: Room; reasons: string[] } {
  const reasons: string[] = [];
  const now = others.filter((o) => o.slot === slot);
  if (!a.teacher.available.includes(slot))
    reasons.push(a.teacher.name + " não está livre neste horário.");
  for (const o of now) {
    if (o.teacher === a.teacher)
      reasons.push(a.teacher.name + " já dá " + o.subject.name + ".");
    else {
      const n = shared(a.subject, o.subject);
      if (n)
        reasons.push(
          n +
            (n === 1 ? " aluno em comum com " : " alunos em comum com ") +
            o.subject.name +
            ".",
        );
    }
  }
  const candidates = fitting(a, places, only);
  const room = candidates.find(
    (r) =>
      (!r.available || r.available.includes(slot)) &&
      !now.some((o) => o.room.code === r.code),
  );
  if (!candidates.length)
    reasons.push("A sala escolhida não atende esta aula.");
  else if (!room)
    for (const r of candidates) {
      const busy = now.find((o) => o.room.code === r.code);
      reasons.push(
        r.code +
          (busy ? " está com " + busy.subject.name + "." : " está bloqueada."),
      );
    }
  return { room: reasons.length ? undefined : room, reasons };
}

/** O que dá para fazer com a aula em cada horário: mover, trocar ou nada. */
export function options(
  all: Assignment[],
  moving: Assignment,
  places: Room[],
  slots: number,
  only?: string,
): Option[] {
  const others = all.filter((o) => o !== moving);
  return Array.from({ length: slots }, (_, slot): Option => {
    const { room, reasons } = check(moving, slot, others, places, only);
    if (room)
      return slot === moving.slot && room.code === moving.room.code
        ? { slot, kind: "here" }
        : { slot, kind: "move", room };
    if (slot !== moving.slot)
      for (const other of others) {
        if (other.slot !== slot || other.subject === moving.subject) continue;
        const rest = others.filter((o) => o !== other);
        const first = check(moving, slot, rest, places, only).room;
        if (!first) continue;
        const placed = { ...moving, slot, room: first };
        const second = check(
          other,
          moving.slot,
          [...rest, placed],
          places,
        ).room;
        if (second)
          return {
            slot,
            kind: "swap",
            room: first,
            other,
            otherRoom: second,
          };
      }
    return { slot, kind: "blocked", reasons };
  });
}

export function apply(
  all: Assignment[],
  moving: Assignment,
  option: Option,
): Assignment[] {
  if (option.kind !== "move" && option.kind !== "swap") return all;
  return all.map((a) => {
    if (a === moving) return { ...a, slot: option.slot, room: option.room };
    if (option.kind === "swap" && a === option.other)
      return { ...a, slot: moving.slot, room: option.otherRoom };
    return a;
  });
}
