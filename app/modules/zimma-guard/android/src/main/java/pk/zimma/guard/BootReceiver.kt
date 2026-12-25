package pk.zimma.guard

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

// Protection that was on comes back after a restart or an update.
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(c: Context, i: Intent) { if (Store.settings(c).let { it.optBoolean("on") || it.optBoolean("near") }) GuardService.start(c) }
}
