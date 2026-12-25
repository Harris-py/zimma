// Demo wall server for a projector: shows 3 staff screens and live mirrors of up to 2 Android phones.
// Run: node tools/wall/wall.mjs
// Then open http://localhost:4400 in Chrome.

import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = '127.0.0.1';
const PORT = 4400;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const INDEX_PATH = path.join(__dirname, 'index.html');
const APP_JSON_PATH = path.resolve(__dirname, '../../app/app.json');

function findAdb() {
  if (process.env.ADB && process.env.ADB.trim()) {
    return process.env.ADB.trim();
  }
  const macSdkAdb = path.join(os.homedir(), 'Library', 'Android', 'sdk', 'platform-tools', 'adb');
  if (fs.existsSync(macSdkAdb)) {
    return macSdkAdb;
  }
  return 'adb';
}

function readAppPackage() {
  try {
    const raw = fs.readFileSync(APP_JSON_PATH, 'utf8');
    const data = JSON.parse(raw);
    const pkg = data?.expo?.android?.package || data?.android?.package;
    if (typeof pkg === 'string' && pkg.trim()) {
      return pkg.trim();
    }
  } catch {
    // Fall back to default package if app.json cannot be read.
  }
  return 'pk.zimma.phone';
}

const ADB = findAdb();
const APP_PACKAGE = readAppPackage();

function runAdb(args, timeoutMs = 5000) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let finished = false;

    let proc;
    try {
      proc = spawn(ADB, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      resolve({ code: -1, stdout: '', stderr: String(err) });
      return;
    }

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        try { proc.kill('SIGKILL'); } catch {}
        resolve({ code: -1, stdout, stderr: stderr || 'timeout' });
      }
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    proc.on('error', (err) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolve({ code: -1, stdout, stderr: String(err) });
      }
    });

    proc.on('close', (code) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolve({ code: code ?? -1, stdout, stderr });
      }
    });
  });
}

async function getPhones() {
  const { code, stdout } = await runAdb(['devices', '-l']);
  if (code !== 0) return [];

  const phones = [];
  const lines = stdout.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('List of devices') || line.startsWith('*')) continue;

    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;

    const serial = parts[0];
    const state = parts[1];
    if (state !== 'device') continue;
    if (serial.startsWith('emulator-')) continue;

    let model = 'Android phone';
    for (let i = 2; i < parts.length; i++) {
      if (parts[i].startsWith('model:')) {
        const val = parts[i].slice(6).replace(/_/g, ' ').trim();
        if (val) model = val;
        break;
      }
    }

    phones.push({ n: phones.length + 1, serial, model });
  }

  return phones;
}

async function isZimmaInFront(serial) {
  const { code, stdout } = await runAdb(['-s', serial, 'shell', 'dumpsys', 'activity', 'activities'], 4000);
  if (code !== 0 || !stdout) return false;

  const lines = stdout.split(/\r?\n/);
  return lines.some((line) => line.includes('topResumedActivity') && line.includes(APP_PACKAGE));
}

async function getScaledSize(serial) {
  const { code, stdout } = await runAdb(['-s', serial, 'shell', 'wm', 'size'], 4000);
  if (code !== 0 || !stdout) return '720x1280';

  const overrideMatch = stdout.match(/Override size:\s*(\d+)x(\d+)/i);
  const physicalMatch = stdout.match(/Physical size:\s*(\d+)x(\d+)/i);
  const match = overrideMatch || physicalMatch;
  if (!match) return '720x1280';

  const origW = Number(match[1]);
  const origH = Number(match[2]);
  if (!origW || !origH) return '720x1280';

  const targetH = 1280;
  let targetW = Math.round((origW / origH) * targetH);
  targetW = Math.max(2, Math.round(targetW / 2) * 2);

  return `${targetW}x${targetH}`;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function handlePhoneStream(req, res, phoneNumber) {
  const phones = await getPhones();
  const phone = phones.find((p) => p.n === phoneNumber);
  if (!phone) {
    sendJson(res, 404, { error: 'Phone not connected' });
    return;
  }

  const inFront = await isZimmaInFront(phone.serial);
  if (!inFront) {
    sendJson(res, 409, { error: 'Open Zimma on the phone' });
    return;
  }

  const size = await getScaledSize(phone.serial);
  if (req.destroyed || res.destroyed) return;

  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Pragma': 'no-cache',
    'Connection': 'keep-alive',
  });

  let stopped = false;
  let child = null;
  let checkTimer = null;
  let checking = false;

  function killChild(proc) {
    if (!proc || proc.killed) return;
    try { proc.kill('SIGTERM'); } catch {}
    const forceKill = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
    }, 500);
    forceKill.unref();
  }

  function cleanup() {
    if (stopped) return;
    stopped = true;
    if (checkTimer) {
      clearInterval(checkTimer);
      checkTimer = null;
    }
    if (child) {
      const proc = child;
      child = null;
      killChild(proc);
    }
    if (!res.writableEnded) {
      try { res.end(); } catch {}
    }
  }

  req.on('close', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);

  // Check every 2 seconds that Zimma is still the foreground app.
  checkTimer = setInterval(async () => {
    if (stopped || checking) return;
    checking = true;
    try {
      const ok = await isZimmaInFront(phone.serial);
      if (!ok && !stopped) {
        cleanup();
      }
    } finally {
      checking = false;
    }
  }, 2000);

  function startRecord() {
    if (stopped) return;

    const startedAt = Date.now();
    let proc;
    try {
      proc = spawn(
        ADB,
        [
          '-s', phone.serial,
          'exec-out',
          'screenrecord',
          '--output-format=h264',
          '--size', size,
          '--bit-rate', '6000000',
          '--time-limit', '170',
          '-',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] },
      );
    } catch {
      cleanup();
      return;
    }

    child = proc;

    proc.stdout.on('data', (chunk) => {
      if (!stopped && !res.writableEnded) {
        res.write(chunk);
      }
    });

    proc.on('error', () => {
      if (child === proc) child = null;
      cleanup();
    });

    proc.on('exit', async () => {
      if (child === proc) child = null;
      if (stopped) return;

      // Avoid a tight restart loop if screenrecord exits immediately with an error.
      if (Date.now() - startedAt < 1000) {
        cleanup();
        return;
      }

      const ok = await isZimmaInFront(phone.serial);
      if (!ok || stopped) {
        cleanup();
        return;
      }

      startRecord();
    });
  }

  startRecord();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const { pathname } = url;

  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    try {
      const html = fs.readFileSync(INDEX_PATH, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(html),
      });
      res.end(html);
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Could not read index.html');
    }
    return;
  }

  if (req.method === 'GET' && pathname === '/phones') {
    const phones = await getPhones();
    const safeList = phones.map(({ n, model }) => ({ n, model }));
    sendJson(res, 200, safeList);
    return;
  }

  const phoneMatch = req.method === 'GET' && pathname.match(/^\/phone\/([1-9]\d*)$/);
  if (phoneMatch) {
    const n = Number(phoneMatch[1]);
    await handlePhoneStream(req, res, n);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, HOST, () => {
  console.log(`Zimma demo wall listening on http://localhost:${PORT} (adb: ${ADB}, app: ${APP_PACKAGE})`);
});
