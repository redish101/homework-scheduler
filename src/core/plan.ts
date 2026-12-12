import { attentionSensitivity, emphasisLambda, importanceWeight, mustBreak, productivity, recover, startBarrier } from "./model";
import { subjectSimilarity } from "./subjects";
import type { ModelParams, Plan, PlanStep, SolveParams, Task } from "./types";

export interface Ctx {
  tasks: Task[];
  n: number;
  pace: number[];
  /** Nominal minutes after applying the personal pace multiplier. */
  tEff: number[];
  load: number[];
  /** How strongly each task's speed depends on attention (difficulty). */
  kd: number[];
  /** Minimum attention each task may be started at (0 = unrestricted). */
  barrier: number[];
  /** Flat n*n interference matrix. */
  sw: Float64Array;
  /** How much finishing task i early is worth (0 would be a pure makespan objective). */
  w: number[];
  /** Weight on the *mean weighted completion time*; 0 keeps the plain makespan objective. */
  lambda: number;
  /** Sum of w; the objective charges lambda * (w_i * C_i) / totalW per task-minute. */
  wTotal: number;
  m: ModelParams;
  a0: number;
}

export function makeCtx(tasks: Task[], params: SolveParams): Ctx {
  const n = tasks.length;
  const tEff = tasks.map((t, i) => t.minutes * (params.pace[i] ?? 1));
  const load = tasks.map((t) => {
    const l = 0.2 + 0.7 * ((t.difficulty - 1) / 4);
    const base = t.kind === "mechanical" ? -0.15 : t.kind === "memory" ? 0.02 : t.kind === "thinking" ? 0.12 : 0.18;
    const v = l + base;
    return Math.min(1, Math.max(0.08, v));
  });
  const kd = tasks.map((t) => attentionSensitivity(t.difficulty));
  const barrier = tasks.map((t) => startBarrier(params.model, t));
  const sw = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const sim = subjectSimilarity(tasks[i].subject, tasks[j].subject);
      const whip = Math.min(1, Math.max(0, (tasks[i].difficulty + tasks[j].difficulty - 7) / 3));
      const bonus = tasks[j].kind === "mechanical" ? params.model.mechanicalBonus : 0;
      sw[i * n + j] = Math.max(0, params.model.interference * sim + params.model.whiplash * whip - bonus);
    }
  }
  return {
    tasks,
    n,
    pace: params.pace,
    tEff,
    load,
    kd,
    barrier,
    sw,
    w: tasks.map((t) => importanceWeight(t)),
    lambda: params.lambda ?? emphasisLambda(params.emphasis ?? 1),
    wTotal: tasks.reduce((s, t) => s + importanceWeight(t), 0),
    m: params.model,
    a0: params.a0,
  };
}

/**
 * Minutes actually spent, attention afterwards, and the expected rework caused by
 * doing task j at attention a. Rework grows with how much attention is missing and
 * with how much the task depends on it, so hard tasks pay for being done tired.
 */
export function workAt(ctx: Ctx, j: number, a: number): { wall: number; aEnd: number } {
  const aEnd = Math.max(ctx.m.aFloor, a - (ctx.load[j] * ctx.tEff[j]) / ctx.m.drainK);
  const aAvg = (a + aEnd) / 2;
  const pAvg = productivity(aAvg, ctx.kd[j]);
  // Tired work on a hard task is slow *and* sloppy: the rework fraction is the
  // second reason difficulty should meet a fresh mind.
  const reworkFactor = 1 + ctx.m.rework * ctx.kd[j] * (1 - aAvg);
  return { wall: (ctx.tEff[j] * reworkFactor) / pAvg, aEnd };
}

/** True when the task may start now: hard tasks wait for a fresh mind. */
export function meetsHardBarrier(ctx: Ctx, j: number, a: number): boolean {
  return a >= ctx.barrier[j] - 1e-9;
}

export function switchAt(ctx: Ctx, prev: number, next: number): number {
  return prev < 0 ? 0 : ctx.sw[prev * ctx.n + next];
}

interface Label {
  /** Weighted objective so far: sum of minutes, each charged (1 + lambda * remaining weight). */
  cost: number;
  a: number;
  parent: number;
  brk: number;
}

const EPS = 1e-9;

function insertFrontier(arr: Label[], label: Label): void {
  for (const o of arr) {
    if (o.cost <= label.cost + EPS && o.a >= label.a - EPS) return;
  }
  for (let i = arr.length - 1; i >= 0; i--) {
    const o = arr[i];
    if (label.cost <= o.cost + EPS && label.a >= o.a - EPS) arr.splice(i, 1);
  }
  arr.push(label);
}

