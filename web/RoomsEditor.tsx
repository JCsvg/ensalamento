import { useState } from "react";
import { days, type Room, type Subject, type Requirement } from "./schedule";
export function RoomsEditor({
  places,
  periods,
  save,
}: {
  places: Room[];
  periods: string[];
  save: (r: Room[]) => void;
}) {
  const [error, tell] = useState("");
  const [selected, choose] = useState(places[0]?.code);
  const room = places.find((r) => r.code === selected);
  const slots = Array.from(
    { length: days.length * periods.length },
    (_, i) => i,
  );
  const allowed = room?.available ?? slots;
  function patch(changes: Partial<Room>) {
    save(places.map((r) => (r === room ? { ...r, ...changes } : r)));
  }
  return (
    <details className="blocks rooms">
      <summary>
        Salas disponíveis · {places.filter((r) => r.enabled !== false).length}{" "}
        de {places.length} ativas
      </summary>
      <form
        className="block-row"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const code = String(data.get("code")).trim().toUpperCase();
          if (!code || places.some((r) => r.code.toUpperCase() === code))
            return tell("Informe um código de sala único.");
          save([
            ...places,
            {
              code,
              capacity: Number(data.get("seats")),
              lab: data.get("kind") === "lab",
            },
          ]);
          choose(code);
          tell("");
          e.currentTarget.reset();
        }}
      >
        <label>
          Código{" "}
          <input name="code" required maxLength={32} placeholder="L-102" />
        </label>
        <label>
          Lugares{" "}
          <input
            name="seats"
            required
            type="number"
            min={1}
            max={10000}
            defaultValue={30}
          />
        </label>
        <select name="kind" aria-label="Tipo da nova sala">
          <option value="classroom">Sala comum</option>
          <option value="lab">Laboratório</option>
        </select>
        <button className="primary">Adicionar sala</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {room && (
        <>
          <div className="block-row">
            <select
              aria-label="Sala disponível"
              value={room.code}
              onChange={(e) => choose(e.target.value)}
            >
              {places.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} · {r.capacity} lugares
                  {r.enabled === false ? " (inativa)" : ""}
                </option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={room.enabled !== false}
                onChange={(e) => patch({ enabled: e.target.checked })}
              />{" "}
              Usar na grade
            </label>
            <label>
              <input
                type="checkbox"
                checked={room.lab}
                onChange={(e) => patch({ lab: e.target.checked })}
              />{" "}
              Laboratório
            </label>
            <label>
              Capacidade{" "}
              <input
                type="number"
                min={1}
                max={10000}
                key={room.code}
                defaultValue={room.capacity}
                onBlur={(e) => {
                  if (e.target.value && e.target.validity.valid)
                    patch({ capacity: Number(e.target.value) });
                  else e.target.value = String(room.capacity);
                }}
              />
            </label>
          </div>
          <div className="choices">
            <b>
              {allowed.length} de {slots.length} horários livres
            </b>
            <button onClick={() => patch({ available: undefined })}>
              Liberar todos
            </button>
            <button onClick={() => patch({ available: [] })}>
              Bloquear todos
            </button>
          </div>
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
                      const slot = i * periods.length + j,
                        free = allowed.includes(slot);
                      return (
                        <td key={d}>
                          <button
                            disabled={room.enabled === false}
                            aria-label={room.code + " " + d + " " + p}
                            aria-pressed={free}
                            onClick={() =>
                              patch({
                                available: free
                                  ? allowed.filter((s) => s !== slot)
                                  : [...allowed, slot],
                              })
                            }
                          >
                            {free ? "Livre" : "Bloqueado"}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </details>
  );
}
export type Rules = Record<string, Requirement[]>;
export function LessonsEditor({
  offered,
  places,
  save,
}: {
  offered: Subject[];
  places: Room[];
  save: (name: string, lessons: Requirement[]) => void;
}) {
  const [index, choose] = useState(0);
  const subject = offered[index];
  const lessons = subject.lessons;
  function apply(rules: Requirement[]) {
    save(subject.name, rules);
  }
  return (
    <details className="blocks rooms">
      <summary>Aulas e restrições de sala</summary>
      <div className="block-row">
        <select
          aria-label="Disciplina"
          value={index}
          onChange={(e) => choose(+e.target.value)}
        >
          {offered.map((s, i) => (
            <option key={s.name} value={i}>
              {s.name} · {s.lessons.length}{" "}
              {s.lessons.length === 1 ? "aula" : "aulas"}
            </option>
          ))}
        </select>
        <span>{subject.students.length} alunos</span>
        <button
          onClick={() =>
            apply([
              ...lessons,
              lessons.every((l) => l === "lab") ? "lab" : "any",
            ])
          }
        >
          Adicionar aula semanal
        </button>
        <button onClick={() => apply(lessons.map(() => "lab"))}>
          Todas no laboratório
        </button>
      </div>
      {lessons.map((value, i) => (
        <div className="block-row" key={i}>
          <label>
            Aula {i + 1}{" "}
            <select
              aria-label={"Aula " + (i + 1)}
              value={value}
              onChange={(e) =>
                apply(
                  lessons.map((r, j) =>
                    j === i ? (e.target.value as Requirement) : r,
                  ),
                )
              }
            >
              <option value="any">Qualquer sala compatível</option>
              <option value="classroom">Somente sala comum</option>
              <option value="lab">Somente laboratório</option>
              <optgroup label="Sala específica">
                {places.map((r) => (
                  <option key={r.code} value={"room:" + r.code}>
                    {r.code} · {r.lab ? "Laboratório" : "Sala"} · {r.capacity}{" "}
                    lugares{r.enabled === false ? " (inativa)" : ""}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <button
            disabled={lessons.length === 1}
            onClick={() => apply(lessons.filter((_, j) => i !== j))}
            aria-label={"Remover aula " + (i + 1)}
          >
            Remover
          </button>
        </div>
      ))}
      <p>
        O mesmo docente assume todos os encontros. A turma só entra na grade se
        houver espaço para todas as aulas.
      </p>
    </details>
  );
}
