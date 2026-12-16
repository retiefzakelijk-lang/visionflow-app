'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { callApi, errorMessage } from '@/lib/client-api';
import { useFlash } from './actions';

/** Shared submit state for settings forms: pending, top-level error, field errors, success flash. */
export function useSave() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [flash, setFlash] = useFlash();
  async function save(method: 'POST' | 'PUT', path: string, body: unknown, success: string): Promise<boolean> {
    setPending(true);
    setError(null);
    setFields({});
    const r = await callApi(method, path, body);
    setPending(false);
    if (!r.ok) {
      setError(errorMessage(r.error));
      setFields(r.error.fields ?? {});
      return false;
    }
    setFlash(success);
    router.refresh();
    return true;
  }
  return { pending, error, fields, flash, save, setError };
}
