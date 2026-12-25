package pk.zimma.guard

import android.Manifest.permission.BLUETOOTH_ADVERTISE
import android.Manifest.permission.BLUETOOTH_CONNECT
import android.Manifest.permission.BLUETOOTH_SCAN
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothServerSocket
import android.bluetooth.BluetoothSocket
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.ParcelUuid
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.DataInputStream
import java.io.DataOutputStream
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.concurrent.thread

// No internet: any Zimma phone nearby takes the sealed alert over Bluetooth and brings it to the server as soon as it can.
// It can be passed on up to three times. No pairing. The holder shows a small signal, the others look for that signal.
@SuppressLint("MissingPermission") // asked in allowed()
class Relay private constructor(private val c: Context) {
  companion object {
    private val ID = ParcelUuid(UUID.fromString("7a1d0a11-1122-4c1e-9d0f-5a494d4d4131"))
    @SuppressLint("StaticFieldLeak") private var one: Relay? = null // the application, never a screen
    @Synchronized fun of(c: Context) = one ?: Relay(c.applicationContext).also { one = it }
    fun needs() = if (Build.VERSION.SDK_INT >= 31) listOf(BLUETOOTH_SCAN, BLUETOOTH_ADVERTISE, BLUETOOTH_CONNECT) else listOf(ACCESS_FINE_LOCATION)
    @Volatile var changed: ((String) -> Unit)? = null
  }
  private val bag = Bag(Store.bag(c)) { Store.bag(c, it) }
  private val work = Handler(HandlerThread("zimma-relay").apply { start() }.looper)
  private val meet = Executors.newSingleThreadExecutor()
  private val adapter get() = c.getSystemService(BluetoothManager::class.java)?.adapter
  private var scanning = false; private var carrier = false
  private var server: BluetoothServerSocket? = null
  private var shown = ""
  private val seen = HashMap<String, Pair<Long, List<String>>>() // a signal, when we last met it, and what it held
  @Volatile private var busy = false

  val possible get() = Build.VERSION.SDK_INT >= 29 && adapter != null
  fun allowed() = needs().all { c.checkSelfPermission(it) == PERMISSION_GRANTED }
  private val ready get() = possible && allowed() && adapter?.isEnabled == true
  fun state(clientId: String) = bag.state(clientId)
  fun carrying() = bag.waiting(System.currentTimeMillis()).count { !it.has("clientId") }

  // Carry for others while this is on. Looks slowly, so it costs little battery.
  fun carry(on: Boolean) { work.post { carrier = on; tick() } }
  // Our own alert could not be sent.
  fun ask(clientId: String, body: JSONObject): Boolean {
    val s = Store.settings(c); val key = s.optString("relayKey")
    if (!possible || key.isEmpty() || s.optString("deviceId").isEmpty()) return false
    if (bag.mine(clientId) == null) try {
      // The family card is matched by the phone itself, never through another phone.
      val b = JSONObject(body.toString()).apply { remove("forFamily"); remove("forFamilyName") }
      bag.own(clientId, Seal.close(key, JSONObject().put("deviceId", s.getString("deviceId")).put("body", b).toString()), System.currentTimeMillis())
    } catch (e: Exception) { return false }
    work.post { tick() }
    return true
  }
  // What another phone already took cannot be called back. The server is told when we are online again.
  fun forget(clientId: String) { bag.drop(clientId); work.post { tick() } }

  private val again = Runnable { tick() }
  // Bluetooth can be switched on and off, so everything is checked again and again while there is something to do.
  private fun tick() {
    work.removeCallbacks(again)
    val now = System.currentTimeMillis(); val waiting = bag.waiting(now)
    val busyNow = carrier || waiting.isNotEmpty()
    if (!ready) { quiet(); if (busyNow) work.postDelayed(again, 5000); return }
    if (busyNow) look() else unlook()
    val offer = bag.offer(now)
    if (offer.length() > 0) show(Bag.tag((0 until offer.length()).map { Bag.tag(offer.getJSONObject(it).getString("sealed")) }.sorted().joinToString())) else hide()
    if (waiting.isNotEmpty()) thread(name = "zimma-bring") { if (bring(3000)) work.post { tick() } }
    if (busyNow) work.postDelayed(again, if (waiting.isNotEmpty()) 10_000 else 60_000)
  }
  private fun quiet() { unlook(); hide() }

