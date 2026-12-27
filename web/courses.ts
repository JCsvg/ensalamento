import {
  initial,
  rooms,
  section,
  subjects,
  extra,
  type Room,
  type Subject,
  type Teacher,
} from "./schedule";

export type Book = {
  subjects: Subject[];
  extra: Subject;
  teachers: Teacher[];
  rooms: Room[];
};
export const courses = ["Ciência da Computação", "Sistemas de Informação"];

// Turmas, docentes e salas abaixo são fictícios.
export const books: Record<"cc" | "si", Book> = {
  cc: { subjects, extra, teachers: initial, rooms },
  si: {
    subjects: [
      section("Programação web", 101, 30, 1, true),
      section("Fundamentos de SI", 101, 36, 1),
      section("Matemática discreta", 101, 28, 1),
      section("Modelagem de processos", 140, 27, 3),
      section("Gestão de projetos", 140, 33, 3),
      section("Análise de dados", 140, 24, 3, true),
    ],
    extra: section("Interação humano-computador", 120, 18, 2, true),
    teachers: [
      {
        name: "Marina Duarte",
        choices: [
          "Programação web",
          "Interação humano-computador",
          "Análise de dados",
        ],
        available: [4, 5, 10, 16, 22, 28],
        approved: true,
        limit: 3,
      },
      {
        name: "Rafael Nunes",
        choices: ["Matemática discreta", "Fundamentos de SI"],
        available: [4, 5, 11, 17, 23],
        approved: true,
        limit: 2,
      },
      {
        name: "Joana Reis",
        choices: ["Modelagem de processos", "Gestão de projetos"],
        available: [10, 16, 17, 22, 29],
        approved: true,
        limit: 2,
      },
      {
        name: "Paulo Mendes",
        choices: ["Análise de dados", "Gestão de projetos", "Programação web"],
        available: [5, 11, 23, 28, 29],
        approved: true,
        limit: 2,
      },
    ],
    rooms: [
      { code: "C-101", capacity: 36, lab: false },
      { code: "C-102", capacity: 40, lab: false },
      { code: "L-201", capacity: 32, lab: true },
    ],
  },
};
export const courseBook = (course: string) =>
  course === courses[1] ? "si" : "cc";
