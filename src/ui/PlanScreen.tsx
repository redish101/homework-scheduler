import { useMemo } from "react";
import { fmtMinutes, fmtShort, fmtTime, pct } from "../core/format";
import { makeCtx, planForOrder } from "../core/plan";
import { remainingTasks, solveParams } from "../core/session";
import type { SessionState } from "../core/session";
import { attentionLabel } from "../core/model";
import { KIND_LABEL } from "../core/subjects";
import { AttentionChart } from "./AttentionChart";
import { DifficultyDots, Section, Stat, SubjectBadge } from "./common";

export function PlanScreen({ state, onStart, onEdit }: { state: SessionState; onStart: () => void; onEdit: () => void }) {
  const plan = state.plan;
  const tasks = useMemo(() => remainingTasks(state), [state]);

  const naive = useMemo(() => {
    if (!plan || tasks.length === 0) return null;
    const ctx = makeCtx(tasks, solveParams(state, tasks));
    const order = tasks.map((_, i) => i);
    return planForOrder(ctx, order, state.planAt).cost;
  }, [plan, state, tasks]);

  if (!plan) {
    return (
      <Section title="计划">
        <p className="muted">还没有计划。</p>
      </Section>
    );
  }

  const solve = state.solve;
  const finish = plan.finishAt;
  const naiveGain = naive !== null ? naive - plan.cost : 0;
  const latency = solve?.ms ?? 0;
  const endTarget = state.settings.endAt ? dayStart(state.planAt) + hhmm(state.settings.endAt) * 60000 : 0;
  const overrun = endTarget > 0 && finish > endTarget ? finish - endTarget : 0;

  return (
    <>
      <section className="card">
        <h2>
          计划<span className="sub">按你填的估时，从现在开始</span>
        </h2>

        <div className={"cert" + (solve?.proven ? "" : " warn")}>
          <div className="mark">{solve?.proven ? "✓" : "≈"}</div>
          <div>
            {solve?.proven ? (
              <>
                <b>已证明最优。</b>
                <p className="small muted">
                  在模型假设下，不存在比这更早做完的顺序或更省的休息安排（A* 已穷尽搜索，{solve.expansions.toLocaleString()} 个状态，
                  {latency < 1000 ? Math.round(latency) + " 毫秒" : (latency / 1000).toFixed(1) + " 秒"}）。模型假设见页尾。
                </p>
              </>
            ) : (
              <>
                <b>近似最优。</b>
                <p className="small muted">
                  规模超出精确求解预算，这是局部搜索找到的最好方案；与理论下界最多相差{" "}
                  <b>{pct(solve?.gap ?? 0)}</b>。真实最优解一定在两者之间。
                </p>
              </>
            )}
          </div>
        </div>

        <div className="stats">
          <Stat k="总用时" v={fmtShort(plan.cost)} sub={"至 " + fmtTime(finish)} />
          <Stat k="作业本身" v={fmtShort(plan.workMinutes)} />
          <Stat k="切换损耗" v={fmtShort(plan.interferenceMinutes)} />
          <Stat k="休息" v={fmtShort(plan.breakMinutes)} />
          {naiveGain > 1 ? <Stat k="比你原来的顺序省" v={fmtShort(naiveGain)} good /> : null}
        </div>

        <div className="bars" title="等效分钟构成">
          <i className="w" style={{ width: (plan.workMinutes / plan.cost) * 100 + "%" }} />
          <i className="i" style={{ width: (plan.interferenceMinutes / plan.cost) * 100 + "%" }} />
          <i className="b" style={{ width: (plan.breakMinutes / plan.cost) * 100 + "%" }} />
        </div>
        <div className="legend">
          <span className="lw">作业 {fmtShort(plan.workMinutes)}</span>
          <span className="li">切换损耗 {fmtShort(plan.interferenceMinutes)}</span>
          <span className="lb">休息 {fmtShort(plan.breakMinutes)}</span>
        </div>

        {overrun > 0 ? (
          <p className="small" style={{ color: "var(--amber)", marginTop: 12 }}>
            按这个计划会在 {fmtTime(finish)} 结束，比你定的 {state.settings.endAt} 晚约 {fmtMinutes(overrun / 60000)}。
            可以挑几项「可选」先不做，或者接受晚一点。
          </p>
        ) : null}

        <div className="steps-actions">
          <button className="btn btn-primary btn-lg" onClick={onStart}>
            开始执行
          </button>
          <button className="btn" onClick={onEdit}>
            返回修改
          </button>
        </div>
      </section>

      <Section title="时间线" sub={fmtTime(state.planAt) + " 开始"}>
        <ul className="timeline">
          {plan.steps.map((s, i) => {
            const t = s.kind === "work" ? tasks[s.task] : null;
            if (s.kind === "break") {
              return (
                <li key={i} className="brk">
                  <span className="when">{fmtTime(state.planAt + s.startMin * 60000)}</span>
                  <span className="dot brk">●</span>
                  <span className="what">
                    <b>休息 {s.minutes} 分钟</b>
                  </span>
                  <span className="meta">
                    注意力 {s.aStart.toFixed(2)} → {s.aEnd.toFixed(2)}
                  </span>
                </li>
              );
            }
            return (
              <li key={i}>
                <span className="when">{fmtTime(state.planAt + s.startMin * 60000)}</span>
                <span className="dot work">●</span>
                <span className="what">
                  <SubjectBadge subject={t ? t.subject : "数学"} />{" "}
                  <b>{t ? t.title : "任务"}</b>
                  <span className="muted small">
                    {" "}
                    · {t ? KIND_LABEL[t.kind] : ""} · <DifficultyDots d={t ? t.difficulty : 3} />
                  </span>
                </span>
                <span className="meta">
                  {Math.round(s.minutes)} 分{s.switchCost > 0.5 ? " (+" + Math.round(s.switchCost) + ")" : ""}
                </span>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="注意力曲线" sub="灰色块是休息">
        <AttentionChart steps={plan.steps} startAt={state.planAt} />
        <p className="small muted" style={{ marginTop: 8 }}>
          起点注意力 {plan.steps[0]?.aStart.toFixed(2)}（{attentionLabel(plan.steps[0]?.aStart ?? 0.7)}），
          结束时 {plan.steps[plan.steps.length - 1]?.aEnd.toFixed(2)}。0.40 是底线，到那里就必须休息。
        </p>
      </Section>

      <Section title="为什么是这个顺序">
        <ol className="small" style={{ margin: 0, paddingLeft: 20, color: "var(--fg-muted)" }}>
          <li>相似的科目紧挨着做，大脑要重新“换挡”，这部分算进切换损耗。</li>
          <li>两道难题连着做，第二道的实际用时会被拉长；难题之间插一件机械性的（抄写、默写）能回一点血。</li>
          <li>注意力掉到底线之前插入 10–30 分钟的休息，比硬撑到做不动再休息更省总时间。</li>
          <li>以上都折算成分钟，一起最小化 —— 所以有时“多休息一次”反而结束得更早。</li>
        </ol>
      </Section>
    </>
  );
}

function dayStart(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function hhmm(s: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}
