import React, { useState } from 'react';
import {
  MailCheck,
  RefreshCw,
  Send,
  LogOut,
  AlertCircle,
  CheckCircle2,
  Loader2,
  GraduationCap,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export const VerifyEmailScreen: React.FC = () => {
  const {
    user,
    verificationNotice,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
  } = useAuth();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null
  );

  const handleCheckVerified = async () => {
    setChecking(true);
    setFeedback(null);
    try {
      const verified = await refreshVerificationStatus();
      if (!verified) {
        setFeedback({
          type: 'error',
          message:
            'Your email address is not verified yet. Please click the verification link in your inbox (or spam folder) and try again.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to check verification status right now. Please try again.',
      });
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setFeedback(null);
    try {
      await resendVerificationEmail();
      setFeedback({
        type: 'success',
        message: `Verification email sent to ${user?.email || 'your inbox'}. Please click the link and then press "I've Verified My Email".`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Could not send verification email right now. Please wait a minute and try again.',
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-[#080B11] text-slate-100 flex items-center justify-center p-4 sm:p-6 relative overflow-y-auto">
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 -left-40 w-[500px] h-[500px] rounded-full bg-purple-600/15 blur-[130px]" />
        <div className="absolute -bottom-40 -right-40 w-[500px] h-[500px] rounded-full bg-indigo-600/15 blur-[130px]" />
      </div>

      <div className="relative z-10 w-full max-w-lg p-7 sm:p-9 rounded-3xl bg-white/[0.03] backdrop-blur-2xl border border-white/[0.08] shadow-2xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-11 h-11 rounded-2xl bg-gradient-to-br from-purple-600 via-indigo-600 to-sky-500 shadow-lg shadow-purple-500/25">
            <GraduationCap className="w-6 h-6 text-white" />
          </div>
          <div>
            <span className="font-extrabold text-xl tracking-tight text-white">
              Campus<span className="text-purple-400">AI</span>
            </span>
            <p className="text-xs text-slate-400">Beta Account Verification</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
          <MailCheck className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <h1 className="text-base font-bold text-white">Verify your email to continue</h1>
            <p className="text-slate-300 leading-relaxed">
              We require a verified email before accessing the AI Tutor, Smart Notes PDF parser,
              Quiz Generator, and Cloud Firestore sync.
            </p>
            {user?.email && (
              <p className="text-amber-200 font-mono pt-1 break-all">Account: {user.email}</p>
            )}
          </div>
        </div>

        {!feedback && verificationNotice && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl border bg-amber-950/35 border-amber-500/40 text-amber-200 text-xs flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{verificationNotice}</span>
          </div>
        )}

        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
              feedback.type === 'error'
                ? 'bg-rose-950/30 border-rose-500/40 text-rose-200'
                : 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{feedback.message}</span>
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            onClick={handleCheckVerified}
            disabled={checking || resending}
            className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 text-white text-sm font-semibold shadow-lg shadow-purple-600/30 transition-all flex items-center justify-center gap-2"
          >
            {checking ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Checking verification status...</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>I&apos;ve Verified My Email</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={checking || resending}
            className="w-full py-2.5 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] disabled:opacity-50 text-white text-sm font-semibold transition-all flex items-center justify-center gap-2"
          >
            {resending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Sending verification email...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4 text-purple-300" />
                <span>Resend Verification Email</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={logout}
            className="w-full py-2.5 px-4 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-semibold transition-all flex items-center justify-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out / Use Another Account</span>
          </button>
        </div>
      </div>
    </div>
  );
};
