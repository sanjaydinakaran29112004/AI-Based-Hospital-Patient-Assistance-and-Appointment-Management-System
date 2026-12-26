import { useState, useEffect, useRef } from 'react';
import { Send, Bot, User as UserIcon, AlertTriangle } from 'lucide-react';
import api from '../services/api';

const QUICK_PROMPTS = [
  'What are the hospital working hours?',
  'List all hospital branches',
  'Which doctors are available today?',
  'How does queue token generation work?',
  'Where can I view my invoices?',
];

function getVisitorSessionId(): string {
  const key = 'medcare_ai_session_id';
  let sid = sessionStorage.getItem(key);
  if (!sid || sid.length < 16) {
    sid = typeof crypto !== 'undefined' && crypto.randomUUID
      ? `vis-${crypto.randomUUID()}`
      : `vis-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
    sessionStorage.setItem(key, sid);
  }
  return sid;
}

export default function ChatWidget() {
  const [messages, setMessages] = useState<any[]>([
    {
      sender: 'bot',
      text: 'Hello! I am the MedCare Enterprise AI Assistant. Ask me about branches, working hours, departments, doctor availability, queue tokens, billing, or appointment guidance.',
      intent: 'greeting',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(true);
  const [sessionId] = useState<string>(() => getVisitorSessionId());
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.get('/ai/health').then((res) => setAiAvailable(res.data.available)).catch(() => setAiAvailable(false));
    api.get('/ai/history', { params: { sessionId } }).then((res) => {
      const hist = res.data.data || [];
      if (hist.length > 0) {
        const mapped = hist.flatMap((h: any) => [
          { sender: 'user', text: h.userMessage },
          { sender: 'bot', text: h.botResponse, intent: h.predictedIntent, confidence: h.confidence, modelVersion: h.modelVersion },
        ]);
        setMessages((prev) => [prev[0], ...mapped]);
      }
    }).catch(() => {});
  }, [sessionId]);

  useEffect(() => {
    if (messages.length > 1) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages]);

  const sendMessage = async (preset?: string) => {
    const trimmed = (preset ?? input).trim();
    if (!trimmed || sending) return;
    setMessages((prev) => [...prev, { sender: 'user', text: trimmed }]);
    if (!preset) setInput('');
    setSending(true);

    try {
      const res = await api.post('/ai/chat', { message: trimmed, sessionId });
      const d = res.data.data;
      setAiAvailable(d.aiServiceAvailable);
      setMessages((prev) => [
        ...prev,
        { sender: 'bot', text: d.botResponse, intent: d.intent, confidence: d.confidence, modelVersion: d.modelVersion },
      ]);
    } catch {
      setMessages((prev) => [...prev, { sender: 'bot', text: 'Assistant unavailable. Please use the navigation menu.', intent: 'error' }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mc-glass-surface rounded-xl border flex flex-col h-[560px]">
      <div className="px-5 py-4 border-b border-white/20 flex items-center justify-between bg-[#0F766E]/92 backdrop-blur-md text-white rounded-t-xl">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-semibold text-sm">MedCare AI Administrative Assistant</h3>
            <p className="text-xs text-teal-100">NLP Intent + Semantic Knowledge Retrieval • Non-Clinical Only</p>
          </div>
        </div>
        <span className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium ${aiAvailable ? 'bg-emerald-500/20 text-emerald-100' : 'bg-amber-500/25 text-amber-100'}`}>
          {aiAvailable && <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 mc-live-dot" />}
          {aiAvailable ? 'AI Online' : 'Fallback Mode'}
        </span>
      </div>

      {!aiAvailable && (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-xs text-amber-800">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Python AI service is currently offline. All appointment, queue, and billing workflows remain operational.</span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#F8FAFC]/40">
        {messages.map((m, idx) => (
          <div key={idx} className={`mc-card-enter flex gap-3 ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
            {m.sender === 'bot' && (
              <div className="w-8 h-8 rounded-full bg-[#0F766E] text-white flex items-center justify-center shrink-0 shadow-sm">
                <Bot className="w-4 h-4" />
              </div>
            )}
            <div className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm ${m.sender === 'user' ? 'bg-[#0F766E]/92 backdrop-blur-sm border border-white/25 text-white rounded-br-none shadow-sm' : 'mc-glass-bubble text-slate-800 rounded-bl-none'}`}>
              <p>{m.text}</p>
              {m.sender === 'bot' && m.intent && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Intent: {m.intent} {typeof m.confidence === 'number' ? `(${Math.round(m.confidence * 100)}%)` : ''}
                </p>
              )}
            </div>
            {m.sender === 'user' && (
              <div className="w-8 h-8 rounded-full bg-[#0F172A] text-white flex items-center justify-center shrink-0 shadow-sm">
                <UserIcon className="w-4 h-4" />
              </div>
            )}
          </div>
        ))}
        {sending && (
          <div className="mc-card-enter flex gap-3 justify-start" aria-label="AI Assistant is thinking">
            <div className="w-8 h-8 rounded-full bg-[#0F766E] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Bot className="w-4 h-4" />
            </div>
            <div className="mc-glass-bubble rounded-2xl rounded-bl-none px-4 py-3 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#0F766E] mc-typing-dot" />
              <span className="w-2 h-2 rounded-full bg-[#0F766E] mc-typing-dot" />
              <span className="w-2 h-2 rounded-full bg-[#0F766E] mc-typing-dot" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="px-4 py-2 border-t border-white/60 bg-white/45 backdrop-blur-md flex gap-2 overflow-x-auto">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => sendMessage(q)}
            className="mc-glass-control text-xs whitespace-nowrap px-3 py-1.5 rounded-full hover:text-[#0F766E] text-slate-700"
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="p-3 border-t border-white/60 bg-white/55 backdrop-blur-md rounded-b-xl flex gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about branches, hours, doctors, queue, or invoices..."
          className="flex-1 px-4 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white rounded-lg text-sm font-medium flex items-center gap-2"
        >
          <Send className="w-4 h-4" /> Send
        </button>
      </form>
    </div>
  );
}
