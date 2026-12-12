import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyPace, nextAttention, observePace } from "../core/calibrate";
import { attentionSensitivity, modelFor, productivity, recover } from "../core/model";
import { makeCtx, planForOrder } from "../core/plan";
import { createSession, remainingTasks, solveParams, summaryOf } from "../core/session";
import type { ReviewAfterTask, SessionState } from "../core/session";
import { clearSession, loadHistory, loadSession, saveHistory, saveSession } from "../core/storage";
import { solveAsync } from "../core/solveClient";
import type { Settings, Task } from "../core/types";

/** 页面关闭期间最多补算多久（超过这个缺口视为人不在桌前）。 */
const GAP_CREDIT_MS = 15 * 60 * 1000;
let segStart = Date.now();
let bootNotice: string | null = null;

function isCounting(s: SessionState | null): boolean {
  return !!s && s.phase === "focus" && !!s.currentTaskId && !s.paused && !s.breakUntil;
}

function foldElapsed(s: SessionState): SessionState {
  if (!isCounting(s)) return s;
  const t = Date.now();
  const d = t - segStart;
  segStart = t;
  if (d <= 0) return s;
  return { ...s, accumulated: s.accumulated + d };
}

export interface SessionApi {
  state: SessionState | null;
  now: number;
  elapsedMs: number;
  breakRemainingMs: number;
  busy: boolean;
  error: string | null;
  awayNotice: string | null;
  begin(tasks: Task[], settings: Settings): Promise<void>;
  beginFocus(): void;
  completeTask(focus?: number): Promise<void>;
  skipTask(): Promise<void>;
  startBreak(minutes: number): void;
  endBreak(early: boolean): Promise<void>;
  skipBreak(): void;
  togglePause(): void;
  dismissReview(): Promise<void>;
  startNext(): void;
  editTasks(tasks: Task[]): Promise<void>;
  discard(): void;
  clearNotice(): void;
}

