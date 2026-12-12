import { KIND_LOAD, subjectSimilarity } from "./subjects";
import type { ModelParams, Settings, Task } from "./types";

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

/** Attention never goes below this; below it a break becomes mandatory. */
export const A_FLOOR = 0.4;

/**
 * How much attention matters for this task. Hard tasks (maths, physics) lose
 * more speed when attention drops, so it pays to do them while fresh; easy and
 * mechanical tasks barely notice. k = 0.30 for 1/5, 0.50 for 5/5.
 */
export function attentionSensitivity(difficulty: number): number {
  return 0.25 + 0.075 * (clamp(difficulty, 1, 5) - 1);
}

/**
 * Productivity multiplier at attention A: 1 at A = 1, 1 - k * (1 - A) at A.
 * With k = 0.5 (5/5 task) an exhausted student needs ~43% longer; with k = 0.3
 * (1/5 task) only ~22%.
 */
export function productivity(a: number, k = 0.3): number {
  return 1 - clamp(k, 0, 1) * (1 - clamp(a, 0, 1));
}

/**
 * Attention a task must be started at. Hard tasks (difficulty >= 4) wait for a
 * fresh mind; "must do" tasks (priority 1) get a stricter bar so the important
 * work is not postponed into the tired tail of the evening.
 */
export function startBarrier(m: ModelParams, task: Task): number {
  if (m.hardMinAttention <= 0) return 0;
  const hard = task.difficulty >= m.hardDifficulty;
  let bar = hard ? m.hardMinAttention : 0;
  if (task.priority === 1) bar = Math.max(bar, hard ? m.hardMinAttention + 0.1 : 0.5);
  return Math.min(0.95, bar);
}

/**
 * How much a task is worth finishing early. "必做" and hard tasks carry the
 * most weight, optional easy ones almost none. Used as w_i in the objective
 * J + lambda * sum(w_i * C_i) / sum(w), i.e. lambda prices *weighted mean*
 * completion time so the strength of the emphasis does not drift with the
 * number of tasks.
 */
export function importanceWeight(task: Task): number {
  const byPriority = task.priority === 1 ? 1 : task.priority === 2 ? 0.4 : 0.12;
  const byDifficulty = 0.5 + 0.5 * ((clamp(task.difficulty, 1, 5) - 1) / 4);
  return byPriority * byDifficulty;
}

/**
 * lambda for the three emphasis levels offered in the UI, calibrated on the
 * 8-task and 12-task sample sets: 1 costs ~1-2% makespan and puts the must-do
 * block inside the first half of the evening, 7 costs ~4-5% and puts it at
 * the very front.
 */
export function emphasisLambda(level: number): number {
  if (level <= 0) return 0;
  return level >= 2 ? 7 : 1;
}

/** Cognitive load in [0.08, 1]; a 5/5 writing task is a full battery per 60 min. */
export function loadOf(task: Task): number {
  const l = 0.2 + 0.7 * ((task.difficulty - 1) / 4) + KIND_LOAD[task.kind];
  return clamp(l, 0.08, 1);
}

/** Attention lost by doing the task, independent of wall-clock time. */
export function drainOf(task: Task, m: ModelParams): number {
  return (loadOf(task) * task.minutes) / m.drainK;
}

/** Exponential recovery with a warm-up: the first minutes back only undo the context switch. */
export function recover(a: number, minutes: number, m: ModelParams): number {
  const effective = Math.max(0, minutes - m.breakWarmup);
  return 1 - (1 - a) * Math.exp(-effective / m.recoverTau);
}

/**
 * Cost of doing a task right after 'prev', starting at attention a.
 * wall is the real minutes it takes; switch is the interference charge.
 * minutes is the nominal effort (the pace multiplier is applied by the caller).
 */
export function stepCost(
  prev: Task | null,
  task: Task,
  minutes: number,
  a: number,
  m: ModelParams,
): { wall: number; aEnd: number; pAvg: number; switchCost: number } {
  const aEnd = Math.max(m.aFloor, a - (loadOf(task) * minutes) / m.drainK);
  const pAvg = productivity((a + aEnd) / 2, attentionSensitivity(task.difficulty));
  const wall = minutes / pAvg;
  const switchCost = prev ? interferenceCost(prev, task, m) : 0;
  return { wall, aEnd, pAvg, switchCost };
}

/**
 * Interference in equivalent minutes when a task follows another.
 * Never negative: a mechanical task can cancel a bad transition, not create time.
 */
export function interferenceCost(prev: Task, next: Task, m: ModelParams): number {
  const sim = subjectSimilarity(prev.subject, next.subject);
  const whiplash = clamp((prev.difficulty + next.difficulty - 7) / 3, 0, 1);
  const bonus = next.kind === "mechanical" ? m.mechanicalBonus : 0;
  return Math.max(0, m.interference * sim + m.whiplash * whiplash - bonus);
}

/**
 * A break is mandatory once attention hits the floor, unless what is left is short.
 * remainingNominal is the sum of remaining estimated minutes (pace applied).
 */
export function mustBreak(a: number, remainingNominal: number, m: ModelParams): boolean {
  return a <= m.aFloor + 1e-9 && remainingNominal > m.microWork;
}

export function modelFor(settings: Settings): ModelParams {
  return {
    aFloor: A_FLOOR,
    pBase: 0.7,
    pSlope: 0.3,
    drainK: Math.max(20, settings.maxContinuous),
    recoverTau: 12,
    breakWarmup: 2,
    breakOptions: [10, 15, 20, 25, 30],
    interference: settings.weights.interference,
    whiplash: settings.weights.whiplash,
    mechanicalBonus: settings.weights.mechanicalBonus,
    microWork: 8,
    rework: 0.6,
    hardDifficulty: 4,
    hardMinAttention: settings.protectHard === false ? 0 : 0.6,
  };
}

/** Circadian prior for the starting attention, used when the user does not override it. */
export function circadianAttention(date: Date): number {
  const h = date.getHours() + date.getMinutes() / 60;
  const points: Array<[number, number]> = [
    [0, 0.5],
    [6, 0.55],
    [8, 0.8],
    [10, 0.95],
    [12, 0.8],
    [14, 0.6],
    [16, 0.72],
    [19, 0.9],
    [21, 0.85],
    [23, 0.6],
    [24, 0.5],
  ];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i - 1];
    const [x2, y2] = points[i];
    if (h <= x2) {
      const k = (h - x1) / (x2 - x1);
      return clamp(y1 + (y2 - y1) * k, A_FLOOR, 1);
    }
  }
  return 0.7;
}

export function initialAttention(settings: Settings, at: Date): number {
  if (settings.initialAttentionMode === "manual") {
    return clamp(settings.initialAttention, A_FLOOR, 1);
  }
  return circadianAttention(at);
}

export function attentionLabel(a: number): string {
  if (a >= 0.9) return "清醒";
  if (a >= 0.75) return "正常";
  if (a >= 0.6) return "有点累";
  if (a >= 0.5) return "明显疲劳";
  if (a > A_FLOOR + 0.01) return "快撑不住";
  return "需要休息";
}
