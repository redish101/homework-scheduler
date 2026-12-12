import { useEffect, useMemo, useState } from "react";
import { fmtMinutes } from "../core/format";
import { newTaskId, sampleTasks } from "../core/sample";
import { defaultSettings } from "../core/session";
import { KIND_LABEL, SUBJECTS } from "../core/subjects";
import type { Settings, Subject, Task, TaskKind } from "../core/types";
import { DifficultyDots } from "./common";

const DRAFT_KEY = "hw-scheduler/v1/draft";

interface Draft {
  tasks: Task[];
  settings: Settings;
}

function loadDraft(): Draft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    if (!d || !Array.isArray(d.tasks) || !d.settings) return null;
    return d;
  } catch {
    return null;
  }
}

function blankTask(): Task {
  return {
    id: newTaskId(),
    subject: "数学",
    title: "",
    minutes: 30,
    difficulty: 3,
    kind: "thinking",
    priority: 2,
  };
}

export function InputScreen({ onStart, busy }: { onStart: (tasks: Task[], settings: Settings) => void; busy: boolean }) {
  const draft = useMemo(loadDraft, []);
  const [tasks, setTasks] = useState<Task[]>(() => (draft && draft.tasks.length ? draft.tasks : [blankTask()]));
  const [settings, setSettings] = useState<Settings>(() => (draft ? draft.settings : defaultSettings()));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ tasks, settings }));
    } catch {
      /* ignore */
    }
  }, [tasks, settings]);

  const total = tasks.reduce((acc, t) => acc + (Number.isFinite(t.minutes) ? t.minutes : 0), 0);

  const patch = (id: string, p: Partial<Task>) => setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...p } : t)));

  const start = () => {
    const bad = tasks.find((t) => !t.title.trim() || !(t.minutes > 0));
    if (tasks.length === 0) {
      setError("先加至少一项作业。");
      return;
    }
    if (bad) {
      setError("有一项作业缺内容或缺预计用时，补一下再开始。");
      return;
    }
    setError(null);
    onStart(tasks, settings);
  };

  return (
    <>
      <section className="card">
        <h2>
          作业清单<span className="sub">按你平时的估时填，算法会按你实际的速度自动校准</span>
        </h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 84 }}>科目</th>
                <th>内容</th>
                <th style={{ width: 92 }}>预计</th>
                <th style={{ width: 96 }}>难度</th>
                <th style={{ width: 96 }}>类型</th>
                <th style={{ width: 84 }}>优先级</th>
                <th style={{ width: 44 }} />
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td>
                    <select value={t.subject} onChange={(e) => patch(t.id, { subject: e.target.value as Subject })}>
                      {SUBJECTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      type="text"
                      value={t.title}
                      placeholder="例如：导数专题 12 题"
                      onChange={(e) => patch(t.id, { title: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min={1}
                      max={600}
                      value={t.minutes}
                      onChange={(e) => patch(t.id, { minutes: Math.max(1, Math.round(Number(e.target.value) || 0)) })}
                    />
                  </td>
                  <td>
                    <select
                      value={t.difficulty}
                      onChange={(e) => patch(t.id, { difficulty: Number(e.target.value) as Task["difficulty"] })}
                    >
                      {[1, 2, 3, 4, 5].map((d) => (
                        <option key={d} value={d}>
                          {d} · {["很轻松", "轻松", "一般", "吃力", "很吃力"][d - 1]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select value={t.kind} onChange={(e) => patch(t.id, { kind: e.target.value as TaskKind })}>
                      {(Object.keys(KIND_LABEL) as TaskKind[]).map((k) => (
                        <option key={k} value={k}>
                          {KIND_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      value={t.priority}
                      onChange={(e) => patch(t.id, { priority: Number(e.target.value) as Task["priority"] })}
                    >
                      <option value={1}>必做</option>
                      <option value={2}>应做</option>
                      <option value={3}>可选</option>
                    </select>
                  </td>
                  <td>
                    <button
                      className="btn btn-ghost btn-sm"
                      title="删除"
                      onClick={() => setTasks((prev) => prev.filter((x) => x.id !== t.id))}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2} className="muted">
                  共 {tasks.length} 项
                </td>
                <td colSpan={3} className="num total">
                  合计 {fmtMinutes(total)}
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="steps-actions">
          <button className="btn" onClick={() => setTasks((prev) => [...prev, blankTask()])}>
            + 添加一项
          </button>
          <button className="btn" onClick={() => setTasks(sampleTasks())}>
            载入示例
          </button>
          <button className="btn btn-ghost" onClick={() => setTasks([])}>
            清空
          </button>
          <span className="spacer" />
          {tasks.length > 16 ? <span className="badge warn">超过 16 项，只给近似最优</span> : null}
        </div>
      </section>

      <section className="card">
        <h2>你的状态</h2>
        <div className="settings-grid">
          <div className="field">
            <label>最长连续专注</label>
            <select
              value={settings.maxContinuous}
              onChange={(e) => setSettings({ ...settings, maxContinuous: Number(e.target.value) })}
            >
              {[30, 45, 60, 90].map((m) => (
                <option key={m} value={m}>
                  {m} 分钟
                </option>
              ))}
            </select>
            <div className="hint">超过这个长度，注意力下降会明显加快。</div>
          </div>

          <div className="field">
            <label>现在的注意力</label>
            <select
              value={settings.initialAttentionMode}
              onChange={(e) =>
                setSettings({ ...settings, initialAttentionMode: e.target.value as Settings["initialAttentionMode"] })
              }
            >
              <option value="auto">按时间自动估计</option>
              <option value="manual">我自己调</option>
            </select>
            {settings.initialAttentionMode === "manual" ? (
              <div className="row" style={{ marginTop: 6 }}>
                <input
                  type="range"
                  min={0.4}
                  max={1}
                  step={0.05}
                  value={settings.initialAttention}
                  onChange={(e) => setSettings({ ...settings, initialAttention: Number(e.target.value) })}
                  style={{ flex: 1 }}
                />
                <span className="mono small">{settings.initialAttention.toFixed(2)}</span>
              </div>
            ) : (
              <div className="hint">早上和傍晚默认更高，深夜更低；开始后也会按你的实际速度修正。</div>
            )}
          </div>

          <div className="field">
            <label>希望几点前结束（可选）</label>
            <input
              type="time"
              value={settings.endAt}
              onChange={(e) => setSettings({ ...settings, endAt: e.target.value })}
            />
            <div className="hint">只用来提醒是否来得及，不会改变最优顺序。</div>
          </div>

          <div className="field">
            <label>完成一项后自评专注度</label>
            <select
              value={settings.focusFeedback ? "1" : "0"}
              onChange={(e) => setSettings({ ...settings, focusFeedback: e.target.value === "1" })}
            >
              <option value="1">要，1–5 打个分</option>
              <option value="0">不用，只看计时</option>
            </select>
          </div>
        </div>

        <details style={{ marginTop: 16 }}>
          <summary>高级：干扰权重</summary>
          <div className="settings-grid">
            <div className="field">
              <label>同科连续做（分钟）</label>
              <input
                type="range"
                min={0}
                max={12}
                step={1}
                value={settings.weights.interference}
                onChange={(e) => setSettings({ ...settings, weights: { ...settings.weights, interference: Number(e.target.value) } })}
              />
              <div className="hint">当前 {settings.weights.interference} 分钟：连着做同一科，专注会打折。</div>
            </div>
            <div className="field">
              <label>难题连击（分钟）</label>
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={settings.weights.whiplash}
                onChange={(e) => setSettings({ ...settings, weights: { ...settings.weights, whiplash: Number(e.target.value) } })}
              />
              <div className="hint">当前 {settings.weights.whiplash} 分钟：连续两道难题的额外损耗。</div>
            </div>
            <div className="field">
              <label>机械作业回血（分钟）</label>
              <input
                type="range"
                min={0}
                max={8}
                step={1}
                value={settings.weights.mechanicalBonus}
                onChange={(e) => setSettings({ ...settings, weights: { ...settings.weights, mechanicalBonus: Number(e.target.value) } })}
              />
              <div className="hint">当前 {settings.weights.mechanicalBonus} 分钟：抄写、默写这类可以当半休息。</div>
            </div>
          </div>
        </details>
      </section>

      {error ? <div className="error">{error}</div> : null}

      <div className="row">
        <button className="btn btn-primary btn-lg" onClick={start} disabled={busy}>
          {busy ? "计算中…" : "生成最优计划"}
        </button>
        <span className="muted small">
          {tasks.length <= 12 ? "会精确求解并给出最优性证明。" : tasks.length <= 16 ? "会先试精确求解，超时则给近似最优和差距上界。" : "规模较大，使用启发式搜索，并给出差距上界。"}
        </span>
      </div>

      <section className="card" style={{ marginTop: 24 }}>
        <h2>这个计划是怎么算的</h2>
        <p className="small muted">
          所有时间先换算成同一个单位：<b>等效分钟</b>。做作业的真实时长 = 估时 ÷ 当时的效率，效率随注意力下降；
          注意力做难题、长题掉得快，休息能恢复；两科相似或两道难题相接要额外扣时间，机械性作业能回一点血。
          于是「总用时最短」就是「作业 + 干扰损耗 + 休息」三者之和最小 —— 这也是你实际坐在桌前的时间。
        </p>
        <p className="small muted">
          顺序用 A* 搜索 + 支配剪枝精确求解（默认 12 项内），并和暴力枚举对拍验证；规模太大时退回局部搜索，同时给出
          「与理论下界的差距」，不会假装最优。每完成一项，程序用你的实际用时反推注意力和估时偏差，再以当前状态重排剩下的部分。
        </p>
        <p className="tiny muted">
          难度标记 <DifficultyDots d={4} /> 里实心点越多越吃力；类型决定注意力掉多快，也决定能不能当「回血」的活干。
        </p>
      </section>
    </>
  );
}
