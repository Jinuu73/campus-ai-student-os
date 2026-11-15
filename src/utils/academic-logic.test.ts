import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTaskProgress,
  toggleTask,
  computeWeeklyStudyMetrics,
  evaluateQuizSubmission,
  formatQuizDuration,
  computeGPA,
  searchFilter,
  parseTaskDueDateTimestamp,
  sortTasks,
  AcademicTask,
  DayStudyData,
  CourseGrade,
  QuizQuestion,
} from './academic-logic';

test('calculateTaskProgress accurately calculates completion percentage and counts', () => {
  const sampleTasks: AcademicTask[] = [
    {
      id: '1',
      title: 'Lab 3: Red-Black Trees',
      course: 'Data Structures',
      courseCode: 'CS 301',
      dueDate: 'Tomorrow',
      priority: 'high',
      completed: true,
      category: 'lab',
    },
    {
      id: '2',
      title: 'Problem Set 4: Multivariable Integrals',
      course: 'Calculus III',
      courseCode: 'MATH 240',
      dueDate: 'Friday',
      priority: 'high',
      completed: false,
      category: 'assignment',
    },
    {
      id: '3',
      title: 'Read Chapter 8: Keynesian Economics',
      course: 'Macroeconomics',
      courseCode: 'ECON 101',
      dueDate: 'Sunday',
      priority: 'medium',
      completed: false,
      category: 'reading',
    },
    {
      id: '4',
      title: 'Quiz Prep: Mitochondria & ATP',
      course: 'Biology',
      courseCode: 'BIO 110',
      dueDate: 'Monday',
      priority: 'low',
      completed: true,
      category: 'exam',
    },
  ];

  const stats = calculateTaskProgress(sampleTasks);
  assert.equal(stats.total, 4);
  assert.equal(stats.completed, 2);
  assert.equal(stats.percentage, 50);
  assert.equal(stats.highPriorityCount, 1); // Only incomplete high priority task
});

test('toggleTask properly inverts task completion status', () => {
  const tasks: AcademicTask[] = [
    {
      id: 't-1',
      title: 'Task A',
      course: 'CS',
      courseCode: 'CS 101',
      dueDate: 'Today',
      priority: 'high',
      completed: false,
      category: 'assignment',
    },
  ];

  const toggled = toggleTask(tasks, 't-1');
  assert.equal(toggled[0].completed, true);

  const toggledBack = toggleTask(toggled, 't-1');
  assert.equal(toggledBack[0].completed, false);
});

test('computeWeeklyStudyMetrics computes accurate sums and peak day', () => {
  const weekData: DayStudyData[] = [
    { day: 'Monday', shortDay: 'Mon', hours: 4.2, focusScore: 88 },
    { day: 'Tuesday', shortDay: 'Tue', hours: 5.5, focusScore: 92 },
    { day: 'Wednesday', shortDay: 'Wed', hours: 3.8, focusScore: 80 },
    { day: 'Thursday', shortDay: 'Thu', hours: 6.2, focusScore: 95 },
    { day: 'Friday', shortDay: 'Fri', hours: 2.5, focusScore: 70 },
    { day: 'Saturday', shortDay: 'Sat', hours: 4.0, focusScore: 85 },
    { day: 'Sunday', shortDay: 'Sun', hours: 3.0, focusScore: 82 },
  ];

  const metrics = computeWeeklyStudyMetrics(weekData);
  assert.equal(metrics.totalHours, 29.2);
  assert.equal(metrics.mostProductiveDay, 'Thursday');
  assert.equal(metrics.maxHours, 6.2);
});

test('evaluateQuizSubmission returns score, percentage, and letter grade', () => {
  const questions: QuizQuestion[] = [
    { id: 'q1', question: 'What is O(1)?', options: ['Constant', 'Linear'], correctIndex: 0, explanation: '' },
    { id: 'q2', question: 'What is O(n)?', options: ['Constant', 'Linear'], correctIndex: 1, explanation: '' },
    { id: 'q3', question: 'What is O(log n)?', options: ['Logarithmic', 'Linear'], correctIndex: 0, explanation: '' },
    { id: 'q4', question: 'What is O(n^2)?', options: ['Quadratic', 'Linear'], correctIndex: 0, explanation: '' },
  ];

  // 3 out of 4 correct = 75%
  const result = evaluateQuizSubmission(questions, {
    q1: 0,
    q2: 1,
    q3: 0,
    q4: 1, // wrong
  });

  assert.equal(result.score, 3);
  assert.equal(result.total, 4);
  assert.equal(result.percentage, 75);
  assert.equal(result.passed, true);
  assert.equal(result.letterGrade, 'C');
});

