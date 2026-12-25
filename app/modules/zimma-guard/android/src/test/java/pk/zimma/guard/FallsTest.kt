package pk.zimma.guard

import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import kotlin.math.max

class FallsTest {
  private val trees = Trees(File("src/main/res/raw/zimma_falls.txt").readText())
  private val cases = JSONArray(File(System.getenv("ZIMMA_FALLS") ?: "src/test/resources/falls.json").readText()).let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
  private fun path(n: Int) = cases[n].getJSONArray("a").let { v -> (0 until v.length() / 3).map { i -> DoubleArray(3) { v.getDouble(i * 3 + it) } } }

  // Invented movement, with the answer the training computer gave. ZIMMA_FALLS can point to real recordings. The phone must reach the same answer as the training computer.
  @Test fun sameAnswerAsTraining() {
    for ((n, c) in cases.withIndex()) {
      val f = Falls(trees); var asked = false; val p = path(n)
      p.forEach { asked = f.step(it) != null || asked }
      repeat(Falls.POST + Falls.NEAR) { asked = f.step(p.last()) != null || asked } // training also repeats the last reading
      assertEquals(c.getString("name") + " " + c.getDouble("margin"), c.getDouble("margin") > trees.limit, asked)
    }
    assertTrue(cases.count { it.getBoolean("fall") } >= 10 && cases.count { !it.getBoolean("fall") } >= 10)
  }
  @Test fun anyReadingSpeed() {
    for ((n, c) in cases.withIndex()) if (c.getBoolean("fall") && c.getDouble("margin") > trees.limit + 2) {
      val f = Falls(trees); var hit: Hit? = null; var ms = 1000L
      for (p in path(n)) { for (k in 0..3) hit = f.add(ms + k * 5, p[0], p[1], p[2]) ?: hit; ms += 20 }
      repeat(200) { val p = path(n).last(); hit = f.add(ms, p[0], p[1], p[2]) ?: hit; ms += 20 }
      assertEquals(c.getString("name"), "fall", hit?.kind)
    }
  }
  @Test fun quietPhoneAndPausesAskNothing() {
    val f = Falls(trees)
    for (i in 0 until 5000L) assertNull(f.add(1000 + i * 20, 0.0, 0.0, 1.0))
    assertNull(f.add(200_000, 0.0, 0.0, 6.0)); assertNull(f.add(300_000, 0.0, 0.0, 1.0))
  }
}
