import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  FileText,
  Search,
  Plus,
  Sparkles,
  BookOpen,
  Tag,
  Clock,
  X,
  Check,
  UploadCloud,
  FileUp,
  AlertCircle,
  HelpCircle,
  CheckCircle2,
  FileCheck,
  ChevronDown,
  ChevronUp,
  Layers,
  GraduationCap,
  Trash2,
  BookMarked,
  Loader2,
} from 'lucide-react';
import { SmartNote, UserSubject } from '../../data/mockData';
import { NavItem } from '../layout/Sidebar';
import { useAuth } from '../../contexts/AuthContext';
import {
  subscribeUserNotes,
  saveSmartNoteToFirestore,
  deleteSmartNoteFromFirestore,
  logUserActivityToFirestore,
} from '../../lib/firestoreService';
import {
  buildNoteExcerpt,
  buildPdfTruncationWarning,
  createSmartNoteFromPdfResponse,
  validatePdfUploadApiResponse,
} from '../../utils/pdf-notes';
import { generateSafeDocId } from '../../utils/firestore-payloads';
import {
  filterNotesBySubject,
  getLegacyCourseCodesForUnmatchedNotes,
  getNoteSubjectBadge,
  getSubjectColorMeta,
  validateSubjectInput,
} from '../../utils/subjects';

interface SmartNotesViewProps {
  subjects: UserSubject[];
  onAddSubject: (input: {
    name: string;
    code: string;
    instructor?: string;
    color?: string;
  }) => Promise<UserSubject>;
  selectedSubjectFilter?: string;
  onChangeSubjectFilter?: (filterKey: string) => void;
  uploadSubjectRequest?: { subjectId?: string; nonce: number } | null;
  onNavigate?: (tab: NavItem) => void;
}

function extractReadableError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const msg = err.message.trim();
  if (!msg) return fallback;
  if (msg.startsWith('{') && msg.endsWith('}')) {
    try {
      const parsed = JSON.parse(msg) as { error?: unknown; path?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // fall through to raw message
    }
  }
  return msg;
}

