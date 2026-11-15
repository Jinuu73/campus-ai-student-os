import { AcademicTask, DayStudyData, CourseGrade, QuizQuestion } from '../utils/academic-logic';

export interface CourseInfo {
  id: string;
  code: string;
  name: string;
  professor: string;
  credits: number;
  color: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  term: string;
  room: string;
  schedule: string;
}

export interface UserSubject {
  id: string;
  name: string;
  code: string;
  instructor?: string;
  color?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface SmartNote {
  id: string;
  subjectId?: string;
  subjectName?: string;
  courseCode: string;
  courseName: string;
  title: string;
  date: string;
  tags: string[];
  excerpt: string;
  content: string;
  readTime: string;
  keyPoints?: string[];
  definitions?: Array<{ term: string; definition: string }>;
  examQuestions?: Array<{ question: string; answer: string }>;
  fileStats?: {
    filename: string;
    size: number;
    pages?: number;
    pagesParsed?: number;
    truncatedByPageLimit?: boolean;
    truncatedByCharLimit?: boolean;
    truncatedForAiSummary?: boolean;
    truncationWarning?: string;
    subjectId?: string;
    subjectName?: string;
  };
}

export interface QuizTopic {
  id: string;
  courseCode: string;
  courseName?: string;
  title: string;
  description: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  estimatedMinutes: number;
  questions: QuizQuestion[];
  customInstructions?: string;
  createdAt?: string;
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  quizTitle: string;
  courseCode: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  totalQuestions: number;
  score: number;
  accuracy: number;
  timeTakenSeconds: number;
  completedAt: string;
  answers: Record<string, number | string>;
  markedForReview: string[];
  questions: QuizQuestion[];
  evaluation: {
    score: number;
    total: number;
    percentage: number;
    passed: boolean;
    letterGrade: string;
    correctCount: number;
    incorrectCount: number;
    unansweredCount: number;
    weakTopics: Array<{ topic: string; total: number; incorrect: number }>;
    strongTopics: Array<{ topic: string; total: number; correct: number }>;
  };
  aiAnalysis?: {
    weakAreas: string[];
    strongAreas: string[];
    revisionTopics: string[];
    recommendations: string[];
    suggestedDifficulty: 'Easy' | 'Medium' | 'Hard';
    summary: string;
  };
}

export interface ScheduleBlock {
  id: string;
  title: string;
  courseCode: string;
  startTime: string;
  endTime: string;
  day: string;
  location: string;
  type: 'lecture' | 'lab' | 'study-block' | 'office-hours';
}

export interface ExamCountdown {
  id: string;
  courseCode: string;
  title: string;
  date: string;
  daysRemaining: number;
  weight: string;
  location: string;
}

export interface ActivityItem {
  id: string;
  type: 'quiz' | 'note' | 'task' | 'tutor';
  title: string;
  description: string;
  courseCode: string;
  timestamp: string;
  score?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  type: 'urgent' | 'info' | 'success';
}

// Demo student profile
export const INITIAL_STUDENT_PROFILE = {
  name: 'Alex Chen',
  email: 'alex.chen@stanford.edu',
  university: 'Stanford University',
  major: 'B.S. Computer Science & AI',
  classYear: 'Class of 2027',
  studentId: 'ST-94821',
  avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
  currentTerm: 'Fall 2026',
  streakDays: 7,
  weeklyTargetHours: 30,
};

// Demo courses
export const DEMO_COURSES: CourseInfo[] = [
  {
    id: 'c-1',
    code: 'CS 301',
    name: 'Advanced Data Structures & Algorithms',
    professor: 'Dr. Evelyn Henderson',
    credits: 4,
    color: '#8B5CF6',
    accentBg: 'bg-purple-500/10',
    accentBorder: 'border-purple-500/30',
    accentText: 'text-purple-400',
    term: 'Fall 2026',
    room: 'Gates Hall 104',
    schedule: 'Mon, Wed 10:00 - 11:30 AM',
  },
  {
    id: 'c-2',
    code: 'MATH 240',
    name: 'Multivariable Calculus & Linear Algebra',
    professor: 'Prof. Marcus Ramirez',
    credits: 4,
    color: '#38BDF8',
    accentBg: 'bg-sky-500/10',
    accentBorder: 'border-sky-500/30',
    accentText: 'text-sky-400',
    term: 'Fall 2026',
    room: 'Sloan Math Bldg 202',
    schedule: 'Tue, Thu 1:30 - 3:00 PM',
  },
  {
    id: 'c-3',
    code: 'BIO 110',
    name: 'Cellular & Molecular Biology',
    professor: 'Dr. Sarah Thorne',
    credits: 4,
    color: '#10B981',
    accentBg: 'bg-emerald-500/10',
    accentBorder: 'border-emerald-500/30',
    accentText: 'text-emerald-400',
    term: 'Fall 2026',
    room: 'Bio-X Clark Center S360',
    schedule: 'Mon, Wed, Fri 9:00 - 10:00 AM',
  },
  {
    id: 'c-4',
    code: 'ECON 101',
    name: 'Principles of Macroeconomics',
    professor: 'Dr. Julian Vance',
    credits: 3,
    color: '#F59E0B',
    accentBg: 'bg-amber-500/10',
    accentBorder: 'border-amber-500/30',
    accentText: 'text-amber-400',
    term: 'Fall 2026',
    room: 'Memorial Auditorium 110',
    schedule: 'Tue, Thu 10:30 - 12:00 PM',
  },
  {
    id: 'c-5',
    code: 'PSYC 101',
    name: 'Cognitive Science & Psychology',
    professor: 'Prof. Maya Liang',
    credits: 3,
    color: '#EC4899',
    accentBg: 'bg-pink-500/10',
    accentBorder: 'border-pink-500/30',
    accentText: 'text-pink-400',
    term: 'Fall 2026',
    room: 'Jordan Hall 040',
    schedule: 'Friday 1:00 - 3:30 PM',
  },
];

// Demo tasks
export const INITIAL_TASKS: AcademicTask[] = [
  {
    id: 'task-1',
    title: 'Implement Red-Black Tree Balanced Deletion',
    course: 'Advanced Data Structures & Algorithms',
    courseCode: 'CS 301',
    dueDate: 'Tomorrow, 11:59 PM',
    priority: 'high',
    completed: false,
    category: 'lab',
  },
  {
    id: 'task-2',
    title: 'Multivariable Double Integrals Problem Set #5',
    course: 'Multivariable Calculus & Linear Algebra',
    courseCode: 'MATH 240',
    dueDate: 'In 2 days',
    priority: 'high',
    completed: false,
    category: 'assignment',
  },
  {
    id: 'task-3',
    title: 'Review Chapter 9: Oxidative Phosphorylation & Chemiosmosis',
    course: 'Cellular & Molecular Biology',
    courseCode: 'BIO 110',
    dueDate: 'Nov 14',
    priority: 'medium',
    completed: true,
    category: 'reading',
  },
  {
    id: 'task-4',
    title: 'Monetary Policy & Inflation Case Study',
    course: 'Principles of Macroeconomics',
    courseCode: 'ECON 101',
    dueDate: 'Nov 16',
    priority: 'medium',
    completed: false,
    category: 'assignment',
  },
  {
    id: 'task-5',
    title: 'Working Memory Span Experiment Data Entry',
    course: 'Cognitive Science & Psychology',
    courseCode: 'PSYC 101',
    dueDate: 'Nov 18',
    priority: 'low',
    completed: true,
    category: 'lab',
  },
  {
    id: 'task-6',
    title: 'Practice Dijkstra & Bellman-Ford Mock Exam',
    course: 'Advanced Data Structures & Algorithms',
    courseCode: 'CS 301',
    dueDate: 'Nov 20',
    priority: 'high',
    completed: false,
    category: 'exam',
  },
];

// Weekly study data
export const DEMO_WEEKLY_STUDY: DayStudyData[] = [
  { day: 'Monday', shortDay: 'Mon', hours: 4.5, focusScore: 88 },
  { day: 'Tuesday', shortDay: 'Tue', hours: 5.2, focusScore: 92 },
  { day: 'Wednesday', shortDay: 'Wed', hours: 3.8, focusScore: 82 },
  { day: 'Thursday', shortDay: 'Thu', hours: 6.4, focusScore: 96 },
  { day: 'Friday', shortDay: 'Fri', hours: 2.8, focusScore: 74 },
  { day: 'Saturday', shortDay: 'Sat', hours: 4.0, focusScore: 86 },
  { day: 'Sunday', shortDay: 'Sun', hours: 1.8, focusScore: 80 },
];

// Course grade breakdown for progress tracker
export const DEMO_COURSE_GRADES: CourseGrade[] = [
  {
    code: 'CS 301',
    name: 'Advanced Data Structures',
    grade: 'A',
    gradePoints: 4.0,
    credits: 4,
    professor: 'Dr. Evelyn Henderson',
    progressPercent: 92,
  },
  {
    code: 'MATH 240',
    name: 'Multivariable Calculus',
    grade: 'A-',
    gradePoints: 3.7,
    credits: 4,
    professor: 'Prof. Marcus Ramirez',
    progressPercent: 88,
  },
  {
    code: 'BIO 110',
    name: 'Cellular Biology',
    grade: 'A',
    gradePoints: 4.0,
    credits: 4,
    professor: 'Dr. Sarah Thorne',
    progressPercent: 95,
  },
  {
    code: 'ECON 101',
    name: 'Principles of Macroeconomics',
    grade: 'B+',
    gradePoints: 3.3,
    credits: 3,
    professor: 'Dr. Julian Vance',
    progressPercent: 84,
  },
  {
    code: 'PSYC 101',
    name: 'Cognitive Science',
    grade: 'A',
    gradePoints: 4.0,
    credits: 3,
    professor: 'Prof. Maya Liang',
    progressPercent: 91,
  },
];

// Smart Notes
export const DEMO_NOTES: SmartNote[] = [
  {
    id: 'note-1',
    courseCode: 'CS 301',
    courseName: 'Advanced Data Structures & Algorithms',
    title: 'Lecture 12: Graph Algorithms & Minimum Spanning Trees',
    date: 'Yesterday, 4:30 PM',
    readTime: '6 min read',
    tags: ['Graphs', 'Kruskal', 'Prim', 'Disjoint Set'],
    excerpt: 'Detailed comparison of Prim vs Kruskal for MST. Union-Find optimizations with path compression and rank union.',
    content: `# Lecture 12: Graph Algorithms & Minimum Spanning Trees (MST)

## 1. Problem Formulation
Given an undirected, connected, weighted graph $G = (V, E)$, an MST is a spanning tree whose sum of edge weights is minimized.
- Number of edges in any spanning tree: $|V| - 1$
- Must contain no cycles and span all vertices.

## 2. Kruskal's Algorithm (Edge-centric)
1. Sort all edges in non-decreasing order of weight: $\\mathcal{O}(E \\log E)$.
2. Use **Disjoint Set Union (DSU / Union-Find)** with path compression and union by rank.
3. For each edge $(u, v)$: if $\\text{Find}(u) \\neq \\text{Find}(v)$, union them and add to MST.
4. Total Runtime: $\\mathcal{O}(E \\log V)$ since $\\log E \\approx 2 \\log V$.

## 3. Prim's Algorithm (Vertex-centric)
1. Maintain a min-priority queue of vertices cut from the visited set.
2. At each step, greedily attach the cheapest incident cross-edge.
3. Total Runtime with Fibonacci heap: $\\mathcal{O}(E + V \\log V)$.
4. Total Runtime with binary heap: $\\mathcal{O}((V + E) \\log V)$.

## 4. Key Exam Invariant
- **Cut Property:** For any cut in graph $G$, the minimum weight edge crossing the cut belongs to *all* MSTs (assuming distinct edge weights).
- **Cycle Property:** The most expensive edge in any cycle does *not* belong to any minimum spanning tree.`,
  },
  {
    id: 'note-2',
    courseCode: 'MATH 240',
    courseName: 'Multivariable Calculus & Linear Algebra',
    title: 'Lecture 18: Lagrange Multipliers & Constrained Optimization',
    date: '3 days ago',
    readTime: '8 min read',
    tags: ['Optimization', 'Gradients', 'Calculus', 'Lagrange'],
    excerpt: 'Finding extrema of f(x, y, z) subject to constraint g(x, y, z) = k. Geometrical interpretation of collinear gradients.',
    content: `# Lecture 18: Lagrange Multipliers & Constrained Optimization

## 1. Geometrical Foundation
At a local extremum of $f(x, y)$ subject to $g(x, y) = k$, the contour curve of $f$ must be **tangent** to the constraint curve $g(x, y) = k$.
Because normal vectors to tangent curves are parallel:
$$\\nabla f(x, y) = \\lambda \\nabla g(x, y)$$
where $\\lambda$ is the **Lagrange multiplier**.

## 2. System of Equations to Solve
1. $\\nabla f = \\lambda \\nabla g$ (gives $n$ scalar equations for $n$ variables)
2. $g(x_1, \\dots, x_n) = k$ (the original constraint equation)

## 3. Physical & Economic Meaning of $\\lambda$
$\\lambda = \\frac{\\partial f^*}{\\partial k}$
The multiplier $\\lambda$ measures the **shadow price** or marginal rate of change in the optimal objective value with respect to relaxing the constraint parameter $k$.`,
  },
  {
    id: 'note-3',
    courseCode: 'BIO 110',
    courseName: 'Cellular & Molecular Biology',
    title: 'Lecture 9: Electron Transport Chain & ATP Synthase Coupling',
    date: 'Nov 8, 2026',
    readTime: '5 min read',
    tags: ['Metabolism', 'Mitochondria', 'ATP Synthase', 'Biochemistry'],
    excerpt: 'Detailed walk-through of Complexes I-IV, Cytochrome c, Ubiquinone, and Peter Mitchell’s chemiosmotic hypothesis.',
    content: `# Lecture 9: Electron Transport Chain & ATP Synthase

## 1. Mitochondrial Architecture
- **Outer Membrane:** Porous to small metabolites.
- **Intermembrane Space (IMS):** High $[\\text{H}^+]$ (acidic, pH ~ 7.0).
- **Inner Membrane:** Highly impermeable, folded into cristae. Contains Complexes I-IV and ATP Synthase.
- **Matrix:** Low $[\\text{H}^+]$ (basic, pH ~ 7.8). Site of Krebs Cycle.

## 2. The Four Enzyme Complexes
- **Complex I (NADH:ubiquinone oxidoreductase):** Pumps 4 $\\text{H}^+$ into IMS per NADH.
- **Complex II (Succinate dehydrogenase):** Transfers electrons from $FADH_2$ without pumping protons.
- **Complex III (Cytochrome bc1 complex):** Pumps 4 $\\text{H}^+$ via the Q-cycle.
- **Complex IV (Cytochrome c oxidase):** Pumps 2 $\\text{H}^+$ and reduces $\\frac{1}{2} O_2 + 2 \\text{H}^+ \\rightarrow H_2O$.

## 3. Total Chemiosmotic Stoichiometry
- 10 $\\text{H}^+$ pumped per NADH $\\rightarrow$ approx 2.5 ATP.
- 6 $\\text{H}^+$ pumped per $FADH_2$ $\\rightarrow$ approx 1.5 ATP.`,
  },
];

// Interactive Quizzes
export const DEMO_QUIZZES: QuizTopic[] = [
  {
    id: 'quiz-1',
    courseCode: 'CS 301',
    title: 'Graph Algorithms & Asymptotic Complexity',
    description: 'Test your understanding of Dijkstra, Bellman-Ford, MST algorithms, and asymptotic bounds.',
    difficulty: 'Medium',
    estimatedMinutes: 5,
    questions: [
      {
        id: 'q1',
        question: 'What is the time complexity of Dijkstra’s algorithm implemented with a binary min-heap for a graph with V vertices and E edges?',
        options: [
          'O(V^2)',
          'O((V + E) log V)',
          'O(V * E)',
          'O(E log E + V)',
        ],
        correctIndex: 1,
        explanation: 'With a binary heap, each extract-min takes O(log V) across V vertices, and each decrease-key takes O(log V) across at most E edges, resulting in O((V + E) log V).',
      },
      {
        id: 'q2',
        question: 'Under what specific condition does Dijkstra’s algorithm fail to produce the correct shortest paths?',
        options: [
          'When the graph contains cycles',
          'When the graph is disconnected',
          'When the graph contains negative edge weights',
          'When the graph has more edges than vertices',
        ],
        correctIndex: 2,
        explanation: 'Dijkstra assumes that once a vertex is removed from the priority queue, its distance is permanent. Negative edges can allow later paths to reduce already finalized distances.',
      },
      {
        id: 'q3',
        question: 'Which property guarantees that the minimum-weight edge crossing any cut in a graph is in the Minimum Spanning Tree?',
        options: [
          'The Cycle Property',
          'The Cut Property',
          'The Triangle Inequality',
          'Euler’s Formula',
        ],
        correctIndex: 1,
        explanation: 'The Cut Property states that for any cut of the vertices, the minimum weight edge crossing the cut must belong to all MSTs (for unique edge weights).',
      },
      {
        id: 'q4',
        question: 'What data structure is optimal for tracking connected components in Kruskal’s Algorithm?',
        options: [
          'Binary Search Tree',
          'Disjoint Set Union (Union-Find) with path compression',
          'Adjacency Matrix',
          'Fibonacci Heap',
        ],
        correctIndex: 1,
        explanation: 'Union-Find with path compression and rank union allows near-constant time operations O(α(V)), making cycle detection during edge scanning extremely fast.',
      },
    ],
  },
  {
    id: 'quiz-2',
    courseCode: 'BIO 110',
    title: 'Cellular Respiration & Bioenergetics',
    description: 'Assess your grasp of glycolysis, the Krebs cycle, and oxidative phosphorylation.',
    difficulty: 'Easy',
    estimatedMinutes: 4,
    questions: [
      {
        id: 'bio-q1',
        question: 'What is the ultimate electron acceptor at the conclusion of the mitochondrial electron transport chain?',
        options: [
          'NAD+',
          'Molecular Oxygen (O₂)',
          'Cytochrome c',
          'Pyruvate',
        ],
        correctIndex: 1,
        explanation: 'Molecular oxygen accepts four electrons and four protons at Complex IV to form two water molecules.',
      },
      {
        id: 'bio-q2',
        question: 'Where does glycolysis take place within a eukaryotic cell?',
        options: [
          'Mitochondrial Matrix',
          'Inner Mitochondrial Membrane',
          'Cytoplasm (Cytosol)',
          'Endoplasmic Reticulum',
        ],
        correctIndex: 2,
        explanation: 'Glycolysis is an ancient, anaerobic pathway that occurs directly in the cytosol without requiring mitochondrial machinery.',
      },
      {
        id: 'bio-q3',
        question: 'How many net ATP molecules are produced directly by substrate-level phosphorylation during glycolysis per glucose molecule?',
        options: ['1', '2', '4', '32'],
        correctIndex: 1,
        explanation: 'Glycolysis consumes 2 ATP in the investment phase and generates 4 ATP in the payoff phase, yielding a net of 2 ATP.',
      },
      {
        id: 'bio-q4',
        question: 'Which enzyme harnesses the proton-motive force across the inner mitochondrial membrane to generate ATP?',
        options: [
          'ATP Synthase',
          'Phosphofructokinase-1',
          'Hexokinase',
          'Succinate Dehydrogenase',
        ],
        correctIndex: 0,
        explanation: 'ATP Synthase functions as a molecular rotary motor driven by the flow of protons returning from the intermembrane space into the matrix.',
      },
    ],
  },
];

// Seeded quiz history with realistic academic results & Gemini analysis
export const DEMO_QUIZ_HISTORY: QuizAttempt[] = [
  {
    id: 'attempt-1',
    quizId: 'quiz-1',
    quizTitle: 'Graph Algorithms & Asymptotic Complexity',
    courseCode: 'CS 301',
    difficulty: 'Medium',
    totalQuestions: 4,
    score: 4,
    accuracy: 100,
    timeTakenSeconds: 195,
    completedAt: 'Yesterday, 3:15 PM',
    answers: { q1: 1, q2: 2, q3: 1, q4: 1 },
    markedForReview: ['q2'],
    questions: DEMO_QUIZZES[0].questions,
    evaluation: {
      score: 4,
      total: 4,
      percentage: 100,
      passed: true,
      letterGrade: 'A',
      correctCount: 4,
      incorrectCount: 0,
      unansweredCount: 0,
      weakTopics: [],
      strongTopics: [
        { topic: 'Shortest Path & MST', total: 4, correct: 4 }
      ],
    },
    aiAnalysis: {
      strongAreas: [
        'Binary min-heap complexity modeling with decrease-key amortized operations',
        'Cut property invariant proofs and negative weight edge handling in Dijkstra',
        'Disjoint Set Union (DSU) path compression complexity bounds'
      ],
      weakAreas: [],
      revisionTopics: [
        'Bellman-Ford negative cycle detection using dynamic programming relaxation'
      ],
      recommendations: [
        'Mastery demonstrated in basic priority queue implementations. Advance to Fibonacci heaps and Johnson’s algorithm.',
        'Practice timed problem sets involving all-pairs shortest paths (Floyd-Warshall) before the upcoming midterm.'
      ],
      suggestedDifficulty: 'Hard',
      summary: 'Exceptional performance with 100% accuracy on medium graph invariants. You have mastered greedy graph strategies and asymptotic complexity.'
    }
  },
  {
    id: 'attempt-2',
    quizId: 'quiz-2',
    quizTitle: 'Cellular Respiration & Bioenergetics',
    courseCode: 'BIO 110',
    difficulty: 'Easy',
    totalQuestions: 4,
    score: 3,
    accuracy: 75,
    timeTakenSeconds: 140,
    completedAt: 'Nov 8, 2026',
    answers: { 'bio-q1': 1, 'bio-q2': 0, 'bio-q3': 1, 'bio-q4': 0 },
    markedForReview: ['bio-q2'],
    questions: DEMO_QUIZZES[1].questions,
    evaluation: {
      score: 3,
      total: 4,
      percentage: 75,
      passed: true,
      letterGrade: 'C',
      correctCount: 3,
      incorrectCount: 1,
      unansweredCount: 0,
      weakTopics: [
        { topic: 'Subcellular Localization', total: 1, incorrect: 1 }
      ],
      strongTopics: [
        { topic: 'Oxidative Phosphorylation & Stoichiometry', total: 3, correct: 3 }
      ],
    },
    aiAnalysis: {
      strongAreas: [
        'Terminal electron acceptors and stoichiometry of ATP synthase rotor mechanics',
        'Net ATP yield calculation from substrate-level phosphorylation'
      ],
      weakAreas: [
        'Compartmental localization of anaerobic vs aerobic metabolic phases'
      ],
      revisionTopics: [
        'Review mitochondrial transport shuttles (Malate-Aspartate vs Glycerol-3-Phosphate)'
      ],
      recommendations: [
        'Diagram eukaryotic cell compartments and map glycolysis, pyruvate dehydrogenase, and Krebs cycle locations on paper.',
        'Ask AI Tutor for a quick breakdown of mitochondrial membrane permeability.'
      ],
      suggestedDifficulty: 'Medium',
      summary: 'Solid foundational grasp of chemiosmosis and electron transport chain. Clarify cytoplasmic versus matrix compartmentalization.'
    }
  }
];

// Study schedule blocks
export const DEMO_SCHEDULE_BLOCKS: ScheduleBlock[] = [
  {
    id: 'sb-1',
    title: 'CS 301 Lecture',
    courseCode: 'CS 301',
    startTime: '10:00 AM',
    endTime: '11:30 AM',
    day: 'Today',
    location: 'Gates Hall 104',
    type: 'lecture',
  },
  {
    id: 'sb-2',
    title: 'Focus Deep Work: Red-Black Tree Implementation',
    courseCode: 'CS 301',
    startTime: '1:00 PM',
    endTime: '3:00 PM',
    day: 'Today',
    location: 'Engineering Library Floor 3',
    type: 'study-block',
  },
  {
    id: 'sb-3',
    title: 'MATH 240 Office Hours',
    courseCode: 'MATH 240',
    startTime: '3:30 PM',
    endTime: '4:30 PM',
    day: 'Today',
    location: 'Sloan Math Bldg 380',
    type: 'office-hours',
  },
  {
    id: 'sb-4',
    title: 'BIO 110 Molecular Genetics Lab',
    courseCode: 'BIO 110',
    startTime: '9:00 AM',
    endTime: '11:00 AM',
    day: 'Tomorrow',
    location: 'Clark Center Lab S3',
    type: 'lab',
  },
];

// Exam countdowns
export const DEMO_EXAM_COUNTDOWNS: ExamCountdown[] = [
  {
    id: 'ex-1',
    courseCode: 'CS 301',
    title: 'Midterm Exam: Trees & Graphs',
    date: 'Nov 15, 2026',
    daysRemaining: 4,
    weight: '25% of Grade',
    location: 'Hewlett Auditorium 200',
  },
  {
    id: 'ex-2',
    courseCode: 'MATH 240',
    title: 'Calculus Exam 2: Multiple Integrals',
    date: 'Nov 19, 2026',
    daysRemaining: 8,
    weight: '30% of Grade',
    location: 'Turing Hall 101',
  },
  {
    id: 'ex-3',
    courseCode: 'BIO 110',
    title: 'Cellular Energetics Midterm',
    date: 'Nov 24, 2026',
    daysRemaining: 13,
    weight: '20% of Grade',
    location: 'Bishop Auditorium',
  },
];

// Recent activity feed
export const INITIAL_ACTIVITY: ActivityItem[] = [
  {
    id: 'act-1',
    type: 'quiz',
    title: 'Completed Graph Theory Practice Quiz',
    description: 'Scored 100% (4/4) in CS 301 review',
    courseCode: 'CS 301',
    timestamp: '25 mins ago',
    score: '100%',
  },
  {
    id: 'act-2',
    type: 'note',
    title: 'Created Lecture 12 Notes',
    description: 'Added detailed notes on Kruskal & Prim MST',
    courseCode: 'CS 301',
    timestamp: '2 hours ago',
  },
  {
    id: 'act-3',
    type: 'tutor',
    title: 'AI Tutor Session on Chemiosmosis',
    description: 'Clarified proton gradient stoichiometry across Complex I-IV',
    courseCode: 'BIO 110',
    timestamp: '5 hours ago',
  },
  {
    id: 'act-4',
    type: 'task',
    title: 'Completed Task',
    description: 'Submitted Problem Set 4: Multivariable Integrals',
    courseCode: 'MATH 240',
    timestamp: 'Yesterday',
  },
];

// Notifications
export const DEMO_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-1',
    title: 'Assignment Due Tomorrow',
    message: 'CS 301 Lab: Red-Black Tree Balanced Deletion is due at 11:59 PM.',
    time: '15m ago',
    read: false,
    type: 'urgent',
  },
  {
    id: 'notif-2',
    title: '7-Day Study Streak Maintained!',
    message: 'Awesome work! You completed 4.5 hours of focused study yesterday.',
    time: '2h ago',
    read: false,
    type: 'success',
  },
  {
    id: 'notif-3',
    title: 'New Study Materials Available',
    message: 'Dr. Thorne posted lecture slides for Chapter 10: Gene Expression.',
    time: '1d ago',
    read: true,
    type: 'info',
  },
];
