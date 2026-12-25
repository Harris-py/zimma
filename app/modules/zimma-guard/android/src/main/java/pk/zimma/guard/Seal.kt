package pk.zimma.guard

import org.json.JSONObject
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// Closes an alert so that only the Zimma server can read it, not the phone that carries it. server/src/relay.ts opens it.
object Seal {
  class Closed(val sealed: String, val receiptKey: String)
  private val b64 = Base64.getEncoder(); private val un64 = Base64.getDecoder()
  private fun mac(key: ByteArray, vararg parts: ByteArray) = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); parts.forEach { update(it) }; doFinal() }
  private fun derive(shared: ByteArray, from: ByteArray, use: String) = mac(mac(from, shared), "zimma-relay-1 $use".toByteArray(), byteArrayOf(1))
  private fun fixed(n: BigInteger) = n.toByteArray().let { b -> if (b.size >= 32) b.copyOfRange(b.size - 32, b.size) else ByteArray(32 - b.size) + b }

  fun close(serverKey: String, text: String): Closed {
    val pair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
    val curve = AlgorithmParameters.getInstance("EC").apply { init(ECGenParameterSpec("secp256r1")) }.getParameterSpec(ECParameterSpec::class.java)
    val p = un64.decode(serverKey); require(p.size == 65 && p[0] == 4.toByte())
    val server = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(BigInteger(1, p.copyOfRange(1, 33)), BigInteger(1, p.copyOfRange(33, 65))), curve))
    val w = (pair.public as ECPublicKey).w
    val from = byteArrayOf(4) + fixed(w.affineX) + fixed(w.affineY)
    val shared = KeyAgreement.getInstance("ECDH").run { init(pair.private); doPhase(server, true); generateSecret() }
    val iv = ByteArray(12).also { SecureRandom().nextBytes(it) }
    val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, SecretKeySpec(derive(shared, from, "help"), "AES"), GCMParameterSpec(128, iv)) }
    return Closed(b64.encodeToString(byteArrayOf(1) + from + iv + c.doFinal(text.toByteArray())), b64.encodeToString(derive(shared, from, "receipt")))
  }
  // Only the server could have made this answer, so a stranger's phone cannot pretend that help was asked for.
  fun receipt(key: String, box: String): JSONObject? = try {
    val b = un64.decode(box)
    val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, SecretKeySpec(un64.decode(key), "AES"), GCMParameterSpec(128, b, 0, 12)) }
    JSONObject(String(c.doFinal(b, 12, b.size - 12)))
  } catch (_: Exception) { null }
}
