import { createApiClient } from './client';
import { API_URL } from './config';
import { tokenStore } from '@/auth/tokenStore';

type Listener = () => void;
const expiredListeners = new Set<Listener>();

export function onSessionExpired(l: Listener) {
  expiredListeners.add(l);
  return () => {
    expiredListeners.delete(l);
  };
}

export const api = createApiClient({
  baseUrl: API_URL,
  tokens: tokenStore,
  onSessionExpired: () => expiredListeners.forEach((l) => l()),
});

export { ApiError, errorMessage, mapFieldErrors } from './errors';
