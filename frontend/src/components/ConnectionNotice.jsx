import { useEffect, useState } from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import { cn } from '../lib/utils';

/** Shown while a WebSocket is (re)connecting. Free backends sleep after ~15 min idle. */
export default function ConnectionNotice({ status, attempts = 0, closeCode = null, className }) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (status !== 'connecting') {
      setSlow(false);
      return undefined;
    }
    const timer = setTimeout(() => setSlow(true), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  if (status === 'reconnecting' || (status === 'connecting' && slow)) {
    return (
      <div
        role="status"
        className={cn('flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900', className)}
      >
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
        <span>
          Waking up server… ~1 min{attempts > 1 ? ` (retry ${attempts})` : ''}. Free hosting sleeps when idle; reconnecting
          automatically.
        </span>
      </div>
    );
  }

  if (status === 'closed' && closeCode) {
    return (
      <div
        role="alert"
        className={cn('flex items-start gap-2 border-b border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800', className)}
      >
        <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {closeCode === 4404
            ? 'Patient not found. Register a patient first, then try again.'
            : 'The server closed this connection.'}
        </span>
      </div>
    );
  }
  return null;
}