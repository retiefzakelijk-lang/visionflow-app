import type { FieldErrors, Resolver } from 'react-hook-form';
import { termsFromOfferForm, type OfferFormValues } from '@/lib/offerForm';

/** react-hook-form resolver backed by the shared offerTermsSchema. */
export const offerResolver: Resolver<OfferFormValues> = async (values) => {
  const r = termsFromOfferForm(values);
  if (r.ok) return { values, errors: {} };
  const errors: FieldErrors<OfferFormValues> = {};
  for (const [k, message] of Object.entries(r.errors)) {
    (errors as Record<string, { type: string; message: string }>)[k] = { type: 'validate', message: message ?? 'Invalid' };
  }
  return { values: {}, errors };
};

/** API paths like "terms.price" map to form field names. */
export const OFFER_API_ALIASES: Record<string, string> = {};
