import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { KIND_LABEL, subjectTone } from "../core/subjects";
import type { Subject, TaskKind } from "../core/types";

export function SubjectBadge({ subject }: { subject: Subject }) {
  return <span className={"badge " + subjectTone(subject)}>{subject}</span>;
}

export function KindBadge({ kind }: { kind: TaskKind }) {
  return <span className="badge">{KIND_LABEL[kind]}</span>;
}

export function DifficultyDots({ d }: { d: number }) {
  return (
    <span className="dots" title={"难度 " + d + "/5"}>
      {"●".repeat(d)}
      <i>{"●".repeat(5 - d)}</i>
    </span>
  );
}

/**
 * Number input that lets the field be empty while typing. Committing happens on
 * blur or Enter, so a half-typed value never overwrites the task.
 */
export function NumberField(props: {
  value: number;
  min?: number;
  max?: number;
  onCommit: (v: number) => void;
  ariaLabel?: string;
}) {
  const { value, min = 1, max = 600, onCommit } = props;
  const [text, setText] = useState(String(value));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setText(String(value));
  }, [value, editing]);

  const commit = () => {
    setEditing(false);
    const n = Math.round(Number(text));
    if (text.trim() === "" || !Number.isFinite(n)) {
      setText(String(value));
      return;
    }
    const v = Math.min(max, Math.max(min, n));
    setText(String(v));
    if (v !== value) onCommit(v);
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={props.ariaLabel}
      value={text}
      onFocus={() => setEditing(true)}
      onChange={(e) => setText(e.target.value.replace(/[^0-9]/g, ""))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

export function Stat({ k, v, good, sub }: { k: string; v: ReactNode; good?: boolean; sub?: ReactNode }) {
  return (
    <div className={"stat" + (good ? " stat-good" : "")}>
      <div className="k">{k}</div>
      <div className="v">
        {v}
        {sub ? <small> {sub}</small> : null}
      </div>
    </div>
  );
}

export function Progress({ value, over }: { value: number; over?: boolean }) {
  return (
    <div className={"progress" + (over ? " over" : "")}>
      <i style={{ width: Math.max(0, Math.min(1, value)) * 100 + "%" }} />
    </div>
  );
}

export function Section({ title, sub, children, id }: { title: string; sub?: string; children: ReactNode; id?: string }) {
  return (
    <section className="card" id={id}>
      <h2>
        {title}
        {sub ? <span className="sub">{sub}</span> : null}
      </h2>
      {children}
    </section>
  );
}
