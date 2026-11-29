import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { buildFiles, cacheVersion } from './tools/service-worker.mjs';

function precacheServiceWorker(): Plugin {
  let outDir = 'dist';

  return {
    name: 'navi-precache-sw',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = buildFiles(outDir);
      const version = cacheVersion(outDir, files);
      const swPath = resolve(outDir, 'sw.js');

      let sw = readFileSync(swPath, 'utf8');
      if (!sw.includes("const PRECACHE = ['./', './manifest.webmanifest'];")) {
        throw new Error('sw.js: placeholder PRECACHE tidak dijumpai');
      }
      if (!sw.includes("const CACHE = 'navi-shell-v1';")) {
        throw new Error('sw.js: placeholder CACHE tidak dijumpai');
      }

      sw = sw.replace(
        "const PRECACHE = ['./', './manifest.webmanifest'];",
        `const PRECACHE = ${JSON.stringify(files)};`,
      );
      sw = sw.replace("const CACHE = 'navi-shell-v1';", `const CACHE = 'navi-shell-${version}'`);

      writeFileSync(swPath, sw);
      console.log(`[precache] ${files.length} fail, cache navi-shell-${version}`);
    },
  };
}

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  // MapLibre 6 memuatkan worker ESM melalui URL; dep-optimizer Vite memecahkannya.
  optimizeDeps: { exclude: ['maplibre-gl'] },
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
