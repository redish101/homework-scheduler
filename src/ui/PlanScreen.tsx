import { useMemo } from "react";
import { fmtMinutes, fmtShort, fmtTime, pct } from "../core/format";
import { makeCtx, planForOrder } from "../core/plan";
import { remainingTasks, solveParams } from "../core/session";
import type { SessionState } from "../core/session";
import { attentionLabel, modelFor, startBarrier } from "../core/model";
import { KIND_LABEL } from "../core/subjects";
import { AttentionChart } from "./AttentionChart";
import { DifficultyDots, Section, Stat, SubjectBadge } from "./common";

export function PlanScreen({ state, onStart, onEdit }: { state: SessionState; onStart: () => void; onEdit: () => void }) {
  const plan = state.plan;
  const tasks = useMemo(() => remainingTasks(state), [state]);

  const naive = useMemo(() => {
    if (!plan || tasks.length === 0) return null;
    const ctx = makeCtx(tasks, solveParams(state, tasks));
    const mine = tasks.map((_, i) => i);
    // 同一套规则下、按录入顺序执行的方案，用来做「多少分钟」的对照。
    return planForOrder(ctx, mine, state.planAt).cost;
  }, [plan, state, tasks]);

  const mustDoDone = useMemo(() => {
    let end = -1;
    for (const s of plan?.steps ?? []) {
      if (s.kind === "work" && tasks[s.task]?.priority === 1) end = Math.max(end, s.endMin);
    }
    return end;
  }, [plan, tasks]);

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
  const hardProtected = useMemo(() => {
    if (state.settings.protectHard === false) return false;
    const m = modelFor(state.settings);
    return plan.steps.every((s) => s.kind !== "work" || s.aStart >= startBarrier(m, tasks[s.task]) - 1e-9);
  }, [plan, tasks, state.settings]);
  const emphasis = state.settings.emphasis ?? 1;

  return (
    <>
      <section className="card">
        <h2>
          计划<span className="sub">按填写估时，从现在开始</span>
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
                <p className="small muted" style={{ marginTop: 6 }}>
                  目标是总时长 + {emphasis === 0 ? "0（重要任务前置已关闭）" : emphasis >= 2 ? "强权重（7）" : "标准权重（1）"} ×
                  加权平均完成时刻；权重按必做 1、应做 0.4、可选 0.12 再乘难度因子取。
                  因此排在前面的不一定是「最短」，而是综合最优。
                  {hardProtected ? "已包含「难题优先」约束：难度 4–5 的作业都在注意力 ≥ 0.6（必做的 ≥ 0.7）时开始。" : ""}
                  两项都可在录入页调整。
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
          {naiveGain >= 0 ? (
            <Stat k="较原始顺序节省" v={fmtShort(naiveGain)} good />
          ) : (
            <Stat k="较原始顺序多花" v={fmtShort(-naiveGain)} />
          )}
          {mustDoDone > 0 ? (
            <Stat k="必做做完" v={fmtTime(state.planAt + mustDoDone * 60000)} sub={"第 " + Math.round(mustDoDone) + " 分钟"} />
          ) : null}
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
            可先跳过标记为「可选」的任务，或接受更晚的结束时间。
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

      <Section title="注意力曲线" sub="灰色区间为休息">
        <AttentionChart steps={plan.steps} startAt={state.planAt} />
        <p className="small muted" style={{ marginTop: 8 }}>
          起点注意力 {plan.steps[0]?.aStart.toFixed(2)}（{attentionLabel(plan.steps[0]?.aStart ?? 0.7)}），
          结束时 {plan.steps[plan.steps.length - 1]?.aEnd.toFixed(2)}。0.40 为下限，到达后必须休息。
        </p>
      </Section>

      <Section title="为什么是这个顺序">
        <ol className="small" style={{ margin: 0, paddingLeft: 20, color: "var(--fg-muted)" }}>
          <li>同一类科目连续进行会加剧疲劳，因此相似科目相接计入切换损耗，文理交替可降低该损耗。</li>
          <li>两道高难度任务相接会拉长第二项的用时；中间插入抄写、默写类任务可抵消部分损耗。</li>
          <li>在注意力接近下限前安排 10–30 分钟休息，比拖到效率过低再休息更省总时长。</li>
          <li>上述损耗统一折算为分钟并一起最小化，因此在某些情况下增加一次休息反而使结束时间更早。</li>
          <li>难度越高的作业对注意力越敏感：疲劳时既变慢，也更容易出错返工，因此数学、物理这类作业被优先安排在清醒时段。</li>
          {emphasis > 0 ? (
            <li>
              重要且困难的作业在目标里带权重：晚完成一分钟的代价高于简单作业，因此它们被系统性地拉向前半程，而不再需要「必做必须排最前」这类硬约束。
            </li>
          ) : null}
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
