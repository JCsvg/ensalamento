import { useState } from "react";
import {
  days,
  plan,
  type Assignment,
  type Room,
  type Teacher,
  type Subject,
} from "./schedule";
import { forecast, prerequisites, quality, blockers } from "./analysis";
export function Analysis({
  teachers,
  offered,
  places,
  periods,
  catalog,
  course,
  current,
}: {
  teachers: Teacher[];
  offered: Subject[];
  places: Room[];
  periods: string[];
  catalog: Subject[];
  course: string;
  current?: Assignment[];
}) {
  const [failure, change] = useState("");
  const [where, room] = useState(places[0]?.code);
  const key = "campus:progress:" + course;
  const [done, mark] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem(key) || "[]"),
  );
  const [limit, pace] = useState(3);
  const [focus, select] = useState(catalog[0].name);
  const forecasted = forecast(catalog, done, limit);
  const faculty = teachers.filter((t) => "t" + t.name !== failure);
  const available = places.filter((r) => "r" + r.code !== failure);
  const generated = plan(teachers, offered, places, periods.length);
  // Com grade na tela (gerada ou ajustada à mão), é ela a referência.
  const original = current
    ? {
        ...generated,
        assignments: current,
        total: new Set(current.map((a) => a.subject)).size,
        pending: generated.pending.filter(
          (p) => !current.some((a) => a.subject.name === p.name),
        ),
      }
    : generated;
  const revised = failure
    ? plan(faculty, offered, available, periods.length)
    : original;
  const desc = (a?: Assignment) =>
    a
      ? [
          days[Math.floor(a.slot / periods.length)],
          periods[a.slot % periods.length],
          a.room.code,
          a.teacher.name,
        ].join(" · ")
      : "Pendente";
  const count = (n: number, one: string, many: string) =>
    n + " " + (n === 1 ? one : many);
  const summary = (p: typeof original) => {
    const { usage, gaps, first } = quality(p.assignments, periods.length);
    return [
      count(p.total, "turma", "turmas"),
      count(first, "primeira escolha", "primeiras escolhas"),
      usage + "% dos assentos ocupados",
      count(gaps, "bloco de janela docente", "blocos de janela docente"),
    ].join(" · ");
  };
  return (
    <section className="insights">
      <h2>Comparar grades</h2>
      <label>
        Indisponibilidade temporária{" "}
        <select value={failure} onChange={(e) => change(e.target.value)}>
          <option value="">Nenhuma</option>
          {places.map((r) => (
            <option key={r.code} value={"r" + r.code}>
              Fechar {r.code}
            </option>
          ))}
          {teachers.map((t) => (
            <option key={t.name} value={"t" + t.name}>
              Ausência de {t.name}
            </option>
          ))}
        </select>
      </label>
      <p>
        A comparação preserva a configuração do curso. As janelas contam blocos
        vagos entre aulas do mesmo docente no dia.
      </p>
      <div className="compare">
        <div>
          <b>Grade atual</b>
          <p>{summary(original)}</p>
        </div>
        <div>
          <b>Após o recálculo</b>
          <p>{summary(revised)}</p>
        </div>
      </div>
      {(original.limited || revised.limited) && (
        <p>A busca atingiu o limite de tentativas.</p>
      )}
      {offered.map((s) =>
        s.lessons.map((_, i) => {
          const line = (p: typeof original) =>
            desc(p.assignments.find((a) => a.subject === s && a.lesson === i));
          const left = line(original),
            right = line(revised);
          return (
            <div
              key={s.name + i}
              className={"diff " + (left === right ? "" : "changed")}
            >
              <b>
                {s.name} · {i + 1}
              </b>
              <span>{left}</span>
              <span>{right}</span>
            </div>
          );
        }),
      )}
      {revised.pending.map((m) => (
        <div key={m.name}>
          <h3>{m.name}</h3>
          <p>{m.reason}</p>
          {blockers(
            offered.find((s) => s.name === m.name)!,
            faculty,
            available,
            revised.assignments,
            periods,
          ).map((v) => (
            <p key={v}>{v}</p>
          ))}
        </div>
      ))}
      <h2>Mapa esquemático do campus</h2>
      <div className="campus-map">
        {places.map((r) => (
          <button
            key={r.code}
            aria-pressed={where === r.code}
            onClick={() => room(r.code)}
          >
            {r.lab ? "Laboratório" : "Sala"} {r.code}
            <br />
            {r.capacity} lugares ·{" "}
            {r.enabled === false || "r" + r.code === failure
              ? "Fechada"
              : count(
                  revised.assignments.filter((a) => a.room.code === r.code)
                    .length,
                  "aula",
                  "aulas",
                )}
          </button>
        ))}
      </div>
      {revised.assignments
        .filter((a) => a.room.code === where)
        .map((a) => (
          <p key={a.slot}>
            {a.subject.name} · {desc(a)}
          </p>
        ))}
      <h2>Pré-requisitos e previsão de conclusão</h2>
      <p>
        Marque as disciplinas concluídas. Projeção da matriz de exemplo com
        oferta em todos os períodos e aprovação na primeira tentativa.
      </p>
      <div className="compare">
        {[1, 2, 3].map((i) => (
          <div key={i}>
            <b>{i}º semestre</b>
            {catalog
              .filter((s) => s.semester === i)
              .map((s) => (
                <div key={s.name}>
                  <label>
                    <input
                      type="checkbox"
                      aria-label={"Concluída: " + s.name}
                      checked={done.includes(s.name)}
                      onChange={() => {
                        const next = done.includes(s.name)
                          ? done.filter((d) => d !== s.name)
                          : [...done, s.name];
                        mark(next);
                        localStorage.setItem(key, JSON.stringify(next));
                      }}
                    />{" "}
                    Concluída
                  </label>
                  <button
                    aria-pressed={focus === s.name}
                    onClick={() => select(s.name)}
                  >
                    {s.name}
                  </button>
                </div>
              ))}
          </div>
        ))}
      </div>
      <p>
        {(prerequisites[focus] || ["Início"]).join(", ")} → <b>{focus}</b> →{" "}
        {catalog
          .filter((s) => prerequisites[s.name]?.includes(focus))
          .map((s) => s.name)
          .join(", ") || "Fim da sequência"}
      </p>
      <label>
        Disciplinas por semestre{" "}
        <select value={limit} onChange={(e) => pace(+e.target.value)}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
      </label>
      <h3>
        {count(
          forecasted.terms.length,
          "semestre restante",
          "semestres restantes",
        )}
      </h3>
      {forecasted.terms.map((t, i) => (
        <p key={i}>
          Período {i + 1} · {t.join(", ")}
        </p>
      ))}
    </section>
  );
}
