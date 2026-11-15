/**
 * Pure academic logic and metrics utilities for Campus AI — Student OS
 */

export interface AcademicTask {
  id: string;
  title: string;
  course: string;
  courseCode: string;
  dueDate: string;
  dueTime?: string;
  priority: 'high' | 'medium' | 'low';
  completed: boolean;
  category: 'assignment' | 'exam' | 'reading' | 'lab';
}

export interface DayStudyData {
  day: string;
  shortDay: string;
  hours: number;
  focusScore: number; // 0-100
}

export interface CourseGrade {
  code: string;
  name: string;
  grade: string;
  gradePoints: number;
  credits: number;
  professor: string;
  progressPercent: number;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard';
  topic?: string;
  type?: 'mcq' | 'tf' | 'short';
  correctAnswerText?: string;
}

/**
 * Calculates task completion progress and stats.
 */
export function calculateTaskProgress(tasks: AcademicTask[]) {
  const total = tasks.length;
  if (total === 0) {
    return { completed: 0, total: 0, percentage: 0, highPriorityCount: 0 };
  }
  const completed = tasks.filter((t) => t.completed).length;
  const percentage = Math.round((completed / total) * 100);
  const highPriorityCount = tasks.filter((t) => !t.completed && t.priority === 'high').length;

  return {
    completed,
    total,
    percentage,
    highPriorityCount,
  };
}

/**
 * Toggles a task completion state and returns a new list.
 */
export function toggleTask(tasks: AcademicTask[], taskId: string): AcademicTask[] {
  return tasks.map((task) =>
    task.id === taskId ? { ...task, completed: !task.completed } : task
  );
}

export type TaskSortOption = 'dueDate' | 'priority' | 'courseCode';

const PRIORITY_RANK: Record<AcademicTask['priority'], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const WEEKDAY_INDEX: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

function extractTimeOfDay(text: string): { hours: number; minutes: number } {
  const match = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!match) {
    return { hours: 23, minutes: 59 };
  }
  let hours = parseInt(match[1], 10);
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  const meridiem = match[3]?.toLowerCase();

  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return { hours: 23, minutes: 59 };
  }
  return { hours, minutes };
}

function buildLocalTimestamp(
  year: number,
  month: number,
  day: number,
  hours = 23,
  minutes = 59
): number {
  return new Date(year, month, day, hours, minutes, 0, 0).getTime();
}

/**
 * Parses human-friendly or standard task due date strings into comparable timestamps.
 * Unknown or unparseable dates return Infinity so they sort to the end.
 */
export function parseTaskDueDateTimestamp(
  dueDate: string,
  referenceDate: Date = new Date()
): number {
  const raw = (dueDate || '').trim();
  if (!raw) return Number.POSITIVE_INFINITY;

  const lower = raw.toLowerCase();
  const baseYear = referenceDate.getFullYear();
  const baseMonth = referenceDate.getMonth();
  const baseDay = referenceDate.getDate();

  // Split optional time portion after comma or "at"
  const timeMatch = lower.match(/(?:,|\bat\b)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
  const time = timeMatch ? extractTimeOfDay(timeMatch[1]) : { hours: 23, minutes: 59 };

  if (/\btoday\b/.test(lower)) {
    return buildLocalTimestamp(baseYear, baseMonth, baseDay, time.hours, time.minutes);
  }

  if (/\btomorrow\b/.test(lower)) {
    return buildLocalTimestamp(baseYear, baseMonth, baseDay + 1, time.hours, time.minutes);
  }

  if (/\byesterday\b/.test(lower)) {
    return buildLocalTimestamp(baseYear, baseMonth, baseDay - 1, time.hours, time.minutes);
  }

  const inHoursMatch = lower.match(/\bin\s+(\d+)\s+hours?\b/);
  if (inHoursMatch) {
    const offsetHours = parseInt(inHoursMatch[1], 10);
    return referenceDate.getTime() + offsetHours * 60 * 60 * 1000;
  }

  const inDaysMatch = lower.match(/\bin\s+(\d+)\s+days?\b/);
  if (inDaysMatch) {
    const offsetDays = parseInt(inDaysMatch[1], 10);
    return buildLocalTimestamp(baseYear, baseMonth, baseDay + offsetDays, time.hours, time.minutes);
  }

  const inWeeksMatch = lower.match(/\bin\s+(\d+)\s+weeks?\b/);
  if (inWeeksMatch) {
    const offsetWeeks = parseInt(inWeeksMatch[1], 10);
    return buildLocalTimestamp(baseYear, baseMonth, baseDay + offsetWeeks * 7, time.hours, time.minutes);
  }

  if (/\bnext week\b/.test(lower)) {
    return buildLocalTimestamp(baseYear, baseMonth, baseDay + 7, time.hours, time.minutes);
  }

  // ISO date YYYY-MM-DD (optionally with time)
  const isoDateMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](.+))?$/);
  if (isoDateMatch) {
    const year = parseInt(isoDateMatch[1], 10);
    const month = parseInt(isoDateMatch[2], 10) - 1;
    const day = parseInt(isoDateMatch[3], 10);
    const isoTime = isoDateMatch[4] ? extractTimeOfDay(isoDateMatch[4]) : time;
    return buildLocalTimestamp(year, month, day, isoTime.hours, isoTime.minutes);
  }

  // Month name + day (e.g. "Nov 14", "November 14, 2026", "Nov 14, 5:00 PM")
  const monthDayMatch = lower.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?/
  );
  if (monthDayMatch) {
    const monthIdx = MONTH_INDEX[monthDayMatch[1]];
    const dayNum = parseInt(monthDayMatch[2], 10);
    const explicitYear = monthDayMatch[3] ? parseInt(monthDayMatch[3], 10) : baseYear;
    if (monthIdx !== undefined && dayNum >= 1 && dayNum <= 31) {
      return buildLocalTimestamp(explicitYear, monthIdx, dayNum, time.hours, time.minutes);
    }
  }

  // Weekday name (e.g. "Friday", "Friday, 11:59 PM")
  const weekdayToken = lower.split(/[,\s]+/).find((token) => token in WEEKDAY_INDEX);
  if (weekdayToken) {
    const targetDay = WEEKDAY_INDEX[weekdayToken];
    const currentDay = referenceDate.getDay();
    let delta = (targetDay - currentDay + 7) % 7;
    if (delta === 0 && !/\bthis\b/.test(lower)) {
      delta = 7;
    }
    return buildLocalTimestamp(baseYear, baseMonth, baseDay + delta, time.hours, time.minutes);
  }

  const parsedMs = Date.parse(raw);
  if (!Number.isNaN(parsedMs)) {
    return parsedMs;
  }

  return Number.POSITIVE_INFINITY;
}

