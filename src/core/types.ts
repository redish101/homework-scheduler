export type Subject =
  | "语文"
  | "数学"
  | "英语"
  | "物理"
  | "化学"
  | "生物"
  | "历史"
  | "地理"
  | "政治";

export type TaskKind = "mechanical" | "memory" | "thinking" | "writing";

export interface Task {
  id: string;
  subject: Subject;
  title: string;
  /** Estimated minutes for this task at normal attention. */
  minutes: number;
  /** 1 (easy) .. 5 (hard). */
  difficulty: 1 | 2 | 3 | 4 | 5;
  kind: TaskKind;
  /** 1 = must do tonight, 3 = optional. Only used for "running late" advice. */
  priority: 1 | 2 | 3;
}

export interface Weights {
  /** Equivalent minutes charged when two similar subjects meet. */
  interference: number;
  /** Equivalent minutes charged for two hard tasks in a row. */
  whiplash: number;
  /** Discount when a mechanical task follows something heavy (active rest). */
  mechanicalBonus: number;
}

export interface Settings {
  /** 30 | 45 | 60 | 90 — also sets the fatigue drain constant. */
  maxContinuous: number;
  initialAttentionMode: "auto" | "manual";
  /** Used when initialAttentionMode === "manual"; 0.4 .. 1. */
  initialAttention: number;
  /** "23:00" or "" — only used for the lateness report. */
  endAt: string;
  weights: Weights;
  /** Ask for a 1..5 self report after each task. */
  focusFeedback: boolean;
  /** Start tasks of difficulty >= 4 only while attention is high enough. Default on. */
  protectHard?: boolean;
  /**
   * How hard to pull important, difficult tasks towards the start of the plan.
   * 0 = pure shortest finish, 1 = standard, 2 = strong. Default 1.
   */
  emphasis?: 0 | 1 | 2;
}

export interface ModelParams {
  aFloor: number;
  /** Productivity = pBase + pSlope * A (<= 1). */
  pBase: number;
  pSlope: number;
  /** Attention drop = load * minutes / drainK. */
  drainK: number;
  recoverTau: number;
  breakWarmup: number;
  breakOptions: number[];
  interference: number;
  whiplash: number;
  mechanicalBonus: number;
  /** Below this many remaining nominal minutes, no forced break. */
  microWork: number;
  /** Expected rework per unit of "hard task done tired". */
  rework: number;
  /** Tasks at or above this difficulty must start at hardMinAttention (0 = rule off). */
  hardDifficulty: number;
  hardMinAttention: number;
}

/** One action in a plan: either work on a task, or rest. */
export type PlanAction =
  | { kind: "task"; task: number }
  | { kind: "break"; minutes: number };

export interface PlanStep {
  kind: "work" | "break";
  /** Task index, or -1 for a break. */
  task: number;
  minutes: number;
  /** Minutes since the plan start. */
  startMin: number;
  endMin: number;
  aStart: number;
  aEnd: number;
  /** Interference minutes charged on entering this work step. */
  switchCost: number;
}

export interface Plan {
  order: number[];
  steps: PlanStep[];
  /** Total expected minutes at the desk; work + interference + break. */
  cost: number;
  /** Weighted objective the plan actually minimises: cost + lambda * sum(w_i * C_i). */
  objective: number;
  workMinutes: number;
  interferenceMinutes: number;
  breakMinutes: number;
  finishAt: number;
  /** Task index that ends the plan (for the summary). */
  lastTask: number;
}

export interface SolveBudgets {
  maxLabels: number;
  maxMs: number;
  exactMaxN: number;
}

export interface SolveParams {
  a0: number;
  /** Per-task pace multiplier (>=1 means slower than estimated). */
  pace: number[];
  model: ModelParams;
  budgets: SolveBudgets;
  /** 0 = pure makespan, 1 = standard importance emphasis, 2 = strong. Default 1. */
  emphasis?: 0 | 1 | 2;
  /** Direct override of the emphasis weight (tests, tuning); wins over emphasis. */
  lambda?: number;
}

export interface SolveResult {
  order: number[];
  cost: number;
  proven: boolean;
  lowerBound: number;
  gap: number | null;
  backend: "exact" | "heuristic";
  expansions: number;
  ms: number;
}

export interface TaskResult {
  id: string;
  planned: number;
  actual: number;
  aStart: number;
  aEnd: number;
  focus?: number;
  at: number;
  skipped?: boolean;
}

export type HistoryKind = "start" | "done" | "break" | "replan" | "skip" | "resume";

export interface HistoryEntry {
  at: number;
  kind: HistoryKind;
  taskId?: string;
  minutes?: number;
  note?: string;
}
