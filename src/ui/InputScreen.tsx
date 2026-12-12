import { useEffect, useMemo, useState } from "react";
import { fmtMinutes } from "../core/format";
import { newTaskId, sampleTasks } from "../core/sample";
import { defaultSettings } from "../core/session";
import { KIND_LABEL, SUBJECTS } from "../core/subjects";
import type { Settings, Subject, Task, TaskKind } from "../core/types";
import { DifficultyDots, NumberField } from "./common";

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
      setError("请至少添加一项作业。");
      return;
    }
    if (bad) {
      setError("存在内容为空或预计用时无效的条目，请补全后再生成。");
      return;
    }
    setError(null);
    onStart(tasks, settings);
  };

  return (
    <>
      <section className="card">
        <h2>
          作业清单<span className="sub">按平时的估时填写；实际用时用于校准后续估时</span>
        </h2>
        <div className="table-wrap task-list">
          <table className="task-table">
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
                  <td data-label="科目" className="cell-subject">
                    <select value={t.subject} onChange={(e) => patch(t.id, { subject: e.target.value as Subject })}>
                      {SUBJECTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td data-label="内容" className="cell-title">
                    <input
                      type="text"
                      value={t.title}
                      placeholder="例如：导数专题 12 题"
                      onChange={(e) => patch(t.id, { title: e.target.value })}
                    />
                  </td>
                  <td data-label="预计分钟" className="cell-minutes">
                    <NumberField
                      value={t.minutes}
                      min={1}
                      max={600}
                      ariaLabel="预计分钟"
                      onCommit={(v) => patch(t.id, { minutes: v })}
                    />
                  </td>
                  <td data-label="难度" className="cell-diff">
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
                  <td data-label="类型" className="cell-kind">
                    <select value={t.kind} onChange={(e) => patch(t.id, { kind: e.target.value as TaskKind })}>
                      {(Object.keys(KIND_LABEL) as TaskKind[]).map((k) => (
                        <option key={k} value={k}>
                          {KIND_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td data-label="优先级" className="cell-prio">
                    <select
                      value={t.priority}
                      onChange={(e) => patch(t.id, { priority: Number(e.target.value) as Task["priority"] })}
                    >
                      <option value={1}>必做</option>
                      <option value={2}>应做</option>
                      <option value={3}>可选</option>
                    </select>
                  </td>
                  <td data-label="" className="cell-del">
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
          {tasks.length > 16 ? <span className="badge warn">超过 16 项，仅提供近似最优解</span> : null}
        </div>
      </section>

      <section className="card">
        <h2>状态设置</h2>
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
            <div className="hint">超过该时长后，效率衰减加快。</div>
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
              <div className="hint">上午与傍晚默认较高，深夜较低；开始后按实际用时修正。</div>
            )}
          </div>

          <div className="field">
            <label>期望结束时间（可选）</label>
            <input
              type="time"
              value={settings.endAt}
              onChange={(e) => setSettings({ ...settings, endAt: e.target.value })}
            />
            <div className="hint">仅用于提示是否来得及，不影响最优顺序。</div>
          </div>

          <div className="field">
            <label>完成后自评专注度</label>
            <select
              value={settings.focusFeedback ? "1" : "0"}
              onChange={(e) => setSettings({ ...settings, focusFeedback: e.target.value === "1" })}
            >
              <option value="1">需要（1–5 分级）</option>
              <option value="0">不需要，仅计时</option>
            </select>
          </div>

          <div className="field">
            <label>难题优先</label>
            <select
              value={settings.protectHard === false ? "0" : "1"}
              onChange={(e) => setSettings({ ...settings, protectHard: e.target.value === "1" })}
            >
              <option value="1">难度 4–5 的作业只在注意力 ≥ 0.6 时开始</option>
              <option value="0">不限制，完全按用时最短排</option>
            </select>
            <div className="hint">数学、物理这类作业在疲劳时明显更慢也更容易出错，开启后算法会先插入休息再开始。</div>
          </div>

          <div className="field">
            <label>重要任务前置</label>
            <select
              value={String(settings.emphasis ?? 1)}
              onChange={(e) => setSettings({ ...settings, emphasis: Number(e.target.value) as 0 | 1 | 2 })}
            >
              <option value="1">标准：重要且困难的作业整体前移</option>
              <option value="2">强：尽量在前半程完成重要作业</option>
              <option value="0">关闭：只求总用时最短</option>
            </select>
            <div className="hint">「必做」和难度高的作业晚完成会按权重折算成额外分钟，算法据此把它们往前排；休息与机械性作业的注意力模型不变。</div>
          </div>
        </div>

        <details style={{ marginTop: 16 }}>
          <summary>高级设置：切换损耗权重</summary>
          <div className="settings-grid">
            <div className="field">
              <label>同科连续（分钟）</label>
              <input
                type="range"
                min={0}
                max={12}
                step={1}
                value={settings.weights.interference}
                onChange={(e) => setSettings({ ...settings, weights: { ...settings.weights, interference: Number(e.target.value) } })}
              />
              <div className="hint">当前 {settings.weights.interference} 分钟：同一科目连续进行时计入的额外损耗。</div>
            </div>
            <div className="field">
              <label>难题相接（分钟）</label>
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={settings.weights.whiplash}
                onChange={(e) => setSettings({ ...settings, weights: { ...settings.weights, whiplash: Number(e.target.value) } })}
              />
              <div className="hint">当前 {settings.weights.whiplash} 分钟：两道高难度任务相接的额外损耗。</div>
            </div>
            <div className="field">
              <label>机械作业补偿（分钟）</label>
              <input
                type="range"
                min={0}
                max={8}
                step={1}
                value={settings.weights.mechanicalBonus}
                onChange={(e) => setSettings({ ...settings, weights: { ...settings.weights, mechanicalBonus: Number(e.target.value) } })}
              />
              <div className="hint">当前 {settings.weights.mechanicalBonus} 分钟：抄写、默写类任务可抵消的损耗。</div>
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
          {tasks.length <= 12 ? "精确求解，并给出最优性证明。" : tasks.length <= 16 ? "先尝试精确求解；超时则提供近似最优解与差距上界。" : "规模较大，使用启发式搜索，并给出差距上界。"}
        </span>
      </div>

      <section className="card" style={{ marginTop: 24 }}>
        <h2>这个计划是怎么算的</h2>
        <p className="small muted">
          所有时间先换算成同一个单位：<b>等效分钟</b>。做作业的真实时长 = 估时 ÷ 当时的效率，效率随注意力下降；
          注意力在难题、长题上衰减更快，休息可以恢复；相似科目或两道高难度任务相接会计入切换损耗，机械性作业可抵消部分损耗。
          难度还决定「注意力有多要紧」：同样是注意力偏低，数学、物理会明显变慢，也更容易出错返工，抄写默写则几乎不受影响。
          因此「总用时最短」即「作业 + 切换损耗 + 休息」之和最小，也就是实际坐在桌前的时间。
        </p>
        <p className="small muted">
          顺序用 A* 搜索 + 支配剪枝精确求解（默认 12 项内），并和暴力枚举对拍验证；规模太大时退回局部搜索，同时给出
          「与理论下界的差距」，不会假装最优。开启「难题优先」时，难度 4–5 的作业只允许在注意力 ≥ 0.6 时开始，
          证明的最优性也在这个约束下成立。每完成一项，程序用你的实际用时反推注意力和估时偏差，再以当前状态重排剩下的部分。
        </p>
        <p className="tiny muted">
          难度标记 <DifficultyDots d={4} /> 中实心点越多表示越吃力；类型影响效率衰减速度，也影响可抵消的损耗。
        </p>
      </section>
    </>
  );
}