test('computeGPA accurately weighs courses by credits', () => {
  const courses: CourseGrade[] = [
    { code: 'CS 301', name: 'Algorithms', grade: 'A', gradePoints: 4.0, credits: 4, professor: '', progressPercent: 90 },
    { code: 'MATH 240', name: 'Calc III', grade: 'A-', gradePoints: 3.7, credits: 4, professor: '', progressPercent: 88 },
    { code: 'PHYS 201', name: 'Physics II', grade: 'B+', gradePoints: 3.3, credits: 4, professor: '', progressPercent: 82 },
    { code: 'ENG 102', name: 'Writing', grade: 'A', gradePoints: 4.0, credits: 3, professor: '', progressPercent: 94 },
  ];

  // (4*4.0 + 4*3.7 + 4*3.3 + 3*4.0) / 15 = (16.0 + 14.8 + 13.2 + 12.0) / 15 = 56.0 / 15 = 3.73
  const gpaData = computeGPA(courses);
  assert.equal(gpaData.totalCredits, 15);
  assert.equal(gpaData.gpa, 3.73);
  assert.equal(gpaData.honorRoll, true);
});

test('searchFilter returns items matching query substring', () => {
  const sample = [
    { title: 'Binary Search Trees', tag: 'CS 301' },
    { title: 'Derivatives and Chain Rule', tag: 'MATH 240' },
    { title: 'Graph Traversal BFS DFS', tag: 'CS 301' },
  ];

  const results = searchFilter(sample, 'graph', ['title', 'tag']);
  assert.equal(results.length, 1);
  assert.equal(results[0].title, 'Graph Traversal BFS DFS');

  const courseResults = searchFilter(sample, 'CS 301', ['tag']);
  assert.equal(courseResults.length, 2);
});

test('evaluateQuizSubmission handles weak/strong topics, short answers, and unanswered', () => {
  const questions: QuizQuestion[] = [
    {
      id: 'q1',
      question: 'What is BFS queue order?',
      options: ['FIFO', 'LIFO'],
      correctIndex: 0,
      explanation: 'Queue is FIFO',
      topic: 'Graph Traversal',
      type: 'mcq',
    },
    {
      id: 'q2',
      question: 'Is DFS using a stack?',
      options: ['True', 'False'],
      correctIndex: 0,
      explanation: 'DFS uses LIFO call stack',
      topic: 'Graph Traversal',
      type: 'tf',
    },
    {
      id: 'q3',
      question: 'Name the algorithm for finding MST using edge weights.',
      options: [],
      correctIndex: 0,
      correctAnswerText: 'Kruskal',
      explanation: 'Kruskals algorithm finds MST.',
      topic: 'Minimum Spanning Trees',
      type: 'short',
    },
    {
      id: 'q4',
      question: 'What is Prim runtime with binary heap?',
      options: ['O(E log V)', 'O(V^3)'],
      correctIndex: 0,
      explanation: 'Binary heap runtime is O(E log V)',
      topic: 'Minimum Spanning Trees',
      type: 'mcq',
    },
  ];

  // User answers q1 correctly, q2 correctly (Graph Traversal: 2/2 = 100% -> strong)
  // q3 answered incorrectly ("Dijkstra"), q4 unanswered (MST: 0/2 = 0% -> weak)
  const result = evaluateQuizSubmission(questions, {
    q1: 0,
    q2: 0,
    q3: 'Dijkstra',
  });

  assert.equal(result.score, 2);
  assert.equal(result.total, 4);
  assert.equal(result.percentage, 50);
  assert.equal(result.unansweredCount, 1);
  assert.equal(result.incorrectCount, 2);
  assert.equal(result.strongTopics.length, 1);
  assert.equal(result.strongTopics[0].topic, 'Graph Traversal');
  assert.equal(result.weakTopics.length, 1);
  assert.equal(result.weakTopics[0].topic, 'Minimum Spanning Trees');
});

