import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleRequest, type Env } from '../worker/src/index';

const ORIGIN = 'https://state-of-protocol.github.io';

const env: Env = {
  NVIDIA_API_KEY: 'test-key',
  NVIDIA_BASE_URL: 'https://upstream.test',
  ALLOWED_ORIGINS: ORIGIN,
  ALLOWED_MODELS: 'nvidia/nemotron-3.5-lightning-30b-a3b,mistralai/mistral-large-4-1t-a52b',
  MAX_TOKENS: '4096',
  RETRY_BASE_MS: '1',
};

function req(path: string, init: RequestInit = {}): Request {
  return new Request('https://proxy.test' + path, init);
}

function chat(body: unknown): Request {
  return req('/v1/chat/completions', {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('worker proksi agentic', () => {
  it('/health tanpa Origin', async () => {
    const r = await handleRequest(req('/health'), env);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, upstream: 'https://upstream.test' });
  });

  it('tolak origin asing dan permintaan /v1 tanpa Origin', async () => {
    const asing = await handleRequest(
      req('/v1/models', { headers: { Origin: 'https://jahat.example' } }),
      env,
    );
    expect(asing.status).toBe(403);

    const tanpa = await handleRequest(req('/v1/models'), env);
    expect(tanpa.status).toBe(403);
  });

  it('preflight OPTIONS memberi header CORS', async () => {
    const r = await handleRequest(
      req('/v1/chat/completions', { method: 'OPTIONS', headers: { Origin: ORIGIN } }),
      env,
    );
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(r.headers.get('access-control-allow-methods')).toContain('POST');
  });

  it('/v1/models dihantar ke NVIDIA dengan kunci server', async () => {
    const upstream = vi.fn(async () =>
      new Response(JSON.stringify({ data: [{ id: 'model-a' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', upstream);

    const r = await handleRequest(req('/v1/models', { headers: { Origin: ORIGIN } }), env);

    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(await r.json()).toEqual({ data: [{ id: 'model-a' }] });
    expect(upstream).toHaveBeenCalledTimes(1);

    const [url, init] = upstream.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://upstream.test/v1/models');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-key' });
  });

  it('chat: stream dimatikan dan max_tokens dihadkan', async () => {
    const upstream = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(body.stream).toBe(false);
      expect(body.max_tokens).toBe(4096);
      return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', upstream);

    const r = await handleRequest(
      chat({
        model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        messages: [{ role: 'user', content: 'hai' }],
        max_tokens: 99999,
        stream: true,
      }),
      env,
    );

    expect(r.status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it('tolak model di luar senarai putih tanpa memanggil NVIDIA', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);

    const r = await handleRequest(
      chat({ model: 'mahal/ultra', messages: [{ role: 'user', content: 'hai' }] }),
      env,
    );

    expect(r.status).toBe(400);
    expect(await r.text()).toContain('Model tidak dibenarkan');
    expect(upstream).not.toHaveBeenCalled();
  });

  it('tolak badan terlalu besar', async () => {
    const r = await handleRequest(
      chat({ model: 'nvidia/nemotron-3.5-lightning-30b-a3b', messages: [], padding: 'x'.repeat(500) }),
      { ...env, MAX_BODY_BYTES: '100' },
    );
    expect(r.status).toBe(413);
  });

  it('JSON tidak sah', async () => {
    const r = await handleRequest(
      req('/v1/chat/completions', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: '{bukan json',
      }),
      env,
    );
    expect(r.status).toBe(400);
  });

  it('cuba semula selepas 429', async () => {
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('{"error":"had"}', { status: 429, headers: { 'retry-after': '0' } }),
      )
      .mockResolvedValueOnce(
        new Response('{"choices":[{"message":{"content":"ok"}}]}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', upstream);

    const r = await handleRequest(
      chat({ model: 'mistralai/mistral-large-4-1t-a52b', messages: [{ role: 'user', content: 'hai' }] }),
      env,
    );

    expect(r.status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it('kunci tiada → 500 tanpa memanggil rangkaian', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);

    const r = await handleRequest(
      chat({ model: 'mistralai/mistral-large-4-1t-a52b', messages: [] }),
      { ...env, NVIDIA_API_KEY: '' },
    );

    expect(r.status).toBe(500);
    expect(await r.text()).toContain('NVIDIA_API_KEY');
    expect(upstream).not.toHaveBeenCalled();
  });

  it('laluan tidak dibenarkan → 404', async () => {
    const r = await handleRequest(req('/admin', { headers: { Origin: ORIGIN } }), env);
    expect(r.status).toBe(404);
  });
});
