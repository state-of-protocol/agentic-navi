/* Verify dist/sw.js: versi hash penuh, PRECACHE sepadan dengan fail dist sebenar.
   Guna: node tools/verify-dist.mjs  (selepas npm run build) */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const outDir = resolve(process.argv[2] ?? 'dist');

function files() {
  const list = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
  const assets = resolve(outDir, 'assets');
  for (const name of readdirSync(assets).sort()) {
    if (!statSync(resolve(assets, name)).isFile()) continue;
    list.push(`./assets/${name}`);
  }
  return list;
}

const sw = readFileSync(resolve(outDir, 'sw.js'), 'utf8');
const cache = /const CACHE = '([^']+)'/.exec(sw)?.[1];
const precache = /const PRECACHE = (\[[^\]]*\]);/.exec(sw)?.[1];
const problems = [];

if (!cache) problems.push('CACHE tiada');
else if (!/^navi-shell-[0-9a-f]{16,}$/.test(cache)) {
  problems.push(`CACHE "${cache}" bukan navi-shell-<hash >=16 heks>`);
}
if (!precache) problems.push('PRECACHE tiada');

if (precache) {
  let list = null;
  try {
    list = JSON.parse(precache);
  } catch {
    problems.push('PRECACHE bukan JSON');
  }
  if (!Array.isArray(list)) {
    if (list !== null) problems.push('PRECACHE bukan array');
  } else {
    const expected = files();
    for (const f of expected) if (!list.includes(f)) problems.push(`PRECACHE tiada: ${f}`);
    for (const f of list) if (!expected.includes(f)) problems.push(`PRECACHE lebih: ${String(f)}`);
  }
}

if (problems.length) {
  for (const p of problems) console.error('  ✗ ' + p);
  console.error(`verify:dist GAGAL (${problems.length} isu) — ${cache ?? 'tiada versi'}`);
  process.exit(1);
}

console.log(`verify:dist OK — ${precache.length} entri, versi ${cache}`);
