import { solve } from "../core/solver";
import type { SolveParams } from "../core/types";
import type { Task } from "../core/types";

export interface SolveRequest {
  id: number;
  tasks: Task[];
  params: SolveParams;
  startAt: number;
}

export interface SolveResponse {
  id: number;
  ok: boolean;
  result?: ReturnType<typeof solve>;
  error?: string;
}

self.onmessage = (e: MessageEvent<SolveRequest>) => {
  const { id, tasks, params, startAt } = e.data;
  try {
    const result = solve(tasks, params, startAt);
    const msg: SolveResponse = { id, ok: true, result };
    (self as unknown as Worker).postMessage(msg);
  } catch (err) {
    const msg: SolveResponse = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
    (self as unknown as Worker).postMessage(msg);
  }
};
