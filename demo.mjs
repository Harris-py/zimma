// Starts the whole demo: server (4200), Demo Dispatch (4100), dashboards (5173). Stop with Ctrl+C.
// node demo.mjs          keep yesterday's data
// node demo.mjs --lan    phones on the same Wi-Fi can open the dashboards and the location link
// node demo.mjs --fresh  start clean (removes only the two demo databases)
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

const root = new URL('.', import.meta.url).pathname;
if (process.argv.includes('--fresh')) for (const d of ['server', 'partner-demo']) rmSync(`${root}${d}/.data`, { recursive: true, force: true });
// Voice notes become text only if the voice engine is running on 4300 (docs/VOICE.md). Set VOICE_AI_URL= to turn it off.
// Invented keys for this laptop only. The server ignores them in production.
const env = { PARTNER_DEMO_KEY: 'zk_FAKE_dev_only_demo_dispatch', PARTNER_DEMO_SECRET: 'FAKE_dev_only_signing_secret', VOICE_AI_URL: 'http://127.0.0.1:4300', ...process.env };
delete env.PORT;
const ip = Object.values(networkInterfaces()).flat().find(a => a.family === 'IPv4' && !a.internal)?.address ?? 'LAPTOP-IP';
if (process.argv.includes('--lan')) Object.assign(env, { PUBLIC_URL: env.PUBLIC_URL ?? `http://${ip}:5173` });
const kids = [['server', ['start']], ['partner-demo', ['start']], ['dashboard', ['run', 'dev', ...(process.argv.includes('--lan') ? ['--', '--host'] : [])]]].map(([dir, args]) => {
  const p = spawn('npm', args, { cwd: root + dir, env, detached: true });
  for (const s of [p.stdout, p.stderr]) s.on('data', b => String(b).split('\n').filter(l => l.trim()).forEach(l => console.log(`[${dir}] ${l}`)));
  p.on('exit', c => { if (!stopping) console.log(`[${dir}] STOPPED (${c})`); });
  return p;
});
let stopping = false;
const stop = () => { stopping = true; for (const p of kids) try { process.kill(-p.pid); } catch {} process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
console.log(`Dashboards   ${env.PUBLIC_URL ?? 'http://localhost:5173'}   PIN: demo\nOther system http://localhost:4100\nPhone app    server address http://${ip}:4200`);