/**
 * Exact plan for a fixed task order: at each boundary it picks the break length
 * (including none) that minimises the weighted objective. Attention is never
 * discretised; the frontier keeps only non-dominated (objective, attention) pairs.
 *
 * The objective is J + lambda * sum(w_i * C_i), where C_i is the moment task i
 * finishes. Written per minute, every minute spent while task i is still open
 * costs (1 + lambda * w_i); so at position k the multiplier is
 * 1 + lambda * (suffix weight), a constant of that layer. That keeps the layer
 * transition additive and the dominance argument intact.
 */
export function planForOrder(
  ctx: Ctx,
  order: number[],
  startAt: number,
  opts?: { noBreakAtStart?: boolean },
): Plan {
  const n = order.length;
  if (n === 0) {
    return {
      order: [],
      steps: [],
      cost: 0,
      objective: 0,
      workMinutes: 0,
      interferenceMinutes: 0,
      breakMinutes: 0,
      finishAt: startAt,
      lastTask: -1,
    };
  }

  const suffixW = new Array<number>(n + 1).fill(0);
  for (let k = n - 1; k >= 0; k--) suffixW[k] = suffixW[k + 1] + ctx.w[order[k]];
  const scale = ctx.wTotal > 0 ? ctx.lambda / ctx.wTotal : 0;

  let frontier: Label[] = [{ cost: 0, a: ctx.a0, parent: -1, brk: 0 }];
  const layers: Label[][] = [frontier];
  let remaining = order.reduce((s, i) => s + ctx.tEff[i], 0);

  for (let k = 0; k < n; k++) {
    const j = order[k];
    const prev = k === 0 ? -1 : order[k - 1];
    const factor = 1 + scale * suffixW[k];
    const allBreaks = [0, ...ctx.m.breakOptions];
    const next: Label[] = [];
    for (let li = 0; li < frontier.length; li++) {
      const lab = frontier[li];
      const skipStart = !!opts?.noBreakAtStart && k === 0;
      const forcedHere = !skipStart && mustBreak(lab.a, remaining, ctx.m);
      const choices = skipStart ? [0] : forcedHere ? ctx.m.breakOptions : allBreaks;
      for (const b of choices) {
        const aB = b > 0 ? recover(lab.a, b, ctx.m) : lab.a;
        if (forcedHere && aB <= ctx.m.aFloor + 1e-9) continue;
        if (!meetsHardBarrier(ctx, j, aB)) continue;
        const { wall, aEnd } = workAt(ctx, j, aB);
        const cost = lab.cost + (b + wall + switchAt(ctx, prev, j)) * factor;
        insertFrontier(next, { cost, a: aEnd, parent: li, brk: b });
      }
    }
    if (next.length === 0) {
      // The barrier cannot be met for this position (e.g. a very short remainder);
      // fall back to the latency-optimal choice rather than leaving no plan.
      const relaxed: Ctx = { ...ctx, barrier: ctx.barrier.map(() => 0) };
      return planForOrder(relaxed, order, startAt, opts);
    }
    frontier = next;
    layers.push(next);
    remaining -= ctx.tEff[j];
  }

  let best = 0;
  for (let i = 1; i < frontier.length; i++) if (frontier[i].cost < frontier[best].cost) best = i;

  // Walk back and rebuild the chosen break before each task.
  const brks = new Array<number>(n).fill(0);
  let li = best;
  for (let k = n - 1; k >= 0; k--) {
    const lab = layers[k + 1][li];
    brks[k] = lab.brk;
    li = lab.parent;
  }

  const steps: PlanStep[] = [];
  let cursor = 0;
  let a = ctx.a0;
  let workMinutes = 0;
  let interferenceMinutes = 0;
  let breakMinutes = 0;
  for (let k = 0; k < n; k++) {
    const j = order[k];
    const prev = k === 0 ? -1 : order[k - 1];
    if (brks[k] > 0) {
      const aAfter = recover(a, brks[k], ctx.m);
      steps.push({
        kind: "break",
        task: -1,
        minutes: brks[k],
        startMin: cursor,
        endMin: cursor + brks[k],
        aStart: a,
        aEnd: aAfter,
        switchCost: 0,
      });
      cursor += brks[k];
      breakMinutes += brks[k];
      a = aAfter;
    }
    const sw = switchAt(ctx, prev, j);
    const { wall, aEnd } = workAt(ctx, j, a);
    steps.push({
      kind: "work",
      task: j,
      minutes: wall,
      startMin: cursor,
      endMin: cursor + sw + wall,
      aStart: a,
      aEnd,
      switchCost: sw,
    });
    cursor += sw + wall;
    workMinutes += wall;
    interferenceMinutes += sw;
    a = aEnd;
  }

  return {
    order,
    steps,
    cost: cursor,
    objective: frontier[best].cost,
    workMinutes,
    interferenceMinutes,
    breakMinutes,
    finishAt: startAt + Math.round(cursor) * 60000,
    lastTask: order[n - 1],
  };
}

/** Weighted objective only; used by the local search, which evaluates thousands of orders. */
export function costOfOrder(ctx: Ctx, order: number[]): number {
  return planForOrder(ctx, order, 0).objective;
}
