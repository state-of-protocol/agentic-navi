/* Util service worker: bangun senarai PRECACHE, kira versi cache, sahkan dist.
   P0.1: versi = hash kandungan penuh (>=16 heks). */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

/** Fail shell tambahan yang bukan dalam assets/ (dihasilkan Vite). */
export const EXTRA = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

/** @returns {string[]} */
export function buildFiles(outDir) {
  const files = [...EXTRA];
  const assetsDir = resolve(outDir, 'assets');
  for (const name of readdirSync(assetsDir).sort()) {
    const full = resolve(assetsDir, name);
    if (!statSync(full).isFile()) continue;
    files.push(`./assets/${name}`);
  }
  return files;
}

export function cacheVersion(outDir, files) {
  const h = createHash('sha256');
  for (const rel of files) {
    h.update(rel);
    h.update(readFileSync(rel === './' ? resolve(outDir, 'index.html') : resolve(outDir, rel.slice(2))));
  }
  return h.digest('hex').slice(0, 16);
}

export function verifySw(outDir, files, expected) {
  const problems = [];
  const sw = readFileSync(resolve(outDir, 'sw.js'), 'utf8');
  const version = expected ?? cacheVersion(outDir, files);

  if (!/^[0-9a-f]{16,}$/.test(version)) problems.push(`versi bukan hash penuh >=16 heks: ${version}`);

  const cache = /const CACHE = '([^']+)'/.exec(sw)?.[1];
  const precacheRaw = /const PRECACHE = (\[[^\]]*\]);/.exec(sw)?.[1];
  if (!cache) problems.push('CACHE tiada');
  if (!precacheRaw) problems.push('PRECACHE tiada');

  if (cache && cache !== `navi-shell-${version}`) {
    problems.push(`CACHE "${cache}" != "navi-shell-${version}"`);
  }

  if (precacheRaw) {
    try {
      const list = JSON.parse(precacheRaw);
      if (!Array.isArray(list)) {
        problems.push('PRECACHE bukan array');
      } else {
        for (const f of files) if (!list.includes(f)) problems.push(`PRECACHE tiada: ${f}`);
        for (const f of list) if (!files.includes(f)) problems.push(`PRECACHE lebih: ${String(f)}`);
      }
    } catch {
      problems.push('PRECACHE bukan JSON');
    }
  }

  return { version, ok: problems.length === 0, problems };
}

export function verifyDist(root = process.cwd(), outDir = 'dist') {
  const dir = resolve(root, outDir);
  return verifySw(dir, buildFiles(dir));
}
