package pk.zimma.guard

import android.Manifest.permission.RECORD_AUDIO
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.SpeechRecognizer
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONObject

// "Are you OK?" over the lock screen. It works without the rest of the app.
class AlarmActivity : Activity() {
  private val main = Handler(Looper.getMainLooper())
  private lateinit var title: TextView
  private lateinit var other: TextView
  private lateinit var count: TextView
  private lateinit var note: TextView
  private lateinit var ok: Button
  private lateinit var send: Button
  private lateinit var open: Button
  private var ears: SpeechRecognizer? = null
  private var tongue = 0
  private var noEars = false
  private var ur = false
  private fun say(en: String, urdu: String) = if (ur) urdu else en

  override fun onCreate(b: Bundle?) {
    super.onCreate(b)
    if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
    else @Suppress("DEPRECATION") window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    ur = Store.settings(this).optString("lang") == "ur"
    val ink = Color.rgb(245, 242, 241); val paper = Color.rgb(10, 10, 11); val muted = Color.rgb(168, 165, 171); val red = Color.rgb(217, 45, 32)
    val d = resources.displayMetrics.density
    fun px(v: Int) = (v * d).toInt()
    fun text(size: Float, color: Int, bold: Boolean = false) = TextView(this).apply { textSize = size; setTextColor(color); gravity = Gravity.CENTER; if (bold) typeface = Typeface.DEFAULT_BOLD }
    fun button(label: String, back: Int, fore: Int, tall: Int, tap: () -> Unit) = Button(this).apply {
      text = label; textSize = 22f; isAllCaps = false; setTextColor(fore); typeface = Typeface.DEFAULT_BOLD; stateListAnimator = null; minHeight = px(tall)
      background = GradientDrawable().apply { setColor(back); cornerRadius = 24 * d }
      setOnClickListener { tap() }
    }
    title = text(34f, ink, true); other = text(24f, muted); count = text(64f, ink, true); note = text(17f, muted)
    count.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_NONE; note.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
    ok = button(say("I'm OK", "میں ٹھیک ہوں"), Color.rgb(46, 125, 70), Color.WHITE, 112) { GuardService.live?.choose("ok") ?: later("ok") }
    send = button(say("Send help now", "ابھی مدد بھیجیں"), red, Color.WHITE, 72) { GuardService.live?.choose("send-now") ?: later("send-now") }
    open = button(say("Open Zimma", "ذمہ کھولیں"), ink, paper, 72) { app() }
    val box = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(px(24), px(48), px(24), px(40)); setBackgroundColor(paper)
      for ((v, gap) in listOf(title to 0, other to 4, count to 20, note to 8, ok to 28, send to 14, open to 14))
        addView(v, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = px(gap) })
    }
    // Large text must still reach the buttons.
    setContentView(ScrollView(this).apply { isFillViewport = true; setBackgroundColor(paper); addView(box) })
  }
  // The service was closed by the phone. Its next start reads the answer.
  private fun later(v: String) { Store.asking(this)?.let { q -> Store.change(this, q.getString("clientId")) { it.put("choice", v) } }; GuardService.start(this, if (v == "ok") GuardService.OK else GuardService.SEND); draw() }
  private fun app() {
    // On a locked phone, show the unlock screen first. Without it Zimma would open behind the lock.
    if (Build.VERSION.SDK_INT >= 26) getSystemService(android.app.KeyguardManager::class.java).requestDismissKeyguard(this, null)
    packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it) }; finish()
  }

  private val tick = object : Runnable { override fun run() { draw(); main.postDelayed(this, 250) } }
  override fun onResume() { super.onResume(); GuardService.changed = { runOnUiThread { draw() } }; tick.run(); main.postDelayed(hear, 3500) }
  override fun onPause() { GuardService.changed = null; main.removeCallbacksAndMessages(null); deaf(); super.onPause() }
  @Deprecated("The question must be answered") override fun onBackPressed() { if (!asking(Store.asking(this))) @Suppress("DEPRECATION") super.onBackPressed() }

  private fun asking(q: JSONObject?) = q != null && q.optString("choice").isEmpty() && System.currentTimeMillis() < q.getLong("deadline")
  private var heardOk = false
  private fun draw() {
    val q = Store.asking(this)
    if (q == null || q.optString("choice") == "ok" && q.optString("end") != "late") { finish(); return }
    val ask = asking(q)
    for (v in listOf(ok, send, count)) v.visibility = if (ask) View.VISIBLE else View.GONE
    open.visibility = if (ask) View.GONE else View.VISIBLE
    if (ask) {
      title.text = say("Are you OK?", "آپ ٹھیک ہیں؟"); other.text = say("آپ ٹھیک ہیں؟", "Are you OK?")
      count.text = ((q.getLong("deadline") - System.currentTimeMillis() + 999) / 1000).toString()
      val v = if (heardOk) say("Tap I'm OK to stop.", "روکنے کے لیے «میں ٹھیک ہوں» دبائیں۔")
        else if (ears != null) say("Listening. Say “help” to send now.", "سن رہا ہے۔ ابھی بھیجنے کے لیے کہیں «مدد»۔")
        else say("No answer sends for help.", "جواب نہ دینے پر مدد مانگی جائے گی۔")
      if (note.text != v) note.text = v
    } else {
      deaf()
      val sent = q.optString("id").isNotEmpty()
      title.text = if (sent) say("Help was asked for", "مدد مانگ لی گئی ہے") else say("Not sent yet", "ابھی نہیں گیا"); other.text = say("مدد مانگ لی گئی ہے", "Help was asked for").takeIf { sent } ?: ""
      note.text = if (sent) say("Demo. No emergency service is connected.", "ڈیمو۔ کوئی ایمرجنسی سروس جڑی نہیں ہے۔") else say("Trying again by itself.", "خود دوبارہ کوشش کر رہا ہے۔")
    }
  }

  // --- Listening: only while this question is on the screen, only on the phone itself, and nothing is saved ---
  private val hear = Runnable { listen() }
  // Only languages that are on this phone, when Android can tell us.
  private val tongues get() = Ears.ready?.takeIf { it.isNotEmpty() } ?: Ears.tongues
  private fun listen() {
    if (noEars || !asking(Store.asking(this))) return
    if (Build.VERSION.SDK_INT < 31 || checkSelfPermission(RECORD_AUDIO) != PERMISSION_GRANTED || !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) { noEars = true; return }
    deaf()
    try {
      ears = SpeechRecognizer.createOnDeviceSpeechRecognizer(this).apply {
        setRecognitionListener(object : RecognitionListener {
          override fun onPartialResults(b: Bundle?) { said(b) }
          override fun onResults(b: Bundle?) { said(b); again(300) }
          override fun onError(e: Int) {
            // 12 and 13: this language is not on the phone. Try the next one, then give up quietly.
            if (e == 12 || e == 13) { tongue++; if (tongue >= tongues.size) { noEars = true; deaf(); return } }
            again(if (e == 12 || e == 13) 50 else 800)
          }
          override fun onReadyForSpeech(b: Bundle?) { GuardService.live?.volume(.12f) }
          override fun onBeginningOfSpeech() {}
          override fun onRmsChanged(v: Float) {}
          override fun onBufferReceived(b: ByteArray?) {}
          override fun onEndOfSpeech() {}
          override fun onEvent(t: Int, b: Bundle?) {}
        })
        startListening(Ears.intent(tongues.getOrNull(tongue) ?: run { noEars = true; deaf(); return }))
      }
    } catch (_: Exception) { noEars = true; deaf() }
  }
  private fun again(ms: Long) { main.removeCallbacks(hear); main.postDelayed(hear, ms) }
  private fun deaf() { main.removeCallbacks(hear); try { ears?.destroy() } catch (_: Exception) { }; ears = null }
  private fun said(b: Bundle?) {
    if (!asking(Store.asking(this))) return
    when (Words.meaning(b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty())) {
      "help" -> GuardService.live?.choose("send-now")
      // A misheard word must never cancel help. The person still has to tap.
      "ok" -> { heardOk = true; draw() }
    }
  }
}

object Words {
  private val help = Regex("(^|\\s)(مدد|بچاؤ|بچاو|بچائیں|मदद|बचाओ|बचाइए|help)(\\s|$)")
  private val not = Regex("(^|\\s)(نہیں|मत|नहीं|no|not|don't)(\\s|$)")
  private val fine = Regex("ٹھیک|ठीक|(^|\\s)(ok|okay|fine)(\\s|$)")
  fun meaning(all: List<String>): String? {
    val t = all.map { it.lowercase().replace(Regex("[۔.,،!?؟]"), " ") }
    return if (t.any { help.containsMatchIn(it) && !not.containsMatchIn(it) }) "help" else if (t.any { fine.containsMatchIn(it) && !not.containsMatchIn(it) }) "ok" else null
  }
}
