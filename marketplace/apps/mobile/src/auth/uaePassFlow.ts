/**
 * Remembers the UAE PASS flow this device started. The server hands back a verifier at the
 * start and requires it to finish, so a sign-in link opened from anywhere else does nothing.
 * Native: Keychain / Keystore (the app may be restarted while the user is in UAE PASS).
 * Web: memory plus sessionStorage for the same tab, cleared as soon as it is used.
 */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const KEY = 'cm.uaepass.flow.v1';
let memory: string | null = null;

export const uaePassFlow = {
  async begin(verifier: string) {
    memory = verifier;
    if (Platform.OS !== 'web') await SecureStore.setItemAsync(KEY, verifier);
    else globalThis.sessionStorage?.setItem(KEY, verifier);
  },
  /** Returns the verifier once and forgets it. */
  async take(): Promise<string | null> {
    let v = memory;
    memory = null;
    if (Platform.OS !== 'web') {
      v = v ?? (await SecureStore.getItemAsync(KEY).catch(() => null));
      await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
    } else {
      v = v ?? globalThis.sessionStorage?.getItem(KEY) ?? null;
      globalThis.sessionStorage?.removeItem(KEY);
    }
    return v;
  },
};
