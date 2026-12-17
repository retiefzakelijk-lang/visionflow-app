#!/usr/bin/env node
// Fails on any high or critical dependency advisory that reaches the server, the staff console or the
// shared package. Findings that only reach the phone app's build tooling are listed but do not fail.
import { spawnSync } from 'node:child_process';

const r = spawnSync('pnpm', ['audit', '--prod', '--json'], { encoding: 'utf8', maxBuffer: 1 << 28 });
let data;
try {
  data = JSON.parse(r.stdout);
} catch {
  console.error('Could not read the audit result:\n' + (r.stderr || r.stdout).slice(0, 500));
  process.exit(2);
}
const blocking = [];
const mobileOnly = new Set();
for (const a of Object.values(data.advisories ?? {})) {
  if (a.severity !== 'high' && a.severity !== 'critical') continue;
  for (const f of a.findings) {
    for (const p of f.paths) {
      const root = p.split('>')[0];
      if (root === 'apps__mobile') mobileOnly.add(a.module_name);
      else blocking.push(`${a.severity} ${a.module_name} via ${p}`);
    }
  }
}
if (mobileOnly.size) console.log(`Phone app build tooling only (not failing): ${[...mobileOnly].sort().join(', ')}`);
if (blocking.length) {
  console.error('High or critical advisories reaching the server or console:\n' + [...new Set(blocking)].join('\n'));
  process.exit(1);
}
console.log('No high or critical advisories reach the server, console or shared package.');
