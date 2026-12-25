package pk.zimma.guard

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

// Finds a person falling, not only a phone dropping: 120 small decision trees (XGBoost), learned from SisFall, recordings of
// 38 people acting falls and daily life with a sensor at the waist. It runs on the phone and costs almost nothing.
// It only decides to ask "Are you OK?". It never decides who gets help.
class Trees(text: String) {
  private class Node(val f: Int, val v: Float, val yes: Int, val no: Int)
  private val base: Double; val limit: Double; private val trees: List<Array<Node>>
  init {
    val l = text.trim().lines(); val (b, t) = l[0].split(' ').map { it.toDouble() }; base = b; limit = t
    trees = l.drop(1).map { t -> t.split(';').map { n -> n.split(' ').let { p -> if (p[0] == "l") Node(-1, p[1].toFloat(), 0, 0) else Node(p[0].toInt(), p[1].toFloat(), p[2].toInt(), p[3].toInt()) } }.toTypedArray() }
  }
  fun margin(x: FloatArray): Double = trees.fold(base) { s, t -> var n = t[0]; while (n.f >= 0) n = t[if (x[n.f] < n.v) n.yes else n.no]; s + n.v }
}

// Reads x, y, z in g. Keeps the last few seconds at 50 readings a second, whatever speed the phone gives.
class Falls(private val trees: Trees) {
  companion object { const val STEP = 20L; const val PRE = 50; const val POST = 125; const val HIT = 1.6; const val NEAR = 25; const val KEEP = PRE + 2 * NEAR + POST + 10 }
  private val a = ArrayList<DoubleArray>(); private val g = ArrayList<Double>()
  private var first = 0L; private var start = 0L; private var last = 0L; private var peak = -999L // positions count from the first reading
  private val sum = DoubleArray(4); private var slot = -1L
  private val open = ArrayDeque<Long>()
  fun reset() { a.clear(); g.clear(); first = 0; last = 0; peak = -999; sum.fill(0.0); slot = -1; open.clear() }

  fun add(ms: Long, x: Double, y: Double, z: Double): Hit? {
    if (last != 0L && ms <= last) return null
    if (last != 0L && ms - last > 100) reset() // never bridge a pause
    if (last == 0L) start = ms
    last = ms
    val now = (ms - start) / STEP; var out: Hit? = null
    if (slot >= 0 && now != slot) {
      val p = doubleArrayOf(sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3])
      for (n in slot until now) out = step(p) ?: out // a missed reading repeats the last one
      sum.fill(0.0)
    }
    slot = now; sum[0] += x; sum[1] += y; sum[2] += z; sum[3] += 1.0
    return out
  }
  private val end get() = first + g.size
  private fun at(i: Long) = g[(i - first).coerceIn(0, g.size - 1L).toInt()]
  private fun axis(i: Long) = a[(i - first).coerceIn(0, a.size - 1L).toInt()]

  // One 20 ms step. A hit is judged 2.5 seconds later, when it is known how the person lies.
  fun step(p: DoubleArray): Hit? {
    a += p; g += sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2])
    if (g.size > KEEP + 200) { repeat(200) { a.removeAt(0); g.removeAt(0) }; first += 200 }
    val i = end - NEAR // so the highest point of the next half second is known
    if (i >= first && at(i) > HIT && i - peak >= NEAR) { peak = (i until i + NEAR).maxByOrNull { at(it) }!!; open += peak }
    val k = open.firstOrNull() ?: return null
    if (end < k + POST) return null
    open.removeFirst()
    return if (trees.margin(features(k)) > trees.limit) Hit("fall", at(k), 0.0, null) else null
  }
  fun features(k: Long): FloatArray {
    val pre = DoubleArray(PRE) { at(k - PRE + it) }; val post = DoubleArray(POST) { at(k + it) }; val late = post.copyOfRange(PRE, POST)
    fun sd(v: DoubleArray) = v.average().let { m -> sqrt(v.sumOf { (it - m) * (it - m) } / v.size) }
    fun mean(from: Long, n: Int) = DoubleArray(3) { c -> (0 until n).sumOf { axis(from + it)[c] } / n }
    fun len(v: DoubleArray) = sqrt(v.sumOf { it * it })
    val u = mean(k - PRE, PRE / 2); val w = mean(k + POST - PRE, PRE)
    var low = 0; for (n in pre.indices) if (pre[n] < pre[low]) low = n
    return doubleArrayOf(at(k), pre[low], pre.count { it < .4 }.toDouble(), pre.count { it < .7 }.toDouble(), sd(pre), pre.average(), sd(post.copyOf(PRE)), sd(late),
      late.max() - late.min(), (1 until late.size).sumOf { abs(late[it] - late[it - 1]) } / (late.size - 1), late.sumOf { abs(it - 1) } / late.size, post.count { it > HIT }.toDouble(),
      (k - 9 until k + 10).maxOf { abs(at(it) - at(it - 1)) }, (0..2).sumOf { u[it] * w[it] } / (len(u) * len(w) + 1e-6), (PRE - low).toDouble()).map { it.toFloat() }.toFloatArray()
  }
}
