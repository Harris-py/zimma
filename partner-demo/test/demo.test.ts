import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from '../src/app.ts';
import { drive, jobDone, jobs, newJob, sendVehicle, onScene, vehicles } from '../src/desk.ts';
import { verifySignature } from '../src/sync.ts';
import { type Change, emergencyBody, jobFieldsFromChange, patientFromChange, toComplaint, toJobState, toKind, unitBody } from '../src/translate.ts';

const KEY = 'zk_FAKE_test', SECRET = 'FAKE_test_secret';

async function fakeZimma() {
  const f = {
    url: '', down: false, limit: [] as number[], join: false, limitedAt: 0, times: [] as number[], respond: 'accepted', feed: [] as Change[],
    calls: [] as { method: string; path: string; body: any }[],
    emergencies: new Map<string, string>(), places: new Map<string, string>(),
    close: async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); },
  };
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const url = new URL(req.url!, 'http://x');
    const reply = (s: number, b: unknown) => res.writeHead(s, { 'content-type': 'application/json' }).end(JSON.stringify(b));
    if (f.down) return reply(503, { error: 'down' });
    if (req.headers['x-zimma-key'] !== KEY) return reply(401, { error: 'bad key' });
    if (url.pathname === '/v1/health') return reply(200, { ok: true, partner: 'Demo Dispatch', on: true });
    if (url.pathname === '/v1/changes') {
      const after = Number(url.searchParams.get('after'));
      const items = f.feed.filter(c => c.seq > after).slice(0, 2); // small pages to exercise `more`
      const next = items.at(-1)?.seq ?? after;
      return reply(200, { items, next, more: f.feed.some(c => c.seq > next) });
    }
    const retryAfter = f.limit.shift();
    if (retryAfter !== undefined) {
      f.limitedAt = Date.now();
      return void res.writeHead(429, { 'retry-after': String(retryAfter) }).end('{}');
    }
    const body = JSON.parse(raw);
    f.times.push(Date.now());
    f.calls.push({ method: req.method!, path: url.pathname, body });
    if (url.pathname === '/v1/emergencies') {
      const known = f.emergencies.get(body.external_id);
      // Like real Zimma: a second report at the same place joins the first emergency.
      const place = `${body.lat},${body.lng}`;
      const id = known ?? (f.join ? f.places.get(place) : undefined) ?? `z${f.emergencies.size + 1}`;
      f.places.set(place, id);
      f.emergencies.set(body.external_id, id);
      return reply(known ? 200 : 201, { zimma_id: id, code: `C-${id}`, status: 'open' });
    }
    if (url.pathname.endsWith('/respond')) return reply(200, { result: f.respond });
    return reply(200, { result: 'ok' });
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  f.url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return f;
}

async function setup(file = ':memory:', zimma?: Awaited<ReturnType<typeof fakeZimma>>) {
  const z = zimma ?? await fakeZimma();
  const app = await startApp({ file, port: 0, url: z.url, key: KEY, secret: SECRET, timers: false, backoffMs: [20], timeoutMs: 500 });
  await app.ready;
  return { z, app };
}
async function until(check: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise(r => setTimeout(r, 10));
  }
}
function hook(url: string, change: Change, o: { id?: string; time?: number; secret?: string; raw?: string } = {}) {
  const raw = o.raw ?? JSON.stringify(change);
  const time = String(o.time ?? Math.floor(Date.now() / 1000));
  return fetch(`${url}/hooks/zimma`, {
    method: 'POST', body: raw,
    headers: { 'x-zimma-id': o.id ?? randomUUID(), 'x-zimma-time': time, 'x-zimma-signature': 'v1=' + createHmac('sha256', o.secret ?? SECRET).update(`${time}.${JSON.stringify(change)}`).digest('hex') },
  });
}
const opened = (seq: number, id: string, extra: Partial<Change['data']> = {}, type = 'emergency.opened'): Change =>
  ({ seq, type, at: new Date().toISOString(), data: { zimma_id: id, code: `C-${id}`, kind: 'crash', status: 'open', lat: 31.5, lng: 74.34, exact: false, people: 2, ...extra } });
const desk = { complaint: 'ROAD CRASH', spot: 'Kalma Chowk', casualties: 1, share: true };

