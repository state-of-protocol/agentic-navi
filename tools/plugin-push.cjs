/* Pelancar plugin "git push one touch".
   Baca plugins.config.json → cari folder plugin → jalankan push.js dengan PUSH_ROOT = folder projek ini.
   Guna: npm run push -- "mesej commit"   atau klik dua kali push.bat */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const PROJECT = path.resolve(__dirname, '..');
const cfg = JSON.parse(fs.readFileSync(path.join(PROJECT, 'plugins.config.json'), 'utf8'));
const p = cfg.plugins.find((x) => x.id === 'git-push-one-touch');

function die(m) {
  console.error('\n❌ ' + m);
  process.exit(1);
}

if (!p) die('Plugin git-push-one-touch tiada dalam plugins.config.json');
if (p.enabled === false) die('Plugin git-push-one-touch dimatikan dalam plugins.config.json');

const dir = path.resolve(PROJECT, p.path);
const entry = path.join(dir, p.entry || 'push.js');
if (!fs.existsSync(entry)) die(`Fail plugin tiada: ${entry}\nSemak "path" dalam plugins.config.json`);

/* Jika push.js plugin belum ditampal PUSH_ROOT, ia akan push folder plugin — bukan projek. Amaran awal. */
if (!/PUSH_ROOT/.test(fs.readFileSync(entry, 'utf8'))) {
  die(
    'push.js pada path ini belum menyokong PUSH_ROOT, jadi ia akan push folder plugin, bukan projek.\n' +
    'Ganti baris:  const ROOT = __dirname;\n' +
    'dengan:       const ROOT = process.env.PUSH_ROOT ? path.resolve(process.env.PUSH_ROOT) : __dirname;'
  );
}

console.log(`🔌 Plugin: ${p.id}\n📂 Projek: ${PROJECT}\n`);
const r = spawnSync(process.execPath, [entry, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, PUSH_ROOT: PROJECT },
});
process.exit(r.status ?? 1);
