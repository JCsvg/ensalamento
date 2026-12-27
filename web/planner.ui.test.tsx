// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import html from "./index.html?raw";
import { Planner } from "./Planner";
import { initial, periods } from "./schedule";

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const cards = (view: ReturnType<typeof render>) =>
  [...view.container.querySelectorAll(".lecture-card b")].map(
    (b) => b.textContent,
  );
const generate = (view: ReturnType<typeof render>) =>
  fireEvent.click(view.getByText("Gerar grade"));
const course = (view: ReturnType<typeof render>, name: string) =>
  fireEvent.change(view.getByLabelText("Curso"), { target: { value: name } });

it("cada curso tem a própria grade, que volta depois de recarregar", () => {
  let view = render(<Planner />);
  generate(view);
  const cc = cards(view);
  course(view, "Sistemas de Informação");
  generate(view);
  expect(cards(view)).not.toEqual(cc);
  expect(cards(view)).toContain("Programação web");
  course(view, "Ciência da Computação");
  expect(cards(view)).toEqual(cc);
  course(view, "Sistemas de Informação");
  view.unmount();
  view = render(<Planner />);
  expect(cards(view)).toContain("Programação web");
});

it("mantém o que foi salvo antes dos dados por curso", () => {
  localStorage.setItem(
    "campus-demo-planner-v2-Sistemas de Informação",
    JSON.stringify({ periods, teachers: initial }),
  );
  const view = render(<Planner />);
  course(view, "Sistemas de Informação");
  expect(view.getByText(/dados salvos da versão anterior/)).toBeTruthy();
  generate(view);
  expect(cards(view)).toContain("Algoritmos");
});

it("restaurar o exemplo pede confirmação", () => {
  const view = render(<Planner />);
  generate(view);
  vi.stubGlobal("confirm", () => false);
  fireEvent.click(view.getByText("Restaurar exemplo"));
  expect(cards(view)).toHaveLength(6);
  vi.stubGlobal("confirm", () => true);
  fireEvent.click(view.getByText("Restaurar exemplo"));
  expect(cards(view)).toHaveLength(0);
});

it("move uma aula à mão e guarda a troca", () => {
  let view = render(<Planner />);
  generate(view);
  const where = () =>
    [...view.container.querySelectorAll("td")].findIndex((td) =>
      td.querySelector(".lecture-card b")?.textContent?.includes("Cálculo"),
    );
  const before = where();
  fireEvent.click(view.getByLabelText("Mover Cálculo I"));
  fireEvent.click(view.container.querySelector(".target.blocked")!);
  expect(view.container.querySelector(".moving li")).toBeTruthy();
  fireEvent.click(view.container.querySelector(".target.move")!);
  expect(where()).not.toBe(before);
  expect(view.getByText(/ajustada à mão/)).toBeTruthy();
  const after = where();
  view.unmount();
  view = render(<Planner />);
  expect(where()).toBe(after);
});

it("grade recebida por link não apaga a guardada", async () => {
  let url = "";
  vi.stubGlobal("navigator", {
    clipboard: { writeText: async (t: string) => void (url = t) },
  });
  let view = render(<Planner />);
  generate(view);
  fireEvent.click(view.getByText("Copiar link"));
  await view.findByText("Link copiado");
  view.unmount();
  localStorage.clear();
  localStorage.setItem("outra", "1");
  history.replaceState(null, "", url.slice(url.indexOf("#")));
  view = render(<Planner />);
  expect(view.getByText(/ainda não guardada/)).toBeTruthy();
  expect(cards(view)).toHaveLength(6);
  expect(localStorage.length).toBe(1);
  fireEvent.click(view.getByText("Guardar neste navegador"));
  expect(cards(view)).toHaveLength(6);
  expect(localStorage.length).toBeGreaterThan(1);
  expect(location.hash).toBe("");
});

it("plurais, nome de cada caixa e favicon", () => {
  const view = render(<Planner />);
  fireEvent.click(view.getByText("Análise"));
  expect(view.container.textContent).toContain("1 bloco de janela docente");
  expect(view.getByLabelText("Concluída: Algoritmos")).toBeTruthy();
  for (const box of view.getAllByRole("checkbox").slice(0, 6))
    fireEvent.click(box);
  expect(view.getByText("1 semestre restante")).toBeTruthy();
  expect(html).toContain('rel="icon"');
});
