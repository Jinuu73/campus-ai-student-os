import React, { useEffect } from 'react';
import {
  Calendar,
  Flame,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { UserSubject } from '../../data/mockData';
import { NavItem } from '../layout/Sidebar';
import {
  FocusDisplayMode,
  PomodoroMode,
  PomodoroTimerState,
  computePomodoroProgressPercent,
  formatPomodoroClock,
  hasActiveOrPausedSession,
  shouldShowFloatingFocusWidget,
} from '../../utils/pomodoro';

interface FocusModeWidgetProps {
  timerState: PomodoroTimerState;
  remainingSeconds: number;
  sessionsCompleted: number;
  activeTab: NavItem;
  subjects: UserSubject[];
  onToggleRunning: () => void;
  onReset: () => void;
  onSwitchMode: (mode: PomodoroMode) => void;
  onToggleAmbientSound: () => void;
  onChangeSubjectLabel: (label: string) => void;
  onSetDisplayMode: (mode: FocusDisplayMode) => void;
  onDismissFloating: () => void;
  onOpenPlanner: () => void;
}

export const FocusModeWidget: React.FC<FocusModeWidgetProps> = ({
  timerState,
  remainingSeconds,
  sessionsCompleted,
  activeTab,
  subjects,
  onToggleRunning,
  onReset,
  onSwitchMode,
  onToggleAmbientSound,
  onChangeSubjectLabel,
  onSetDisplayMode,
  onDismissFloating,
  onOpenPlanner,
}) => {
  const isOverlay = timerState.displayMode === 'overlay';
  const showFloating = shouldShowFloatingFocusWidget(timerState, activeTab);

  // Allow Escape key to minimize/close Focus Mode overlay cleanly
  useEffect(() => {
    if (!isOverlay) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (timerState.isRunning || hasActiveOrPausedSession(timerState)) {
          onSetDisplayMode('minimized');
        } else {
          onSetDisplayMode('inline');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOverlay, timerState, onSetDisplayMode]);

  const formattedTime = formatPomodoroClock(remainingSeconds);
  const progressPercent = computePomodoroProgressPercent(timerState.mode, remainingSeconds);
  const isFocus = timerState.mode === 'focus';
  const isActiveSession = hasActiveOrPausedSession(timerState);

  if (isOverlay) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Focus Mode Timer"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#06080F]/92 backdrop-blur-2xl animate-in fade-in duration-200 overflow-y-auto"
      >
        {/* Ambient radial accents */}
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full blur-[140px] ${
            isFocus ? 'bg-purple-600/20' : 'bg-sky-500/20'
          }`}
        />

        <div className="relative z-10 w-full max-w-xl rounded-3xl bg-[#0D121F]/95 border border-white/[0.1] shadow-2xl p-6 sm:p-8 flex flex-col items-center">
          {/* Top Controls Row */}
          <div className="w-full flex items-center justify-between gap-3 pb-5 border-b border-white/[0.06]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
                  isFocus
                    ? 'bg-purple-500/15 border-purple-500/30 text-purple-300'
                    : 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                }`}
              >
                <Timer className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-extrabold text-white tracking-tight">
                    Focus Mode
                  </h2>
                  {timerState.isRunning && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Active
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 truncate">
                  Minimize anytime to keep studying across other tabs
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onSetDisplayMode('minimized')}
                aria-label="Minimize Focus Mode"
                title="Minimize to floating corner timer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-semibold text-slate-200 transition-colors"
              >
                <Minimize2 className="w-3.5 h-3.5 text-cyan-300" />
                <span className="hidden sm:inline">Minimize</span>
              </button>

              <button
                type="button"
                onClick={() => onSetDisplayMode('inline')}
                aria-label="Exit Focus Mode overlay"
                title="Close overlay"
                className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-slate-300 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Focus Subject Tag Selector */}
          <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mt-5">
            <label
              htmlFor="focus-overlay-subject"
              className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
            >
              Session Focus
            </label>
            <select
              id="focus-overlay-subject"
              value={timerState.focusSubjectLabel}
              onChange={(e) => onChangeSubjectLabel(e.target.value)}
              className="sm:w-64 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs text-slate-200 focus:outline-none focus:border-purple-500"
            >
              <option value="" className="bg-[#0D121F]">
                General Deep Work
              </option>
              {subjects.map((subject) => {
                const label = `${subject.code} — ${subject.name}`;
                return (
                  <option key={subject.id} value={label} className="bg-[#0D121F]">
                    {label}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Mode Switcher */}
          <div className="flex items-center p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] mt-6">
            <button
              type="button"
              onClick={() => onSwitchMode('focus')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                isFocus ? 'bg-purple-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
              }`}
            >
              Focus (25m)
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('break')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                !isFocus ? 'bg-sky-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
              }`}
            >
              Short Break (5m)
            </button>
          </div>

          {/* Circular Timer Ring */}
          <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center my-6">
            <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r="42"
                className="stroke-slate-800"
                strokeWidth="5.5"
                fill="transparent"
              />
              <circle
                cx="50"
                cy="50"
                r="42"
                className={isFocus ? 'stroke-purple-500' : 'stroke-sky-400'}
                strokeWidth="5.5"
                strokeDasharray="264"
                strokeDashoffset={264 - (264 * progressPercent) / 100}
                strokeLinecap="round"
                fill="transparent"
                style={{ transition: 'stroke-dashoffset 0.5s ease' }}
              />
            </svg>

            <div className="absolute flex flex-col items-center justify-center text-center px-4">
              <span className="text-4xl sm:text-5xl font-extrabold text-white font-mono tracking-tight tabular-nums">
                {formattedTime}
              </span>
              <span
                className={`text-xs font-semibold mt-1.5 capitalize ${
                  isFocus ? 'text-purple-300' : 'text-sky-300'
                }`}
              >
                {timerState.mode} session
              </span>
              {timerState.focusSubjectLabel && (
                <span className="text-[11px] text-slate-400 mt-1 max-w-[160px] truncate">
                  {timerState.focusSubjectLabel}
                </span>
              )}
            </div>
          </div>

          {/* Primary Controls */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleRunning}
              className={`px-6 py-2.5 rounded-xl font-semibold text-xs sm:text-sm text-white flex items-center gap-2 shadow-lg transition-all active:scale-95 ${
                timerState.isRunning
                  ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/30'
                  : isFocus
                  ? 'bg-purple-600 hover:bg-purple-500 shadow-purple-600/30'
                  : 'bg-sky-600 hover:bg-sky-500 shadow-sky-600/30'
              }`}
            >
              {timerState.isRunning ? (
                <Pause className="w-4 h-4 fill-white" />
              ) : (
                <Play className="w-4 h-4 fill-white" />
              )}
              <span>
                {timerState.isRunning ? 'Pause' : isActiveSession ? 'Resume' : 'Start Focus'}
              </span>
            </button>

            <button
              type="button"
              onClick={onReset}
              aria-label="Reset focus timer"
              title="Reset timer"
              className="p-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-slate-300 border border-white/[0.08] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleAmbientSound}
              aria-label={
                timerState.ambientSound ? 'Mute ambient focus noise' : 'Enable ambient focus noise'
              }
              title={
                timerState.ambientSound
                  ? 'Mute ambient focus white noise'
                  : 'Enable ambient focus audio simulation'
              }
              className={`p-2.5 rounded-xl border transition-colors ${
                timerState.ambientSound
                  ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                  : 'bg-white/[0.05] text-slate-400 border-white/[0.08]'
              }`}
            >
              {timerState.ambientSound ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>
          </div>

          {timerState.ambientSound && (
            <p className="text-[11px] text-purple-300 mt-3 flex items-center gap-1.5 animate-pulse">
              <span>Ambient Binaural Focus Noise Sim Active</span>
            </p>
          )}

          {/* Footer Stats & Planner Link */}
          <div className="w-full mt-6 pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-purple-300 font-semibold">
              <Flame className="w-3.5 h-3.5 fill-purple-400" />
              <span>{sessionsCompleted} Pomodoros Completed Today</span>
            </div>

            {activeTab !== 'planner' && (
              <button
                type="button"
                onClick={() => {
                  onSetDisplayMode('inline');
                  onOpenPlanner();
                }}
                className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white font-medium transition-colors"
              >
                <Calendar className="w-3.5 h-3.5 text-cyan-300" />
                <span>Open Study Planner</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!showFloating) {
    return null;
  }

  return (
    <aside
      aria-label="Floating Focus Timer"
      className={`fixed bottom-4 right-4 left-4 sm:left-auto sm:w-84 z-40 rounded-2xl bg-[#0D121F]/95 backdrop-blur-2xl border shadow-2xl overflow-hidden animate-in fade-in duration-200 ${
        isFocus ? 'border-purple-500/40 shadow-purple-950/50' : 'border-sky-500/40 shadow-sky-950/50'
      }`}
    >
      {/* Top Progress Strip */}
      <div className="h-1 w-full bg-white/[0.06]">
        <div
          className={`h-full transition-all duration-500 ${
            isFocus ? 'bg-gradient-to-r from-purple-500 to-indigo-400' : 'bg-sky-400'
          }`}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className="p-3.5 space-y-2.5">
        {/* Top Row: Mode Status & Window Actions */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                timerState.isRunning
                  ? isFocus
                    ? 'bg-purple-400 animate-pulse'
                    : 'bg-sky-400 animate-pulse'
                  : 'bg-amber-400'
              }`}
            />
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200 shrink-0">
              {isFocus ? 'Focus Mode' : 'Short Break'}
            </span>
            {timerState.focusSubjectLabel && (
              <span className="text-[11px] text-slate-400 truncate">
                · {timerState.focusSubjectLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {activeTab !== 'planner' && (
              <button
                type="button"
                onClick={onOpenPlanner}
                aria-label="Open Study Planner"
                title="Open Study Planner"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <Calendar className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onSetDisplayMode('overlay')}
              aria-label="Expand Focus Mode overlay"
              title="Expand Focus Mode"
              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/[0.08] transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDismissFloating}
              aria-label="Hide floating timer"
              title="Hide floating timer (timer keeps running)"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Bottom Row: Live Countdown & Quick Controls */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-white font-mono tracking-tight tabular-nums">
              {formattedTime}
            </span>
            <span className="text-[11px] font-medium text-slate-400">
              {timerState.isRunning ? 'Running' : isActiveSession ? 'Paused' : 'Ready'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleRunning}
              aria-label={timerState.isRunning ? 'Pause focus timer' : 'Start or resume focus timer'}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 shadow-md transition-all active:scale-95 ${
                timerState.isRunning
                  ? 'bg-amber-600 hover:bg-amber-500'
                  : isFocus
                  ? 'bg-purple-600 hover:bg-purple-500'
                  : 'bg-sky-600 hover:bg-sky-500'
              }`}
            >
              {timerState.isRunning ? (
                <Pause className="w-3.5 h-3.5 fill-white" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-white" />
              )}
              <span>{timerState.isRunning ? 'Pause' : isActiveSession ? 'Resume' : 'Start'}</span>
            </button>

            <button
              type="button"
              onClick={onReset}
              aria-label="Reset floating focus timer"
              title="Reset timer"
              className="p-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 border border-white/[0.08] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
