package pk.zimma.guard

import android.content.Context
import org.json.JSONObject
import kotlin.concurrent.thread

// Sends the alert when the app itself is not open. The same clientId is used every time, so the server makes one emergency,
// also when the app opens in the middle and sends it too. If nobody answers, the server opens it by itself.
class Sender(private val c: Context, private val clientId: String, private val done: (String) -> Unit) {
  @Volatile private var stopped = false
  private val lock = Object()
  fun stop() { stopped = true; wake() }
  fun wake() { synchronized(lock) { lock.notifyAll() } }

  fun start() = thread(name = "zimma-send") {
    var pause = 1000L
    val end = System.currentTimeMillis() + 2 * 3_600_000
    while (!stopped && System.currentTimeMillis() < end) {
      val q = Store.asking(c)?.takeIf { it.getString("clientId") == clientId } ?: return@thread
      val choice = q.optString("choice")
      val id = q.optString("id")
      try {
        // Nothing left the phone yet, so "I'm OK" needs no message.
        if (choice == "ok" && !q.optBoolean("tried")) { finish("ok"); return@thread }
        val s = Store.settings(c)
        val base = s.getString("base")
        val token = Web.post(base, "device", null, JSONObject().put("deviceId", s.getString("deviceId"))).getString("token")
        if (stopped) return@thread
        if (id.isEmpty()) {
          Store.change(c, clientId) { it.put("tried", true) } ?: return@thread
          val e = Web.post(base, "emergencies", token, q.getJSONObject("body"))
          Store.change(c, clientId) { it.put("id", e.getString("id")) } ?: return@thread
          pause = 1000
          continue
        }
        val late = System.currentTimeMillis() > q.getLong("deadline")
        val act = if (choice == "ok") "ok" else if (choice == "send-now" || late) "send-now" else ""
        if (act.isNotEmpty()) {
          try { Web.post(base, "emergencies/$id/$act", token, JSONObject()) }
          // The server already opened it by itself, which is what "send" wants.
          catch (e: Web.Refused) {
            if (e.code !in 400..499 || e.code == 401 || e.code == 429) throw e
            // "I'm OK" came too late. The person must see that help was asked for.
            if (act == "ok") {
              // Or the first "I'm OK" did arrive and only the reply was lost. The same clientId gives the same emergency back.
              val now = Web.post(base, "emergencies", token, q.getJSONObject("body")).optString("status")
              finish(if (now == "false_alarm" || now == "closed") "ok" else "late"); return@thread
            }
          }
          if (Store.asking(c)?.optString("choice") == "ok" && act != "ok") continue
          finish(if (act == "ok") "ok" else "sent"); return@thread
        }
        synchronized(lock) { lock.wait(maxOf(200, q.getLong("deadline") - System.currentTimeMillis() + 300)) }
      } catch (e: Exception) {
        // No way to the server. A Zimma phone nearby may have one. Only after the question has ended without "I'm OK".
        if (e !is Web.Refused && choice != "ok" && (choice == "send-now" || System.currentTimeMillis() > q.getLong("deadline"))) {
          if (Relay.of(c).ask(clientId, q.getJSONObject("body"))) Store.change(c, clientId) { it.put("tried", true) }
        }
        synchronized(lock) { if (!stopped) lock.wait(pause) }
        pause = minOf(pause * 2, 20_000)
      }
    }
  }
  private fun finish(how: String) { if (!stopped) { if (how == "ok") Store.clear(c, clientId); done(how) } }
}