/**
 * Returns a new sorted copy of academic tasks without mutating the input array.
 */
export function sortTasks(
  tasks: AcademicTask[],
  sortBy: TaskSortOption,
  referenceDate: Date = new Date()
): AcademicTask[] {
  const compareDueDate = (a: AcademicTask, b: AcademicTask) => {
    const aTime = parseTaskDueDateTimestamp(a.dueDate, referenceDate);
    const bTime = parseTaskDueDateTimestamp(b.dueDate, referenceDate);
    if (aTime === bTime) return 0;
    return aTime - bTime;
  };

  const comparePriority = (a: AcademicTask, b: AcademicTask) =>
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];

  const compareCourseCode = (a: AcademicTask, b: AcademicTask) =>
    a.courseCode.localeCompare(b.courseCode, undefined, { numeric: true, sensitivity: 'base' });

  const compareTitle = (a: AcademicTask, b: AcademicTask) =>
    a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });

  return [...tasks].sort((a, b) => {
    if (sortBy === 'priority') {
      return (
        comparePriority(a, b) ||
        compareDueDate(a, b) ||
        compareCourseCode(a, b) ||
        compareTitle(a, b)
      );
    }

    if (sortBy === 'courseCode') {
      return (
        compareCourseCode(a, b) ||
        compareDueDate(a, b) ||
        comparePriority(a, b) ||
        compareTitle(a, b)
      );
    }

    // Default: 'dueDate'
    return (
      compareDueDate(a, b) ||
      comparePriority(a, b) ||
      compareCourseCode(a, b) ||
      compareTitle(a, b)
    );
  });
}

/**
 * Computes total and average study hours from weekly data.
 */
export function computeWeeklyStudyMetrics(data: DayStudyData[]) {
  if (!data || data.length === 0) {
    return { totalHours: 0, averageHours: 0, mostProductiveDay: 'None', maxHours: 0 };
  }

  const totalHours = Number(data.reduce((acc, curr) => acc + curr.hours, 0).toFixed(1));
  const averageHours = Number((totalHours / data.length).toFixed(1));
  
  let maxDay = data[0];
  for (const item of data) {
    if (item.hours > maxDay.hours) {
      maxDay = item;
    }
  }

  return {
    totalHours,
    averageHours,
    mostProductiveDay: maxDay.day,
    maxHours: maxDay.hours,
  };
}

/**
 * Calculates quiz evaluation score and topic-level performance metrics.
 */
