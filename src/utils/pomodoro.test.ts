import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BREAK_DURATION_SECONDS,
  FOCUS_DURATION_SECONDS,
  computePomodoroProgressPercent,
  computeRemainingSeconds,
  createInitialPomodoroState,
  deserializePomodoroState,
  dismissFloatingFocusWidget,
  formatPomodoroClock,
  pausePomodoro,
  reconcilePomodoroOnTickOrHydrate,
  resetPomodoro,
  serializePomodoroState,
  setFocusDisplayMode,
  shouldShowFloatingFocusWidget,
  startOrResumePomodoro,
  switchPomodoroMode,
} from './pomodoro';

test('initializes focus timer at 25:00 in inline mode', () => {
  const initial = createInitialPomodoroState();
  assert.equal(initial.mode, 'focus');
  assert.equal(initial.isRunning, false);
  assert.equal(initial.remainingSeconds, FOCUS_DURATION_SECONDS);
  assert.equal(formatPomodoroClock(initial.remainingSeconds), '25:00');
  assert.equal(computePomodoroProgressPercent(initial.mode, initial.remainingSeconds), 0);
});

test('tracks elapsed wall-clock time accurately across start, pause, and resume', () => {
  const t0 = 1_700_000_000_000;
  const started = startOrResumePomodoro(createInitialPomodoroState(), t0);

  assert.equal(started.isRunning, true);
  assert.equal(started.targetEndMs, t0 + FOCUS_DURATION_SECONDS * 1000);
  assert.equal(computeRemainingSeconds(started, t0 + 90_000), 1410);
  assert.equal(formatPomodoroClock(computeRemainingSeconds(started, t0 + 90_000)), '23:30');

  const paused = pausePomodoro(started, t0 + 90_000);
  assert.equal(paused.isRunning, false);
  assert.equal(paused.targetEndMs, null);
  assert.equal(paused.remainingSeconds, 1410);

  // Time passes while paused -> remaining stays 1410
  assert.equal(computeRemainingSeconds(paused, t0 + 500_000), 1410);

  const resumed = startOrResumePomodoro(paused, t0 + 500_000);
  assert.equal(resumed.isRunning, true);
  assert.equal(resumed.targetEndMs, t0 + 500_000 + 1410 * 1000);
});

test('completes focus session cleanly once and transitions to 5-minute break', () => {
  const t0 = 1_700_000_000_000;
  const started = startOrResumePomodoro(createInitialPomodoroState(), t0);

  const midTick = reconcilePomodoroOnTickOrHydrate(started, t0 + 600_000);
  assert.equal(midTick.completedFocusSession, false);
  assert.equal(midTick.remainingSeconds, 900);
  assert.equal(midTick.nextState.isRunning, true);

  const endTick = reconcilePomodoroOnTickOrHydrate(midTick.nextState, t0 + FOCUS_DURATION_SECONDS * 1000);
  assert.equal(endTick.completedFocusSession, true);
  assert.equal(endTick.completedBreakSession, false);
  assert.equal(endTick.nextState.mode, 'break');
  assert.equal(endTick.nextState.isRunning, false);
  assert.equal(endTick.nextState.remainingSeconds, BREAK_DURATION_SECONDS);

  // Subsequent ticks do not double-complete
  const afterTick = reconcilePomodoroOnTickOrHydrate(endTick.nextState, t0 + FOCUS_DURATION_SECONDS * 1000 + 5000);
  assert.equal(afterTick.completedFocusSession, false);
});

