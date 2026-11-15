import React from 'react';
import {
  LayoutDashboard,
  Bot,
  FileText,
  HelpCircle,
  Calendar,
  TrendingUp,
  Settings,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Flame,
  LogOut,
  BookMarked,
  Info,
} from 'lucide-react';

export type NavItem =
  | 'dashboard'
  | 'subjects'
  | 'tutor'
  | 'notes'
  | 'quiz'
  | 'planner'
  | 'progress'
  | 'settings'
  | 'about';

interface SidebarProps {
  activeTab: NavItem;
  setActiveTab: (tab: NavItem) => void;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  streakDays: number;
  onLogout?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  collapsed,
  setCollapsed,
  mobileOpen,
  setMobileOpen,
  streakDays,
  onLogout,
}) => {
  const navItems = [
    { id: 'dashboard' as NavItem, label: 'Dashboard', icon: LayoutDashboard },
    { id: 'subjects' as NavItem, label: 'My Subjects', icon: BookMarked },
    { id: 'tutor' as NavItem, label: 'AI Tutor', icon: Bot, badge: 'AI' },
    { id: 'notes' as NavItem, label: 'Smart Notes', icon: FileText },
    { id: 'quiz' as NavItem, label: 'Quiz Generator', icon: HelpCircle },
    { id: 'planner' as NavItem, label: 'Study Planner', icon: Calendar },
    { id: 'progress' as NavItem, label: 'Progress Tracker', icon: TrendingUp },
    { id: 'settings' as NavItem, label: 'Settings', icon: Settings },
    { id: 'about' as NavItem, label: 'About', icon: Info },
  ];

  const handleSelect = (id: NavItem) => {
    setActiveTab(id);
    setMobileOpen(false);
  };

  return (
    <>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 flex flex-col bg-[#0D121F]/90 backdrop-blur-xl border-r border-white/[0.08] transition-all duration-300 ease-in-out lg:static ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'w-20' : 'w-64'}`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between h-18 px-4 border-b border-white/[0.06]">
          <div
            onClick={() => handleSelect('dashboard')}
            className="flex items-center gap-3 cursor-pointer group select-none overflow-hidden"
          >
            <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-purple-600 via-indigo-600 to-sky-500 shadow-lg shadow-purple-500/20 group-hover:shadow-purple-500/35 transition-all">
              <GraduationCap className="w-5 h-5 text-white" />
              <div className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#0D121F]" />
            </div>
            {!collapsed && (
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold text-base tracking-tight text-white group-hover:text-purple-300 transition-colors">
                    Campus<span className="text-purple-400">AI</span>
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                    OS
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 font-medium truncate">
                  Student Operating System
                </span>
              </div>
            )}
          </div>

          {/* Desktop collapse button */}
          <button
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Learning Streak Ribbon */}
        {!collapsed && (
          <div className="px-3 pt-3">
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-gradient-to-r from-purple-950/40 via-indigo-950/30 to-purple-950/40 border border-purple-500/20">
              <div className="flex items-center gap-2">
                <div className="flex items-center justify-center w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400">
                  <Flame className="w-4 h-4 fill-amber-400" />
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-slate-200">
                    {streakDays}-Day Streak
                  </span>
                  <span className="text-[10px] text-slate-400">Fall 2026 Term</span>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full border border-purple-500/20">
                Active
              </span>
            </div>
          </div>
        )}

        {/* Navigation list */}
        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto" aria-label="Main Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleSelect(item.id)}
                aria-label={item.label}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 group relative ${
                  isActive
                    ? 'bg-gradient-to-r from-purple-600/25 to-indigo-600/15 text-white border border-purple-500/40 shadow-sm shadow-purple-500/10'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                } ${collapsed ? 'justify-center px-0' : ''}`}
              >
                <div
                  className={`flex items-center justify-center w-8 h-8 rounded-lg transition-colors ${
                    isActive
                      ? 'bg-purple-500/20 text-purple-300'
                      : 'text-slate-400 group-hover:text-purple-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>

                {!collapsed && (
                  <span className="flex-1 text-left truncate">{item.label}</span>
                )}

                {!collapsed && item.badge && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                    {item.badge}
                  </span>
                )}

                {/* Subtle active indicator bar */}
                {isActive && (
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-r bg-purple-400 shadow-[0_0_8px_rgba(168,85,247,0.8)]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom AI Companion Card & Sign Out */}
        <div className="p-3 border-t border-white/[0.06] space-y-2.5">
          {!collapsed && (
            <div className="p-3 rounded-xl bg-gradient-to-br from-indigo-950/60 to-purple-950/40 border border-indigo-500/20">
              <div className="flex items-center gap-2 mb-1.5">
                <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                <span className="text-xs font-semibold text-purple-200">
                  Study Buddy Ready
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed mb-2">
                Need help reviewing a lecture concept or preparing for an upcoming exam?
              </p>
              <button
                onClick={() => handleSelect('tutor')}
                className="w-full py-1.5 px-2.5 rounded-lg text-xs font-medium text-white bg-purple-600 hover:bg-purple-500 transition-colors flex items-center justify-center gap-1.5 shadow-sm"
              >
                <span>Ask AI Tutor</span>
              </button>
            </div>
          )}

          {onLogout && (
            <button
              onClick={onLogout}
              aria-label="Log out"
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-300 hover:text-rose-200 bg-rose-500/5 hover:bg-rose-500/15 border border-rose-500/20 transition-colors ${
                collapsed ? 'justify-center px-0' : ''
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!collapsed && <span>Log Out</span>}
            </button>
          )}
        </div>
      </aside>
    </>
  );
};
