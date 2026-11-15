import React, { useState, useEffect } from 'react';
import {
  Search,
  X,
  FileText,
  CheckCircle,
  BookMarked,
  Bot,
  HelpCircle,
  Calendar,
  ArrowRight,
  Info,
} from 'lucide-react';
import { NavItem } from '../layout/Sidebar';
import { SmartNote, UserSubject } from '../../data/mockData';
import { AcademicTask } from '../../utils/academic-logic';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tab: NavItem) => void;
  onSelectSubjectNotes?: (subjectId: string) => void;
  subjects: UserSubject[];
  tasks: AcademicTask[];
  notes: SmartNote[];
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onSelectSubjectNotes,
  subjects,
  tasks,
  notes,
}) => {
  const [query, setQuery] = useState('');

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!isOpen) return null;

  const cleanQuery = query.toLowerCase().trim();

  // Search matches
  const matchedTasks = tasks.filter(
    (t) =>
      t.title.toLowerCase().includes(cleanQuery) ||
      t.courseCode.toLowerCase().includes(cleanQuery)
  );

  const matchedNotes = notes.filter(
    (n) =>
      n.title.toLowerCase().includes(cleanQuery) ||
      n.courseCode.toLowerCase().includes(cleanQuery) ||
      n.courseName.toLowerCase().includes(cleanQuery) ||
      n.tags.some((t) => t.toLowerCase().includes(cleanQuery))
  );

  const matchedSubjects = subjects.filter(
    (s) =>
      s.code.toLowerCase().includes(cleanQuery) ||
      s.name.toLowerCase().includes(cleanQuery) ||
      (s.instructor || '').toLowerCase().includes(cleanQuery)
  );

  const handleAction = (tab: NavItem) => {
    onNavigate(tab);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-2xl rounded-2xl bg-[#0F1424] border border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[75vh]">
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-white/[0.08] gap-3">
          <Search className="w-5 h-5 text-purple-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your subjects, notes, tasks, or jump to a module..."
            className="flex-1 bg-transparent text-white text-sm placeholder:text-slate-500 focus:outline-none"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="text-slate-400 hover:text-white p-1"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-white/[0.06] rounded border border-white/[0.1]">
            ESC
          </kbd>
        </div>

        {/* Results Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Quick Navigations */}
          {!cleanQuery && (
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Quick Navigation
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => handleAction('subjects')}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] text-left text-xs font-medium text-slate-200 transition-colors"
                >
                  <BookMarked className="w-4 h-4 text-purple-400" />
                  <span>My Subjects</span>
                </button>
                <button
                  onClick={() => handleAction('notes')}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] text-left text-xs font-medium text-slate-200 transition-colors"
                >
                  <FileText className="w-4 h-4 text-sky-400" />
                  <span>Smart Notes</span>
                </button>
                <button
                  onClick={() => handleAction('tutor')}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] text-left text-xs font-medium text-slate-200 transition-colors"
                >
                  <Bot className="w-4 h-4 text-indigo-400" />
                  <span>AI Tutor</span>
                </button>
                <button
                  onClick={() => handleAction('quiz')}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] text-left text-xs font-medium text-slate-200 transition-colors"
                >
                  <HelpCircle className="w-4 h-4 text-emerald-400" />
                  <span>Quiz Generator</span>
                </button>
                <button
                  onClick={() => handleAction('planner')}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] text-left text-xs font-medium text-slate-200 transition-colors"
                >
                  <Calendar className="w-4 h-4 text-amber-400" />
                  <span>Study Planner</span>
                </button>
                <button
                  onClick={() => handleAction('about')}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] text-left text-xs font-medium text-slate-200 transition-colors"
                >
                  <Info className="w-4 h-4 text-cyan-400" />
                  <span>About Campus AI</span>
                </button>
              </div>
            </div>
          )}

          {/* Matched Subjects */}
          {matchedSubjects.length > 0 && cleanQuery && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Subjects ({matchedSubjects.length})
              </span>
              {matchedSubjects.map((s) => (
                <div
                  key={s.id}
                  onClick={() => {
                    if (onSelectSubjectNotes) {
                      onSelectSubjectNotes(s.id);
                      onClose();
                    } else {
                      handleAction('notes');
                    }
                  }}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.05] text-xs cursor-pointer group"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-purple-300">
                      {s.code}
                    </span>
                    <span className="font-semibold text-white">{s.name}</span>
                    {s.instructor && (
                      <span className="text-slate-500 hidden sm:inline">• {s.instructor}</span>
                    )}
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-purple-400 group-hover:translate-x-1 transition-all" />
                </div>
              ))}
            </div>
          )}

          {/* Matched Notes */}
          {matchedNotes.length > 0 && cleanQuery && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Notes ({matchedNotes.length})
              </span>
              {matchedNotes.map((note) => (
                <div
                  key={note.id}
                  onClick={() => handleAction('notes')}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.05] text-xs cursor-pointer group"
                >
                  <div className="flex items-center gap-2 truncate">
                    <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                    <span className="font-semibold text-white truncate">{note.title}</span>
                    <span className="text-[10px] text-purple-300 font-mono">
                      {note.courseCode}
                    </span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-purple-400 shrink-0 group-hover:translate-x-1 transition-all" />
                </div>
              ))}
            </div>
          )}

          {/* Matched Tasks */}
          {matchedTasks.length > 0 && cleanQuery && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Tasks ({matchedTasks.length})
              </span>
              {matchedTasks.map((t) => (
                <div
                  key={t.id}
                  onClick={() => handleAction('dashboard')}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.05] text-xs cursor-pointer group"
                >
                  <div className="flex items-center gap-2 truncate">
                    <CheckCircle
                      className={`w-4 h-4 shrink-0 ${
                        t.completed ? 'text-purple-400' : 'text-slate-500'
                      }`}
                    />
                    <span
                      className={`font-medium truncate ${
                        t.completed ? 'line-through text-slate-500' : 'text-white'
                      }`}
                    >
                      {t.title}
                    </span>
                    <span className="text-[10px] text-slate-400">{t.dueDate}</span>
                  </div>
                  <span className="text-[9px] uppercase font-bold text-purple-300">
                    {t.courseCode}
                  </span>
                </div>
              ))}
            </div>
          )}

          {cleanQuery &&
            matchedSubjects.length === 0 &&
            matchedNotes.length === 0 &&
            matchedTasks.length === 0 && (
              <div className="py-12 text-center text-slate-500 text-xs">
                No results found for "{query}". Try searching by subject name, course code, note title, or tag.
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
