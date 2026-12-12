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
 * Keep (objective, attention) non-dominated only. Dominance is exact here
 * because at a fixed completed set every future minute is charged the same
 * multiplier, so a label that is both cheaper and fresher can continue any
 * suffix at least as well.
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
 * F(rem) = min over orders of the remaining tasks of the weighted completion
 * time sum_j w_j * C_j, measured in nominal minutes. It is the optimum of the
 * same objective with rests, switching and inefficiency removed, and it makes
 * the A* bound admissible while still charging every minute its multiplier:
 *
 *   h(mask) = nominal minutes left + (lambda / SumW) * F(remaining)
 *
 * Admissible: real work per task is at least its nominal minutes, and the
 * multiplier of a step is 1 + (lambda/SumW) * R(mask_step) where R counts the
 * remaining weight, which is exactly sum_j w_j C_j in nominal minutes, and
 * that sum is at least its minimum over orders, F. Consistent as well:
 * h(mask) - h(mask + j) <= w_j*T(rem) + F(rem - j) - F(rem) <= tEff_j, and
 * the real edge is at least tEff_j * (1 + (lambda/SumW) * w_j); the same
 * argument covers a rest edge because F does not change.
 */
function completionBounds(ctx: Ctx, full: number, sumIn: Float64Array): Float64Array {
  const w = ctx.w;
  const f = new Float64Array(full + 1);
  for (let rem = 1; rem <= full; rem++) {
    const t = sumIn[rem];
    let best = Infinity;
    for (let bits = rem; bits; ) {
      const low = bits & -bits;
      bits ^= low;
      const j = 31 - Math.clz32(low);
      const cand = w[j] * t + f[rem ^ low];
      if (cand < best) best = cand;
    }
    f[rem] = best;
  }
  return f;
}

