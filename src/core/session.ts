import { emptyCalibration } from "./calibrate";
import type { Calibration } from "./calibrate";
import { initialAttention, modelFor } from "./model";
import type { Plan, SolveBudgets, SolveParams, SolveResult, Settings, Task, TaskResult, HistoryEntry } from "./types";

export const BUDGETS: SolveBudgets = { maxLabels: 1_000_000, maxMs: 3_000, exactMaxN: 12 };

export interface ReviewAfterTask {
  taskId: string;
  subject: string;
  title: string;
  planned: number;
  actual: number;
  focus?: number;
  aStart: number;
  aEnd: number;
  orderChanged: boolean;
  oldOrderIds: string[];
  newOrderIds: string[];
  finishBefore: number | null;
  finishAfter: number | null;
  paceBefore: number;
  paceAfter: number;
  nextIsBreak: boolean;
  nextBreakMinutes: number;
  done: boolean;
  skipped?: boolean;
}

export interface SessionSummary {
  id: string;
  at: number;
  finishedAt: number;
  taskCount: number;
  skipped: number;
  plannedMinutes: number;
  actualMinutes: number;
  cost: number;
  interferenceMinutes: number;
  breakMinutes: number;
  proven: boolean;
  gap: number;
  pace: Record<string, { pace: number; count: number }>;
}

export interface SessionState {
  version: 2;
  id: string;
  createdAt: number;
  updatedAt: number;
  lastSeen: number;
  tasks: Task[];
  settings: Settings;
  calibration: Calibration;
  phase: "plan" | "focus" | "done";
  aNow: number;
  plan: Plan | null;
  planIds: string[];
  solve: SolveResult | null;
  planAt: number;
  results: TaskResult[];
  currentTaskId: string | null;
  accumulated: number;
  running: boolean;
  paused: boolean;
  breakUntil: number | null;
  breakLength: number;
  history: HistoryEntry[];
  review: ReviewAfterTask | null;
  finishAt: number | null;
  summary: SessionSummary | null;
}

export function newSessionId(): string {
  return "s" + Date.now().toString(36) + Math.round(Math.random() * 1e6).toString(36);
}

export function remainingTasks(s: SessionState): Task[] {
  const handled = new Set(s.results.map((r) => r.id));
  return s.tasks.filter((t) => !handled.has(t.id));
}

export function solveParams(s: SessionState, tasks: Task[]): SolveParams {
  return {
    a0: s.aNow,
    pace: tasks.map((t) => s.calibration.pace[t.subject] ?? 1),
    model: modelFor(s.settings),
    budgets: BUDGETS,
    priorityFirst: s.settings.priorityFirst !== false,
  };
}

export function plannedMinutesOf(tasks: Task[], pace: Record<string, number>): number {
  return tasks.reduce((acc, t) => acc + t.minutes * (pace[t.subject] ?? 1), 0);
}

export function summaryOf(s: SessionState, at: number): SessionSummary {
  const done = s.results.filter((r) => !r.skipped);
  const planned = done.reduce((acc, r) => acc + r.planned, 0);
  const actual = done.reduce((acc, r) => acc + r.actual, 0);
  const pace: SessionSummary["pace"] = {};
  for (const [subject, value] of Object.entries(s.calibration.pace)) {
    pace[subject] = { pace: value, count: s.calibration.counts[subject] ?? 0 };
  }
  return {
    id: s.id,
    at: s.createdAt,
    finishedAt: at,
    taskCount: done.length,
    skipped: s.results.length - done.length,
    plannedMinutes: planned,
    actualMinutes: actual,
    cost: s.plan?.cost ?? actual,
    interferenceMinutes: s.plan?.interferenceMinutes ?? 0,
    breakMinutes: s.plan?.breakMinutes ?? 0,
    proven: s.solve?.proven ?? false,
    gap: s.solve?.gap ?? 0,
    pace,
  };
}

export function defaultSettings(): Settings {
  return {
    maxContinuous: 60,
    initialAttentionMode: "auto",
    initialAttention: 0.8,
    endAt: "",
    weights: { interference: 6, whiplash: 4, mechanicalBonus: 3 },
    focusFeedback: true,
    protectHard: true,
    priorityFirst: true,
  };
}

export function taskMap(tasks: Task[]): Map<string, Task> {
  const m = new Map<string, Task>();
  for (const t of tasks) m.set(t.id, t);
  return m;
}

export function createSession(tasks: Task[], settings: Settings, at: number): SessionState {
  return {
    version: 2,
    id: newSessionId(),
    createdAt: at,
    updatedAt: at,
    lastSeen: at,
    tasks,
    settings,
    calibration: emptyCalibration(),
    phase: "plan",
    aNow: initialAttention(settings, new Date(at)),
    plan: null,
    planIds: [],
    solve: null,
    planAt: at,
    results: [],
    currentTaskId: null,
    accumulated: 0,
    running: false,
    paused: false,
    breakUntil: null,
    breakLength: 0,
    history: [],
    review: null,
    finishAt: null,
    summary: null,
  };
}
