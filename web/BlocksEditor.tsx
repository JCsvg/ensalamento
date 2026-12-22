import { useState } from "react";
import { clock, formatBlocks, parseBlock } from "./blocks";
import { periods } from "./schedule";
export function BlocksEditor({
  current,
  apply,
}: {
  current: string[];
  apply: (next: string[]) => void;
}) {
  const [draft, set] = useState(() => current.map(parseBlock));
  const [message, tell] = useState("");
  const [duration, change] = useState(100);
  function add() {
    const last = draft.at(-1);
    let start = "";
    if (last?.start) {
      const [h, m] = last.start.split(":").map(Number);
      const time = h * 60 + m + last.minutes + 20;
      if (time < 1440) start = clock(time);
    }
    set([...draft, { start, minutes: duration }]);
  }
  return (
    <details className="blocks">
      <summary>Configurar blocos do curso</summary>
      <p>
        Horários alterados perdem a disponibilidade anterior. Depois de salvar
        mudanças, revise os envios dos docentes.
      </p>
      <div className="choices">
        <label>
          Duração em minutos{" "}
          <input
            type="number"
            min="1"
            value={duration || ""}
            onChange={(e) => change(+e.target.value)}
          />
        </label>
        <button
          onClick={() => set(draft.map((b) => ({ ...b, minutes: duration })))}
        >
          Aplicar a todos
        </button>
        <button onClick={() => set(periods.map(parseBlock))}>
          Usar padrão
        </button>
      </div>
      {draft.map((b, i) => (
        <div className="block-row" key={i}>
          <strong>{i + 1}</strong>
          <label>
            Início{" "}
            <input
              aria-label={"Início do bloco " + (i + 1)}
              type="time"
              value={b.start}
              onChange={(e) =>
                set(
                  draft.map((v, j) =>
                    i === j ? { ...v, start: e.target.value } : v,
                  ),
                )
              }
            />
          </label>
          <label>
            Minutos{" "}
            <input
              aria-label={"Minutos do bloco " + (i + 1)}
              type="number"
              min="1"
              value={b.minutes || ""}
              onChange={(e) =>
                set(
                  draft.map((v, j) =>
                    i === j ? { ...v, minutes: +e.target.value } : v,
                  ),
                )
              }
            />
          </label>
          <span>
            {b.start && b.minutes > 0
              ? "Fim às " +
                clock(
                  Number(b.start.slice(0, 2)) * 60 +
                    Number(b.start.slice(3)) +
                    b.minutes,
                )
              : ""}
          </span>
          <button
            disabled={draft.length === 1}
            onClick={() => set(draft.filter((_, j) => i !== j))}
            aria-label={"Excluir bloco " + (i + 1)}
          >
            Excluir
          </button>
        </div>
      ))}
      <div className="choices">
        <button onClick={add}>Adicionar bloco</button>
        <button
          className="primary"
          onClick={() => {
            try {
              apply(formatBlocks(draft));
              tell("Blocos salvos.");
            } catch (e) {
              tell((e as Error).message);
            }
          }}
        >
          Salvar blocos
        </button>
      </div>
      <p role="status">{message}</p>
    </details>
  );
}
