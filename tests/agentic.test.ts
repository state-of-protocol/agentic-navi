import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import { spawn, type ChildProcess } from 'node:child_process';
import { runAgent, type Msg } from '../plugins/agentic-ask/client/agent';
import { ToolRegistry } from '../src/core/tools';

/* NVIDIA palsu: 429 sekali, kemudian minta alat, kemudian beri jawapan. */
let upstream: http.Server;
let proxy: ChildProcess;
const seen: { auth?: string; bodies: any[] } = { bodies: [] };
let calls = 0;
const UP = 18901;
const PX = 18902;

beforeAll(async () => {
  upstream = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      calls++;
      seen.auth = req.headers.authorization;
      if (calls === 1) {
        res.writeHead(429, { 'retry-after': '0' });
        return res.end('{"error":"rate"}');
      }
      const body = JSON.parse(b);
      seen.bodies.push(body);
      const hasToolResult = body.messages.some((m: Msg) => m.role === 'tool');
      const msg = hasToolResult
        ? { role: 'assistant', content: 'Baki 1.2 km.' }
        : { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'get_nav_status', arguments: '{}' } }] };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: msg }] }));
    });
  });
  await new Promise<void>((r) => upstream.listen(UP, '127.0.0.1', () => r()));
  proxy = spawn(process.execPath, ['plugins/agentic-ask/server/proxy.cjs'], {
    env: { ...process.env, NVIDIA_API_KEY: 'nvapi-test', NVIDIA_BASE_URL: `http://127.0.0.1:${UP}`, AGENTIC_PORT: String(PX), PROXY_ENV_ROOT: '/nonexistent' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PX}/health`)).ok) return; } catch { /* belum sedia */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('proksi tidak bermula');
});

afterAll(() => { proxy?.kill(); upstream?.close(); });

describe('agentic-ask end-to-end (hulu palsu)', () => {
  it('429 → cuba semula → panggil alat → jawapan akhir; kunci dihantar oleh proksi sahaja', async () => {
    const tools = new ToolRegistry();
    tools.register({
      name: 'get_nav_status', description: 'status', parameters: { type: 'object', properties: {} },
      run: () => ({ remaining_m: 1200 }),
    });
    const history: Msg[] = [{ role: 'user', content: 'berapa jauh lagi?' }];
    const events: string[] = [];
    await runAgent({
      proxyUrl: `http://127.0.0.1:${PX}`, model: 'nvidia/nemotron-3.5-lightning-30b-a3b', temperature: 0.3, maxSteps: 4,
      system: 'uji', tools, history, onEvent: (e) => events.push(e.type === 'tool' ? `tool:${e.name}` : `answer:${e.text}`),
    });
    expect(events).toEqual(['tool:get_nav_status', 'answer:Baki 1.2 km.']);
    expect(calls).toBe(3); // 429 + minta alat + jawapan
    expect(seen.auth).toBe('Bearer nvapi-test');
    expect(seen.bodies[0].tools[0].function.name).toBe('get_nav_status');
    expect(history.at(-1)).toMatchObject({ role: 'assistant', content: 'Baki 1.2 km.' });
    const toolMsg = history.find((m) => m.role === 'tool')!;
    expect(JSON.parse(toolMsg.content!)).toEqual({ remaining_m: 1200 });
  });

  it('alat tidak wujud → ralat dihantar kembali kepada model, bukan crash', async () => {
    calls = 1; // lepasi cabang 429
    const tools = new ToolRegistry();
    const history: Msg[] = [{ role: 'user', content: 'x' }];
    await runAgent({
      proxyUrl: `http://127.0.0.1:${PX}`, model: 'm', temperature: 0, maxSteps: 3, system: 's', tools, history, onEvent: () => {},
    });
    const toolMsg = history.find((m) => m.role === 'tool')!;
    expect(JSON.parse(toolMsg.content!).error).toMatch(/Alat tiada/);
  });

  it('badan terlalu besar → 413 yang jelas', async () => {
    const r = await fetch(`http://127.0.0.1:${PX}/v1/chat/completions`, { method: 'POST', body: 'a'.repeat(300_000) });
    expect(r.status).toBe(413);
  });
});
