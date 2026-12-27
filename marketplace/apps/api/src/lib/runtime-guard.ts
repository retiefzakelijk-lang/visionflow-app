// Refuses runtimes with known serious flaws (December 2026 advisories). The check looks at the
// version only; it never weakens another control. Update the rules when new advisories land.

export type RuntimeProblem = { component: 'node' | 'fastify'; version: string; advisory: string; fix: string };

function parse(v: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function lt(a: [number, number, number], b: [number, number, number]): boolean {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! < b[i]!;
  return false;
}

/** Returns one entry per known-bad component. An unreadable version is treated as a problem. */
export function checkRuntime(nodeVersion: string, fastifyVersion: string): RuntimeProblem[] {
  const out: RuntimeProblem[] = [];
  const n = parse(nodeVersion);
  // CVE-2026-143945: JSON.parse memory corruption in the V8 shipped with Node 26 before 26.15.1.
  if (!n) out.push({ component: 'node', version: nodeVersion, advisory: 'unreadable Node.js version', fix: 'use a supported Node.js release' });
  else {
    // December 2026 Node.js security releases (HTTP/2 use-after-free, TLS authorisation and identity checks, and others):
    // the first patched release of each supported line. Lines outside 22, 24 and 26 get no security fixes any more.
    const minimum: Record<number, [number, number, number]> = { 22: [22, 24, 0], 24: [24, 24, 0], 26: [26, 15, 1] };
    const min = minimum[n[0]];
    if (!min) out.push({ component: 'node', version: nodeVersion, advisory: 'Node.js line without security support (December 2026 advisories are not fixed there)', fix: 'use Node.js 22.24.0, 24.24.0 or 26.15.1 or later' });
    else if (lt(n, min)) out.push({ component: 'node', version: nodeVersion, advisory: 'December 2026 Node.js security releases (CVE-2026-143941 HTTP/2 use-after-free, CVE-2026-143942 and CVE-2026-143943 TLS checks, CVE-2026-143945 JSON.parse on Node 26)', fix: `Node.js ${min.join('.')} or later` });
  }
  const f = parse(fastifyVersion);
  // CVE-2026-133326 (auth bypass on early client disconnect) and CVE-2026-135218 (memory amplification), fixed in 5.12.9, and a
  // denial of service through streams left open after an HTTP/2 stream reset, fixed in 5.12.10.
  if (!f) out.push({ component: 'fastify', version: fastifyVersion, advisory: 'unreadable Fastify version', fix: 'reinstall dependencies' });
  else if (f[0] < 5 || lt(f, [5, 12, 10])) out.push({ component: 'fastify', version: fastifyVersion, advisory: 'CVE-2026-133326, CVE-2026-135218 and the HTTP/2 stream reset denial of service', fix: 'Fastify 5.12.10 or later' });
  return out;
}

export function describeProblems(p: RuntimeProblem[]): string {
  return p.map((x) => `${x.component} ${x.version}: ${x.advisory}. Fix: ${x.fix}.`).join(' ');
}
