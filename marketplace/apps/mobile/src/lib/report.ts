import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { api } from '@/api';

let sent = 0;

/** Sends a crash report to the server. Never throws, never blocks, at most 5 per app start. */
export function reportCrash(error: unknown, screen?: string): void {
  if (sent >= 5) return;
  sent += 1;
  const e = error instanceof Error ? error : new Error(String(error));
  void api
    .post('/v1/client-errors', { message: e.message.slice(0, 1000), stack: e.stack?.slice(0, 6000), screen, appVersion: Constants.expoConfig?.version, platform: Platform.OS }, { anonymous: true })
    .catch(() => undefined);
}

/** Reports errors that nothing caught. Call once at start up. */
export function installGlobalErrorReporting(): void {
  const g = globalThis as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } };
  const previous = g.ErrorUtils?.getGlobalHandler();
  g.ErrorUtils?.setGlobalHandler((e, fatal) => {
    reportCrash(e, 'global');
    previous?.(e, fatal);
  });
}
