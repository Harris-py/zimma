package pk.zimma.guard

import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.speech.tts.TextToSpeech
import org.json.JSONObject
import java.time.Instant
import java.util.Locale
import java.util.UUID
import kotlin.math.sqrt

// Watches the motion sensor while Zimma is closed or the phone is locked. Light on purpose: one sensor, read in batches,
// and GPS only when the phone seems to be travelling. The microphone is never used here.
class GuardService : Service(), SensorEventListener, LocationListener {
  companion object {
    const val WATCH = "guard"; const val ALARM = "guard-alarm"
    const val OK = "pk.zimma.guard.OK"; const val SEND = "pk.zimma.guard.SEND"; const val TEST = "pk.zimma.guard.TEST"
    @Volatile var live: GuardService? = null
    // While the app itself is on the screen it does its own watching.
    @Volatile var appOpen = false
    // Tells the alarm screen that something changed.
    @Volatile var changed: (() -> Unit)? = null

    fun start(c: Context, action: String? = null) {
      val i = Intent(c, GuardService::class.java).setAction(action)
      try { if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i) else c.startService(i) } catch (_: Exception) { /* Android refused. The app shows protection as off. */ }
    }
    fun stop(c: Context) { c.stopService(Intent(c, GuardService::class.java)) }
  }

  private lateinit var thread: HandlerThread
  private lateinit var work: Handler
  private val main = Handler(Looper.getMainLooper())
  private lateinit var sensors: SensorManager
  private lateinit var places: LocationManager
  private var steady: PowerManager.WakeLock? = null
  private var awake: PowerManager.WakeLock? = null
  private val detector = Detector()
  // Made for this phone lying in a pocket: a person falling. Without the file the older rule still works.
  private val falls by lazy { try { Falls(Trees(resources.openRawResource(R.raw.zimma_falls).bufferedReader().readText())) } catch (_: Exception) { null } }
  @Volatile private var fix: Location? = null
  private var fast = false
  private var placing = false
  private var slowSince = 0L
  private var player: MediaPlayer? = null
  private var voice: TextToSpeech? = null
  private var sender: Sender? = null
  @Volatile var lastReading = 0L
    private set
  @Volatile var wakeSensor = false
    private set

  private val ur get() = Store.settings(this).optString("lang") == "ur"
  private fun say(en: String, urdu: String) = if (ur) urdu else en

  override fun onBind(i: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    live = this
    sensors = getSystemService(SensorManager::class.java)
    places = getSystemService(LocationManager::class.java)
    thread = HandlerThread("zimma-guard").apply { start() }
    work = Handler(thread.looper)
    if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager::class.java).createNotificationChannels(listOf(
      NotificationChannel(WATCH, say("Protection", "حفاظت"), NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) },
      // The service plays the alarm itself, on the alarm volume.
      NotificationChannel(ALARM, say("Are you OK?", "آپ ٹھیک ہیں؟"), NotificationManager.IMPORTANCE_HIGH).apply { setSound(null, null); enableVibration(false); lockscreenVisibility = Notification.VISIBILITY_PUBLIC }))
    front()
    settle()
    Store.asking(this)?.let { if (it.optString("end").isEmpty()) resume(it) }
  }

  // Location needs its own permission. Without it, falls are still watched.
  private fun front() {
    val n = watching()
    val near = checkSelfPermission(ACCESS_FINE_LOCATION) == PERMISSION_GRANTED
    if (Build.VERSION.SDK_INT >= 34) {
      try { startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE or if (near) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0) }
      catch (_: Exception) { startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE) }
    } else if (Build.VERSION.SDK_INT >= 29 && near) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
    else startForeground(1, n)
  }

  // Watching for falls and carrying for others are two separate switches.
  private var watchingFalls = false
  private fun settle() {
    val s = Store.settings(this)
    val on = s.optBoolean("on")
    if (on != watchingFalls) {
      watchingFalls = on
      if (on) listen() else { work.removeCallbacks(calm); fast = false; placing = false; sensors.unregisterListener(this); try { places.removeUpdates(this) } catch (_: Exception) { }; steady?.let { if (it.isHeld) it.release() }; lastReading = 0 }
    }
    else if (on && !placing) track(false)
    Relay.of(this).carry(s.optBoolean("near"))
  }

  override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
    // Every startForegroundService must be answered, also when the service already runs.
    try { front() } catch (_: Exception) { }
    settle()
    when (i?.action) {
      OK -> choose("ok")
      SEND -> choose("send-now")
      TEST -> main.postDelayed({ raise(Hit("fall", 0.0, 0.0, null), true) }, 5000)
    }
    if (!wanted && Store.asking(this) == null && i?.action != TEST) stopSelf()
    return START_STICKY
  }

  private val wanted get() = Store.settings(this).let { it.optBoolean("on") || it.optBoolean("near") }

  override fun onDestroy() {
    live = null
    Relay.of(this).carry(false)
    sensors.unregisterListener(this)
    try { places.removeUpdates(this) } catch (_: Exception) { }
    sender?.stop(); silence()
    steady?.let { if (it.isHeld) it.release() }
    main.removeCallbacksAndMessages(null); thread.quitSafely()
    super.onDestroy()
  }

  // --- Watching ---
  private fun listen() {
    val batch = 1_000_000
    // This kind wakes the phone by itself when its small memory is full, so the processor can sleep in between.
    val own = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER, true)?.takeIf { it.fifoReservedEventCount >= 100 || it.fifoMaxEventCount >= 100 }
    wakeSensor = own != null
    if (own == null) steady = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "zimma:guard").apply { setReferenceCounted(false); acquire() }
    val s = own ?: sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return
    sensors.registerListener(this, s, 20_000, batch, work)
    track(false)
  }
  override fun onAccuracyChanged(s: Sensor?, a: Int) {}
  override fun onSensorChanged(e: SensorEvent) {
    lastReading = SystemClock.elapsedRealtime()
    if (appOpen) { detector.reset(); falls?.reset(); return }
    val (x, y, z) = e.values
    val at = fix
    // Readings arrive in batches, so the speed is compared with the time of the reading, not with now.
    val speed = at?.takeIf { it.hasSpeed() && kotlin.math.abs(e.timestamp - it.elapsedRealtimeNanos) < 4_000_000_000 }?.let { it.speed * 3.6 }
    val ms = e.timestamp / 1_000_000; val one = SensorManager.GRAVITY_EARTH.toDouble()
    val rule = detector.add(ms, sqrt((x * x + y * y + z * z).toDouble()) / one, speed)
    // On a moving vehicle every bump looks a little like a fall. There only the crash rule asks.
    val person = falls?.add(ms, x / one, y / one, z / one)?.takeIf { (speed ?: 0.0) < 15 }
    val hit = rule ?: person ?: return
    main.post { raise(hit, false) }
  }

  private val calm = Runnable { if (fast) track(false) }
  // Once a minute from cheap sources. Every two seconds from GPS only while travelling.
  private fun track(now: Boolean) {
    placing = false
    if (checkSelfPermission(ACCESS_FINE_LOCATION) != PERMISSION_GRANTED) return
    fast = now
    // Indoors GPS goes silent and nothing would ever switch back. After 4 minutes without travelling, use the cheap source.
    work.removeCallbacks(calm); if (now) work.postDelayed(calm, 240_000)
    try {
      places.removeUpdates(this)
      val all = places.allProviders
      val source = if (now || Build.VERSION.SDK_INT < 31 || LocationManager.FUSED_PROVIDER !in all) (if (now || LocationManager.NETWORK_PROVIDER !in all) LocationManager.GPS_PROVIDER else LocationManager.NETWORK_PROVIDER) else LocationManager.FUSED_PROVIDER
      places.requestLocationUpdates(source, if (now) 2000L else 60_000L, 0f, this, thread.looper)
      placing = true
    } catch (_: Exception) { }
  }
  override fun onLocationChanged(l: Location) {
    val was = fix; fix = l
    val gap = was?.let { (l.elapsedRealtimeNanos - it.elapsedRealtimeNanos) / 1e9 } ?: 0.0
    val moved = if (was != null && gap > 5) (was.distanceTo(l) - was.accuracy - l.accuracy) / gap * 3.6 else 0.0
    val kmh = maxOf(if (l.hasSpeed()) l.speed * 3.6 else 0.0, moved)
    if (kmh > 15) { slowSince = 0; if (!fast) track(true) else { work.removeCallbacks(calm); work.postDelayed(calm, 240_000) } }
    else if (fast) {
      if (slowSince == 0L) slowSince = SystemClock.elapsedRealtime()
      else if (SystemClock.elapsedRealtime() - slowSince > 240_000) track(false)
    }
  }
  override fun onProviderEnabled(p: String) { if (watchingFalls) track(false) }
  override fun onProviderDisabled(p: String) { if (fast) track(false) }
  @Deprecated("Old Android versions still call it") override fun onStatusChanged(p: String?, s: Int, b: Bundle?) {}

  // --- Asking ---
  private fun raise(hit: Hit, test: Boolean) {
    if (Store.quiet(this) || appOpen && !test) return
    val s = Store.settings(this)
    if (s.optString("base").isEmpty() || s.optString("deviceId").isEmpty()) return
    val now = System.currentTimeMillis(); val id = UUID.randomUUID().toString()
    val at = fix ?: try { if (checkSelfPermission(ACCESS_FINE_LOCATION) == PERMISSION_GRANTED) places.allProviders.mapNotNull { places.getLastKnownLocation(it) }.maxByOrNull { it.time } else null } catch (_: Exception) { null }
    val body = JSONObject().put("clientId", id).put("kind", hit.kind).put("demo", test)  // a test must never text the family
      .put("lat", at?.latitude ?: s.optDouble("lat")).put("lng", at?.longitude ?: s.optDouble("lng"))
      .put("locationAt", Instant.ofEpochMilli(at?.time ?: now).toString())
      .put("sensor", JSONObject().put("peakG", hit.peakG).put("freeFallMs", hit.freeFallMs).put("spin", 0).apply { hit.speedKmh?.let { put("speedKmh", it) } })
    if (at?.hasAccuracy() == true) body.put("accuracyM", at.accuracy.toDouble())
    val note = listOfNotNull(if (at == null) "Location unknown. Phone the sender." else null, if (test) "Test of the alarm." else null)
    if (note.isNotEmpty()) body.put("note", note.joinToString(" "))
    val q = JSONObject().put("clientId", id).put("body", body).put("created", now).put("deadline", now + 30_000).put("unknown", at == null)
    Store.ask(this, q)
    resume(q)
  }

  private fun resume(q: JSONObject) {
    val id = q.getString("clientId"); val left = q.getLong("deadline") - System.currentTimeMillis()
    awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "zimma:alarm").apply { setReferenceCounted(false); acquire(600_000) }
    sender?.stop()
    sender = Sender(this, id) { how -> main.post { ended(id, how) } }.also { it.start() }
    if (left > 0 && q.optString("choice").isEmpty()) {
      notifyAlarm()
      sound()
      main.postDelayed({ if (Store.asking(this)?.optString("clientId") == id) { quietNow(); notifyAlarm(); changed?.invoke() } }, left + 200)
    }
  }

  fun choose(v: String) {
    val q = Store.asking(this) ?: return
    Store.change(this, q.getString("clientId")) { it.put("choice", v) }
    quietNow()
    if (v == "ok") { getSystemService(NotificationManager::class.java).cancel(2); Store.rest(this, System.currentTimeMillis() + 5000) } else notifyAlarm()
    sender?.wake()
    changed?.invoke()
  }

  private fun ended(id: String, how: String) {
    if (how == "ok") getSystemService(NotificationManager::class.java).cancel(2)
    else { Store.change(this, id) { it.put("end", how) }; notifyAlarm() }
    awake?.let { if (it.isHeld) it.release() }
    changed?.invoke()
    if (!wanted) stopSelf()
  }

  // The app is on the screen now and looks after the emergency from here.
  fun handOver() {
    main.post { sender?.stop(); sender = null; silence(); getSystemService(NotificationManager::class.java).cancel(2); changed?.invoke() }
  }

  private fun sound() {
    quietNow()
    try {
      player = MediaPlayer().apply {
        // Alarm volume, so it is heard when the phone is on silent.
        setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        resources.openRawResourceFd(R.raw.zimma_alarm).use { setDataSource(it.fileDescriptor, it.startOffset, it.length) }
        isLooping = true; prepare(); start()
      }
    } catch (_: Exception) { }
    @Suppress("DEPRECATION") val v = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    val beat = longArrayOf(0, 550, 250, 500, 800)
    try {
      if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(beat, 0), AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
      else @Suppress("DEPRECATION") v.vibrate(beat, 0)
    } catch (_: Exception) { }
    voice = TextToSpeech(this) { ok -> if (ok == TextToSpeech.SUCCESS) main.post { speak() } }
  }
  private val turn = object : Runnable { override fun run() = speak() }
  // Ask, then leave a quiet gap for an answer, then the siren again.
  private fun speak() {
    val t = voice ?: return
    volume(.12f)
    t.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
    fun line(tag: String, text: String) = Locale.forLanguageTag(tag).let { l -> (t.isLanguageAvailable(l) >= 0).also { if (it) { t.language = l; t.speak(text, TextToSpeech.QUEUE_ADD, null, tag) } } }
    line("ur-PK", "آپ ٹھیک ہیں؟") || line("hi-IN", "आप ठीक हैं?")
    line("en-US", "Are you OK?")
    main.postDelayed(siren, 8500); main.postDelayed(turn, 12_000)
  }
  private val siren = Runnable { volume(1f) }
  fun volume(v: Float) { try { player?.setVolume(v, v) } catch (_: Exception) { } }
  private fun quietNow() {
    main.removeCallbacks(turn); main.removeCallbacks(siren)
    try { player?.stop(); player?.release() } catch (_: Exception) { }
    player = null
    voice?.stop(); voice?.shutdown(); voice = null
    @Suppress("DEPRECATION") (getSystemService(Context.VIBRATOR_SERVICE) as Vibrator).cancel()
  }
  private fun silence() { quietNow(); awake?.let { if (it.isHeld) it.release() } }

  // --- Notifications ---
  private fun build(channel: String) = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, channel) else @Suppress("DEPRECATION") Notification.Builder(this)
  private fun app() = packageManager.getLaunchIntentForPackage(packageName)?.let { PendingIntent.getActivity(this, 1, it, PendingIntent.FLAG_IMMUTABLE) }
  private fun watching() = build(WATCH).setSmallIcon(R.drawable.zimma_guard).setColor(Color.rgb(194, 39, 27)).setOngoing(true).setContentIntent(app())
    .setContentTitle(if (watchingFalls || Store.settings(this).optBoolean("on")) say("Zimma is watching for a fall or crash", "ذمہ گرنے یا ٹکر پر نظر رکھے ہوئے ہے") else say("Ready to carry a call for help from a phone nearby", "قریبی فون کی مدد کی پکار پہنچانے کے لیے تیار"))
    .setContentText(say("The microphone is only used while it asks “Are you OK?”", "مائیک صرف «آپ ٹھیک ہیں؟» پوچھتے وقت چلتا ہے۔")).build()
  private fun notifyAlarm() {
    val q = Store.asking(this) ?: return
    val asking = q.optString("choice").isEmpty() && System.currentTimeMillis() < q.getLong("deadline")
    val screen = PendingIntent.getActivity(this, 2, Intent(this, AlarmActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    fun act(a: String, n: Int) = PendingIntent.getService(this, n, Intent(this, GuardService::class.java).setAction(a), PendingIntent.FLAG_IMMUTABLE)
    val sent = q.optString("end").isNotEmpty()
    val b = build(ALARM).setSmallIcon(R.drawable.zimma_guard).setColor(Color.rgb(194, 39, 27)).setOngoing(true).setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC)
      .setContentTitle(if (asking) say("Are you OK?", "آپ ٹھیک ہیں؟") else if (sent) say("Help was asked for", "مدد مانگ لی گئی ہے") else say("Not sent yet. Trying.", "ابھی نہیں گیا۔ کوشش جاری ہے۔"))
      .setContentText(if (asking) say("No answer sends for help.", "جواب نہ دینے پر مدد مانگی جائے گی۔") else say("Open Zimma", "ذمہ کھولیں"))
    if (asking) b.setFullScreenIntent(screen, true).setContentIntent(screen)
      .addAction(Notification.Action.Builder(null, say("I'm OK", "میں ٹھیک ہوں"), act(OK, 3)).build())
      .addAction(Notification.Action.Builder(null, say("Send help now", "ابھی مدد بھیجیں"), act(SEND, 4)).build())
    else b.setContentIntent(app())
    getSystemService(NotificationManager::class.java).notify(2, b.build())
  }
}
