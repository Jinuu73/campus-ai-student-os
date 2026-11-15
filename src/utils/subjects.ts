import { SmartNote, UserSubject } from '../data/mockData';
import { BLUEPRINT_LIMITS, clampString } from './firebase-helpers';

export type SubjectAccentColor = 'purple' | 'sky' | 'emerald' | 'amber' | 'rose' | 'indigo';

export const SUBJECT_COLOR_OPTIONS: Array<{
  id: SubjectAccentColor;
  label: string;
  badgeClass: string;
  dotClass: string;
}> = [
  {
    id: 'purple',
    label: 'Purple',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
    dotClass: 'bg-purple-400',
  },
  {
    id: 'sky',
    label: 'Sky',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    dotClass: 'bg-sky-400',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    dotClass: 'bg-emerald-400',
  },
  {
    id: 'amber',
    label: 'Amber',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    dotClass: 'bg-amber-400',
  },
  {
    id: 'rose',
    label: 'Rose',
    badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    dotClass: 'bg-rose-400',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
    dotClass: 'bg-indigo-400',
  },
];

export function getSubjectColorMeta(color?: string) {
  return (
    SUBJECT_COLOR_OPTIONS.find((item) => item.id === color) ||
    SUBJECT_COLOR_OPTIONS[0]
  );
}

