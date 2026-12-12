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
  /** Schedule every "must do" task before any other task. Default on. */
  priorityFirst?: boolean;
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
  /** Ordering constraint: all priority-1 tasks come first (default off here; the app turns it on). */
  priorityFirst?: boolean;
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
