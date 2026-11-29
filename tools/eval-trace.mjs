#!/usr/bin/env node
/**
 * Penilai trace navigasi.
 *
 * Guna:
 *   node tools/eval-trace.mjs <trace.jsonl> [--json]
 *
 * Exit 1 jika ralat melebihi ambang.
 * Ambang boleh ubah melalui env:
 *   NAVI_MAX_STATE_CTE_P95 (lalai 2.5 m)
 *   NAVI_MAX_INPUT_CTE_P95 (lalai 15 m)
 *   NAVI_MAX_SNAP_P95      (lalai 15 m)
 *   NAVI_MAX_ATE_P95       (lalai 15 m)
 *   NAVI_MAX_HEADING_RMSE  (lalai 15 deg)
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const num = (name, fallback) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) ? v : fallback;
};

const THRESHOLDS = {
  stateCteP95: num('NAVI_MAX_STATE_CTE_P95', 2.5),
  truthP95: num('NAVI_MAX_TRUTH_P95', 12),
  ateUSP95: num('NAVI_MAX_ATE_US_P95', 12),
  inputCteP95: num('NAVI_MAX_INPUT_CTE_P95', 15),
  snapP95: num('NAVI_MAX_SNAP_P95', 15),
  headingRmse: num('NAVI_MAX_HEADING_RMSE', 15),
};

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const asJson = args.includes('--json');

if (!file) {
  console.error('Guna: node tools/eval-trace.mjs <trace.jsonl> [--json]');
  process.exit(1);
}

const viteEntry = resolve('node_modules/vite/dist/node/index.js');
const { createServer } = await import(pathToFileURL(viteEntry).href);

const server = await createServer({
  root: process.cwd(),
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'silent',
  optimizeDeps: { noDiscovery: true, include: [] },
});

const fmt = (n) => (Number.isFinite(n) ? n.toFixed(2) : 'n/a');

try {
  const { parseTrace } = await server.ssrLoadModule('/src/accuracy/trace.ts');
  const { replay } = await server.ssrLoadModule('/src/accuracy/replay.ts');

  const trace = parseTrace(readFileSync(file, 'utf8'));
  const r = replay(trace);
  const m = r.metrics;

  const fails = [
    { name: 'stateCTE p95', actual: m.stateCte.p95, max: THRESHOLDS.stateCteP95 },
    { name: 'inputCTE p95', actual: m.cte.p95, max: THRESHOLDS.inputCteP95 },
    { name: 'snap p95', actual: m.snap.p95, max: THRESHOLDS.snapP95 },
    { name: 'ATE US p95', actual: m.ateUS.p95, max: THRESHOLDS.ateUSP95 },
    { name: 'truth p95', actual: m.truth.p95, max: THRESHOLDS.truthP95 },
    { name: 'heading RMSE', actual: m.headingRmse, max: THRESHOLDS.headingRmse },
  ].filter((x) => !(x.actual <= x.max));

  const report = {
    label: trace.label ?? file,
    events: trace.events.length,
    samples: r.samples.length,
    drSamples: r.drSamples,
    metrics: m,
    thresholds: THRESHOLDS,
    fails,
  };

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Trace: ${report.label}`);
    console.log(
      `  route ${trace.route.length} titik | event ${report.events} | sample ${report.samples} | DR ${report.drSamples}`,
    );
    console.log(
      `  CTE input  p50 ${fmt(m.cte.p50)} p95 ${fmt(m.cte.p95)} p99 ${fmt(m.cte.p99)} max ${fmt(m.cte.max)} m`,
    );
    console.log(
      `  CTE state  p50 ${fmt(m.stateCte.p50)} p95 ${fmt(m.stateCte.p95)} p99 ${fmt(m.stateCte.p99)} max ${fmt(m.stateCte.max)} m`,
    );
    console.log(
      `  snap       p50 ${fmt(m.snap.p50)} p95 ${fmt(m.snap.p95)} p99 ${fmt(m.snap.p99)} max ${fmt(m.snap.max)} m`,
    );
    console.log(
      `  ATE US     p50 ${fmt(m.ateUS.p50)} p95 ${fmt(m.ateUS.p95)} p99 ${fmt(m.ateUS.p99)} max ${fmt(m.ateUS.max)} m`,
    );
    console.log(`  truth      p50 ${fmt(m.truth.p50)} p95 ${fmt(m.truth.p95)} p99 ${fmt(m.truth.p99)} max ${fmt(m.truth.max)} m`);
    console.log(
      `  within state 5m ${m.within['5']}% | 10m ${m.within['10']}% | 15m ${m.within['15']}% | 30m ${m.within['30']}%`,
    );

    if (fails.length) {
      console.error('\nAmbang GAGAL:');
      for (const f of fails) console.error(`  - ${f.name} = ${fmt(f.actual)} (maks ${f.max})`);
      process.exitCode = 1;
    } else {
      console.log('\nSemua ambang lulus.');
    }
  }
} finally {
  await server.close();
}



