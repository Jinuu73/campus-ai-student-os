import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  User,
  Send,
  Sparkles,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  KeyRound,
  RotateCcw,
  WifiOff,
  Clock,
  ShieldAlert,
  Info,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { UserSubject } from '../../data/mockData';
import { NavItem } from '../layout/Sidebar';
import {
  subscribeTutorMessages,
  saveTutorMessageToFirestore,
  clearTutorMessagesInFirestore,
  logUserActivityToFirestore,
} from '../../lib/firestoreService';

interface ChatMessage {
  id: string;
  sender: 'user' | 'tutor';
  text: string;
  timestamp: string;
  source?: string;
  isError?: boolean;
  errorCode?: string;
  errorTitle?: string;
  canRetry?: boolean;
  retryQuery?: string;
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome-msg',
  sender: 'tutor',
  text: `Hello! I'm your **Campus AI Tutor**, powered by Google Gemini. I'm here to help you grasp difficult concepts, understand homework, and prepare for exams.

You can ask me questions in **English, Hindi, or Hinglish**. Try selecting a subject above or clicking one of the suggested prompts below!`,
  timestamp: 'Just now',
  source: 'campus-ai-tutor',
};

interface AITutorViewProps {
  subjects?: UserSubject[];
  onNavigate?: (tab: NavItem) => void;
}

