/**
 * Runs inside the app frame before the Expo bundle. Sends the app's API requests to the
 * demo page (which runs the API on PGlite), shows sandbox provider pages in a sheet, and
 * signs in a chosen sample account when asked.
 */
import { installSandboxSheet, type Call } from './sandbox-sheet';

const API_ORIGIN = 'https://api.demo.invalid';
const base = new URL('.', location.href);
let seq = 0;
const waiting = new Map<number, (r: { status: number; headers: Record<string, string>; body: ArrayBuffer }) => void>();

window.addEventListener('message', (e) => {
  if (e.source !== window.parent || e.data?.type !== 'demo-api-res') return;
  waiting.get(e.data.id)?.(e.data);
  waiting.delete(e.data.id);
});

const call: Call = (method, url, headers, body) =>
  new Promise((resolve) => {
    const id = ++seq;
    waiting.set(id, resolve);
    const transfer = body ? [body] : [];
    window.parent.postMessage({ type: 'demo-api', id, method, url, headers, body }, { targetOrigin: '*', transfer });
  });

const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : null;
  const url = req ? req.url : String(input);
  if (!url.startsWith(API_ORIGIN)) return realFetch(input as RequestInfo, init);
  const method = (init?.method ?? req?.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = {};
  new Headers(init?.headers ?? req?.headers).forEach((v, k) => (headers[k] = v));
  const raw = init?.body ?? (req && method !== 'GET' && method !== 'HEAD' ? await req.arrayBuffer() : undefined);
  const body = raw != null ? await new Response(raw as BodyInit).arrayBuffer() : null;
  await new Promise((r) => setTimeout(r, 80));
  const r = await call(method, url, headers, body);
  const nullBody = r.status === 204 || r.status === 304;
  return new Response(nullBody ? null : r.body, { status: r.status, headers: r.headers });
};

installSandboxSheet(call, API_ORIGIN);

// Expo Router reads the path; the frame's own file name is not an app route.
const params = new URLSearchParams(location.hash.slice(1));
const signInAs = params.get('as');
const password = 'demo-password-2026';
history.replaceState(null, '', signInAs ? '/sign-in' : '/');

if (signInAs && password) autoSignIn(signInAs, password);

function setValue(el: HTMLInputElement, v: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function autoSignIn(email: string, pw: string) {
  const started = Date.now();
  const t = setInterval(() => {
    const e = document.querySelector<HTMLInputElement>('[data-testid="sign-in-email"]');
    const p = document.querySelector<HTMLInputElement>('[data-testid="sign-in-password"]');
    const submit = document.querySelector<HTMLElement>('[data-testid="sign-in-submit"]');
    if (e && p && submit) {
      clearInterval(t);
      setValue(e, email);
      setValue(p, pw);
      setTimeout(() => submit.click(), 250);
    } else if (Date.now() - started > 15000) clearInterval(t);
  }, 100);
}

// Load the app bundle now that the bridge is in place.
const s = document.createElement('script');
s.src = new URL(document.documentElement.dataset.app!, base).href;
document.body.appendChild(s);
