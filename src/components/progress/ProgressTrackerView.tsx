import React from 'react';
import {
  Award,
  BookOpen,
  CheckCircle,
  FileText,
  FileCheck,
  BookMarked,
  Plus,
} from 'lucide-react';
import { QuizAttempt, SmartNote, UserSubject } from '../../data/mockData';
import { NavItem } from '../layout/Sidebar';
import { countNotesAndPdfsForSubject, getSubjectColorMeta, normalizeCourseCode } from '../../utils/subjects';

interface ProgressTrackerViewProps {
  subjects?: UserSubject[];
  notes?: SmartNote[];
  quizAttempts?: QuizAttempt[];
  onNavigate?: (tab: NavItem) => void;
}

export const ProgressTrackerView: React.FC<ProgressTrackerViewProps> = ({
  subjects = [],
  notes = [],
  quizAttempts = [],
  onNavigate,
}) => {
  const totalNotes = notes.length;
  const totalPdfNotes = notes.filter((n) => Boolean(n.fileStats)).length;
  const totalQuizzes = quizAttempts.length;
  const overallAccuracy =
    totalQuizzes > 0
      ? Math.round(
          quizAttempts.reduce((acc, a) => acc + (Number(a.accuracy) || 0), 0) / totalQuizzes
        )
      : 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-xl font-extrabold text-white tracking-tight">
              Academic Progress & Mastery
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Live study metrics across your saved subjects, Smart Notes, PDF summaries, and Quiz attempts
          </p>
        </div>

        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('subjects')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-xs text-purple-200 font-semibold transition-colors"
          >
            <BookMarked className="w-3.5 h-3.5" />
            <span>Manage Subjects</span>
          </button>
        )}
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase">My Subjects</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
              {subjects.length}
            </div>
            <span className="text-xs text-purple-300 font-semibold">Custom curriculum</span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-purple-500/20 text-purple-400 border border-purple-500/30 flex items-center justify-center">
            <BookMarked className="w-6 h-6" />
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase">Smart Notes</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
              {totalNotes}
            </div>
            <span className="text-xs text-sky-300 font-semibold">
              {totalPdfNotes} from uploaded PDFs
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-sky-500/20 text-sky-400 border border-sky-500/30 flex items-center justify-center">
            <BookOpen className="w-6 h-6" />
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase">Quizzes Taken</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
              {totalQuizzes}
            </div>
            <span className="text-xs text-slate-400">Saved attempts</span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
            <Award className="w-6 h-6" />
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase">Quiz Mastery</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
              {overallAccuracy}%
            </div>
            <span className="text-xs text-emerald-400 font-semibold">Average accuracy</span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
            <CheckCircle className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Subjects Breakdown Table */}
      <div className="p-6 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08]">
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/[0.06]">
          <div>
            <h3 className="text-base font-bold text-white tracking-tight">Subject Activity Breakdown</h3>
            <p className="text-xs text-slate-400">
              Notes, PDFs, and quiz performance mapped to your configured subjects
            </p>
          </div>
        </div>

        {subjects.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-xs text-slate-400">
              No subjects added yet. Add your subjects to track notes, PDFs, and quiz performance per subject.
            </p>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('subjects')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Subjects</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-slate-400 uppercase font-semibold text-[10px] tracking-wider">
                  <th className="py-3 px-3">Subject</th>
                  <th className="py-3 px-3">Instructor</th>
                  <th className="py-3 px-3 text-center">Notes</th>
                  <th className="py-3 px-3 text-center">PDFs</th>
                  <th className="py-3 px-3 text-center">Quizzes</th>
                  <th className="py-3 px-3">Quiz Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {subjects.map((subject) => {
                  const colorMeta = getSubjectColorMeta(subject.color);
                  const { noteCount, pdfCount } = countNotesAndPdfsForSubject(notes, subject);
                  const subjectAttempts = quizAttempts.filter(
                    (a) => normalizeCourseCode(a.courseCode) === normalizeCourseCode(subject.code)
                  );
                  const avgAcc =
                    subjectAttempts.length > 0
                      ? Math.round(
                          subjectAttempts.reduce((acc, a) => acc + (Number(a.accuracy) || 0), 0) /
                            subjectAttempts.length
                        )
                      : 0;

                  return (
                    <tr key={subject.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-mono font-bold px-1.5 py-0.5 rounded border ${colorMeta.badgeClass}`}
                          >
                            {subject.code}
                          </span>
                          <span className="font-semibold text-white">{subject.name}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-slate-300">
                        {subject.instructor || '—'}
                      </td>
                      <td className="py-3.5 px-3 text-center text-slate-300 font-mono">
                        <span className="inline-flex items-center gap-1">
                          <FileText className="w-3 h-3 text-purple-400" />
                          {noteCount}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-center text-slate-300 font-mono">
                        <span className="inline-flex items-center gap-1">
                          <FileCheck className="w-3 h-3 text-indigo-400" />
                          {pdfCount}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-center text-slate-300 font-mono">
                        {subjectAttempts.length}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-3">
                          <div className="flex-1 h-2 rounded-full bg-white/[0.06] overflow-hidden">
                            <div
                              style={{ width: `${avgAcc}%` }}
                              className="h-full bg-gradient-to-r from-purple-500 to-sky-400 rounded-full"
                            />
                          </div>
                          <span className="font-mono text-slate-300 w-10 text-right">
                            {avgAcc}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
