import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../lib/utils';

const SIZES = { md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-3xl' };
const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Accessible dialog (centered) or drawer (side="right").
 * `suspended` hides it without unmounting, so child state survives (e.g. during a video call).
 */
export default function Modal({ open, onClose, title, children, size = 'md', side = 'center', suspended = false }) {
  const titleId = useId();
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const active = open && !suspended;

  useEffect(() => {
    if (!active) return undefined;
    const previous = document.activeElement;
    const panel = panelRef.current;
    if (panel) panel.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const items = Array.from(panel.querySelectorAll(FOCUSABLE));
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previous && previous.focus) previous.focus();
    };
  }, [active]);

  if (!open) return null;
  const drawer = side === 'right';

  return (
    <div
      className={cn('fixed inset-0 z-40 flex', drawer ? 'justify-end' : 'items-center justify-center p-4')}
      style={suspended ? { display: 'none' } : undefined}
    >
      <div className="absolute inset-0 animate-fade-in bg-slate-900/50" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'relative w-full overflow-y-auto bg-white shadow-2xl outline-none',
          SIZES[size],
          drawer ? 'h-full animate-slide-in-right' : 'max-h-[90vh] animate-pop-in rounded-2xl',
        )}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3">
          <h2 id={titleId} className="text-lg font-semibold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}