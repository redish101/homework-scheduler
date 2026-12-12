import { mustBreak, recover } from "./model";
import { makeCtx, meetsHardBarrier, planForOrder, workAt, type Ctx } from "./plan";
import type { Plan, SolveParams, SolveResult, Task } from "./types";

const EPS = 1e-9;

export interface SolveOutput {
  plan: Plan;
  result: SolveResult;
}

/** Binary min-heap keyed by f, carrying label ids. */
class MinHeap {
  private f: number[] = [];
  private id: number[] = [];

  get size(): number {
    return this.id.length;
  }

  peek(): number {
    return this.f.length ? this.f[0] : Infinity;
  }

  push(f: number, id: number): void {
    this.f.push(f);
    this.id.push(id);
    let i = this.id.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.f[p] <= this.f[i]) break;
      this.swap(p, i);
      i = p;
    }
  }

  pop(): number {
    const top = this.id[0];
    const lf = this.f.pop() as number;
    const li = this.id.pop() as number;
    if (this.id.length) {
      this.f[0] = lf;
      this.id[0] = li;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.f.length && this.f[l] < this.f[m]) m = l;
        if (r < this.f.length && this.f[r] < this.f[m]) m = r;
        if (m === i) break;
        this.swap(m, i);
        i = m;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    const f = this.f[a];
    this.f[a] = this.f[b];
    this.f[b] = f;
    const id = this.id[a];
    this.id[a] = this.id[b];
    this.id[b] = id;
  }
}

interface LabelRef {
  g: number;
  a: number;
  id: number;
}

/**
 * Keep (cost, attention) non-dominated only. Dominance is exact here because
 * every future cost is monotone in the current attention, so a label that is
 * both cheaper and fresher can continue any suffix at least as well.
 */
function keep(frontier: LabelRef[], g: number, a: number): boolean {
  for (const o of frontier) {
    if (o.g <= g + EPS && o.a >= a - EPS) return false;
  }
  for (let i = frontier.length - 1; i >= 0; i--) {
    const o = frontier[i];
    if (g <= o.g + EPS && a >= o.a - EPS) frontier.splice(i, 1);
  }
  return true;
}

/**
 * Exact search over (completed set, last task, attention) with an A* bound.
 * h(mask) = nominal minutes still to do, which is admissible because every
 * real minute and every interference charge is non-negative.
 */
function exactOrder(ctx: Ctx, params: SolveParams, incumbent: number[], deadline: number): {
  order: number[];
  proven: boolean;
  lowerBound: number;
  expansions: number;
  best: number;
} {
  const n = ctx.n;
  const full = (1 << n) - 1;
  const total = ctx.tEff.reduce((s, x) => s + x, 0);
  const p1Mask = tasksMask(ctx, 1);
  const p1Due = params.priorityFirst === true && p1Mask !== 0;
  const sumIn = new Float64Array(full + 1);
  for (let mask = 1; mask <= full; mask++) {
    const low = mask & -mask;
    const i = 31 - Math.clz32(low);
    sumIn[mask] = sumIn[mask ^ low] + ctx.tEff[i];
  }

  const lg: number[] = [];
  const la: number[] = [];
  const lmask: number[] = [];
  const llast: number[] = [];
  const lparent: number[] = [];
  const ltask: number[] = [];
  const dead: boolean[] = [];
  const frontiers = new Map<number, LabelRef[]>();
  const heap = new MinHeap();

  let bestCost = planForOrder(ctx, incumbent, 0).cost;
  let bestOrder = incumbent.slice();
  let expansions = 0;
  let exhausted = true;

  const add = (g: number, a: number, mask: number, last: number, parent: number, task: number, isGoal: boolean): number => {
    const key = mask * (n + 1) + (last + 1);
    let fr = frontiers.get(key);
    if (!fr) {
      fr = [];
      frontiers.set(key, fr);
    }
    if (!keep(fr, g, a)) return -1;
    const id = lg.length;
    lg.push(g);
    la.push(a);
    lmask.push(mask);
    llast.push(last);
    lparent.push(parent);
    ltask.push(task);
    dead.push(false);
    fr.push({ g, a, id });
    if (!isGoal) heap.push(g + (total - sumIn[mask]), id);
    return id;
  };

  const pathOf = (id: number): number[] => {
    const out: number[] = [];
    let cur = id;
    while (cur >= 0) {
      if (ltask[cur] >= 0) out.push(ltask[cur]);
      cur = lparent[cur];
    }
    return out.reverse();
  };

  add(0, ctx.a0, 0, -1, -1, -1, false);

  let sinceCheck = 0;
  while (heap.size) {
    if (++sinceCheck >= 512) {
      sinceCheck = 0;
      if (Date.now() > deadline || lg.length > params.budgets.maxLabels) {
        exhausted = false;
        break;
      }
    }
    const id = heap.pop();
    if (dead[id]) continue;
    const g = lg[id];
    const a = la[id];
    const mask = lmask[id];
    const last = llast[id];
    if (g + (total - sumIn[mask]) >= bestCost - EPS) continue;
    expansions++;
    const remaining = total - sumIn[mask];
    const forced = mustBreak(a, remaining, ctx.m);

    if (!forced) {
      for (let j = 0; j < n; j++) {
        const bit = 1 << j;
        if (mask & bit) continue;
        if (p1Due && (mask & p1Mask) !== p1Mask && ctx.tasks[j].priority !== 1) continue;
        if (!meetsHardBarrier(ctx, j, a)) continue;
        const { wall, aEnd } = workAt(ctx, j, a);
        const sw = last < 0 ? 0 : ctx.sw[last * n + j];
        const g2 = g + wall + sw;
        const nextMask = mask | bit;
        if (nextMask === full) {
          if (g2 < bestCost - EPS) {
            const gid = add(g2, aEnd, nextMask, j, id, j, true);
            if (gid >= 0) {
              bestCost = g2;
              bestOrder = pathOf(gid);
            }
          }
          continue;
        }
        if (g2 + (total - sumIn[nextMask]) >= bestCost - EPS) continue;
        add(g2, aEnd, nextMask, j, id, j, false);
      }
    }

    for (const b of ctx.m.breakOptions) {
      const g2 = g + b;
      if (g2 + remaining >= bestCost - EPS) continue;
      add(g2, recover(a, b, ctx.m), mask, last, id, -1, false);
    }
  }

  const lowerBound = exhausted ? bestCost : Math.min(heap.peek(), bestCost);
  return { order: bestOrder, proven: exhausted || lowerBound >= bestCost - EPS, lowerBound, expansions, best: bestCost };
}

