/**
 * The app opens the sandbox provider's hosted pages (checkout, payout setup) in a new
 * window. Pop-ups do not work inside the demo frame, so those pages are shown in a sheet
 * over the app instead. The outcome still reaches the app only through the signed webhook.
 */
export type Call = (method: string, url: string, headers: Record<string, string>, body: ArrayBuffer | null) => Promise<{ status: number; headers: Record<string, string>; body: ArrayBuffer }>;
const text = (b: ArrayBuffer) => new TextDecoder().decode(b);

const CSS = `
:host{all:initial}
.scrim{position:fixed;inset:0;z-index:2147483000;background:rgba(16,43,70,.45);display:flex;align-items:flex-end;justify-content:center;animation:f .15s ease-out}
.sheet{background:#FAF7F0;width:100%;max-width:480px;max-height:92vh;overflow:auto;border-radius:20px 20px 0 0;box-shadow:0 -8px 32px rgba(0,0,0,.2)}
.bar{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #E8E3DA;font:600 14px -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;color:#1D2935;position:sticky;top:0;background:#FAF7F0;z-index:1}
.bar button{all:unset;cursor:pointer;color:#102B46;font-weight:600;padding:8px 4px;min-height:28px}
.bar button:focus-visible{outline:2px solid #102B46;border-radius:6px}
.done{padding:28px 20px 36px;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;color:#1D2935}
.done button{width:100%;height:48px;border-radius:12px;font-size:15px;font-weight:600;cursor:pointer;margin-top:16px;background:#102B46;color:#fff;border:0}
@keyframes f{from{opacity:0}}
@media (prefers-reduced-motion:reduce){.scrim{animation:none}}
`;

export function installSandboxSheet(app: Call, origin: string) {
  const realOpen = window.open.bind(window);
  window.open = ((url?: string | URL, ...rest: unknown[]) => {
    const href = url ? String(url) : '';
    if (!href.startsWith(origin)) return realOpen(url as string, ...(rest as [string, string]));
    void show(app, href);
    return { closed: false, close() {}, focus() {}, postMessage() {} } as unknown as Window;
  }) as typeof window.open;
}

async function show(call: Call, href: string) {
  const origin = new URL(href).origin;
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  document.body.appendChild(host);
  const close = () => host.remove();

  const res = await call('GET', href, { accept: 'text/html' }, null);
  const doc = new DOMParser().parseFromString(text(res.body), 'text/html');
  const style = doc.querySelector('style')?.textContent ?? '';
  const pageCss = style.replace(/\bbody\b/g, '.page');
  root.innerHTML = `<style>${CSS}${pageCss}</style>
    <div class="scrim" part="scrim"><div class="sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(doc.title || 'Sandbox')}">
      <div class="bar"><span>${escapeHtml(doc.title || 'Sandbox')}</span><button type="button" data-close>Close</button></div>
      <div class="page">${doc.body.innerHTML}</div>
    </div></div>`;
  root.querySelector('[data-close]')!.addEventListener('click', close);
  root.querySelector('.scrim')!.addEventListener('click', (e) => { if (e.target === e.currentTarget) close(); });
  root.querySelectorAll('a').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); close(); }));
  root.querySelectorAll('form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button');
      if (btn) { btn.disabled = true; btn.textContent = 'Sending to the sandbox provider…'; }
      const body = new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString();
      const r = await call('POST', origin + form.getAttribute('action')!, { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' }, new TextEncoder().encode(body).buffer as ArrayBuffer);
      const outcome = r.status < 400 ? ((JSON.parse(text(r.body)) as { status?: string }).status ?? 'done') : 'error';
      const msg: Record<string, string> = {
        succeeded: 'The sandbox provider approved the payment and sent a signed webhook. The app confirms it with the server, not from this page.',
        failed: 'The sandbox provider declined the card. No money moved.',
        cancelled: 'Checkout was cancelled. No money moved.',
        enabled: 'Payout setup is complete in the sandbox.',
        error: 'The sandbox provider could not complete this step.',
      };
      root.querySelector('.page')!.innerHTML = `<div class="banner">SANDBOX — no real money moves. Test payment provider only.</div>
        <div class="done"><p>${escapeHtml(msg[outcome] ?? 'Done.')}</p><button type="button" data-back>Back to the app</button></div>`;
      const back = root.querySelector<HTMLButtonElement>('[data-back]')!;
      back.addEventListener('click', close);
      back.focus();
    });
  });
  root.querySelector<HTMLButtonElement>('.page button')?.focus();
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
