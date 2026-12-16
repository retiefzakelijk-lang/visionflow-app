'use client';
import { RotateCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

export function RetryButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn btn-secondary" onClick={() => start(() => router.refresh())} disabled={pending}>
      <RotateCw aria-hidden className={pending ? 'size-4 animate-spin' : 'size-4'} />
      {pending ? 'Retrying' : 'Try again'}
    </button>
  );
}
