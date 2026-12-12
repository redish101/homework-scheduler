import { useState } from "react";
import { fmtClock, fmtShort, fmtTime } from "../core/format";
import { attentionLabel, modelFor, recover } from "../core/model";
import { taskMap } from "../core/session";
import type { SessionApi } from "../app/useSession";
import { DifficultyDots, Progress, SubjectBadge } from "./common";
import { ReviewCard } from "./ReviewCard";
import type { TaskKind } from "../core/types";
import { KIND_LABEL } from "../core/subjects";

export function FocusScreen({ api, onSummary }: { api: SessionApi; onSummary: () => void }) {
  const s = api.state;
  const [rating, setRating] = useState(false);
  if (!s) return null;
  const plan = s.plan;
  const tasks = taskMap(s.tasks);
  const step = plan?.steps[0];
  const current = s.currentTaskId ? tasks.get(s.currentTaskId) : undefined;

  if (!plan || !step) {
    return (
      <>
        <section className="card">
          <h2>执行</h2>
          <p className="muted">计划已结束。最后一项的用时已经记下来了。</p>
          <button className="btn btn-primary" onClick={onSummary}>
            查看总结
          </button>
        </section>
        {s.review ? <ReviewCard api={api} /> : null}
      </>
    );
  }

  const onBreak = api.breakRemainingMs > 0;
  const elapsedMin = api.elapsedMs / 60000;
  const planned = step.kind === "work" ? step.minutes : 0;
  const over = planned > 0 && elapsedMin > planned * 1.1;
  const aNow = step.kind === "work" ? Math.max(0.4, step.aStart - (step.aStart - step.aEnd) * Math.min(1, elapsedMin / Math.max(1, planned))) : step.aStart;
  const remaining = s.planIds.map((id) => tasks.get(id)).filter((t): t is NonNullable<typeof t> => !!t);
  const done = s.results.filter((r) => !r.skipped).length;

  return (
    <>
      {onBreak ? (
        <section className="card">
          <h2>休息中</h2>
          <div className="timer">{fmtClock(api.breakRemainingMs)}</div>
          <p className="muted small">
            建议离座活动并减少屏幕使用。休息结束后注意力约恢复至{" "}
            {recover(s.aNow, s.breakLength, modelFor(s.settings)).toFixed(2)} 左右。
          </p>
          {current ? <p className="small">休息结束后继续「{current.title}」，计时已暂停。</p> : null}
          <div className="steps-actions">
            <button className="btn btn-primary" onClick={() => void api.endBreak(true)}>
              提前结束休息
            </button>
            <button className="btn btn-ghost" onClick={api.skipBreak}>
              跳过休息
            </button>
          </div>
        </section>
      ) : current && step.kind === "work" ? (
        <section className="card">
          <h2>
            现在做<span className="sub">第 {done + 1} / {done + remaining.length} 项</span>
          </h2>
          <div className="now-subject">
            <SubjectBadge subject={current.subject} />
            <span className="badge">{KIND_LABEL[current.kind as TaskKind]}</span>
            <DifficultyDots d={current.difficulty} />
            <span className="badge">{current.priority === 1 ? "必做" : current.priority === 2 ? "应做" : "可选"}</span>
          </div>
          <h3 className="now-title">{current.title}</h3>
          <div className={"timer" + (over ? " over" : "")}>
            {fmtClock(api.elapsedMs)}
            <small>/ 计划 {Math.round(planned)} 分</small>
          </div>
          <Progress value={elapsedMin / Math.max(1, planned)} over={over} />
          <p className="small muted" style={{ marginTop: 8 }}>
            {over
              ? "已超出预计 " + Math.round(elapsedMin - planned) + " 分钟。完成本项后将按实际用时重算后续安排。"
              : "剩余约 " + Math.max(0, Math.round(planned - elapsedMin)) + " 分钟；" + (s.paused ? "已暂停。" : "页面切换不影响计时。")}
          </p>

          <div className="gauge" style={{ marginTop: 14 }}>
            <span className="tiny muted" style={{ width: 52 }}>注意力</span>
            <div className={"gauge" + (aNow < 0.5 ? " crit" : aNow < 0.62 ? " low" : "")} style={{ flex: 1 }}>
              <div className="track">
                <i style={{ width: Math.max(0, Math.min(1, (aNow - 0.4) / 0.6)) * 100 + "%" }} />
              </div>
            </div>
            <span className="mono small" style={{ width: 96, textAlign: "right" }}>
              {aNow.toFixed(2)} · {attentionLabel(aNow)}
            </span>
          </div>

          <div className="steps-actions now-actions">
            <button
              className="btn btn-primary btn-lg"
              disabled={api.busy}
              onClick={() => (s.settings.focusFeedback ? setRating(true) : void api.completeTask())}
            >
              完成这项
            </button>
            <button className="btn" disabled={api.busy} onClick={() => void api.skipTask()}>
              跳过
            </button>
            <button className="btn" onClick={api.togglePause}>
              {s.paused ? "继续" : "暂停"}
            </button>
            <button className="btn btn-ghost" onClick={() => api.startBreak(15)} title="中途休息，计时会暂停">
              我要休息
            </button>
          </div>
          <p className="tiny muted" style={{ marginTop: 12, marginBottom: 0 }}>
            进度已自动保存在本机，可随时关闭页面，重新打开后继续计时。
          </p>
        </section>
      ) : step.kind === "break" ? (
        <section className="card">
          <h2>需要休息</h2>
          <p className="small muted" style={{ marginTop: 0 }}>
            注意力已降至 {step.aStart.toFixed(2)}，继续工作会拉长后续各项用时。按计划休息 {step.minutes} 分钟，
            注意力能回到 {step.aEnd.toFixed(2)}。
          </p>
          <div className="steps-actions">
            <button className="btn btn-primary btn-lg" onClick={() => api.startBreak(step.minutes)}>
              开始休息 {step.minutes} 分钟
            </button>
            <button className="btn" onClick={api.skipBreak}>
              跳过休息
            </button>
          </div>
        </section>
      ) : (
        <section className="card">
          <h2>下一步</h2>
          {(() => {
            const nextTask = s.planIds[0] ? tasks.get(s.planIds[0]) : undefined;
            if (!nextTask) return null;
            return (
              <>
                <div className="now-subject">
                  <SubjectBadge subject={nextTask.subject} />
                  <DifficultyDots d={nextTask.difficulty} />
                </div>
                <h3 className="now-title">{nextTask.title}</h3>
                <p className="small muted">计划 {Math.round(step.minutes)} 分钟。</p>
              </>
            );
          })()}
          <button className="btn btn-primary btn-lg" onClick={api.startNext}>
            开始
          </button>
        </section>
      )}

      <section className="card">
        <h2>
          剩下的<span className="sub">按新计划排序</span>
        </h2>
        <ul className="tasklist">
          {(() => {
            let idx = 0;
            return plan.steps.map((st, i) => {
              if (st.kind === "break") {
                return (
                  <li key={"b" + i} className="brk">
                    <span className="n">·</span>
                    <span className="t muted">休息 {Math.round(st.minutes)} 分钟</span>
                    <span className="m">注意力 {st.aStart.toFixed(2)} → {st.aEnd.toFixed(2)}</span>
                  </li>
                );
              }
              idx += 1;
              const t = tasks.get(s.planIds[idx - 1]);
              if (!t) return null;
              const isNow = t.id === s.currentTaskId;
              const left = Math.max(0, st.minutes - (isNow ? elapsedMin : 0));
              return (
                <li key={"w" + i} className={isNow ? "next" : undefined}>
                  <span className="n">{idx}</span>
                  <span className="t">
                    <SubjectBadge subject={t.subject} /> {t.title}
                  </span>
                  <span className="m">
                    {isNow ? "剩 " : ""}
                    {Math.round(left)} 分
                  </span>
                </li>
              );
            });
          })()}
          {remaining.length === 0 ? <li className="muted">没有剩余任务。</li> : null}
        </ul>
        {s.results.length > 0 ? (
          <p className="tiny muted" style={{ marginTop: 10 }}>
            已完成 {done} 项{s.results.some((r) => r.skipped) ? "，跳过 " + s.results.filter((r) => r.skipped).length + " 项" : ""}
            ，按当前计划预计 {plan ? fmtTime(plan.finishAt) : "—"} 结束。
          </p>
        ) : null}
      </section>

      {rating && current ? (
        <div className="overlay">
          <div className="dialog" role="dialog" aria-modal="true" aria-label="完成自评">
            <h2>本项专注程度</h2>
            <p className="small muted" style={{ marginTop: 0 }}>
              本项用时 {fmtShort(Math.max(0.5, elapsedMin))}，计划 {Math.round(planned)} 分钟。1 表示难以集中，5 表示完全投入。
            </p>
            <div className="rating-row">
              {[1, 2, 3, 4, 5].map((f) => (
                <button
                  key={f}
                  className="btn btn-lg"
                  aria-label={"专注度 " + f + " 分"}
                  onClick={() => {
                    setRating(false);
                    void api.completeTask(f);
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="actions">
              <button
                className="btn btn-ghost"
                onClick={() => {
                  setRating(false);
                  void api.completeTask();
                }}
              >
                跳过自评
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {s.review ? <ReviewCard api={api} /> : null}
    </>
  );
}
