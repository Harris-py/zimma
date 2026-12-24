"""Shared output and provenance for independent, sequential refreshes."""
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from subprocess import run
from urllib.parse import urljoin
from urllib.robotparser import RobotFileParser

RESCUE = 'https://www.rescue.gov.pk/'
BASIS = 'Official publication (aggregate facts only, no open licence claimed)'
OUT = Path(__file__).resolve().parents[2] / 'data/open'
INDEX = OUT / 'SOURCES.json'
AGENT = 'PublicDataReader/1.0'
started = time.monotonic()
checked = {}


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')


def request(url, robots=False):
    for delay in (1, 4, 8):
        time.sleep(delay)
        remaining = int(55 - (time.monotonic() - started))
        if remaining <= 0:
            raise TimeoutError(url)
        result = run(['curl', '-q', '-sS', '-A', AGENT, '--max-time', str(remaining),
                      '-w', '%{http_code}', url], capture_output=True, check=True)
        body, status = result.stdout[:-3], int(result.stdout[-3:])
        if status == 200:
            return body
        if robots and status == 404:
            return b''
        if status not in (500, 502, 503, 504):
            break
    raise RuntimeError(f'HTTP {status} for {url}. Try later.')


def fetch(url):
    policy = urljoin(url, '/robots.txt')
    if policy not in checked:
        rules = RobotFileParser()
        rules.parse(request(policy, True).decode().splitlines())
        checked[policy] = rules
    if not checked[policy].can_fetch(AGENT, url):
        raise ValueError(f'Disallowed by {policy}')
    return request(url)


def compact(data):
    return (json.dumps(data, sort_keys=True, ensure_ascii=False, allow_nan=False,
                       separators=(',', ':')) + '\n').encode()


def save(file, rows, name, what, url, licence, freshness, limits, **extra):
    if not rows:
        raise ValueError(f'Empty {file}')
    sources = json.loads(INDEX.read_text()) if INDEX.exists() else {}
    sources.setdefault('files', {})[file] = dict(
        name=name, what=what, url=url, licence=licence, fetchedAt=now(),
        count=len(rows), freshness=freshness, limits=limits, **extra)
    outputs = {OUT / file: compact(rows), INDEX: compact(sources)}
    if sum(len(x) for x in outputs.values()) + sum(
            p.stat().st_size for p in OUT.iterdir() if p not in outputs) >= 3000000:
        raise ValueError('Over size limit')
    for path, data in outputs.items():
        temp = path.with_suffix('.part')
        temp.write_bytes(data)
        temp.replace(path)
    print(file, len(rows), len(outputs[OUT / file]), 'bytes')
