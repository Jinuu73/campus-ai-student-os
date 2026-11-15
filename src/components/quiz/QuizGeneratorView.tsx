import React, { useState, useEffect, useRef } from 'react';
import {
  HelpCircle,
  Play,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Award,
  BookOpen,
  Flag,
  Clock,
  Brain,
  BarChart3,
  AlertTriangle,
  History,
  Check,
  TrendingUp,
  RefreshCw,
  Search,
  Filter,
} from 'lucide-react';
import { QuizTopic, QuizAttempt, UserSubject } from '../../data/mockData';
import { NavItem } from '../layout/Sidebar';
import {
  evaluateQuizSubmission,
  formatQuizDuration,
  QuizQuestion,
} from '../../utils/academic-logic';
import { useAuth } from '../../contexts/AuthContext';
import {
  subscribeUserQuizzes,
  subscribeUserQuizAttempts,
  saveQuizToFirestore,
  saveQuizAttemptToFirestore,
  updateQuizAttemptAnalysisInFirestore,
  logUserActivityToFirestore,
  updateStudyProgressInFirestore,
} from '../../lib/firestoreService';

type ViewMode = 'library' | 'taking' | 'results' | 'history' | 'create';

interface QuizGeneratorViewProps {
  subjects?: UserSubject[];
  onNavigate?: (tab: NavItem) => void;
}

