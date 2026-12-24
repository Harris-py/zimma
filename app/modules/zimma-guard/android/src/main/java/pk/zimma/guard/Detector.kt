package pk.zimma.guard

import kotlin.math.abs
import kotlin.math.max

data class Hit(val kind: String, val peakG: Double, val freeFallMs: Double, val speedKmh: Double?)

// The same two rules as src/motion.ts. In a pocket all day the drop rule also waits until the phone lies still,
// so a phone that is caught or picked straight up asks nothing. The numbers are starting guesses.
class Detector {
  private var last = 0L
  private var low = 0L
  private var fall = 0L
  private var fallEnd = 0L
  private var moving = 0L
  private var movingSpeed = 0.0
  private var impact = 0L
  private var hit = 0.0
  private var dropped: Hit? = null
  private var droppedAt = 0L
  private var stillFrom = 0L
  private var level = 1.0

  fun reset() {
    last = 0; low = 0; fall = 0; fallEnd = 0; moving = 0; impact = 0; dropped = null; stillFrom = 0
  }

  fun add(ms: Long, g: Double, speed: Double?): Hit? {
    if (ms <= last) return null
    // Never bridge a pause in the readings.
    if (last != 0L && ms - last > 100) { low = 0; fallEnd = 0; stillFrom = 0 }
    last = ms
    return crash(ms, g, speed) ?: drop(ms, g)
  }

  private fun drop(ms: Long, g: Double): Hit? {
    if (g < 0.4) {
      if (low == 0L) low = ms
      fallEnd = 0
    } else if (low != 0L) {
      fall = ms - low; fallEnd = ms; low = 0
    }
    if (fallEnd != 0L && ms - fallEnd <= 500 && fall >= 100 && g > 2.5) {
      dropped = Hit("fall", max(g, dropped?.peakG ?: 0.0), fall.toDouble(), null)
      droppedAt = ms; stillFrom = 0
    }
    val d = dropped ?: return null
    if (ms - droppedAt > 10_000) { dropped = null; return null }
    if (ms - droppedAt < 700) return null
    if (stillFrom == 0L || abs(g - level) > 0.12) { stillFrom = ms; level = g }
    if (ms - stillFrom < 2_000) return null
    dropped = null
    return d
  }

  private fun crash(ms: Long, g: Double, speed: Double?): Hit? {
    if (impact != 0L && ms - impact > 10_000) { impact = 0; moving = 0 }
    if (impact != 0L) {
      hit = max(hit, g)
      if (speed != null && speed < 5) {
        impact = 0; moving = 0; dropped = null
        return Hit("crash", hit, 0.0, movingSpeed)
      }
    } else if (moving != 0L && ms - moving < 5_000 && g > 4) {
      impact = ms; hit = g
    } else if (speed != null && speed > 25) {
      moving = ms; movingSpeed = speed
    } else if (speed != null && speed < 5) moving = 0
    return null
  }
}
