/**
 * Token persistence. Native: expo-secure-store (Keychain / Keystore).
 * Web: in-memory only (no localStorage), so a page reload signs the user out.
 */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { TokenPair, TokenStore } from '@/api/client';

const KEY = 'cm.session.v1';
const useSecureStore = Platform.OS !== 'web';

let memory: TokenPair = { accessToken: null, refreshToken: null };

export const tokenStore: TokenStore & { load(): Promise<TokenPair> } = {
  get: () => memory,
  async set(session) {
    memory = { accessToken: session.accessToken, refreshToken: session.refreshToken };
    if (useSecureStore) {
      await SecureStore.setItemAsync(KEY, JSON.stringify({ refreshToken: session.refreshToken }));
    }
  },
  async clear() {
    memory = { accessToken: null, refreshToken: null };
    if (useSecureStore) await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
  },
  /** Restores the refresh token at launch. The access token is never persisted. */
  async load() {
    if (!useSecureStore) return memory;
    try {
      const raw = await SecureStore.getItemAsync(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { refreshToken?: string };
        memory = { accessToken: null, refreshToken: parsed.refreshToken ?? null };
      }
    } catch {
      memory = { accessToken: null, refreshToken: null };
    }
    return memory;
  },
};