export function evaluateQuizSubmission(
  questions: QuizQuestion[],
  answers: Record<string, number | string>
) {
  const total = questions.length;
  if (total === 0) {
    return {
      score: 0,
      total: 0,
      percentage: 0,
      passed: false,
      letterGrade: 'N/A',
      correctCount: 0,
      incorrectCount: 0,
      unansweredCount: 0,
      weakTopics: [] as Array<{ topic: string; total: number; incorrect: number }>,
      strongTopics: [] as Array<{ topic: string; total: number; correct: number }>,
      questionResults: [] as Array<{
        questionId: string;
        isCorrect: boolean;
        userAnswer: number | string | undefined;
        correctAnswer: number | string;
        topic: string;
      }>,
    };
  }

  let score = 0;
  let unansweredCount = 0;
  const topicStats: Record<string, { total: number; correct: number; incorrect: number }> = {};
  const questionResults: Array<{
    questionId: string;
    isCorrect: boolean;
    userAnswer: number | string | undefined;
    correctAnswer: number | string;
    topic: string;
  }> = [];

  for (const q of questions) {
    const rawAnswer = answers[q.id];
    const topic = q.topic || 'General';

    if (!topicStats[topic]) {
      topicStats[topic] = { total: 0, correct: 0, incorrect: 0 };
    }
    topicStats[topic].total++;

    let isCorrect = false;
    let correctAnswer: number | string = q.correctIndex;

    if (rawAnswer === undefined || rawAnswer === null || rawAnswer === '') {
      unansweredCount++;
      topicStats[topic].incorrect++;
    } else if (q.type === 'short') {
      const userText = String(rawAnswer).trim().toLowerCase();
      const expectedText = (q.correctAnswerText || q.options[q.correctIndex] || '').trim().toLowerCase();
      correctAnswer = q.correctAnswerText || q.options[q.correctIndex] || '';
      // Simple normalized match or substring inclusion
      if (userText === expectedText || (expectedText.length > 3 && userText.includes(expectedText))) {
        isCorrect = true;
      }
    } else {
      // MCQ or True/False
      const numericAnswer = typeof rawAnswer === 'number' ? rawAnswer : parseInt(String(rawAnswer), 10);
      if (numericAnswer === q.correctIndex) {
        isCorrect = true;
      }
    }

    if (isCorrect) {
      score++;
      topicStats[topic].correct++;
    } else if (rawAnswer !== undefined && rawAnswer !== null && rawAnswer !== '') {
      topicStats[topic].incorrect++;
    }

    questionResults.push({
      questionId: q.id,
      isCorrect,
      userAnswer: rawAnswer,
      correctAnswer,
      topic,
    });
  }

  const incorrectCount = total - score;
  const percentage = Math.round((score / total) * 100);
  const passed = percentage >= 70;

  let letterGrade = 'F';
  if (percentage >= 90) letterGrade = 'A';
  else if (percentage >= 80) letterGrade = 'B';
  else if (percentage >= 70) letterGrade = 'C';
  else if (percentage >= 60) letterGrade = 'D';

  const weakTopics = Object.entries(topicStats)
    .filter(([_, stats]) => stats.incorrect > 0 && stats.correct / stats.total < 0.7)
    .map(([topic, stats]) => ({ topic, total: stats.total, incorrect: stats.incorrect }));

  const strongTopics = Object.entries(topicStats)
    .filter(([_, stats]) => stats.correct / stats.total >= 0.7)
    .map(([topic, stats]) => ({ topic, total: stats.total, correct: stats.correct }));

  return {
    score,
    total,
    percentage,
    passed,
    letterGrade,
    correctCount: score,
    incorrectCount,
    unansweredCount,
    weakTopics,
    strongTopics,
    questionResults,
  };
}

/**
 * Formats elapsed quiz time into readable string (e.g. "4m 15s" or "45s")
 */
export function formatQuizDuration(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const mins = Math.floor(seconds / 60);
  const remainingSecs = seconds % 60;
  return `${mins}m ${remainingSecs}s`;
}

/**
 * Calculates GPA from weighted course credits.
 */
export function computeGPA(courses: CourseGrade[]) {
  if (!courses || courses.length === 0) {
    return { gpa: 0, totalCredits: 0, honorRoll: false };
  }

  const totalCredits = courses.reduce((sum, c) => sum + c.credits, 0);
  if (totalCredits === 0) {
    return { gpa: 0, totalCredits: 0, honorRoll: false };
  }

  const weightedPoints = courses.reduce((sum, c) => sum + c.gradePoints * c.credits, 0);
  const gpa = Number((weightedPoints / totalCredits).toFixed(2));
  const honorRoll = gpa >= 3.6;

  return {
    gpa,
    totalCredits,
    honorRoll,
  };
}

/**
 * Filters any list of items by query against specific string fields.
 */
export function searchFilter<T>(items: T[], query: string, fields: (keyof T)[]): T[] {
  const cleanQuery = query.trim().toLowerCase();
  if (!cleanQuery) return items;

  return items.filter((item) => {
    return fields.some((field) => {
      const val = item[field];
      if (typeof val === 'string') {
        return val.toLowerCase().includes(cleanQuery);
      }
      return false;
    });
  });
}
