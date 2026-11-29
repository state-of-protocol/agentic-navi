import type { Fix } from '../workers/protocol';

/** Kedudukan sebenar (RTK atau sintetik). `along` pilihan: jarak sepanjang route. */
export interface Truth {
  lon: number;
  lat: number;
  along?: number;
}

export type TraceEvent =
  | { t: 'fix'; fix: Fix; truth?: Truth }
  | { t: 'reset' };

/** Rekod input mentah - satu baris JSONL setiap fix/reset. */
export type TraceRecord =
  | { t: 'meta'; version: 1; route: [number, number][]; created?: number; label?: string }
  | TraceEvent;

export interface ParsedTrace {
  version: 1;
  route: [number, number][];
  label?: string;
  events: TraceEvent[];
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isLon = (v: unknown): v is number => isNum(v) && v >= -180 && v <= 180;
const isLat = (v: unknown): v is number => isNum(v) && v >= -90 && v <= 90;

function parseFix(raw: unknown): Fix | null {
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as Record<string, unknown>;
  if (!isLon(f.lon) || !isLat(f.lat) || !isNum(f.acc) || f.acc < 0 || !isNum(f.ts)) return null;

  const speed = f.speed === null || f.speed === undefined ? null : f.speed;
  const heading = f.heading === null || f.heading === undefined ? null : f.heading;
  if (speed !== null && !isNum(speed)) return null;
  if (heading !== null && !isNum(heading)) return null;

  return {
    lon: f.lon,
    lat: f.lat,
    acc: f.acc,
    speed: speed as number | null,
    heading: heading as number | null,
    ts: f.ts,
  };
}

function parseTruth(raw: unknown): Truth | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  if (!isLon(t.lon) || !isLat(t.lat)) return null;
  return {
    lon: t.lon,
    lat: t.lat,
    ...(isNum(t.along) ? { along: t.along } : {}),
  };
}

/** Sahkan dan normalisasi trace. Lempar dengan mesej jelas jika rosak. */
export function parseTrace(text: string): ParsedTrace {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) throw new Error('Trace kosong');

  let meta: ParsedTrace | null = null;

  lines.forEach((line, i) => {
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      throw new Error(`Trace baris ${i + 1}: JSON tidak sah`);
    }
    if (!raw || typeof raw !== 'object') throw new Error(`Trace baris ${i + 1}: bukan objek`);
    const r = raw as Record<string, unknown>;

    if (r.t === 'meta') {
      if (meta) throw new Error('Trace: meta berulang');
      if (r.version !== 1) throw new Error(`Trace: versi tidak disokong (${String(r.version)})`);
      if (!Array.isArray(r.route) || r.route.length < 2) throw new Error('Trace: route perlu >= 2 titik');

      const route = r.route.map((p, j) => {
        if (!Array.isArray(p) || p.length !== 2 || !isLon(p[0]) || !isLat(p[1])) {
          throw new Error(`Trace: route[${j}] bukan [lon, lat]`);
        }
        return [p[0], p[1]] as [number, number];
      });

      meta = {
        version: 1,
        route,
        label: typeof r.label === 'string' ? r.label : undefined,
        events: [],
      };
      return;
    }

    if (!meta) throw new Error(`Trace baris ${i + 1}: perlu meta dahulu`);

    if (r.t === 'fix') {
      const fix = parseFix(r.fix);
      if (!fix) throw new Error(`Trace baris ${i + 1}: fix tidak sah`);

      let truth: Truth | undefined;
      if (r.truth !== undefined) {
        truth = parseTruth(r.truth) ?? undefined;
        if (!truth) throw new Error(`Trace baris ${i + 1}: truth tidak sah`);
      }

      meta.events.push(truth ? { t: 'fix', fix, truth } : { t: 'fix', fix });
      return;
    }

    if (r.t === 'reset') {
      meta.events.push({ t: 'reset' });
      return;
    }

    throw new Error(`Trace baris ${i + 1}: jenis tidak dikenali "${String(r.t)}"`);
  });

  if (!meta) throw new Error('Trace tiada meta');
  return meta;
}

/** Serialisasi trace kepada JSONL. */
export function serializeTrace(trace: ParsedTrace): string {
  const lines: string[] = [JSON.stringify({ t: 'meta', version: 1, route: trace.route, label: trace.label })];
  for (const e of trace.events) {
    lines.push(JSON.stringify(e.t === 'reset' ? e : { t: 'fix', fix: e.fix, ...(e.truth ? { truth: e.truth } : {}) }));
  }
  return lines.join('\n') + '\n';
}