  // --- Looking for a phone that needs us ---
  private val scan = object : ScanCallback() {
    override fun onScanResult(type: Int, r: ScanResult) {
      val d = r.scanRecord?.getServiceData(ID) ?: return
      if (d.size < 8) return
      val psm = (d[0].toInt() and 255 shl 8) or (d[1].toInt() and 255); val tag = d.copyOfRange(2, 8).joinToString("") { "%02x".format(it) }
      work.post { met(r.device, psm, tag) }
    }
    override fun onScanFailed(e: Int) { Log.w("zimma", "scan $e"); work.post { scanning = false } }
  }
  private fun look() {
    if (scanning) return
    val filter = ScanFilter.Builder().setServiceData(ID, ByteArray(0), ByteArray(0)).build()
    try { adapter?.bluetoothLeScanner?.startScan(listOf(filter), ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_POWER).build(), scan); scanning = true } catch (e: Exception) { Log.w("zimma", "scan", e) }
  }
  private fun unlook() { if (scanning) { scanning = false; try { adapter?.bluetoothLeScanner?.stopScan(scan) } catch (_: Exception) { } } }
  private fun met(who: BluetoothDevice, psm: Int, tag: String) {
    if (busy || tag == shown) return
    val now = System.currentTimeMillis(); val before = seen[tag]
    // Meet again only when we have news for them, or after five minutes.
    if (before != null && now - before.first < 300_000 && bag.receipts(before.second).length() == 0) return
    if (before != null && now - before.first < 3_000) return
    if (seen.size > 100) seen.clear()
    seen[tag] = now to (before?.second ?: emptyList())
    busy = true
    meet.execute {
      try {
        who.createInsecureL2capChannel(psm).use { s ->
          guard(s, 25_000) {
            s.connect()
            val held = bag.take(JSONArray(read(s)), System.currentTimeMillis())
            // Bring it now, while they are still here, so they can see that help was asked for.
            bring(6000)
            write(s, JSONObject().put("took", JSONArray(held)).put("receipts", bag.receipts(held)).toString())
            try { s.inputStream.read() } catch (_: Exception) { } // they close first
            seen[tag] = (if (held.isEmpty()) 0L else System.currentTimeMillis()) to if (bag.receipts(held).length() > 0) emptyList() else held
          }
        }
      } catch (e: Exception) { Log.w("zimma", "meet ${e.message}"); seen[tag] = System.currentTimeMillis() - 290_000 to (seen[tag]?.second ?: emptyList()) }
      busy = false
      work.post { tick() }
    }
  }

  // --- Being found ---
  private val advert = object : AdvertiseCallback() { override fun onStartFailure(e: Int) { Log.w("zimma", "show $e"); work.post { hide() } } }
  private fun show(tag: String) {
    if (shown == tag && server != null) return
    hide()
    try {
      val ear = adapter!!.listenUsingInsecureL2capChannel(); server = ear; shown = tag
      val data = byteArrayOf((ear.psm shr 8).toByte(), ear.psm.toByte()) + tag.chunked(2).map { it.toInt(16).toByte() }
      checkNotNull(adapter!!.bluetoothLeAdvertiser).startAdvertising(AdvertiseSettings.Builder().setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY).setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_HIGH).setConnectable(true).build(),
        AdvertiseData.Builder().setIncludeDeviceName(false).addServiceData(ID, data).build(), advert)
      thread(name = "zimma-hand") { while (server === ear) { val s = try { ear.accept() } catch (_: Exception) { break }; hand(s) } }
    } catch (e: Exception) { Log.w("zimma", "show", e); hide() }
  }
  private fun hide() {
    if (server == null) return
    try { adapter?.bluetoothLeAdvertiser?.stopAdvertising(advert) } catch (_: Exception) { }
    val s = server; server = null; shown = ""
    try { s?.close() } catch (_: Exception) { }
  }
  private fun hand(s: BluetoothSocket) = try {
    s.use {
      guard(s, 25_000) {
        write(s, bag.offer(System.currentTimeMillis()).toString())
        val a = JSONObject(read(s))
        val took = a.optJSONArray("took")?.let { t -> (0 until minOf(t.length(), 50)).map { t.optString(it) } } ?: emptyList()
        val news = bag.carried(took).toMutableSet()
        a.optJSONObject("receipts")?.let { r -> r.keys().forEach { k -> bag.delivered(k, r.optString(k))?.let { news += it } } }
        news.forEach { changed?.invoke(it) }
      }
    }
    work.post { tick() }
  } catch (e: Exception) { Log.w("zimma", "hand ${e.message}") }

  // A phone that walks away in the middle must not hold the line.
  private fun guard(s: BluetoothSocket, ms: Long, f: () -> Unit) {
    val stop = Runnable { try { s.close() } catch (_: Exception) { } }
    work.postDelayed(stop, ms); try { f() } finally { work.removeCallbacks(stop) }
  }
  private fun write(s: BluetoothSocket, text: String) = DataOutputStream(s.outputStream).run { val b = text.toByteArray(); writeInt(b.size); write(b); flush() }
  private fun read(s: BluetoothSocket): String = DataInputStream(s.inputStream).run { val n = readInt(); require(n in 0..200_000); String(ByteArray(n).also { readFully(it) }) }

  // --- To the server ---
  private fun bring(ms: Int): Boolean = synchronized(bag) { bag.waiting(System.currentTimeMillis()) }.let { list ->
    var any = false
    try {
      val s = Store.settings(c); val base = s.optString("base")
      if (list.isEmpty() || base.isEmpty()) return false
      val token = Web.post(base, "device", null, JSONObject().put("deviceId", s.getString("deviceId")), ms).getString("token")
      for (i in list) try {
        val r = Web.post(base, "relay", token, JSONObject().put("sealed", i.getString("sealed")), ms).getString("receipt")
        bag.delivered(i.getString("tag"), r)?.let { changed?.invoke(it) }
        any = true
      } catch (e: Web.Refused) {
        // Not for this server, or too old. Our own is kept: the app sends that one in the normal way.
        if (e.code in 400..499 && e.code !in listOf(401, 429) && !i.has("clientId")) { bag.remove(i.getString("tag")); any = true }
      }
    } catch (_: Exception) { /* no internet here either: keep it and try again */ }
    any
  }
}
