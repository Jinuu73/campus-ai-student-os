/**
 * Pure Pomodoro & Focus Mode state machine and persistence utilities.
 */

export type PomodoroMode = 'focus' | 'break';
export type FocusDisplayMode = 'inline' | 'minimized' | 'overlay';

export const FOCUS_DURATION_SECONDS = 25 * 60;
export const BREAK_DURATION_SECONDS = 5 * 60;

export interface PomodoroTimerState {
  mode: PomodoroMode;
  isRunning: boolean;
  remainingSeconds: number;
  targetEndMs: number | null;
  displayMode: FocusDisplayMode;
  widgetDismissed: boolean;
  ambientSound: boolean;
  focusSubjectLabel: string;
}

export function getDurationForMode(mode: PomodoroMode): number {
  return mode === 'focus' ? FOCUS_DURATION_SECONDS : BREAK_DURATION_SECONDS;
}

export function createInitialPomodoroState(): PomodoroTimerState {
  return {
    mode: 'focus',
    isRunning: false,
    remainingSeconds: FOCUS_DURATION_SECONDS,
    targetEndMs: null,
    displayMode: 'inline',
    widgetDismissed: false,
    ambientSound: false,
    focusSubjectLabel: '',
  };
}

export function computeRemainingSeconds(
  state: PomodoroTimerState,
  nowMs: number = Date.now()
): number {
  const maxSeconds = getDurationForMode(state.mode);
  if (state.isRunning && state.targetEndMs !== null && Number.isFinite(state.targetEndMs)) {
    const diffMs = state.targetEndMs - nowMs;
    if (diffMs <= 0) return 0;
    return Math.min(maxSeconds, Math.ceil(diffMs / 1000));
  }
  const safeRemaining = Number.isFinite(state.remainingSeconds)
    ? Math.floor(state.remainingSeconds)
    : maxSeconds;
  return Math.max(0, Math.min(maxSeconds, safeRemaining));
}

export function startOrResumePomodoro(
  state: PomodoroTimerState,
  nowMs: number = Date.now()
): PomodoroTimerState {
  const baseRemaining =
    state.remainingSeconds > 0 ? state.remainingSeconds : getDurationForMode(state.mode);
  const clamped = Math.min(getDurationForMode(state.mode), Math.max(1, Math.floor(baseRemaining)));

  return {
    ...state,
    isRunning: true,
    remainingSeconds: clamped,
    targetEndMs: nowMs + clamped * 1000,
    widgetDismissed: false,
  };
}

export function pausePomodoro(
  state: PomodoroTimerState,
  nowMs: number = Date.now()
): PomodoroTimerState {
  const remaining = computeRemainingSeconds(state, nowMs);
  return {
    ...state,
    isRunning: false,
    remainingSeconds: remaining,
    targetEndMs: null,
  };
}

export function togglePomodoro(
  state: PomodoroTimerState,
  nowMs: number = Date.now()
): PomodoroTimerState {
  return state.isRunning ? pausePomodoro(state, nowMs) : startOrResumePomodoro(state, nowMs);
}

export function resetPomodoro(state: PomodoroTimerState): PomodoroTimerState {
  return {
    ...state,
    isRunning: false,
    remainingSeconds: getDurationForMode(state.mode),
    targetEndMs: null,
  };
}

export function switchPomodoroMode(
  state: PomodoroTimerState,
  nextMode: PomodoroMode
): PomodoroTimerState {
  return {
    ...state,
    mode: nextMode,
    isRunning: false,
    remainingSeconds: getDurationForMode(nextMode),
    targetEndMs: null,
  };
}

export function completePomodoroCycle(state: PomodoroTimerState): {
  nextState: PomodoroTimerState;
  completedFocusSession: boolean;
  completedBreakSession: boolean;
} {
  if (state.mode === 'focus') {
    return {
      completedFocusSession: true,
      completedBreakSession: false,
      nextState: {
        ...state,
        mode: 'break',
        isRunning: false,
        remainingSeconds: BREAK_DURATION_SECONDS,
        targetEndMs: null,
      },
    };
  }

  return {
    completedFocusSession: false,
    completedBreakSession: true,
    nextState: {
      ...state,
      mode: 'focus',
      isRunning: false,
      remainingSeconds: FOCUS_DURATION_SECONDS,
      targetEndMs: null,
    },
  };
}

