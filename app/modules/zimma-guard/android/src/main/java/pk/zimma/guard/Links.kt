package pk.zimma.guard

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.os.Build
import android.provider.Settings
import android.telephony.TelephonyManager

// What stops this phone from sending, so the app can show one step at a time. Android lets no app switch these on by itself.
object Links {
  private fun <T> ask(f: () -> T): T? = try { f() } catch (_: Exception) { null }
  fun state(c: Context): Map<String, Any?> {
    val net = c.getSystemService(ConnectivityManager::class.java); val now = ask { net.getNetworkCapabilities(net.activeNetwork) }
    return mapOf(
      "airplane" to (Settings.Global.getInt(c.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) == 1),
      "wifi" to ask { (c.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager).isWifiEnabled },
      "data" to ask { if (Build.VERSION.SDK_INT >= 26) c.getSystemService(TelephonyManager::class.java).isDataEnabled else null },
      "linked" to (now != null), "internet" to (now?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true),
      "bluetooth" to (c.getSystemService(BluetoothManager::class.java)?.adapter?.isEnabled == true),
      "canRelay" to Relay.of(c).possible, "mayRelay" to Relay.of(c).allowed(), "carrying" to Relay.of(c).carrying())
  }
  fun open(c: Context, what: String): Boolean = ask {
    c.startActivity(Intent(when (what) {
      "bluetooth" -> BluetoothAdapter.ACTION_REQUEST_ENABLE
      "airplane" -> Settings.ACTION_AIRPLANE_MODE_SETTINGS
      else -> if (Build.VERSION.SDK_INT >= 29) Settings.Panel.ACTION_INTERNET_CONNECTIVITY else Settings.ACTION_WIRELESS_SETTINGS
    }).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true
  } ?: false
}
