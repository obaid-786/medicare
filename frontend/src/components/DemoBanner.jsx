import { AlertTriangle } from 'lucide-react';

export default function DemoBanner() {
  return (
    <div role="note" className="border-b border-amber-300 bg-amber-100 text-sm text-amber-900">
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-2 sm:px-6 lg:px-8">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          <strong>Demo only.</strong> Not medical advice. Use synthetic data.
        </p>
      </div>
    </div>
  );
}