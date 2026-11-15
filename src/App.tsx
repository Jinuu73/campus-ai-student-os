import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { GraduationCap, Loader2, AlertCircle, X } from 'lucide-react';
import { Sidebar, NavItem } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { DashboardView } from './components/dashboard/DashboardView';
import { MySubjectsView } from './components/subjects/MySubjectsView';
import { AITutorView } from './components/tutor/AITutorView';
import { SmartNotesView } from './components/notes/SmartNotesView';
import { QuizGeneratorView } from './components/quiz/QuizGeneratorView';
import { StudyPlannerView } from './components/planner/StudyPlannerView';
import { FocusModeWidget } from './components/planner/FocusModeWidget';
import { ProgressTrackerView } from './components/progress/ProgressTrackerView';
import { SettingsView } from './components/settings/SettingsView';
import { AboutView } from './components/about/AboutView';
import { GlobalSearchModal } from './components/common/GlobalSearchModal';
import { AuthScreens } from './components/auth/AuthScreens';
import { VerifyEmailScreen } from './components/auth/VerifyEmailScreen';
import { useAuth } from './contexts/AuthContext';
import {
  subscribeUserTasks,
  subscribeUserNotes,
  subscribeUserSubjects,
  subscribeUserActivities,
  subscribeUserQuizAttempts,
  subscribeStudyProgress,
  addUserTaskToFirestore,
  toggleUserTaskInFirestore,
  addUserSubjectToFirestore,
  updateUserSubjectInFirestore,
  deleteUserSubjectFromFirestore,
  logUserActivityToFirestore,
  updateStudyProgressInFirestore,
  StudyProgressRecord,
} from './lib/firestoreService';
import {
  DEMO_WEEKLY_STUDY,
  DEMO_NOTIFICATIONS,
  SmartNote,
  ActivityItem,
  QuizAttempt,
  UserSubject,
} from './data/mockData';
import { AcademicTask } from './utils/academic-logic';
import {
  FocusDisplayMode,
  PomodoroMode,
  PomodoroTimerState,
  computeRemainingSeconds,
  createInitialPomodoroState,
  deserializePomodoroState,
  dismissFloatingFocusWidget,
  formatPomodoroClock,
  getPomodoroStorageKey,
  hasActiveOrPausedSession,
  reconcilePomodoroOnTickOrHydrate,
  resetPomodoro,
  serializePomodoroState,
  setFocusDisplayMode,
  switchPomodoroMode,
  togglePomodoro,
} from './utils/pomodoro';

