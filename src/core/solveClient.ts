import type { Plan, SolveParams, SolveResult, Task } from "./types";
import type { SolveRequest, SolveResponse } from "../worker/solver.worker";
import { solve } from "./solver";

export interface SolveOutput {
  plan: Plan;
  result: SolveResult;
}

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: SolveOutput) => void; reject: (e: Error) => void }>();

function ensureWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new Worker(new URL("../worker/solver.worker.ts", import.meta.url), { type: "module" });
  } catch {
    worker = null;
    return null;
  }
  worker.onmessage = (e: MessageEvent<SolveResponse>) => {
    const msg = e.data;
    const slot = pending.get(msg.id);
    if (!slot) return;
    pending.delete(msg.id);
    if (msg.ok && msg.result) slot.resolve(msg.result);
    else slot.reject(new Error(msg.error ?? "求解失败"));
  };
  worker.onerror = () => {
    for (const [, slot] of pending) slot.reject(new Error("求解线程异常"));
    pending.clear();
    worker = null;
  };
  return worker;
}

export function solveAsync(tasks: Task[], params: SolveParams, startAt: number): Promise<SolveOutput> {
  const w = ensureWorker();
  if (!w) {
    try {
      return Promise.resolve(solve(tasks, params, startAt));
    } catch (err) {
      return Promise.reject(err);
    }
  }
  const id = ++seq;
  return new Promise<SolveOutput>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    const req: SolveRequest = { id, tasks, params, startAt };
    w.postMessage(req);
  });
}
