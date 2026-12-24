import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { openDb, SPOTS } from './db.ts';
import { drive, jobDone, jobs, newJob, onScene, sendVehicle, UserError, vehicles } from './desk.ts';
import { background, Connector, type LinkOptions, verifySignature } from './sync.ts';
import { type Change, COMPLAINT_LIST } from './translate.ts';

export interface AppOptions extends LinkOptions { file: string; port: number; timers?: boolean; speed?: number }

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 100_000) throw new UserError('Too big.');
    parts.push(chunk as Buffer);
  }
  return Buffer.concat(parts);
}
const send = (res: ServerResponse, status: number, body: unknown) =>
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));

export async function startApp(opt: AppOptions) {
  const db = openDb(opt.file);
  const listeners = new Set<ServerResponse>();
  let dirty = false;
  const changed = () => {
    if (dirty) return;
    dirty = true;
    setTimeout(() => { dirty = false; for (const res of listeners) res.write('data: change\n\n'); }, 100);
  };
  const link = new Connector(db, opt, changed);
  const page = () => readFileSync(new URL('../public/index.html', import.meta.url));

  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url ?? '/', 'http://x').pathname;
      // Refuse other host names, so a web page cannot reach this desk by DNS rebinding.
      if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(req.headers.host ?? '')) return send(res, 403, { error: 'Local use only.' });
      if (req.method === 'POST' && path === '/hooks/zimma') {
        if (!LOOPBACK.has(req.socket.remoteAddress ?? '')) return send(res, 403, { error: 'Local use only.' });
        if (!link.online) return send(res, 503, { error: 'Demo Dispatch is offline.' });
        const raw = await readBody(req);
        const h = (name: string) => String(req.headers[name] ?? '');
        if (!verifySignature(opt.secret, h('x-zimma-time'), raw, h('x-zimma-signature'))) return send(res, 401, { error: 'Bad signature or time.' });
        let c: Change;
        try { c = JSON.parse(raw.toString('utf8')) as Change; } catch { return send(res, 400, { error: 'Not JSON.' }); }
        if (!h('x-zimma-id') || !Number.isInteger(c?.seq)) return send(res, 400, { error: 'Missing id or seq.' });
        return send(res, 200, { result: await link.webhook(h('x-zimma-id'), c) });
      }
      if (req.method === 'GET' && path === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page());
      if (req.method === 'GET' && path === '/api/state') {
        return send(res, 200, { jobs: jobs(db), vehicles: vehicles(db), link: link.status(), spots: SPOTS.map(s => s.name), complaints: COMPLAINT_LIST });
      }
      if (req.method === 'GET' && path === '/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        res.write('data: change\n\n');
        listeners.add(res);
        return void req.on('close', () => listeners.delete(res));
      }
      if (req.method === 'POST' && path.startsWith('/api/')) {
        // A JSON content type forces a preflight, which blocks posts from other web pages.
        if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON only.' });
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}') as Record<string, unknown>;
        if (path === '/api/jobs') newJob(db, link, body);
        else if (path === '/api/send') sendVehicle(db, link, String(body.job_no), String(body.vehicle_code));
        else if (path === '/api/onscene') onScene(db, link, String(body.job_no));
        else if (path === '/api/done') jobDone(db, link, String(body.job_no));
        else if (path === '/api/online') background(link.setOnline(body.on === true));
        else return send(res, 404, { error: 'No such action.' });
        changed();
        return send(res, 200, { ok: true });
      }
      send(res, 404, { error: 'Not found.' });
    } catch (e) {
      if (e instanceof UserError) return send(res, 400, { error: e.message });
      console.error(e);
      if (!res.headersSent) send(res, 500, { error: 'Something went wrong.' });
    }
  });

  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(opt.port, '127.0.0.1', resolve); });

  const timers: NodeJS.Timeout[] = [];
  const every = (ms: number, fn: () => void) => timers.push(setInterval(() => {
    try { fn(); } catch (e) { console.error('Timer task failed:', e); }
  }, ms));
  if (opt.timers !== false) {
    const speed = opt.speed ?? 120; // metres per second, faster than real so a demo is watchable
    let tick = 0;
    const moved = new Set<string>();
    every(500, () => {
      for (const code of drive(db, speed / 2)) moved.add(code);
      if (moved.size) changed();
      if (++tick % 4 === 0) { for (const code of moved) link.sendUnit(code); moved.clear(); }
    });
    // Slow on purpose: Zimma allows 120 calls a minute.
    every(10_000, () => background(link.health().then(() => link.pump())));
    every(30_000, () => background(link.catchUp()));
  }
  for (const v of vehicles(db)) link.sendUnit(v.vehicle_code);
  const ready = link.wake().catch(e => console.error('Start-up catch up failed:', e));

  return {
    db, link, ready,
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    async close() {
      link.stop();
      timers.forEach(clearInterval);
      for (const res of listeners) res.end();
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      db.close();
    },
  };
}