/** Bit mask of the tasks with the given priority. */
function tasksMask(ctx: Ctx, priority: number): number {
  let mask = 0;
  for (let i = 0; i < ctx.n; i++) if (ctx.tasks[i].priority === priority) mask |= 1 << i;
  return mask;
}

/** True when every priority-1 task sits before every other task. */
export function priorityFeasible(ctx: Ctx, order: number[]): boolean {
  let seenOther = false;
  for (const i of order) {
    if (ctx.tasks[i].priority === 1) {
      if (seenOther) return false;
    } else {
      seenOther = true;
    }
  }
  return true;
}

/** Stable partition: priority-1 tasks first, relative order preserved. */
export function priorityNormalize(ctx: Ctx, order: number[]): number[] {
  const first = order.filter((i) => ctx.tasks[i].priority === 1);
  const rest = order.filter((i) => ctx.tasks[i].priority !== 1);
  return [...first, ...rest];
}

/** Greedy order: take the cheapest task available right now, resting when forced. */
function greedyOrder(ctx: Ctx, seed: number[], priorityFirst: boolean): number[] {
  const left = seed.slice();
  const order: number[] = [];
  let a = ctx.a0;
  let last = -1;
  let remaining = left.reduce((s, i) => s + ctx.tEff[i], 0);
  let p1Left = left.filter((i) => ctx.tasks[i].priority === 1).length;
  while (left.length) {
    if (mustBreak(a, remaining, ctx.m)) {
      a = recover(a, 15, ctx.m);
    }
    let pick = 0;
    let pickCost = Infinity;
    for (let k = 0; k < left.length; k++) {
      const j = left[k];
      if (priorityFirst && p1Left > 0 && ctx.tasks[j].priority !== 1) continue;
      if (!meetsHardBarrier(ctx, j, a)) continue;
      const cost = workAt(ctx, j, a).wall + (last < 0 ? 0 : ctx.sw[last * ctx.n + j]);
      if (cost < pickCost) {
        pickCost = cost;
        pick = k;
      }
    }
    if (pickCost === Infinity) {
      // Nothing is allowed to start at this attention; rest and retry.
      a = recover(a, 15, ctx.m);
      continue;
    }
    const j = left.splice(pick, 1)[0];
    if (ctx.tasks[j].priority === 1) p1Left--;
    const aEnd = workAt(ctx, j, a).aEnd;
    a = aEnd;
    last = j;
    remaining -= ctx.tEff[j];
    order.push(j);
  }
  return order;
}