/**
 * Exact search over (completed set, last task, attention) with an A* bound.
 * See completionBounds for h; the bound is admissible and consistent, so
 * exhausting the heap proves optimality.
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
  const totalW = ctx.w.reduce((s, x) => s + x, 0);
  const sumIn = new Float64Array(full + 1);
  const sumW = new Float64Array(full + 1);
  for (let mask = 1; mask <= full; mask++) {
    const low = mask & -mask;
    const i = 31 - Math.clz32(low);
    sumIn[mask] = sumIn[mask ^ low] + ctx.tEff[i];
    sumW[mask] = sumW[mask ^ low] + ctx.w[i];
  }
  const scale = ctx.wTotal > 0 ? ctx.lambda / ctx.wTotal : 0;
  const factor = (mask: number) => 1 + scale * (totalW - sumW[mask]);
  const restLower = completionBounds(ctx, full, sumIn);
  // Every task except the very first one pays a switch, at least its cheapest
  // possible incoming switch; that is another additive lower bound.
  const minSw = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    let best = Infinity;
    for (let i = 0; i < n; i++) if (i !== j && ctx.sw[i * n + j] < best) best = ctx.sw[i * n + j];
    minSw[j] = Number.isFinite(best) ? best : 0;
  }
  const swSum = new Float64Array(full + 1);
  for (let mask = 1; mask <= full; mask++) {
    const low = mask & -mask;
    const i = 31 - Math.clz32(low);
    swSum[mask] = swSum[mask ^ low] + minSw[i];
  }
  let firstSwitchCredit = 0;
  if (n > 0) {
    let mx = 0;
    for (let j = 0; j < n; j++) mx = Math.max(mx, minSw[j]);
    firstSwitchCredit = mx;
  }
  const bound = (mask: number) => {
    const rem = full ^ mask;
    const sw = mask === 0 ? swSum[rem] - firstSwitchCredit : swSum[rem];
    return total - sumIn[mask] + scale * restLower[rem] + Math.max(0, sw);
  };

  const lg: number[] = [];
  const la: number[] = [];
  const lmask: number[] = [];
  const llast: number[] = [];
  const lparent: number[] = [];
  const ltask: number[] = [];
  const dead: boolean[] = [];
  const frontiers = new Map<number, LabelRef[]>();
  const heap = new MinHeap();

  let bestCost = planForOrder(ctx, incumbent, 0).objective;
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
    if (!isGoal) heap.push(g + bound(mask), id);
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
    if (g + bound(mask) >= bestCost - EPS) continue;
    expansions++;
    const remaining = total - sumIn[mask];
    const forced = mustBreak(a, remaining, ctx.m);
    const f = factor(mask);

    if (!forced) {
      for (let j = 0; j < n; j++) {
        const bit = 1 << j;
        if (mask & bit) continue;
        if (!meetsHardBarrier(ctx, j, a)) continue;
        const { wall, aEnd } = workAt(ctx, j, a);
        const sw = last < 0 ? 0 : ctx.sw[last * n + j];
        const g2 = g + (wall + sw) * f;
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
        if (g2 + bound(nextMask) >= bestCost - EPS) continue;
        add(g2, aEnd, nextMask, j, id, j, false);
      }
    }

    for (const b of ctx.m.breakOptions) {
      const g2 = g + b * f;
      if (g2 + bound(mask) >= bestCost - EPS) continue;
      add(g2, recover(a, b, ctx.m), mask, last, id, -1, false);
    }
  }

  const lowerBound = exhausted ? bestCost : Math.min(heap.peek(), bestCost);
  return { order: bestOrder, proven: exhausted || lowerBound >= bestCost - EPS, lowerBound, expansions, best: bestCost };
}

/** Greedy order: take the cheapest task available right now, resting when forced. */
function greedyOrder(ctx: Ctx, seed: number[]): number[] {
  const left = seed.slice();
  const order: number[] = [];
  let a = ctx.a0;
  let last = -1;
  let remaining = left.reduce((s, i) => s + ctx.tEff[i], 0);
  while (left.length) {
    if (mustBreak(a, remaining, ctx.m)) {
      a = recover(a, 15, ctx.m);
    }
    let pick = 0;
    let pickCost = Infinity;
    for (let k = 0; k < left.length; k++) {
      const j = left[k];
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
): { order: number[]; evals: number } {
  const n = order.length;
  let best = order.slice();
  let bestCost = planForOrder(ctx, best, 0).objective;
  let evals = 1;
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
        const c = planForOrder(ctx, cand, 0).objective;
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
        const c = planForOrder(ctx, cand, 0).objective;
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
): { order: number[]; evals: number } {
  const n = ctx.n;
  const ids = [...Array(n).keys()];
  const starts: number[][] = [
    greedyOrder(ctx, ids),
    ids.slice().sort((a, b) => ctx.load[b] - ctx.load[a]),
    ids.slice().sort((a, b) => ctx.w[b] - ctx.w[a]),
    ids.slice(),
  ];
  let best = starts[0];
  let bestCost = Infinity;
  let evals = 0;
  for (const s of starts) {
    const c = planForOrder(ctx, s, 0).objective;
    evals++;
    if (c < bestCost) {
      bestCost = c;
      best = s;
    }
  }
  const r = improve(ctx, best, deadline, maxEvals);
  return { order: r.order, evals: evals + r.evals };
}

/** Minimum weighted completion time over orders (Smith's rule), nominal minutes. */
function smithCompletion(ctx: Ctx): number {
  const idx = [...Array(ctx.n).keys()].sort((a, b) => ctx.tEff[a] / ctx.w[a] - ctx.tEff[b] / ctx.w[b]);
  let t = 0;
  let sum = 0;
  for (const j of idx) {
    t += ctx.tEff[j];
    sum += ctx.w[j] * t;
  }
  return sum;
}

/** Lower bound on the weighted objective of any plan over all tasks. */
function rootBound(ctx: Ctx): number {
  const total = ctx.tEff.reduce((s, x) => s + x, 0);
  const scale = ctx.wTotal > 0 ? ctx.lambda / ctx.wTotal : 0;
  return total + scale * smithCompletion(ctx);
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
    const seed = heuristicOrder(ctx, t0 + Math.min(200, Math.max(40, budgetMs / 8)), 4000);
    const r = exactOrder(ctx, params, seed.order, t0 + budgetMs);
    const plan = planForOrder(ctx, r.order, startAt);
    const gap = r.proven ? null : Math.max(0, (plan.objective - r.lowerBound) / Math.max(1, r.lowerBound));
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

  const h = heuristicOrder(ctx, t0 + budgetMs, n <= 20 ? 20_000 : 4_000);
  let order = h.order;
  let lb = rootBound(ctx);
  let proven = false;
  let expansions = h.evals;
  // A short exact pass above the exact limit is still worth it: it either
  // improves the plan or tightens the lower bound that the gap is measured
  // against (the root bound alone is very loose once weights enter).
  if (n <= 18) {
    const r = exactOrder(ctx, params, order, t0 + Math.min(1200, budgetMs));
    if (r.proven || planForOrder(ctx, r.order, 0).objective < planForOrder(ctx, order, 0).objective) order = r.order;
    lb = Math.max(lb, r.lowerBound);
    proven = r.proven;
    expansions += r.expansions;
  }
  const plan = planForOrder(ctx, order, startAt);
  return {
    plan,
    result: {
      order,
      cost: plan.cost,
      proven,
      lowerBound: lb,
      gap: proven ? null : Math.max(0, (plan.objective - lb) / Math.max(1, lb)),
      backend: "heuristic",
      expansions,
      ms: Date.now() - t0,
    },
  };
}
