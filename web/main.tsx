import { ThemeButton } from "./ThemeButton";
import { Planner } from "./Planner";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClientProvider,
  useQuery,
  keepPreviousData,
} from "@tanstack/react-query";
import { DateTime, Settings } from "luxon";
import { api, cache, type Data } from "./api";
import { Grade, zone, local, type Entry } from "./Grade";
import "./style.css";
Settings.defaultLocale = "pt-BR";
const now = DateTime.now().setZone(zone);
type Room = {
  id: number;
  building: string;
  code: string;
  capacity: number;
  resources: string[];
  kind: string;
};
type Form = {
  title: string;
  path: string;
  fields: string;
  method?: string;
  values?: Data;
};
const labels: Record<string, string> = {
  name: "Nome",
  email: "E-mail",
  password: "Senha",
  current: "Senha atual",
  role: "Perfil",
  active: "Ativo",
  code: "Código",
  building_id: "Bloco",
  department_id: "Departamento",
  teacher_id: "Professor",
  term_id: "Período",
  section_id: "Turma",
  course_id: "Disciplina",
  room_id: "Sala",
  occupancy_id: "Aula",
  kind: "Tipo",
  capacity: "Capacidade",
  resources: "Recursos (separe por vírgula)",
  seats: "Vagas",
  starts: "Início",
  ends: "Fim",
  day: "Data",
  weekday: "Dia (1 a 6)",
  description: "Descrição",
  label: "Título ou justificativa",
  hours: "Carga horária",
  starts_at: "Início",
  ends_at: "Fim",
  reason: "Motivo",
  scope: "Alcance",
  override_reason: "Motivo da exceção",
};
const crud: Record<string, [string, string]> = {
  Disciplinas: ["courses", "department_id code name hours"],
  Turmas: [
    "sections",
    "course_id term_id code teacher_id seats kind resources?",
  ],
  Blocos: ["admin/buildings", "name code"],
  Salas: ["admin/rooms", "building_id code capacity kind resources? active"],
  Departamentos: ["admin/departments", "name code"],
  Períodos: ["admin/terms", "name starts ends"],
  Feriados: ["admin/holidays", "term_id day description"],
  Contas: ["admin/users", "name email password? department_id role active"],
};
const choices: Record<string, string[]> = {
  role: ["professor", "coordenacao", "admin"],
  scope: ["one", "future", "all"],
  kind: ["aula", "laboratorio", "auditorio"],
  active: ["true", "false"],
};
function App() {
  const [start, setStart] = useState(now.startOf("week")),
    [id, setId] = useState(1),
    [tab, setTab] = useState("Grade"),
    [form, setForm] = useState<Form>(),
    [message, setMessage] = useState(""),
    [entry, setEntry] = useState<Entry>(),
    [free, setFree] = useState<Room[]>(),
    [history, setHistory] = useState<Data[]>();
  const user = useQuery({ queryKey: ["me"], queryFn: () => api("me") }).data;
  const manager = user && user.role !== "professor";
  const rooms = useQuery({
    queryKey: ["rooms"],
    queryFn: () => api<{ items: Room[] }>("rooms"),
  });
  const suggestions = useQuery({
    queryKey: ["alternatives", entry?.id],
    enabled: Boolean(entry && form?.path.endsWith("/move")),
    queryFn: () =>
      api<{ items: Room[] }>("occupancies/" + entry?.id + "/alternatives"),
  });
  const current = rooms.data?.items.find((r) => r.id === id);
  const schedule = ["Grade", "Agenda"].includes(tab);
  const endpoint = schedule
    ? (tab === "Agenda" ? "me" : "rooms/" + id) +
      "/schedule?week=" +
      start.toFormat("kkkk-'W'WW")
    : (crud[tab]?.[0] ?? (manager ? "requests" : "me/requests"));
  const result = useQuery({
    queryKey: [endpoint],
    queryFn: () => api<{ items: Data[] }>(endpoint),
    placeholderData: schedule ? keepPreviousData : undefined,
  });
  const rows = result.data?.items ?? [];
  function show(
    title: string,
    path: string,
    fields: string,
    values?: Data,
    method = "POST",
  ) {
    setMessage("");
    setForm({ title, path, fields, values, method });
  }
  function search(weekly = false) {
    show(
      "Salas livres",
      weekly ? "availability/weekly" : "availability",
      (weekly ? "term_id weekday starts ends" : "starts_at ends_at") +
        " capacity? kind? resources?",
      {},
      "GET",
    );
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    const values: Data = {};
    for (const [key, value] of new FormData(e.currentTarget)) {
      if (!value) continue;
      values[key] = key.endsWith("_at")
        ? DateTime.fromISO(String(value), { zone }).toISO()
        : key === "resources"
          ? String(value)
              .split(",")
              .map((s) => s.trim())
          : value;
    }
    try {
      if (form.method === "GET") {
        const q = new URLSearchParams();
        for (const [k, v] of Object.entries(values))
          for (const item of Array.isArray(v) ? v : [v])
            q.append(k, String(item));
        setFree((await api<{ items: Room[] }>(form.path + "?" + q)).items);
      } else {
        await api(form.path, form.method, values);
        if (form.path === "auth/logout") {
          cache.clear();
          setTab("Grade");
        }
        await cache.invalidateQueries();
        setEntry(undefined);
        setMessage("Alteração salva.");
      }
      setForm(undefined);
    } catch (err) {
      setMessage(String(err));
    }
  }
  function field(raw: string) {
    const key = raw.replace("?", ""),
      optional = key !== raw;
    const type = key.endsWith("_at")
      ? "datetime-local"
      : key === "day" ||
          (["starts", "ends"].includes(key) && form?.path.includes("terms"))
        ? "date"
        : ["starts", "ends"].includes(key)
          ? "time"
          : ["password", "current"].includes(key)
            ? "password"
            : key.endsWith("_id") ||
                ["capacity", "hours", "weekday", "seats"].includes(key)
              ? "number"
              : "text";
    const props = {
      name: key,
      required: !optional,
      defaultValue: String(
        form?.values?.[key] ?? (key === "room_id" ? id : ""),
      ),
    };
    return (
      <label key={key}>
        {labels[key]}
        {optional ? " (opcional)" : ""}
        {key === "room_id" ? (
          <>
            {form?.path.endsWith("/move") && suggestions.data && (
              <small>
                Livres e compatíveis no horário original:{" "}
                {suggestions.data.items
                  .map((r) => r.building + "-" + r.code)
                  .join(", ") || "nenhuma"}
              </small>
            )}
            <select {...props}>
              {rooms.data?.items.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.building}-{r.code} · {r.capacity} lugares
                </option>
              ))}
            </select>
          </>
        ) : choices[key] ? (
          <select {...props}>
            {optional && <option value="">Todos</option>}
            {choices[key].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        ) : (
          <input type={type} {...props} />
        )}
      </label>
    );
  }
  const title =
    tab === "Grade"
      ? "Sala " + (current ? current.building + "-" + current.code : "")
      : tab;
  return (
    <>
      <header>
        <div className="brand">
          <svg viewBox="0 0 40 40" width="38" aria-hidden="true">
            <path
              fill="currentColor"
              d="M1 12 20 2l19 10v4H1zM4 19h7v13H4zm12 0h8v13h-8zm13 0h7v13h-7zM1 35h38v4H1z"
            />
          </svg>
          Campus <span>Software de Ensalamento</span>
        </div>
        <nav>
          {manager && <a href="?planejar">Simular grade</a>}
          {[
            "Grade",
            ...(user ? ["Agenda", "Pedidos"] : []),
            ...(manager
              ? Object.keys(crud).slice(0, user.role === "admin" ? 8 : 2)
              : []),
          ].map((t) => (
            <button
              key={t}
              className={tab === t ? "active" : ""}
              onClick={() => {
                setTab(t);
                setMessage("");
              }}
            >
              {t}
            </button>
          ))}
        </nav>
        <ThemeButton />
        {user ? (
          <>
            <button
              onClick={() =>
                show(
                  "Trocar senha",
                  "me/password",
                  "current password",
                  {},
                  "PUT",
                )
              }
            >
              {String(user.name)}
            </button>
            <button onClick={() => show("Sair?", "auth/logout", "")}>
              Sair
            </button>
          </>
        ) : (
          <button
            className="primary"
            onClick={() => show("Entrar", "auth/login", "email password")}
          >
            Entrar
          </button>
        )}
      </header>
      <main>
        <aside>
          {current && (
            <div className="sign">
              <span>Bloco {current.building}</span>
              <strong>{current.code}</strong>
              <small>{current.capacity} lugares</small>
              <small>{current.resources.join(" · ")}</small>
            </div>
          )}
          <button className="primary" onClick={() => search()}>
            <svg
              width="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="m15 15 7 7" />
            </svg>
            Salas livres
          </button>
          <h4>Salas do campus</h4>
          {rooms.data?.items.map((r) => (
            <button
              aria-pressed={r.id === id}
              className={r.id === id ? "selected" : ""}
              key={r.id}
              onClick={() => {
                setId(r.id);
                setTab("Grade");
              }}
            >
              <b>
                {r.building}-{r.code}
              </b>
              <small>{r.capacity} lugares</small>
            </button>
          ))}
          {rooms.error?.message}
        </aside>
        <article>
          <div className="bar">
            <div>
              {schedule && (
                <div className="kicker">
                  {title} / Semana {start.weekNumber}
                </div>
              )}
              <h1>{schedule ? start.toFormat("LLLL yyyy") : title}</h1>
            </div>
            {manager && (
              <button
                className="primary"
                onClick={() =>
                  show(
                    "Novo evento",
                    "events",
                    "label teacher_id room_id starts_at ends_at description?",
                  )
                }
              >
                + Evento
              </button>
            )}
            {user?.role === "professor" && (
              <button
                onClick={() =>
                  show(
                    "Solicitar reserva",
                    "requests",
                    "label room_id starts_at ends_at",
                  )
                }
              >
                + Pedido
              </button>
            )}
            {crud[tab] && (
              <button onClick={() => show("Cadastrar", ...crud[tab])}>
                + Cadastrar
              </button>
            )}
          </div>
          {schedule && (
            <div className="bar controls">
              <button
                aria-label="Semana anterior"
                onClick={() => setStart(start.minus({ weeks: 1 }))}
              >
                ‹
              </button>
              <strong>
                {start.toFormat("dd MMM")} a{" "}
                {start.plus({ days: 5 }).toFormat("dd MMM yyyy")}
              </strong>
              <button
                aria-label="Próxima semana"
                onClick={() => setStart(start.plus({ weeks: 1 }))}
              >
                ›
              </button>
              <button onClick={() => setStart(now.startOf("week"))}>
                Hoje
              </button>
              <small className="legend">
                <i /> Aula <i /> Evento
              </small>
              <button onClick={() => print()}>Imprimir</button>
            </div>
          )}
          {!form && message && <p role="status">{message}</p>}
          {result.isPending ? (
            "Carregando…"
          ) : result.error ? (
            result.error.message
          ) : !rows.length ? (
            <p>Nenhum registro neste período.</p>
          ) : schedule ? (
            <Grade start={start} items={rows as Entry[]} open={setEntry} />
          ) : (
            rows.map((r) => (
              <section key={String(r.id)}>
                {Object.entries(r).map(([k, v]) => (
                  <span key={k}>
                    {labels[k] ?? k} ·{" "}
                    {typeof v === "object" ? JSON.stringify(v) : String(v)}{" "}
                  </span>
                ))}
                {crud[tab] ? (
                  <>
                    <button
                      onClick={() =>
                        show(
                          "Editar",
                          crud[tab][0] + "/" + r.id,
                          crud[tab][1],
                          r,
                          "PUT",
                        )
                      }
                    >
                      Editar
                    </button>
                    <button
                      onClick={() =>
                        show(
                          "Excluir registro?",
                          crud[tab][0] + "/" + r.id,
                          "",
                          {},
                          "DELETE",
                        )
                      }
                    >
                      Excluir
                    </button>
                    {tab === "Turmas" && (
                      <button
                        onClick={() =>
                          show(
                            "Horário semanal",
                            "sections/" + r.id + "/slots",
                            "room_id weekday starts ends override_reason?",
                          )
                        }
                      >
                        Adicionar horário
                      </button>
                    )}
                  </>
                ) : (
                  r.status === "pendente" &&
                  (manager ? (
                    <>
                      <button
                        onClick={() =>
                          show("Aprovar?", "requests/" + r.id + "/approve", "")
                        }
                      >
                        Aprovar
                      </button>
                      <button
                        onClick={() =>
                          show(
                            "Recusar",
                            "requests/" + r.id + "/reject",
                            "reason",
                          )
                        }
                      >
                        Recusar
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() =>
                        show("Cancelar?", "requests/" + r.id + "/cancel", "")
                      }
                    >
                      Cancelar
                    </button>
                  ))
                )}
              </section>
            ))
          )}
        </article>
      </main>
      {entry && !form && (
        <dialog open>
          <div className="kicker">
            {entry.slot_id ? "Aula" : "Evento"} /{" "}
            {local(entry.starts_at).toFormat("cccc")}
          </div>
          <h2>{entry.label}</h2>
          <p>
            Sala {entry.room} · {local(entry.starts_at).toFormat("dd/MM HH:mm")}{" "}
            às {local(entry.ends_at).toFormat("HH:mm")}
          </p>
          {manager && (
            <>
              <button
                onClick={() =>
                  show(
                    "Realocar",
                    "occupancies/" + entry.id + "/move",
                    "room_id starts_at? ends_at? scope reason override_reason?",
                  )
                }
              >
                Realocar
              </button>
              <button
                onClick={() =>
                  show(
                    "Cancelar",
                    "occupancies/" + entry.id + "/cancel",
                    "reason",
                  )
                }
              >
                Cancelar aula ou evento
              </button>
              <button
                onClick={async () => {
                  try {
                    setHistory(
                      (
                        await api<{ items: Data[] }>(
                          "occupancies/" + entry.id + "/history",
                        )
                      ).items,
                    );
                  } catch (err) {
                    setMessage(String(err));
                  }
                }}
              >
                Histórico
              </button>
              {history?.map((h) => (
                <p key={String(h.id)}>
                  {String(h.action)} · {String(h.reason ?? "")} ·{" "}
                  {String(h.created_at)}
                </p>
              ))}
            </>
          )}
          {user?.id === entry.teacher_id && (
            <button
              onClick={() =>
                show(
                  "Solicitar mudança",
                  "requests",
                  "occupancy_id room_id starts_at ends_at label",
                  { occupancy_id: entry.id },
                )
              }
            >
              Solicitar mudança
            </button>
          )}
          <button
            onClick={() => {
              setEntry(undefined);
              setHistory(undefined);
            }}
          >
            Fechar
          </button>
        </dialog>
      )}
      {form && (
        <dialog open>
          <form onSubmit={submit}>
            <h2>{form.title}</h2>
            {form.method === "GET" && (
              <button
                type="button"
                onClick={() => search(form.path === "availability")}
              >
                {form.path === "availability"
                  ? "Buscar por semana"
                  : "Buscar por data"}
              </button>
            )}
            {form.fields.split(" ").filter(Boolean).map(field)}
            {message && <p role="alert">{message}</p>}
            <button type="button" onClick={() => setForm(undefined)}>
              Voltar
            </button>
            <button className="primary">Confirmar</button>
          </form>
        </dialog>
      )}
      {free && (
        <dialog open>
          <h2>Salas disponíveis</h2>
          {!free.length && "Nenhuma sala livre"}
          {free.map((r) => (
            <button
              key={r.id}
              onClick={() => {
                setId(r.id);
                setFree(undefined);
                setTab("Grade");
              }}
            >
              {r.building}-{r.code} · {r.capacity} lugares
            </button>
          ))}
          <button onClick={() => setFree(undefined)}>Fechar</button>
        </dialog>
      )}
    </>
  );
}
createRoot(document.querySelector("#root")!).render(
  <QueryClientProvider client={cache}>
    {import.meta.env.MODE === "demo" ||
    new URLSearchParams(location.search).has("planejar") ? (
      <Planner />
    ) : (
      <App />
    )}
  </QueryClientProvider>,
);