export const AITutorView: React.FC<AITutorViewProps> = ({
  subjects: userSubjects = [],
}) => {
  const { user, getIdToken } = useAuth();
  const subjectOptions = userSubjects.length > 0
    ? [...userSubjects.map((s) => `${s.name} (${s.code})`), 'General Academics']
    : ['General Academics'];
  const [selectedSubject, setSelectedSubject] = useState(subjectOptions[0]);
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lastFailedQuery, setLastFailedQuery] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isGeminiReady, setIsGeminiReady] = useState<boolean | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!subjectOptions.includes(selectedSubject)) {
      setSelectedSubject(subjectOptions[0]);
    }
  }, [userSubjects]);

  const activeSubjectLabel = selectedSubject === 'General Academics'
    ? (userSubjects[0]?.name || 'this topic')
    : selectedSubject.replace(/\s*\([^)]*\)\s*$/, '');

  const promptStarters = [
    {
      title: 'Hello',
      subject: selectedSubject,
      query: 'Hello',
    },
    {
      title: 'Explain key concepts',
      subject: selectedSubject,
      query: `Explain the foundational concepts of ${activeSubjectLabel} in simple terms.`,
    },
    {
      title: 'Practice question',
      subject: selectedSubject,
      query: `Give me a practice exam question for ${activeSubjectLabel} and walk me through the answer.`,
    },
    {
      title: 'Mujhe aasan bhasha me samjhao',
      subject: selectedSubject,
      query: `Mujhe ${activeSubjectLabel} ka ek important topic aasan examples ke saath samjhao.`,
    },
  ];

  // Check backend Gemini status on mount
  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        setIsGeminiReady(Boolean(data.aiConfigured));
      })
      .catch(() => {
        setIsGeminiReady(false);
      });
  }, []);

  // Subscribe to user-isolated Firestore chat history
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeTutorMessages(
      user.uid,
      (persisted) => {
        if (persisted.length === 0) {
          setMessages([WELCOME_MESSAGE]);
        } else {
          setMessages([WELCOME_MESSAGE, ...persisted]);
        }
      },
      (err) => {
        console.error('Failed to sync AI Tutor messages:', err);
      }
    );
    return () => unsubscribe();
  }, [user]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const handleSend = async (textToSend?: string) => {
    const rawText = textToSend !== undefined ? textToSend : inputText;
    const text = rawText.trim();
    if (!text || isLoading) return;

    const userMessageId = `user-${Date.now()}`;
    const newMsg: ChatMessage = {
      id: userMessageId,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, newMsg]);
    setInputText('');
    setIsLoading(true);

    // Persist user message to Firestore
    if (user) {
      saveTutorMessageToFirestore(user.uid, {
        id: userMessageId,
        sender: 'user',
        text,
        subject: selectedSubject,
        timestamp: newMsg.timestamp,
      }).catch((e) => console.error('Failed to save user tutor message:', e));
    }

    try {
      // Build conversation history (excluding welcome message and previous error cards)
      const historyPayload = messages
        .filter((m) => m.id !== 'welcome-msg' && !m.isError)
        .slice(-10)
        .map((m) => ({
          role: m.sender === 'user' ? ('user' as const) : ('model' as const),
          text: m.text,
        }));

      const token = await getIdToken();
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: text,
          subject: selectedSubject,
          history: historyPayload,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        // Specific structured error returned by the server
        const errorCode = data.code || `HTTP_${res.status}`;
        const errorTitle = data.error || 'Request Failed';
        const errorMessage =
          data.message || `The server returned an error (status ${res.status}).`;

        setLastFailedQuery(text);

        const errorMsg: ChatMessage = {
          id: `error-${Date.now()}`,
          sender: 'tutor',
          text: errorMessage,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isError: true,
          errorCode,
          errorTitle,
          canRetry: true,
          retryQuery: text,
          source: 'gemini-error',
        };

        setMessages((prev) => [...prev, errorMsg]);
        if (errorCode === 'MISSING_API_KEY') {
          setIsGeminiReady(false);
        }
        return;
      }

      // Success — live Gemini response
      setIsGeminiReady(true);
      setLastFailedQuery(null);

      const tutorReplyId = `tutor-${Date.now()}`;
      const tutorReply: ChatMessage = {
        id: tutorReplyId,
        sender: 'tutor',
        text: data.reply || 'Here is the response for your query.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        source: data.source || 'gemini-4-hydrogen',
      };

      setMessages((prev) => [...prev, tutorReply]);

      if (user) {
        await saveTutorMessageToFirestore(user.uid, {
          id: tutorReplyId,
          sender: 'tutor',
          text: tutorReply.text,
          subject: selectedSubject,
          timestamp: tutorReply.timestamp,
          source: tutorReply.source,
        }).catch((e) => console.error('Failed to save tutor reply:', e));

        await logUserActivityToFirestore(user.uid, {
          type: 'tutor',
          title: 'AI Tutor Session',
          description: text.slice(0, 120),
          courseCode: selectedSubject.match(/\(([^)]+)\)/)?.[1] || 'AI',
          timestamp: 'Just now',
        }).catch(() => {});
      }
    } catch (err: any) {
      console.error('Chat request failed:', err);
      setLastFailedQuery(text);

      const networkErrorMsg: ChatMessage = {
        id: `error-${Date.now()}`,
        sender: 'tutor',
        text: err?.message || 'Unable to reach the Campus AI server. Please verify your connection and try again.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isError: true,
        errorCode: 'NETWORK_ERROR',
        errorTitle: 'Connection Error',
        canRetry: true,
        retryQuery: text,
        source: 'client-network',
      };

      setMessages((prev) => [...prev, networkErrorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleClearChat = async () => {
    setMessages([
      {
        id: 'welcome-msg',
        sender: 'tutor',
        text: `Chat reset. Selected subject: **${selectedSubject}**. What would you like to study today?`,
        timestamp: 'Just now',
        source: 'campus-ai-tutor',
      },
    ]);
    setLastFailedQuery(null);
    if (user) {
      await clearTutorMessagesInFirestore(user.uid).catch((e) =>
        console.error('Failed to clear Firestore tutor messages:', e)
      );
    }
  };

  // Helper to format basic markdown-like headers, bold text, code, and bullet points
  const formatMessageText = (content: string) => {
    return content.split('\n').map((line, idx) => {
      const renderInlineFormatted = (text: string) => {
        const parts = text.split(/(\*\*.*?\*\*|`.*?`)/g);
        return parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={pIdx} className="text-white font-semibold">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('`') && part.endsWith('`')) {
            return (
              <code
                key={pIdx}
                className="px-1.5 py-0.5 rounded bg-white/[0.08] text-purple-200 font-mono text-[11px]"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return part;
        });
      };

      if (line.startsWith('### ')) {
        return (
          <h4 key={idx} className="text-base font-bold text-purple-300 mt-3 mb-1.5">
            {renderInlineFormatted(line.replace('### ', ''))}
          </h4>
        );
      }
      if (line.startsWith('#### ')) {
        return (
          <h5 key={idx} className="text-sm font-semibold text-slate-200 mt-2 mb-1">
            {renderInlineFormatted(line.replace('#### ', ''))}
          </h5>
        );
      }
      if (line.startsWith('- ') || line.startsWith('* ')) {
        return (
          <li key={idx} className="ml-4 list-disc text-slate-300 text-xs sm:text-sm my-0.5">
            {renderInlineFormatted(line.replace(/^[-*]\s+/, ''))}
          </li>
        );
      }
      if (line.match(/^\d+\.\s/)) {
        return (
          <p key={idx} className="text-xs sm:text-sm text-slate-300 my-1 font-medium">
            {renderInlineFormatted(line)}
          </p>
        );
      }
      if (line.trim() === '') {
        return <div key={idx} className="h-2" />;
      }
      return (
        <p key={idx} className="text-xs sm:text-sm text-slate-300 leading-relaxed my-1">
          {renderInlineFormatted(line)}
        </p>
      );
    });
  };

  const getErrorIcon = (code?: string) => {
    switch (code) {
      case 'MISSING_API_KEY':
        return <KeyRound className="w-5 h-5 text-amber-400 shrink-0" />;
      case 'AUTH_ERROR':
        return <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />;
      case 'RATE_LIMIT':
        return <Clock className="w-5 h-5 text-amber-400 shrink-0" />;
      case 'NETWORK_ERROR':
        return <WifiOff className="w-5 h-5 text-rose-400 shrink-0" />;
      default:
        return <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />;
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-300 h-[calc(100vh-140px)] min-h-[550px] flex flex-col">
      {/* Top Bar for Tutor */}
      <div className="p-4 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-purple-600/20 text-purple-400 border border-purple-500/30">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white tracking-tight">AI Academic Tutor</h2>
              {isGeminiReady === true ? (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Gemini Active
                </span>
              ) : isGeminiReady === false ? (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                  <KeyRound className="w-3 h-3" />
                  API Key Needed
                </span>
              ) : (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-300 border border-slate-500/30">
                  Checking...
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Personalized concept explanations, code debugging & exam prep powered by Google Gemini
            </p>
          </div>
        </div>

        {/* Subject Dropdown & Actions */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400 hidden sm:inline">Subject:</span>
          <select
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-[#0F1424] border border-white/[0.1] text-xs font-medium text-purple-300 focus:outline-none focus:border-purple-500"
          >
            {subjectOptions.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>

          <button
            onClick={handleClearChat}
            title="Reset conversation"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.05] border border-white/[0.06] transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* API Key Configuration Callout Banner (if key not configured) */}
      {isGeminiReady === false && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 backdrop-blur-md flex items-start gap-3 shrink-0">
          <KeyRound className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-300 flex-1 leading-relaxed">
            <span className="font-semibold text-amber-300">Live Gemini API setup: </span>
            To generate live AI responses, configure{' '}
            <code className="px-1.5 py-0.5 rounded bg-black/40 text-amber-200 font-mono text-[11px] border border-amber-500/30">
              GEMINI_API_KEY
            </code>{' '}
            through{' '}
            <strong className="text-white">Google AI Studio Settings &gt; Secrets</strong>.
            Never paste your key in chat or source code.
          </div>
        </div>
      )}

      {/* Suggested Starter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 shrink-0">
        <span className="text-[11px] text-slate-500 shrink-0 flex items-center gap-1 font-medium">
          <Sparkles className="w-3 h-3 text-purple-400" /> Prompts:
        </span>
        {promptStarters.map((starter, i) => (
          <button
            key={i}
            onClick={() => {
              setSelectedSubject(starter.subject);
              handleSend(starter.query);
            }}
            disabled={isLoading}
            className="px-3 py-1.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] hover:border-purple-500/30 text-xs text-slate-300 hover:text-white shrink-0 transition-all flex items-center gap-1.5 disabled:opacity-40"
          >
            <span>{starter.title}</span>
          </button>
        ))}
      </div>

      {/* Messages Thread */}
      <div className="flex-1 p-4 sm:p-6 rounded-2xl bg-white/[0.02] backdrop-blur-xl border border-white/[0.06] overflow-y-auto space-y-4">
        {messages.map((msg) => {
          const isTutor = msg.sender === 'tutor';
          const isErrorMsg = Boolean(msg.isError);

          return (
            <div
              key={msg.id}
              className={`flex gap-3 max-w-3xl ${isTutor ? 'mr-auto' : 'ml-auto flex-row-reverse'}`}
            >
              {/* Avatar */}
              <div
                className={`flex items-center justify-center w-8 h-8 rounded-xl shrink-0 mt-0.5 ${
                  isErrorMsg
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    : isTutor
                    ? 'bg-purple-600/20 text-purple-300 border border-purple-500/30'
                    : 'bg-indigo-600/30 text-indigo-200 border border-indigo-500/40'
                }`}
              >
                {isErrorMsg ? (
                  getErrorIcon(msg.errorCode)
                ) : isTutor ? (
                  <Bot className="w-4 h-4" />
                ) : (
                  <User className="w-4 h-4" />
                )}
              </div>

              {/* Message Bubble */}
              <div
                className={`flex-1 rounded-2xl p-4 border transition-all relative group ${
                  isErrorMsg
                    ? msg.errorCode === 'MISSING_API_KEY'
                      ? 'bg-amber-950/20 border-amber-500/30 text-amber-100 shadow-lg shadow-black/20'
                      : 'bg-rose-950/20 border-rose-500/30 text-rose-100 shadow-lg shadow-black/20'
                    : isTutor
                    ? 'bg-[#0E1324] border-white/[0.08] shadow-lg shadow-black/20 text-slate-200'
                    : 'bg-purple-600/20 border-purple-500/30 text-white'
                }`}
              >
                {/* Header */}
                <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-white/[0.05]">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white">
                      {isErrorMsg
                        ? msg.errorTitle || 'Tutor Error'
                        : isTutor
                        ? 'Campus AI Tutor'
                        : 'You'}
                    </span>
                    {msg.source && !isErrorMsg && (
                      <span className="text-[10px] font-mono text-purple-400 bg-purple-500/10 px-1.5 py-0.2 rounded border border-purple-500/20">
                        {msg.source}
                      </span>
                    )}
                    {msg.errorCode && (
                      <span className="text-[10px] font-mono text-amber-400 bg-amber-500/10 px-1.5 py-0.2 rounded border border-amber-500/20">
                        {msg.errorCode}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-500">{msg.timestamp}</span>
                    {isTutor && !isErrorMsg && (
                      <button
                        onClick={() => handleCopy(msg.id, msg.text)}
                        title="Copy to clipboard"
                        className="text-slate-500 hover:text-white p-1 rounded transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Formatted Text or Error Block */}
                {isErrorMsg ? (
                  <div className="space-y-3">
                    <p className="text-xs sm:text-sm leading-relaxed text-slate-200">
                      {msg.text}
                    </p>

                    {/* Step-by-step guidance for missing API key */}
                    {msg.errorCode === 'MISSING_API_KEY' && (
                      <div className="p-3 rounded-xl bg-black/30 border border-amber-500/20 text-xs text-slate-300 space-y-1.5">
                        <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                          <Info className="w-3.5 h-3.5" />
                          <span>How to configure your API key:</span>
                        </div>
                        <ol className="list-decimal ml-4 space-y-1 text-slate-300">
                          <li>Open Google AI Studio.</li>
                          <li>Navigate to <strong className="text-white">Settings &gt; Secrets</strong>.</li>
                          <li>Create a secret named <code className="px-1 py-0.5 rounded bg-white/10 text-amber-200 font-mono text-[11px]">GEMINI_API_KEY</code> with your API key.</li>
                          <li>Return here and click the <strong className="text-white">Retry Question</strong> button below.</li>
                        </ol>
                        <p className="text-[11px] text-slate-400 italic pt-1">
                          Note: Never share or paste your key into chat messages or code files.
                        </p>
                      </div>
                    )}

                    {/* Retry Button */}
                    {msg.canRetry && msg.retryQuery && (
                      <div className="pt-1">
                        <button
                          onClick={() => handleSend(msg.retryQuery)}
                          disabled={isLoading}
                          className="px-3.5 py-1.5 rounded-xl bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/40 text-purple-200 hover:text-white text-xs font-medium flex items-center gap-2 transition-all disabled:opacity-40"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Retry Question</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="prose prose-invert max-w-none text-xs sm:text-sm">
                    {formatMessageText(msg.text)}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Loading Indicator */}
        {isLoading && (
          <div className="flex gap-3 max-w-md mr-auto">
            <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-purple-600/20 text-purple-300 border border-purple-500/30 shrink-0">
              <Bot className="w-4 h-4 animate-pulse" />
            </div>
            <div className="p-4 rounded-2xl bg-[#0E1324] border border-white/[0.08] flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-purple-400 animate-bounce" />
                <span className="w-2 h-2 rounded-full bg-purple-400 animate-bounce [animation-delay:0.2s]" />
                <span className="w-2 h-2 rounded-full bg-purple-400 animate-bounce [animation-delay:0.4s]" />
              </div>
              <span className="text-xs text-slate-400 font-medium">
                Calling Google Gemini...
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Form */}
      <div className="p-2 sm:p-3 rounded-2xl bg-[#0E1324] border border-white/[0.08] shadow-xl shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={`Ask Gemini about ${selectedSubject}...`}
            disabled={isLoading}
            className="flex-1 px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] text-white text-xs sm:text-sm placeholder:text-slate-500 focus:outline-none focus:border-purple-500/50"
          />

          <button
            type="submit"
            disabled={!inputText.trim() || isLoading}
            aria-label="Send question"
            className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 disabled:hover:bg-purple-600 text-white font-medium text-xs sm:text-sm flex items-center gap-2 shadow-lg shadow-purple-600/30 transition-all active:scale-95"
          >
            <span>Ask</span>
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
