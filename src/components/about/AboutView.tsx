import React from 'react';
import {
  ArrowLeft,
  Bot,
  Calendar,
  ExternalLink,
  FileText,
  Github,
  GraduationCap,
  HelpCircle,
  Instagram,
  Linkedin,
  Sparkles,
} from 'lucide-react';

interface AboutViewProps {
  onBack?: () => void;
}

const CREATOR_PROFILE = {
  name: 'Jitendra Kumar',
  initials: 'JK',
  role: 'Founder & Creator of Campus AI',
  project: 'Campus AI',
  tagline: 'Your AI-powered student workspace.',
  appDescription:
    'Campus AI brings AI-powered learning, smart notes, quiz generation, and study planning together in one place — helping students learn, organize, and prepare more effectively.',
  creatorIntro:
    'Building Campus AI with the goal of making AI-powered learning tools more accessible and useful for students.',
  footerText: '© 2026 Campus AI · Created by Jitendra Kumar',
  socials: [
    {
      name: 'LinkedIn',
      handle: 'jitendra-kumar-58a414336',
      href: 'https://linkedin.com/in/jitendra-kumar-58a414336',
      icon: Linkedin,
      accentClass:
        'text-sky-300 bg-sky-500/10 border-sky-500/25 group-hover:border-sky-400/50 group-hover:bg-sky-500/15',
    },
    {
      name: 'GitHub',
      handle: 'Jinuu73',
      href: 'https://github.com/Jinuu73',
      icon: Github,
      accentClass:
        'text-cyan-300 bg-cyan-500/10 border-cyan-500/25 group-hover:border-cyan-400/50 group-hover:bg-cyan-500/15',
    },
    {
      name: 'Instagram',
      handle: '@xdz__jatin',
      href: 'https://instagram.com/xdz__jatin',
      icon: Instagram,
      accentClass:
        'text-purple-300 bg-purple-500/10 border-purple-500/25 group-hover:border-purple-400/50 group-hover:bg-purple-500/15',
    },
  ],
} as const;

const WORKSPACE_MODULES = [
  {
    title: 'AI Tutor',
    description: 'Concept breakdowns and exam guidance tailored to your coursework.',
    icon: Bot,
    iconColor: 'text-purple-300 bg-purple-500/15 border-purple-500/25',
  },
  {
    title: 'Smart Notes',
    description: 'Organize lecture PDFs and synthesized summaries by subject.',
    icon: FileText,
    iconColor: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/25',
  },
  {
    title: 'Quiz Generator',
    description: 'Turn study material into practice questions and track readiness.',
    icon: HelpCircle,
    iconColor: 'text-sky-300 bg-sky-500/15 border-sky-500/25',
  },
  {
    title: 'Study Planner',
    description: 'Structure tasks, sessions, and focus blocks across your term.',
    icon: Calendar,
    iconColor: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/25',
  },
] as const;

export const AboutView: React.FC<AboutViewProps> = ({ onBack }) => {
  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-300 pb-6">
      {/* Top Bar / Back Action */}
      <div className="flex items-center justify-between gap-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-cyan-400/35 text-xs font-semibold text-slate-200 hover:text-white transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" />
            <span>Back</span>
          </button>
        ) : (
          <div />
        )}

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/25 text-[11px] font-mono text-cyan-300">
          <Sparkles className="w-3 h-3" />
          <span>About Campus AI</span>
        </span>
      </div>

      {/* Campus AI Hero Card */}
      <section className="relative overflow-hidden p-6 sm:p-8 rounded-2xl bg-[#0D121F]/90 backdrop-blur-xl border border-cyan-500/25 shadow-[0_0_28px_-8px_rgba(34,211,238,0.2)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-cyan-500/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 w-64 h-64 rounded-full bg-purple-600/15 blur-3xl"
        />

        <div className="relative z-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-600 via-indigo-600 to-cyan-500 shadow-lg shadow-cyan-500/20 shrink-0">
              <GraduationCap className="w-7 h-7 text-white" />
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  {CREATOR_PROFILE.project}
                </h1>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  Student OS
                </span>
              </div>
              <p className="text-sm sm:text-base font-semibold text-cyan-300">
                {CREATOR_PROFILE.tagline}
              </p>
            </div>
          </div>

          <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
            {CREATOR_PROFILE.appDescription}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {WORKSPACE_MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.title}
                  className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.07] flex items-start gap-3"
                >
                  <div
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${mod.iconColor}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xs font-bold text-white">{mod.title}</h2>
                    <p className="text-[11px] text-slate-400 leading-relaxed mt-0.5">
                      {mod.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Meet the Creator Section */}
      <section className="p-6 sm:p-8 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] space-y-6">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/[0.06]">
          <span className="text-[11px] font-mono uppercase tracking-widest text-cyan-300 font-semibold">
            Meet the Creator
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            Founder & Creator
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          {/* Initials Monogram Avatar */}
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-cyan-500/40 via-indigo-500/40 to-purple-600/50 p-[1.5px] shrink-0 shadow-[0_0_24px_-6px_rgba(34,211,238,0.35)]">
            <div className="w-full h-full rounded-[14px] bg-[#0B101D] flex items-center justify-center">
              <span className="text-lg font-extrabold tracking-wider text-transparent bg-clip-text bg-gradient-to-br from-cyan-300 to-purple-300">
                {CREATOR_PROFILE.initials}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 min-w-0">
            <h2 className="text-xl font-extrabold text-white tracking-tight">
              {CREATOR_PROFILE.name}
            </h2>
            <p className="text-xs font-semibold text-purple-300">
              {CREATOR_PROFILE.role}
            </p>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed pt-1">
              {CREATOR_PROFILE.creatorIntro}
            </p>
          </div>
        </div>

        {/* Social Profiles */}
        <div className="space-y-3 pt-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Social Profiles
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {CREATOR_PROFILE.socials.map((social) => {
              const Icon = social.icon;
              return (
                <a
                  key={social.name}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${social.name} profile of ${CREATOR_PROFILE.name}`}
                  className="group p-3.5 rounded-xl bg-[#0B101D]/80 hover:bg-white/[0.05] border border-white/[0.08] hover:border-cyan-400/40 transition-all duration-200 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${social.accentClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-white block">
                        {social.name}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 group-hover:text-slate-300 truncate block">
                        {social.handle}
                      </span>
                    </div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-300 shrink-0 transition-colors" />
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* About Page Footer */}
      <footer className="pt-2 text-center">
        <p className="text-xs font-mono text-slate-400">
          {CREATOR_PROFILE.footerText}
        </p>
      </footer>
    </div>
  );
};