test('translation both ways', () => {
  for (const k of ['fall', 'crash', 'hurt', 'ill', 'other_person']) assert.equal(toKind(toComplaint(k)), k);
  assert.deepEqual(['open', 'assigned', 'on_scene', 'to_hospital', 'closed', 'false_alarm'].map(toJobState), ['NEW', 'ASSIGNED', 'ON SCENE', 'ON SCENE', 'DONE', 'DONE']);
  const body = emergencyBody({ ext_ref: 'DD-0042-ab', complaint: 'SICK PERSON', grid_lat: 31.5, grid_lon: 74.3, casualties: 3, place_name: 'P', remarks: 'r', opened_at: 't' } as any);
  assert.deepEqual(body, { external_id: 'DD-0042-ab', kind: 'ill', lat: 31.5, lng: 74.3, happened_at: 't', note: 'P. r', people: 3, consent: true });
  assert.equal(unitBody({ vehicle_code: 'DDV-1', vehicle_state: 'AT JOB', grid_lat: 1, grid_lon: 2, pos_at: 't', job_no: null }).state, 'busy');
  const back = jobFieldsFromChange(opened(1, 'z9'));
  assert.deepEqual([back.complaint, back.grid_lat, back.grid_lon, back.grid_exact, back.casualties], ['ROAD CRASH', 31.5, 74.34, 0, 2]);
});

test('signature: good, bad, old', async () => {
  const raw = Buffer.from('{"a":1}'), now = 1_000_000;
  const sign = (t: number) => 'v1=' + createHmac('sha256', SECRET).update(`${t}.`).update(raw).digest('hex');
  assert.ok(verifySignature(SECRET, String(now), raw, sign(now), now));
  assert.ok(!verifySignature(SECRET, String(now), Buffer.from('{"a":2}'), sign(now), now));
  assert.ok(!verifySignature(SECRET, String(now), raw, 'v1=00', now));
  assert.ok(!verifySignature(SECRET, String(now - 301), raw, sign(now - 301), now));
  const { z, app } = await setup();
  assert.equal((await hook(app.url, opened(1, 'z1'), { secret: 'wrong' })).status, 401);
  assert.equal((await hook(app.url, opened(1, 'z1'), { time: Math.floor(Date.now() / 1000) - 400 })).status, 401);
  assert.equal((await hook(app.url, opened(1, 'z1'), { raw: JSON.stringify(opened(1, 'z2')) })).status, 401);
  assert.equal(jobs(app.db).length, 0);
  assert.equal((await hook(app.url, opened(1, 'z1'))).status, 200);
  assert.equal(jobs(app.db)[0]!.origin, 'ZIMMA');
  await app.close(); await z.close();
});

test('duplicate id and old seq are ignored', async () => {
  const { z, app } = await setup();
  const c = opened(5, 'z1');
  assert.deepEqual(await (await hook(app.url, c, { id: 'm1' })).json(), { result: 'ok' });
  assert.deepEqual(await (await hook(app.url, c, { id: 'm1' })).json(), { result: 'duplicate' });
  assert.deepEqual(await (await hook(app.url, opened(3, 'z2'))).json(), { result: 'duplicate' });
  assert.equal(jobs(app.db).length, 1);
  await app.close(); await z.close();
});

test('a later webhook does not skip changes that were missed', async () => {
  const { z, app } = await setup();
  z.feed.push(opened(1, 'z1'), opened(2, 'z2'), opened(3, 'z3'));
  await hook(app.url, z.feed[2]!);
  assert.equal(jobs(app.db).length, 3);
  assert.equal(app.link.cursor, 3);
  await app.close(); await z.close();
});

test('offline then catch up: none lost, none doubled', async () => {
  const { z, app } = await setup();
  await until(() => app.link.status().waiting === 0);
  await app.link.setOnline(false);
  const before = z.calls.length;
  newJob(app.db, app.link, desk);
  newJob(app.db, app.link, { ...desk, spot: 'Anarkali Bazaar' });
  z.feed.push(opened(1, 'x1'), opened(2, 'x2'), opened(3, 'x3'), opened(4, 'x1', { status: 'closed' }, 'emergency.closed'));
  assert.equal((await hook(app.url, z.feed[0]!)).status, 503);
  await new Promise(r => setTimeout(r, 60));
  assert.equal(z.calls.length, before, 'nothing is sent while offline');
  assert.equal(app.link.status().waiting, 2);
  await app.link.setOnline(true);
  await until(() => app.link.status().waiting === 0);
  await app.link.catchUp();
  assert.equal(z.emergencies.size, 2);
  assert.equal(z.calls.filter(c => c.path === '/v1/emergencies').length, 2);
  const fromZimma = jobs(app.db).filter(j => j.origin === 'ZIMMA');
  assert.deepEqual(fromZimma.map(j => j.zimma_id).sort(), ['x1', 'x2', 'x3']);
  assert.equal(fromZimma.find(j => j.zimma_id === 'x1')!.job_state, 'DONE');
  assert.equal(app.link.cursor, 4);
  await app.close(); await z.close();
});

