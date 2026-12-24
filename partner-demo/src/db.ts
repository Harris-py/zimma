import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes } from 'node:crypto';

export interface Spot { name: string; lat: number; lng: number }
export const SPOTS: Spot[] = [
  { name: 'Liberty Market, Gulberg', lat: 31.5102, lng: 74.3441 },
  { name: 'Kalma Chowk', lat: 31.5045, lng: 74.3318 },
  { name: 'Anarkali Bazaar', lat: 31.5683, lng: 74.3097 },
  { name: 'Lahore Railway Station', lat: 31.5775, lng: 74.3361 },
  { name: 'Thokar Niaz Baig', lat: 31.4697, lng: 74.2413 },
  { name: 'Model Town Link Road', lat: 31.4834, lng: 74.3239 },
  { name: 'Johar Town, Emporium side', lat: 31.4673, lng: 74.2662 },
  { name: 'DHA Phase 5', lat: 31.4625, lng: 74.4090 },
];
const YARD: [string, number, number][] = [
  ['DDV-1', 31.5204, 74.3587], ['DDV-2', 31.5497, 74.3236], ['DDV-3', 31.4805, 74.3030], ['DDV-4', 31.4750, 74.3700],
];

export function openDb(file: string) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS jobs (job_no TEXT PRIMARY KEY, ext_ref TEXT UNIQUE NOT NULL, origin TEXT NOT NULL, complaint TEXT NOT NULL,
      place_name TEXT NOT NULL, grid_lat REAL NOT NULL, grid_lon REAL NOT NULL, grid_exact INTEGER NOT NULL, casualties INTEGER NOT NULL,
      remarks TEXT NOT NULL, job_state TEXT NOT NULL, vehicle_code TEXT, opened_at TEXT NOT NULL, zimma_id TEXT UNIQUE, zimma_code TEXT,
      zimma_note TEXT NOT NULL DEFAULT '', taken INTEGER NOT NULL DEFAULT 0, last_seq INTEGER NOT NULL DEFAULT 0, share INTEGER NOT NULL DEFAULT 1, patient_info TEXT NOT NULL DEFAULT '', sim INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS vehicles (vehicle_code TEXT PRIMARY KEY, grid_lat REAL NOT NULL, grid_lon REAL NOT NULL,
      vehicle_state TEXT NOT NULL, job_no TEXT, pos_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, what TEXT NOT NULL, ref TEXT NOT NULL, body TEXT NOT NULL,
      tries INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, error TEXT);
    CREATE TABLE IF NOT EXISTS seen (msg_id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
  `);
  // Data files made by earlier versions.
  for (const [column, type] of [['patient_info', "TEXT NOT NULL DEFAULT ''"], ['sim', 'INTEGER NOT NULL DEFAULT 0']]) {
    if (!db.prepare("SELECT 1 FROM pragma_table_info('jobs') WHERE name=?").get(column!)) db.exec(`ALTER TABLE jobs ADD COLUMN ${column} ${type}`);
  }
  const add = db.prepare('INSERT OR IGNORE INTO vehicles VALUES (?,?,?,?,NULL,?)');
  for (const [code, lat, lng] of YARD) add.run(code, lat, lng, 'FREE', new Date().toISOString());
  // Keeps external ids unique if this file is deleted while Zimma keeps its own records.
  db.prepare('INSERT OR IGNORE INTO meta VALUES (?,?)').run('install', randomBytes(3).toString('hex'));
  return db;
}
export type Db = ReturnType<typeof openDb>;
/** All or nothing. `fn` must be synchronous. */
export function transaction<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try { const result = fn(); db.exec('COMMIT'); return result; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
export const getMeta = (db: Db, k: string): string | undefined => (db.prepare('SELECT v FROM meta WHERE k=?').get(k) as { v: string } | undefined)?.v;
export const setMeta = (db: Db, k: string, v: string): void => { db.prepare('INSERT INTO meta VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, v); };
