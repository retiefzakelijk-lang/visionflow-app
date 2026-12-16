'use client';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { EmptyState } from '@/components/ui';

export default function ConsoleError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card" role="alert">
      <EmptyState title="Something went wrong on this page" icon={<AlertTriangle aria-hidden className="size-5" />}>
        <p>The page hit an unexpected error. Your data was not changed.</p>
        <button type="button" className="btn btn-secondary mt-4" onClick={reset}>
          <RotateCw aria-hidden className="size-4" /> Try again
        </button>
      </EmptyState>
    </div>
  );
}