export function reconcilePomodoroOnTickOrHydrate(
  state: PomodoroTimerState,
  nowMs: number = Date.now()
): {
  nextState: PomodoroTimerState;
  remainingSeconds: number;
  completedFocusSession: boolean;
  completedBreakSession: boolean;
} {
  const remaining = computeRemainingSeconds(state, nowMs);
  if (state.isRunning && remaining <= 0) {
    const completed = completePomodoroCycle(state);
    return {
      nextState: completed.nextState,
      remainingSeconds: completed.nextState.remainingSeconds,
      completedFocusSession: completed.completedFocusSession,
      completedBreakSession: completed.completedBreakSession,
    };
  }

  if (remaining !== state.remainingSeconds) {
    return {
      nextState: {
        ...state,
        remainingSeconds: remaining,
      },
      remainingSeconds: remaining,
      completedFocusSession: false,
      completedBreakSession: false,
    };
  }

  return {
    nextState: state,
    remainingSeconds: remaining,
    completedFocusSession: false,
    completedBreakSession: false,
  };
}

export function setFocusDisplayMode(
  state: PomodoroTimerState,
  displayMode: FocusDisplayMode
): PomodoroTimerState {
  return {
    ...state,
    displayMode,
    widgetDismissed: displayMode === 'inline' ? state.widgetDismissed : false,
  };
}

export function dismissFloatingFocusWidget(state: PomodoroTimerState): PomodoroTimerState {
  return {
    ...state,
    displayMode: 'inline',
    widgetDismissed: true,
  };
}

export function hasActiveOrPausedSession(
  state: PomodoroTimerState,
  nowMs: number = Date.now()
): boolean {
  if (state.isRunning) return true;
  const remaining = computeRemainingSeconds(state, nowMs);
  return remaining > 0 && remaining < getDurationForMode(state.mode);
}

export function shouldShowFloatingFocusWidget(
  state: PomodoroTimerState,
  activeTab: string,
  nowMs: number = Date.now()
): boolean {
  if (state.displayMode === 'overlay') {
    return false;
  }
  if (state.widgetDismissed) {
    return false;
  }
  if (state.displayMode === 'minimized') {
    return true;
  }
  // Inline mode automatically surfaces a compact floating widget when navigating away from planner with an active/paused session
  return activeTab !== 'planner' && hasActiveOrPausedSession(state, nowMs);
}

export function formatPomodoroClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computePomodoroProgressPercent(
  mode: PomodoroMode,
  remainingSeconds: number
): number {
  const total = getDurationForMode(mode);
  if (total <= 0) return 0;
  const clampedRemaining = Math.max(0, Math.min(total, remainingSeconds));
  return Math.round(((total - clampedRemaining) / total) * 100);
}

export function getPomodoroStorageKey(uid: string): string {
  const safeUid = (uid || 'anonymous').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `campus_ai_focus_timer_${safeUid}`;
}

export function serializePomodoroState(state: PomodoroTimerState): string {
  return JSON.stringify(state);
}

export function deserializePomodoroState(
  raw: string | null,
  nowMs: number = Date.now()
): {
  state: PomodoroTimerState;
  completedFocusSession: boolean;
} {
  const fallback = createInitialPomodoroState();
  if (!raw) {
    return { state: fallback, completedFocusSession: false };
  }

  try {
    const parsed = JSON.parse(raw) as Partial<PomodoroTimerState>;
    const mode: PomodoroMode = parsed.mode === 'break' ? 'break' : 'focus';
    const maxSeconds = getDurationForMode(mode);
    const displayMode: FocusDisplayMode =
      parsed.displayMode === 'overlay' || parsed.displayMode === 'minimized'
        ? parsed.displayMode
        : 'inline';
    const isRunning = Boolean(parsed.isRunning);
    const rawRemaining =
      typeof parsed.remainingSeconds === 'number' && Number.isFinite(parsed.remainingSeconds)
        ? Math.max(0, Math.min(maxSeconds, Math.floor(parsed.remainingSeconds)))
        : maxSeconds;
    const targetEndMs =
      isRunning && typeof parsed.targetEndMs === 'number' && Number.isFinite(parsed.targetEndMs)
        ? parsed.targetEndMs
        : null;

    const hydrated: PomodoroTimerState = {
      mode,
      isRunning: isRunning && targetEndMs !== null,
      remainingSeconds: rawRemaining,
      targetEndMs,
      displayMode,
      widgetDismissed: Boolean(parsed.widgetDismissed),
      ambientSound: Boolean(parsed.ambientSound),
      focusSubjectLabel:
        typeof parsed.focusSubjectLabel === 'string'
          ? parsed.focusSubjectLabel.slice(0, 60)
          : '',
    };

    const reconciled = reconcilePomodoroOnTickOrHydrate(hydrated, nowMs);
    return {
      state: reconciled.nextState,
      completedFocusSession: reconciled.completedFocusSession,
    };
  } catch {
    return { state: fallback, completedFocusSession: false };
  }
}
