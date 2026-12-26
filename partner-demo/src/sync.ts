// The connector: outbox (ours -> Zimma), webhook and change feed (Zimma -> ours).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { type Db, getMeta, setMeta, transaction } from './db.ts';
import { freeVehicle, job, nextJobNo, vehicle } from './desk.ts';
import {
  arrivedBody, type Change, doneBody, emergencyBody, type Job, jobFieldsFromChange, noteFromChange, patientFromChange, respondBody, toJobState, unitBody,
} from './translate.ts';

interface Row { id: number; what: 'job' | 'unit' | 'accept' | 'arrived' | 'done'; ref: string; body: string; tries: number; failed: number }
export interface LinkOptions { url: string; key: string; secret: string; backoffMs?: number[]; timeoutMs?: number }

export function verifySignature(secret: string, time: string, raw: Buffer, signature: string, nowSec = Date.now() / 1000): boolean {
  if (!/^\d+$/.test(time) || Math.abs(nowSec - Number(time)) > 300) return false;
  const want = Buffer.from('v1=' + createHmac('sha256', secret).update(`${time}.`).update(raw).digest('hex'));
  const got = Buffer.from(signature);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** For work nobody waits for: a failure is written down and the desk carries on. */
export const background = (work: Promise<unknown>): void => { work.catch(e => console.error('Background task failed:', e)); };

export class Connector {
  connected = false;
  lastMessage = '';
  problem = '';
  private pumping = false;
  private inFlight = 0;
  private retryAt = 0;
  private hold = { units: 0, other: 0 }; // Zimma limits unit reports and everything else separately
  private timer?: NodeJS.Timeout;
  private lane: Promise<unknown> = Promise.resolve();
  private stopped = false;
  private skipped = '';

  private db: Db;
  private opt: LinkOptions;
  private changed: () => void;
  constructor(db: Db, opt: LinkOptions, changed: () => void) { this.db = db; this.opt = opt; this.changed = changed; }

  get online() { return getMeta(this.db, 'online') !== '0'; }
  get cursor() { return Number(getMeta(this.db, 'cursor') ?? '0'); }

  status() {
    const n = (failed: number) => (this.db.prepare('SELECT COUNT(*) AS n FROM outbox WHERE failed=?').get(failed) as { n: number }).n;
    return { online: this.online, connected: this.online && this.connected, lastMessage: this.lastMessage, problem: this.problem || this.skipped,
      waiting: n(0), failed: n(1), cursor: this.cursor };
  }

  stop() { this.stopped = true; clearTimeout(this.timer); }

  async setOnline(on: boolean) {
    setMeta(this.db, 'online', on ? '1' : '0');
    this.connected = false;
    this.changed();
    if (on) await this.wake();
  }

  /** On start and on going online: read what we missed, then send what is waiting. */
  async wake() {
    this.retryAt = 0;
    await this.health();
    await this.catchUp();
    await this.pump();
  }

  // ---- sending
  private add(what: Row['what'], ref: string, body: unknown) {
    this.db.prepare('INSERT INTO outbox (what,ref,body) VALUES (?,?,?)').run(what, ref, JSON.stringify(body));
    this.changed();
    queueMicrotask(() => background(this.pump()));
  }
  sendJob(job_no: string) { this.add('job', job_no, emergencyBody(job(this.db, job_no)!)); }
  sendAccept(job_no: string, code: string, at: string) { this.add('accept', job_no, respondBody(code, at)); }
  sendArrived(job_no: string, code: string, at: string) { this.add('arrived', job_no, arrivedBody(code, at)); }
  sendDone(job_no: string, code: string, at: string) { this.add('done', job_no, doneBody(code, at)); }
  sendUnit(code: string) {
    // Only the latest position is worth sending. Until Zimma knows the vehicle, its first report stays
    // in front, because an accept from an unknown unit would be refused.
    const keep = getMeta(this.db, `known:${code}`) ? 0
      : (this.db.prepare("SELECT MIN(id) AS id FROM outbox WHERE what='unit' AND ref=? AND failed=0").get(code) as { id: number | null }).id ?? 0;
    this.db.prepare("DELETE FROM outbox WHERE what='unit' AND ref=? AND failed=0 AND id NOT IN (?,?)").run(code, this.inFlight, keep);
    this.add('unit', code, unitBody(vehicle(this.db, code)!));
  }

  private async call(method: string, path: string, body?: string) {
    const r = await fetch(this.opt.url.replace(/\/$/, '') + path, {
      method, body, redirect: 'error', signal: AbortSignal.timeout(this.opt.timeoutMs ?? 5000),
      headers: { 'x-zimma-key': this.opt.key, ...(body ? { 'content-type': 'application/json' } : {}) },
    });
    if (r.status === 429) {
      const header = r.headers.get('retry-after') ?? '';
      const ms = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
      this.hold[bucket(method, path)] = Date.now() + (Number.isFinite(ms) ? Math.max(ms, 0) : 60_000);
    }
    return r;
  }
  private held(method: string, path: string) { return this.hold[bucket(method, path)] - Date.now(); }

  private reached(ok: boolean, problem = '') {
    this.connected = ok;
    this.problem = problem;
    if (ok) this.lastMessage = new Date().toISOString();
    this.changed();
  }

  async health() {
    if (this.stopped || !this.online || this.held('GET', '/v1/health') > 0) return;
    try {
      const r = await this.call('GET', '/v1/health');
      const body = (await r.json().catch(() => ({}))) as { on?: boolean };
      if (!r.ok || body.on === false) this.reached(false, r.ok ? 'Zimma has this connection switched off' : `Zimma answered ${r.status}`);
      else this.reached(true);
    } catch { this.reached(false, 'Cannot reach Zimma'); }
  }

  async pump(): Promise<void> {
    if (this.pumping || this.stopped) return;
    this.pumping = true;
    clearTimeout(this.timer);
    try {
      while (!this.stopped && this.online) {
        const row = this.db.prepare('SELECT * FROM outbox WHERE failed=0 ORDER BY id LIMIT 1').get() as unknown as Row | undefined;
        if (!row) break;
        const wait = Math.max(this.retryAt - Date.now(), row.what === 'unit' ? this.held('PUT', '/v1/units/') : this.held('POST', '/v1/'));
        if (wait > 0) { this.timer = setTimeout(() => background(this.pump()), wait); break; }
        this.inFlight = row.id;
        try { await this.sendRow(row); }
        catch (e) {
          if (this.stopped) break;
          console.error('Could not finish sending:', e);
          this.fail(row, 'Internal error, see the console'); // set aside so the queue keeps moving
        }
        this.inFlight = 0;
      }
    } finally { this.pumping = false; this.inFlight = 0; }
  }

  private async sendRow(row: Row) {
    let method = 'POST', path = '/v1/emergencies';
    if (row.what === 'unit') { method = 'PUT'; path = `/v1/units/${encodeURIComponent(row.ref)}`; }
    else if (row.what !== 'job') {
      const zid = job(this.db, row.ref)?.zimma_id;
      if (!zid) return this.fail(row, 'Zimma never accepted this job');
      path = `/v1/emergencies/${encodeURIComponent(zid)}/${row.what === 'accept' ? 'respond' : 'status'}`;
    }
    let status: number, reply: { zimma_id?: string; code?: string; result?: string; error?: string };
    try {
      const r = await this.call(method, path, row.body);
      status = r.status;
      reply = (await r.json().catch(() => ({}))) as typeof reply;
    } catch { return this.stopped ? undefined : this.retry(row, 'Cannot reach Zimma'); }
    if (this.stopped) return;
    if (status === 429) return this.reached(false, 'Zimma asked us to slow down. Waiting.'); // call() noted how long
    // 401/403 cover a wrong key or a connection switched off: keep the message and try again.
    if (status >= 500 || [401, 403, 408].includes(status)) return this.retry(row, reply.error ?? `Zimma answered ${status}`);
    if (status >= 300) return this.fail(row, reply.error ?? `Zimma answered ${status}`);
    if (row.what === 'job' && !reply.zimma_id) return this.retry(row, 'Zimma sent an unreadable answer');
    transaction(this.db, () => {
      this.db.prepare('DELETE FROM outbox WHERE id=?').run(row.id);
      if (row.what === 'job') this.link(row.ref, reply.zimma_id!, reply.code ?? null);
      if (row.what === 'unit') setMeta(this.db, `known:${row.ref}`, '1');
      if (row.what === 'accept') this.acceptance(row.ref, (JSON.parse(row.body) as { unit_external_id: string }).unit_external_id, reply.result);
    });
    this.reached(true);
  }

  /** Zimma joins reports of the same thing, so two of our jobs can get one zimma_id. Only one stays live. */
  private link(job_no: string, zimma_id: string, code: string | null) {
    const mine = job(this.db, job_no);
    if (!mine) return;
    const other = this.db.prepare('SELECT * FROM jobs WHERE zimma_id=? AND job_no<>?').get(zimma_id, job_no) as unknown as Job | undefined;
    // Keep the job that is still open, then the one with a vehicle, then our own desk's.
    const rank = (j: Job) => (j.job_state !== 'DONE' ? 4 : 0) + (j.vehicle_code ? 2 : 0) + (j.origin === 'DESK' ? 1 : 0);
    const keep = other && rank(other) >= rank(mine) ? other : mine;
    const drop = keep === mine ? other : mine;
    if (drop) {
      this.db.prepare("DELETE FROM outbox WHERE what IN ('accept','arrived','done') AND ref=?").run(drop.job_no);
      this.db.prepare("UPDATE jobs SET zimma_id=NULL, zimma_code=NULL, job_state='DONE', vehicle_code=NULL, zimma_note=? WHERE job_no=?")
        .run(`Same incident as ${keep.job_no} in Zimma`, drop.job_no);
      if (drop.vehicle_code && vehicle(this.db, drop.vehicle_code)?.job_no === drop.job_no) freeVehicle(this.db, this, drop.vehicle_code);
    }
    this.db.prepare('UPDATE jobs SET zimma_id=?, zimma_code=?, last_seq=? WHERE job_no=?')
      .run(zimma_id, code ?? keep.zimma_code, Math.max(keep.last_seq, drop?.last_seq ?? 0), keep.job_no);
  }

  private retry(row: Row, why: string) {
    const steps = this.opt.backoffMs ?? [1000, 2000, 5000, 10_000, 30_000];
    this.db.prepare('UPDATE outbox SET tries=tries+1, error=? WHERE id=?').run(why, row.id);
    this.retryAt = Date.now() + steps[Math.min(row.tries, steps.length - 1)]!;
    this.reached(false, why);
  }

  private fail(row: Row, why: string) {
    this.db.prepare('UPDATE outbox SET failed=1, error=? WHERE id=?').run(why, row.id);
    this.problem = `Not sent (${row.ref}): ${why}`;
    this.changed();
  }

  private acceptance(job_no: string, code: string, result: string | undefined) {
    const j = job(this.db, job_no);
    if (!j) return;
    if (result === 'accepted') {
      this.db.prepare('UPDATE jobs SET zimma_note=? WHERE job_no=?').run(`Zimma confirmed ${code}`, job_no);
      return;
    }
    const taken = result === 'closed';
    const note = taken ? 'Already taken by another ambulance' : `Zimma did not accept ${code} (${result ?? 'no answer'})`;
    const state = j.job_state === 'DONE' ? 'DONE' : taken ? 'ASSIGNED' : 'NEW';
    this.db.prepare('UPDATE jobs SET zimma_note=?, taken=?, vehicle_code=NULL, job_state=? WHERE job_no=?').run(note, Number(taken), state, job_no);
    this.db.prepare("DELETE FROM outbox WHERE what IN ('arrived','done') AND ref=?").run(job_no);
    if (vehicle(this.db, code)?.job_no === job_no) freeVehicle(this.db, this, code);
  }

  // ---- receiving
  /** One receiver at a time, so the webhook and the feed never interleave. */
  private inLane<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.lane.then(fn);
    this.lane = run.catch(() => {});
    return run;
  }

  catchUp(): Promise<boolean> { return this.inLane(() => this.readFeed()); }

  private async readFeed(): Promise<boolean> {
    try {
      for (let more = true; more;) {
        if (this.stopped || !this.online || this.held('GET', '/v1/changes') > 0) return false;
        const after = this.cursor;
        const r = await this.call('GET', `/v1/changes?after=${after}&limit=100`);
        if (!r.ok) { this.reached(false, `Zimma answered ${r.status}`); return false; }
        const page = (await r.json()) as { items: Change[]; next: number; more: boolean };
        if (this.stopped) return false;
        for (const c of page.items) if (c.seq > this.cursor) this.file(c);
        if (page.next > this.cursor) setMeta(this.db, 'cursor', String(page.next));
        more = page.more && this.cursor > after;
        this.reached(true);
      }
      return true;
    } catch { this.reached(false, 'Cannot reach Zimma'); return false; }
  }

  /** A verified webhook. The feed is read first so that a later webhook can never make us skip earlier changes. */
  webhook(msgId: string, c: Change): Promise<'ok' | 'duplicate'> {
    return this.inLane(async () => {
      const seen = () => !!this.db.prepare('SELECT 1 FROM seen WHERE msg_id=?').get(msgId);
      if (seen() || c.seq <= this.cursor) return 'duplicate';
      const complete = await this.readFeed();
      if (c.seq > this.cursor) {
        this.file(c);
        if (complete) setMeta(this.db, 'cursor', String(c.seq)); // if the feed failed, keep our place and read it later
      }
      this.db.prepare('INSERT OR IGNORE INTO seen VALUES (?)').run(msgId);
      this.reached(true);
      return 'ok';
    });
  }

  /** One change, all or nothing. A change that cannot be filed is shown and skipped, not retried for ever. */
  private file(c: Change) {
    try { transaction(this.db, () => this.take(c)); }
    catch (e) {
      console.error('Could not file change', c.seq, e);
      this.skipped = `Could not file change ${c.seq}, see the console`;
      this.changed();
    }
  }

  private take(c: Change) {
    const d = c.data ?? {};
    if (c.type === 'test' || !d.zimma_id) return;
    // The job already linked wins: a joined emergency may name our other job's external id.
    let j = (this.db.prepare('SELECT * FROM jobs WHERE zimma_id=?').get(d.zimma_id)
      ?? this.db.prepare('SELECT * FROM jobs WHERE ext_ref=? AND zimma_id IS NULL').get(d.external_id ?? '')) as unknown as Job | undefined;
    const f = jobFieldsFromChange(c);
    const state = toJobState(d.status);
    if (!j) {
      if (state === 'DONE' || f.grid_lat === undefined || f.grid_lon === undefined || !['emergency.opened', 'emergency.updated', 'unit.accepted'].includes(c.type)) return;
      const job_no = nextJobNo(this.db);
      this.db.prepare(`INSERT INTO jobs (job_no,ext_ref,origin,complaint,place_name,grid_lat,grid_lon,grid_exact,casualties,remarks,job_state,opened_at,zimma_id,zimma_code)
        VALUES (?,?,'ZIMMA',?,'',?,?,?,?,'','NEW',?,?,?)`)
        .run(job_no, `zimma:${d.zimma_id}`, f.complaint ?? 'UNSPECIFIED', f.grid_lat, f.grid_lon, f.grid_exact ?? 0, f.casualties ?? 1, c.at, d.zimma_id, f.zimma_code ?? null);
      j = job(this.db, job_no)!;
    }
    if (c.seq <= j.last_seq) return;
    const ownUnit = !!d.unit?.external_id && !!vehicle(this.db, d.unit.external_id);
    let { job_state, taken } = j;
    if (state === 'DONE' || c.type === 'emergency.closed') job_state = 'DONE';
    else if (job_state !== 'DONE' && !j.vehicle_code) {
      // Someone else's ambulance has it, or (on an explicit update) it has been opened again.
      if (state !== 'NEW') job_state = state;
      else if (['emergency.updated', 'emergency.opened'].includes(c.type) && d.status === 'open') { job_state = 'NEW'; taken = 0; }
    }
    // A rounded place never replaces an exact one.
    const keepPlace = j.grid_exact === 1 && f.grid_exact !== 1 && (j.origin === 'DESK' || !!j.vehicle_code);
    const note = ownUnit || j.taken ? undefined : noteFromChange(c);
    this.db.prepare(`UPDATE jobs SET zimma_id=?, zimma_code=?, complaint=?, grid_lat=?, grid_lon=?, grid_exact=?, casualties=?, job_state=?, taken=?, zimma_note=?, last_seq=? WHERE job_no=?`)
      .run(d.zimma_id, f.zimma_code ?? j.zimma_code, f.complaint ?? j.complaint,
        keepPlace ? j.grid_lat : f.grid_lat ?? j.grid_lat, keepPlace ? j.grid_lon : f.grid_lon ?? j.grid_lon,
        keepPlace ? 1 : f.grid_exact ?? j.grid_exact, f.casualties ?? j.casualties, job_state, taken, note ?? j.zimma_note, c.seq, j.job_no);
    if (job_state === 'DONE' && j.vehicle_code && vehicle(this.db, j.vehicle_code)?.job_no === j.job_no) freeVehicle(this.db, this, j.vehicle_code);
    if (d.sim) this.db.prepare('UPDATE jobs SET sim=1 WHERE job_no=?').run(j.job_no);
    const patient = patientFromChange(c);
    if (patient !== undefined) this.db.prepare('UPDATE jobs SET patient_info=? WHERE job_no=?').run(patient, j.job_no);
    this.changed();
  }
}

const bucket = (method: string, path: string) => (method === 'PUT' && path.startsWith('/v1/units/') ? 'units' : 'other');
