/* agentic-ask proxy — tanpa pakej luar (Node 18+).
   Kunci NVIDIA kekal di sini (dibaca dari .env projek), TIDAK pernah sampai ke pelayar.
   Laluan dibenarkan sahaja:  GET /health · GET /v1/models · POST /v1/chat/completions
   Had: tiada streaming (v1). Percubaan semula automatik pada 429 (had ~40 req/min setiap kunci). */
const http = require('http');
const fs = require('fs');
const path = require('path');

function loadEnv() {
  const root = process.env.PROXY_ENV_ROOT || path.resolve(__dirname, '..', '..', '..');
  const f = path.join(root, '.env');
  const o = {};
  if (!fs.existsSync(f)) return o;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.trim().match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    o[m[1]] = v;
  }
  return o;
}

const E = { ...loadEnv(), ...process.env };
const KEY = E.NVIDIA_API_KEY;
const BASE = (E.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com').replace(/\/+$/, '');
const PORT = Number(E.AGENTIC_PORT || 8787);
const HOST = E.AGENTIC_HOST || '127.0.0.1';
const ORIGINS = (E.AGENTIC_ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173')
  .split(',').map((s) => s.trim()).filter(Boolean);
const MAX_BODY = 256 * 1024;
const UPSTREAM_TIMEOUT_MS = 90_000;

if (!KEY || /^ISI_/.test(KEY)) {
  console.error('❌ NVIDIA_API_KEY belum diisi dalam .env (dapatkan di https://build.nvidia.com/settings/api-keys)');
  process.exit(1);
}

function cors(req, res) {
  const o = req.headers.origin;
  if (o && (ORIGINS.includes('*') || ORIGINS.includes(o))) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    return true;
  }
  return !o; // permintaan tanpa Origin (curl/ujian) dibenarkan; Origin asing ditolak
}

function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', Connection: 'close' });
  res.end(typeof obj === 'string' ? obj : JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    let over = false;
    req.on('data', (c) => {
      n += c.length;
      if (over) return; // terus baca & buang supaya jawapan 413 sempat dihantar
      if (n > MAX_BODY) {
        over = true;
        chunks.length = 0;
        reject(Object.assign(new Error('Badan permintaan terlalu besar'), { status: 413 }));
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function upstream(method, p, body) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(BASE + p, {
      method,
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    const text = await r.text();
    last = { status: r.status, text };
    if (r.status !== 429) return last;
    const ra = Number(r.headers.get('retry-after'));
    await sleep(Math.min(8000, (ra > 0 ? ra * 1000 : 1500 * 2 ** attempt)));
  }
  return last;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (!cors(req, res)) return send(res, 403, { error: 'Origin tidak dibenarkan. Tambah dalam AGENTIC_ALLOWED_ORIGINS.' });
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  try {
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, upstream: BASE });
    if (req.method === 'GET' && url.pathname === '/v1/models') {
      const r = await upstream('GET', '/v1/models');
      return send(res, r.status, r.text);
    }
    if (req.method === 'POST' && url.pathname === '/v1/chat/completions') {
      const body = await readBody(req);
      let j;
      try { j = JSON.parse(body); } catch { return send(res, 400, { error: 'JSON tidak sah' }); }
      if (typeof j.model !== 'string' || !Array.isArray(j.messages)) return send(res, 400, { error: 'model & messages diperlukan' });
      j.stream = false;
      j.max_tokens = Math.min(Number(j.max_tokens) || 1024, 4096);
      const r = await upstream('POST', '/v1/chat/completions', JSON.stringify(j));
      return send(res, r.status, r.text);
    }
    return send(res, 404, { error: 'Laluan tidak dibenarkan' });
  } catch (e) {
    const status = e.status || (e.name === 'TimeoutError' ? 504 : 502);
    return send(res, status, { error: e.name === 'TimeoutError' ? 'Masa tamat daripada NVIDIA' : String(e.message || e) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`🤖 agentic-ask proxy → http://${HOST}:${PORT}  (hulu: ${BASE})`);
  if (HOST !== '127.0.0.1' && HOST !== 'localhost') console.log('⚠️  Terdedah pada rangkaian — sesiapa dalam LAN boleh guna kunci anda. Hadkan AGENTIC_ALLOWED_ORIGINS.');
});
