import { DateTime } from "luxon";
import type { components } from "./types";
export type Entry = components["schemas"]["Occupancy"];
export const zone = "America/Sao_Paulo";
export const local = (s: string) => DateTime.fromISO(s, { zone });
export function Grade({
  start,
  items,
  open,
}: {
  start: DateTime;
  items: Entry[];
  open: (entry: Entry) => void;
}) {
  return (
    <div
      className="grade"
      onKeyDown={(e) => {
        if (!e.key.startsWith("Arrow")) return;
        e.preventDefault();
        const buttons = Array.from(e.currentTarget.querySelectorAll("button"));
        const step = ["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : -1;
        buttons[
          (buttons.indexOf(e.target as HTMLButtonElement) +
            step +
            buttons.length) %
            buttons.length
        ]?.focus();
      }}
    >
      {Array.from({ length: 6 }, (_, i) => {
        const day = start.plus({ days: i });
        return (
          <strong key={i} style={{ gridColumn: i + 2, gridRow: 1 }}>
            {day.toFormat("ccc dd")}
          </strong>
        );
      })}
      {Array.from({ length: 16 }, (_, i) => (
        <small style={{ gridColumn: 1, gridRow: 2 + i * 60 }} key={i}>
          {7 + i}h
        </small>
      ))}
      {items.map((item) => {
        const a = local(item.starts_at),
          b = local(item.ends_at);
        return (
          <button
            key={item.id}
            className={item.slot_id ? "lecture" : "event"}
            style={{
              gridColumn: a.weekday + 1,
              gridRow:
                2 +
                (a.hour - 7) * 60 +
                a.minute +
                " / span " +
                Math.max(1, b.diff(a, "minutes").minutes),
            }}
            onClick={() => open(item)}
          >
            <b>
              {item.slot_id ? "Aula" : "Evento"} · {item.room}
            </b>
            <span>{item.label}</span>
            <time>
              {a.toFormat("ccc HH:mm")} às {b.toFormat("HH:mm")}
            </time>
          </button>
        );
      })}
    </div>
  );
}
