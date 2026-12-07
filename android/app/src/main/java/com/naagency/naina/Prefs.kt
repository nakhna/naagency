// Naina Android — Version 19
package com.naagency.naina

import android.content.Context

/** Phone par yaad rakhne wali cheezein: server, Hub Code, alert ka tareeqa. */
object Prefs {
    private const val FILE = "naina"
    const val MODE_VOICE = "voice"   // Awaaz + notification
    const val MODE_NOTIFY = "notify" // Sirf notification (meeting mode)

    private fun sp(c: Context) = c.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    /** Hamara server — app ke andar pakka (client ko sirf Hub Code daalna hota hai, server ka koi option nahi) */
    const val DEFAULT_SERVER = "https://naina-trade.nakhan1523.workers.dev"

    fun server(@Suppress("UNUSED_PARAMETER") c: Context): String = DEFAULT_SERVER

    /** v19 se: app ke login ki chaabi (token) — page setConfig se deta hai (pehle Hub Code rehta tha) */
    fun hub(c: Context): String = sp(c).getString("hub", "") ?: ""
    fun setHub(c: Context, v: String) = sp(c).edit().putString("hub", v).apply()

    fun mode(c: Context): String = sp(c).getString("mode", MODE_VOICE) ?: MODE_VOICE
    fun setMode(c: Context, v: String) =
        sp(c).edit().putString("mode", if (v == MODE_NOTIFY) MODE_NOTIFY else MODE_VOICE).apply()

    /** v28: Naina ke bolne ki raftaar (server ki setting "voiceRate" se; 0.6 dheere – 1.4 tez) */
    fun rate(c: Context): Float = sp(c).getFloat("rate", 0.85f)
    fun setRate(c: Context, v: Float) = sp(c).edit().putFloat("rate", v.coerceIn(0.6f, 1.4f)).apply()

    /** "Naina" naam se sunna chalu (true) ya Mute (false) */
    fun listen(c: Context): Boolean = sp(c).getBoolean("listen", true)
    fun setListen(c: Context, v: Boolean) = sp(c).edit().putBoolean("listen", v).apply()

    fun askedBattery(c: Context): Boolean = sp(c).getBoolean("asked_battery", false)
    fun setAskedBattery(c: Context) = sp(c).edit().putBoolean("asked_battery", true).apply()
}
