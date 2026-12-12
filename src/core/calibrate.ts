import { A_FLOOR, clamp } from "./model";
import type { Task } from "./types";

/**
 * Personal pace per subject: 1 means "your own estimate was right".
 * Learned from actual minutes, with the attention effect divided out so a
 * tired evening does not permanently inflate your estimates.
 */
export interface Calibration {
  pace: Record<string, number>;
  counts: Record<string, number>;
}

export function emptyCalibration(): Calibration {
  return { pace: {}, counts: {} };
}

export function paceFor(cal: Calibration, subject: string): number {
  return cal.pace[subject] ?? 1;
}

export function paceVector(cal: Calibration, tasks: Task[]): number[] {
  return tasks.map((t) => paceFor(cal, t.subject));
}

export interface Observation {
  /** Pace multiplier implied by this task. */
  q: number;
  /** Learned multiplier after the update. */
  pace: number;
  /** How much this observation moved the estimate. */
  weight: number;
}

/**
 * q = actual * p / estimate: the productivity factor is removed so that only
 * the "my estimates are off by X" part is learned.
 */
export function observePace(cal: Calibration, task: Task, actualWall: number, pAvg: number): Observation {
  const q = clamp((actualWall * pAvg) / Math.max(1, task.minutes), 0.35, 2.5);
  const n = cal.counts[task.subject] ?? 0;
  const weight = Math.max(0.2, 0.6 / (n + 1));
  const prev = cal.pace[task.subject] ?? 1;
  const pace = prev + (q - prev) * weight;
  return { q, pace, weight };
}

export function applyPace(cal: Calibration, task: Task, obs: Observation): Calibration {
  return {
    pace: { ...cal.pace, [task.subject]: obs.pace },
    counts: { ...cal.counts, [task.subject]: (cal.counts[task.subject] ?? 0) + 1 },
  };
}

/**
 * Attention after a task: the realised minutes imply an average productivity,
 * which implies an average attention; doubling it around the starting point
 * gives an end-of-task estimate. Shrunk toward the model so one weird task
 * cannot flip the whole evening.
 */
export function nextAttention(aStart: number, aModel: number, actualWall: number, plannedWall: number, focus?: number): number {
  const pObs = plannedWall > 0 ? clamp(plannedWall / Math.max(1, actualWall), 0.82, 1) : 1;
  const aAvgObs = (pObs - 0.7) / 0.3;
  const aEndObs = clamp(2 * aAvgObs - aStart, A_FLOOR, 1);
  let a = 0.6 * aEndObs + 0.4 * aModel;
  if (focus !== undefined) {
    const aFocus = 0.45 + 0.1375 * (clamp(focus, 1, 5) - 1);
    a = 0.75 * a + 0.25 * aFocus;
  }
  return clamp(a, A_FLOOR, 1);
}
