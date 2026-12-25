package pk.zimma.guard

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

object Web {
  class Refused(val code: Int) : Exception()
  fun post(base: String, path: String, token: String?, body: JSONObject, ms: Int = 6000): JSONObject {
    val h = URL("$base/api/$path").openConnection() as HttpURLConnection
    try {
      h.requestMethod = "POST"; h.connectTimeout = ms; h.readTimeout = ms; h.doOutput = true
      h.setRequestProperty("Content-Type", "application/json")
      if (token != null) h.setRequestProperty("Authorization", "Bearer $token")
      h.outputStream.use { it.write(body.toString().toByteArray()) }
      if (h.responseCode !in 200..299) throw Refused(h.responseCode)
      return JSONObject(h.inputStream.bufferedReader().use { it.readText() })
    } finally { h.disconnect() }
  }
}
