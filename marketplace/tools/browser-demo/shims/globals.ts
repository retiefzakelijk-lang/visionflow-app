import { Buffer } from 'buffer';

// The `buffer` polyfill predates base64url; add it for toString().
const toString = Buffer.prototype.toString;
Buffer.prototype.toString = function (this: Buffer, enc?: string, start?: number, end?: number) {
  if (enc === 'base64url') return toString.call(this, 'base64', start, end).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return toString.call(this, enc as BufferEncoding, start, end);
} as typeof toString;

const g = globalThis as unknown as { Buffer?: unknown; process?: unknown };
g.Buffer ??= Buffer;
g.process ??= { env: {}, exit() {}, nextTick: (fn: () => void) => queueMicrotask(fn) };
export { Buffer };
