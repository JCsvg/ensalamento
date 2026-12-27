import { ThemeButton } from "./ThemeButton";
import { Analysis } from "./Analysis";
import { useEffect, useState } from "react";
import {
  days,
  fits,
  periods as defaults,
  plan,
  type Assignment,
  type Room,
  type Teacher,
} from "./schedule";
import { books, courseBook, courses } from "./courses";
import { apply, options, type Option } from "./moves";
import {
  fromLink,
  pack,
  toLink,
  unpack,
  type Config,
  type Shared,
} from "./saved";
import "./planner.css";
import { BlocksEditor } from "./BlocksEditor";
import { RoomsEditor, LessonsEditor } from "./RoomsEditor";
import { parseBlock, remap, remapSlots } from "./blocks";
const count = (n: number, one: string, many: string) =>
  n + " " + (n === 1 ? one : many);
const COURSE = "campus-demo-course";
const storageFor = (course: string) => "campus-demo-planner-v2-" + course;
const read = () => fromLink(location.hash, courses);

export function Planner() {
  const [link, setLink] = useState(read);
  const [course, setCourse] = useState(() => {
    const last = localStorage.getItem(COURSE);
    return link?.course ?? (courses.includes(last!) ? last! : courses[0]);
  });
  useEffect(() => {
    const changed = () => {
      const next = read();
      setLink(next);
      if (next) setCourse(next.course);
    };
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  function leave() {
    history.replaceState(null, "", location.pathname + location.search);
    setLink(undefined);
  }
  return (
    <Course
      key={course + (link ? location.hash : "")}
      course={course}
      choose={(next) => {
        localStorage.setItem(COURSE, next);
        leave();
        setCourse(next);
      }}
      link={link}
      leave={leave}
    />
  );
}
/* Configuração guardada antes de existirem dados por curso segue com os antigos. */
function load(course: string): Config {
  const saved = JSON.parse(localStorage.getItem(storageFor(course)) || "null");
  if (saved) return { catalog: "cc", ...saved };
  const catalog = courseBook(course);
  return { catalog, periods: defaults, teachers: books[catalog].teachers };
}
function Course({
  course,
  choose,
  link,
  leave,
}: {
  course: string;
  choose: (s: string) => void;
  link?: Shared;
  leave: () => void;
}) {
  const storage = storageFor(course);
  const [config, setConfig] = useState(() => link?.config ?? load(course));
  const [include, toggle] = useState(!!config.grade?.include);
  const book = books[config.catalog ?? "cc"];
  const { periods, teachers, places = book.rooms, rules = {} } = config;
  const configured = [...book.subjects, book.extra].map((s) => ({
    ...s,
    lessons: rules[s.name] ?? s.lessons,
  }));
  const additional = configured[book.subjects.length];
  const offered = include ? configured : configured.slice(0, -1);

  const lengths = Array.from(
    new Set(periods.map((p) => parseBlock(p).minutes)),
  );
  // Grade recebida por link só é guardada quando a pessoa pede.
  function persist(next: Config) {
    if (!link) localStorage.setItem(storage, JSON.stringify(next));
    setConfig(next);
  }
  function store(next: Config) {
    if (
      config.grade?.moved &&
      !confirm(
        "Mudar a configuração apaga a grade e as trocas feitas à mão. Continuar?",
      )
    )
      return false;
    persist({ ...next, grade: undefined });
    setMoving(undefined);
    return true;
  }
  function update(teachers: Teacher[], nextPeriods = periods) {
    const available = places.map((room) =>
      room.available
        ? {
            ...room,
            available: remapSlots(room.available, periods, nextPeriods),
          }
        : room,
    );
    return store({
      ...config,
      teachers,
      periods: nextPeriods,
      places: available,
    });
  }
  const [index, select] = useState(0);
  const [view, setView] = useState("Grade");
  const [moving, setMoving] = useState<{ s: string; l: number }>();
  const [only, restrict] = useState("");
  const [why, explain] = useState<string[]>([]);
  const [copied, tell] = useState(false);
  const teacher = teachers[index];

  // A grade guardada é remontada a cada desenho; o resto vem do gerador.
  const current =
    config.grade && unpack(config.grade.at, offered, teachers, places);
  const result = current && assemble(current);
  function assemble(rows: Assignment[]) {
    const base = plan(teachers, offered, places, periods.length, additional);
    const offer = base.suggestions;
    const free =
      offer.length > 0 &&
      offer.every((a) => fits(a, rows)) &&
      rows.filter((a) => a.teacher === offer[0].teacher).length +
        offer.length <=
        offer[0].teacher.limit;
    return {
      assignments: rows,
      total: new Set(rows.map((a) => a.subject)).size,
      pending: base.pending.filter(
        (p) => !rows.some((a) => a.subject.name === p.name),
      ),
      limited: base.limited,
      suggestions: free ? offer : [],
      suggestion: free ? offer[0] : undefined,
    };
  }
  const chosen =
    moving &&
    result?.assignments.find(
      (a) => a.subject.name === moving.s && a.lesson === moving.l,
    );
  const targets =
    chosen &&
    options(
      result!.assignments,
      chosen,
      places,
      days.length * periods.length,
      only || undefined,
    );
  function pick(a?: Assignment) {
    setMoving(a && { s: a.subject.name, l: a.lesson });
    restrict("");
    explain([]);
  }
  function choice(option: Option) {
    if (option.kind === "blocked") return explain(option.reasons);
    persist({
      ...config,
      grade: {
        include,
        moved: true,
        at: pack(apply(result!.assignments, chosen!, option)),
      },
    });
    pick();
  }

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
    if (
      config.grade?.moved &&
      !confirm("Gerar de novo apaga as trocas feitas à mão. Continuar?")
    )
      return;
    toggle(withExtra);
    const next = plan(
      teachers,
      withExtra ? configured : configured.slice(0, -1),
      places,
      periods.length,
      additional,
    );
    persist({
      ...config,
      grade: { include: withExtra, moved: false, at: pack(next.assignments) },
    });
    pick();
    setView("Grade");
  }
  async function share() {
    const url = location.href.split("#")[0] + toLink({ course, config });
    try {
      await navigator.clipboard.writeText(url);
      tell(true);
      setTimeout(() => tell(false), 2500);
    } catch {
      prompt("Copie o link da grade", url);
    }
  }
  function keep() {
    if (
      localStorage.getItem(storage) &&
      !confirm("Substituir o que está guardado neste curso?")
    )
      return;
    localStorage.setItem(storage, JSON.stringify(config));
    localStorage.setItem("campus-demo-course", course);
    leave();
  }
  function restore() {
    if (
      !confirm("Restaurar o exemplo? As alterações deste curso serão apagadas.")
    )
      return;
    localStorage.removeItem(storage);
    localStorage.removeItem("campus:progress:" + course);
    setConfig(load(course));
    setView("Grade");
    pick();
    toggle(false);
    select(0);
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
        <small>Simulação local · dados fictícios</small>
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
        <p className="print-only">
          Campus · {course} · dados fictícios de exemplo
        </p>
        {link && (
          <div className="notice">
            <span>Grade recebida por link, ainda não guardada.</span>
            <button className="primary" onClick={keep}>
              Guardar neste navegador
            </button>
            <button onClick={leave}>Voltar à minha</button>
          </div>
        )}
        {course === courses[1] && config.catalog !== "si" && !link && (
          <p className="notice">
            Há dados salvos da versão anterior. Use Restaurar exemplo para ver
            os de Sistemas de Informação.
          </p>
        )}
        <div className="bar">
          <div>
            <small>
              {count(
                offered.reduce((n, s) => n + s.lessons.length, 0),
                "aula semanal",
                "aulas semanais",
              )}{" "}
              ·{" "}
              {count(
                places.filter((r) => r.enabled !== false).length,
                "sala ativa",
                "salas ativas",
              )}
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
          {count(offered.length, "turma", "turmas")} ·{" "}
          {count(periods.length, "bloco", "blocos")}{" "}
          {lengths.length === 1
            ? "de " + lengths[0] + " min"
            : "com durações variadas"}
        </p>
        {view === "Análise" ? (
          <Analysis
            course={course}
            catalog={configured}
            current={result?.assignments}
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
                {configured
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
                    {count(
                      t.available.length,
                      "horário livre",
                      "horários livres",
                    )}{" "}
                    · Limite de {count(t.limit, "bloco", "blocos")}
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
              {count(result.total, "turma alocada", "turmas alocadas")} ·{" "}
              {count(result.assignments.length, "aula", "aulas")} ·{" "}
              {count(
                result.assignments.filter((a) => a.rank === 0 && a.lesson === 0)
                  .length,
                "primeira escolha",
                "primeiras escolhas",
              )}
              {config.grade?.moved && " · ajustada à mão"}
            </strong>{" "}
            <button className="share" onClick={share}>
              {copied ? "Link copiado" : "Copiar link"}
            </button>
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
        {view === "Grade" && chosen && (
          <div className="moving" role="status">
            <span>
              Movendo <b>{chosen.subject.name}</b> ({chosen.teacher.name},{" "}
              {chosen.room.code}). Escolha um horário.
            </span>
            <label>
              Sala{" "}
              <select
                value={only}
                onChange={(e) => {
                  restrict(e.target.value);
                  explain([]);
                }}
              >
                <option value="">Melhor disponível</option>
                {places.map((r) => (
                  <option key={r.code}>{r.code}</option>
                ))}
              </select>
            </label>
            <button onClick={() => pick()}>Cancelar</button>
            {why.length > 0 && (
              <ul>
                {why.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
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
                                    "lecture-card s" +
                                    a.subject.semester +
                                    (a === chosen ? " chosen" : "")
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
                                  <button
                                    className="pick"
                                    aria-pressed={a === chosen}
                                    aria-label={"Mover " + a.subject.name}
                                    onClick={() =>
                                      pick(a === chosen ? undefined : a)
                                    }
                                  >
                                    {a === chosen ? "Cancelar" : "Mover"}
                                  </button>
                                </div>
                              ))
                          )}
                          {view === "Grade" && targets && (
                            <Target
                              option={targets[slot]}
                              label={d + " " + p}
                              choose={choice}
                            />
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
              <b>Oferta adicional possível · {additional.name}</b>
              <p>
                {additional.students.length} interessados ·{" "}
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
          {!link && <button onClick={restore}>Restaurar exemplo</button>}
        </div>
      </div>
    </div>
  );
}
function Target({
  option,
  label,
  choose,
}: {
  option: Option;
  label: string;
  choose: (o: Option) => void;
}) {
  if (option.kind === "here") return null;
  const text =
    option.kind === "move"
      ? "Mover para cá · " + option.room.code
      : option.kind === "swap"
        ? "Trocar com " + option.other.subject.name
        : "Bloqueado";
  return (
    <button
      className={"target " + option.kind}
      aria-label={text + ", " + label}
      title={option.kind === "blocked" ? option.reasons.join(" ") : undefined}
      onClick={() => choose(option)}
    >
      {text}
    </button>
  );
}
