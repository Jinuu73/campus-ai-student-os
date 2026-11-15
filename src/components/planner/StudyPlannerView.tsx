import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Clock,
  Play,
  Pause,
  RotateCcw,
  CheckCircle,
  MapPin,
  AlertTriangle,
  Flame,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  DEMO_SCHEDULE_BLOCKS,
  DEMO_EXAM_COUNTDOWNS,
  ScheduleBlock,
  ExamCountdown,
  UserSubject,
} from '../../data/mockData';
import {
  PomodoroMode,
  PomodoroTimerState,
  computePomodoroProgressPercent,
  createInitialPomodoroState,
  formatPomodoroClock,
  hasActiveOrPausedSession,
} from '../../utils/pomodoro';

interface StudyPlannerViewProps {
  pomodorosToday?: number;
  onPomodoroComplete?: () => Promise<void> | void;
  subjects?: UserSubject[];
  timerState?: PomodoroTimerState;
  remainingSeconds?: number;
  onToggleRunning?: () => void;
  onResetTimer?: () => void;
  onSwitchMode?: (mode: PomodoroMode) => void;
  onToggleAmbientSound?: () => void;
  onChangeSubjectLabel?: (label: string) => void;
  onOpenFocusOverlay?: () => void;
  onMinimizeFocusWidget?: () => void;
}

