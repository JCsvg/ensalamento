// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { DateTime } from "luxon";
import { Grade, zone } from "./Grade";
it("avança o foco e abre o evento da segunda sala", () => {
  const open = vi.fn();
  const items = [1, 2].map((id) => ({
    id,
    room_id: id,
    teacher_id: 3,
    label: "Defesa",
    slot_id: null,
    room: String(id),
    starts_at: "2026-12-14T1" + id + ":00:00Z",
    ends_at: "2026-12-14T1" + (id + 1) + ":00:00Z",
  }));
  const view = render(
    <Grade start={DateTime.now().setZone(zone)} items={items} open={open} />,
  );
  const buttons = view.getAllByRole("button");
  buttons[0].focus();
  fireEvent.keyDown(buttons[0], { key: "ArrowRight" });
  expect(document.activeElement).toBe(buttons[1]);
  fireEvent.click(buttons[1]);
  expect(open).toHaveBeenCalledWith(items[1]);
});
