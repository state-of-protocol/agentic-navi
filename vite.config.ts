import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Isi PRECACHE dalam dist/sw.js dengan semua aset build.
 * Tanpa ini, lawatan pertama yang terus offline akan gagal kerana JS/CSS
 * ber-hash belum pernah melalui fetch handler service worker.
 */
function precacheServiceWorker(): Plugin {
  let outDir = 'dist';

  return {
    name: 'navi-precache-sw',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const swPath = resolve(outDir, 'sw.js');
      const assetsDir = resolve(outDir, 'assets');

      const files: string[] = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

      for (const name of readdirSync(assetsDir).sort()) {
        const full = resolve(assetsDir, name);
        if (!statSync(full).isFile()) continue;
        files.push(`./assets/${name}`);
      }

      const hash = createHash('sha256');
      for (const rel of files) {
        const full = rel === './' ? resolve(outDir, 'index.html') : resolve(outDir, rel.slice(2));
        hash.update(rel);
        hash.update(readFileSync(full));
      }

      const version = hash.digest('hex').slice(0, 10);
      let sw = readFileSync(swPath, 'utf8');

      if (!sw.includes("const PRECACHE = ['./', './manifest.webmanifest'];")) {
        throw new Error('sw.js: placeholder PRECACHE tidak dijumpai');
      }

      sw = sw.replace(
        "const PRECACHE = ['./', './manifest.webmanifest'];",
        `const PRECACHE = ${JSON.stringify(files)};`,
      );
      sw = sw.replace("const CACHE = 'navi-shell-v1';", `const CACHE = 'navi-shell-${version}';`);

      writeFileSync(swPath, sw);
    },
  };
}

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: false },
  server: {
    port: 5173,
    // Dev sahaja: benarkan telefon memanggil proksi agentic pada PC yang sama
    // melalui HTTPS tunnel. Vite kekal di 127.0.0.1 (tidak terdedah ke LAN).
    // Produksi kekal di Worker; kunci NVIDIA tidak masuk bundle.
    proxy: {
      '/v1': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: false,
        // Tunnel Cloudflare menghantar Origin https://*.trycloudflare.com yang
        // bukan dalam ALLOWED_ORIGINS proksi. Buang Origin hanya untuk dev ini.
        configure: (proxy) => {
          proxy.on('proxyReq', (req) => req.removeHeader('origin'));
        },
      },
      '/health': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: false,
      },
    },
  },
  plugins: [precacheServiceWorker()],
});