test('restart keeps the outbox and sends it in order, once', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dd-')), file = join(dir, 'd.sqlite');
  const z = await fakeZimma();
  z.down = true;
  let { app } = await setup(file, z);
  const j = newJob(app.db, app.link, desk);
  sendVehicle(app.db, app.link, j.job_no, 'DDV-1');
  onScene(app.db, app.link, j.job_no);
  const waiting = app.link.status().waiting;
  assert.ok(waiting >= 4);
  await app.close();
  z.down = false;
  ({ app } = await setup(file, z));
  await until(() => app.link.status().waiting === 0);
  const paths = z.calls.map(c => c.path);
  const order = ['/v1/emergencies', '/v1/emergencies/z1/respond', '/v1/emergencies/z1/status'].map(p => paths.indexOf(p));
  assert.ok(order[0]! >= 0 && order[0]! < order[1]! && order[1]! < order[2]!, paths.join());
  for (const p of ['/v1/emergencies', '/v1/emergencies/z1/respond', '/v1/emergencies/z1/status']) assert.equal(paths.filter(x => x === p).length, 1, p);
  assert.equal(jobs(app.db)[0]!.job_no, 'DD-0042');
  await app.close(); await z.close(); rmSync(dir, { recursive: true });
});

test('refused acceptance says so and frees the vehicle', async () => {
  const { z, app } = await setup();
  z.respond = 'closed';
  await hook(app.url, opened(1, 'z7'));
  sendVehicle(app.db, app.link, jobs(app.db)[0]!.job_no, 'DDV-2');
  await until(() => app.link.status().waiting === 0);
  const j = jobs(app.db)[0]!;
  assert.equal(j.zimma_note, 'Already taken by another ambulance');
  assert.equal(j.vehicle_code, null);
  assert.equal(vehicles(app.db)[1]!.vehicle_state, 'FREE');
  assert.equal(z.calls.filter(c => c.path === '/v1/units/DDV-2').at(-1)!.body.state, 'free');
  assert.throws(() => sendVehicle(app.db, app.link, j.job_no, 'DDV-2'));
  await app.close(); await z.close();
});

test('after acceptance the exact place and patient details are used', async () => {
  const { z, app } = await setup();
  await hook(app.url, opened(1, 'z1'));
  sendVehicle(app.db, app.link, jobs(app.db)[0]!.job_no, 'DDV-1');
  await until(() => app.link.status().waiting === 0);
  await hook(app.url, opened(2, 'z1', { status: 'assigned', lat: 31.5123, lng: 74.3456, exact: true, patient: { blood: 'B+', allergies: ['penicillin'] } }, 'emergency.updated'));
  const j = jobs(app.db)[0]!;
  assert.deepEqual([j.grid_lat, j.grid_lon, j.grid_exact, j.patient_info], [31.5123, 74.3456, 1, 'Blood B+. Allergies: penicillin']);
  drive(app.db, 1_000_000);
  assert.deepEqual([vehicles(app.db)[0]!.grid_lat, vehicles(app.db)[0]!.grid_lon], [31.5123, 74.3456]);
  await app.close(); await z.close();
});

test('an empty allergy list is not the same as no allergies', () => {
  const says = (allergies_state: 'none_known' | 'not_filled') => patientFromChange(opened(1, 'z1', { patient: { blood: 'B+', allergies: [], allergies_state } }) as never);
  assert.equal(says('none_known'), 'Blood B+. Allergies: none known');
  assert.equal(says('not_filled'), 'Blood B+. Allergies: NOT FILLED IN. Ask.');
});

test('an emergency that lost its ambulance is a new job again', async () => {
  const { z, app } = await setup();
  await hook(app.url, opened(1, 'z1'));
  await hook(app.url, opened(2, 'z1', { status: 'assigned' }, 'unit.accepted'));
  assert.notEqual(jobs(app.db)[0]!.job_state, 'NEW');
  await hook(app.url, opened(3, 'z1', { status: 'open' }, 'emergency.opened'));
  assert.equal(jobs(app.db)[0]!.job_state, 'NEW');
  await app.close(); await z.close();
});

test('Job done sends status done after arrived, only when Zimma holds the job', async () => {
  const { z, app } = await setup();
  const j = newJob(app.db, app.link, desk);
  sendVehicle(app.db, app.link, j.job_no, 'DDV-1');
  assert.throws(() => jobDone(app.db, app.link, j.job_no), /On scene/);
  onScene(app.db, app.link, j.job_no);
  jobDone(app.db, app.link, j.job_no);
  const local = newJob(app.db, app.link, { ...desk, share: false });
  sendVehicle(app.db, app.link, local.job_no, 'DDV-2');
  jobDone(app.db, app.link, local.job_no);
  await until(() => app.link.status().waiting === 0);
  assert.deepEqual(z.calls.filter(c => c.path.endsWith('/status')).map(c => [c.body.status, c.body.unit_external_id]), [['arrived', 'DDV-1'], ['done', 'DDV-1']]);
  await app.close(); await z.close();
});