export const QuizGeneratorView: React.FC<QuizGeneratorViewProps> = ({
  subjects = [],
  onNavigate,
}) => {
  const { user, getIdToken } = useAuth();

  // Navigation & View Mode
  const [viewMode, setViewMode] = useState<ViewMode>('library');

  // Quizzes & history synced with Cloud Firestore
  const [quizzes, setQuizzes] = useState<QuizTopic[]>([]);
  const [history, setHistory] = useState<QuizAttempt[]>([]);

  // Active Quiz State
  const [activeQuiz, setActiveQuiz] = useState<QuizTopic | null>(null);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number | string>>({});
  const [markedForReview, setMarkedForReview] = useState<Set<string>>(new Set());
  const [startTime, setStartTime] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);

  // Active Attempt / Results state
  const [activeAttempt, setActiveAttempt] = useState<QuizAttempt | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [resultsFilter, setResultsFilter] = useState<'all' | 'correct' | 'incorrect' | 'flagged'>('all');

  // Generator Form State
  const [formCourse, setFormCourse] = useState(subjects[0]?.code || 'General');
  const [formTopic, setFormTopic] = useState('');
  const [formDifficulty, setFormDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [formQuestionCount, setFormQuestionCount] = useState<number>(5);
  const [formQuestionTypes, setFormQuestionTypes] = useState<string[]>(['mcq', 'tf']);
  const [formCustomInstructions, setFormCustomInstructions] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatorError, setGeneratorError] = useState<string | null>(null);
  const [generationStep, setGenerationStep] = useState('');

  // Course filter for library
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (subjects.length > 0 && formCourse === 'General') {
      setFormCourse(subjects[0].code);
    }
  }, [subjects, formCourse]);

  // Subscribe to user-isolated Firestore quizzes and quiz attempts
  useEffect(() => {
    if (!user) {
      setQuizzes([]);
      setHistory([]);
      return;
    }
    const unsubQuizzes = subscribeUserQuizzes(
      user.uid,
      (cloudQuizzes) => setQuizzes(cloudQuizzes),
      (err) => console.error('Failed to sync quizzes:', err)
    );
    const unsubAttempts = subscribeUserQuizAttempts(
      user.uid,
      (cloudAttempts) => setHistory(cloudAttempts),
      (err) => console.error('Failed to sync quiz history:', err)
    );
    return () => {
      unsubQuizzes();
      unsubAttempts();
    };
  }, [user]);

  // Quiz Timer
  useEffect(() => {
    if (viewMode !== 'taking' || !activeQuiz) return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [viewMode, activeQuiz]);

  // Scroll to top on question change
  const questionCardRef = useRef<HTMLDivElement>(null);

  // Start a Quiz
  const startQuiz = (quiz: QuizTopic) => {
    setActiveQuiz(quiz);
    setCurrentQuestionIdx(0);
    setAnswers({});
    setMarkedForReview(new Set());
    setStartTime(Date.now());
    setElapsedSeconds(0);
    setShowSubmitConfirm(false);
    setViewMode('taking');
  };

  // Toggle Mark for Review
  const toggleMarkForReview = (questionId: string) => {
    setMarkedForReview((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) {
        next.delete(questionId);
      } else {
        next.add(questionId);
      }
      return next;
    });
  };

  // Select option or type answer
  const handleSelectOption = (questionId: string, optionIdx: number) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: optionIdx,
    }));
  };

  const handleShortAnswerChange = (questionId: string, text: string) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: text,
    }));
  };

  // Navigation between questions
  const goToQuestion = (idx: number) => {
    if (!activeQuiz || idx < 0 || idx >= activeQuiz.questions.length) return;
    setCurrentQuestionIdx(idx);
    if (questionCardRef.current) {
      questionCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  // Final Submit
  const handleConfirmSubmit = async () => {
    if (!activeQuiz) return;
    setShowSubmitConfirm(false);

    const timeTaken = elapsedSeconds || 1;
    const evalResult = evaluateQuizSubmission(activeQuiz.questions, answers);

    const newAttempt: QuizAttempt = {
      id: `attempt-${Date.now()}`,
      quizId: activeQuiz.id,
      quizTitle: activeQuiz.title,
      courseCode: activeQuiz.courseCode,
      difficulty: activeQuiz.difficulty,
      totalQuestions: activeQuiz.questions.length,
      score: evalResult.score,
      accuracy: evalResult.percentage,
      timeTakenSeconds: timeTaken,
      completedAt: new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
      answers,
      markedForReview: Array.from(markedForReview),
      questions: activeQuiz.questions,
      evaluation: evalResult,
    };

    setActiveAttempt(newAttempt);
    setHistory((prev) => [newAttempt, ...prev]);
    setViewMode('results');

    // Persist initial attempt to Cloud Firestore and keep promise so AI analysis update never races ahead
    let attemptSaved = false;
    let attemptSavePromise: Promise<void> | null = null;
    if (user) {
      attemptSavePromise = saveQuizAttemptToFirestore(user.uid, newAttempt)
        .then(() => {
          attemptSaved = true;
        })
        .catch((err) => {
          console.error('Failed to save quiz attempt to Firestore:', err);
        });

      const updatedHistory = [newAttempt, ...history];
      const avg = Math.round(
        updatedHistory.reduce((acc, a) => acc + (a.accuracy || 0), 0) / updatedHistory.length
      );
      updateStudyProgressInFirestore(user.uid, {
        totalQuizzesTaken: updatedHistory.length,
        averageQuizScore: avg,
      }).catch((err) => console.error('Failed to update study progress after quiz:', err));

      logUserActivityToFirestore(user.uid, {
        type: 'quiz',
        title: `Completed ${activeQuiz.title}`,
        description: `Scored ${evalResult.score}/${evalResult.total} (${evalResult.percentage}%)`,
        courseCode: activeQuiz.courseCode,
        timestamp: 'Just now',
        score: `${evalResult.percentage}%`,
      }).catch((err) => console.error('Failed to log quiz activity:', err));
    }

    // Trigger AI Performance Analysis in background
    setIsAnalyzing(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/quiz/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          quizTitle: activeQuiz.title,
          courseCode: activeQuiz.courseCode,
          difficulty: activeQuiz.difficulty,
          score: evalResult.score,
          total: evalResult.total,
          accuracy: evalResult.percentage,
          timeTakenSeconds: timeTaken,
          weakTopics: evalResult.weakTopics,
          strongTopics: evalResult.strongTopics,
          questions: activeQuiz.questions,
          answers,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.analysis) {
          const updatedAttempt = {
            ...newAttempt,
            aiAnalysis: data.analysis,
          };
          setActiveAttempt(updatedAttempt);
          setHistory((prev) =>
            prev.map((item) => (item.id === newAttempt.id ? updatedAttempt : item))
          );

          if (user) {
            if (attemptSavePromise) {
              await attemptSavePromise;
            }
            if (attemptSaved) {
              await updateQuizAttemptAnalysisInFirestore(
                user.uid,
                newAttempt.id,
                data.analysis
              ).catch((err) =>
                console.error('Failed to update AI analysis in Firestore:', err)
              );
            } else {
              await saveQuizAttemptToFirestore(user.uid, updatedAttempt).catch((err) =>
                console.error('Failed to persist quiz attempt with AI analysis:', err)
              );
            }
          }
        }
      }
    } catch (err) {
      console.warn('AI analysis request failed:', err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Generate Custom Quiz via Gemini API
  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTopic.trim() || isGenerating) return;

    setIsGenerating(true);
    setGeneratorError(null);
    setGenerationStep('Connecting to Google Gemini API...');

    try {
      setGenerationStep('Analyzing syllabus & academic standards...');
      setTimeout(() => {
        setGenerationStep(`Formulating ${formQuestionCount} ${formDifficulty} questions on "${formTopic}"...`);
      }, 1200);

      const token = await getIdToken();
      const res = await fetch('/api/quiz/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          course: formCourse,
          topic: formTopic.trim(),
          difficulty: formDifficulty,
          questionCount: formQuestionCount,
          questionTypes: formQuestionTypes.length > 0 ? formQuestionTypes : ['mcq'],
          customInstructions: formCustomInstructions.trim() || undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || 'Failed to generate quiz with Gemini.');
      }

      const generatedQuiz: QuizTopic = data.quiz;
      setQuizzes((prev) => [generatedQuiz, ...prev]);

      if (user) {
        await saveQuizToFirestore(user.uid, generatedQuiz).catch((err) =>
          console.error('Failed to save generated quiz to Firestore:', err)
        );
      }

      setIsGenerating(false);
      setGenerationStep('');
      setFormTopic('');
      setFormCustomInstructions('');

      // Auto start the freshly generated quiz
      startQuiz(generatedQuiz);
    } catch (err: any) {
      console.error('Quiz generation error:', err);
      setGeneratorError(err?.message || 'An error occurred while generating the quiz. Please try again.');
      setIsGenerating(false);
      setGenerationStep('');
    }
  };

  // Review a past attempt from history
  const handleReviewAttempt = (attempt: QuizAttempt) => {
    setActiveAttempt(attempt);
    setActiveQuiz(quizzes.find((q) => q.id === attempt.quizId) || null);
    setViewMode('results');
  };

  // Dynamic quick suggestion chips derived from user's subjects or general study prompts
  const primarySubjectCode = subjects[0]?.code || 'General';
  const primarySubjectName = subjects[0]?.name || 'Core Concepts';
  const topicSuggestions = [
    { course: primarySubjectCode, topic: `${primarySubjectName}: Foundational Definitions` },
    { course: primarySubjectCode, topic: `${primarySubjectName}: Applied Case Scenarios` },
    { course: primarySubjectCode, topic: 'Midterm Exam Mixed Concept Review' },
  ];

  // Current question helpers
  const currentQ: QuizQuestion | undefined = activeQuiz?.questions[currentQuestionIdx];
  const answeredCount = activeQuiz
    ? activeQuiz.questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== '').length
    : 0;
  const unansweredCount = activeQuiz ? activeQuiz.questions.length - answeredCount : 0;
  const markedCount = markedForReview.size;

  // Filtered quizzes in library
  const filteredQuizzes = quizzes.filter((q) => {
    const matchesCourse = selectedCourseFilter === 'all' || q.courseCode === selectedCourseFilter;
    const matchesQuery =
      searchQuery.trim() === '' ||
      q.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      q.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      q.courseCode.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCourse && matchesQuery;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h2 className="text-xl font-extrabold text-white tracking-tight">
              AI Quiz Generator & Assessment OS
            </h2>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-purple-400" />
              Gemini Powered
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30">
              Active Recall
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Generate custom exam-grade quizzes, test conceptual invariants, and receive deep AI diagnostics.
          </p>
        </div>

        {/* View Mode Navigation Switcher */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setViewMode('library')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
              viewMode === 'library'
                ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] border border-white/[0.06]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Library</span>
          </button>

          <button
            onClick={() => {
              setViewMode('create');
              setGeneratorError(null);
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
              viewMode === 'create'
                ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] border border-white/[0.06]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-purple-300" />
            <span>Create Quiz</span>
          </button>

          <button
            onClick={() => setViewMode('history')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
              viewMode === 'history'
                ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] border border-white/[0.06]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History ({history.length})</span>
          </button>
        </div>
      </div>

      {/* VIEW 1: CREATE QUIZ FORM */}
      {viewMode === 'create' && (
        <div className="p-6 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-purple-500/30 shadow-2xl relative overflow-hidden">
          <div className="flex items-center justify-between pb-4 mb-5 border-b border-white/[0.08]">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-300 flex items-center justify-center border border-purple-500/30">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Generate AI-Powered Quiz</h3>
                <p className="text-xs text-slate-400">
                  Custom-tailor exam questions by course, difficulty, and question type
                </p>
              </div>
            </div>
            <button
              onClick={() => setViewMode('library')}
              className="text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.06]"
            >
              Cancel
            </button>
          </div>

          {generatorError && (
            <div className="p-4 mb-5 rounded-xl bg-rose-950/30 border border-rose-500/40 text-xs text-rose-300 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-rose-200">{generatorError}</p>
                <p className="text-[11px] text-rose-400/90">
                  Tip: Ensure your Google Gemini API key is configured or verify that the requested topic has academic scope.
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleGenerateQuiz} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Course Selection */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    Academic Subject / Course
                  </label>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('subjects')}
                      className="text-[11px] text-purple-300 hover:text-purple-200 font-medium"
                    >
                      Manage Subjects
                    </button>
                  )}
                </div>
                <select
                  value={formCourse}
                  onChange={(e) => setFormCourse(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1422] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-purple-500"
                >
                  {subjects.map((subj) => (
                    <option key={subj.id} value={subj.code}>
                      {subj.code} — {subj.name}
                    </option>
                  ))}
                  <option value="General">General / Other Subject</option>
                </select>
              </div>

              {/* Difficulty Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Target Difficulty
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Easy', 'Medium', 'Hard'] as const).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => setFormDifficulty(diff)}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all text-center ${
                        formDifficulty === diff
                          ? diff === 'Easy'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm'
                            : diff === 'Medium'
                            ? 'bg-purple-500/20 text-purple-300 border-purple-500/40 shadow-sm'
                            : 'bg-rose-500/20 text-rose-300 border-rose-500/40 shadow-sm'
                          : 'bg-white/[0.03] text-slate-400 border-white/[0.08] hover:bg-white/[0.06]'
                      }`}
                    >
                      {diff}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Topic or Chapter Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Topic or Chapter Name <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                value={formTopic}
                onChange={(e) => setFormTopic(e.target.value)}
                placeholder="e.g. Topological Sorting and Kahn's Algorithm, ATP Synthase Coupling, Lagrange Multipliers..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1422] border border-white/[0.1] text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
              />

              {/* Suggested Topics */}
              <div className="flex items-center gap-1.5 flex-wrap mt-2">
                <span className="text-[10px] text-slate-500 font-medium">Suggestions:</span>
                {topicSuggestions.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setFormCourse(item.course);
                      setFormTopic(item.topic);
                    }}
                    className="text-[10px] px-2 py-0.5 rounded-md bg-white/[0.03] text-purple-300/80 hover:text-purple-200 border border-white/[0.06] hover:border-purple-500/30 transition-colors"
                  >
                    {item.topic}
                  </button>
                ))}
              </div>
            </div>

            {/* Number of Questions & Question Types */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Number of Questions
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[5, 10, 15, 20].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setFormQuestionCount(num)}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all text-center ${
                        formQuestionCount === num
                          ? 'bg-purple-600 text-white border-purple-500 shadow-md shadow-purple-600/30'
                          : 'bg-white/[0.03] text-slate-400 border-white/[0.08] hover:bg-white/[0.06]'
                      }`}
                    >
                      {num} Qs
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Question Types
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'mcq', label: 'MCQ' },
                    { id: 'tf', label: 'True / False' },
                    { id: 'short', label: 'Short Answer' },
                  ].map((type) => {
                    const isChecked = formQuestionTypes.includes(type.id);
                    return (
                      <button
                        key={type.id}
                        type="button"
                        onClick={() => {
                          setFormQuestionTypes((prev) =>
                            isChecked
                              ? prev.length > 1
                                ? prev.filter((t) => t !== type.id)
                                : prev
                              : [...prev, type.id]
                          );
                        }}
                        className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition-all text-center flex items-center justify-center gap-1.5 ${
                          isChecked
                            ? 'bg-purple-500/20 text-purple-200 border-purple-500/50'
                            : 'bg-white/[0.03] text-slate-500 border-white/[0.08]'
                        }`}
                      >
                        {isChecked ? <Check className="w-3 h-3 text-purple-400" /> : null}
                        <span>{type.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Custom Instructions */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Custom Instructions <span className="text-slate-500 text-[10px] font-normal">(Optional)</span>
              </label>
              <textarea
                rows={2}
                value={formCustomInstructions}
                onChange={(e) => setFormCustomInstructions(e.target.value)}
                placeholder="e.g. Focus on worst-case time complexity, include code logic, test edge cases with null pointers..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1422] border border-white/[0.1] text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* Submit Action */}
            <div className="flex items-center justify-between pt-3 border-t border-white/[0.08]">
              <span className="text-xs text-slate-400">
                Estimated time: ~{Math.max(Math.round(formQuestionCount * 1.5), 3)} mins
              </span>

              <button
                type="submit"
                disabled={!formTopic.trim() || isGenerating}
                className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-purple-600/30 transition-all flex items-center gap-2"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>{generationStep || 'Generating Quiz...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-purple-200" />
                    <span>Generate AI Quiz</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VIEW 2: ACTIVE QUIZ TAKING INTERFACE */}
      {viewMode === 'taking' && activeQuiz && currentQ && (
        <div className="space-y-4">
          <div className="p-6 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-purple-500/30 shadow-2xl relative overflow-hidden">
            {/* Quiz Top Status Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  {activeQuiz.courseCode}
                </span>
                <span className="text-xs font-semibold text-white">{activeQuiz.title}</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.06] text-slate-300 border border-white/[0.08]">
                  {activeQuiz.difficulty}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-purple-300 bg-purple-950/40 border border-purple-500/30 px-3 py-1 rounded-xl">
                  <Clock className="w-3.5 h-3.5 text-purple-400" />
                  <span>{formatQuizDuration(elapsedSeconds)}</span>
                </div>

                <button
                  onClick={() => setShowSubmitConfirm(true)}
                  className="text-xs text-white font-semibold px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 transition-colors shadow-sm"
                >
                  Submit Quiz
                </button>

                <button
                  onClick={() => setViewMode('library')}
                  className="text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.06] transition-colors"
                >
                  Exit
                </button>
              </div>
            </div>

            {/* Animated Progress Bar */}
            <div className="w-full h-1.5 rounded-full bg-white/[0.06] mb-5 overflow-hidden">
              <div
                style={{
                  width: `${((currentQuestionIdx + 1) / activeQuiz.questions.length) * 100}%`,
                }}
                className="h-full bg-gradient-to-r from-purple-500 to-sky-400 transition-all duration-300"
              />
            </div>

            {/* Question Quick-Jump Strip */}
            <div className="flex items-center justify-between pb-4 mb-5 border-b border-white/[0.06] overflow-x-auto gap-2">
              <div className="flex items-center gap-1.5 shrink-0">
                {activeQuiz.questions.map((q, idx) => {
                  const isAnswered = answers[q.id] !== undefined && answers[q.id] !== '';
                  const isMarked = markedForReview.has(q.id);
                  const isCurrent = idx === currentQuestionIdx;

                  let style = 'bg-white/[0.04] text-slate-400 border-white/[0.08]';
                  if (isCurrent) {
                    style = 'bg-purple-600 text-white border-purple-400 shadow-md shadow-purple-600/40 scale-105';
                  } else if (isMarked) {
                    style = 'bg-amber-500/20 text-amber-300 border-amber-500/40';
                  } else if (isAnswered) {
                    style = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
                  }

                  return (
                    <button
                      key={q.id}
                      onClick={() => goToQuestion(idx)}
                      className={`w-7 h-7 rounded-lg text-xs font-bold border transition-all flex items-center justify-center relative ${style}`}
                      title={`Question ${idx + 1}${isMarked ? ' (Marked for review)' : ''}${isAnswered ? ' (Answered)' : ''}`}
                    >
                      {idx + 1}
                      {isMarked && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 absolute top-0.5 right-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="text-[11px] text-slate-400 shrink-0 font-medium">
                {answeredCount} of {activeQuiz.questions.length} answered
                {markedCount > 0 && <span className="text-amber-400 ml-1.5">({markedCount} flagged)</span>}
              </div>
            </div>

            {/* Active Question Statement & Topic */}
            <div ref={questionCardRef} className="space-y-5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-purple-300">
                    Question {currentQuestionIdx + 1} of {activeQuiz.questions.length}
                  </span>
                  {currentQ.topic && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.04] text-slate-400 border border-white/[0.06]">
                      {currentQ.topic}
                    </span>
                  )}
                  {currentQ.type && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-300 border border-sky-500/20 uppercase font-mono">
                      {currentQ.type}
                    </span>
                  )}
                </div>

                {/* Flag Question for Review */}
                <button
                  type="button"
                  onClick={() => toggleMarkForReview(currentQ.id)}
                  className={`px-2.5 py-1 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-all ${
                    markedForReview.has(currentQ.id)
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-sm'
                      : 'bg-white/[0.03] text-slate-400 border-white/[0.08] hover:text-slate-200'
                  }`}
                >
                  <Flag className={`w-3.5 h-3.5 ${markedForReview.has(currentQ.id) ? 'fill-amber-400 text-amber-400' : ''}`} />
                  <span>{markedForReview.has(currentQ.id) ? 'Flagged for Review' : 'Mark for Review'}</span>
                </button>
              </div>

              <h3 className="text-base sm:text-lg font-bold text-white leading-relaxed">
                {currentQ.question}
              </h3>

              {/* Multiple Choice (MCQ) & True/False Options */}
              {currentQ.type !== 'short' ? (
                <div className="space-y-3">
                  {currentQ.options.map((option, optIdx) => {
                    const isSelected = answers[currentQ.id] === optIdx;

                    let optionStyle =
                      'bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.08] text-slate-200';

                    if (isSelected) {
                      optionStyle =
                        'bg-purple-950/40 border-purple-500/80 text-white shadow-md shadow-purple-950/50 ring-1 ring-purple-500/50';
                    }

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() => handleSelectOption(currentQ.id, optIdx)}
                        className={`w-full p-4 rounded-xl border text-left text-xs sm:text-sm font-medium flex items-center justify-between gap-3 transition-all ${optionStyle}`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                              isSelected
                                ? 'bg-purple-600 text-white'
                                : 'bg-white/[0.06] text-slate-400'
                            }`}
                          >
                            {String.fromCharCode(65 + optIdx)}
                          </span>
                          <span>{option}</span>
                        </div>

                        {isSelected && (
                          <div className="w-5 h-5 rounded-full bg-purple-500 flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3 text-white" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                /* Short Answer text field */
                <div className="space-y-2">
                  <label className="text-xs text-slate-400 block font-medium">
                    Type your concise response below:
                  </label>
                  <input
                    type="text"
                    value={typeof answers[currentQ.id] === 'string' ? (answers[currentQ.id] as string) : ''}
                    onChange={(e) => handleShortAnswerChange(currentQ.id, e.target.value)}
                    placeholder="Type specific term, algorithm, or concept name..."
                    className="w-full px-4 py-3 rounded-xl bg-white/[0.04] border border-white/[0.1] text-white text-sm placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
                  />
                  <p className="text-[11px] text-slate-500">
                    Short answer evaluations are matched against expected academic keywords.
                  </p>
                </div>
              )}

              {/* Navigation Footer */}
              <div className="flex items-center justify-between pt-6 border-t border-white/[0.06]">
                <button
                  type="button"
                  disabled={currentQuestionIdx === 0}
                  onClick={() => goToQuestion(currentQuestionIdx - 1)}
                  className="px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-30 text-white text-xs font-semibold border border-white/[0.06] transition-all flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Previous</span>
                </button>

                <div className="flex items-center gap-2">
                  {currentQuestionIdx < activeQuiz.questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => goToQuestion(currentQuestionIdx + 1)}
                      className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-600/30 transition-all flex items-center gap-1.5"
                    >
                      <span>Next Question</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowSubmitConfirm(true)}
                      className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-md shadow-emerald-600/30 transition-all flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Review & Submit</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION MODAL BEFORE SUBMITTING */}
      {showSubmitConfirm && activeQuiz && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="p-6 rounded-2xl bg-[#0F1422] border border-white/[0.1] max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-white">
              <Award className="w-5 h-5 text-purple-400" />
              <h3 className="text-base font-bold">Submit Assessment?</h3>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              You are about to complete and grade <span className="font-semibold text-white">{activeQuiz.title}</span>.
            </p>

            <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] text-center">
              <div>
                <span className="text-lg font-bold text-emerald-400">{answeredCount}</span>
                <p className="text-[10px] text-slate-400">Answered</p>
              </div>
              <div>
                <span className="text-lg font-bold text-amber-400">{markedCount}</span>
                <p className="text-[10px] text-slate-400">Flagged</p>
              </div>
              <div>
                <span className="text-lg font-bold text-slate-400">{unansweredCount}</span>
                <p className="text-[10px] text-slate-400">Unanswered</p>
              </div>
            </div>

            {unansweredCount > 0 && (
              <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/40 text-xs text-amber-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>You have {unansweredCount} unanswered questions remaining.</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitConfirm(false)}
                className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-white text-xs font-semibold border border-white/[0.08]"
              >
                Keep Answering
              </button>
              <button
                type="button"
                onClick={handleConfirmSubmit}
                className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-600/30"
              >
                Confirm & Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: RESULTS & PERFORMANCE REPORT */}
      {viewMode === 'results' && activeAttempt && (
        <div className="space-y-6">
          {/* Hero Scorecard */}
          <div className="p-6 sm:p-8 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-purple-500/30 shadow-2xl relative overflow-hidden">
            <div className="flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="flex items-center gap-5 text-center sm:text-left">
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-500/20 to-sky-500/20 text-purple-300 border border-purple-500/30 flex flex-col items-center justify-center shrink-0 shadow-lg shadow-purple-950/50">
                  <span className="text-2xl font-black text-white">{activeAttempt.evaluation.letterGrade}</span>
                  <span className="text-[10px] font-bold text-purple-300 uppercase">Grade</span>
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      {activeAttempt.courseCode}
                    </span>
                    <span className="text-xs text-slate-400">
                      Completed {activeAttempt.completedAt}
                    </span>
                    <span className="text-xs text-purple-400 font-medium">
                      • {formatQuizDuration(activeAttempt.timeTakenSeconds)}
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-white">
                    {activeAttempt.quizTitle}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    Scored <span className="text-white font-bold">{activeAttempt.score}</span> of{' '}
                    <span className="text-white font-bold">{activeAttempt.totalQuestions}</span> questions correctly ({activeAttempt.accuracy}% accuracy)
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  onClick={() => {
                    if (activeQuiz) {
                      startQuiz(activeQuiz);
                    } else {
                      const found = quizzes.find((q) => q.id === activeAttempt.quizId);
                      if (found) startQuiz(found);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-white text-xs font-semibold border border-white/[0.08] transition-colors flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retake</span>
                </button>

                <button
                  onClick={() => setViewMode('library')}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-600/30 transition-colors"
                >
                  Back to Library
                </button>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-white/[0.08]">
              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                <p className="text-[10px] text-slate-400 font-medium">Correct Answers</p>
                <p className="text-lg font-bold text-emerald-400">{activeAttempt.evaluation.correctCount}</p>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                <p className="text-[10px] text-slate-400 font-medium">Incorrect Answers</p>
                <p className="text-lg font-bold text-rose-400">{activeAttempt.evaluation.incorrectCount}</p>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                <p className="text-[10px] text-slate-400 font-medium">Total Time Spent</p>
                <p className="text-lg font-bold text-sky-400">{formatQuizDuration(activeAttempt.timeTakenSeconds)}</p>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                <p className="text-[10px] text-slate-400 font-medium">Mastery Status</p>
                <p className={`text-lg font-bold ${activeAttempt.evaluation.passed ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {activeAttempt.evaluation.passed ? 'Passed (Mastery)' : 'Needs Review'}
                </p>
              </div>
            </div>
          </div>

          {/* AI Performance Analysis Section (Gemini Powered) */}
          <div className="p-6 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-purple-500/30 shadow-xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-300 flex items-center justify-center border border-purple-500/30">
                  <Brain className="w-4 h-4 text-purple-400" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>Gemini AI Performance Diagnostics</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 font-mono">
                      Real-Time Analysis
                    </span>
                  </h4>
                  <p className="text-xs text-slate-400">
                    Personalized pedagogical critique and active recall recommendations
                  </p>
                </div>
              </div>

              {isAnalyzing && (
                <div className="flex items-center gap-1.5 text-xs text-purple-300">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Synthesizing diagnostics...</span>
                </div>
              )}
            </div>

            {activeAttempt.aiAnalysis ? (
              <div className="space-y-4">
                {/* Summary banner */}
                <div className="p-4 rounded-xl bg-purple-950/30 border border-purple-500/30 text-xs sm:text-sm text-slate-200 leading-relaxed">
                  <span className="font-bold text-purple-300">Summary: </span>
                  {activeAttempt.aiAnalysis.summary}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Strong Areas */}
                  <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/30 space-y-2">
                    <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>Strong Areas (Demonstrated Mastery)</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {activeAttempt.aiAnalysis.strongAreas.map((point, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="text-emerald-400 font-bold">•</span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Weak Areas & Conceptual Misconceptions */}
                  <div className="p-4 rounded-xl bg-rose-950/20 border border-rose-500/30 space-y-2">
                    <div className="flex items-center gap-2 text-rose-300 text-xs font-bold">
                      <XCircle className="w-4 h-4 text-rose-400" />
                      <span>Weak Areas & Concept Gaps</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {activeAttempt.aiAnalysis.weakAreas.map((point, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="text-rose-400 font-bold">•</span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Revision Topics & Actionable Recommendations */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-2">
                    <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                      <span>High-Yield Revision Topics</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeAttempt.aiAnalysis.revisionTopics.map((topic, idx) => (
                        <span
                          key={idx}
                          className="text-xs px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-300 border border-amber-500/20"
                        >
                          {topic}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-2">
                    <div className="flex items-center gap-2 text-sky-300 text-xs font-bold">
                      <TrendingUp className="w-4 h-4 text-sky-400" />
                      <span>Personalized Study Plan</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {activeAttempt.aiAnalysis.recommendations.map((rec, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="text-sky-400 font-bold">→</span>
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Next suggested difficulty */}
                <div className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs">
                  <span className="text-slate-300">
                    Recommended next quiz difficulty:{' '}
                    <span className="font-bold text-purple-300">
                      {activeAttempt.aiAnalysis.suggestedDifficulty}
                    </span>
                  </span>
                  <button
                    onClick={() => {
                      setFormCourse(activeAttempt.courseCode);
                      setFormTopic(activeAttempt.quizTitle);
                      setFormDifficulty(activeAttempt.aiAnalysis?.suggestedDifficulty || 'Medium');
                      setViewMode('create');
                    }}
                    className="text-purple-300 hover:text-purple-200 font-semibold flex items-center gap-1"
                  >
                    <span>Create Suggested Quiz</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">
                {isAnalyzing ? 'Gemini is evaluating your responses...' : 'Diagnostics synthesized based on submission data.'}
              </div>
            )}
          </div>

          {/* Question-by-Question Review with Explanations */}
          <div className="p-6 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <h4 className="text-sm font-bold text-white">Question-by-Question Review</h4>
                <p className="text-xs text-slate-400">
                  Inspect correct solutions, student choices, and pedagogical rationales
                </p>
              </div>

              {/* Review Filters */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {(['all', 'correct', 'incorrect', 'flagged'] as const).map((filter) => (
                  <button
                    key={filter}
                    onClick={() => setResultsFilter(filter)}
                    className={`px-3 py-1 rounded-xl text-xs font-semibold capitalize transition-colors ${
                      resultsFilter === filter
                        ? 'bg-purple-600 text-white'
                        : 'bg-white/[0.04] text-slate-400 hover:text-white border border-white/[0.06]'
                    }`}
                  >
                    {filter}
                  </button>
                ))}
              </div>
            </div>

            {/* List of reviewed questions */}
            <div className="space-y-4">
              {activeAttempt.questions
                .filter((q) => {
                  const userAns = activeAttempt.answers[q.id];
                  const isCorrect = q.type === 'short'
                    ? String(userAns || '').trim().toLowerCase() === String(q.correctAnswerText || '').trim().toLowerCase()
                    : userAns === q.correctIndex;
                  const isFlagged = activeAttempt.markedForReview.includes(q.id);

                  if (resultsFilter === 'correct') return isCorrect;
                  if (resultsFilter === 'incorrect') return !isCorrect;
                  if (resultsFilter === 'flagged') return isFlagged;
                  return true;
                })
                .map((q, idx) => {
                  const userAns = activeAttempt.answers[q.id];
                  const isCorrect = q.type === 'short'
                    ? String(userAns || '').trim().toLowerCase() === String(q.correctAnswerText || '').trim().toLowerCase()
                    : userAns === q.correctIndex;
                  const isFlagged = activeAttempt.markedForReview.includes(q.id);

                  return (
                    <div
                      key={q.id}
                      className={`p-5 rounded-xl border transition-all ${
                        isCorrect
                          ? 'bg-emerald-950/10 border-emerald-500/30'
                          : 'bg-rose-950/10 border-rose-500/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold ${
                              isCorrect
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <span className="text-xs font-bold text-white">
                            {q.topic || 'General Topic'}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.04] text-slate-400 font-mono">
                            {q.type || 'MCQ'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {isFlagged && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold flex items-center gap-1">
                              <Flag className="w-3 h-3 fill-amber-400" />
                              <span>Flagged</span>
                            </span>
                          )}
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded ${
                              isCorrect
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {isCorrect ? 'Correct (+1 pt)' : 'Incorrect (0 pts)'}
                          </span>
                        </div>
                      </div>

                      <h5 className="text-sm font-bold text-white mb-3">{q.question}</h5>

                      {/* Display options / user answer */}
                      {q.type !== 'short' ? (
                        <div className="space-y-2 mb-3">
                          {q.options.map((opt, optIdx) => {
                            const isUserChoice = userAns === optIdx;
                            const isCorrectChoice = q.correctIndex === optIdx;

                            let optStyle = 'bg-white/[0.02] border-white/[0.05] text-slate-300';
                            if (isCorrectChoice) {
                              optStyle = 'bg-emerald-950/30 border-emerald-500/50 text-emerald-200 font-semibold';
                            } else if (isUserChoice && !isCorrectChoice) {
                              optStyle = 'bg-rose-950/30 border-rose-500/50 text-rose-200 line-through';
                            }

                            return (
                              <div
                                key={optIdx}
                                className={`p-3 rounded-lg border text-xs flex items-center justify-between ${optStyle}`}
                              >
                                <div className="flex items-center gap-2.5">
                                  <span className="w-5 h-5 rounded bg-white/[0.06] flex items-center justify-center font-bold text-[10px]">
                                    {String.fromCharCode(65 + optIdx)}
                                  </span>
                                  <span>{opt}</span>
                                </div>
                                <div>
                                  {isCorrectChoice && (
                                    <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>Correct Solution</span>
                                    </span>
                                  )}
                                  {isUserChoice && !isCorrectChoice && (
                                    <span className="text-[10px] text-rose-400 font-bold flex items-center gap-1">
                                      <XCircle className="w-3.5 h-3.5" />
                                      <span>Your Answer</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-3 mb-3 rounded-lg bg-white/[0.02] border border-white/[0.05] text-xs space-y-1">
                          <p className="text-slate-400">
                            Your response:{' '}
                            <span className={isCorrect ? 'text-emerald-300 font-semibold' : 'text-rose-300 font-semibold'}>
                              {userAns !== undefined ? String(userAns) : 'Unanswered'}
                            </span>
                          </p>
                          <p className="text-slate-300">
                            Expected solution:{' '}
                            <span className="text-emerald-300 font-semibold">
                              {q.correctAnswerText || q.options[q.correctIndex] || 'N/A'}
                            </span>
                          </p>
                        </div>
                      )}

                      {/* Explanation */}
                      <div className="p-3.5 rounded-xl bg-purple-950/20 border border-purple-500/30 text-xs text-slate-300 leading-relaxed">
                        <span className="font-bold text-purple-300 flex items-center gap-1.5 mb-1">
                          <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                          <span>Theoretical Explanation:</span>
                        </span>
                        <p>{q.explanation}</p>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 4: QUIZ HISTORY */}
      {viewMode === 'history' && (
        <div className="p-6 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-purple-400" />
                <span>Quiz Assessment History</span>
              </h3>
              <p className="text-xs text-slate-400">
                Track past performance, accuracy trends, and review detailed solutions
              </p>
            </div>
            <button
              onClick={() => {
                setViewMode('create');
                setGeneratorError(null);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-600/30"
            >
              Generate New Quiz
            </button>
          </div>

          {history.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Award className="w-10 h-10 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-white">No quizzes taken yet</p>
              <p className="text-xs text-slate-400">
                Select a quiz from the library or create your first AI-generated assessment.
              </p>
              <button
                onClick={() => setViewMode('create')}
                className="px-4 py-2 rounded-xl bg-purple-600 text-white text-xs font-semibold"
              >
                Create Quiz
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((attempt) => (
                <div
                  key={attempt.id}
                  className="p-4 rounded-xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.06] hover:border-purple-500/30 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                        {attempt.courseCode}
                      </span>
                      <span className="text-xs font-bold text-white">{attempt.quizTitle}</span>
                      <span className="text-[10px] text-slate-500 font-medium">
                        • {attempt.completedAt}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                      <span>
                        Difficulty: <span className="text-purple-300 font-semibold">{attempt.difficulty}</span>
                      </span>
                      <span>
                        Time: <span className="text-slate-300">{formatQuizDuration(attempt.timeTakenSeconds)}</span>
                      </span>
                      <span>
                        Score: <span className="text-white font-bold">{attempt.score}/{attempt.totalQuestions}</span> ({attempt.accuracy}%)
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center">
                    <div className="text-right">
                      <span
                        className={`text-sm font-black ${
                          attempt.evaluation.passed ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {attempt.evaluation.letterGrade} ({attempt.accuracy}%)
                      </span>
                      <p className="text-[10px] text-slate-500">
                        {attempt.evaluation.passed ? 'Honors Mastery' : 'Review Needed'}
                      </p>
                    </div>

                    <button
                      onClick={() => handleReviewAttempt(attempt)}
                      className="px-3.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-white text-xs font-semibold border border-white/[0.06] transition-colors"
                    >
                      Review
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 5: QUIZ LIBRARY (DEFAULT) */}
      {viewMode === 'library' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
            {/* Search Box */}
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search quizzes by title or concept..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* Course Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {['all', ...Array.from(new Set([...subjects.map((s) => s.code), ...quizzes.map((q) => q.courseCode)]))].map((c) => (
                <button
                  key={c}
                  onClick={() => setSelectedCourseFilter(c)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    selectedCourseFilter === c
                      ? 'bg-purple-600 text-white'
                      : 'bg-white/[0.03] text-slate-400 hover:text-white border border-white/[0.05]'
                  }`}
                >
                  {c === 'all' ? 'All Subjects' : c}
                </button>
              ))}
            </div>
          </div>

          {/* Quizzes Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredQuizzes.map((quiz) => (
              <div
                key={quiz.id}
                className="p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] hover:border-purple-500/40 transition-all flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      {quiz.courseCode}
                    </span>
                    <span className="text-xs text-slate-400">
                      {quiz.estimatedMinutes} mins • {quiz.questions.length} questions
                    </span>
                  </div>

                  <h4 className="text-base font-bold text-white group-hover:text-purple-300 transition-colors mb-1.5">
                    {quiz.title}
                  </h4>

                  <p className="text-xs text-slate-400 leading-relaxed mb-4 line-clamp-2">
                    {quiz.description}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
                  <span className="text-xs font-semibold text-slate-400">
                    Difficulty:{' '}
                    <span
                      className={
                        quiz.difficulty === 'Easy'
                          ? 'text-emerald-300'
                          : quiz.difficulty === 'Medium'
                          ? 'text-purple-300'
                          : 'text-rose-300'
                      }
                    >
                      {quiz.difficulty}
                    </span>
                  </span>

                  <button
                    onClick={() => startQuiz(quiz)}
                    className="px-4 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-600/20 transition-all flex items-center gap-1.5 active:scale-95"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    <span>Start Quiz</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {filteredQuizzes.length === 0 && (
            <div className="p-12 text-center rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-3">
              <BookOpen className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-white">No quizzes match your filter</p>
              <p className="text-xs text-slate-400">
                Try a different search query or generate an AI quiz for this subject.
              </p>
              <button
                onClick={() => setViewMode('create')}
                className="px-4 py-2 rounded-xl bg-purple-600 text-white text-xs font-semibold"
              >
                Create Custom Quiz
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
