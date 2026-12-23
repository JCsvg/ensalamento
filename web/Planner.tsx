import { ThemeButton } from "./ThemeButton";
import { Analysis } from "./Analysis";
import { useState } from "react";
import {
  initial,
  days,
  periods as defaults,
  subjects,
  plan,
  extra,
  rooms,
  type Room,
  type Teacher,
} from "./schedule";
import "./planner.css";
import { BlocksEditor } from "./BlocksEditor";
import { RoomsEditor, LessonsEditor, type Rules } from "./RoomsEditor";
import { parseBlock, remap, remapSlots } from "./blocks";
const courses = ["Ciência da Computação", "Sistemas de Informação"];
export function Planner() {
  const [course, choose] = useState(courses[0]);
  return <Course key={course} course={course} choose={choose} />;
}
function Course({
  course,
  choose,
}: {
  course: string;
  choose: (s: string) => void;
}) {
  const [include, toggle] = useState(false);
  const storage = "campus-demo-planner-v2-" + course;
  const [config, setConfig] = useState<{
    periods: string[];
    teachers: Teacher[];
    places?: Room[];
    rules?: Rules;
  }>(
    () =>
      JSON.parse(localStorage.getItem(storage) || "null") ?? {
        periods: defaults,
        teachers: initial,
      },
  );
  const { periods, teachers, places = rooms, rules = {} } = config;
  const configured = [...subjects, extra].map((s) => ({
    ...s,
    lessons: rules[s.name] ?? s.lessons,
  }));
  const additional = configured[subjects.length];
  const offered = include ? configured : configured.slice(0, -1);

  const lengths = Array.from(
    new Set(periods.map((p) => parseBlock(p).minutes)),
  );
  function update(teachers: Teacher[], nextPeriods = periods) {
    const available = places.map((room) =>
      room.available
        ? {
            ...room,
            available: remapSlots(room.available, periods, nextPeriods),
          }
        : room,
    );
    store({ ...config, teachers, periods: nextPeriods, places: available });
  }
  function store(next: typeof config) {
    localStorage.setItem(storage, JSON.stringify(next));
    setConfig(next);
    show(undefined);
  }
  const [index, select] = useState(0);
  const [result, show] = useState<ReturnType<typeof plan>>();

  const [view, setView] = useState("Grade");
  const teacher = teachers[index];
  function save(changes: Partial<Teacher>) {
    const next = teachers.map((t, i) =>
      i === index ? { ...t, approved: false, ...changes } : t,
    );

    update(next);
  }
  function move(i: number, step: number) {
    const choices = [...teacher.choices];
    choices.splice(i + step, 0, ...choices.splice(i, 1));
    save({ choices });
  }
  function generate(withExtra = include) {
    toggle(withExtra);
    show(
      plan(
        teachers,
        withExtra ? configured : configured.slice(0, -1),
        places,
        periods.length,
        additional,
      ),
    );
    setView("Grade");
  }
  const approved = teachers.filter((t) => t.approved).length;
  return (
    <div className="planner">
      <header>
        <div className="brand">
          Campus <span>Planejamento acadêmico</span>
        </div>
        <nav>
          {["Grade", "Docentes", "Coordenação", "Análise"].map((v) => (
            <button
              key={v}
              className={view === v ? "active" : ""}
              onClick={() => setView(v)}
            >
              {v}
            </button>
          ))}
        </nav>
        <ThemeButton />
        <small>Simulação local</small>
        <select
          aria-label="Curso"
          value={course}
          onChange={(e) => choose(e.target.value)}
        >
          {courses.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {import.meta.env.MODE !== "demo" && <a href="./">Voltar ao Campus</a>}
      </header>
      <div className="planning">
        <div className="bar">
          <div>
            <small>
              {offered.reduce((n, s) => n + s.lessons.length, 0)} aulas semanais
              · {places.filter((r) => r.enabled !== false).length} salas ativas
            </small>
            <h1>
              {view === "Grade"
                ? "Grade semanal"
                : view === "Docentes"
                  ? "Preferências docentes"
                  : view === "Análise"
                    ? "Análise acadêmica"
                    : "Coordenação do curso"}
            </h1>
          </div>
          <button className="primary" onClick={() => generate()}>
            Gerar grade
          </button>
        </div>
        <p>
          {approved} de {teachers.length} docentes aprovados ·{" "}
          {subjects.length + Number(include)} turmas · {periods.length}{" "}
          {periods.length === 1 ? "bloco" : "blocos"}{" "}
          {lengths.length === 1
            ? "de " + lengths[0] + " min"
            : "com durações variadas"}
        </p>
        {view === "Análise" ? (
          <Analysis
            course={course}
            catalog={configured}
            teachers={teachers}
            places={places}
            periods={periods}
            offered={offered}
          />
        ) : view === "Docentes" ? (
          <>
            <div className="bar">
              <select
                aria-label="Docente"
                value={index}
                onChange={(e) => select(+e.target.value)}
              >
                {teachers.map((t, i) => (
                  <option key={t.name} value={i}>
                    {t.name}
                  </option>
                ))}
              </select>
              <label>
                Limite semanal{" "}
                <select
                  value={teacher.limit}
                  onChange={(e) => save({ limit: +e.target.value })}
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <strong>
                {teacher.approved ? "Aprovado" : "Pendente de aprovação"}
              </strong>
            </div>
            <h2>Disciplinas por prioridade</h2>
            <div className="choices">
              {teacher.choices.map((name, i) => (
                <div className="choice" key={name}>
                  {i + 1}. {name}
                  <button
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                    aria-label={"Subir " + name}
                  >
                    ↑
                  </button>
                  <button
                    disabled={i === teacher.choices.length - 1}
                    onClick={() => move(i, 1)}
                    aria-label={"Descer " + name}
                  >
                    ↓
                  </button>
                  <button
                    onClick={() =>
                      save({
                        choices: teacher.choices.filter((c) => c !== name),
                      })
                    }
                    aria-label={"Remover " + name}
                  >
                    ×
                  </button>
                </div>
              ))}
              <select
                aria-label="Adicionar disciplina"
                value=""
                onChange={(e) =>
                  save({ choices: [...teacher.choices, e.target.value] })
                }
              >
                <option value="" disabled>
                  Adicionar disciplina
                </option>
                {[...subjects, extra]
                  .filter((s) => !teacher.choices.includes(s.name))
                  .map((s) => (
                    <option key={s.name}>{s.name}</option>
                  ))}
              </select>
            </div>
            <h2>Disponibilidade</h2>
            <p>
              Selecione os horários livres. Cada alteração volta para aprovação
              da coordenação.
            </p>
          </>
        ) : view === "Coordenação" ? (
          <>
            <BlocksEditor
              current={periods}
              apply={(next) => update(remap(teachers, periods, next), next)}
            />
            <RoomsEditor
              places={places}
              periods={periods}
              save={(rooms) => store({ ...config, places: rooms })}
            />
            <LessonsEditor
              places={places}
              offered={configured}
              save={(name, lessons) =>
                store({ ...config, rules: { ...rules, [name]: lessons } })
              }
            />
            <h2>Disponibilidade docente</h2>
            {teachers.map((t, i) => (
              <div className="teacher" key={t.name}>
                <div>
                  <b>{t.name}</b>
                  <p>{t.choices.join(" › ") || "Sem disciplinas"}</p>
                  <small>
                    {t.available.length} horários livres · Limite de {t.limit}{" "}
                    blocos
                  </small>
                </div>
                <button
                  onClick={() => {
                    select(i);
                    setView("Docentes");
                  }}
                >
                  Conferir horários
                </button>
                <button
                  disabled={!t.available.length || !t.choices.length}
                  className={t.approved ? "" : "primary"}
                  onClick={() => {
                    const next = teachers.map((v) =>
                      v === t ? { ...v, approved: !v.approved } : v,
                    );

                    update(next);
                  }}
                >
                  {t.approved ? "Retirar aprovação" : "Aprovar " + t.name}
                </button>
              </div>
            ))}
          </>
        ) : result ? (
          <div role="status">
            <strong>
              {result.total} turmas alocadas · {result.assignments.length} aulas
              ·{" "}
              {
                result.assignments.filter((a) => a.rank === 0 && a.lesson === 0)
                  .length
              }{" "}
              primeiras escolhas
            </strong>
            {result.limited && (
              <p>
                Busca limitada a 30 mil tentativas. Pode haver outra combinação.
              </p>
            )}
            {result.pending.map((item) => (
              <p key={item.name}>
                {item.name} · {item.reason}
              </p>
            ))}
          </div>
        ) : (
          <p>
            Confira as preferências em Docentes e aprove os envios em
            Coordenação. A grade considera os alunos matriculados e a capacidade
            das salas.
          </p>
        )}
        {view !== "Coordenação" && view !== "Análise" && (
          <div className="scroll-grid">
            <table>
              <thead>
                <tr>
                  <th>Horário</th>
                  {days.map((d) => (
                    <th key={d}>{d}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {periods.map((p, j) => (
                  <tr key={p}>
                    <th>{p}</th>
                    {days.map((d, i) => {
                      const slot = i * periods.length + j;
                      const active = teacher.available.includes(slot);
                      return (
                        <td key={d}>
                          {view === "Docentes" ? (
                            <button
                              aria-label={d + " " + p}
                              aria-pressed={active}
                              onClick={() =>
                                save({
                                  available: active
                                    ? teacher.available.filter(
                                        (s) => s !== slot,
                                      )
                                    : [...teacher.available, slot],
                                })
                              }
                            >
                              {active ? "Livre" : "Indisponível"}
                            </button>
                          ) : (
                            result?.assignments
                              .filter((a) => a.slot === slot)
                              .map((a) => (
                                <div
                                  key={a.subject.name}
                                  className={
                                    "lecture-card s" + a.subject.semester
                                  }
                                >
                                  <b>{a.subject.name}</b>
                                  {a.subject.lessons.length > 1 && (
                                    <small>
                                      Aula {a.lesson + 1} de{" "}
                                      {a.subject.lessons.length}
                                    </small>
                                  )}
                                  <small>
                                    {a.teacher.name} · {a.room.code}
                                    {a.room.lab ? " · Lab" : ""}
                                  </small>
                                  <small>
                                    {a.subject.students.length}/
                                    {a.room.capacity} lugares ·{" "}
                                    {a.subject.semester}º sem.
                                  </small>
                                </div>
                              ))
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {view === "Grade" && result?.suggestion && (
          <div className="teacher">
            <div>
              <b>Oferta adicional possível · {extra.name}</b>
              <p>
                {extra.students.length} interessados ·{" "}
                {result.suggestion.teacher.name}
                {result.suggestions.map((a) => (
                  <span key={a.lesson} style={{ display: "block" }}>
                    {a.room.code} · {days[Math.floor(a.slot / periods.length)]}{" "}
                    {periods[a.slot % periods.length]}
                  </span>
                ))}
              </p>
            </div>
            <button onClick={() => generate(true)}>Incluir e recalcular</button>
          </div>
        )}
        {include && (
          <button onClick={() => generate(false)}>
            Remover oferta adicional
          </button>
        )}
        <div className="bar">
          <button
            onClick={() => {
              localStorage.removeItem(storage);
              localStorage.removeItem("campus:progress:" + course);
              setConfig({ periods: defaults, teachers: initial });
              setView("Grade");
              show(undefined);
              toggle(false);
              select(0);
            }}
          >
            Restaurar exemplo
          </button>
        </div>
      </div>
    </div>
  );
}
