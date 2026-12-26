package pk.zimma.guard

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject

// What the service needs when the app's own code is not running. Private to Zimma, never in a backup.
object Store {
  private fun box(c: Context): SharedPreferences = c.getSharedPreferences("zimma.guard", Context.MODE_PRIVATE)
  fun settings(c: Context) = JSONObject(box(c).getString("settings", null) ?: "{}")
  fun settings(c: Context, v: JSONObject) { box(c).edit().putString("settings", v.toString()).commit() }

  // Sealed alerts, ours and those we carry.
  @Synchronized fun bag(c: Context) = try { org.json.JSONArray(box(c).getString("bag", null) ?: "[]").let { a -> (0 until a.length()).map { a.getJSONObject(it) } } } catch (_: Exception) { emptyList() }
  @Synchronized fun bag(c: Context, v: List<JSONObject>) { box(c).edit().putString("bag", org.json.JSONArray(v).toString()).commit() }

  // One question at a time. choice: nothing, "ok" or "send-now". id: the server has it.
  @Synchronized fun asking(c: Context): JSONObject? = box(c).getString("asking", null)?.let { JSONObject(it) }
  @Synchronized fun ask(c: Context, v: JSONObject?) {
    box(c).edit().apply { if (v == null) remove("asking") else putString("asking", v.toString()) }.commit()
  }
  // Changes the question only if it is still the same one.
  @Synchronized fun change(c: Context, clientId: String, f: (JSONObject) -> Unit): JSONObject? {
    val v = asking(c)?.takeIf { it.getString("clientId") == clientId } ?: return null
    f(v); ask(c, v)
    return v
  }
  @Synchronized fun clear(c: Context, clientId: String) { if (asking(c)?.getString("clientId") == clientId) ask(c, null) }

  fun rest(c: Context, until: Long) { box(c).edit().putLong("rest", until).apply() }
  // An emergency is open in the app. That can never switch protection off for longer than two hours.
  fun quiet(c: Context): Boolean {
    val now = System.currentTimeMillis(); val s = settings(c)
    // An old question nobody opened must not keep protection off for ever.
    return asking(c)?.let { now - it.optLong("created") in 0..7_200_000 } == true || box(c).getLong("rest", 0) in (now + 1)..(now + 60_000) ||
      s.optBoolean("busy") && now - s.optLong("busyAt") in 0..7_200_000
  }
}
