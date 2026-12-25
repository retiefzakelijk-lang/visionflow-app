import { buildApp } from './server';
import { loadConfig } from './config';

import { createRequire } from 'node:module';
import { checkRuntime, describeProblems } from './lib/runtime-guard';

const cfg = loadConfig();
const fastifyVersion = (createRequire(import.meta.url)('fastify/package.json') as { version: string }).version;
const problems = checkRuntime(process.versions.node, fastifyVersion);
if (problems.length) {
  const msg = `Known vulnerable runtime. ${describeProblems(problems)}`;
  // Production refuses to start; local development only warns so a fresh machine still works.
  if (cfg.NODE_ENV === 'production') { console.error(msg); process.exit(1); }
  console.warn(msg);
}
const app = await buildApp({ cfg });
await app.listen({ port: cfg.PORT, host: cfg.HOST });
app.log.info(`Zinfluence API listening on ${cfg.PUBLIC_API_URL} (payments: ${app.ctx.payments.name}/${app.ctx.payments.mode})`);
