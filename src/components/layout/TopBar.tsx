import React, { useState } from 'react';
import {
  Search,
  Bell,
  Menu,
  Sparkles,
  Command,
  CheckCircle2,
  AlertCircle,
  Info,
  X,
  LogOut,
  Cloud,
  Timer,
} from 'lucide-react';
import { NotificationItem } from '../../data/mockData';
import { NavItem } from './Sidebar';
import { getUserInitials } from '../../utils/firebase-helpers';
import { PomodoroMode } from '../../utils/pomodoro';

interface TopBarProps {
  onOpenSearch: () => void;
  onOpenMobileMenu: () => void;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  studentName: string;
  university: string;
  email?: string;
  photoUrl?: string;
  onNavigate: (tab: NavItem) => void;
  onLogout?: () => void;
  focusClock?: string;
  focusMode?: PomodoroMode;
  focusRunning?: boolean;
  focusActive?: boolean;
  onOpenFocusMode?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenSearch,
  onOpenMobileMenu,
  notifications,
  onMarkNotificationRead,
  studentName,
  university,
  email,
  photoUrl,
  onNavigate,
  onLogout,
  focusClock,
  focusMode = 'focus',
  focusRunning = false,
  focusActive = false,
  onOpenFocusMode,
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;
  const initials = getUserInitials(studentName, email);

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-2 h-18 px-3 sm:px-6 bg-[#080B11]/80 backdrop-blur-xl border-b border-white/[0.08]">
      {/* Left section: mobile hamburger + search */}
      <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0 max-w-xl">
        <button
          onClick={onOpenMobileMenu}
          aria-label="Open mobile menu"
          className="flex lg:hidden items-center justify-center w-9 h-9 shrink-0 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Global Search Bar */}
        <button
          onClick={onOpenSearch}
          aria-label="Search courses, notes, and tasks"
          className="w-full min-w-0 flex items-center justify-between px-2.5 sm:px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/[0.08] hover:border-purple-500/30 text-slate-400 hover:text-slate-200 transition-all text-sm group"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Search className="w-4 h-4 shrink-0 text-slate-400 group-hover:text-purple-400 transition-colors" />
            <span className="truncate text-xs sm:text-sm sm:hidden">Search...</span>
            <span className="truncate text-xs sm:text-sm hidden sm:inline">
              Search courses, notes, tasks or ask AI...
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-1 shrink-0 px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.1] text-[11px] font-mono text-slate-400">
            <Command className="w-3 h-3" />
            <span>K</span>
          </div>
        </button>
      </div>

      {/* Right section: cloud sync badge + focus mode + quick action + notifications + student badge */}
      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        {/* Cloud Synced Indicator */}
        <div
          title="Authenticated with Firebase Auth and synced to Cloud Firestore"
          className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-medium text-emerald-300 select-none"
        >
          <Cloud className="w-3 h-3 text-emerald-400" />
          <span>Cloud Synced</span>
        </div>

        {/* Persistent Focus Mode Trigger / Live Status */}
        {onOpenFocusMode && (
          <button
            type="button"
            onClick={onOpenFocusMode}
            aria-label={focusActive ? `Open Focus Mode timer (${focusClock})` : 'Open Focus Mode'}
            title="Open Focus Mode timer overlay"
            className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold shrink-0 transition-all active:scale-95 ${
              focusActive
                ? focusMode === 'focus'
                  ? 'bg-purple-500/15 hover:bg-purple-500/25 border-purple-500/40 text-purple-200'
                  : 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-200'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-slate-300 hover:text-white'
            }`}
          >
            {focusRunning && (
              <span
                className={`w-2 h-2 rounded-full animate-pulse shrink-0 ${
                  focusMode === 'focus' ? 'bg-purple-400' : 'bg-sky-400'
                }`}
              />
            )}
            <Timer className="w-3.5 h-3.5 shrink-0" />
            <span className={focusActive ? 'font-mono tabular-nums text-[11px] sm:text-xs' : 'hidden sm:inline'}>
              {focusActive && focusClock ? focusClock : 'Focus'}
            </span>
          </button>
        )}

        {/* Quick Action: Ask AI button */}
        <button
          onClick={() => onNavigate('tutor')}
          aria-label="Quick launch AI Tutor"
          className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md shadow-purple-600/20 transition-all active:scale-95"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Ask Tutor</span>
        </button>

        {/* Notifications Popover */}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            aria-label={`Notifications, ${unreadCount} unread`}
            className="relative flex items-center justify-center w-9 h-9 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.06] border border-white/[0.05] transition-colors"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-purple-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-purple-500" />
              </span>
            )}
          </button>

          {showNotifications && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowNotifications(false)}
                aria-hidden="true"
              />
              <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-[#0F1424] border border-white/[0.1] shadow-2xl p-4 z-50 backdrop-blur-2xl">
                <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">Notifications</h3>
                    {unreadCount > 0 && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                        {unreadCount} new
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => setShowNotifications(false)}
                    className="text-slate-400 hover:text-white"
                    aria-label="Close notifications"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="py-2 space-y-2 max-h-72 overflow-y-auto">
                  {notifications.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => onMarkNotificationRead(item.id)}
                      className={`p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                        item.read
                          ? 'bg-white/[0.02] border-white/[0.04] text-slate-400'
                          : 'bg-purple-950/20 border-purple-500/30 text-slate-200'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {item.type === 'urgent' && (
                          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        )}
                        {item.type === 'success' && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        )}
                        {item.type === 'info' && (
                          <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-0.5">
                            <p className="font-semibold text-white truncate">{item.title}</p>
                            <span className="text-[10px] text-slate-500">{item.time}</span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-slate-400">{item.message}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-white/[0.08] flex justify-between items-center text-[11px] text-slate-400">
                  <span>Fall 2026 Academic Alerts</span>
                  <button
                    onClick={() => {
                      notifications.forEach((n) => onMarkNotificationRead(n.id));
                    }}
                    className="text-purple-400 hover:text-purple-300 font-medium"
                  >
                    Mark all as read
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Student Profile avatar & info */}
        <button
          onClick={() => onNavigate('settings')}
          aria-label="View Student Settings"
          className="flex items-center gap-2.5 p-1 sm:px-2.5 sm:py-1.5 rounded-xl hover:bg-white/[0.05] border border-transparent hover:border-white/[0.08] transition-colors"
        >
          <div className="relative">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-purple-600 to-sky-400 p-[1.5px] overflow-hidden">
              {photoUrl ? (
                <img
                  src={photoUrl}
                  alt={studentName}
                  className="w-full h-full rounded-full object-cover bg-[#0D121F]"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-[#0D121F] flex items-center justify-center text-xs font-bold text-white">
                  {initials}
                </div>
              )}
            </div>
            <div className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#080B11]" />
          </div>
          <div className="hidden xl:flex flex-col text-left">
            <span className="text-xs font-semibold text-white leading-tight max-w-[140px] truncate">
              {studentName}
            </span>
            <span className="text-[10px] text-slate-400 leading-tight max-w-[140px] truncate">
              {university}
            </span>
          </div>
        </button>

        {/* Direct Logout Button */}
        {onLogout && (
          <button
            onClick={onLogout}
            title="Log out"
            aria-label="Log out"
            className="flex items-center justify-center w-9 h-9 rounded-xl text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 border border-white/[0.05] hover:border-rose-500/30 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
};