export const SmartNotesView: React.FC<SmartNotesViewProps> = ({
  subjects,
  onAddSubject,
  selectedSubjectFilter,
  onChangeSubjectFilter,
  uploadSubjectRequest,
  onNavigate,
}) => {
  const { user, getIdToken } = useAuth();
  const [notes, setNotes] = useState<SmartNote[]>([]);
  const [selectedNote, setSelectedNote] = useState<SmartNote | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [internalCourseFilter, setInternalCourseFilter] = useState<string>('all');
  const activeCourseFilter = selectedSubjectFilter ?? internalCourseFilter;
  const setActiveCourseFilter = (next: string) => {
    setInternalCourseFilter(next);
    onChangeSubjectFilter?.(next);
  };

  const [summaryModalContent, setSummaryModalContent] = useState<string | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createModalTab, setCreateModalTab] = useState<'upload' | 'manual'>('upload');

  // Reader section view tab
  const [activeNoteTab, setActiveNoteTab] = useState<'content' | 'keypoints' | 'definitions' | 'questions'>('content');

  // Dropzone card collapse toggle on main page
  const [isDropzoneExpanded, setIsDropzoneExpanded] = useState(true);

  // PDF Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedPdfSubjectId, setSelectedPdfSubjectId] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccessMessage, setUploadSuccessMessage] = useState<string | null>(null);
  const [uploadWarningMessage, setUploadWarningMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Inline "+ Add Subject" inside upload/note flows
  const [showInlineSubjectForm, setShowInlineSubjectForm] = useState(false);
  const [inlineSubjectName, setInlineSubjectName] = useState('');
  const [inlineSubjectCode, setInlineSubjectCode] = useState('');
  const [inlineSubjectError, setInlineSubjectError] = useState<string | null>(null);
  const [isAddingInlineSubject, setIsAddingInlineSubject] = useState(false);

  // Manual note form state
  const [newTitle, setNewTitle] = useState('');
  const [manualSubjectId, setManualSubjectId] = useState('');
  const [newTags, setNewTags] = useState('Lecture, Study Notes');
  const [newContent, setNewContent] = useState('');
  const [manualFormError, setManualFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const modalFileInputRef = useRef<HTMLInputElement>(null);
  const noteViewerRef = useRef<HTMLDivElement>(null);
  const progressTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearProgressTimers = () => {
    progressTimersRef.current.forEach((timerId) => clearTimeout(timerId));
    progressTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearProgressTimers();
    };
  }, []);

  // Respond when navigated here from MySubjectsView's "PDF" quick button
  useEffect(() => {
    if (!uploadSubjectRequest) return;
    if (uploadSubjectRequest.subjectId) {
      setSelectedPdfSubjectId(uploadSubjectRequest.subjectId);
      setManualSubjectId(uploadSubjectRequest.subjectId);
    }
    setIsDropzoneExpanded(true);
    setCreateModalTab('upload');
    setShowCreateModal(true);
  }, [uploadSubjectRequest]);

  // Keep selected subject IDs valid when user edits/deletes/adds subjects
  useEffect(() => {
    if (selectedPdfSubjectId && !subjects.some((s) => s.id === selectedPdfSubjectId)) {
      setSelectedPdfSubjectId('');
    } else if (!selectedPdfSubjectId && activeCourseFilter && subjects.some((s) => s.id === activeCourseFilter)) {
      setSelectedPdfSubjectId(activeCourseFilter);
    }

    if (manualSubjectId && !subjects.some((s) => s.id === manualSubjectId)) {
      setManualSubjectId('');
    } else if (!manualSubjectId && activeCourseFilter && subjects.some((s) => s.id === activeCourseFilter)) {
      setManualSubjectId(activeCourseFilter);
    }
  }, [subjects, activeCourseFilter, selectedPdfSubjectId, manualSubjectId]);

  // Subscribe to Firestore notes for authenticated user
  useEffect(() => {
    if (!user) {
      setNotes([]);
      setSelectedNote(null);
      setSyncError(null);
      return;
    }
    setSyncError(null);
    const unsubscribe = subscribeUserNotes(
      user.uid,
      (cloudNotes) => {
        setSyncError(null);
        setNotes(cloudNotes);
        setSelectedNote((current) => {
          if (cloudNotes.length === 0) return null;
          if (current) {
            const match = cloudNotes.find((n) => n.id === current.id);
            if (match) return match;
          }
          return cloudNotes[0];
        });
      },
      (err) => {
        console.error('Failed to sync Smart Notes from Firestore:', err);
        setSyncError(
          `Unable to load saved notes from Cloud Firestore: ${extractReadableError(err, 'Permission or network error.')}`
        );
      }
    );
    return () => unsubscribe();
  }, [user]);

  const legacyUnmatchedFilters = useMemo(
    () => getLegacyCourseCodesForUnmatchedNotes(notes, subjects),
    [notes, subjects]
  );

  // Format file size
  const formatFileSize = (bytes?: number): string => {
    const safeBytes = Number.isFinite(Number(bytes)) && Number(bytes) >= 0 ? Number(bytes) : 0;
    if (safeBytes < 1024) return `${safeBytes} B`;
    if (safeBytes < 1024 * 1024) return `${(safeBytes / 1024).toFixed(1)} KB`;
    return `${(safeBytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleSelectNote = (note: SmartNote) => {
    setSelectedNote(note);
    setActiveNoteTab('content');
    setSummaryModalContent(null);
    noteViewerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  // Filtering (dynamic subjects + legacy saved notes + text search)
  const filteredNotes = useMemo(() => {
    const bySubject = filterNotesBySubject(notes, activeCourseFilter, subjects);
    const q = searchQuery.toLowerCase().trim();
    if (!q) return bySubject;

    return bySubject.filter((n) => {
      const badge = getNoteSubjectBadge(n, subjects);
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        badge.code.toLowerCase().includes(q) ||
        badge.name.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [notes, activeCourseFilter, subjects, searchQuery]);

  // Keep selected note visible if filter narrows the list
  useEffect(() => {
    if (filteredNotes.length === 0) return;
    if (!selectedNote || !filteredNotes.some((n) => n.id === selectedNote.id)) {
      setSelectedNote(filteredNotes[0]);
    }
  }, [filteredNotes, selectedNote]);

  // Inline Quick Add Subject inside PDF upload / manual note workflow
  const handleInlineAddSubject = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isAddingInlineSubject) return;

    const validation = validateSubjectInput(
      { name: inlineSubjectName, code: inlineSubjectCode },
      subjects
    );
    if (!validation.valid || !validation.normalized) {
      setInlineSubjectError(validation.error || 'Please enter a subject name and course code.');
      return;
    }

    setIsAddingInlineSubject(true);
    setInlineSubjectError(null);
    try {
      const created = await onAddSubject(validation.normalized);
      setSelectedPdfSubjectId(created.id);
      setManualSubjectId(created.id);
      setInlineSubjectName('');
      setInlineSubjectCode('');
      setShowInlineSubjectForm(false);
      setUploadError(null);
      setManualFormError(null);
    } catch (err) {
      setInlineSubjectError(
        extractReadableError(err, 'Unable to save subject. Please try again.')
      );
    } finally {
      setIsAddingInlineSubject(false);
    }
  };

  // PDF File Validation
  const handleFileValidation = (file: File) => {
    setUploadError(null);
    setUploadSuccessMessage(null);
    setUploadWarningMessage(null);

    const isPdf =
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf');

    if (!isPdf) {
      setUploadError('Invalid file type. Only PDF documents (.pdf) are supported.');
      return false;
    }

    if (file.size > 20 * 1024 * 1024) {
      setUploadError('PDF file is too large. Maximum supported size is 20 MB.');
      return false;
    }

    if (file.size === 0) {
      setUploadError('The selected PDF file is empty (0 bytes).');
      return false;
    }

    setSelectedFile(file);
    return true;
  };

  // Drag and Drop event handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      handleFileValidation(file);
    }
  };

  // Upload PDF and Generate Notes via real Gemini
  const handleUploadAndGenerate = async () => {
    if (!selectedFile || isUploading) return;

    const targetSubject = subjects.find((s) => s.id === selectedPdfSubjectId);
    if (!targetSubject) {
      setUploadError(
        subjects.length === 0
          ? 'Please add and select a subject first (click "+ Add New Subject" below) before generating and saving PDF notes.'
          : 'Please select a subject from the dropdown before generating and saving PDF notes.'
      );
      return;
    }

    clearProgressTimers();
    setIsUploading(true);
    setUploadError(null);
    setUploadSuccessMessage(null);
    setUploadWarningMessage(null);
    setUploadProgress(15);
    setUploadStatus('Uploading PDF document to server...');

    try {
      const formData = new FormData();
      formData.append('pdf', selectedFile);
      formData.append('course', targetSubject.code);
      formData.append('subjectName', targetSubject.name);
      formData.append('subjectId', targetSubject.id);

      progressTimersRef.current.push(
        setTimeout(() => {
          setUploadProgress(40);
          setUploadStatus('Extracting selectable text from PDF on server...');
        }, 450),
        setTimeout(() => {
          setUploadProgress(70);
          setUploadStatus('Google Gemini generating summary, key points, definitions & exam Q&A...');
        }, 1200)
      );

      const token = await getIdToken();
      const res = await fetch('/api/notes/upload-pdf', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      clearProgressTimers();

      const rawResponseText = await res.text();
      const data = validatePdfUploadApiResponse(res.status, res.ok, rawResponseText);

      const newNoteId = generateSafeDocId('pdf-note');
      const newNoteObj = createSmartNoteFromPdfResponse(
        newNoteId,
        data,
        selectedFile,
        targetSubject
      );

      if (user) {
        setUploadProgress(90);
        setUploadStatus('Saving generated study notes and PDF metadata to Cloud Firestore...');
        try {
          await saveSmartNoteToFirestore(user.uid, newNoteObj, {
            filename: newNoteObj.fileStats?.filename || selectedFile.name,
            sizeBytes: newNoteObj.fileStats?.size ?? selectedFile.size,
            pages: data.fileStats.pages,
            charCount: data.fileStats.charCount,
            sourceModel: data.source,
            subjectId: targetSubject.id,
            subjectName: targetSubject.name,
          });
        } catch (saveErr) {
          throw new Error(
            `Study notes were generated from your PDF, but saving to Cloud Firestore failed: ${extractReadableError(
              saveErr,
              'Permission or network error.'
            )}`
          );
        }

        await logUserActivityToFirestore(user.uid, {
          type: 'note',
          title: 'Generated PDF Smart Notes',
          description: newNoteObj.title,
          courseCode: targetSubject.code,
          timestamp: 'Just now',
        }).catch(() => {});
      }

      setUploadProgress(100);
      setUploadStatus('Lecture notes generated and ready!');

      setNotes((prev) => [newNoteObj, ...prev.filter((item) => item.id !== newNoteObj.id)]);
      setActiveCourseFilter(targetSubject.id);
      setSelectedNote(newNoteObj);
      setActiveNoteTab('content');

      setUploadSuccessMessage(
        user
          ? `Generated study notes for "${newNoteObj.title}" under ${targetSubject.code} (${targetSubject.name}) and saved note + PDF file metadata to Cloud Firestore.`
          : `Generated study notes for "${newNoteObj.title}" under ${targetSubject.code}. Sign in to save notes to Cloud Firestore.`
      );
      const truncationNotice =
        data.truncationWarning || buildPdfTruncationWarning(data.fileStats);
      setUploadWarningMessage(truncationNotice ?? null);

      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (modalFileInputRef.current) modalFileInputRef.current.value = '';
      setShowCreateModal(false);

      noteViewerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

      progressTimersRef.current.push(
        setTimeout(() => {
          setUploadProgress(0);
          setUploadStatus('');
          setIsUploading(false);
        }, 1200)
      );
    } catch (err: unknown) {
      clearProgressTimers();
      console.error('PDF upload error:', err);
      setUploadError(
        extractReadableError(err, 'Failed to process PDF. Please check connection and try again.')
      );
      setUploadProgress(0);
      setUploadStatus('');
      setIsUploading(false);
    }
  };

  // Summarize action
  const handleSummarize = async () => {
    if (!selectedNote) return;
    if (!selectedNote.content.trim()) {
      setUploadError('This note does not have study text to summarize yet.');
      return;
    }
    setIsSummarizing(true);
    setUploadError(null);

    try {
      const badge = getNoteSubjectBadge(selectedNote, subjects);
      const token = await getIdToken();
      const res = await fetch('/api/ai/summarize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          noteTitle: selectedNote.title,
          content: selectedNote.content,
          course: `${badge.code} (${badge.name})`,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Summary failed.');
      }
      if (!data.summary || !String(data.summary).trim()) {
        throw new Error('Gemini returned an empty summary.');
      }
      setSummaryModalContent(String(data.summary));
    } catch (err: unknown) {
      console.error('Summary error:', err);
      setUploadError(
        `Unable to generate AI exam summary: ${extractReadableError(err, 'Please try again.')}`
      );
    } finally {
      setIsSummarizing(false);
    }
  };

  // Manual create note handler (persisted to Cloud Firestore)
  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualFormError(null);
    if (!newTitle.trim()) return;

    const targetSubject = subjects.find((s) => s.id === manualSubjectId);
    if (!targetSubject) {
      setManualFormError('Please select a subject (or add a new subject) before saving this note.');
      return;
    }

    const bodyText =
      newContent.trim() || `# ${newTitle.trim()}\n\nNotes taken during lecture session.`;

    const newNoteObj: SmartNote = {
      id: generateSafeDocId('note'),
      subjectId: targetSubject.id,
      subjectName: targetSubject.name,
      courseCode: targetSubject.code,
      courseName: targetSubject.name,
      title: newTitle.trim(),
      date: 'Just now',
      readTime: '3 min read',
      tags: newTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      excerpt: buildNoteExcerpt(undefined, bodyText, 120),
      content: bodyText,
    };

    if (user) {
      try {
        await saveSmartNoteToFirestore(user.uid, newNoteObj);
        await logUserActivityToFirestore(user.uid, {
          type: 'note',
          title: 'Created Lecture Note',
          description: newNoteObj.title,
          courseCode: targetSubject.code,
          timestamp: 'Just now',
        }).catch(() => {});
      } catch (err) {
        console.error('Failed to save note to Firestore:', err);
        setManualFormError(
          `Failed to save manual note to Cloud Firestore: ${extractReadableError(err, 'Permission or network error.')}`
        );
        return;
      }
    }

    setNotes((prev) => [newNoteObj, ...prev.filter((item) => item.id !== newNoteObj.id)]);
    setActiveCourseFilter(targetSubject.id);
    setSelectedNote(newNoteObj);
    setActiveNoteTab('content');
    setShowCreateModal(false);
    setNewTitle('');
    setNewContent('');
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!user) return;
    try {
      await deleteSmartNoteFromFirestore(user.uid, noteId);
    } catch (err) {
      console.error('Failed to delete note:', err);
      setUploadError('Unable to delete note from Cloud Firestore.');
    }
  };

  const renderInlineSubjectCreator = () => (
    <div className="p-3.5 rounded-xl bg-[#0D1222] border border-purple-500/35 space-y-2.5 animate-in fade-in">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-purple-200 flex items-center gap-1.5">
          <BookMarked className="w-3.5 h-3.5 text-purple-400" />
          Add Custom Subject
        </span>
        <button
          type="button"
          onClick={() => {
            setShowInlineSubjectForm(false);
            setInlineSubjectError(null);
          }}
          className="text-slate-400 hover:text-white"
          aria-label="Close quick add subject"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {inlineSubjectError && (
        <p className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-1.5">
          {inlineSubjectError}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          type="text"
          value={inlineSubjectName}
          onChange={(e) => setInlineSubjectName(e.target.value)}
          placeholder="Subject Name (e.g. Office Automation Tools)"
          className="px-3 py-1.5 rounded-lg bg-white/[0.05] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-purple-500"
        />
        <input
          type="text"
          value={inlineSubjectCode}
          onChange={(e) => setInlineSubjectCode(e.target.value)}
          placeholder="Course Code (e.g. OAT 101)"
          className="px-3 py-1.5 rounded-lg bg-white/[0.05] border border-white/[0.1] text-white text-xs font-mono focus:outline-none focus:border-purple-500"
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            setShowInlineSubjectForm(false);
            setInlineSubjectError(null);
          }}
          className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.08] text-slate-300 text-[11px] font-medium"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => handleInlineAddSubject()}
          disabled={isAddingInlineSubject}
          className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1.5"
        >
          {isAddingInlineSubject ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <>
              <Check className="w-3 h-3" />
              <span>Save Subject</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  const selectedNoteBadge = selectedNote ? getNoteSubjectBadge(selectedNote, subjects) : null;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h2 className="text-xl font-extrabold text-white tracking-tight">Smart Notes Vault</h2>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
              {notes.length} Documents
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 flex items-center gap-1">
              <Sparkles className="w-2.5 h-2.5" />
              PDF AI Synthesis
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Intelligent notes organized by your custom subjects with PDF extraction, Gemini summaries & active recall checkpoints
          </p>
        </div>

        {/* Header Action Buttons */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('subjects')}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 hover:text-white text-xs font-medium border border-white/[0.08] transition-all"
            >
              <BookMarked className="w-3.5 h-3.5 text-purple-400" />
              <span>My Subjects ({subjects.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setCreateModalTab('upload');
              setShowCreateModal(true);
            }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-lg shadow-purple-600/30 border border-purple-400/30 transition-all active:scale-95"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Upload PDF</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCreateModalTab('manual');
              setShowCreateModal(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.08] text-slate-200 hover:text-white text-xs font-medium border border-white/[0.08] transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>New Note</span>
          </button>
        </div>
      </div>

      {/* Firestore sync warning */}
      {syncError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{syncError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncError(null)}
            className="text-rose-400 hover:text-rose-200"
            aria-label="Dismiss sync error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Page PDF Drag & Drop Upload Zone */}
      <div className="rounded-2xl bg-gradient-to-br from-[#0F1426] to-[#0A0D18] border border-white/[0.08] p-5 shadow-xl transition-all">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-400">
              <FileUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>PDF Document to Smart Notes</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-300 font-mono border border-purple-500/20">
                  Drag & Drop
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">
                Upload slides, problem sets, or readings under any of your subjects to generate AI study notes & save note + PDF metadata
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsDropzoneExpanded(!isDropzoneExpanded)}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/[0.05] transition-colors"
            title={isDropzoneExpanded ? 'Collapse upload area' : 'Expand upload area'}
            aria-label={isDropzoneExpanded ? 'Collapse upload area' : 'Expand upload area'}
          >
            {isDropzoneExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        {isDropzoneExpanded && (
          <div className="space-y-3 pt-1">
            {/* Success message banner */}
            {uploadSuccessMessage && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs flex items-center justify-between animate-in fade-in">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{uploadSuccessMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setUploadSuccessMessage(null)}
                  className="text-emerald-400 hover:text-emerald-200"
                  aria-label="Dismiss success banner"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Non-blocking PDF truncation warning banner */}
            {uploadWarningMessage && (
              <div
                role="status"
                className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start justify-between gap-2 animate-in fade-in"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>{uploadWarningMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setUploadWarningMessage(null)}
                  className="text-amber-300 hover:text-amber-100 shrink-0"
                  aria-label="Dismiss PDF truncation warning"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Error message banner */}
            {uploadError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center justify-between animate-in fade-in">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{uploadError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setUploadError(null)}
                  className="text-rose-400 hover:text-rose-200"
                  aria-label="Dismiss error banner"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Drag & Drop Surface */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => {
                if (!isUploading) fileInputRef.current?.click();
              }}
              className={`relative border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-purple-400 bg-purple-600/10 scale-[1.005]'
                  : selectedFile
                  ? 'border-purple-500/40 bg-purple-950/20'
                  : 'border-white/[0.12] hover:border-purple-500/40 hover:bg-white/[0.02]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleFileValidation(e.target.files[0]);
                  }
                }}
                className="hidden"
              />

              {!selectedFile ? (
                <div className="flex flex-col items-center justify-center space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-300 mb-1 transition-transform">
                    <UploadCloud className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Drop your lecture PDF here, or <span className="text-purple-400 underline decoration-purple-400/50 underline-offset-4">browse files</span>
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Supports course slides, textbook chapters, and reading materials up to 20 MB (.pdf only)
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  className="flex flex-col sm:flex-row items-center justify-between gap-4 p-3.5 rounded-xl bg-black/40 border border-purple-500/30 text-left"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-500/30 flex items-center justify-center text-purple-300 shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-white truncate max-w-xs sm:max-w-md">
                        {selectedFile.name}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                        <span className="font-mono text-purple-300">{formatFileSize(selectedFile.size)}</span>
                        <span>•</span>
                        <span className="text-emerald-400 flex items-center gap-1">
                          <Check className="w-3 h-3" /> Ready for AI analysis
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      disabled={isUploading}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/[0.05] transition-colors"
                      title="Remove file"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Selected File Controls & Subject Selection */}
            {selectedFile && (
              <div className="space-y-3 p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap flex-1">
                    <span className="text-xs text-slate-300 font-medium shrink-0">
                      Subject <span className="text-rose-400">*</span>:
                    </span>
                    <select
                      aria-label="Target Subject"
                      value={selectedPdfSubjectId}
                      onChange={(e) => {
                        setSelectedPdfSubjectId(e.target.value);
                        setUploadError(null);
                      }}
                      disabled={isUploading}
                      className="px-3 py-1.5 rounded-xl bg-[#0F1424] border border-white/[0.1] text-xs font-medium text-purple-200 focus:outline-none focus:border-purple-500 min-w-[220px]"
                    >
                      <option value="">
                        {subjects.length === 0
                          ? '-- No subjects yet (add one first) --'
                          : '-- Select a subject --'}
                      </option>
                      {subjects.map((subj) => (
                        <option key={subj.id} value={subj.id}>
                          {subj.code} — {subj.name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setShowInlineSubjectForm((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 border border-purple-500/30 text-xs font-medium transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add New Subject</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleUploadAndGenerate}
                    disabled={isUploading}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lg shadow-purple-600/30 transition-all active:scale-95 shrink-0"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{isUploading ? 'Synthesizing Notes...' : 'Upload and Generate Notes'}</span>
                  </button>
                </div>

                {showInlineSubjectForm && renderInlineSubjectCreator()}
              </div>
            )}

            {/* Upload Progress & Loading Bar */}
            {isUploading && (
              <div className="p-4 rounded-xl bg-[#0E1324] border border-purple-500/30 space-y-2 animate-in fade-in">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
                    <span className="font-medium text-purple-200">{uploadStatus}</span>
                  </div>
                  <span className="font-mono text-purple-300">{uploadProgress}%</span>
                </div>

                <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-500 to-indigo-500 transition-all duration-300 rounded-full"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Grid: Notes List (Left) & Note Reader (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Col (5/12): Search & Notes List */}
        <div className="lg:col-span-5 space-y-3">
          {/* Search bar & dynamic subject filters */}
          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-2.5">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes, subjects, tags, or concepts..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500/50"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveCourseFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors shrink-0 ${
                  activeCourseFilter === 'all'
                    ? 'bg-purple-600 text-white font-semibold'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                All Notes
              </button>

              {subjects.map((subj) => (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => setActiveCourseFilter(subj.id)}
                  title={subj.name}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors shrink-0 ${
                    activeCourseFilter === subj.id
                      ? 'bg-purple-600 text-white font-semibold'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {subj.code}
                </button>
              ))}

              {legacyUnmatchedFilters.map((legacy) => {
                const key = `code:${legacy.code}`;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveCourseFilter(key)}
                    title={`${legacy.name} (Previously saved subject)`}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors shrink-0 ${
                      activeCourseFilter === key
                        ? 'bg-indigo-600 text-white font-semibold'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    {legacy.code}
                  </button>
                );
              })}

              {subjects.length === 0 && onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('subjects')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-purple-300 hover:text-white bg-purple-500/10 border border-purple-500/20 shrink-0"
                >
                  + Add Subjects
                </button>
              )}
            </div>
          </div>

          {/* Note Cards List */}
          <div className="space-y-2.5 max-h-[580px] overflow-y-auto pr-1">
            {filteredNotes.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs rounded-2xl bg-white/[0.02] border border-white/[0.05] space-y-2">
                <p className="font-medium text-slate-300">
                  {notes.length === 0
                    ? 'Your Smart Notes vault is empty.'
                    : 'No notes found matching your current subject or search filter.'}
                </p>
                {notes.length === 0 && (
                  <p className="text-[11px] text-slate-500">
                    Add a subject (e.g. Office Automation Tools) and upload a PDF or create a note to get started.
                  </p>
                )}
              </div>
            ) : (
              filteredNotes.map((note) => {
                const isSelected = selectedNote?.id === note.id;
                const isFromPdf = Boolean(note.fileStats);
                const badge = getNoteSubjectBadge(note, subjects);
                const colorMeta = getSubjectColorMeta(badge.color);
                const cardExcerpt =
                  note.excerpt && note.excerpt.trim() !== '...'
                    ? note.excerpt
                    : note.content.trim()
                    ? buildNoteExcerpt(undefined, note.content, 140)
                    : 'No study content saved for this note yet.';

                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => handleSelectNote(note)}
                    aria-pressed={isSelected}
                    className={`w-full p-4 rounded-2xl border transition-all text-left cursor-pointer group block ${
                      isSelected
                        ? 'bg-purple-950/25 border-purple-500/40 shadow-lg shadow-purple-950/30'
                        : 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5 gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${colorMeta.badgeClass}`}
                        >
                          {badge.code}
                        </span>
                        {badge.name && (
                          <span className="text-[10px] text-slate-400 truncate">
                            {badge.name}
                          </span>
                        )}
                        {isFromPdf && (
                          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 flex items-center gap-0.5 shrink-0">
                            <FileCheck className="w-2.5 h-2.5" /> PDF
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-500 shrink-0">{note.date}</span>
                    </div>

                    <h4 className="text-sm font-bold text-white group-hover:text-purple-300 transition-colors line-clamp-1 mb-1">
                      {note.title}
                    </h4>

                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed mb-3">
                      {cardExcerpt}
                    </p>

                    <div className="flex items-center justify-between pt-2 border-t border-white/[0.04]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {note.tags.slice(0, 2).map((tag, i) => (
                          <span
                            key={i}
                            className="text-[10px] text-slate-400 bg-white/[0.04] px-1.5 py-0.5 rounded"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                      <span className="text-[10px] text-slate-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {note.readTime}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Col (7/12): Note Viewer & AI Actions */}
        <div
          ref={noteViewerRef}
          className="lg:col-span-7 p-6 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] flex flex-col justify-between min-h-[580px]"
        >
          {selectedNote && selectedNoteBadge ? (
            <div className="space-y-4">
              {/* Note Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
                <div>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      {selectedNoteBadge.code}
                    </span>
                    <span className="text-xs text-slate-300 font-medium">
                      {selectedNoteBadge.name}
                    </span>
                    {selectedNoteBadge.isDeletedSubject && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-white/[0.08]">
                        Archived Subject
                      </span>
                    )}
                    {selectedNote.fileStats && (
                      <span
                        title="PDF metadata reference saved with note (original PDF binary is not stored)"
                        className="text-[10px] font-mono text-slate-400 bg-white/[0.05] px-2 py-0.5 rounded border border-white/[0.08]"
                      >
                        PDF Metadata: {selectedNote.fileStats.filename} ({formatFileSize(selectedNote.fileStats.size)}
                        {selectedNote.fileStats.pages ? `, ${selectedNote.fileStats.pages}p` : ''})
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-extrabold text-white tracking-tight">
                    {selectedNote.title}
                  </h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleSummarize}
                    disabled={isSummarizing}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md shadow-purple-600/20 transition-all disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isSummarizing ? 'Summarizing...' : 'AI Exam Summary'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteNote(selectedNote.id)}
                    title="Delete note"
                    aria-label="Delete note"
                    className="p-2 rounded-xl bg-white/[0.04] hover:bg-rose-500/15 text-slate-400 hover:text-rose-300 border border-white/[0.06] hover:border-rose-500/30 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {(selectedNote.fileStats?.truncationWarning ||
                buildPdfTruncationWarning(selectedNote.fileStats || {})) && (
                <div
                  role="status"
                  className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {selectedNote.fileStats?.truncationWarning ||
                      buildPdfTruncationWarning(selectedNote.fileStats || {})}
                  </span>
                </div>
              )}

              {/* View Section Tabs */}
              {(selectedNote.keyPoints?.length || selectedNote.definitions?.length || selectedNote.examQuestions?.length) ? (
                <div className="flex items-center gap-2 border-b border-white/[0.06] pb-2 text-xs overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setActiveNoteTab('content')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
                      activeNoteTab === 'content'
                        ? 'bg-purple-600 text-white'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Full Notes</span>
                  </button>

                  {selectedNote.keyPoints && selectedNote.keyPoints.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveNoteTab('keypoints')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
                        activeNoteTab === 'keypoints'
                          ? 'bg-purple-600 text-white'
                          : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Key Concepts ({selectedNote.keyPoints.length})</span>
                    </button>
                  )}

                  {selectedNote.definitions && selectedNote.definitions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveNoteTab('definitions')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
                        activeNoteTab === 'definitions'
                          ? 'bg-purple-600 text-white'
                          : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      <GraduationCap className="w-3.5 h-3.5" />
                      <span>Definitions ({selectedNote.definitions.length})</span>
                    </button>
                  )}

                  {selectedNote.examQuestions && selectedNote.examQuestions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveNoteTab('questions')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
                        activeNoteTab === 'questions'
                          ? 'bg-purple-600 text-white'
                          : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>Exam Q&A ({selectedNote.examQuestions.length})</span>
                    </button>
                  )}
                </div>
              ) : null}

              {/* Note Content View */}
              {activeNoteTab === 'content' && (
                selectedNote.content.trim() ? (
                  <div className="prose prose-invert max-w-none text-xs sm:text-sm text-slate-300 leading-relaxed font-sans space-y-3 whitespace-pre-wrap max-h-[460px] overflow-y-auto pr-2">
                    {selectedNote.content}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-200 text-xs flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold">No generated study text is stored on this note record.</p>
                      <p className="text-amber-300/80">
                        {selectedNote.keyPoints?.length ||
                        selectedNote.definitions?.length ||
                        selectedNote.examQuestions?.length
                          ? 'Use the tabs above to review saved Key Concepts, Definitions, or Exam Q&A, or re-upload the PDF to regenerate full lecture notes.'
                          : 'This entry likely came from an earlier failed upload. Upload the PDF again to extract text and generate complete AI notes.'}
                      </p>
                    </div>
                  </div>
                )
              )}

              {/* Key Points View */}
              {activeNoteTab === 'keypoints' && selectedNote.keyPoints && (
                <div className="space-y-3 max-h-[460px] overflow-y-auto pr-2">
                  <h4 className="text-xs font-bold text-purple-300 uppercase tracking-wider">
                    Core Conceptual Takeaways
                  </h4>
                  <div className="space-y-2">
                    {selectedNote.keyPoints.map((kp, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-start gap-3"
                      >
                        <div className="w-5 h-5 rounded-full bg-purple-500/20 text-purple-300 flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5">
                          {idx + 1}
                        </div>
                        <p className="text-xs text-slate-200 leading-relaxed">{kp}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Definitions View */}
              {activeNoteTab === 'definitions' && selectedNote.definitions && (
                <div className="space-y-3 max-h-[460px] overflow-y-auto pr-2">
                  <h4 className="text-xs font-bold text-purple-300 uppercase tracking-wider">
                    Academic Vocabulary & Definitions
                  </h4>
                  <div className="grid grid-cols-1 gap-2.5">
                    {selectedNote.definitions.map((def, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1"
                      >
                        <span className="text-xs font-bold text-white tracking-wide">
                          {def.term}
                        </span>
                        <p className="text-xs text-slate-300 leading-relaxed">{def.definition}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Exam Questions View */}
              {activeNoteTab === 'questions' && selectedNote.examQuestions && (
                <div className="space-y-3 max-h-[460px] overflow-y-auto pr-2">
                  <h4 className="text-xs font-bold text-purple-300 uppercase tracking-wider">
                    High-Yield Exam Questions & Model Answers
                  </h4>
                  <div className="space-y-3">
                    {selectedNote.examQuestions.map((q, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-xl bg-purple-950/20 border border-purple-500/20 space-y-2"
                      >
                        <div className="flex items-start gap-2">
                          <span className="text-xs font-bold text-purple-300">Q{idx + 1}:</span>
                          <span className="text-xs font-semibold text-white">{q.question}</span>
                        </div>
                        <div className="pl-5 pt-1 border-t border-white/[0.06]">
                          <p className="text-xs text-slate-300 leading-relaxed">
                            <strong className="text-purple-300 font-semibold">Answer: </strong>
                            {q.answer}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-24 text-slate-500">
              <BookOpen className="w-8 h-8 mb-2 stroke-1" />
              <p className="text-xs">Select a note to read or summarize</p>
            </div>
          )}

          {/* Bottom tag bar */}
          {selectedNote && (
            <div className="pt-4 mt-6 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-400">
              <div className="flex items-center gap-2 flex-wrap">
                <Tag className="w-3.5 h-3.5 text-purple-400" />
                {selectedNote.tags.map((tag, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded-md bg-white/[0.04] text-[11px] text-slate-300 border border-white/[0.06]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
              <span className="text-[11px] text-slate-500">{selectedNote.date}</span>
            </div>
          )}
        </div>
      </div>

      {/* Summary Modal */}
      {summaryModalContent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-2xl max-h-[80vh] flex flex-col p-6 rounded-2xl bg-[#0F1424] border border-purple-500/30 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-400" />
                <h3 className="text-base font-bold text-white">
                  AI High-Yield Exam Summary
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSummaryModalContent(null)}
                className="text-slate-400 hover:text-white p-1"
                aria-label="Close summary modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto text-xs sm:text-sm text-slate-300 leading-relaxed space-y-3 whitespace-pre-wrap pr-1">
              {summaryModalContent}
            </div>

            <div className="pt-3 mt-3 border-t border-white/[0.08] flex justify-end">
              <button
                type="button"
                onClick={() => setSummaryModalContent(null)}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Note / Upload PDF Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 rounded-2xl bg-[#0F1424] border border-white/[0.1] shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div>
                <h3 className="text-base font-bold text-white mb-0.5">
                  {createModalTab === 'upload' ? 'Upload PDF Lecture Notes' : 'Create Lecture Note'}
                </h3>
                <p className="text-xs text-slate-400">
                  {createModalTab === 'upload'
                    ? 'AI extracts content and builds summaries, definitions & exam questions'
                    : 'Manually write or paste lecture notes into your vault'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white p-1"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tab Switcher */}
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/[0.06]">
              <button
                type="button"
                onClick={() => setCreateModalTab('upload')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                  createModalTab === 'upload'
                    ? 'bg-purple-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Upload PDF (AI Extract)</span>
              </button>

              <button
                type="button"
                onClick={() => setCreateModalTab('manual')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                  createModalTab === 'manual'
                    ? 'bg-purple-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Manual Entry</span>
              </button>
            </div>

            {createModalTab === 'upload' ? (
              <div className="space-y-4">
                {uploadError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{uploadError}</span>
                  </div>
                )}

                {/* Dropzone */}
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => modalFileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                    isDragging
                      ? 'border-purple-400 bg-purple-600/10'
                      : selectedFile
                      ? 'border-purple-500/40 bg-purple-950/20'
                      : 'border-white/[0.12] hover:border-purple-500/40 hover:bg-white/[0.02]'
                  }`}
                >
                  <input
                    ref={modalFileInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        handleFileValidation(e.target.files[0]);
                      }
                    }}
                    className="hidden"
                  />

                  {!selectedFile ? (
                    <div className="space-y-2">
                      <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-300 mx-auto">
                        <UploadCloud className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-semibold text-white">
                        Click to select or drag & drop a PDF
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Accepts course lecture slides, notes, or readings (.pdf up to 20 MB)
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3 text-left">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-6 h-6 text-purple-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate max-w-[260px]">
                            {selectedFile.name}
                          </p>
                          <p className="text-[11px] text-purple-300 font-mono">
                            {formatFileSize(selectedFile.size)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedFile(null);
                        }}
                        className="text-slate-400 hover:text-rose-400 p-1"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Subject selector + Inline quick add */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-slate-300">
                      Subject <span className="text-rose-400">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowInlineSubjectForm((prev) => !prev)}
                      className="text-[11px] text-purple-300 hover:text-purple-200 font-medium flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add New Subject</span>
                    </button>
                  </div>

                  <select
                    aria-label="Select Subject for PDF"
                    value={selectedPdfSubjectId}
                    onChange={(e) => {
                      setSelectedPdfSubjectId(e.target.value);
                      setUploadError(null);
                    }}
                    disabled={isUploading}
                    className="w-full px-3 py-2 rounded-xl bg-[#141B2D] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-purple-500"
                  >
                    <option value="">
                      {subjects.length === 0
                        ? '-- Add a subject to continue --'
                        : '-- Select a subject --'}
                    </option>
                    {subjects.map((subj) => (
                      <option key={subj.id} value={subj.id}>
                        {subj.code} — {subj.name}
                      </option>
                    ))}
                  </select>

                  {showInlineSubjectForm && renderInlineSubjectCreator()}
                </div>

                {/* Progress bar */}
                {isUploading && (
                  <div className="p-3 rounded-xl bg-black/40 border border-purple-500/30 space-y-1.5">
                    <div className="flex justify-between text-xs text-purple-300 font-medium">
                      <span>{uploadStatus}</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-white/[0.1] overflow-hidden">
                      <div
                        className="h-full bg-purple-500 rounded-full transition-all duration-300"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    disabled={isUploading}
                    className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.08] text-slate-300 text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleUploadAndGenerate}
                    disabled={!selectedFile || isUploading}
                    className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-xs font-semibold shadow-md shadow-purple-600/30 flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isUploading ? 'Generating...' : 'Upload & Generate Notes'}</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Tab 2: Manual Note Entry */
              <form onSubmit={handleCreateNote} className="space-y-4">
                {manualFormError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{manualFormError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Note Title
                  </label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Lecture 4: Spreadsheet Formulas & Pivot Tables"
                    required
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.1] text-white text-xs sm:text-sm focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-slate-300">
                      Subject <span className="text-rose-400">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowInlineSubjectForm((prev) => !prev)}
                      className="text-[11px] text-purple-300 hover:text-purple-200 font-medium flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add New Subject</span>
                    </button>
                  </div>

                  <select
                    aria-label="Subject for Manual Note"
                    value={manualSubjectId}
                    onChange={(e) => {
                      setManualSubjectId(e.target.value);
                      setManualFormError(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-[#141B2D] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-purple-500"
                  >
                    <option value="">
                      {subjects.length === 0
                        ? '-- Add a subject to continue --'
                        : '-- Select a subject --'}
                    </option>
                    {subjects.map((subj) => (
                      <option key={subj.id} value={subj.id}>
                        {subj.code} — {subj.name}
                      </option>
                    ))}
                  </select>

                  {showInlineSubjectForm && renderInlineSubjectCreator()}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    placeholder="Lecture, Summary, Exam"
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Note Content
                  </label>
                  <textarea
                    rows={5}
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    placeholder="Paste lecture notes or outline..."
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-purple-500 font-mono"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.08] text-slate-300 text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-600/30"
                  >
                    Save Note
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