test('formatQuizDuration formats seconds to human-readable string', () => {
  assert.equal(formatQuizDuration(45), '45s');
  assert.equal(formatQuizDuration(60), '1m 0s');
  assert.equal(formatQuizDuration(254), '4m 14s');
});

test('parseTaskDueDateTimestamp orders human-friendly and calendar dates accurately', () => {
  const ref = new Date(2026, 10, 13, 9, 0, 0); // Nov 13, 2026 9:00 AM
  const today = parseTaskDueDateTimestamp('Today, 5:00 PM', ref);
  const tomorrow = parseTaskDueDateTimestamp('Tomorrow, 11:59 PM', ref);
  const nov14Morning = parseTaskDueDateTimestamp('Nov 14, 9:00 AM', ref);
  const inTwoDays = parseTaskDueDateTimestamp('In 2 days', ref);
  const nov18 = parseTaskDueDateTimestamp('Nov 18', ref);
  const isoLater = parseTaskDueDateTimestamp('2026-11-25', ref);
  const unknown = parseTaskDueDateTimestamp('TBD', ref);

  assert.ok(today < nov14Morning);
  assert.ok(nov14Morning < tomorrow);
  assert.ok(tomorrow < inTwoDays);
  assert.ok(inTwoDays < nov18);
  assert.ok(nov18 < isoLater);
  assert.equal(unknown, Number.POSITIVE_INFINITY);
});

test('sortTasks sorts cleanly by dueDate, priority, and courseCode without mutating input', () => {
  const ref = new Date(2026, 10, 13, 9, 0, 0);
  const sample: AcademicTask[] = [
    {
      id: 't-late-high',
      title: 'Mock Exam',
      course: 'Algorithms',
      courseCode: 'CS 301',
      dueDate: 'Nov 20',
      priority: 'high',
      completed: false,
      category: 'exam',
    },
    {
      id: 't-mid-low',
      title: 'Lab Entry',
      course: 'Psychology',
      courseCode: 'PSYC 101',
      dueDate: 'Nov 18',
      priority: 'low',
      completed: false,
      category: 'lab',
    },
    {
      id: 't-soon-med',
      title: 'Bio Reading',
      course: 'Biology',
      courseCode: 'BIO 110',
      dueDate: 'Nov 14',
      priority: 'medium',
      completed: false,
      category: 'reading',
    },
    {
      id: 't-earliest-high',
      title: 'Problem Set 5',
      course: 'Calculus III',
      courseCode: 'MATH 240',
      dueDate: 'Tomorrow, 11:59 PM',
      priority: 'high',
      completed: false,
      category: 'assignment',
    },
    {
      id: 't-unknown-med',
      title: 'Optional Reading',
      course: 'Algorithms',
      courseCode: 'CS 99',
      dueDate: 'TBA',
      priority: 'medium',
      completed: false,
      category: 'reading',
    },
  ];

  const originalIds = sample.map((t) => t.id);

  // 1. Due Date ascending (earliest first, unknown last)
  const byDue = sortTasks(sample, 'dueDate', ref);
  assert.deepEqual(
    byDue.map((t) => t.id),
    ['t-earliest-high', 't-soon-med', 't-mid-low', 't-late-high', 't-unknown-med']
  );

  // 2. Priority (high -> medium -> low, breaking ties by due date)
  const byPriority = sortTasks(sample, 'priority', ref);
  assert.deepEqual(
    byPriority.map((t) => t.id),
    ['t-earliest-high', 't-late-high', 't-soon-med', 't-unknown-med', 't-mid-low']
  );

  // 3. Course Code (alphanumeric ascending: BIO 110 < CS 99 < CS 301 < MATH 240 < PSYC 101)
  const byCourse = sortTasks(sample, 'courseCode', ref);
  assert.deepEqual(
    byCourse.map((t) => t.id),
    ['t-soon-med', 't-unknown-med', 't-late-high', 't-earliest-high', 't-mid-low']
  );

  // Input array must remain untouched
  assert.deepEqual(
    sample.map((t) => t.id),
    originalIds
  );
});
