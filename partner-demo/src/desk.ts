// Demo Dispatch's own logic: jobs and vehicles. It only tells the connector what happened.
import { type Db, getMeta, setMeta, SPOTS } from './db.ts';
import { COMPLAINT_LIST, type Job, type Vehicle } from './translate.ts';
import type { Connector } from './sync.ts';

export class UserError extends Error {}

export const jobs = (db: Db) => db.prepare('SELECT * FROM jobs ORDER BY job_no DESC').all() as unknown as Job[];
export const vehicles = (db: Db) => db.prepare('SELECT * FROM vehicles ORDER BY vehicle_code').all() as unknown as Vehicle[];
export const job = (db: Db, job_no: string) => db.prepare('SELECT * FROM jobs WHERE job_no=?').get(job_no) as unknown as Job | undefined;
export const vehicle = (db: Db, code: string) => db.prepare('SELECT * FROM vehicles WHERE vehicle_code=?').get(code) as unknown as Vehicle | undefined;

export function nextJobNo(db: Db): string {
  const n = Number(getMeta(db, 'job_counter') ?? '41') + 1;
  setMeta(db, 'job_counter', String(n));
  return `DD-${String(n).padStart(4, '0')}`;
}

export function newJob(db: Db, link: Connector, input: { complaint?: unknown; spot?: unknown; casualties?: unknown; remarks?: unknown; share?: unknown }): Job {
  const complaint = COMPLAINT_LIST.find(c => c === input.complaint);
  const spot = SPOTS.find(s => s.name === input.spot);
  const casualties = Number(input.casualties ?? 1);
  if (!complaint || !spot) throw new UserError('Pick a complaint and a place.');
  if (!Number.isInteger(casualties) || casualties < 1 || casualties > 50) throw new UserError('Casualties must be 1 to 50.');
  const job_no = nextJobNo(db);
  db.prepare(`INSERT INTO jobs (job_no,ext_ref,origin,complaint,place_name,grid_lat,grid_lon,grid_exact,casualties,remarks,job_state,opened_at,share)
    VALUES (?,?,'DESK',?,?,?,?,1,?,?,'NEW',?,?)`)
    .run(job_no, `${job_no}-${getMeta(db, 'install')}`, complaint, spot.name, spot.lat, spot.lng, casualties,
      String(input.remarks ?? '').slice(0, 200), new Date().toISOString(), input.share ? 1 : 0);
  if (input.share) link.sendJob(job_no);
  return job(db, job_no)!;
}

export function sendVehicle(db: Db, link: Connector, job_no: string, code: string): void {
  const j = job(db, job_no), v = vehicle(db, code);
  if (!j || !v) throw new UserError('No such job or vehicle.');
  if (j.job_state === 'DONE' || j.vehicle_code || j.taken) throw new UserError('This job does not need a vehicle.');
  if (j.job_state !== 'NEW') throw new UserError('Another ambulance already has this job.');
  if (v.vehicle_state !== 'FREE') throw new UserError(`${code} is busy.`);
  const at = new Date().toISOString();
  db.prepare("UPDATE jobs SET vehicle_code=?, job_state='ASSIGNED' WHERE job_no=?").run(code, job_no);
  db.prepare("UPDATE vehicles SET vehicle_state='DRIVING', job_no=?, pos_at=? WHERE vehicle_code=?").run(job_no, at, code);
  if (j.share) link.sendAccept(job_no, code, at); // accept first: Zimma must not see the unit busy before it accepts
  link.sendUnit(code);
}

export function onScene(db: Db, link: Connector, job_no: string): void {
  const j = job(db, job_no);
  if (!j || j.job_state !== 'ASSIGNED' || !j.vehicle_code) throw new UserError('Send a vehicle first.');
  const at = new Date().toISOString();
  db.prepare("UPDATE jobs SET job_state='ON SCENE' WHERE job_no=?").run(job_no);
  db.prepare("UPDATE vehicles SET vehicle_state='AT JOB', grid_lat=?, grid_lon=?, pos_at=? WHERE vehicle_code=?").run(j.grid_lat, j.grid_lon, at, j.vehicle_code);
  link.sendUnit(j.vehicle_code);
  if (j.share) link.sendArrived(job_no, j.vehicle_code, at);
}

export function freeVehicle(db: Db, link: Connector, code: string): void {
  db.prepare("UPDATE vehicles SET vehicle_state='FREE', job_no=NULL, pos_at=? WHERE vehicle_code=?").run(new Date().toISOString(), code);
  link.sendUnit(code);
}

export function jobDone(db: Db, link: Connector, job_no: string): void {
  const j = job(db, job_no);
  if (!j || j.job_state === 'DONE') throw new UserError('No open job selected.');
  // Zimma holds a shared job while our vehicle is on it, and closes it only after "arrived".
  const held = !!j.share && !!j.vehicle_code;
  if (held && j.job_state !== 'ON SCENE') throw new UserError('Press On scene first.');
  if (held) link.sendDone(job_no, j.vehicle_code!, new Date().toISOString());
  db.prepare("UPDATE jobs SET job_state='DONE' WHERE job_no=?").run(job_no);
  if (j.vehicle_code) freeVehicle(db, link, j.vehicle_code);
}

/** Move driving vehicles in a straight line. Returns the codes that moved. */
export function drive(db: Db, metres: number): string[] {
  const moved: string[] = [];
  for (const v of vehicles(db)) {
    if (v.vehicle_state !== 'DRIVING' || !v.job_no) continue;
    const j = job(db, v.job_no);
    if (!j) continue;
    const dy = (j.grid_lat - v.grid_lat) * 111_000, dx = (j.grid_lon - v.grid_lon) * 95_000;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) continue; // waiting at the place for the desk to press On scene
    const f = Math.min(1, metres / dist);
    db.prepare('UPDATE vehicles SET grid_lat=?, grid_lon=?, pos_at=? WHERE vehicle_code=?')
      .run(v.grid_lat + (j.grid_lat - v.grid_lat) * f, v.grid_lon + (j.grid_lon - v.grid_lon) * f, new Date().toISOString(), v.vehicle_code);
    moved.push(v.vehicle_code);
  }
  return moved;
}
