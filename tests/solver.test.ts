import { describe, expect, it } from "vitest";
import { modelFor } from "../src/core/model";
import { makeCtx, planForOrder } from "../src/core/plan";
import { importanceWeight } from "../src/core/model";
import { solve } from "../src/core/solver";
import type { Settings, SolveParams, Task } from "../src/core/types";

const settings = (over: Partial<Settings> = {}): Settings => ({
  maxContinuous: 45,
  initialAttentionMode: "manual",
  initialAttention: 0.9,
  endAt: "",
  weights: { interference: 6, whiplash: 4, mechanicalBonus: 3 },
  focusFeedback: true,
  ...over,
});

function params(tasks: Task[], s: Settings = settings()): SolveParams {
  return {
    a0: 0.9,
    pace: tasks.map(() => 1),
    model: modelFor(s),
    budgets: { maxLabels: 400000, maxMs: 4000, exactMaxN: 14 },
  };
}

const fixture: Array<Omit<Task, "id">> = [
  { subject: "数学", title: "卷子", minutes: 40, difficulty: 5, kind: "thinking", priority: 1 },
  { subject: "英语", title: "阅读", minutes: 25, difficulty: 2, kind: "memory", priority: 1 },
  { subject: "语文", title: "作文", minutes: 45, difficulty: 4, kind: "writing", priority: 1 },
  { subject: "物理", title: "练习", minutes: 30, difficulty: 4, kind: "thinking", priority: 2 },
  { subject: "历史", title: "背诵", minutes: 20, difficulty: 1, kind: "mechanical", priority: 3 },
];

const tasks = fixture.map((t, i) => ({ ...t, id: "t" + i })) as Task[];

function permutations(n: number): number[][] {
  const out: number[][] = [];
  const rec = (cur: number[], left: number[]) => {
    if (!left.length) {
      out.push(cur.slice());
      return;
    }
    for (let i = 0; i < left.length; i++) {
      const v = left[i];
      rec([...cur, v], [...left.slice(0, i), ...left.slice(i + 1)]);
    }
  };
  rec([], [...Array(n).keys()]);
  return out;
}

function brute(t: Task[], p: SolveParams): number {
  return bruteBy(t, p, (plan) => plan.objective);
}

function bruteCost(t: Task[], p: SolveParams): number {
  return bruteBy(t, p, (plan) => plan.cost);
}

function bruteBy(t: Task[], p: SolveParams, score: (plan: ReturnType<typeof planForOrder>) => number): number {
  const ctx = makeCtx(t, p);
  let best = Infinity;
  for (const order of permutations(t.length)) {
    const s = score(planForOrder(ctx, order, 0));
    if (s < best) best = s;
  }
  return best;
}

/** When a task is finished, in minutes from the plan start. */
function endOf(tasks: Task[], order: number[], plan: ReturnType<typeof planForOrder>, id: string): number {
  const idx = tasks.findIndex((t) => t.id === id);
  const step = plan.steps.find((s) => s.kind === "work" && s.task === idx);
  if (!step) throw new Error("task not scheduled: " + id);
  void order;
  return step.endMin;
}

