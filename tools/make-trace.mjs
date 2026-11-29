/**
 * Jana trace sintetik deterministik dengan ground truth.
 *
 * Setiap fix = truth + hingar Gaussian(sigma). Jadi ralat enjin boleh diukur
 * terhadap kebenaran, bukan terhadap route (yang enjin sendiri paksa).
 *
 * Guna:
 *   node tools/make-trace.mjs --out tests/fixtures/demo-trace.jsonl --n 120 --sigma 4
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`/-${name}`);
  const j = argv.indexOf(`--${name}`);
  const k = i >= 0 ? i : j;
  return k >= 0 && argv[k + 1] ? argv[k + 1] : fallback;
};

const out = resolve(arg('out', 'tests/fixtures/demo-trace.jsonl'));
const seed0 = Number(arg('seed', 42));
const n = Number(arg('n', 120));
const sigma = Number(arg('sigma', 4));
const speed = Number(arg('speed', 14));
const ts0 = 1_700_000_000_000;
const LAT0 = 3.0449;
const LON0 = 101.4455;
const KY = 110_540;
const KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180);

function rng(seed) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const r = rng(seed0);
const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

const waypoints = [
  [0, 0], [1800, 0], [1800, 1500], [3600, 1500],
  [3600, 300], [6000, 300], [6000, 2400], [8000, 2400],
];

const xy = [];
const step = 10;
for (let i = 0; i < waypoints.length - 1; i++) {
  const [x1, y1] = waypoints[i];
  const [x2, y2] = waypoints[i + 1];
  const k = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / step));
  for (let j = 0; j < k; j++) xy.push([x1 + ((x2 - x1) * j) / k, y1 + ((y2 - y1) * j) / k]);
}
xy.push(waypoints.at(-1));

const route = xy.map(([x, y]) => [LON0 + x / KX, LAT0 + y / KY]);

const cum = [0];
for (let i = 1; i < xy.length; i++) cum.push(cum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
const total = cum.at(-1);

const lines = [JSON.stringify({ t: 'meta', version: 1, route, label: 'demo-synthetic', sigma })];

for (let k = 0; k < n; k++) {
  const along = Math.min(total, speed * k);
  let i = 1;
  while (i < cum.length - 1 && cum[i] < along) i++;
  const seg = cum[i] - cum[i - 1] || 1;
  const t = (along - cum[i - 1]) / seg;
  const tx = xy[i - 1][0] + (xy[i][0] - xy[i - 1][0]) * t;
  const ty = xy[i - 1][1] + (xy[i][1] - xy[i - 1][1]) * t;

  // Kebenaran diterbitkan balik melalui route (bukan x/y mentah) supaya
  // penguji tidak berkongsi dengan apa yang enjin "nampak".
  const truthLon = route[i - 1][0] + (route[i][0] - route[i - 1][0]) * t;
  const truthLat = route[i - 1][1] + (route[i][1] - route[i - 1][1]) * t;

  lines.push(
    JSON.stringify({
      t: 'fix',
      fix: {
        lon: +(truthLon + (gauss() * sigma) / KX).toFixed(9),
        lat: +(truthLat + (gauss() * sigma) / KY).toFixed(9),
        acc: +(4 + Math.abs(gauss())).toFixed(2),
        speed: +(speed + gauss() * 0.5).toFixed(3),
        heading: +(((90 + gauss() * 3) % 360 + 360) % 360).toFixed(3),
        ts: ts0 + k * 1000,
      },
      truth: { lon: +truthLon.toFixed(9), lat: +truthLat.toFixed(9), along: +along.toFixed(3) },
    }),
  );
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, lines.join('\n') + '\n');
console.log(`trace: ${out} (${route.length} titik, ${n} fix, sigma ${sigma} m, truth along)`);

