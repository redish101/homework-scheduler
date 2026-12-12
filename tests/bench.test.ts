import { describe, it } from "vitest";
import { makeCtx, planForOrder } from "../src/core/plan";
import { solve } from "../src/core/solver";
import { modelFor } from "../src/core/model";
import { BUDGETS } from "../src/core/session";
import type { Subject, Task, TaskKind } from "../src/core/types";

// Reproducible benchmark for docs/algorithm.md. Opt in with BENCH=1 npm test.
const run = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.BENCH
  ? describe
  : describe.skip;

const CYCLE: Array<[Subject, TaskKind, number, 1 | 2 | 3 | 4 | 5]> = [
  ["数学", "thinking", 40, 4],
  ["语文", "memory", 25, 2],
  ["英语", "thinking", 30, 3],
  ["物理", "thinking", 35, 4],
  ["化学", "mechanical", 20, 1],
  ["历史", "writing", 30, 2],
];

function makeTasks(n: number): Task[] {
  const out: Task[] = [];
  for (let i = 0; i < n; i++) {
    const [subject, kind, minutes, difficulty] = CYCLE[i % CYCLE.length];
    out.push({ id: "b" + i, subject, title: "b" + i, minutes, difficulty, kind, priority: 1 });
  }
  return out;
}

run("benchmark", () => {
  it(
    "exact scaling and heuristic gap",
    () => {
      console.log("n  backend   cost     ms      exp       proven  gap");
      for (const n of [8, 9, 10, 11, 12, 13, 14]) {
        const tasks = makeTasks(n);
        const params = {
          a0: 0.85,
          pace: tasks.map(() => 1),
          model: modelFor({
            maxContinuous: 60,
            initialAttentionMode: "manual" as const,
            initialAttention: 0.85,
            endAt: "",
            weights: { interference: 6, whiplash: 4, mechanicalBonus: 3 },
            focusFeedback: true,
          }),
          budgets: { ...BUDGETS, maxLabels: 600_000 },
        };
        const t0 = performance.now();
        const { plan, result } = solve(tasks, params, Date.now());
        const ms = Math.round(performance.now() - t0);
        console.log(
          [n, result.backend, plan.cost.toFixed(1), ms, result.expansions, result.proven, result.gap === null ? "-" : (result.gap * 100).toFixed(2) + "%"].join("  "),
        );
      }
    },
    180_000,
  );

  it(
    "heuristic vs exact vs user order",
    () => {
      for (const n of [10, 11, 12]) {
        const tasks = makeTasks(n);
        const settings = {
          maxContinuous: 60,
          initialAttentionMode: "manual" as const,
          initialAttention: 0.85,
          endAt: "",
          weights: { interference: 6, whiplash: 4, mechanicalBonus: 3 },
          focusFeedback: true,
        };
        const params = {
          a0: 0.85,
          pace: tasks.map(() => 1),
          model: modelFor(settings),
          budgets: BUDGETS,
        };
        const exact = solve(tasks, { ...params, budgets: { ...BUDGETS, exactMaxN: 12 } }, Date.now());
        const heur = solve(tasks, { ...params, budgets: { ...BUDGETS, exactMaxN: 0 } }, Date.now());
        const orig = planForOrder(makeCtx(tasks, params), tasks.map((_, i) => i), 0);
        const gap = (exact.plan.cost - heur.plan.cost) / exact.plan.cost;
        console.log(
          "n=" + n + " exact=" + exact.plan.cost.toFixed(1) + " heur=" + heur.plan.cost.toFixed(1) +
          " rel=" + (gap * 100).toFixed(2) + "% orig=" + orig.cost.toFixed(1) +
          " (exact " + exact.result.ms.toFixed(0) + "ms, heur " + heur.result.ms.toFixed(0) + "ms)",
        );
      }
    },
    180_000,
  );
});