export const StudyPlannerView: React.FC<StudyPlannerViewProps> = ({
  pomodorosToday,
  subjects = [],
  timerState: externalTimerState,
  remainingSeconds: externalRemainingSeconds,
  onToggleRunning,
  onResetTimer,
  onSwitchMode,
  onToggleAmbientSound,
  onChangeSubjectLabel,
  onOpenFocusOverlay,
  onMinimizeFocusWidget,
}) => {
  const timerState = externalTimerState ?? createInitialPomodoroState();
  const timeLeft = externalRemainingSeconds ?? timerState.remainingSeconds;
  const timerMode = timerState.mode;
  const isRunning = timerState.isRunning;
  const ambientSound = timerState.ambientSound;
  const isActiveSession = hasActiveOrPausedSession(timerState);

  const [sessionsCompleted, setSessionsCompleted] = useState(pomodorosToday ?? 0);

  useEffect(() => {
    if (typeof pomodorosToday === 'number') {
      setSessionsCompleted(pomodorosToday);
    }
  }, [pomodorosToday]);

  const formattedTime = formatPomodoroClock(timeLeft);
  const progressPercent = computePomodoroProgressPercent(timerMode, timeLeft);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-xl font-extrabold text-white tracking-tight">Study Planner & Focus OS</h2>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
              Fall 2026
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Structure deep work intervals, prioritize deadlines, and track exam timelines
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-xs text-purple-300">
            <Flame className="w-3.5 h-3.5 fill-purple-400" />
            <span className="font-semibold">{sessionsCompleted} Pomodoros Completed Today</span>
          </div>
        </div>
      </div>

      {/* Main Grid: Focus Timer & Exam Countdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Col (5/12): Pomodoro Focus Clock */}
        <div className="lg:col-span-5 p-6 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-purple-500/30 shadow-2xl flex flex-col items-center justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 -mr-16 -mt-16 w-48 h-48 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

          {/* Top Bar: Mode Switcher + Focus Mode Overlay/Minimize */}
          <div className="w-full flex items-center justify-between gap-2 mb-5">
            <div className="flex items-center p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]">
              <button
                type="button"
                onClick={() => onSwitchMode?.('focus')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  timerMode === 'focus'
                    ? 'bg-purple-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Focus (25m)
              </button>
              <button
                type="button"
                onClick={() => onSwitchMode?.('break')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  timerMode === 'break'
                    ? 'bg-sky-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Break (5m)
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {onMinimizeFocusWidget && (
                <button
                  type="button"
                  onClick={onMinimizeFocusWidget}
                  aria-label="Dock mini timer widget"
                  title="Float mini timer across tabs"
                  className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-cyan-300 border border-white/[0.08] transition-colors"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
              )}
              {onOpenFocusOverlay && (
                <button
                  type="button"
                  onClick={onOpenFocusOverlay}
                  aria-label="Open Focus Mode overlay"
                  title="Launch distraction-free Focus Mode"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-purple-500/20 text-xs font-semibold text-slate-200 hover:text-purple-200 border border-white/[0.08] hover:border-purple-500/35 transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5 text-purple-300" />
                  <span>Focus Mode</span>
                </button>
              )}
            </div>
          </div>

          {/* Optional Subject Tag */}
          {onChangeSubjectLabel && (
            <div className="w-full mb-3">
              <label htmlFor="planner-focus-subject" className="sr-only">
                Focus session subject
              </label>
              <select
                id="planner-focus-subject"
                value={timerState.focusSubjectLabel}
                onChange={(e) => onChangeSubjectLabel(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-slate-200 focus:outline-none focus:border-purple-500"
              >
                <option value="" className="bg-[#0D121F]">
                  Focus Topic: General Deep Work
                </option>
                {subjects.map((subject) => {
                  const label = `${subject.code} — ${subject.name}`;
                  return (
                    <option key={subject.id} value={label} className="bg-[#0D121F]">
                      Focus Topic: {label}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Circular Visual Timer */}
          <div className="relative w-48 h-48 sm:w-56 sm:h-56 flex items-center justify-center my-2">
            <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r="42"
                className="stroke-slate-800"
                strokeWidth="6"
                fill="transparent"
              />
              <circle
                cx="50"
                cy="50"
                r="42"
                className={timerMode === 'focus' ? 'stroke-purple-500' : 'stroke-sky-400'}
                strokeWidth="6"
                strokeDasharray="264"
                strokeDashoffset={264 - (264 * progressPercent) / 100}
                strokeLinecap="round"
                fill="transparent"
                style={{ transition: 'stroke-dashoffset 0.5s ease' }}
              />
            </svg>

            <div className="absolute flex flex-col items-center justify-center text-center px-3">
              <span className="text-3xl sm:text-4xl font-extrabold text-white font-mono tracking-tight tabular-nums">
                {formattedTime}
              </span>
              <span className="text-xs font-medium text-purple-300 mt-1 capitalize">
                {timerMode} session
              </span>
              {timerState.focusSubjectLabel && (
                <span className="text-[10px] text-slate-400 mt-0.5 max-w-[140px] truncate">
                  {timerState.focusSubjectLabel}
                </span>
              )}
            </div>
          </div>

          {/* Timer Controls */}
          <div className="flex items-center gap-3 mt-6">
            <button
              type="button"
              onClick={() => onToggleRunning?.()}
              className={`px-6 py-2.5 rounded-xl font-semibold text-xs sm:text-sm text-white flex items-center gap-2 shadow-lg transition-all active:scale-95 ${
                isRunning
                  ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/30'
                  : 'bg-purple-600 hover:bg-purple-500 shadow-purple-600/30'
              }`}
            >
              {isRunning ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white" />}
              <span>{isRunning ? 'Pause' : isActiveSession ? 'Resume' : 'Start Focus'}</span>
            </button>

            <button
              type="button"
              onClick={() => onResetTimer?.()}
              aria-label="Reset timer"
              title="Reset timer"
              className="p-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-slate-300 border border-white/[0.08] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onToggleAmbientSound?.()}
              aria-label={ambientSound ? 'Mute ambient focus noise' : 'Enable ambient focus noise'}
              title={ambientSound ? 'Mute ambient focus white noise' : 'Enable ambient focus audio simulation'}
              className={`p-2.5 rounded-xl border transition-colors ${
                ambientSound
                  ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                  : 'bg-white/[0.05] text-slate-400 border-white/[0.08]'
              }`}
            >
              {ambientSound ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>

          {ambientSound && (
            <p className="text-[11px] text-purple-300 mt-3 flex items-center gap-1.5 animate-pulse">
              <span>Ambient Binaural Focus Noise Sim Active</span>
            </p>
          )}
        </div>

        {/* Right Col (7/12): Exam Countdowns & Today's Schedule */}
        <div className="lg:col-span-7 space-y-6">
          {/* Exam Countdowns */}
          <div className="p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08]">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.06]">
              <div>
                <h3 className="text-sm font-bold text-white tracking-tight">
                  Upcoming Exam Deadlines
                </h3>
                <p className="text-xs text-slate-400">
                  Countdown to high-stakes midterms and project presentations
                </p>
              </div>
              <span className="text-[10px] font-mono text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                Fall 2026
              </span>
            </div>

            <div className="space-y-3">
              {DEMO_EXAM_COUNTDOWNS.map((exam) => (
                <div
                  key={exam.id}
                  className="p-3.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.05] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex flex-col items-center justify-center w-12 h-12 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-300 shrink-0">
                      <span className="text-xs font-mono font-bold">{exam.daysRemaining}</span>
                      <span className="text-[9px] uppercase tracking-wider font-semibold">Days</span>
                    </div>

                    <div>
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                          {exam.courseCode}
                        </span>
                        <span className="text-xs font-semibold text-white">{exam.title}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-500" />
                          {exam.location}
                        </span>
                        <span>•</span>
                        <span className="text-purple-300">{exam.weight}</span>
                      </div>
                    </div>
                  </div>

                  <span className="text-xs font-semibold text-slate-300 shrink-0 hidden sm:inline">
                    {exam.date}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Today's Schedule Timeline */}
          <div className="p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08]">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.06]">
              <div>
                <h3 className="text-sm font-bold text-white tracking-tight">
                  Today's Academic Blocks
                </h3>
                <p className="text-xs text-slate-400">
                  Lectures, deep work sessions, and scheduled office hours
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {DEMO_SCHEDULE_BLOCKS.map((block) => (
                <div
                  key={block.id}
                  className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="text-left w-18 shrink-0">
                      <span className="text-xs font-bold text-white block">
                        {block.startTime}
                      </span>
                      <span className="text-[10px] text-slate-500 block">
                        {block.endTime}
                      </span>
                    </div>

                    <div className="h-8 w-[2px] bg-purple-500/30 rounded-full" />

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-purple-300 border border-slate-700">
                          {block.courseCode}
                        </span>
                        <span className="text-xs font-semibold text-white truncate">
                          {block.title}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400 mt-0.5 block">
                        {block.location}
                      </span>
                    </div>
                  </div>

                  <span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider bg-white/[0.04] text-slate-400 border border-white/[0.06] shrink-0">
                    {block.type}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
