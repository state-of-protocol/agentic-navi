import { DR_TICK_MS, Navigator, type NavState } from '../core/navigator';
import { S, type FromWorker, type ToWorker } from './protocol';

/**
 * Adapter nipis: worker hanya menyampaikan mesej.
 * Semua logik navigasi berada dalam Navigator (boleh diuji, boleh direplay).
 */
const ctx = self as unknown as {
  postMessage(m: FromWorker, t?: Transferable[]): void;
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
};

const nav = new Navigator({
  onRoute: (r) => ctx.postMessage({ type: 'route-info', length: r.length, maneuvers: r.maneuvers }),
  onState: (s: NavState) => {
    const out = new Float64Array(S.SIZE);
    out[S.LON] = s.lon;
    out[S.LAT] = s.lat;
    out[S.BEARING] = s.bearing;
    out[S.SPEED] = s.speed;
    out[S.TO_NEXT] = s.toNext;
    out[S.NEXT_KIND] = s.nextKind;
    out[S.STATUS] = s.status;
    out[S.REMAINING] = s.remaining;
    out[S.SEG] = s.seg;
    out[S.ALONG] = s.along;
    ctx.postMessage({ type: 'state', buf: out }, [out.buffer]);
  },
});

setInterval(() => nav.drTick(), DR_TICK_MS);

ctx.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'route') nav.setRoute(m.coords);
  else if (m.type === 'fix') nav.fix(m.fix);
};
