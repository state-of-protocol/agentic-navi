import type { ToolRegistry } from '../../../src/core/tools';

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}
export interface Msg {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export type AgentEvent =
  | { type: 'tool'; name: string; args: unknown; result: unknown }
  | { type: 'answer'; text: string };

export interface AgentOptions {
  proxyUrl: string;
  model: string;
  temperature: number;
  maxSteps: number;
  system: string;
  tools: ToolRegistry | null;
  history: Msg[];
  onEvent: (e: AgentEvent) => void;
  signal?: AbortSignal;
}

const MAX_TOOL_RESULT_CHARS = 4000;

function safeParse(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s || '{}');
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Gelung agen: model → (alat → model)* → jawapan. Berhenti pada maxSteps. Mutasi `history`. */
export async function runAgent(o: AgentOptions): Promise<void> {
  const toolDefs = o.tools?.list().map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));

  for (let step = 0; step < o.maxSteps; step++) {
    const res = await fetch(`${o.proxyUrl.replace(/\/+$/, '')}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: o.signal,
      body: JSON.stringify({
        model: o.model,
        temperature: o.temperature,
        // Model penaakulan (nemotron, minimax) guna sebahagian token untuk reasoning_content;
        // 1024 terlalu ketat untuk satu pusingan alat.
        max_tokens: 2048,
        messages: [{ role: 'system', content: o.system }, ...o.history],
        ...(toolDefs?.length ? { tools: toolDefs, tool_choice: 'auto' } : {}),
      }),
    });
    const raw = await res.text();
    if (!res.ok) {
      let detail = raw;
      try {
        const j = JSON.parse(raw);
        detail = j.error?.message ?? j.detail ?? j.error ?? raw;
      } catch { /* teks biasa */ }
      throw new Error(`${res.status}: ${String(detail).slice(0, 300)}`);
    }
    const msg = JSON.parse(raw).choices?.[0]?.message as
      | { content?: string | null; tool_calls?: ToolCall[] }
      | undefined;
    if (!msg) throw new Error('Respons model kosong');

    o.history.push({ role: 'assistant', content: msg.content ?? null, tool_calls: msg.tool_calls });

    if (!msg.tool_calls?.length) {
      o.onEvent({ type: 'answer', text: (msg.content ?? '').trim() || '(tiada jawapan)' });
      return;
    }

    for (const call of msg.tool_calls) {
      const args = safeParse(call.function.arguments);
      let result: unknown;
      try {
        result = await o.tools!.call(call.function.name, args);
      } catch (e) {
        result = { error: (e as Error).message };
      }
      o.onEvent({ type: 'tool', name: call.function.name, args, result });
      o.history.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(result ?? null).slice(0, MAX_TOOL_RESULT_CHARS),
      });
    }
  }
  o.onEvent({ type: 'answer', text: 'Terlalu banyak langkah alat — cuba soalan yang lebih ringkas.' });
}
