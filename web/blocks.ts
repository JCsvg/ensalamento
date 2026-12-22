import type { Teacher } from "./schedule";
export type Block = { start: string; minutes: number };
function minute(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}
export function clock(v: number) {
  return [Math.floor(v / 60), v % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function parseBlock(label: string) {
  const [start, end] = label.split(" às ");
  return { start, minutes: minute(end) - minute(start) };
}
export function formatBlocks(blocks: Block[]) {
  if (!blocks.length) throw Error("Adicione pelo menos um bloco.");
  let end = 0;
  return blocks.map(({ start, minutes }, i) => {
    if (
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(start) ||
      !Number.isInteger(minutes) ||
      minutes < 1
    )
      throw Error("Confira o bloco " + (i + 1) + ".");
    if (minute(start) < end)
      throw Error("O bloco " + (i + 1) + " começa antes do fim do anterior.");
    end = minute(start) + minutes;
    if (end > 1440)
      throw Error("O bloco " + (i + 1) + " ultrapassa a meia-noite.");
    return start + " às " + clock(end);
  });
}
export function remap(teachers: Teacher[], before: string[], after: string[]) {
  if (before.join() === after.join()) return teachers;
  return teachers.map((t) => ({
    ...t,
    approved: false,
    available: remapSlots(t.available, before, after),
  }));
}

export function remapSlots(slots: number[], before: string[], after: string[]) {
  return slots.flatMap((slot) => {
    const i = after.indexOf(before[slot % before.length]);
    return i < 0 ? [] : [Math.floor(slot / before.length) * after.length + i];
  });
}
