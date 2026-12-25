package pk.zimma.guard

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class BagTest {
  private val server = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair().public.let { k ->
    fun f(n: java.math.BigInteger) = n.toByteArray().let { b -> ByteArray(32).also { o -> b.takeLast(32).forEachIndexed { i, v -> o[32 - minOf(32, b.size) + i] = v } } }
    Base64.getEncoder().encodeToString(byteArrayOf(4) + f((k as ECPublicKey).w.affineX) + f(k.w.affineY)) }
  private val alert = Seal.close(server, """{"deviceId":"secret-phone","body":{"clientId":"a"}}""")
  private fun answer(key: String, text: String): String { // what the server does
    val iv = ByteArray(12).also { SecureRandom().nextBytes(it) }
    val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, SecretKeySpec(Base64.getDecoder().decode(key), "AES"), GCMParameterSpec(128, iv)) }
    return Base64.getEncoder().encodeToString(iv + c.doFinal(text.toByteArray()))
  }

  @Test fun sealedAlertsShowNothingAndAreNeverTheSame() {
    val raw = String(Base64.getDecoder().decode(alert.sealed), Charsets.ISO_8859_1)
    assertFalse(raw.contains("secret-phone"))
    assertFalse(alert.sealed == Seal.close(server, """{"deviceId":"secret-phone","body":{"clientId":"a"}}""").sealed)
  }
  @Test fun passedOnThreeTimesAndNeverLonger() {
    val now = 1_000_000L
    var from = Bag().apply { own("a", alert, now); own("a", alert, now) }
    assertEquals(1, from.offer(now).length())
    assertFalse("nothing says whose it is", from.offer(now).toString().contains("clientId"))
    var at = now
    repeat(3) { val next = Bag(); at += 60_000; assertEquals(1, next.take(from.offer(at), at).size); from = next }
    assertEquals("the third carrier keeps it and does not pass it on", 0, from.offer(at).length())
    assertEquals(1, from.waiting(at).size)
    assertEquals("two hours after it was made, everywhere", 0, from.waiting(now + Bag.KEEP + 1).size)
  }
  @Test fun onlyTheServerCanSayItArrived() {
    val b = Bag().apply { own("a", alert, 0) }; val tag = Bag.tag(alert.sealed)
    assertEquals("looking", b.state("a"))
    assertEquals(listOf("a"), b.carried(listOf(tag))); assertEquals("carried", b.state("a"))
    for (lie in listOf("", "AAAA", answer(Base64.getEncoder().encodeToString(ByteArray(32)), """{"clientId":"a"}"""), answer(alert.receiptKey, """{"clientId":"b"}"""))) assertNull(b.delivered(tag, lie))
    assertEquals("carried", b.state("a"))
    assertEquals("a", b.delivered(tag, answer(alert.receiptKey, """{"clientId":"a"}""")))
    assertEquals("delivered", b.state("a")); assertEquals(0, b.offer(1).length())
  }
  @Test fun rubbishAndFloodsAreRefused() {
    val b = Bag().apply { own("a", alert, 0) }
    fun one(sealed: String, hops: Int = 0, left: Long = 5000) = JSONArray().put(JSONObject().put("sealed", sealed).put("hops", hops).put("left", left))
    val long = "x".repeat(200)
    for (bad in listOf(JSONArray().put(1).put(JSONObject()), one("short"), one("x".repeat(20_000)), one(long, 3), one(long, -1), one(long, 0, 0))) assertTrue(b.take(bad, 0).isEmpty())
    repeat(5) { n -> b.take(JSONArray((0..40).map { JSONObject().put("sealed", "y".repeat(150) + n + "-" + it).put("hops", 0).put("left", 99_999_999_999) }), 0) }
    assertEquals(Bag.MOST, b.waiting(0).size); assertEquals("looking", b.state("a"))
    assertTrue(b.waiting(Bag.KEEP + 1).isEmpty())
  }
}
