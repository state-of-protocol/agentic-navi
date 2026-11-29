/**
 * Proksi agentic-ask untuk Cloudflare Workers.
 *
 * Kunci NVIDIA disimpan sebagai secret Worker, bukan dalam kod:
 *   npx wrangler secret put NVIDIA_API_KEY --config worker/wrangler.toml
 *
 * Laluan: GET /health · GET /v1/models · POST /v1/chat/completions
 * Sama seperti proksi Node tempatan, tetapi tanpa streaming dan dengan
 * senarai model + had token yang boleh dikawal melalui wrangler.toml.
 */

export interface Env {
  NVIDIA_API_KEY: string;
  NVIDIA_BASE_URL?: string;
  ALLOWED_ORIGINS?: string;
  ALLOWED_MODELS?: string;
  MAX_TOKENS?: string;
  MAX_BODY_BYTES?: string;
  /** Untuk ujian: asas lengah cubaan semula 429 (ms). Lalai 1500. */
  RETRY_BASE_MS?: string;
}

interface UpstreamResult {
  status: number;
  text: string;
  contentType: string;
}

const DEFAULT_BASE = 'https://integrate.api.nvidia.com';
const DEFAULT_MAX_BODY = 256 * 1024;
const DEFAULT_MAX_TOKENS = 4096;
const UPSTREAM_TIMEOUT_MS = 90_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extra,
    },
  });
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

/** Pulangkan origin jika dibenarkan; null jika tiada atau tidak tersenarai. */
function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get('Origin');
  if (!origin) return null;

  const list = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return list.includes(origin) ? origin : null;
}

function listOf(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function upstream(
  env: Env,
  method: 'GET' | 'POST',
  path: string,
  body?: string,
): Promise<UpstreamResult> {
  const key = env.NVIDIA_API_KEY;
  if (!key) {
    throw Object.assign(new Error('NVIDIA_API_KEY belum diset pada Worker'), { status: 500 });
  }

  const base = (env.NVIDIA_BASE_URL || DEFAULT_BASE).replace(/\/+$/, '');
  const retryBase = Math.max(1, Number(env.RETRY_BASE_MS) || 1500);

  let last: UpstreamResult = {
    status: 502,
    text: JSON.stringify({ error: 'Hulu tidak memberi respons' }),
    contentType: 'application/json; charset=utf-8',
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), UPSTREAM_TIMEOUT_MS);

    let status = 502;
    let text = JSON.stringify({ error: 'Hulu tidak memberi respons' });
    let contentType = 'application/json; charset=utf-8';
    let retryAfter = 0;

    try {
      const r = await fetch(base + path, {
        method,
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body,
        signal: ac.signal,
      });

      status = r.status;
      contentType = r.headers.get('content-type') || contentType;
      text = await r.text();

      const ra = Number(r.headers.get('retry-after'));
      if (Number.isFinite(ra) && ra > 0) retryAfter = ra;
    } catch (e) {
      const err = e as Error;
      const timedOut = err.name === 'AbortError' || err.name === 'TimeoutError';
      return {
        status: timedOut ? 504 : 502,
        text: JSON.stringify({
          error: timedOut ? 'Masa tamat daripada NVIDIA' : String(err.message || err),
        }),
        contentType: 'application/json; charset=utf-8',
      };
    } finally {
      clearTimeout(timer);
    }

    last = { status, text, contentType };
    if (status !== 429) return last;

    const wait = retryAfter > 0 ? retryAfter * 1000 : retryBase * 2 ** attempt;
    await sleep(Math.min(8000, wait));
  }

  return last;
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const origin = allowedOrigin(request, env);

  if (request.method === 'OPTIONS') {
    if (!origin) {
      return json(403, { error: 'Origin tidak dibenarkan. Tambah dalam ALLOWED_ORIGINS.' });
    }
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  // /health dibenarkan tanpa Origin supaya mudah diperiksa dengan curl.
  if (request.method === 'GET' && url.pathname === '/health') {
    return json(
      200,
      { ok: true, upstream: (env.NVIDIA_BASE_URL || DEFAULT_BASE).replace(/\/+$/, '') },
      origin ? corsHeaders(origin) : {},
    );
  }

  if (!origin) {
    return json(403, { error: 'Origin tidak dibenarkan. Tambah dalam ALLOWED_ORIGINS.' });
  }

  const cors = corsHeaders(origin);

  try {
    if (request.method === 'GET' && url.pathname === '/v1/models') {
      const r = await upstream(env, 'GET', '/v1/models');
      return new Response(r.text, {
        status: r.status,
        headers: { ...cors, 'Content-Type': r.contentType, 'Cache-Control': 'no-store' },
      });
    }

    if (request.method === 'POST' && url.pathname === '/v1/chat/completions') {
      const maxBody = Math.max(1, Number(env.MAX_BODY_BYTES) || DEFAULT_MAX_BODY);
      const declared = Number(request.headers.get('content-length') || 0);
      if (declared > maxBody) {
        return json(413, { error: 'Badan permintaan terlalu besar' }, cors);
      }

      const text = await request.text();
      if (new TextEncoder().encode(text).length > maxBody) {
        return json(413, { error: 'Badan permintaan terlalu besar' }, cors);
      }

      let body: Record<string, unknown>;
      try {
        body = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return json(400, { error: 'JSON tidak sah' }, cors);
      }

      if (typeof body.model !== 'string' || !Array.isArray(body.messages)) {
        return json(400, { error: 'model & messages diperlukan' }, cors);
      }

      const allowed = listOf(env.ALLOWED_MODELS);
      if (allowed.length && !allowed.includes(body.model)) {
        return json(400, { error: `Model tidak dibenarkan: ${body.model}` }, cors);
      }

      const cap = Math.max(1, Number(env.MAX_TOKENS) || DEFAULT_MAX_TOKENS);
      const requested = Number(body.max_tokens) || 1024;
      body.stream = false;
      body.max_tokens = Math.min(Math.max(1, requested), cap);

      const r = await upstream(env, 'POST', '/v1/chat/completions', JSON.stringify(body));
      return new Response(r.text, {
        status: r.status,
        headers: { ...cors, 'Content-Type': r.contentType, 'Cache-Control': 'no-store' },
      });
    }

    return json(404, { error: 'Laluan tidak dibenarkan' }, cors);
  } catch (e) {
    const err = e as Error & { status?: number };
    return json(err.status || 502, { error: String(err.message || err) }, cors);
  }
}

export default {
  fetch: (request: Request, env: Env) => handleRequest(request, env),
};
