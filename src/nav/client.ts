import { S, type Fix, type FromWorker, type ToWorker } from '../workers/protocol';

/** Jambatan UI ↔ nav.worker. Keadaan terkini disalin ke satu Float64Array tetap. */
export class NavClient {
  private worker: Worker;
  readonly state = new Float64Array(S.SIZE);
  /** performance.now() semasa keadaan terakhir diterima */
  stateTs = 0;
  hasState = false;
  routeLength = 0;
  maneuvers = 0;
  private subs = new Set<() => void>();

  constructor() {
    this.worker = new Worker(new URL('../workers/nav.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'state') {
        this.state.set(m.buf);
        this.stateTs = performance.now();
        this.hasState = true;
        this.subs.forEach((f) => f());
      } else {
        this.routeLength = m.length;
        this.maneuvers = m.maneuvers;
      }
    };
  }

  private send(m: ToWorker) {
    this.worker.postMessage(m);
  }
  setRoute(coords: [number, number][] | null) {
    this.hasState = false;
    this.send({ type: 'route', coords });
  }
  fix(fix: Fix) {
    this.send({ type: 'fix', fix });
  }
  onState(fn: () => void) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }
}
