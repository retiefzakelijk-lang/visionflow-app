/**
 * Minimal in-process stand-in for the parts of Fastify the API uses, so the real route
 * handlers can run inside a browser page. Requests arrive through `inject()` only.
 */
type Handler = (req: Req, reply: Reply) => unknown;
type Parser = { fn: (req: Req, body: unknown, done: (err: Error | null, v?: unknown) => void) => unknown; parseAs?: 'string' | 'buffer' };
type Route = { method: string; re: RegExp; keys: string[]; handler: Handler; scope: Scope };

export interface Req {
  method: string;
  url: string;
  params: Record<string, string>;
  query: Record<string, string | string[]>;
  body: unknown;
  headers: Record<string, string>;
  ip: string;
  user: unknown;
  server: Instance;
  log: Logger;
  [k: string]: unknown;
}
type Logger = { info: (...a: unknown[]) => void; warn: (...a: unknown[]) => void; error: (...a: unknown[]) => void; debug: (...a: unknown[]) => void };

class Reply {
  statusCode = 200;
  headers: Record<string, string> = {};
  payload: unknown = undefined;
  sent = false;
  status(code: number) { this.statusCode = code; return this; }
  code(code: number) { return this.status(code); }
  header(k: string, v: string) { this.headers[k.toLowerCase()] = String(v); return this; }
  getHeader(k: string) { return this.headers[k.toLowerCase()]; }
  type(t: string) { return this.header('content-type', t); }
  send(payload?: unknown) { this.payload = payload; this.sent = true; return this; }
  redirect(url: string, code = 302) { this.statusCode = code; this.header('location', url); return this.send(''); }
}

interface Scope {
  prefix: string;
  parsers: Map<string, Parser>;
}

const noopLog: Logger = { info() {}, warn() {}, error: (...a) => console.error('[demo api]', ...a), debug() {} };

class Instance {
  [k: string]: unknown;
  private root: Instance;
  private scope: Scope;
  routes: Route[];
  hooks: { onRequest: Handler[]; onClose: (() => unknown)[] };
  errorHandler: ((err: unknown, req: Req, reply: Reply) => unknown) | null = null;
  notFound: Handler | null = null;
  requestDecorations: Record<string, unknown>;
  log: Logger = noopLog;
  private pending: Promise<unknown>[] = [];

  constructor(root?: Instance, scope?: Scope) {
    this.root = root ?? this;
    this.scope = scope ?? { prefix: '', parsers: new Map([['application/json', { fn: jsonParser, parseAs: 'string' }], ['text/plain', { fn: (_r, b, d) => d(null, b), parseAs: 'string' }]]) };
    this.routes = root ? root.routes : [];
    this.hooks = root ? root.hooks : { onRequest: [], onClose: [] };
    this.requestDecorations = root ? root.requestDecorations : {};
    if (root) {
      // Decorations are visible to child plugins (they share the root in this shim).
      return new Proxy(this, { get: (t, p, r) => (p in t ? Reflect.get(t, p, r) : Reflect.get(root, p)) });
    }
  }

  get server() { return this.root; }
  decorate(name: string, value: unknown) { this.root[name] = value; return this; }
  decorateRequest(name: string, value: unknown) { this.requestDecorations[name] = value; return this; }
  addHook(name: 'onRequest' | 'onClose' | 'onSend', fn: never) { if (name === 'onSend') return this; (this.hooks[name] as unknown[]).push(fn); return this; }
  setErrorHandler(fn: Instance['errorHandler']) { this.root.errorHandler = fn; return this; }
  setNotFoundHandler(fn: Handler) { this.root.notFound = fn; return this; }
  removeAllContentTypeParsers() { this.scope.parsers.clear(); return this; }
  addContentTypeParser(type: string, a: unknown, b?: unknown) {
    const opts = (typeof a === 'function' ? {} : a) as { parseAs?: 'string' | 'buffer' };
    const fn = (typeof a === 'function' ? a : b) as Parser['fn'];
    this.scope.parsers.set(type, { fn, parseAs: opts.parseAs });
    return this;
  }

  register(plugin: unknown, opts: { prefix?: string } = {}) {
    const fn = ((plugin as { default?: unknown }).default ?? plugin) as (i: Instance, o: unknown) => unknown;
    const child = new Instance(this.root, { prefix: this.scope.prefix + (opts.prefix ?? ''), parsers: new Map(this.scope.parsers) });
    const p = Promise.resolve(fn(child, opts));
    this.root.pending.push(p);
    return p;
  }

