// Exact TypeScript port of app/modules/zimma-guard/android/src/main/java/pk/zimma/guard/Falls.kt.
// 120 small decision trees (XGBoost), learned from SisFall recordings.
// It only decides whether to ask "Are you OK?". It never decides who gets help.

interface Node {
  f: number
  v: number
  yes: number
  no: number
}

export interface Hit {
  kind: 'fall'
  peakG: number
  margin: number
  at: number
}

export interface RunResult {
  margins: number[]
  best: number | null
  asked: boolean
  askedAt: number | null
}

export class Trees {
  private readonly base: number
  readonly limit: number
  private readonly trees: Node[][]

  constructor(text: string) {
    const lines = text.trim().split(/\r?\n/)
    const head = lines[0].split(' ')
    this.base = Number(head[0])
    this.limit = Number(head[1])
    this.trees = lines.slice(1).map(line =>
      line.split(';').map(node => {
        const p = node.split(' ')
        if (p[0] === 'l') return { f: -1, v: Math.fround(Number(p[1])), yes: 0, no: 0 }
        return { f: Number(p[0]), v: Math.fround(Number(p[1])), yes: Number(p[2]), no: Number(p[3]) }
      })
    )
  }

  margin(x: ArrayLike<number>): number {
    let s = this.base
    for (const tree of this.trees) {
      let n = tree[0]
      while (n.f >= 0) n = tree[x[n.f] < n.v ? n.yes : n.no]
      s += n.v
    }
    return s
  }
}

export class Falls {
  static readonly STEP = 20
  static readonly PRE = 50
  static readonly POST = 125
  static readonly HIT = 1.6
  static readonly NEAR = 25
  static readonly KEEP = Falls.PRE + 2 * Falls.NEAR + Falls.POST + 10

  private readonly trees: Trees
  private readonly a: number[][] = []
  private readonly g: number[] = []
  private first = 0
  private start = 0
  private last = 0
  private peak = -999
  private readonly sum = [0, 0, 0, 0]
  private slot = -1
  private readonly open: number[] = []
  readonly margins: number[] = []

  constructor(trees: Trees) {
    this.trees = trees
  }

  reset(): void {
    this.a.length = 0
    this.g.length = 0
    this.first = 0
    this.last = 0
    this.peak = -999
    this.sum.fill(0)
    this.slot = -1
    this.open.length = 0
    this.margins.length = 0
  }

  add(ms: number, x: number, y: number, z: number): Hit | null {
    if (this.last !== 0 && ms <= this.last) return null
    if (this.last !== 0 && ms - this.last > 100) this.reset()
    if (this.last === 0) this.start = ms
    this.last = ms
    const now = Math.trunc((ms - this.start) / Falls.STEP)
    let out: Hit | null = null
    if (this.slot >= 0 && now !== this.slot) {
      const p = [this.sum[0] / this.sum[3], this.sum[1] / this.sum[3], this.sum[2] / this.sum[3]]
      for (let n = this.slot; n < now; n++) out = this.step(p) ?? out
      this.sum.fill(0)
    }
    this.slot = now
    this.sum[0] += x
    this.sum[1] += y
    this.sum[2] += z
    this.sum[3] += 1
    return out
  }

  private get end(): number {
    return this.first + this.g.length
  }

  private at(i: number): number {
    const idx = Math.max(0, Math.min(this.g.length - 1, i - this.first))
    return this.g[idx]
  }

  private axis(i: number): number[] {
    const idx = Math.max(0, Math.min(this.a.length - 1, i - this.first))
    return this.a[idx]
  }

