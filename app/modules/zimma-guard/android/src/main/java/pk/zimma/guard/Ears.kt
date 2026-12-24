package pk.zimma.guard

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

// Which speech languages this phone can hear by itself, without the internet.
object Ears {
  val tongues = listOf("ur-PK", "hi-IN", "en-US")
  @Volatile var ready: List<String>? = null
  @Volatile private var offered: List<String> = emptyList()
  private var asked = 0L

  fun intent(tongue: String): Intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, tongue).putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true).putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
  private fun has(c: Context) = Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(c)
  // "ur" also counts for "ur-PK": phones write the same language in different ways.
  fun pick(from: List<String>) = tongues.filter { t -> from.any { it.replace('_', '-').substringBefore('-').equals(t.substringBefore('-'), true) } }

  // "yes", "no", "add" (can be downloaded) or "unknown" (older Android cannot tell us).
  fun state(c: Context): String {
    if (!has(c)) return "no"
    if (c.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) return "mic"
    if (Build.VERSION.SDK_INT < 33) return "unknown"
    look(c)
    val r = ready ?: return "unknown"
    return if (r.isNotEmpty()) "yes" else if (offered.isNotEmpty()) "add" else "no"
  }
  fun look(c: Context) {
    if (Build.VERSION.SDK_INT < 33 || !has(c) || System.currentTimeMillis() - asked < 10_000) return
    asked = System.currentTimeMillis()
    val app = c.applicationContext
    Handler(Looper.getMainLooper()).post {
      try {
        val s = SpeechRecognizer.createOnDeviceSpeechRecognizer(app)
        s.checkRecognitionSupport(intent(tongues[0]), app.mainExecutor, object : RecognitionSupportCallback {
          override fun onSupportResult(r: RecognitionSupport) {
            offered = pick(r.supportedOnDeviceLanguages + r.pendingOnDeviceLanguages); ready = pick(r.installedOnDeviceLanguages); s.destroy()
          }
          override fun onError(e: Int) { s.destroy() }
        })
      } catch (_: Exception) { }
    }
  }
  fun add(c: Context) {
    if (Build.VERSION.SDK_INT < 33 || !has(c)) return
    val app = c.applicationContext
    Handler(Looper.getMainLooper()).post {
      try {
        val s = SpeechRecognizer.createOnDeviceSpeechRecognizer(app)
        s.triggerModelDownload(intent(offered.firstOrNull() ?: return@post)); asked = 0
        Handler(Looper.getMainLooper()).postDelayed({ s.destroy() }, 5000)
      } catch (_: Exception) { }
    }
  }
}
