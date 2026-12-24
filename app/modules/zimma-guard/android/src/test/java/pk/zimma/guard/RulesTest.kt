package pk.zimma.guard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class RulesTest {
  private class Phone(val d: Detector = Detector()) {
    var ms = 1000L; var hit: Hit? = null
    fun hold(g: Double, forMs: Int, speed: Double? = null): Phone { repeat(forMs / 20) { ms += 20; d.add(ms, g, speed)?.let { hit = it } }; return this }
    // A hand that moves: up and down by more than the limit.
    fun shake(forMs: Int): Phone { repeat(forMs / 40) { hold(.8, 20); hold(1.3, 20) }; return this }
  }
  @Test fun fallThenStillAsks() { val h = Phone().hold(1.0, 500).hold(.1, 300).hold(4.0, 40).hold(1.0, 4000).hit; assertNotNull(h); assertEquals("fall", h!!.kind); assertEquals(4.0, h.peakG, .01) }
  @Test fun pickedUpAsksNothing() { assertNull(Phone().hold(1.0, 500).hold(.1, 300).hold(4.0, 40).shake(12_000).hold(1.0, 5000).hit) }
  @Test fun shortDropAsksNothing() { assertNull(Phone().hold(1.0, 500).hold(.1, 60).hold(4.0, 40).hold(1.0, 5000).hit) }
  @Test fun softLandingAsksNothing() { assertNull(Phone().hold(1.0, 500).hold(.1, 300).hold(2.0, 40).hold(1.0, 5000).hit) }
  @Test fun crashNeedsSpeedHitAndStop() {
    assertEquals("crash", Phone().hold(1.0, 2000, 50.0).hold(6.0, 60, 48.0).hold(1.0, 3000, 2.0).hit?.kind)
    assertNull(Phone().hold(1.0, 2000, 50.0).hold(6.0, 60, 48.0).hold(1.0, 12_000, 45.0).hit)
    assertNull(Phone().hold(1.0, 2000, 10.0).hold(6.0, 60, 10.0).hold(1.0, 3000, 2.0).hit)
  }
  @Test fun aGapIsNeverAFall() { val p = Phone().hold(1.0, 500).hold(.1, 40); p.ms += 5000; assertNull(p.hold(4.0, 40).hold(1.0, 5000).hit) }
  @Test fun words() {
    assertEquals("help", Words.meaning(listOf("مدد کرو"))); assertEquals("help", Words.meaning(listOf("Help me")))
    assertEquals("ok", Words.meaning(listOf("میں ٹھیک ہوں"))); assertEquals("ok", Words.meaning(listOf("I'm okay.")))
    assertNull(Words.meaning(listOf("میں ٹھیک نہیں ہوں"))); assertNull(Words.meaning(listOf("not okay"))); assertNull(Words.meaning(listOf("مدد نہیں چاہیے"))); assertNull(Words.meaning(emptyList()))
  }
}