export function normalizeCourseCode(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export interface SubjectInput {
  name: string;
  code: string;
  instructor?: string;
  color?: string;
}

export interface SubjectValidationResult {
  valid: boolean;
  error?: string;
  normalized?: {
    name: string;
    code: string;
    instructor?: string;
    color: SubjectAccentColor;
  };
}

export function validateSubjectInput(
  input: SubjectInput,
  existingSubjects: UserSubject[],
  excludeSubjectId?: string
): SubjectValidationResult {
  const cleanName = clampString(input.name, 120).trim();
  const rawCode = clampString(input.code, BLUEPRINT_LIMITS.COURSE_CODE_MAX).trim();
  const cleanCode = rawCode.replace(/\s+/g, ' ');
  const cleanInstructor = input.instructor ? clampString(input.instructor, 120).trim() : '';

  if (cleanName.length < 2) {
    return {
      valid: false,
      error: 'Please enter a subject name (at least 2 characters, e.g. Office Automation Tools).',
    };
  }

  if (cleanCode.length < 1) {
    return {
      valid: false,
      error: 'Please enter a course code (e.g. OAT 101 or CS 204).',
    };
  }

  const normalizedTargetCode = normalizeCourseCode(cleanCode);
  const duplicate = existingSubjects.find(
    (subject) =>
      subject.id !== excludeSubjectId &&
      normalizeCourseCode(subject.code) === normalizedTargetCode
  );

  if (duplicate) {
    return {
      valid: false,
      error: `A subject with course code "${duplicate.code}" (${duplicate.name}) already exists.`,
    };
  }

  const colorMatch = SUBJECT_COLOR_OPTIONS.find((c) => c.id === input.color)?.id ?? 'purple';

  return {
    valid: true,
    normalized: {
      name: cleanName,
      code: cleanCode,
      ...(cleanInstructor ? { instructor: cleanInstructor } : {}),
      color: colorMatch,
    },
  };
}

export function getEffectiveNoteSubjectId(note: Pick<SmartNote, 'subjectId' | 'fileStats'>): string | undefined {
  const raw = note.subjectId || note.fileStats?.subjectId;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
}

export function doesNoteBelongToSubject(
  note: Pick<SmartNote, 'subjectId' | 'courseCode' | 'fileStats'>,
  subject: Pick<UserSubject, 'id' | 'code'>
): boolean {
  const noteSubjectId = getEffectiveNoteSubjectId(note);
  if (noteSubjectId) {
    return noteSubjectId === subject.id;
  }
  return normalizeCourseCode(note.courseCode) === normalizeCourseCode(subject.code);
}

/**
 * Resolves a note's displayed course code and subject name using the user's live
 * subjects list when matched, while preserving saved labels if a subject was deleted.
 */
export function getNoteSubjectBadge(
  note: Pick<SmartNote, 'subjectId' | 'subjectName' | 'courseCode' | 'courseName' | 'fileStats'>,
  subjects: UserSubject[]
): {
  code: string;
  name: string;
  color: SubjectAccentColor;
  matchedSubjectId?: string;
  isDeletedSubject: boolean;
} {
  const noteSubjectId = getEffectiveNoteSubjectId(note);
  if (noteSubjectId) {
    const byId = subjects.find((s) => s.id === noteSubjectId);
    if (byId) {
      return {
        code: byId.code,
        name: byId.name,
        color: getSubjectColorMeta(byId.color).id,
        matchedSubjectId: byId.id,
        isDeletedSubject: false,
      };
    }
    return {
      code: note.courseCode || 'GEN',
      name: note.subjectName || note.fileStats?.subjectName || note.courseName || 'Deleted Subject',
      color: 'indigo',
      isDeletedSubject: true,
    };
  }

  const normalizedCode = normalizeCourseCode(note.courseCode);
  const byCode = subjects.find((s) => normalizeCourseCode(s.code) === normalizedCode);
  if (byCode) {
    return {
      code: byCode.code,
      name: byCode.name,
      color: getSubjectColorMeta(byCode.color).id,
      matchedSubjectId: byCode.id,
      isDeletedSubject: false,
    };
  }

  return {
    code: note.courseCode || 'GEN',
    name: note.subjectName || note.courseName || 'Academic Course',
    color: 'purple',
    isDeletedSubject: false,
  };
}

export function filterNotesBySubject<T extends Pick<SmartNote, 'subjectId' | 'courseCode' | 'fileStats'>>(
  notes: T[],
  filterKey: string,
  subjects: UserSubject[]
): T[] {
  if (!filterKey || filterKey === 'all') {
    return notes;
  }

  if (filterKey === 'unmatched') {
    return notes.filter((note) => !subjects.some((subject) => doesNoteBelongToSubject(note, subject)));
  }

  if (filterKey.startsWith('code:')) {
    const targetCode = normalizeCourseCode(filterKey.slice('code:'.length));
    return notes.filter((note) => normalizeCourseCode(note.courseCode) === targetCode);
  }

  const targetSubject = subjects.find((s) => s.id === filterKey);
  if (targetSubject) {
    return notes.filter((note) => doesNoteBelongToSubject(note, targetSubject));
  }

  // Fallback: match by courseCode if caller passed a raw course code string
  const fallbackNormalized = normalizeCourseCode(filterKey);
  return notes.filter((note) => normalizeCourseCode(note.courseCode) === fallbackNormalized);
}

/**
 * Returns distinct course codes from existing notes that do not currently belong
 * to any active user subject (e.g. legacy notes or notes from deleted subjects),
 * so users can always filter and access previously saved notes.
 */
export function getLegacyCourseCodesForUnmatchedNotes(
  notes: Array<Pick<SmartNote, 'subjectId' | 'subjectName' | 'courseCode' | 'courseName' | 'fileStats'>>,
  subjects: UserSubject[]
): Array<{ code: string; name: string }> {
  const seen = new Map<string, { code: string; name: string }>();

  for (const note of notes) {
    const belongsToActive = subjects.some((s) => doesNoteBelongToSubject(note, s));
    if (belongsToActive) continue;

    const code = (note.courseCode || 'GEN').trim();
    const key = normalizeCourseCode(code);
    if (!seen.has(key)) {
      seen.set(key, {
        code,
        name: note.subjectName || note.fileStats?.subjectName || note.courseName || code,
      });
    }
  }

  return Array.from(seen.values());
}

export function countNotesAndPdfsForSubject(
  notes: Array<Pick<SmartNote, 'subjectId' | 'courseCode' | 'fileStats'>>,
  subject: Pick<UserSubject, 'id' | 'code'>
): { noteCount: number; pdfCount: number } {
  let noteCount = 0;
  let pdfCount = 0;

  for (const note of notes) {
    if (doesNoteBelongToSubject(note, subject)) {
      noteCount += 1;
      if (note.fileStats) {
        pdfCount += 1;
      }
    }
  }

  return { noteCount, pdfCount };
}
