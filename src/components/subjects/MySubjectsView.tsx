import React, { useState } from 'react';
import {
  BookMarked,
  Plus,
  Pencil,
  Trash2,
  FileText,
  FileCheck,
  UploadCloud,
  ArrowRight,
  AlertCircle,
  X,
  Check,
  User,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { SmartNote, UserSubject } from '../../data/mockData';
import {
  SUBJECT_COLOR_OPTIONS,
  SubjectAccentColor,
  countNotesAndPdfsForSubject,
  getSubjectColorMeta,
  validateSubjectInput,
} from '../../utils/subjects';

interface MySubjectsViewProps {
  subjects: UserSubject[];
  notes: SmartNote[];
  onAddSubject: (input: {
    name: string;
    code: string;
    instructor?: string;
    color?: string;
  }) => Promise<UserSubject>;
  onUpdateSubject: (
    subjectId: string,
    updates: {
      name: string;
      code: string;
      instructor?: string;
      color?: string;
    }
  ) => Promise<void>;
  onDeleteSubject: (subjectId: string) => Promise<void>;
  onOpenSubjectNotes: (subjectId: string) => void;
  onGoToSmartNotesUpload: (subjectId?: string) => void;
}

export const MySubjectsView: React.FC<MySubjectsViewProps> = ({
  subjects,
  notes,
  onAddSubject,
  onUpdateSubject,
  onDeleteSubject,
  onOpenSubjectNotes,
  onGoToSmartNotesUpload,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<UserSubject | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [instructorInput, setInstructorInput] = useState('');
  const [colorInput, setColorInput] = useState<SubjectAccentColor>('purple');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [subjectToDelete, setSubjectToDelete] = useState<UserSubject | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const openAddModal = () => {
    setEditingSubject(null);
    setNameInput('');
    setCodeInput('');
    setInstructorInput('');
    setColorInput('purple');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (subject: UserSubject) => {
    setEditingSubject(subject);
    setNameInput(subject.name);
    setCodeInput(subject.code);
    setInstructorInput(subject.instructor || '');
    setColorInput(getSubjectColorMeta(subject.color).id);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const validation = validateSubjectInput(
      {
        name: nameInput,
        code: codeInput,
        instructor: instructorInput,
        color: colorInput,
      },
      subjects,
      editingSubject?.id
    );

    if (!validation.valid || !validation.normalized) {
      setFormError(validation.error || 'Please enter valid subject details.');
      return;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      if (editingSubject) {
        await onUpdateSubject(editingSubject.id, {
          name: validation.normalized.name,
          code: validation.normalized.code,
          instructor: validation.normalized.instructor || '',
          color: validation.normalized.color,
        });
        setActionFeedback({
          type: 'success',
          message: `Updated "${validation.normalized.code} — ${validation.normalized.name}".`,
        });
      } else {
        const created = await onAddSubject(validation.normalized);
        setActionFeedback({
          type: 'success',
          message: `Added subject "${created.code} — ${created.name}" to your curriculum.`,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Unable to save subject to Cloud Firestore. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!subjectToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await onDeleteSubject(subjectToDelete.id);
      setActionFeedback({
        type: 'success',
        message: `Removed "${subjectToDelete.code} — ${subjectToDelete.name}". All previously saved notes and PDF records remain accessible in Smart Notes.`,
      });
      setSubjectToDelete(null);
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to delete subject from Cloud Firestore.',
      });
      setSubjectToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const deleteCounts = subjectToDelete
    ? countNotesAndPdfsForSubject(notes, subjectToDelete)
    : { noteCount: 0, pdfCount: 0 };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h2 className="text-xl font-extrabold text-white tracking-tight">My Subjects</h2>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
              {subjects.length} {subjects.length === 1 ? 'Subject' : 'Subjects'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Manage your own courses and subject codes. Subjects sync across Smart Notes, PDF Uploads, Quizzes, and AI Tutor.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-lg shadow-purple-600/30 border border-purple-400/30 transition-all active:scale-95 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Subject</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {actionFeedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionFeedback.type === 'success' ? (
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{actionFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="text-slate-400 hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Subjects Grid or Clean Empty State */}
      {subjects.length === 0 ? (
        <div className="p-8 sm:p-10 rounded-2xl bg-gradient-to-br from-[#0F1426] to-[#0A0D18] border border-white/[0.08] text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-300 mx-auto">
            <BookMarked className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className="text-base font-bold text-white">No subjects added yet</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Campus AI never forces predefined demo courses onto your workspace. Add your actual subjects (for example, <strong className="text-slate-200">Office Automation Tools</strong>) to organize lecture PDFs, Smart Notes, and Quizzes.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 flex-wrap pt-1">
            <button
              type="button"
              onClick={openAddModal}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-lg shadow-purple-600/25 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Add Your First Subject</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {subjects.map((subject) => {
            const colorMeta = getSubjectColorMeta(subject.color);
            const { noteCount, pdfCount } = countNotesAndPdfsForSubject(notes, subject);

            return (
              <div
                key={subject.id}
                className="p-5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.045] border border-white/[0.08] hover:border-purple-500/30 transition-all flex flex-col justify-between gap-4 group"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg border ${colorMeta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${colorMeta.dotClass}`} />
                      {subject.code}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(subject)}
                        title={`Edit ${subject.name}`}
                        aria-label={`Edit ${subject.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubjectToDelete(subject)}
                        title={`Delete ${subject.name}`}
                        aria-label={`Delete ${subject.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-white tracking-tight group-hover:text-purple-200 transition-colors">
                      {subject.name}
                    </h3>
                    {subject.instructor && (
                      <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-1">
                        <User className="w-3 h-3 text-slate-500" />
                        <span>{subject.instructor}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-slate-400 pt-1">
                    <span className="flex items-center gap-1 bg-white/[0.04] px-2 py-1 rounded-md border border-white/[0.06]">
                      <FileText className="w-3 h-3 text-purple-400" />
                      {noteCount} {noteCount === 1 ? 'Note' : 'Notes'}
                    </span>
                    <span className="flex items-center gap-1 bg-white/[0.04] px-2 py-1 rounded-md border border-white/[0.06]">
                      <FileCheck className="w-3 h-3 text-indigo-400" />
                      {pdfCount} {pdfCount === 1 ? 'PDF' : 'PDFs'}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenSubjectNotes(subject.id)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-purple-600/25 text-slate-200 hover:text-white border border-white/[0.08] hover:border-purple-500/40 text-xs font-semibold transition-all"
                  >
                    <span>Open Notes</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onGoToSmartNotesUpload(subject.id)}
                    title={`Upload PDF for ${subject.name}`}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/35 text-purple-200 hover:text-white border border-purple-500/30 text-xs font-semibold transition-all"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Subject Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-md p-6 rounded-2xl bg-[#0F1424] border border-white/[0.1] shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div>
                <h3 className="text-base font-bold text-white">
                  {editingSubject ? 'Edit Subject' : 'Add New Subject'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {editingSubject
                    ? 'Update the subject name or course code. Linked notes stay intact.'
                    : 'Create a custom subject for your notes, PDF uploads, and quizzes.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={isSaving}
                className="text-slate-400 hover:text-white p-1"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveSubject} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Subject Name
                </label>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="e.g. Office Automation Tools"
                  required
                  className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.1] text-white text-xs sm:text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Course Code
                </label>
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="e.g. OAT 101"
                  required
                  className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.1] text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Instructor / Department (Optional)
                </label>
                <input
                  type="text"
                  value={instructorInput}
                  onChange={(e) => setInstructorInput(e.target.value)}
                  placeholder="e.g. Prof. Sharma"
                  className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Accent Color
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {SUBJECT_COLOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setColorInput(opt.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border flex items-center gap-1.5 transition-all ${
                        colorInput === opt.id
                          ? `${opt.badgeClass} ring-1 ring-white/30`
                          : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${opt.dotClass}`} />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.08] text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold shadow-md shadow-purple-600/30 flex items-center gap-1.5"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{editingSubject ? 'Save Changes' : 'Add Subject'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {subjectToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-md p-6 rounded-2xl bg-[#0F1424] border border-rose-500/30 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Delete Subject?</h3>
                  <p className="text-xs text-slate-400">
                    {subjectToDelete.code} — {subjectToDelete.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubjectToDelete(null)}
                disabled={isDeleting}
                className="text-slate-400 hover:text-white p-1"
                aria-label="Close delete confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs text-slate-300 space-y-1.5 leading-relaxed">
              <p>
                Removing this subject removes it from your active subjects list and upload dropdown.
              </p>
              <p className="text-emerald-300/90 font-medium">
                Your existing notes ({deleteCounts.noteCount}) and PDF records ({deleteCounts.pdfCount}) will NOT be deleted and will remain readable in Smart Notes.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSubjectToDelete(null)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.08] text-slate-300 text-xs font-medium"
              >
                Keep Subject
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <span>Delete Subject</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