export default function App() {
  const { user, emailVerified, profile, authLoading, logout, updateProfileData } = useAuth();

  const [activeTab, setActiveTab] = useState<NavItem>('dashboard');
  const [previousTab, setPreviousTab] = useState<NavItem>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const navigateToTab = (nextTab: NavItem) => {
    if (nextTab !== activeTab && activeTab !== 'about') {
      setPreviousTab(activeTab);
    }
    setActiveTab(nextTab);
  };

  // Cross-view subject navigation state
  const [selectedNotesSubjectFilter, setSelectedNotesSubjectFilter] = useState<string>('all');
  const [notesUploadSubjectRequest, setNotesUploadSubjectRequest] = useState<{
    subjectId?: string;
    nonce: number;
  } | null>(null);

  // Cloud Firestore-backed state (no forced demo subjects)
  const [subjects, setSubjects] = useState<UserSubject[]>([]);
  const [tasks, setTasks] = useState<AcademicTask[]>([]);
  const [weeklyStudyData] = useState(DEMO_WEEKLY_STUDY);
  const [notes, setNotes] = useState<SmartNote[]>([]);
  const [notifications, setNotifications] = useState(DEMO_NOTIFICATIONS);
  const [recentActivity, setRecentActivity] = useState<ActivityItem[]>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttempt[]>([]);
  const [studyProgress, setStudyProgress] = useState<StudyProgressRecord | null>(null);
  const studyProgressRef = useRef<StudyProgressRecord | null>(null);
  useEffect(() => {
    studyProgressRef.current = studyProgress;
  }, [studyProgress]);

  // Persistent Pomodoro / Focus Mode timer state
  const [timerState, setTimerState] = useState<PomodoroTimerState>(() =>
    createInitialPomodoroState()
  );
  const [hydratedTimerUid, setHydratedTimerUid] = useState<string | null>(null);

  // Listen for Cmd+K / Ctrl+K keyboard shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Subscribe to user-isolated Firestore collections when authenticated & email verified
  useEffect(() => {
    if (!user || !emailVerified) {
      setSubjects([]);
      setTasks([]);
      setNotes([]);
      setRecentActivity([]);
      setQuizAttempts([]);
      setStudyProgress(null);
      setSyncError(null);
      setSelectedNotesSubjectFilter('all');
      return;
    }
    setSyncError(null);

    const handleSubError = (err: Error) => {
      console.error('Firestore subscription error:', err);
      setSyncError('Cloud sync encountered a permissions or network issue. Some items may be stale.');
    };

    const unsubSubjects = subscribeUserSubjects(user.uid, setSubjects, handleSubError);
    const unsubTasks = subscribeUserTasks(user.uid, setTasks, handleSubError);
    const unsubNotes = subscribeUserNotes(user.uid, setNotes, handleSubError);
    const unsubActivities = subscribeUserActivities(user.uid, setRecentActivity, handleSubError);
    const unsubAttempts = subscribeUserQuizAttempts(user.uid, setQuizAttempts, handleSubError);
    const unsubProgress = subscribeStudyProgress(user.uid, setStudyProgress, handleSubError);

    return () => {
      unsubSubjects();
      unsubTasks();
      unsubNotes();
      unsubActivities();
      unsubAttempts();
      unsubProgress();
    };
  }, [user, emailVerified]);

  // Derived student profile merging Auth + Firestore record
  const studentProfile = useMemo(() => {
    return {
      uid: user?.uid || '',
      name: profile?.name || user?.displayName || user?.email?.split('@')[0] || 'Student',
      email: profile?.email || user?.email || '',
      photoUrl: profile?.photoUrl || user?.photoURL || '',
      providerId: profile?.providerId || user?.providerData?.[0]?.providerId || 'password',
      university: profile?.university || 'Stanford University',
      major: profile?.major || 'B.S. Computer Science & AI',
      classYear: profile?.classYear || 'Class of 2027',
      studentId: profile?.studentId || (user ? `ST-${user.uid.slice(0, 6).toUpperCase()}` : 'ST-0001'),
      currentTerm: profile?.currentTerm || 'Fall 2026',
      streakDays: studyProgress?.streakDays ?? profile?.streakDays ?? 1,
      weeklyTargetHours: studyProgress?.weeklyHoursTarget ?? profile?.weeklyTargetHours ?? 30,
      createdAt: profile?.createdAt || user?.metadata?.creationTime || null,
      emailVerified: Boolean(user?.emailVerified),
    };
  }, [user, profile, studyProgress]);

  const quizAverage = useMemo(() => {
    if (quizAttempts.length === 0) return 0;
    const sum = quizAttempts.reduce((acc, item) => acc + (Number(item.accuracy) || 0), 0);
    return Math.round(sum / quizAttempts.length);
  }, [quizAttempts]);

  // Subject CRUD handlers (Firestore persisted)
  const handleAddSubject = async (input: {
    name: string;
    code: string;
    instructor?: string;
    color?: string;
  }): Promise<UserSubject> => {
    if (!user) {
      throw new Error('Please sign in to save custom subjects.');
    }
    const created = await addUserSubjectToFirestore(user.uid, input);
    setSubjects((prev) =>
      prev.some((s) => s.id === created.id) ? prev : [...prev, created]
    );
    return created;
  };

  const handleUpdateSubject = async (
    subjectId: string,
    updates: {
      name: string;
      code: string;
      instructor?: string;
      color?: string;
    }
  ): Promise<void> => {
    if (!user) return;
    await updateUserSubjectInFirestore(user.uid, subjectId, updates);
    setSubjects((prev) =>
      prev.map((s) => (s.id === subjectId ? { ...s, ...updates } : s))
    );
  };

  const handleDeleteSubject = async (subjectId: string): Promise<void> => {
    if (!user) return;
    await deleteUserSubjectFromFirestore(user.uid, subjectId);
    setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
    if (selectedNotesSubjectFilter === subjectId) {
      setSelectedNotesSubjectFilter('all');
    }
  };

  const handleOpenSubjectNotes = (subjectId: string) => {
    setSelectedNotesSubjectFilter(subjectId);
    setActiveTab('notes');
  };

  const handleGoToSmartNotesUpload = (subjectId?: string) => {
    if (subjectId) {
      setSelectedNotesSubjectFilter(subjectId);
    }
    setNotesUploadSubjectRequest({ subjectId, nonce: Date.now() });
    setActiveTab('notes');
  };

  // Task Toggle Handler (Firestore persisted)
  const handleToggleTask = async (taskId: string) => {
    if (!user) return;
    const toggled = tasks.find((t) => t.id === taskId);
    if (!toggled) return;
    const nextCompleted = !toggled.completed;

    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, completed: nextCompleted } : t))
    );

    try {
      await toggleUserTaskInFirestore(user.uid, taskId, nextCompleted);
      if (nextCompleted) {
        await logUserActivityToFirestore(user.uid, {
          type: 'task',
          title: 'Marked Task Complete',
          description: toggled.title,
          courseCode: toggled.courseCode,
          timestamp: 'Just now',
        });
      }
    } catch (err) {
      console.error('Failed to toggle task in Firestore:', err);
      setSyncError('Unable to save task status to Cloud Firestore.');
    }
  };

  // Add Task Handler (Firestore persisted)
  const handleAddTask = async (newTask: Omit<AcademicTask, 'id'>) => {
    if (!user) return;
    try {
      await addUserTaskToFirestore(user.uid, newTask);
      await logUserActivityToFirestore(user.uid, {
        type: 'task',
        title: 'Added Study Task',
        description: newTask.title,
        courseCode: newTask.courseCode,
        timestamp: 'Just now',
      });
    } catch (err) {
      console.error('Failed to add task to Firestore:', err);
      setSyncError('Unable to save new task to Cloud Firestore.');
    }
  };

  // Mark notification as read
  const handleMarkNotificationRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  };

  // Update student profile (Firestore persisted)
  const handleUpdateProfile = async (
    updated: Partial<{
      name: string;
      university: string;
      major: string;
      weeklyTargetHours: number;
    }>
  ) => {
    if (!user) return;
    await updateProfileData(updated);
    if (updated.weeklyTargetHours !== undefined) {
      const clampedTarget = Math.min(Math.max(Math.round(Number(updated.weeklyTargetHours) || 30), 1), 168);
      await updateStudyProgressInFirestore(user.uid, {
        weeklyHoursTarget: clampedTarget,
      });
    }
  };

  const handlePomodoroComplete = useCallback(async () => {
    if (!user) return;
    const latest = studyProgressRef.current;
    const currentCount = latest?.pomodorosCompletedToday ?? 0;
    const currentMinutes = latest?.totalFocusMinutes ?? 0;
    await updateStudyProgressInFirestore(user.uid, {
      pomodorosCompletedToday: currentCount + 1,
      totalFocusMinutes: currentMinutes + 25,
    });
  }, [user]);

  const handlePomodoroCompleteRef = useRef(handlePomodoroComplete);
  useEffect(() => {
    handlePomodoroCompleteRef.current = handlePomodoroComplete;
  }, [handlePomodoroComplete]);

  // Hydrate persistent Focus Mode timer from localStorage when authenticated & verified
  useEffect(() => {
    if (!user || !emailVerified) {
      setTimerState(createInitialPomodoroState());
      setHydratedTimerUid(null);
      return;
    }

    const storageKey = getPomodoroStorageKey(user.uid);
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(storageKey);
    } catch {
      raw = null;
    }

    const { state, completedFocusSession } = deserializePomodoroState(raw, Date.now());
    setTimerState(state);
    setHydratedTimerUid(user.uid);

    if (completedFocusSession) {
      void handlePomodoroCompleteRef.current();
    }
  }, [user, emailVerified]);

  // Persist timer state changes for the active verified user
  useEffect(() => {
    if (!user || !emailVerified || hydratedTimerUid !== user.uid) return;
    try {
      window.localStorage.setItem(
        getPomodoroStorageKey(user.uid),
        serializePomodoroState(timerState)
      );
    } catch {
      // Ignore storage quota / private mode restrictions
    }
  }, [user, emailVerified, hydratedTimerUid, timerState]);

  const timerStateRef = useRef(timerState);
  useEffect(() => {
    timerStateRef.current = timerState;
  }, [timerState]);

  // Wall-clock tick & background tab reconciliation while timer is running
  useEffect(() => {
    if (!timerState.isRunning) return;

    const tick = () => {
      const current = timerStateRef.current;
      if (!current.isRunning) return;
      const reconciled = reconcilePomodoroOnTickOrHydrate(current, Date.now());
      if (reconciled.nextState !== current) {
        timerStateRef.current = reconciled.nextState;
        setTimerState(reconciled.nextState);
      }
      if (reconciled.completedFocusSession) {
        void handlePomodoroCompleteRef.current();
      }
    };

    const intervalId = window.setInterval(tick, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [timerState.isRunning]);

  const remainingSeconds = computeRemainingSeconds(timerState);
  const focusClockFormatted = formatPomodoroClock(remainingSeconds);
  const focusSessionActive = hasActiveOrPausedSession(timerState);

  const handleTogglePomodoro = () => {
    setTimerState((prev) => togglePomodoro(prev, Date.now()));
  };

  const handleResetPomodoro = () => {
    setTimerState((prev) => resetPomodoro(prev));
  };

  const handleSwitchPomodoroMode = (mode: PomodoroMode) => {
    setTimerState((prev) => switchPomodoroMode(prev, mode));
  };

  const handleToggleAmbientSound = () => {
    setTimerState((prev) => ({ ...prev, ambientSound: !prev.ambientSound }));
  };

  const handleChangeFocusSubject = (label: string) => {
    setTimerState((prev) => ({ ...prev, focusSubjectLabel: label.slice(0, 60) }));
  };

  const handleSetFocusDisplayMode = (mode: FocusDisplayMode) => {
    setTimerState((prev) => setFocusDisplayMode(prev, mode));
  };

  const handleDismissFloatingWidget = () => {
    setTimerState((prev) => dismissFloatingFocusWidget(prev));
  };

  const handleLogout = async () => {
    setActiveTab('dashboard');
    await logout();
  };

  // Loading state while Firebase Auth initializes session
  if (authLoading) {
    return (
      <div className="h-screen w-screen bg-[#080B11] text-slate-100 flex flex-col items-center justify-center gap-4">
        <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-600 via-indigo-600 to-sky-500 shadow-xl shadow-purple-500/25">
          <GraduationCap className="w-7 h-7 text-white" />
        </div>
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
          <span>Restoring your Campus AI session...</span>
        </div>
      </div>
    );
  }

  // Protected routes: require authenticated & email-verified Firebase user
  if (!user) {
    return <AuthScreens />;
  }

  if (!emailVerified) {
    return <VerifyEmailScreen />;
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#080B11] text-slate-100">
      {/* Collapsible Left Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={navigateToTab}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        setMobileOpen={setMobileMenuOpen}
        streakDays={studentProfile.streakDays}
        onLogout={handleLogout}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top Navigation Bar */}
        <TopBar
          onOpenSearch={() => setSearchModalOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          notifications={notifications}
          onMarkNotificationRead={handleMarkNotificationRead}
          studentName={studentProfile.name}
          university={studentProfile.university}
          email={studentProfile.email}
          photoUrl={studentProfile.photoUrl}
          onNavigate={navigateToTab}
          onLogout={handleLogout}
          focusClock={focusClockFormatted}
          focusMode={timerState.mode}
          focusRunning={timerState.isRunning}
          focusActive={focusSessionActive}
          onOpenFocusMode={() => handleSetFocusDisplayMode('overlay')}
        />

        {/* Scrollable View Container */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mx-auto w-full">
          {syncError && (
            <div className="mb-4 p-3 rounded-xl bg-rose-950/30 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{syncError}</span>
              </div>
              <button
                onClick={() => setSyncError(null)}
                className="text-rose-300 hover:text-white"
                aria-label="Dismiss sync warning"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              studentName={studentProfile.name}
              subjects={subjects}
              tasks={tasks}
              onToggleTask={handleToggleTask}
              onAddTask={handleAddTask}
              weeklyStudyData={weeklyStudyData}
              quizAverage={quizAverage}
              learningStreak={studentProfile.streakDays}
              recentActivity={recentActivity}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'subjects' && (
            <MySubjectsView
              subjects={subjects}
              notes={notes}
              onAddSubject={handleAddSubject}
              onUpdateSubject={handleUpdateSubject}
              onDeleteSubject={handleDeleteSubject}
              onOpenSubjectNotes={handleOpenSubjectNotes}
              onGoToSmartNotesUpload={handleGoToSmartNotesUpload}
            />
          )}

          {activeTab === 'tutor' && (
            <AITutorView subjects={subjects} onNavigate={(tab) => setActiveTab(tab)} />
          )}

          {activeTab === 'notes' && (
            <SmartNotesView
              subjects={subjects}
              onAddSubject={handleAddSubject}
              selectedSubjectFilter={selectedNotesSubjectFilter}
              onChangeSubjectFilter={setSelectedNotesSubjectFilter}
              uploadSubjectRequest={notesUploadSubjectRequest}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'quiz' && (
            <QuizGeneratorView subjects={subjects} onNavigate={(tab) => setActiveTab(tab)} />
          )}

          {activeTab === 'planner' && (
            <StudyPlannerView
              pomodorosToday={studyProgress?.pomodorosCompletedToday}
              onPomodoroComplete={handlePomodoroComplete}
              subjects={subjects}
              timerState={timerState}
              remainingSeconds={remainingSeconds}
              onToggleRunning={handleTogglePomodoro}
              onResetTimer={handleResetPomodoro}
              onSwitchMode={handleSwitchPomodoroMode}
              onToggleAmbientSound={handleToggleAmbientSound}
              onChangeSubjectLabel={handleChangeFocusSubject}
              onOpenFocusOverlay={() => handleSetFocusDisplayMode('overlay')}
              onMinimizeFocusWidget={() => handleSetFocusDisplayMode('minimized')}
            />
          )}

          {activeTab === 'progress' && (
            <ProgressTrackerView
              subjects={subjects}
              notes={notes}
              quizAttempts={quizAttempts}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              studentProfile={studentProfile}
              onUpdateProfile={handleUpdateProfile}
              onLogout={handleLogout}
              onOpenAbout={() => navigateToTab('about')}
            />
          )}

          {activeTab === 'about' && (
            <AboutView
              onBack={() => setActiveTab(previousTab === 'about' ? 'dashboard' : previousTab)}
            />
          )}
        </main>
      </div>

      {/* Persistent Focus Mode Overlay & Minimized Floating HUD */}
      <FocusModeWidget
        timerState={timerState}
        remainingSeconds={remainingSeconds}
        sessionsCompleted={studyProgress?.pomodorosCompletedToday ?? 0}
        activeTab={activeTab}
        subjects={subjects}
        onToggleRunning={handleTogglePomodoro}
        onReset={handleResetPomodoro}
        onSwitchMode={handleSwitchPomodoroMode}
        onToggleAmbientSound={handleToggleAmbientSound}
        onChangeSubjectLabel={handleChangeFocusSubject}
        onSetDisplayMode={handleSetFocusDisplayMode}
        onDismissFloating={handleDismissFloatingWidget}
        onOpenPlanner={() => navigateToTab('planner')}
      />

      {/* Global Search Dialog (Cmd + K) */}
      <GlobalSearchModal
        isOpen={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        onNavigate={navigateToTab}
        onSelectSubjectNotes={handleOpenSubjectNotes}
        subjects={subjects}
        tasks={tasks}
        notes={notes}
      />
    </div>
  );
}