test('429 waits for Retry-After, then sends everything in order', async () => {
  const { z, app } = await setup();
  await until(() => app.link.status().waiting === 0);
  z.calls.length = 0; z.times.length = 0;
  z.limit.push(1);
  newJob(app.db, app.link, desk);
  newJob(app.db, app.link, { ...desk, spot: 'Anarkali Bazaar' });
  await until(() => z.limitedAt > 0);
  await app.link.wake(); // going online again must not cut the wait short
  assert.equal(z.calls.length, 0);
  await until(() => app.link.status().waiting === 0);
  assert.ok(z.times[0]! - z.limitedAt >= 990, 'waited');
  assert.deepEqual(z.calls.map(c => c.body.external_id.slice(0, 7)), ['DD-0042', 'DD-0043']);
  assert.equal(app.link.status().failed, 0);
  await app.close(); await z.close();
});

test('only the latest waiting position is sent, even around other messages', async () => {
  const { z, app } = await setup();
  await until(() => app.link.status().waiting === 0);
  await app.link.setOnline(false);
  z.calls.length = 0;
  app.link.sendUnit('DDV-1');
  const j = newJob(app.db, app.link, desk);
  sendVehicle(app.db, app.link, j.job_no, 'DDV-1');
  drive(app.db, 100); app.link.sendUnit('DDV-1');
  drive(app.db, 100); app.link.sendUnit('DDV-1');
  await app.link.setOnline(true);
  await until(() => app.link.status().waiting === 0);
  assert.deepEqual(z.calls.map(c => c.path), ['/v1/emergencies', '/v1/emergencies/z1/respond', '/v1/units/DDV-1']);
  assert.equal(z.calls[2]!.body.lat, vehicles(app.db)[0]!.grid_lat);
  await app.close(); await z.close();
});

test('two reports that Zimma joins into one emergency do not crash the desk', async () => {
  const { z, app } = await setup();
  z.join = true;
  const a = newJob(app.db, app.link, desk);
  sendVehicle(app.db, app.link, a.job_no, 'DDV-1');
  await until(() => app.link.status().waiting === 0);
  await app.link.setOnline(false);
  const b = newJob(app.db, app.link, desk); // same place and kind, entered while offline
  sendVehicle(app.db, app.link, b.job_no, 'DDV-2');
  z.feed.push(opened(1, 'z9'));
  await app.link.setOnline(true);
  await until(() => app.link.status().waiting === 0);
  const byNo = (n: string) => jobs(app.db).find(j => j.job_no === n)!;
  assert.equal(byNo(a.job_no).zimma_id, 'z1');
  assert.deepEqual([byNo(b.job_no).job_state, byNo(b.job_no).vehicle_code, byNo(b.job_no).zimma_note], ['DONE', null, `Same incident as ${a.job_no} in Zimma`]);
  assert.equal(vehicles(app.db)[1]!.vehicle_state, 'FREE');
  assert.equal(app.link.status().failed, 0);
  assert.equal(z.calls.filter(c => c.path.endsWith('/respond')).length, 1);
  // A change that names the second job's id still belongs to the first.
  await hook(app.url, opened(2, 'z1', { external_id: byNo(b.job_no).ext_ref, status: 'closed' }, 'emergency.closed'));
  assert.equal(byNo(a.job_no).job_state, 'DONE');
  await app.close(); await z.close();
});

test('a desk report that joins an emergency already listed from Zimma takes it over', async () => {
  const { z, app } = await setup();
  z.join = true;
  await hook(app.url, opened(1, 'z1'));
  z.places.set('31.5045,74.3318', 'z1');
  const b = newJob(app.db, app.link, desk);
  await until(() => app.link.status().waiting === 0);
  const live = jobs(app.db).filter(j => j.job_state !== 'DONE');
  assert.deepEqual(live.map(j => [j.job_no, j.zimma_id]), [[b.job_no, 'z1']]);
  await app.close(); await z.close();
});

test('a change that cannot be filed is skipped and nothing ends the process', async () => {
  const { z, app } = await setup();
  const bad = opened(1, 'z1', { code: true as unknown as string }); // the database cannot store this
  z.feed.push(bad, opened(2, 'z2'));
  await app.link.catchUp();
  assert.deepEqual(jobs(app.db).map(j => j.zimma_id), ['z2']); // nothing half-written for z1
  assert.equal(app.link.cursor, 2);
  assert.match(app.link.status().problem, /change 1/);
  await app.close(); await z.close();
});

test('simulated emergencies are marked', async () => {
  const { z, app } = await setup();
  await hook(app.url, opened(1, 'z1', { sim: true }));
  assert.equal(jobs(app.db)[0]!.sim, 1);
  await app.close(); await z.close();
});
