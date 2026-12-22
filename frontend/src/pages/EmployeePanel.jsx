import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCheck, Headset, Inbox, Volume2, VolumeX } from 'lucide-react';
import { wsUrl } from '../lib/api';
import { useReconnectingWebSocket } from '../lib/useReconnectingWebSocket';
import { cn, formatDateTime, formatTime, parseTs } from '../lib/utils';
import ConnectionNotice from '../components/ConnectionNotice';
import { EmptyState, PageHeader, StatusDot } from '../components/ui';

const FRESH_MS = 30000; // only beep for requests that just happened, not replayed history

function playBeep(audioContext) {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const now = audioContext.currentTime;
  oscillator.type = 'sine';
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.25, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.45);
}

export default function EmployeePanel() {
  const [requests, setRequests] = useState([]);
  const [selectedKey, setSelectedKey] = useState(null);
  const [soundOn, setSoundOn] = useState(false);
  const soundRef = useRef(false);
  const audioRef = useRef(null);
  const seenRef = useRef(new Set());
  soundRef.current = soundOn;

  const onMessage = useCallback((data) => {
    if (data.type !== 'handoff_request') return;
    const key = `${data.patient_id}|${data.ts}`;
    if (seenRef.current.has(key)) return; // the server replays recent requests after every reconnect
    seenRef.current.add(key);
    setRequests((current) => [{ ...data, key, read: false, handled: false }, ...current]);
    const created = parseTs(data.ts);
    const fresh = created && Date.now() - created.getTime() < FRESH_MS;
    if (soundRef.current && fresh && audioRef.current) playBeep(audioRef.current);
  }, []);

  const { status, attempts, closeCode } = useReconnectingWebSocket({
    url: wsUrl('/ws/employee', 'employee'),
    onMessage,
  });

  const toggleSound = async () => {
    if (soundOn) {
      setSoundOn(false);
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      if (!audioRef.current) audioRef.current = new Ctx();
      await audioRef.current.resume(); // must happen inside a user gesture
      playBeep(audioRef.current);
    }
    setSoundOn(true);
  };

  useEffect(
    () => () => {
      if (audioRef.current) audioRef.current.close();
    },
    [],
  );

  const select = (key) => {
    setSelectedKey(key);
    setRequests((current) => current.map((r) => (r.key === key ? { ...r, read: true } : r)));
  };
  const markHandled = (key) => setRequests((current) => current.map((r) => (r.key === key ? { ...r, handled: true } : r)));
  const clearHandled = () => {
    setRequests((current) => current.filter((r) => !r.handled));
    setSelectedKey(null);
  };

  const selected = requests.find((r) => r.key === selectedKey) || null;
  const pending = requests.filter((r) => !r.handled).length;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Headset}
        title="Employee panel"
        subtitle="Live chatbot handoff requests"
        actions={
          <>
            <span className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <StatusDot status={status} />
            </span>
            <button type="button" className="btn-secondary" onClick={toggleSound} aria-pressed={soundOn}>
              {soundOn ? <Volume2 className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
              Sound {soundOn ? 'on' : 'off'}
            </button>
            <button type="button" className="btn-secondary" onClick={clearHandled} disabled={!requests.some((r) => r.handled)}>
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              Clear handled
            </button>
          </>
        }
      />

      <div className="overflow-hidden rounded-xl">
        <ConnectionNotice status={status} attempts={attempts} closeCode={closeCode} className="rounded-xl border" />
      </div>

      {requests.length === 0 ? (
        <EmptyState icon={Inbox} title="No handoff requests yet">
          When the chatbot escalates (for example a patient types "I want to talk to a human" or mentions chest pain), the request
          appears here instantly with the full transcript.
        </EmptyState>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
          <section aria-labelledby="requests-heading" className="card !p-0">
            <h2 id="requests-heading" className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">
              Requests <span className="font-normal text-slate-500">({pending} pending)</span>
            </h2>
            <ul className="max-h-[32rem] divide-y divide-slate-100 overflow-y-auto">
              {requests.map((request) => (
                <li key={request.key}>
                  <button
                    type="button"
                    onClick={() => select(request.key)}
                    aria-current={request.key === selectedKey}
                    className={cn(
                      'flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50',
                      request.key === selectedKey && 'bg-teal-50',
                      request.handled && 'opacity-60',
                    )}
                  >
                    <span
                      className={cn('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', request.read ? 'bg-slate-300' : 'bg-red-500')}
                      aria-label={request.read ? 'Read' : 'Unread'}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-900">{request.patient_name}</span>
                      <span className="block truncate text-xs text-slate-500">{request.reason}</span>
                      <span className="block text-xs text-slate-400">{formatDateTime(request.ts)}</span>
                    </span>
                    {request.handled && <span className="text-xs text-emerald-700">Handled</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="transcript-heading" className="card min-w-0">
            {selected ? (
              <>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 id="transcript-heading" className="text-lg font-semibold text-slate-900">
                      {selected.patient_name}
                    </h2>
                    <p className="text-xs text-slate-500">Patient ID {selected.patient_id}</p>
                    <p className="mt-1 text-sm text-amber-800">Reason: {selected.reason}</p>
                  </div>
                  <button type="button" className="btn-primary" onClick={() => markHandled(selected.key)} disabled={selected.handled}>
                    <CheckCheck className="h-4 w-4" aria-hidden="true" />
                    {selected.handled ? 'Handled' : 'Mark handled'}
                  </button>
                </div>
                <ol aria-label="Chat transcript" className="max-h-[28rem] space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-4">
                  {selected.transcript.map((line, index) => (
                    <li key={`${line.ts}-${index}`} className={cn('flex', line.role === 'user' ? 'justify-start' : 'justify-end')}>
                      <div
                        className={cn(
                          'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm shadow-sm',
                          line.role === 'user' ? 'rounded-bl-sm border border-slate-200 bg-white' : 'rounded-br-sm bg-teal-600 text-white',
                        )}
                      >
                        <p className={cn('mb-0.5 text-[11px] font-semibold uppercase', line.role === 'user' ? 'text-slate-400' : 'text-teal-100')}>
                          {line.role === 'user' ? 'Patient' : 'Assistant'} - {formatTime(line.ts)}
                        </p>
                        {line.text}
                      </div>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <EmptyState icon={Headset} title="Select a request">
                Choose a handoff request on the left to read the transcript.
              </EmptyState>
            )}
          </section>
        </div>
      )}
    </div>
  );
}