  private add(method: string, path: string, a: unknown, b?: unknown) {
    const handler = (typeof a === 'function' ? a : b) as Handler;
    const full = this.scope.prefix + path;
    const keys: string[] = [];
    const re = new RegExp('^' + full.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/:([A-Za-z_]+)/g, (_m, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    this.routes.push({ method, re, keys, handler, scope: this.scope });
    return this;
  }
  get(p: string, a: unknown, b?: unknown) { return this.add('GET', p, a, b); }
  post(p: string, a: unknown, b?: unknown) { return this.add('POST', p, a, b); }
  put(p: string, a: unknown, b?: unknown) { return this.add('PUT', p, a, b); }
  patch(p: string, a: unknown, b?: unknown) { return this.add('PATCH', p, a, b); }
  delete(p: string, a: unknown, b?: unknown) { return this.add('DELETE', p, a, b); }

  async ready() { while (this.pending.length) await Promise.all(this.pending.splice(0)); return this; }
  async close() { for (const h of this.hooks.onClose) await h(); (globalThis as { __onAppClose?: () => void }).__onAppClose?.(); }
  async listen() { throw new Error('The browser demo has no network listener'); }

  async inject(opts: { method: string; url: string; headers?: Record<string, string>; payload?: unknown }): Promise<InjectResponse> {
    if (this.root !== this) return this.root.inject(opts);
    await this.ready();
    const method = opts.method.toUpperCase();
    const u = new URL(opts.url, 'http://local');
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(opts.headers ?? {})) if (v != null) headers[k.toLowerCase()] = String(v);
    let raw: Uint8Array | null = null;
    if (opts.payload != null) {
      if (opts.payload instanceof Uint8Array) raw = opts.payload;
      else if (typeof opts.payload === 'string') raw = new TextEncoder().encode(opts.payload);
      else {
        raw = new TextEncoder().encode(JSON.stringify(opts.payload));
        headers['content-type'] ??= 'application/json';
      }
    }
    const query: Record<string, string | string[]> = {};
    for (const [k, v] of u.searchParams) {
      const cur = query[k];
      query[k] = cur === undefined ? v : Array.isArray(cur) ? [...cur, v] : [cur, v];
    }
    const reply = new Reply();
    const req: Req = { method, url: u.pathname + u.search, params: {}, query, body: undefined, headers, ip: '127.0.0.1', user: null, server: this.root, log: this.log, ...structuredCloneSafe(this.requestDecorations) };

    let route: Route | undefined;
    let match: RegExpMatchArray | null = null;
    // Like Fastify's router, a static segment beats a parameter at the first difference.
    for (const r of this.routes) {
      if (r.method !== method && !(method === 'HEAD' && r.method === 'GET')) continue;
      const m = u.pathname.match(r.re);
      if (m && (!route || moreSpecific(r, route))) { route = r; match = m; }
    }
    try {
      for (const h of this.hooks.onRequest) await h(req, reply);
      if (!route || !match) {
        await this.notFound?.(req, reply);
      } else {
        route.keys.forEach((k, i) => { req.params[k] = decodeURIComponent(match![i + 1]!); });
        if (raw && raw.length && method !== 'GET') req.body = await parseBody(route.scope, req, raw);
        const out = await route.handler(req, reply);
        if (!reply.sent && out !== undefined) reply.send(out);
      }
    } catch (err) {
      if (!this.errorHandler) throw err;
      reply.sent = false;
      await this.errorHandler(err, req, reply);
    }
    return serialize(reply);
  }
}

function moreSpecific(a: Route, b: Route) {
  const sa = a.re.source.split('/'), sb = b.re.source.split('/');
  for (let i = 0; i < Math.min(sa.length, sb.length); i++) {
    const pa = sa[i]!.includes('([^'), pb = sb[i]!.includes('([^');
    if (pa !== pb) return !pa;
  }
  return false;
}

function structuredCloneSafe(o: Record<string, unknown>) { return { ...o }; }

function jsonParser(_req: Req, body: unknown, done: (e: Error | null, v?: unknown) => void) {
  try {
    done(null, JSON.parse(body as string));
  } catch {
    const e = Object.assign(new Error('Body is not valid JSON'), { statusCode: 400, code: 'FST_ERR_CTP_INVALID_JSON_BODY' });
    done(e);
  }
}

async function parseBody(scope: Scope, req: Req, raw: Uint8Array): Promise<unknown> {
  const ct = (req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase();
  const parser = scope.parsers.get(ct) ?? scope.parsers.get('*');
  if (!parser) throw Object.assign(new Error(`Unsupported Media Type: ${ct}`), { statusCode: 415, code: 'FST_ERR_CTP_INVALID_MEDIA_TYPE' });
  const B = (globalThis as unknown as { Buffer: { from(u: Uint8Array): Uint8Array } }).Buffer;
  const body = parser.parseAs === 'string' ? new TextDecoder().decode(raw) : B.from(raw);
  return new Promise((resolve, reject) => {
    const done = (e: Error | null, v?: unknown) => (e ? reject(e) : resolve(v));
    const r = parser.fn(req, body, done) as Promise<unknown> | undefined;
    if (r && typeof r.then === 'function') r.then(resolve, reject);
  });
}

export interface InjectResponse {
  statusCode: number;
  headers: Record<string, string>;
  rawPayload: Uint8Array;
  body: string;
  json(): unknown;
}

function serialize(reply: Reply): InjectResponse {
  let bytes: Uint8Array;
  const p = reply.payload;
  if (p === undefined || p === null) bytes = new Uint8Array();
  else if (p instanceof Uint8Array) bytes = p;
  else if (typeof p === 'string') {
    reply.headers['content-type'] ??= 'text/plain; charset=utf-8';
    bytes = new TextEncoder().encode(p);
  } else {
    reply.headers['content-type'] ??= 'application/json; charset=utf-8';
    bytes = new TextEncoder().encode(JSON.stringify(p));
  }
  const body = new TextDecoder().decode(bytes);
  return { statusCode: reply.statusCode, headers: reply.headers, rawPayload: bytes, body, json: () => JSON.parse(body) };
}

export type FastifyInstance = Instance;
export type FastifyRequest = Req;
export type FastifyReply = Reply;
export default function Fastify(_opts?: unknown) { return new Instance(); }
