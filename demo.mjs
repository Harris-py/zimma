// Starts the whole demo: server (4200), Demo Dispatch (4100), dashboards (5173). Stop with Ctrl+C.
// node demo.mjs          keep yesterday's data
// Other phones and laptops on the same Wi-Fi: open the address it prints, or scan the code on "Add a phone".
// node demo.mjs --dev    dashboards that reload when you change the code (slower)
// node demo.mjs --open   also open the control room in the browser
// node demo.mjs --fresh  start clean (removes only the two demo databases)
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

const root = new URL('.', import.meta.url).pathname;
if (Number(process.versions.node.split('.')[0]) < 22) { console.error('Zimma needs Node.js 22 or newer: https://nodejs.org'); process.exit(1); }
// First start: get what each part needs.
for (const d of ['server', 'dashboard', 'partner-demo']) if (!existsSync(`${root}${d}/node_modules`)) {
  console.log(`First start: getting ${d} ready…`);
  if (spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: root + d, stdio: 'inherit' }).status) { console.error(`Could not install ${d}. Check the internet and try again.`); process.exit(1); }
}
if (process.argv.includes('--fresh')) for (const d of ['server', 'partner-demo']) rmSync(`${root}${d}/.data`, { recursive: true, force: true });
// Voice notes become text only if the voice engine is running on 4300 (docs/VOICE.md). Set VOICE_AI_URL= to turn it off.
// Invented keys for this laptop only. The server ignores them in production.
const env = { PARTNER_DEMO_KEY: 'zk_FAKE_dev_only_demo_dispatch', PARTNER_DEMO_SECRET: 'FAKE_dev_only_signing_secret', VOICE_AI_URL: 'http://127.0.0.1:4300', ...process.env };
delete env.PORT;
const ip = Object.values(networkInterfaces()).flat().find(a => a.family === 'IPv4' && !a.internal)?.address ?? 'LAPTOP-IP';
const dev = process.argv.includes('--dev');
if (ip !== 'LAPTOP-IP') env.PUBLIC_URL ??= `http://${ip}:4200`;
// The finished screens open much faster than the developer ones. Build them again only when something changed.
const newest = dir => Math.max(0, ...readdirSync(root + dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => statSync(`${f.parentPath}/${f.name}`).mtimeMs));
const built = `${root}dashboard/dist/index.html`;
if (!dev && (!existsSync(built) || Math.max(newest('dashboard/src'), newest('shared')) > statSync(built).mtimeMs)) {
  console.log('Preparing the screens…');
  if (spawnSync('npm', ['run', 'build'], { cwd: root + 'dashboard', stdio: 'ignore' }).status) { console.error('Could not build the dashboards. Run npm run build in dashboard/.'); process.exit(1); }
}
const kids = [['server', ['start']], ['partner-demo', ['start']], ['dashboard', dev ? ['run', 'dev'] : ['exec', 'vite', 'preview']]].map(([dir, args]) => {
  const p = spawn('npm', args, { cwd: root + dir, env, detached: true });
  for (const s of [p.stdout, p.stderr]) s.on('data', b => String(b).split('\n').filter(l => l.trim()).forEach(l => console.log(`[${dir}] ${l}`)));
  p.on('exit', c => { if (!stopping) console.log(`[${dir}] STOPPED (${c})`); });
  return p;
});
let stopping = false;
const stop = () => { stopping = true; for (const p of kids) try { process.kill(-p.pid); } catch {} process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
console.log(`Dashboards   http://localhost:5173   PIN: demo\nOther devices on this Wi-Fi   http://${ip}:4200\nAdd a phone  http://localhost:5173/?join\nOther system http://localhost:4100`);

if (process.argv.includes('--open')) (async () => {
  for (let i = 0; i < 120; i++) { try { if ((await fetch('http://localhost:4200')).ok) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
  spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', ['http://localhost:4200'], { stdio: 'ignore' }).on('error', () => {});
})();