function improve(
  ctx: Ctx,
  order: number[],
  deadline: number,
  maxEvals = 4000,
  priorityFirst = false,
): { order: number[]; evals: number } {
  const n = order.length;
  let best = order.slice();
  let bestCost = planForOrder(ctx, best, 0).cost;
  let evals = 1;
  const allowed = (cand: number[]) => !priorityFirst || priorityFeasible(ctx, cand);
  const stop = () => evals >= maxEvals || Date.now() > deadline;
  let touched = true;
  while (touched && !stop()) {
    touched = false;
    for (let i = 0; i < n && !stop(); i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const cand = best.slice();
        const [x] = cand.splice(i, 1);
        cand.splice(j, 0, x);
        if (!allowed(cand)) continue;
        const c = planForOrder(ctx, cand, 0).cost;
        evals++;
        if (c < bestCost - 1e-6) {
          best = cand;
          bestCost = c;
          touched = true;
          break;
        }
      }
      if (touched) break;
    }
    if (stop()) break;
    for (let i = 0; i < n && !touched && !stop(); i++) {
      for (let j = i + 1; j < n; j++) {
        const cand = best.slice();
        const t = cand[i];
        cand[i] = cand[j];
        cand[j] = t;
        if (!allowed(cand)) continue;
        const c = planForOrder(ctx, cand, 0).cost;
        evals++;
        if (c < bestCost - 1e-6) {
          best = cand;
          bestCost = c;
          touched = true;
          break;
        }
      }
    }
  }
  return { order: best, evals };
}

function heuristicOrder(
  ctx: Ctx,
  deadline: number,
  maxEvals = 4000,
  priorityFirst = false,
): { order: number[]; evals: number } {
  const n = ctx.n;
  const ids = [...Array(n).keys()];
  const norm = (o: number[]) => (priorityFirst ? priorityNormalize(ctx, o) : o);
  const starts: number[][] = [
    norm(greedyOrder(ctx, ids, priorityFirst)),
    norm(ids.slice().sort((a, b) => ctx.load[b] - ctx.load[a])),
    norm(ids.slice()),
  ];
  let best = starts[0];
  let bestCost = Infinity;
  let evals = 0;
  for (const s of starts) {
    const c = planForOrder(ctx, s, 0).cost;
    evals++;
    if (c < bestCost) {
      bestCost = c;
      best = s;
    }
  }
  const r = improve(ctx, best, deadline, maxEvals, priorityFirst);
  return { order: r.order, evals: evals + r.evals };
}

export function solve(tasks: Task[], params: SolveParams, startAt = Date.now()): SolveOutput {
  const t0 = Date.now();
  const ctx = makeCtx(tasks, params);
  const n = ctx.n;
  if (n === 0) {
    return {
      plan: planForOrder(ctx, [], startAt),
      result: {
        order: [],
        cost: 0,
        proven: true,
        lowerBound: 0,
        gap: null,
        backend: "exact",
        expansions: 0,
        ms: 0,
      },
    };
  }

  const budgetMs = Math.max(600, params.budgets.maxMs);
  const exact = n <= params.budgets.exactMaxN;
  if (exact) {
    // A tight incumbent from the local search makes the A* bound bite early.
    const seed = heuristicOrder(ctx, t0 + Math.min(200, Math.max(40, budgetMs / 8)), 4000, params.priorityFirst === true);
    const r = exactOrder(ctx, params, seed.order, t0 + budgetMs);
    const plan = planForOrder(ctx, r.order, startAt);
    const gap = r.proven ? null : Math.max(0, (plan.cost - r.lowerBound) / Math.max(1, r.lowerBound));
    return {
      plan,
      result: {
        order: r.order,
        cost: plan.cost,
        proven: r.proven,
        lowerBound: r.lowerBound,
        gap,
        backend: "exact",
        expansions: r.expansions,
        ms: Date.now() - t0,
      },
    };
  }

  const h = heuristicOrder(ctx, t0 + budgetMs, n <= 20 ? 20_000 : 4_000, params.priorityFirst === true);
  const plan = planForOrder(ctx, h.order, startAt);
  const lb = ctx.tEff.reduce((s, x) => s + x, 0);
  return {
    plan,
    result: {
      order: h.order,
      cost: plan.cost,
      proven: false,
      lowerBound: lb,
      gap: Math.max(0, (plan.cost - lb) / Math.max(1, lb)),
      backend: "heuristic",
      expansions: h.evals,
      ms: Date.now() - t0,
    },
  };
}