describe("solver", () => {
  it("matches brute force on all 5! orders", () => {
    const p = params(tasks);
    const out = solve(tasks, p, 0);
    const opt = brute(tasks, p);
    expect(out.result.proven).toBe(true);
    expect(out.plan.objective).toBeCloseTo(opt, 6);
    expect(out.plan.order.length).toBe(5);
  });

  it("with emphasis off it is the pure shortest-finish optimum", () => {
    const p: SolveParams = { ...params(tasks), emphasis: 0 };
    const out = solve(tasks, p, 0);
    expect(out.plan.cost).toBeCloseTo(bruteCost(tasks, p), 6);
    expect(out.plan.objective).toBeCloseTo(out.plan.cost, 6);
  });

  it("matches brute force on a 6-task set with tight attention", () => {
    const six = [
      ...tasks,
      { id: "t6", subject: "化学", title: "小题", minutes: 15, difficulty: 3, kind: "mechanical", priority: 2 } as Task,
    ];
    const p = { ...params(six), a0: 0.55 };
    p.model = modelFor(settings({ maxContinuous: 30 }));
    const out = solve(six, p, 0);
    const opt = brute(six, p);
    expect(out.plan.objective).toBeCloseTo(opt, 6);
  });

  it("beats the user's own order and keeps every task exactly once", () => {
    const p = params(tasks);
    const ctx = makeCtx(tasks, p);
    const original = planForOrder(ctx, [0, 1, 2, 3, 4], 0).objective;
    const out = solve(tasks, p, 0);
    expect(out.plan.objective).toBeLessThanOrEqual(original + 1e-9);
    expect([...out.plan.order].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it("charges a break only when attention forces it", () => {
    const easy = tasks.slice(4, 5);
    const p = params(easy);
    const out = solve(easy, p, 0);
    expect(out.plan.steps.filter((s) => s.kind === "break").length).toBe(0);
  });

  it("uses the heuristic above exactMaxN and reports a gap", () => {
    const many: Task[] = [];
    for (let i = 0; i < 16; i++) {
      const f = fixture[i % fixture.length];
      many.push({ ...f, id: "m" + i, minutes: f.minutes + (i % 3) * 5 } as Task);
    }
    const p = params(many);
    p.budgets = { maxLabels: 400000, maxMs: 1500, exactMaxN: 14 };
    const out = solve(many, p, 0);
    expect(out.result.backend).toBe("heuristic");
    expect(out.result.proven).toBe(false);
    expect(out.plan.order.length).toBe(16);
    expect(out.result.gap).toBeGreaterThanOrEqual(0);
  });

  it("matches brute force on all 7! orders under strong emphasis", () => {
    const seven = [
      ...tasks,
      { id: "t7", subject: "生物", title: "遗传题", minutes: 35, difficulty: 4, kind: "thinking", priority: 2 } as Task,
      { id: "t8", subject: "政治", title: "小论文", minutes: 20, difficulty: 2, kind: "writing", priority: 3 } as Task,
    ];
    const p: SolveParams = { ...params(seven), emphasis: 2 };
    const out = solve(seven, p, 0);
    const opt = brute(seven, p);
    expect(out.result.proven).toBe(true);
    expect(out.plan.objective).toBeCloseTo(opt, 6);
  }, 120000);

  it("is deterministic for the same input", () => {
    const a = solve(tasks, params(tasks), 0);
    const b = solve(tasks, params(tasks), 0);
    expect(a.plan.order).toEqual(b.plan.order);
    expect(a.plan.objective).toBe(b.plan.objective);
  });

  it("emits a self-consistent timeline", () => {
    const p = params(tasks);
    const out = solve(tasks, p, 0);
    const steps = out.plan.steps;
    const sum = steps.reduce((acc, s) => acc + (s.endMin - s.startMin), 0);
    expect(sum).toBeCloseTo(out.plan.cost, 6);
    expect(out.plan.workMinutes + out.plan.interferenceMinutes + out.plan.breakMinutes).toBeCloseTo(out.plan.cost, 6);
    let cursor = 0;
    for (const s of steps) {
      expect(s.startMin).toBeCloseTo(cursor, 6);
      expect(s.endMin).toBeGreaterThan(s.startMin);
      cursor = s.endMin;
    }
    expect(out.plan.order.slice().sort()).toEqual([0, 1, 2, 3, 4]);
    expect(steps.filter((s) => s.kind === "work").length).toBe(5);
  });

  it("keeps exact search fast at n=12", () => {
    const many: Task[] = [];
    for (let i = 0; i < 12; i++) {
      const f = fixture[i % fixture.length];
      many.push({ ...f, id: "k" + i, minutes: f.minutes + (i % 4) * 4 } as Task);
    }
    const p = params(many);
    const out = solve(many, p, 0);
    // eslint-disable-next-line no-console
    console.log("n=12", out.result.backend, out.result.proven, out.result.expansions, out.result.ms + "ms", out.result.cost);
    expect(out.plan.order.length).toBe(12);
  });
});

describe("跳过休息", () => {
  const lowAttention: Task[] = [
    { id: "a", subject: "数学", title: "导数", minutes: 45, difficulty: 5, kind: "thinking", priority: 1 },
    { id: "b", subject: "语文", title: "文言文", minutes: 25, difficulty: 2, kind: "memory", priority: 2 },
    { id: "c", subject: "化学", title: "方程式", minutes: 20, difficulty: 1, kind: "mechanical", priority: 3 },
  ];

  it("计划首步是休息时，noBreakAtStart 版本立刻开始做题", () => {
    const p = params(lowAttention);
    const tired: SolveParams = { ...p, a0: 0.4 };
    const ctx = makeCtx(lowAttention, tired);
    const order = [0, 1, 2];
    const relaxed = planForOrder(ctx, order, 0);
    expect(relaxed.steps[0].kind).toBe("break");
    const skipped = planForOrder(ctx, order, 0, { noBreakAtStart: true });
    expect(skipped.steps[0].kind).toBe("work");
    expect(skipped.steps[0].minutes).toBeGreaterThan(0);
    // 跳过休息是用户对「注意力触底必须休息」这条安全规则的覆盖，
    // 所以它可能比规则内的最优计划更省时间，也可能更费；只要求时间线自洽。
    const work = skipped.steps.filter((s) => s.kind === "work").reduce((a, s) => a + s.minutes + s.switchCost, 0);
    const rest = skipped.steps.filter((s) => s.kind === "break").reduce((a, s) => a + s.minutes, 0);
    expect(work + rest).toBeCloseTo(skipped.cost, 6);
  });

  it("顺序与任务集合保持一致", () => {
    const p = params(lowAttention);
    const ctx = makeCtx(lowAttention, { ...p, a0: 0.4 });
    const plan = planForOrder(ctx, [2, 0, 1], 0, { noBreakAtStart: true });
    expect(plan.order).toEqual([2, 0, 1]);
    expect(plan.steps.filter((s) => s.kind === "work").length).toBe(3);
  });
});

describe("难题优先", () => {
  const mixed: Task[] = [
    { id: "h1", subject: "数学", title: "导数", minutes: 45, difficulty: 5, kind: "thinking", priority: 1 },
    { id: "h2", subject: "物理", title: "电磁", minutes: 35, difficulty: 4, kind: "thinking", priority: 1 },
    { id: "h3", subject: "语文", title: "背诵", minutes: 25, difficulty: 2, kind: "memory", priority: 2 },
    { id: "h4", subject: "化学", title: "默写", minutes: 20, difficulty: 1, kind: "mechanical", priority: 3 },
  ];

  it("难度 4 以上的任务只在注意力 0.6 以上开始", () => {
    const p: SolveParams = { ...params(mixed, settings({ protectHard: true })), a0: 0.5 };
    const out = solve(mixed, p, 0);
    const hard = out.plan.steps.filter((s) => s.kind === "work" && mixed[s.task].difficulty >= 4);
    expect(hard.length).toBe(2);
    for (const s of hard) expect(s.aStart).toBeGreaterThanOrEqual(0.6 - 1e-9);
  });

  it("约束只会让总时长变长，不会变短", () => {
    const base = params(mixed, settings({ protectHard: true }));
    base.a0 = 0.72;
    const protectedRun = solve(mixed, base, 0);
    const free = solve(mixed, { ...base, model: modelFor(settings({ protectHard: false })) }, 0);
    expect(protectedRun.result.cost).toBeGreaterThanOrEqual(free.result.cost - 1e-9);
  });
});


describe("重要任务前置（加权目标）", () => {
  const plan: Task[] = [
    { id: "q1", subject: "数学", title: "导数", minutes: 40, difficulty: 5, kind: "thinking", priority: 1 },
    { id: "q2", subject: "英语", title: "阅读", minutes: 25, difficulty: 2, kind: "memory", priority: 1 },
    { id: "q3", subject: "语文", title: "作文", minutes: 45, difficulty: 4, kind: "writing", priority: 2 },
    { id: "q4", subject: "物理", title: "练习", minutes: 30, difficulty: 4, kind: "thinking", priority: 3 },
    { id: "q5", subject: "历史", title: "背诵", minutes: 20, difficulty: 1, kind: "mechanical", priority: 2 },
  ];

  it("权重把必做、困难的任务排在前面", () => {
    const hardMust = plan[0];
    const easyMust = plan[1];
    const hardOptional = plan[3];
    const easyOptional = plan[4];
    expect(importanceWeight(hardMust)).toBeGreaterThan(importanceWeight(easyMust));
    expect(importanceWeight(hardMust)).toBeGreaterThan(importanceWeight(hardOptional));
    // 应做且简单的任务权重最低：0.4 * 0.5
    expect(importanceWeight(easyOptional)).toBeCloseTo(0.4 * 0.5, 9);
  });

  it("强前置下等于加权目标的暴力最优", () => {
    const p: SolveParams = { ...params(plan), emphasis: 2, a0: 0.86 };
    const out = solve(plan, p, 0);
    expect(out.result.proven).toBe(true);
    expect(out.plan.objective).toBeCloseTo(brute(plan, p), 6);
  });

  it("强前置把必做推向前半程，且总时长只小幅增加", () => {
    const base0: SolveParams = { ...params(plan), emphasis: 0, a0: 0.86 };
    const off = solve(plan, base0, 0);
    const on = solve(plan, { ...base0, emphasis: 2 }, 0);
    const lastMustOff = Math.max(endOf(plan, off.plan.order, off.plan, "q1"), endOf(plan, off.plan.order, off.plan, "q2"));
    const lastMustOn = Math.max(endOf(plan, on.plan.order, on.plan, "q1"), endOf(plan, on.plan.order, on.plan, "q2"));
    expect(lastMustOn).toBeLessThan(lastMustOff);
    expect(on.plan.cost).toBeGreaterThanOrEqual(off.plan.cost - 1e-9);
    expect(on.plan.cost).toBeLessThan(off.plan.cost * 1.08);
    // 硬约束取消后，必做不再必须占据前两名，但必须显著前移。
    expect(lastMustOn).toBeLessThan(on.plan.cost * 0.6);
  });

  it("启发式分支同样会照顾权重", () => {
    const many: Task[] = [];
    for (let i = 0; i < 18; i++) {
      const f = fixture[i % fixture.length];
      many.push({ ...f, id: "r" + i, minutes: f.minutes + (i % 3) * 5 } as Task);
    }
    const p: SolveParams = { ...params(many), emphasis: 2 };
    p.budgets = { maxLabels: 400000, maxMs: 1200, exactMaxN: 12 };
    const out = solve(many, p, 0);
    const ids = many.filter((t) => t.priority === 1).map((t) => t.id);
    const ends = ids.map((id) => endOf(many, out.plan.order, out.plan, id));
    const mean = ends.reduce((a, b) => a + b, 0) / ends.length;
    expect(mean).toBeLessThan(out.plan.cost * 0.6);
  });
});
