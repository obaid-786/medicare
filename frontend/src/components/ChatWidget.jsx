import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, MessageCircle, Send, UserRound, Video, X } from 'lucide-react';
import { callRoomId, wsUrl } from '../lib/api';
import { useReconnectingWebSocket } from '../lib/useReconnectingWebSocket';
import { cn, formatTime } from '../lib/utils';
import ConnectionNotice from './ConnectionNotice';
import { useToast } from './Toast';
import { StatusDot } from './ui';
import VideoCall from './VideoCall';

const GREETING = {
  id: 0,
  role: 'assistant',
  text: 'Hi! I am your MediCare assistant. Describe your symptoms or ask about lab tests. This is a demo, not medical advice.',
  ts: new Date().toISOString(),
};
const QUICK_REPLIES = [
  'I have a cough and a sore throat',
  'What does an HbA1c test measure?',
  'I want to talk to a human',
];

export default function ChatWidget({ patientId, patientName }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [tipVisible, setTipVisible] = useState(false);
  const [tipDismissed, setTipDismissed] = useState(false);
  const [messages, setMessages] = useState([GREETING]);
  const [typing, setTyping] = useState(false);
  const [input, setInput] = useState('');
  const [calling, setCalling] = useState(false);
  const idRef = useRef(1);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  const addMessage = useCallback((message) => {
    idRef.current += 1;
    setMessages((current) => [...current, { id: idRef.current, ts: new Date().toISOString(), ...message }]);
  }, []);

  const handleSocketMessage = useCallback(
    (data) => {
      if (data.type === 'typing') {
        setTyping(true);
      } else if (data.type === 'assistant_message') {
        setTyping(false);
        addMessage({ role: 'assistant', text: data.text, handoff: Boolean(data.handoff) });
      } else if (data.type === 'handoff_notice') {
        addMessage({ role: 'notice', text: data.text });
      }
    },
    [addMessage],
  );

  const { status, attempts, closeCode, send } = useReconnectingWebSocket({
    url: wsUrl(`/ws/chat/${encodeURIComponent(patientId)}`, 'patient'),
    enabled: hasOpened && Boolean(patientId),
    onMessage: handleSocketMessage,
  });

  // Show the "Need help? Use me!" popup shortly after load, until dismissed or the chat is opened.
  useEffect(() => {
    if (tipDismissed || open) {
      setTipVisible(false);
      return undefined;
    }
    const timer = setTimeout(() => setTipVisible(true), 1500);
    return () => clearTimeout(timer);
  }, [tipDismissed, open]);

  // A dropped connection can never deliver the pending reply, so clear the typing indicator.
  useEffect(() => {
    if (status !== 'open') setTyping(false);
  }, [status]);

  useEffect(() => {
    if (open && endRef.current) endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, typing, open]);

  useEffect(() => {
    if (open && inputRef.current) inputRef.current.focus();
  }, [open]);

  const toggleOpen = () => {
    setOpen((current) => !current);
    setHasOpened(true);
  };

  const submit = (text) => {
    const value = text.trim();
    if (!value || typing) return;
    if (status !== 'open' || !send({ type: 'user_message', text: value })) {
      toast.error('Not connected yet. Please wait a moment and try again.');
      return;
    }
    addMessage({ role: 'user', text: value });
    setInput('');
  };

  const connected = status === 'open';

  return (
    <>
      <div className="fixed bottom-4 right-4 z-30 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
        {open && (
          <section
            aria-label="Chat assistant"
            className="chat-panel flex h-[32rem] max-h-[75vh] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:w-96"
          >
            <header className="flex items-center gap-3 bg-gradient-to-r from-teal-600 to-teal-700 px-4 py-3 text-white">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
                <Bot className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-semibold">MediCare Assistant</h2>
                <StatusDot status={status} className="text-teal-50" />
              </div>
              <button
                type="button"
                onClick={() => setCalling(true)}
                aria-label="Start video call"
                className="rounded-lg p-2 hover:bg-white/15"
              >
                <Video className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={toggleOpen}
                aria-label="Close chat"
                className="rounded-lg p-2 hover:bg-white/15"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>

            <ConnectionNotice status={status} attempts={attempts} closeCode={closeCode} />

            <div role="log" aria-live="polite" aria-relevant="additions" className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
              {messages.map((m) =>
                m.role === 'notice' ? (
                  <div key={m.id} className="chat-msg flex justify-center">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs text-amber-900">
                      <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                      {m.text}
                    </span>
                  </div>
                ) : (
                  <div key={m.id} className={cn('chat-msg flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                    <div className="max-w-[85%]">
                      <div
                        className={cn(
                          'whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm shadow-sm',
                          m.role === 'user'
                            ? 'rounded-br-sm bg-teal-600 text-white'
                            : m.handoff
                              ? 'rounded-bl-sm border border-amber-300 bg-amber-50 text-slate-800'
                              : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800',
                        )}
                      >
                        {m.text}
                        {m.handoff && <p className="mt-1.5 text-xs font-medium text-amber-800">Care team notified</p>}
                      </div>
                      <p className={cn('mt-0.5 px-1 text-[11px] text-slate-400', m.role === 'user' && 'text-right')}>
                        {formatTime(m.ts)}
                      </p>
                    </div>
                  </div>
                ),
              )}

              {messages.length === 1 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {QUICK_REPLIES.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      disabled={!connected}
                      onClick={() => submit(reply)}
                      className="rounded-full border border-teal-300 bg-white px-3 py-1 text-xs text-teal-800 hover:bg-teal-50 disabled:opacity-50"
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              )}

              {typing && (
                <div className="chat-msg flex justify-start" role="status" aria-label="Assistant is typing">
                  <div className="rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-4 py-3 shadow-sm">
                    <span className="chat-typing" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                submit(input);
              }}
              className="flex items-center gap-2 border-t border-slate-200 bg-white p-3"
            >
              <input
                ref={inputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                maxLength={2000}
                disabled={!connected}
                aria-label="Type your message"
                placeholder={connected ? `Message as ${patientName || 'patient'}…` : 'Waiting for connection…'}
                className="input"
              />
              <button
                type="submit"
                disabled={!connected || typing || !input.trim()}
                aria-label="Send message"
                className="btn-primary h-9 w-9 shrink-0 !p-0"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </section>
        )}

        {!open && tipVisible && (
          <div className="chat-tip" role="status">
            <span>Need help? Use me!</span>
            <button
              type="button"
              onClick={() => setTipDismissed(true)}
              aria-label="Dismiss tip"
              className="rounded p-0.5 text-teal-700 hover:bg-teal-50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <button
          type="button"
          className="chat-fab"
          onClick={toggleOpen}
          aria-expanded={open}
          aria-label={open ? 'Close chat assistant' : 'Open chat assistant'}
        >
          {open ? <X className="h-6 w-6" aria-hidden="true" /> : <MessageCircle className="h-6 w-6" aria-hidden="true" />}
        </button>
      </div>

      {calling && (
        <VideoCall roomId={callRoomId(patientId)} role="patient" peerLabel="your care team" onClose={() => setCalling(false)} />
      )}
    </>
  );
}