  // One 20 ms step. A hit is judged 2.5 seconds later, when it is known how the person lies.
  step(p: readonly number[]): Hit | null {
    this.a.push([p[0], p[1], p[2]])
    this.g.push(Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]))
    if (this.g.length > Falls.KEEP + 200) {
      this.a.splice(0, 200)
      this.g.splice(0, 200)
      this.first += 200
    }
    const i = this.end - Falls.NEAR
    if (i >= this.first && this.at(i) > Falls.HIT && i - this.peak >= Falls.NEAR) {
      let best = i
      let bestVal = this.at(i)
      for (let j = i + 1; j < i + Falls.NEAR; j++) {
        const v = this.at(j)
        if (v > bestVal) {
          best = j
          bestVal = v
        }
      }
      this.peak = best
      this.open.push(this.peak)
    }
    const k = this.open[0]
    if (k === undefined || this.end < k + Falls.POST) return null
    this.open.shift()
    const m = this.trees.margin(this.features(k))
    this.margins.push(m)
    return m > this.trees.limit ? { kind: 'fall', peakG: this.at(k), margin: m, at: k } : null
  }

  features(k: number): Float32Array {
    const pre = new Float64Array(Falls.PRE)
    for (let i = 0; i < Falls.PRE; i++) pre[i] = this.at(k - Falls.PRE + i)
    const post = new Float64Array(Falls.POST)
    for (let i = 0; i < Falls.POST; i++) post[i] = this.at(k + i)
    const late = post.subarray(Falls.PRE, Falls.POST)

    const avg = (v: Float64Array): number => {
      let s = 0
      for (let i = 0; i < v.length; i++) s += v[i]
      return s / v.length
    }
    const sd = (v: Float64Array): number => {
      const m = avg(v)
      let s = 0
      for (let i = 0; i < v.length; i++) {
        const d = v[i] - m
        s += d * d
      }
      return Math.sqrt(s / v.length)
    }
    const mean = (from: number, n: number): [number, number, number] => {
      let x = 0, y = 0, z = 0
      for (let i = 0; i < n; i++) {
        const ax = this.axis(from + i)
        x += ax[0]
        y += ax[1]
        z += ax[2]
      }
      return [x / n, y / n, z / n]
    }
    const len = (v: [number, number, number]): number => Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])

    const u = mean(k - Falls.PRE, Falls.PRE / 2)
    const w = mean(k + Falls.POST - Falls.PRE, Falls.PRE)

    let low = 0
    for (let n = 0; n < pre.length; n++) if (pre[n] < pre[low]) low = n

    let preLt04 = 0
    let preLt07 = 0
    for (let i = 0; i < pre.length; i++) {
      if (pre[i] < 0.4) preLt04++
      if (pre[i] < 0.7) preLt07++
    }

    let lateMin = late[0]
    let lateMax = late[0]
    let lateDiffSum = 0
    let lateOneSum = 0
    for (let i = 0; i < late.length; i++) {
      const v = late[i]
      if (v < lateMin) lateMin = v
      if (v > lateMax) lateMax = v
      if (i > 0) lateDiffSum += Math.abs(v - late[i - 1])
      lateOneSum += Math.abs(v - 1)
    }

    let postHits = 0
    for (let i = 0; i < post.length; i++) if (post[i] > Falls.HIT) postHits++

    let maxJump = 0
    for (let i = k - 9; i < k + 10; i++) {
      const jump = Math.abs(this.at(i) - this.at(i - 1))
      if (jump > maxJump) maxJump = jump
    }

    const dot = u[0] * w[0] + u[1] * w[1] + u[2] * w[2]
    const raw = [
      this.at(k),
      pre[low],
      preLt04,
      preLt07,
      sd(pre),
      avg(pre),
      sd(post.subarray(0, Falls.PRE)),
      sd(late),
      lateMax - lateMin,
      lateDiffSum / (late.length - 1),
      lateOneSum / late.length,
      postHits,
      maxJump,
      dot / (len(u) * len(w) + 1e-6),
      Falls.PRE - low,
    ]
    return Float32Array.from(raw, Math.fround)
  }
}

export function run(trees: Trees, flat: readonly number[]): RunResult {
  const count = Math.floor(flat.length / 3)
  if (count === 0) return { margins: [], best: null, asked: false, askedAt: null }
  const f = new Falls(trees)
  let asked = false
  let askedAt: number | null = null
  const record = (hit: Hit | null) => {
    if (hit && !asked) {
      asked = true
      askedAt = hit.at
    }
  }
  for (let i = 0; i < count; i++) {
    record(f.step([flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]]))
  }
  const last = [flat[(count - 1) * 3], flat[(count - 1) * 3 + 1], flat[(count - 1) * 3 + 2]]
  for (let i = 0; i < Falls.POST + Falls.NEAR; i++) {
    record(f.step(last))
  }
  const margins = f.margins.slice()
  const best = margins.length ? Math.max(...margins) : null
  return { margins, best, asked, askedAt }
}
