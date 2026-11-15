import React, { useMemo, useState } from 'react';
import {
  Clock,
  CheckCircle,
  Award,
  Flame,
  Bot,
  FileText,
  HelpCircle,
  Calendar,
  ArrowRight,
  Filter,
  ArrowUpDown,
  Check,
  Plus,
  Sparkles,
} from 'lucide-react';
import { StatCard } from './StatCard';
import { WeeklyChart } from './WeeklyChart';
import {
  AcademicTask,
  DayStudyData,
  TaskSortOption,
  calculateTaskProgress,
  computeWeeklyStudyMetrics,
  sortTasks,
} from '../../utils/academic-logic';
import { ActivityItem, UserSubject } from '../../data/mockData';
import { NavItem } from '../layout/Sidebar';

interface DashboardViewProps {
  studentName: string;
  subjects?: UserSubject[];
  tasks: AcademicTask[];
  onToggleTask: (taskId: string) => void;
  onAddTask: (newTask: Omit<AcademicTask, 'id'>) => void;
  weeklyStudyData: DayStudyData[];
  quizAverage: number;
  learningStreak: number;
  recentActivity: ActivityItem[];
  onNavigate: (tab: NavItem) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  studentName,
  subjects = [],
  tasks,
  onToggleTask,
  onAddTask,
  weeklyStudyData,
  quizAverage,
  learningStreak,
  recentActivity,
  onNavigate,
}) => {
  const [taskFilter, setTaskFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [taskSort, setTaskSort] = useState<TaskSortOption>('dueDate');
  const [showNewTaskModal, setShowNewTaskModal] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskCourse, setNewTaskCourse] = useState(subjects[0]?.code || 'GEN');
  const [newTaskPriority, setNewTaskPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [newTaskDueDate, setNewTaskDueDate] = useState('Tomorrow');

  // Computations
  const taskStats = calculateTaskProgress(tasks);
  const weeklyMetrics = computeWeeklyStudyMetrics(weeklyStudyData);

  // Dynamic greeting based on time of day
  const hour = new Date().getHours();
  let timeGreeting = 'Good morning';
  if (hour >= 12 && hour < 17) timeGreeting = 'Good afternoon';
  else if (hour >= 17) timeGreeting = 'Good evening';

  // Format today's date
  const todayFormatted = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  // Filter and sort tasks
  const filteredTasks = useMemo(() => {
    const filtered = tasks.filter((t) => {
      if (taskFilter === 'pending') return !t.completed;
      if (taskFilter === 'completed') return t.completed;
      return true;
    });
    return sortTasks(filtered, taskSort);
  }, [tasks, taskFilter, taskSort]);

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;

    const matchedSubject = subjects.find((s) => s.code === newTaskCourse);

    onAddTask({
      title: newTaskTitle.trim(),
      course: matchedSubject ? matchedSubject.name : 'General Academics',
      courseCode: newTaskCourse || 'GEN',
      dueDate: newTaskDueDate,
      priority: newTaskPriority,
      completed: false,
      category: 'assignment',
    });

    setNewTaskTitle('');
    setShowNewTaskModal(false);
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-300">
      {/* Welcome Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-purple-950/30 via-indigo-950/20 to-slate-900/40 border border-white/[0.08] relative overflow-hidden">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-purple-400 bg-purple-500/10 px-2.5 py-0.5 rounded-full border border-purple-500/20">
              {timeGreeting}
            </span>
            <span className="text-xs text-slate-400 font-medium">{todayFormatted}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Welcome back, <span className="bg-gradient-to-r from-purple-300 via-indigo-200 to-sky-300 bg-clip-text text-transparent">{studentName}</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-xl">
            You're on track for your Fall 2026 academic goals. You have{' '}
            <strong className="text-purple-300 font-semibold">{taskStats.highPriorityCount} high-priority</strong> assignments due this week.
          </p>
        </div>

        <div className="flex items-center gap-2.5 relative z-10">
          <button
            onClick={() => onNavigate('tutor')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-purple-600/25 transition-all active:scale-95"
          >
            <Sparkles className="w-4 h-4" />
            <span>Launch AI Tutor</span>
          </button>
          <button
            onClick={() => onNavigate('planner')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-slate-200 text-xs sm:text-sm font-semibold transition-all"
          >
            <Calendar className="w-4 h-4 text-slate-400" />
            <span>Planner</span>
          </button>
        </div>
      </div>

      {/* 4 Overview Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Study Hours"
          value={`${weeklyMetrics.totalHours}h`}
          subtitle="This week's logged work"
          change="+14% vs last week"
          changePositive={true}
          icon={Clock}
          colorScheme="purple"
          badge="Avg 4.1h/day"
          onClick={() => onNavigate('planner')}
        />

        <StatCard
          title="Tasks Completed"
          value={`${taskStats.completed}/${taskStats.total}`}
          subtitle={`${taskStats.percentage}% completion rate`}
          change={`${taskStats.total - taskStats.completed} pending`}
          changePositive={taskStats.percentage >= 60}
          icon={CheckCircle}
          colorScheme="blue"
          badge={`${taskStats.percentage}%`}
        />

        <StatCard
          title="Quiz Average"
          value={`${quizAverage}%`}
          subtitle="Across 8 practice quizzes"
          change="+4.2 pts"
          changePositive={true}
          icon={Award}
          colorScheme="emerald"
          badge="A- Equivalent"
          onClick={() => onNavigate('quiz')}
        />

        <StatCard
          title="Learning Streak"
          value={`${learningStreak} Days`}
          subtitle="Consecutive daily focus"
          change="Personal record!"
          changePositive={true}
          icon={Flame}
          colorScheme="amber"
          badge="Top 5%"
        />
      </div>

      {/* Main Grid: Weekly Chart & Upcoming Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Col (7/12): Weekly Study Activity Chart */}
        <div className="lg:col-span-7">
          <WeeklyChart
            data={weeklyStudyData}
            totalHours={weeklyMetrics.totalHours}
          />
        </div>

        {/* Right Col (5/12): Upcoming Tasks List */}
        <div className="lg:col-span-5 p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] flex flex-col">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.06]">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">
                  Upcoming Tasks
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  {taskStats.total - taskStats.completed} left
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Mark tasks complete to update stats in real-time
              </p>
            </div>

            <button
              onClick={() => setShowNewTaskModal(true)}
              aria-label="Add new academic task"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] text-xs font-medium text-slate-200 border border-white/[0.08] transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-purple-400" />
              <span>Add</span>
            </button>
          </div>

          {/* Filter Pills & Sort Dropdown */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-500 flex items-center gap-1 mr-1 whitespace-nowrap shrink-0">
                <Filter className="w-3 h-3" /> Filter:
              </span>
              {(['all', 'pending', 'completed'] as const).map((filterKey) => (
                <button
                  key={filterKey}
                  type="button"
                  onClick={() => setTaskFilter(filterKey)}
                  className={`px-2.5 py-1 rounded-lg text-xs capitalize whitespace-nowrap shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60 ${
                    taskFilter === filterKey
                      ? 'bg-purple-500/20 text-purple-300 font-semibold border border-purple-500/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                  }`}
                >
                  {filterKey}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <label
                htmlFor="dashboard-task-sort"
                className="text-[11px] text-slate-500 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <ArrowUpDown className="w-3 h-3" /> Sort:
              </label>
              <select
                id="dashboard-task-sort"
                aria-label="Sort academic tasks by"
                value={taskSort}
                onChange={(e) => setTaskSort(e.target.value as TaskSortOption)}
                className="px-2.5 py-1 rounded-lg bg-[#141B2D] border border-white/[0.1] text-slate-200 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors hover:border-purple-500/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60 focus:border-purple-500"
              >
                <option value="dueDate">Due Date</option>
                <option value="priority">Priority</option>
                <option value="courseCode">Course Code</option>
              </select>
            </div>
          </div>

          {/* Tasks Container */}
          {filteredTasks.length === 0 ? (
            <div className="flex-1 py-12 text-center text-slate-500 text-xs">
              No tasks match this filter.
            </div>
          ) : (
            <ul
              aria-label="Upcoming academic tasks"
              data-testid="dashboard-task-list"
              className="flex-1 space-y-2.5 overflow-y-auto max-h-[330px] pr-1"
            >
              {filteredTasks.map((task) => {
                const priorityBadge = {
                  high: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
                  medium: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
                  low: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
                }[task.priority];

                return (
                  <li
                    key={task.id}
                    className={`flex items-start gap-3 p-3 rounded-xl border transition-all ${
                      task.completed
                        ? 'bg-white/[0.01] border-white/[0.04] opacity-60'
                        : 'bg-white/[0.03] hover:bg-white/[0.05] border-white/[0.06] hover:border-purple-500/30'
                    }`}
                  >
                    {/* Interactive Checkbox */}
                    <button
                      onClick={() => onToggleTask(task.id)}
                      aria-label={`Mark "${task.title}" as ${task.completed ? 'incomplete' : 'complete'}`}
                      className={`mt-0.5 flex items-center justify-center w-5 h-5 rounded-md border transition-all ${
                        task.completed
                          ? 'bg-purple-600 border-purple-500 text-white shadow-sm shadow-purple-500/40'
                          : 'border-slate-600 hover:border-purple-400 bg-white/[0.02]'
                      }`}
                    >
                      {task.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </button>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                          {task.courseCode}
                        </span>
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded border ${priorityBadge}`}
                        >
                          {task.priority}
                        </span>
                        <span className="text-[11px] text-slate-500 ml-auto">
                          {task.dueDate}
                        </span>
                      </div>

                      <p
                        className={`text-xs font-medium leading-snug break-words ${
                          task.completed
                            ? 'line-through text-slate-500'
                            : 'text-slate-200'
                        }`}
                      >
                        {task.title}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Quick Action Cards (4 modules) */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-white tracking-tight">
              Quick Academic Actions
            </h3>
            <p className="text-xs text-slate-400">
              One-click access to intelligent study workflows
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Action 1: Ask AI */}
          <div
            onClick={() => onNavigate('tutor')}
            role="button"
            tabIndex={0}
            className="p-5 rounded-2xl bg-gradient-to-br from-purple-950/30 to-indigo-950/20 border border-purple-500/20 hover:border-purple-500/50 hover:shadow-lg hover:shadow-purple-950/40 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                <Bot className="w-5 h-5" />
              </div>
              <ArrowRight className="w-4 h-4 text-purple-400 group-hover:translate-x-1 transition-transform" />
            </div>
            <h4 className="text-sm font-bold text-white mb-1">Ask AI Tutor</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              Step-by-step explanations for lecture concepts, problem sets & exam prep.
            </p>
          </div>

          {/* Action 2: Summarize Notes */}
          <div
            onClick={() => onNavigate('notes')}
            role="button"
            tabIndex={0}
            className="p-5 rounded-2xl bg-gradient-to-br from-sky-950/30 to-blue-950/20 border border-sky-500/20 hover:border-sky-500/50 hover:shadow-lg hover:shadow-sky-950/40 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                <FileText className="w-5 h-5" />
              </div>
              <ArrowRight className="w-4 h-4 text-sky-400 group-hover:translate-x-1 transition-transform" />
            </div>
            <h4 className="text-sm font-bold text-white mb-1">Summarize Notes</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              Turn long lecture slides into active recall flashcards & high-yield summaries.
            </p>
          </div>

          {/* Action 3: Generate Quiz */}
          <div
            onClick={() => onNavigate('quiz')}
            role="button"
            tabIndex={0}
            className="p-5 rounded-2xl bg-gradient-to-br from-emerald-950/30 to-teal-950/20 border border-emerald-500/20 hover:border-emerald-500/50 hover:shadow-lg hover:shadow-emerald-950/40 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                <HelpCircle className="w-5 h-5" />
              </div>
              <ArrowRight className="w-4 h-4 text-emerald-400 group-hover:translate-x-1 transition-transform" />
            </div>
            <h4 className="text-sm font-bold text-white mb-1">Generate Quiz</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              Generate 4-question mastery checkpoints to stress-test your knowledge.
            </p>
          </div>

          {/* Action 4: Plan Study */}
          <div
            onClick={() => onNavigate('planner')}
            role="button"
            tabIndex={0}
            className="p-5 rounded-2xl bg-gradient-to-br from-amber-950/30 to-orange-950/20 border border-amber-500/20 hover:border-amber-500/50 hover:shadow-lg hover:shadow-amber-950/40 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                <Calendar className="w-5 h-5" />
              </div>
              <ArrowRight className="w-4 h-4 text-amber-400 group-hover:translate-x-1 transition-transform" />
            </div>
            <h4 className="text-sm font-bold text-white mb-1">Plan Study</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              Launch the 25-minute Pomodoro focus timer and map exam countdowns.
            </p>
          </div>
        </div>
      </div>

      {/* Recent Activity Section */}
      <div className="p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08]">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/[0.06]">
          <div>
            <h3 className="text-base font-bold text-white tracking-tight">
              Recent Activity
            </h3>
            <p className="text-xs text-slate-400">
              Your latest study sessions, notes added, and quiz evaluations
            </p>
          </div>
          <span className="text-[10px] font-mono text-slate-500 uppercase">
            Live Stream
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {recentActivity.map((activity) => (
            <div
              key={activity.id}
              className="p-3.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.05] transition-colors"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-purple-300 border border-slate-700">
                  {activity.courseCode}
                </span>
                <span className="text-[10px] text-slate-500">
                  {activity.timestamp}
                </span>
              </div>
              <h5 className="text-xs font-semibold text-white truncate mb-1">
                {activity.title}
              </h5>
              <p className="text-[11px] text-slate-400 line-clamp-2">
                {activity.description}
              </p>
              {activity.score && (
                <div className="mt-2 text-[10px] font-semibold text-emerald-400">
                  Score: {activity.score}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Modal: Add Task */}
      {showNewTaskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="w-full max-w-md p-6 rounded-2xl bg-[#0F1424] border border-white/[0.1] shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-1">Add Academic Task</h3>
            <p className="text-xs text-slate-400 mb-4">
              Keep your study schedule organized across your courses.
            </p>

            <form onSubmit={handleCreateTask} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Task Title
                </label>
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="e.g. Complete Problem Set 5"
                  className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.1] text-white text-sm focus:outline-none focus:border-purple-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Course Code
                  </label>
                  <select
                    value={newTaskCourse}
                    onChange={(e) => setNewTaskCourse(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#141B2D] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-purple-500"
                  >
                    {subjects.map((subj) => (
                      <option key={subj.id} value={subj.code}>
                        {subj.code} — {subj.name}
                      </option>
                    ))}
                    <option value="GEN">General</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Priority
                  </label>
                  <select
                    value={newTaskPriority}
                    onChange={(e) => setNewTaskPriority(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-[#141B2D] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-purple-500"
                  >
                    <option value="high">High Priority</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Due Date
                </label>
                <input
                  type="text"
                  value={newTaskDueDate}
                  onChange={(e) => setNewTaskDueDate(e.target.value)}
                  placeholder="e.g. Friday, 11:59 PM"
                  className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewTaskModal(false)}
                  className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.08] text-slate-300 text-xs font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-600/30 transition-colors"
                >
                  Save Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
