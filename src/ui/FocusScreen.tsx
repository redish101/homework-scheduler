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
            站起来走走，别刷短视频。休息结束后注意力大约回到{" "}
            {recover(s.aNow, s.breakLength, modelFor(s.settings)).toFixed(2)} 左右。
          </p>
          {current ? <p className="small">休息完继续做「{current.title}」，计时已暂停。</p> : null}
          <div className="steps-actions">
            <button className="btn" onClick={() => void api.endBreak(true)}>
              提前结束休息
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
              ? "已经超出预计 " + Math.round(elapsedMin - planned) + " 分钟。做完这项会按实际速度重排后面的安排。"
              : "还剩约 " + Math.max(0, Math.round(planned - elapsedMin)) + " 分钟；" + (s.paused ? "已暂停。" : "切换页面会自动暂停计时。")}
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

          <div className="steps-actions">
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
            进度已自动保存在本机，随时可以关掉页面，下次打开会接着计时。
          </p>
        </section>
      ) : step.kind === "break" ? (
        <section className="card">
          <h2>该休息了</h2>
          <p className="small muted" style={{ marginTop: 0 }}>
            注意力降到 {step.aStart.toFixed(2)}，再硬撑下去后面各项都会变慢。按计划休息 {step.minutes} 分钟，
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
          {remaining.map((t, i) => {
            const isNow = t.id === s.currentTaskId;
            return (
              <li key={t.id} className={isNow ? "next" : undefined}>
                <span className="n">{i + 1}</span>
                <span className="t">
                  <SubjectBadge subject={t.subject} /> {t.title}
                </span>
                <span className="m">{t.minutes} 分</span>
              </li>
            );
          })}
          {remaining.length === 0 ? <li className="muted">没有剩余任务。</li> : null}
        </ul>
        {s.results.length > 0 ? (
          <p className="tiny muted" style={{ marginTop: 10 }}>
            已完成 {done} 项{s.results.some((r) => r.skipped) ? "，跳过 " + s.results.filter((r) => r.skipped).length + " 项" : ""}
            ，全程预计 {plan ? fmtTime(plan.finishAt) : "—"} 结束。
          </p>
        ) : null}
      </section>

      {rating && current ? (
        <div className="overlay">
          <div className="dialog" role="dialog" aria-modal="true" aria-label="完成自评">
            <h2>刚才专注吗？</h2>
            <p className="small muted" style={{ marginTop: 0 }}>
              这一项用了 {fmtShort(Math.max(0.5, elapsedMin))}，计划 {Math.round(planned)} 分钟。1 = 一直在走神，5 = 完全投入。
            </p>
            <div className="row" style={{ justifyContent: "space-between", marginTop: 16 }}>
              {[1, 2, 3, 4, 5].map((f) => (
                <button
                  key={f}
                  className="btn btn-lg"
                  aria-label={"专注度 " + f + " 分"}
                  style={{ flex: 1, marginRight: f < 5 ? 6 : 0 }}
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
                不评价，直接完成
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {s.review ? <ReviewCard api={api} /> : null}
    </>
  );
}
