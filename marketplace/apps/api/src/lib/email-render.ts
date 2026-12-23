/** Turns a plain message into a simple, readable HTML email with a plain text twin. */

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Web addresses in the text become links. The text is escaped first, so nothing else can become markup. */
function linkify(escaped: string): string {
  return escaped.replace(/\bhttps:\/\/[^\s<]+/g, (url) => {
    // A trailing full stop or comma belongs to the sentence, not to the address.
    const m = /[.,;:!?)]+$/.exec(url);
    const clean = m ? url.slice(0, -m[0].length) : url;
    return `<a href="${clean}" style="color:#0f6b5c">${clean}</a>${m ? m[0] : ''}`;
  });
}

export function renderEmail(opts: { brand?: string; subject: string; body: string }): { html: string; text: string } {
  const paragraphs = opts.body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const blocks = paragraphs.map((p) => {
    const lines = escapeHtml(p).split('\n').map(linkify).join('<br>');
    // A lone six digit code is shown large, so it is easy to read and copy.
    const withCode = lines.replace(/\b(\d{6})\b(?![^<]*>)/, '<span style="font-size:26px;letter-spacing:4px;font-weight:700;color:#1b1b1f">$1</span>');
    return `<p style="margin:0 0 16px;line-height:1.55;font-size:16px;color:#1b1b1f">${withCode}</p>`;
  });
  const brand = opts.brand ? `<div style="font-size:20px;font-weight:700;color:#0f6b5c;margin-bottom:20px">${escapeHtml(opts.brand)}</div>` : '';
  const html =
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(opts.subject)}</title></head>` +
    `<body style="margin:0;background:#f4f4f6;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif">` +
    `<div style="max-width:520px;margin:0 auto;padding:24px"><div style="background:#ffffff;border-radius:12px;padding:28px">${brand}${blocks.join('')}</div></div></body></html>`;
  return { html, text: opts.body };
}
