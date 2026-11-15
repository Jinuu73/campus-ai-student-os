import React, { useEffect, useState } from 'react';
import {
  User,
  Save,
  Check,
  Clock,
  ShieldCheck,
  Copy,
  LogOut,
  Calendar,
  Mail,
  AlertCircle,
  Loader2,
  Send,
  Info,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { formatAccountCreationDate, getUserInitials } from '../../utils/firebase-helpers';

interface SettingsViewProps {
  studentProfile: {
    uid?: string;
    name: string;
    email: string;
    photoUrl?: string;
    providerId?: string;
    university: string;
    major: string;
    classYear: string;
    studentId: string;
    weeklyTargetHours: number;
    createdAt?: string | null;
    emailVerified?: boolean;
  };
  onUpdateProfile: (updated: Partial<{
    name: string;
    university: string;
    major: string;
    weeklyTargetHours: number;
  }>) => Promise<void> | void;
  onLogout?: () => Promise<void> | void;
  onOpenAbout?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  studentProfile,
  onUpdateProfile,
  onLogout,
  onOpenAbout,
}) => {
  const { resendVerificationEmail } = useAuth();

  const [name, setName] = useState(studentProfile.name);
  const [university, setUniversity] = useState(studentProfile.university);
  const [major, setMajor] = useState(studentProfile.major);
  const [weeklyTargetHours, setWeeklyTargetHours] = useState(studentProfile.weeklyTargetHours);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);

  useEffect(() => {
    setName(studentProfile.name);
    setUniversity(studentProfile.university);
    setMajor(studentProfile.major);
    setWeeklyTargetHours(studentProfile.weeklyTargetHours);
  }, [studentProfile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setSaveError('Full Name cannot be empty.');
      return;
    }

    setIsSaving(true);
    try {
      await onUpdateProfile({
        name: trimmedName,
        university: university.trim(),
        major: major.trim(),
        weeklyTargetHours: Number(weeklyTargetHours),
      });
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to save profile preferences to Firestore.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyUid = () => {
    if (!studentProfile.uid) return;
    navigator.clipboard.writeText(studentProfile.uid);
    setCopiedUid(true);
    setTimeout(() => setCopiedUid(false), 2000);
  };

  const handleResendVerification = async () => {
    setSendingVerification(true);
    setSaveError(null);
    try {
      await resendVerificationEmail();
      setVerificationSent(true);
      setTimeout(() => setVerificationSent(false), 4000);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to send verification email right now.'
      );
    } finally {
      setSendingVerification(false);
    }
  };

  const initials = getUserInitials(studentProfile.name, studentProfile.email);
  const formattedCreatedAt = formatAccountCreationDate(studentProfile.createdAt);
  const providerLabel =
    studentProfile.providerId === 'google.com' ? 'Google Sign-In' : 'Email & Password';

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-300">
      {/* Header */}
      <div className="p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-white tracking-tight">
            Student Profile & Settings
          </h2>
          <p className="text-xs text-slate-400">
            Manage your Firebase identity, academic profile, and semester study goals
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {savedSuccess && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-semibold animate-in fade-in">
              <Check className="w-4 h-4" />
              <span>Saved to Firestore!</span>
            </div>
          )}

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-semibold transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </button>
          )}
        </div>
      </div>

      {saveError && (
        <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Firebase Account Identity Card */}
      <div className="p-6 rounded-2xl bg-gradient-to-br from-purple-950/25 via-[#0E1324] to-[#0A0D18] border border-purple-500/25 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-purple-600 to-sky-400 p-[2px] shrink-0 overflow-hidden shadow-lg shadow-purple-600/20">
              {studentProfile.photoUrl ? (
                <img
                  src={studentProfile.photoUrl}
                  alt={studentProfile.name}
                  className="w-full h-full rounded-[14px] object-cover bg-[#0D121F]"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full rounded-[14px] bg-[#0D121F] flex items-center justify-center text-lg font-extrabold text-white">
                  {initials}
                </div>
              )}
            </div>

            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-extrabold text-white truncate">
                  {studentProfile.name}
                </h3>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  {providerLabel}
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-300 flex-wrap">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                <span className="truncate">{studentProfile.email}</span>
                {studentProfile.emailVerified ? (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    Verified
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={sendingVerification}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 flex items-center gap-1 transition-colors"
                  >
                    <Send className="w-2.5 h-2.5" />
                    <span>
                      {verificationSent
                        ? 'Verification email sent!'
                        : sendingVerification
                        ? 'Sending...'
                        : 'Verify Email'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-white/[0.07]">
          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold block">
                Unique Firebase UID
              </span>
              <span className="text-xs font-mono text-purple-200 truncate block mt-0.5">
                {studentProfile.uid || 'Unavailable'}
              </span>
            </div>
            {studentProfile.uid && (
              <button
                type="button"
                onClick={handleCopyUid}
                title="Copy Firebase UID"
                className="p-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 border border-white/[0.08] shrink-0 transition-colors"
              >
                {copiedUid ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold block">
                Account Creation Date
              </span>
              <span className="text-xs font-semibold text-white mt-0.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-sky-400" />
                {formattedCreatedAt}
              </span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.05] text-slate-300 border border-white/[0.08]">
              {studentProfile.studentId}
            </span>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Academic Profile Card */}
        <div className="p-6 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-white/[0.06]">
            <User className="w-4 h-4 text-purple-400" />
            <h3 className="text-sm font-bold text-white">Student Academic Profile</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-xs sm:text-sm focus:outline-none focus:border-purple-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Student Email
              </label>
              <input
                type="email"
                value={studentProfile.email}
                disabled
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.02] border border-white/[0.05] text-slate-400 text-xs sm:text-sm cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                University / Institution
              </label>
              <input
                type="text"
                value={university}
                onChange={(e) => setUniversity(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-xs sm:text-sm focus:outline-none focus:border-purple-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Major & Specialization
              </label>
              <input
                type="text"
                value={major}
                onChange={(e) => setMajor(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-xs sm:text-sm focus:outline-none focus:border-purple-500"
                required
              />
            </div>
          </div>
        </div>

        {/* Study Goals Card */}
        <div className="p-6 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-white/[0.06]">
            <Clock className="w-4 h-4 text-purple-400" />
            <h3 className="text-sm font-bold text-white">Study Intensity & Weekly Target</h3>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-white block">
                  Target Weekly Study Hours
                </span>
                <span className="text-[11px] text-slate-400">
                  Used to benchmark your daily study chart against semester goals
                </span>
              </div>
              <span className="text-base font-extrabold text-purple-300 font-mono">
                {weeklyTargetHours} hrs / week
              </span>
            </div>

            <input
              type="range"
              min="15"
              max="50"
              step="1"
              value={weeklyTargetHours}
              onChange={(e) => setWeeklyTargetHours(Number(e.target.value))}
              className="w-full accent-purple-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>15h (Light)</span>
              <span>30h (Standard Full-Time)</span>
              <span>50h (Pre-Med / Honors)</span>
            </div>
          </div>
        </div>

        {/* Save Bar */}
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="submit"
            disabled={isSaving}
            className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-purple-600/30 transition-all flex items-center gap-2 active:scale-95"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isSaving ? 'Saving to Firestore...' : 'Save Preferences'}</span>
          </button>
        </div>
      </form>

      {onOpenAbout && (
        <div className="p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/25 text-cyan-300 flex items-center justify-center shrink-0">
              <Info className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">About Campus AI</h3>
              <p className="text-xs text-slate-400">
                Learn more about the workspace and its creator
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAbout}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] hover:border-cyan-400/40 text-xs font-semibold text-white transition-all shrink-0"
          >
            <span>Open About Page</span>
            <ArrowRight className="w-3.5 h-3.5 text-cyan-300" />
          </button>
        </div>
      )}
    </div>
  );
};