test('completes break session without counting as a focus completion', () => {
  const t0 = 1_700_000_000_000;
  const onBreak = switchPomodoroMode(createInitialPomodoroState(), 'break');
  assert.equal(onBreak.remainingSeconds, BREAK_DURATION_SECONDS);

  const startedBreak = startOrResumePomodoro(onBreak, t0);
  const finishedBreak = reconcilePomodoroOnTickOrHydrate(
    startedBreak,
    t0 + BREAK_DURATION_SECONDS * 1000
  );

  assert.equal(finishedBreak.completedFocusSession, false);
  assert.equal(finishedBreak.completedBreakSession, true);
  assert.equal(finishedBreak.nextState.mode, 'focus');
  assert.equal(finishedBreak.nextState.remainingSeconds, FOCUS_DURATION_SECONDS);
  assert.equal(finishedBreak.nextState.isRunning, false);
});

test('controls floating mini widget visibility across tabs and overlay/minimize modes', () => {
  const t0 = 1_700_000_000_000;
  let state = createInitialPomodoroState();

  // Idle inline -> hidden on all tabs
  assert.equal(shouldShowFloatingFocusWidget(state, 'planner', t0), false);
  assert.equal(shouldShowFloatingFocusWidget(state, 'notes', t0), false);

  // Running inline -> hidden on planner (inline clock is visible), shown on other tabs
  state = startOrResumePomodoro(state, t0);
  assert.equal(shouldShowFloatingFocusWidget(state, 'planner', t0), false);
  assert.equal(shouldShowFloatingFocusWidget(state, 'dashboard', t0), true);
  assert.equal(shouldShowFloatingFocusWidget(state, 'tutor', t0), true);

  // Overlay mode -> floating mini widget stays hidden while overlay is open
  state = setFocusDisplayMode(state, 'overlay');
  assert.equal(shouldShowFloatingFocusWidget(state, 'notes', t0), false);

  // Minimize from overlay -> floating mini widget appears even on planner
  state = setFocusDisplayMode(state, 'minimized');
  assert.equal(shouldShowFloatingFocusWidget(state, 'planner', t0), true);
  assert.equal(shouldShowFloatingFocusWidget(state, 'notes', t0), true);

  // Dismissing hides floating widget until resumed or overlay/minimize toggled again
  state = dismissFloatingFocusWidget(state);
  assert.equal(shouldShowFloatingFocusWidget(state, 'notes', t0), false);
});

test('serializes and hydrates timer state safely across reload including expired focus session', () => {
  const t0 = 1_700_000_000_000;
  let state = startOrResumePomodoro(
    { ...createInitialPomodoroState(), focusSubjectLabel: 'CS 301' },
    t0
  );
  state = setFocusDisplayMode(state, 'minimized');

  const raw = serializePomodoroState(state);

  // Reload 10 minutes later -> still running with 15:00 remaining
  const midReload = deserializePomodoroState(raw, t0 + 10 * 60 * 1000);
  assert.equal(midReload.completedFocusSession, false);
  assert.equal(midReload.state.isRunning, true);
  assert.equal(midReload.state.remainingSeconds, 15 * 60);
  assert.equal(midReload.state.focusSubjectLabel, 'CS 301');
  assert.equal(midReload.state.displayMode, 'minimized');

  // Reload after 30 minutes -> focus finished once and transitioned to break
  const lateReload = deserializePomodoroState(raw, t0 + 30 * 60 * 1000);
  assert.equal(lateReload.completedFocusSession, true);
  assert.equal(lateReload.state.mode, 'break');
  assert.equal(lateReload.state.isRunning, false);

  // Corrupt JSON falls back cleanly
  const bad = deserializePomodoroState('{not-valid-json', t0);
  assert.equal(bad.completedFocusSession, false);
  assert.equal(bad.state.remainingSeconds, FOCUS_DURATION_SECONDS);
});

test('resetPomodoro restores full duration for current mode and stops running', () => {
  const t0 = 1_700_000_000_000;
  const started = startOrResumePomodoro(createInitialPomodoroState(), t0);
  const paused = pausePomodoro(started, t0 + 120_000);
  const reset = resetPomodoro(paused);

  assert.equal(reset.isRunning, false);
  assert.equal(reset.remainingSeconds, FOCUS_DURATION_SECONDS);
  assert.equal(reset.targetEndMs, null);
});
