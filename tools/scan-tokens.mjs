/**
 * Kesan token rosak dalam kod sumber projek.
 *
 * Punca biasa: penjana teks menyelitkan aksara CJK/emoji ke dalam kod semasa
 * menulis. Ia boleh lulus typecheck (jika di dalam komen atau rentetan) tetapi
 * merosakkan mesej, nama atau data.
 *
 * Guna: node tools/scan-tokens.mjs
 * Exit 1 jika ada baris mencurigakan.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const ROOTS = ['src', 'tests', 'tools', 'public', 'worker', '.github'];
const FILES = ['README.md', 'plan.md', 'package.json', 'vite.config.ts', 'start.bat', 'index.html'];
const EXT = /\.(ts|mjs|cjs|js|json|yml|yaml|md|css|html|bat)$/;
const SKIP = new Set(['node_modules', 'dist', 'tools/data', '.git']);

/** CJK, aksara lebar penuh, emoji pelik, dan pengganti Unicode. */
const SUSPICIOUS = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef\ufffd]/;

const files = [];

function walk(p) {
  const st = statSync(p);
  if (st.isDirectory()) {
    if (SKIP.has(p.replace(/\\/g, '/')) || p.replace(/\\/g, '/').endsWith('/tools/data')) return;
    for (const e of readdirSync(p)) walk(join(p, e));
  } else if (EXT.test(p)) {
    files.push(p);
  }
}

for (const r of ROOTS) {
  try {
    walk(r);
  } catch {
    /* folder tiada */
  }
}
for (const f of FILES) {
  try {
    if (statSync(f).isFile()) files.push(f);
  } catch {
    /* fail tiada */
  }
}

let bad = 0;
for (const f of [...new Set(files)]) {
  const lines = readFileSync(f, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    if (SUSPICIOUS.test(line)) {
      bad++;
      console.log(`${f}:${i + 1}: ${line.trim().slice(0, 120)}`);
    }
  });
}

console.log(bad === 0 ? `scan-tokens: bersih (${files.length} fail)` : `scan-tokens: ${bad} baris mencurigakan`);
process.exit(bad === 0 ? 0 : 1);


