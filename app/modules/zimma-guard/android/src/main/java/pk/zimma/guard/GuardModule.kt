package pk.zimma.guard

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.File

class GuardModule : Module() {
  private val c: Context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("ZimmaGuard")

    // The settings the service needs when the app is not running. Turns the service on or off.
    Function("configure") { json: String ->
      val v = JSONObject(json).put("busyAt", System.currentTimeMillis())
      Store.settings(c, v)
      if (v.optBoolean("on") || v.optBoolean("near")) GuardService.start(c) else if (Store.asking(c) == null) GuardService.stop(c)
    }
    // The question the service asked while the app was away. From now on the app looks after it.
    Function("take") {
      val q = Store.asking(c)
      // "I'm OK" is still on its way to the server. The service finishes that by itself.
      if (q == null || q.optString("choice") == "ok" && q.optString("end") != "late") null
      else { Store.ask(c, null); GuardService.live?.handOver(); q.toString() }
    }
    Function("test") { GuardService.start(c, GuardService.TEST) }
    Function("state") {
      val live = GuardService.live
      mapOf(
        "running" to (live != null && SystemClock.elapsedRealtime() - live.lastReading < 10_000),
        "sleeps" to (live?.wakeSensor == true),
        "fullScreen" to (Build.VERSION.SDK_INT < 34 || c.getSystemService(NotificationManager::class.java).canUseFullScreenIntent()),
        "notifications" to c.getSystemService(NotificationManager::class.java).areNotificationsEnabled(),
        "unrestricted" to c.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(c.packageName),
        "listens" to Ears.state(c))
    }
    Function("links") { Links.state(c) }
    Function("relay") { clientId: String, body: String -> try { Relay.of(c).ask(clientId, JSONObject(body)) } catch (_: Exception) { false } }
    Function("relayed") { clientId: String -> Relay.of(c).state(clientId) }
    Function("unrelay") { clientId: String -> Relay.of(c).forget(clientId) }
    Function("connect") { what: String -> Links.open(c, what) }
    Function("addSpeech") { Ears.add(c) }
    Function("open") { what: String ->
      val own = Uri.parse("package:" + c.packageName)
      val i = if (what == "fullScreen" && Build.VERSION.SDK_INT >= 34) Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, own) else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, own)
      try { c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) { }
    }

    AsyncFunction("extractTextFromImage") { path: String, promise: Promise ->
      try {
        val reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        reader.process(InputImage.fromFilePath(c, Uri.fromFile(File(path))))
          .addOnSuccessListener { t -> promise.resolve(rows(t.textBlocks.flatMap { it.lines }.mapNotNull { l -> l.boundingBox?.let { b -> Row(l.text, b.left, b.top, b.bottom) } })) }
          .addOnFailureListener { promise.reject("ERR_READ", "Could not read the photo.", it) }
          .addOnCompleteListener { reader.close() }
      } catch (e: Exception) { promise.reject("ERR_READ", "Could not read the photo.", e) }
    }

    OnActivityEntersForeground {
      GuardService.appOpen = true
      // Location may have been allowed in the settings meanwhile. Only an open app may start it again.
      if (Store.settings(c).let { it.optBoolean("on") || it.optBoolean("near") }) GuardService.start(c)
    }
    OnActivityEntersBackground { GuardService.appOpen = false }
    OnActivityDestroys { GuardService.appOpen = false }
    OnDestroy { GuardService.appOpen = false }
  }

  class Row(val text: String, val left: Int, val top: Int, val bottom: Int) { val mid get() = (top + bottom) / 2 }
  // Reports are tables: "Blood group" and "B+" are read as two pieces. Put pieces at the same height on one line,
  // but never two headings: "Allergies: x" beside "Diagnosis: y" must stay apart.
  private fun rows(all: List<Row>): List<String> {
    val out = mutableListOf<MutableList<Row>>()
    for (r in all.sortedBy { it.mid }) {
      val near = out.lastOrNull()?.takeIf { l -> kotlin.math.abs(l.map { it.mid }.average() - r.mid) < (r.bottom - r.top) * .5 && (l + r).count { ':' in it.text } <= 1 }
      if (near != null) near.add(r) else out.add(mutableListOf(r))
    }
    return out.map { l -> l.sortedBy { it.left }.joinToString(" ") { it.text } }
  }
}
