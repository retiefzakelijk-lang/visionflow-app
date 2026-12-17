import * as esbuild from 'esbuild';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const api = path.resolve(here, '../../apps/api/src');
const out = path.resolve(here, process.env.DEMO_OUT ?? 'dist');
const step = process.argv[2] ?? 'all';

function aliases(browser) {
  return {
    name: 'demo-aliases',
    setup(b) {
      const to = (f) => ({ path: path.join(here, f) });
      b.onResolve({ filter: /^fastify$/ }, () => to('shims/fastify.ts'));
      b.onResolve({ filter: /^@fastify\// }, () => to('shims/noop-plugin.ts'));
      b.onResolve({ filter: /^pg$/ }, () => to('shims/pg.ts'));
      b.onResolve({ filter: /providers\/storage\/local$/ }, () => to('runtime/memory-storage.ts'));
      b.onResolve({ filter: /providers\/storage\/encrypted$/ }, () => to('runtime/no-encryption-storage.ts'));
      // Spell-check dictionary as bundled text; the optional AI advisor is never configured in the demo.
      const dict = path.resolve(here, '../../node_modules/dictionary-en');
      b.onResolve({ filter: /^dictionary-en$/ }, () => to('shims/dictionary-en.ts'));
      b.onResolve({ filter: /^dict-en-(aff|dic)$/ }, (a) => ({ path: path.join(dict, `index.${a.path.slice(-3)}`) }));
      b.onResolve({ filter: /^@anthropic-ai\/sdk/ }, (a) => ({ path: a.path, external: true }));
      if (!browser) return;
      b.onResolve({ filter: /lib\/signed-urls\?real$/ }, () => ({ path: path.join(api, 'lib/signed-urls.ts') }));
      b.onResolve({ filter: /lib\/signed-urls$/ }, () => to('runtime/demo-signer.ts'));
      b.onResolve({ filter: /^(node:)?crypto$/ }, () => to('shims/crypto.ts'));
      b.onResolve({ filter: /^(node:)?util$/ }, () => to('shims/util.ts'));
      // PGlite only imports these on its Node code path.
      b.onResolve({ filter: /^node:(module|fs|fs\/promises|path|url|zlib|stream|child_process|os)$/ }, (a) => ({ path: a.path, external: true }));
      b.onResolve({ filter: /^buffer$/ }, () => ({ path: path.join(here, 'node_modules/buffer/index.js') }));
    },
  };
}

if (step === 'seed' || step === 'all') {
  await esbuild.build({
    entryPoints: [path.join(here, 'runtime/seed-node.ts')],
    bundle: true, platform: 'node', format: 'esm', target: 'node20',
    outfile: path.join(here, '.build/seed.mjs'),
    external: ['@electric-sql/pglite', '@electric-sql/pglite/*'],
    loader: { '.aff': 'text', '.dic': 'text' },
    banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
    plugins: [aliases(false)], logLevel: 'warning',
  });
  execFileSync('node', [path.join(here, '.build/seed.mjs'), out, path.resolve(here, '../../db/migrations')], { stdio: 'inherit', cwd: here });
}

if (step === 'runtime' || step === 'all') {
  await esbuild.build({
    entryPoints: [path.join(here, 'runtime/browser-entry.ts')],
    bundle: true, platform: 'browser', format: 'esm', target: 'es2022',
    outfile: path.join(out, 'demo-runtime.js'),
    inject: [path.join(here, 'shims/globals.ts')],
    define: { 'process.env.NODE_ENV': '"production"' },
    minify: true, legalComments: 'none',
    loader: { '.wasm': 'file', '.data': 'file', '.aff': 'text', '.dic': 'text' },
    plugins: [aliases(true)], logLevel: 'warning',
  });
}

if (step === 'runtime' || step === 'all') {
  await esbuild.build({
    entryPoints: [path.join(here, 'runtime/app-bridge.ts')],
    bundle: true, platform: 'browser', format: 'iife', target: 'es2022', minify: true,
    outfile: path.join(out, 'app-bridge.js'), logLevel: 'warning',
  });
}

if (step === 'assemble' || step === 'all') {
  const fs = await import('node:fs');
  const pg = path.join(here, 'node_modules/@electric-sql/pglite/dist');
  for (const f of ['pglite.wasm', 'initdb.wasm']) fs.copyFileSync(path.join(pg, f), path.join(out, f));
  // The host serves a fixed set of file types; ship PGlite's filesystem bundle as base64 JSON.
  fs.writeFileSync(path.join(out, 'pglite-data.json'), JSON.stringify({ base64: fs.readFileSync(path.join(pg, 'pglite.data')).toString('base64') }));
  for (const f of ['demo-db.tar.gz', 'demo-files.json', 'demo-manifest.json', 'pglite.data', 'pgcrypto.tar.gz', 'citext.tar.gz']) fs.rmSync(path.join(out, f), { force: true });
  const expo = process.env.EXPO_WEB_DIR;
  if (!expo) throw new Error('Set EXPO_WEB_DIR to the output of `expo export --platform web`');
  const jsDir = path.join(expo, '_expo/static/js/web');
  const entry = fs.readdirSync(jsDir).find((f) => f.startsWith('entry-') && f.endsWith('.js'));
  let js = fs.readFileSync(path.join(jsDir, entry), 'utf8');
  // The few PNG assets (navigation icons) are referenced by absolute path; inline them.
  js = js.replace(/"\/assets\/([^"]+\.png)"/g, (m, p) => {
    const file = path.join(expo, 'assets', p);
    return fs.existsSync(file) ? `"data:image/png;base64,${fs.readFileSync(file).toString('base64')}"` : m;
  });
  fs.writeFileSync(path.join(out, 'app.js'), js);
  fs.writeFileSync(path.join(out, 'app.html'), fs.readFileSync(path.join(here, 'web/app.html'), 'utf8').replace('__APP_BUNDLE__', 'app.js'));
  fs.copyFileSync(path.join(here, 'web/index.html'), path.join(out, 'index.html'));
  console.log('assembled', out);
}
