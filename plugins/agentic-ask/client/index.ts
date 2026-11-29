import type { AppContext, Plugin } from '../../../src/core/types';
import { h } from '../../../src/ui/dom';
import { ICONS } from '../../../src/ui/hud';
import { S } from '../../../src/workers/protocol';
import { runAgent, type Msg } from './agent';
import { DEFAULTS, PRESET_MODELS, key } from './config';

const plugin: Plugin = {
  id: 'agentic-ask',
  name: 'Agentic Ask',
  setup(app: AppContext) {
    const history: Msg[] = [];
    const get = <T,>(k: keyof typeof DEFAULTS) => app.settings.get<T>(key(k), DEFAULTS[k] as unknown as T);
    const set = (k: keyof typeof DEFAULTS, v: unknown) => app.settings.set(key(k), v);

    app.hud.addDockButton('Tanya', ICONS.chat, () => openChat());

    const locked = () =>
      app.driver.mode === 'gps' && app.nav.state[S.SPEED] > 5 && !get<boolean>('allowWhileMoving');

    function openChat() {
      const log = h('div', { class: 'chat-log', 'aria-live': 'polite' });
      const lockNote = h('p', { class: 'lock', hidden: true }, 'Dikunci semasa bergerak. Berhenti dahulu, atau minta penumpang menggunakannya.');
      const input = h('input', { type: 'text', placeholder: 'Contoh: berapa jauh lagi?', enterKeyHint: 'send', autocomplete: 'off' });
      const send = h('button', { type: 'button', class: 'primary' }, 'Hantar');
      let ctl: AbortController | null = null;

      const add = (cls: string, text: string) => {
        log.append(h('div', { class: `msg ${cls}` }, text));
        log.scrollTop = log.scrollHeight;
      };
      history.forEach((m) => {
        if (m.role === 'user' && m.content) add('user', m.content);
        else if (m.role === 'assistant' && m.content) add('bot', m.content);
      });

      const refreshLock = () => {
        const l = locked();
        lockNote.hidden = !l;
        input.disabled = l;
        send.disabled = l;
      };
      refreshLock();
      const lockTimer = window.setInterval(() => {
        if (!log.isConnected) { clearInterval(lockTimer); ctl?.abort(); return; }
        refreshLock();
      }, 1000);

      async function ask() {
        const q = input.value.trim();
        if (!q || locked()) return;
        if (ctl) { ctl.abort(); return; }
        input.value = '';
        add('user', q);
        history.push({ role: 'user', content: q });
        ctl = new AbortController();
        send.textContent = 'Henti';
        try {
          await runAgent({
            proxyUrl: get<string>('proxyUrl'),
            model: get<string>('model'),
            temperature: get<number>('temperature'),
            maxSteps: get<number>('maxSteps'),
            system: get<string>('system'),
            tools: get<boolean>('useTools') ? app.tools : null,
            history,
            signal: ctl.signal,
            onEvent: (e) => {
              if (e.type === 'tool') add('tool', `⚙ ${e.name}`);
              else {
                add('bot', e.text);
                if (get<boolean>('speak') && 'speechSynthesis' in window) {
                  const u = new SpeechSynthesisUtterance(e.text);
                  u.lang = 'ms-MY';
                  speechSynthesis.cancel();
                  speechSynthesis.speak(u);
                }
              }
            },
          });
        } catch (e) {
          if ((e as Error).name === 'AbortError') add('tool', 'Dihentikan.');
          else add('err', `${(e as Error).message}\nSemak proksi (npm run proxy) dan tetapan.`);
        } finally {
          ctl = null;
          send.textContent = 'Hantar';
        }
      }
      send.addEventListener('click', ask);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') void ask(); });

      const body = h('div', { class: 'form' },
        log, lockNote,
        h('div', { class: 'chat-input' }, input, send),
        h('div', { class: 'row' },
          h('button', { type: 'button', onclick: () => { history.length = 0; log.replaceChildren(); } }, 'Kosongkan'),
          h('button', { type: 'button', onclick: () => { app.hud.openSheet('Tetapan Agentic Ask', settingsForm()); } }, 'Tetapan')));
      app.hud.openSheet('Tanya', body);
    }

    function settingsForm() {
      const status = h('p', { class: 'muted' }, '');
      const proxy = h('input', { type: 'url', value: get<string>('proxyUrl'), onchange: (e: Event) => set('proxyUrl', (e.target as HTMLInputElement).value.trim()) });
      const models = h('datalist', { id: 'agentic-models' }, ...PRESET_MODELS.map((m) => h('option', { value: m })));
      const model = h('input', { type: 'text', value: get<string>('model'), onchange: (e: Event) => set('model', (e.target as HTMLInputElement).value.trim()) });
      model.setAttribute('list', 'agentic-models');
      const temp = h('input', { type: 'number', min: 0, max: 1.5, step: 0.1, value: get<number>('temperature'), onchange: (e: Event) => set('temperature', Number((e.target as HTMLInputElement).value)) });
      const steps = h('input', { type: 'number', min: 1, max: 8, step: 1, value: get<number>('maxSteps'), onchange: (e: Event) => set('maxSteps', Math.min(8, Math.max(1, Number((e.target as HTMLInputElement).value)))) });
      const check = (label: string, k: keyof typeof DEFAULTS) =>
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: get<boolean>(k), onchange: (e: Event) => set(k, (e.target as HTMLInputElement).checked) }), h('span', {}, label));
      const system = h('textarea', { value: get<string>('system'), onchange: (e: Event) => set('system', (e.target as HTMLTextAreaElement).value) });

      const test = h('button', { type: 'button', onclick: async () => {
        status.textContent = 'Menguji…';
        try {
          const r = await fetch(`${get<string>('proxyUrl').replace(/\/+$/, '')}/health`);
          status.textContent = r.ok ? '✓ Proksi bersambung' : `Proksi balas ${r.status}`;
        } catch { status.textContent = 'Tidak dapat sambung. Jalankan: npm run proxy'; }
      } }, 'Uji sambungan');

      const load = h('button', { type: 'button', onclick: async () => {
        status.textContent = 'Memuatkan senarai model…';
        try {
          const r = await fetch(`${get<string>('proxyUrl').replace(/\/+$/, '')}/v1/models`);
          const j = await r.json();
          const ids: string[] = (j.data ?? []).map((m: { id: string }) => m.id).sort();
          models.replaceChildren(...ids.map((m) => h('option', { value: m })));
          status.textContent = `${ids.length} model. Taip dalam kotak Model untuk tapis. Tidak semua menyokong alat (tool calling).`;
        } catch { status.textContent = 'Gagal memuatkan senarai model.'; }
      } }, 'Muat senarai model');

      return h('div', { class: 'form' },
        h('label', {}, h('span', {}, 'URL proksi'), proxy),
        h('label', {}, h('span', {}, 'Model (NVIDIA)'), model, models),
        h('div', { class: 'row' }, test, load), status,
        h('label', {}, h('span', {}, 'Suhu (0–1.5)'), temp),
        h('label', {}, h('span', {}, 'Langkah alat maksimum'), steps),
        check('Benarkan model guna alat aplikasi', 'useTools'),
        check('Baca jawapan dengan suara', 'speak'),
        check('Benarkan semasa kenderaan bergerak (penumpang)', 'allowWhileMoving'),
        h('label', {}, h('span', {}, 'Arahan sistem'), system),
        h('button', { type: 'button', onclick: () => {
          (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).forEach((k) => localStorage.removeItem(`navi.${key(k)}`));
          app.hud.toast('Tetapan dikembalikan. Buka semula.');
        } }, 'Pulihkan lalai'));
    }
  },
};

export default plugin;
