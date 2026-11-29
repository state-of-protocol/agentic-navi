import { h, icon } from './dom';
import { KIND, STATUS } from '../workers/protocol';

export const ICONS = {
  straight: 'M12 20V5M6 11l6-6 6 6',
  left: 'M18 20v-7a4 4 0 0 0-4-4H6M10 5L5 9l5 4',
  right: 'M6 20v-7a4 4 0 0 1 4-4h8M14 5l5 4-5 4',
  arrive: 'M6 21V4M6 5h11l-2 4 2 4H6',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
  chat: 'M4 5h16v11H9l-5 4z',
} as const;

export function fmtDist(m: number): string {
  if (m >= 10000) return `${Math.round(m / 1000)} km`;
  if (m >= 1000) return `${(m / 1000).toFixed(1)} km`;
  const r = m < 100 ? 10 : 50;
  return `${Math.max(0, Math.round(m / r) * r)} m`;
}

const BANNER = {
  [KIND.NONE]: { icon: ICONS.straight, text: 'Terus' },
  [KIND.LEFT]: { icon: ICONS.left, text: 'Belok kiri' },
  [KIND.RIGHT]: { icon: ICONS.right, text: 'Belok kanan' },
  [KIND.ARRIVE]: { icon: ICONS.arrive, text: 'Tiba di destinasi' },
} as const;

const STATUS_TEXT: Record<number, string> = {
  [STATUS.DEAD_RECKONING]: 'Isyarat GPS hilang — anggaran',
  [STATUS.OFF_ROUTE]: 'Keluar laluan',
  [STATUS.FREE]: 'Mod bebas',
};

export interface Hud {
  setBanner(kind: number, meters: number, visible: boolean): void;
  setSpeed(kmh: number): void;
  setTrip(remainingM: number, etaMin: number, visible: boolean): void;
  setStatus(status: number): void;
  /** Mesej GPS berterusan (menunggu / kebenaran disekat). null = sembunyi. */
  setGpsState(text: string | null): void;
  addDockButton(label: string, svgPath: string, onClick: () => void): HTMLButtonElement;
  openSheet(title: string, content: HTMLElement): { close(): void };
  toast(msg: string): void;
}

export function createHud(root: HTMLElement): Hud {
  const bannerIcon = h('span', { class: 'banner-icon' });
  const bannerDist = h('span', { class: 'banner-dist num' });
  const bannerText = h('span', { class: 'banner-text' });
  const banner = h('div', { class: 'banner', hidden: true, role: 'status', 'aria-live': 'polite' },
    bannerIcon, h('div', { class: 'banner-copy' }, bannerDist, bannerText));

  const status = h('div', { class: 'status', hidden: true, role: 'status' });
  const gpsState = h('div', { class: 'status gps-state', hidden: true, role: 'status', 'aria-live': 'polite' });
  const arrow = h('div', { class: 'vehicle', 'aria-hidden': 'true' });
  const arrowSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  arrowSvg.setAttribute('viewBox', '0 0 48 48');
  arrowSvg.setAttribute('width', '44');
  arrowSvg.setAttribute('height', '44');
  const arrowPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  arrowPath.setAttribute('d', 'M24 4 40 42 24 34 8 42Z');
  arrowPath.setAttribute('fill', '#00E5FF');
  arrowPath.setAttribute('stroke', '#003F4A');
  arrowPath.setAttribute('stroke-width', '3');
  arrowPath.setAttribute('stroke-linejoin', 'round');
  arrowSvg.append(arrowPath);
  arrow.append(arrowSvg);

  const speedVal = h('span', { class: 'speed-val num' }, '0');
  const tripDist = h('span', { class: 'trip-dist num' }, '—');
  const tripEta = h('span', { class: 'trip-eta num' }, '');
  const actions = h('div', { class: 'actions' });
  const dock = h('div', { class: 'dock' },
    h('div', { class: 'stats' },
      h('div', { class: 'speed' }, speedVal, h('span', { class: 'unit' }, 'km/j')),
      h('div', { class: 'trip' }, tripDist, tripEta)),
    actions);

  const sheetHost = h('div', { class: 'sheet-host' });
  const toastEl = h('div', { class: 'toast', hidden: true, role: 'status' });
  root.append(banner, status, gpsState, arrow, dock, sheetHost, toastEl);

  let toastTimer = 0;
  let lastBanner = '';

  return {
    setBanner(kind, meters, visible) {
      banner.hidden = !visible;
      if (!visible) return;
      const key = `${kind}|${fmtDist(meters)}`;
      if (key === lastBanner) return;
      lastBanner = key;
      const b = BANNER[kind as keyof typeof BANNER] ?? BANNER[KIND.NONE];
      bannerIcon.replaceChildren(icon(b.icon, 44));
      bannerDist.textContent = fmtDist(meters);
      bannerText.textContent = b.text;
    },
    setSpeed(kmh) {
      const t = String(Math.round(kmh));
      if (speedVal.textContent !== t) speedVal.textContent = t;
    },
    setTrip(remainingM, etaMin, visible) {
      tripDist.textContent = visible ? fmtDist(remainingM) : '—';
      tripEta.textContent = visible ? `${Math.max(1, Math.round(etaMin))} min` : '';
    },
    setStatus(s) {
      const t = STATUS_TEXT[s];
      status.hidden = !t;
      if (t) status.textContent = t;
    },
    setGpsState(text) {
      gpsState.hidden = !text;
      if (text) gpsState.textContent = text;
    },
    addDockButton(label, svgPath, onClick) {
      const b = h('button', { class: 'dock-btn', type: 'button', onclick: onClick }, icon(svgPath, 24), h('span', {}, label));
      actions.append(b);
      return b;
    },
    openSheet(title, content) {
      const close = () => {
        sheet.classList.remove('open');
        setTimeout(() => sheet.remove(), 220);
      };
      const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-label': title },
        h('div', { class: 'sheet-head' },
          h('h2', {}, title),
          h('button', { class: 'sheet-close', type: 'button', 'aria-label': 'Tutup', onclick: close }, '✕')),
        h('div', { class: 'sheet-body' }, content));
      sheetHost.replaceChildren(sheet);
      requestAnimationFrame(() => sheet.classList.add('open'));
      return { close };
    },
    toast(msg) {
      toastEl.textContent = msg;
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => (toastEl.hidden = true), 3500);
    },
  };
}