export function useSession(): SessionApi {
  const [state, setStateRaw] = useState<SessionState | null>(() => {
    const loaded = loadSession();
    if (!loaded) return null;
    const t = Date.now();
    const gap = t - (loaded.lastSeen || t);
    segStart = t;
    // 计时按墙钟走：切走页面、锁屏、关掉再打开都接着算。只有超过 15 分钟的缺口视为人不在桌前，不再补算。
    if (gap > 0 && isCounting(loaded) && gap <= GAP_CREDIT_MS) {
      return { ...loaded, accumulated: loaded.accumulated + gap };
    }
    if (gap > GAP_CREDIT_MS && isCounting(loaded)) {
      bootNotice =
        "页面关闭期间约有 " + Math.round(gap / 60000) + " 分钟（超过 15 分钟）未计入当前任务，进度从保存处继续。";
    }
    return loaded;
  });
  const stateRef = useRef<SessionState | null>(state);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [awayNotice, setAwayNotice] = useState<string | null>(null);

  const setState = useCallback((next: SessionState | null) => {
    stateRef.current = next;
    setStateRaw(next);
    if (next) saveSession({ ...next, updatedAt: Date.now(), lastSeen: Date.now() });
    else clearSession();
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      const s = stateRef.current;
      if (!s) return;
      const folded = foldElapsed(s);
      // Push the folded time into React state as well: segStart moved forward, so
      // leaving the old accumulated value in state would make the timer jump back.
      if (folded !== s) setStateRaw(folded);
      saveSession({ ...folded, updatedAt: Date.now(), lastSeen: Date.now() });
    }, 4000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onVis = () => {
      const s = stateRef.current;
      if (!s) return;
      // 只把已流逝的计时段落盘；不重置 segStart，页面隐藏期间的时间照常计入。
      const folded = foldElapsed(s);
      if (folded !== s) {
        stateRef.current = folded;
        setStateRaw(folded);
      }
      saveSession({ ...folded, updatedAt: Date.now(), lastSeen: Date.now() });
      setNow(Date.now());
    };
    document.addEventListener("visibilitychange", onVis);
    const onUnload = () => {
      const s = stateRef.current;
      if (!s) return;
      saveSession({ ...foldElapsed(s), updatedAt: Date.now(), lastSeen: Date.now() });
    };
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, []);

  useEffect(() => {
    if (!bootNotice) return;
    setAwayNotice(bootNotice);
    bootNotice = null;
  }, []);

  const elapsedMs = useMemo(() => {
    const s = state;
    if (!s) return 0;
    if (isCounting(s)) return s.accumulated + Math.max(0, now - segStart);
    return s.accumulated;
  }, [state, now]);

  const breakRemainingMs = state?.breakUntil ? Math.max(0, state.breakUntil - now) : 0;

  const doReplan = useCallback(
    async (
      s: SessionState,
      at: number,
      opts?: { aNow?: number; history?: SessionState["history"]; autoStart?: boolean },
    ): Promise<SessionState> => {
      const seed: SessionState = opts?.aNow !== undefined ? { ...s, aNow: opts.aNow } : s;
      const history = opts?.history ?? seed.history;
      const tasks = remainingTasks(seed);
      if (tasks.length === 0) {
        const summary = summaryOf({ ...seed, history }, at);
        saveHistory([...loadHistory(), summary].slice(-40));
        return {
          ...seed,
          history,
          phase: "done",
          finishAt: at,
          summary,
          currentTaskId: null,
          paused: false,
          breakUntil: null,
          breakLength: 0,
          plan: null,
          planIds: [],
        };
      }
      setBusy(true);
      try {
        const out = await solveAsync(tasks, solveParams(seed, tasks), at);
        const ids = out.plan.order.map((i) => tasks[i].id);
        const start = !!opts?.autoStart;
        return {
          ...seed,
          history,
          phase: seed.phase === "plan" ? "plan" : "focus",
          plan: out.plan,
          planIds: ids,
          solve: out.result,
          planAt: at,
          currentTaskId: start ? (ids[0] ?? null) : null,
          accumulated: 0,
          paused: false,
          breakUntil: null,
          breakLength: 0,
        };
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return seed;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  /**
   * Keeps the planned task order but forbids a leading break, so the user actually
   * starts the next item instead of being told to rest again.
   */
  const continueWithoutBreak = useCallback((base: SessionState, at: number): SessionState | null => {
    const tasks = remainingTasks(base);
    const order = base.planIds.map((id) => tasks.findIndex((t) => t.id === id)).filter((i) => i >= 0);
    if (!base.plan || tasks.length === 0 || order.length !== tasks.length) return null;
    const ctx = makeCtx(tasks, solveParams(base, tasks));
    const plan = planForOrder(ctx, order, at, { noBreakAtStart: true });
    const ids = plan.order.map((i) => tasks[i].id);
    return {
      ...base,
      plan,
      planIds: ids,
      planAt: at,
      solve: base.solve ? { ...base.solve, order: plan.order, cost: plan.cost, proven: false, gap: null } : null,
      currentTaskId: ids[0] ?? null,
      accumulated: 0,
    };
  }, []);

  const begin = useCallback(
    async (tasks: Task[], settings: Settings) => {
      setError(null);
      const s0 = createSession(tasks, settings, Date.now());
      const s1 = await doReplan(s0, Date.now());
      setState({ ...s1, aNow: s1.aNow });
    },
    [doReplan, setState],
  );

  const beginFocus = useCallback(() => {
    const s = stateRef.current;
    if (!s || !s.plan) return;
    const first = s.plan.steps[0];
    if (first && first.kind === "break") {
      setState({ ...s, phase: "focus", paused: false });
      return;
    }
    segStart = Date.now();
    setState({ ...s, phase: "focus", currentTaskId: s.planIds[0] ?? null, accumulated: 0, paused: false });
  }, [setState]);

  const completeTask = useCallback(
    async (focus?: number) => {
      const raw = stateRef.current;
      if (!raw) return;
      const s = foldElapsed(raw);
      const step = s.plan?.steps[0];
      const task = s.tasks.find((t) => t.id === s.currentTaskId);
      if (!step || !task) return;
      const wall = Math.max(0.5, s.accumulated / 60000);
      const pAvg = productivity((step.aStart + step.aEnd) / 2, attentionSensitivity(task.difficulty));
      const obs = observePace(s.calibration, task, wall, pAvg);
      const cal = applyPace(s.calibration, task, obs);
      const aNew = nextAttention(step.aStart, step.aEnd, wall, step.minutes, focus);
      const at = Date.now();
      const result = {
        id: task.id,
        planned: step.minutes,
        actual: Math.round(wall * 10) / 10,
        aStart: step.aStart,
        aEnd: aNew,
        focus,
        at,
      };
      const oldIds = s.planIds.slice(1);
      const finishBefore = s.plan ? s.plan.finishAt : null;
      const next: SessionState = {
        ...s,
        calibration: cal,
        results: [...s.results, result],
        currentTaskId: null,
        accumulated: 0,
        paused: false,
        history: [...s.history, { at, kind: "done", taskId: task.id, minutes: result.actual }],
      };
      const replanned = await doReplan(next, at, { aNow: aNew });
      const review: ReviewAfterTask = {
        taskId: task.id,
        subject: task.subject,
        title: task.title,
        planned: step.minutes,
        actual: result.actual,
        focus,
        aStart: step.aStart,
        aEnd: aNew,
        orderChanged: oldIds.join("|") !== replanned.planIds.join("|"),
        oldOrderIds: oldIds,
        newOrderIds: replanned.planIds,
        finishBefore,
        finishAfter: replanned.plan?.finishAt ?? null,
        paceBefore: s.calibration.pace[task.subject] ?? 1,
        paceAfter: cal.pace[task.subject] ?? 1,
        nextIsBreak: replanned.plan?.steps[0]?.kind === "break",
        nextBreakMinutes: replanned.plan?.steps[0]?.kind === "break" ? replanned.plan.steps[0].minutes : 0,
        done: replanned.phase === "done",
      };
      setState({ ...replanned, review });
    },
    [doReplan, setState],
  );

  const skipTask = useCallback(async () => {
    const raw = stateRef.current;
    if (!raw) return;
    const s = raw;
    const task = s.tasks.find((t) => t.id === s.currentTaskId);
    const step = s.plan?.steps[0];
    if (!task || !step) return;
    const at = Date.now();
    const result = {
      id: task.id,
      planned: step.minutes,
      actual: 0,
      aStart: step.aStart,
      aEnd: step.aEnd,
      at,
      skipped: true,
    };
    const next: SessionState = {
      ...s,
      results: [...s.results, result],
      currentTaskId: null,
      accumulated: 0,
      paused: false,
      history: [...s.history, { at, kind: "skip", taskId: task.id }],
    };
    const replanned = await doReplan(next, at);
    setState(replanned);
  }, [doReplan, setState]);

  const startBreak = useCallback(
    (minutes: number) => {
      const s = stateRef.current;
      if (!s) return;
      const folded = foldElapsed(s);
      const at = Date.now();
      setState({
        ...folded,
        paused: false,
        breakUntil: at + minutes * 60000,
        breakLength: minutes,
        history: [...folded.history, { at, kind: "break", minutes }],
      });
    },
    [setState],
  );

  const endBreak = useCallback(
    async (early: boolean) => {
      const s = stateRef.current;
      if (!s) return;
      const length = s.breakLength || 0;
      const start = (s.breakUntil ?? Date.now()) - length * 60000;
      const spent = early ? Math.max(0, (Date.now() - start) / 60000) : length;
      const aNow = recover(s.aNow, spent, modelFor(s.settings));
      const at = Date.now();
      segStart = at;
      const next: SessionState = { ...s, aNow, breakUntil: null, breakLength: 0, paused: false };
      if (s.currentTaskId) {
        setState(next);
        return;
      }
      // The break just taken must count: continue with the next task in the planned
      // order instead of letting the solver propose yet another break (which read as
      // "the button did nothing").
      const continued = continueWithoutBreak(next, at);
      if (continued) {
        setState(continued);
        return;
      }
      const replanned = await doReplan(next, at, { autoStart: true, aNow });
      setState(replanned);
    },
    [continueWithoutBreak, doReplan, setState],
  );

  const skipBreak = useCallback(() => {
    const s = stateRef.current;
    if (!s) return;
    const at = Date.now();
    const next: SessionState = { ...s, breakUntil: null, breakLength: 0, paused: false };
    if (s.currentTaskId) {
      segStart = at;
      setState(next);
      return;
    }
    // Between two tasks the plan wants a break. Honouring "skip" means keeping the
    // planned order but forbidding a leading break -- simply replanning would just
    // propose the same break again and trap the user in a loop.
    segStart = at;
    const continued = continueWithoutBreak(next, at);
    if (continued) {
      setState({ ...continued, history: [...next.history, { at, kind: "replan", note: "跳过休息，直接开始下一项" }] });
      return;
    }
    void doReplan(next, at, { autoStart: true }).then(setState);
  }, [continueWithoutBreak, doReplan, setState]);

  // auto-finish the break when the countdown hits zero
  useEffect(() => {
    if (!state?.breakUntil) return;
    if (now < state.breakUntil) return;
    void endBreak(false);
  }, [now, state?.breakUntil, endBreak]);

  const togglePause = useCallback(() => {
    const s = stateRef.current;
    if (!s) return;
    if (s.paused) {
      segStart = Date.now();
      setState({ ...s, paused: false });
    } else {
      const folded = foldElapsed(s);
      setState({ ...folded, paused: true });
    }
  }, [setState]);

  const dismissReview = useCallback(async () => {
    const s = stateRef.current;
    if (!s) return;
    const next: SessionState = { ...s, review: null };
    const first = next.plan?.steps[0];
    if (next.phase === "focus" && first) {
      if (first.kind === "break") {
        // The plan asks for rest right after the finished item: start the countdown
        // instead of waiting for another click.
        const at = Date.now();
        setState({
          ...next,
          paused: false,
          breakUntil: at + first.minutes * 60000,
          breakLength: first.minutes,
          history: [...next.history, { at, kind: "break", minutes: first.minutes }],
        });
        return;
      }
      segStart = Date.now();
      next.currentTaskId = next.planIds[0] ?? null;
      next.accumulated = 0;
      next.paused = false;
    }
    setState(next);
  }, [setState]);

  const startNext = useCallback(() => {
    const s = stateRef.current;
    if (!s) return;
    if (!s.plan || s.plan.steps[0]?.kind !== "work") return;
    segStart = Date.now();
    setState({ ...s, currentTaskId: s.planIds[0] ?? null, accumulated: 0, paused: false });
  }, [setState]);

  const editTasks = useCallback(
    async (tasks: Task[]) => {
      const s = stateRef.current;
      if (!s) return;
      const handled = new Set(s.results.map((r) => r.id));
      const next: SessionState = {
        ...s,
        tasks: [...s.tasks.filter((t) => handled.has(t.id)), ...tasks.filter((t) => !handled.has(t.id))],
      };
      const replanned = await doReplan(next, Date.now());
      setState(replanned);
    },
    [doReplan, setState],
  );

  const discard = useCallback(() => setState(null), [setState]);
  const clearNotice = useCallback(() => setAwayNotice(null), []);

  return {
    state,
    now,
    elapsedMs,
    breakRemainingMs,
    busy,
    error,
    awayNotice,
    begin,
    beginFocus,
    completeTask,
    skipTask,
    startBreak,
    endBreak,
    skipBreak,
    togglePause,
    dismissReview,
    startNext,
    editTasks,
    discard,
    clearNotice,
  };
}
