package pk.zimma.guard

import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

// The sealed alerts this phone holds: its own, and those it carries for others. No Android code, so the rules can be tested.
// An alert: tag, sealed, until, hops, and for our own also clientId and key. "receipt" means the server has it.
class Bag(private var items: List<JSONObject> = emptyList(), private val save: (List<JSONObject>) -> Unit = {}) {
  companion object {
    const val KEEP = 2 * 3_600_000L; const val HOPS = 3; const val MOST = 12; const val BIG = 11_000
    fun tag(sealed: String) = MessageDigest.getInstance("SHA-256").digest(sealed.toByteArray()).take(6).joinToString("") { "%02x".format(it) }
  }
  private fun set(v: List<JSONObject>) { items = v; save(v) }
  @Synchronized fun all(now: Long): List<JSONObject> {
    val left = items.filter { now < it.getLong("until") }
    if (left.size != items.size) set(left)
    return left
  }
  @Synchronized fun mine(clientId: String) = items.firstOrNull { it.optString("clientId") == clientId }
  @Synchronized fun own(clientId: String, sealed: Seal.Closed, now: Long) {
    if (mine(clientId) != null) return
    set(items + JSONObject().put("tag", tag(sealed.sealed)).put("sealed", sealed.sealed).put("until", now + KEEP).put("hops", 0).put("clientId", clientId).put("key", sealed.receiptKey))
  }
  @Synchronized fun drop(clientId: String) { if (mine(clientId) != null) set(items.filter { it.optString("clientId") != clientId }) }
  // What another phone may take: everything the server does not have yet, as far as we know. Nothing about whose it is.
  @Synchronized fun offer(now: Long) = JSONArray(all(now).filter { !it.has("receipt") && it.getInt("hops") < HOPS }
    .map { JSONObject().put("sealed", it.getString("sealed")).put("hops", it.getInt("hops")).put("left", it.getLong("until") - now) })
  // Returns the tags of what was offered. The time left never grows on the way.
  @Synchronized fun take(offered: JSONArray, now: Long): List<String> {
    val tags = mutableListOf<String>(); val add = mutableListOf<JSONObject>()
    for (n in 0 until minOf(offered.length(), MOST)) {
      val o = offered.optJSONObject(n) ?: continue
      val sealed = o.optString("sealed"); val hops = o.optInt("hops", HOPS); val left = o.optLong("left").coerceAtMost(KEEP)
      if (sealed.length !in 100..BIG || hops !in 0 until HOPS || left <= 0) continue
      val t = tag(sealed); tags += t
      if (items.none { it.getString("tag") == t } && add.none { it.getString("tag") == t }) add += JSONObject().put("tag", t).put("sealed", sealed).put("until", now + left).put("hops", hops + 1)
    }
    // Our own alerts are never pushed out by those of others.
    val room = MOST - items.size
    if (add.isNotEmpty() && room > 0) set(items + add.take(room))
    return tags.filter { t -> items.any { it.getString("tag") == t } }
  }
  @Synchronized fun waiting(now: Long) = all(now).filter { !it.has("receipt") }
  @Synchronized fun receipts(tags: Collection<String>) = JSONObject().apply { items.filter { it.has("receipt") && it.getString("tag") in tags }.forEach { put(it.getString("tag"), it.getString("receipt")) } }
  @Synchronized fun remove(tag: String) = set(items.filter { it.getString("tag") != tag })
  // Our own receipt must open with our own key. Returns the clientId when it was ours.
  @Synchronized fun delivered(tag: String, receipt: String): String? {
    val i = items.firstOrNull { it.getString("tag") == tag && !it.has("receipt") } ?: return null
    if (receipt.length > 2000) return null
    val id = i.optString("clientId")
    if (id.isNotEmpty() && Seal.receipt(i.getString("key"), receipt)?.optString("clientId") != id) return null
    i.put("receipt", receipt); set(items)
    return id.ifEmpty { null }
  }
  @Synchronized fun carried(tags: Collection<String>): List<String> {
    val own = items.filter { it.has("clientId") && it.getString("tag") in tags && !it.optBoolean("carried") }
    if (own.isNotEmpty()) { own.forEach { it.put("carried", true) }; set(items) }
    return own.map { it.getString("clientId") }
  }
  // off, looking, carried (another phone has it), or delivered (the server has it).
  @Synchronized fun state(clientId: String) = mine(clientId)?.let { if (it.has("receipt")) "delivered" else if (it.optBoolean("carried")) "carried" else "looking" } ?: "off"
}
