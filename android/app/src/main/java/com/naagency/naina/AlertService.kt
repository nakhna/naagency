// Naina Android — Version 25
package com.naagency.naina

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.tts.TextToSpeech
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

/**
 * Background mein chalne wali service: agent se juda rehta hai aur har alert par
 *  - "Awaaz + notification" mode: alert English mein (ladki ki awaaz) bolta hai + chup notification
 *  - "Sirf notification" (meeting) mode: sirf notification, koi awaaz nahi
 * Screen band ho tab bhi chalta hai.
 */
class AlertService : Service(), TextToSpeech.OnInitListener {

    companion object {
        const val ACTION_TOGGLE_MODE = "com.naagency.naina.TOGGLE_MODE"
        const val ACTION_RECONNECT = "com.naagency.naina.RECONNECT"
        private const val CH_STATUS = "status"
        private const val CH_VOICE = "alerts_voice"     // awaaz wale mode mein: notification chup (TTS bolta hai)
        private const val CH_NOTIFY = "alerts_notify"   // meeting mode: aam notification
        private const val ID_FG = 1

        /** MainActivity ko mode badalne ki khabar */
        @Volatile var onModeChanged: ((String) -> Unit)? = null

        fun start(c: Context) {
            if (Prefs.server(c).isBlank() || Prefs.hub(c).isBlank()) return
            val i = Intent(c, AlertService::class.java).setAction(ACTION_RECONNECT)
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i) else c.startService(i)
        }

        fun stop(c: Context) {
            c.stopService(Intent(c, AlertService::class.java))
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private val http = OkHttpClient.Builder()
        .pingInterval(30, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()
    private var ws: WebSocket? = null
    private var tries = 0
    private var connected = false
    private var stopped = false
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var nextNotifId = 100
    private var currentKey = ""

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createChannels()
        tts = TextToSpeech(this, this)
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            val t = tts ?: return
            // Alert bolte waqt "Naina" wala mic apni hi awaaz na sune
            t.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
                override fun onStart(id: String?) { VoiceEngine.alertSpeakingUntil = Long.MAX_VALUE }
                override fun onDone(id: String?) { VoiceEngine.alertSpeakingUntil = System.currentTimeMillis() + 400 }
                @Deprecated("old") override fun onError(id: String?) { VoiceEngine.alertSpeakingUntil = 0 }
            })
            // Alerts English mein, ladki ki awaaz (Indian English)
            if (!VoicePick.apply(t, "en-IN") && !VoicePick.apply(t, "en-GB") && !VoicePick.apply(t, "en-US")) {
                VoicePick.askInstallOnce(this, "en-IN")
                notifyText("Voice not found", "Please install the English (India) voice in Text-to-speech settings", CH_NOTIFY)
            }
            // Bolne ki raftaar client ki setting se (v28) — phone ki apni (tez) setting par na chale
            t.setSpeechRate(Prefs.rate(this))
            t.setPitch(1.0f)
            ttsReady = true
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startAsForeground()
        when (intent?.action) {
            ACTION_TOGGLE_MODE -> {
                val next = if (Prefs.mode(this) == Prefs.MODE_VOICE) Prefs.MODE_NOTIFY else Prefs.MODE_VOICE
                Prefs.setMode(this, next)
                if (next == Prefs.MODE_NOTIFY) tts?.stop()
                onModeChanged?.invoke(next)
                startAsForeground()
            }
            else -> {
                val key = Prefs.server(this) + "|" + Prefs.hub(this)
                if (key != currentKey || ws == null) {
                    currentKey = key
                    tries = 0
                    reconnectNow()
                }
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        stopped = true
        ws?.close(1000, "band")
        ws = null
        tts?.shutdown()
        main.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    // ---------- WebSocket ----------
    /** v19: app ke login ki chaabi (token) se — server khud sahi client tak bhejta hai */
    private fun wsUrl(): String? {
        val server = Prefs.server(this)
        val token = Prefs.hub(this) // ab yahan login token rehta hai (page setConfig se deta hai)
        if (server.isBlank() || token.isBlank()) return null
        val base = server.replaceFirst("https://", "wss://").replaceFirst("http://", "ws://")
        return "$base/ws?token=" + URLEncoder.encode(token, "UTF-8")
    }

    private fun reconnectNow() {
        ws?.close(1000, "dobara")
        ws = null
        val url = wsUrl() ?: return
        ws = http.newWebSocket(Request.Builder().url(url).build(), object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (webSocket !== ws) return
                tries = 0
                connected = true
                main.post { startAsForeground() }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (webSocket !== ws) return
                try {
                    val m = JSONObject(text)
                    if (m.optString("t") == "alert") {
                        val a = m.getJSONObject("alert")
                        val quiet = m.optBoolean("quiet", false) // admin ne "alert awaaz mein" ka tick hataya
                        main.post { onAlert(a.optString("text"), a.optString("kind"), quiet) }
                    }
                } catch (_: Exception) {
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = retry(webSocket)
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                // Login galat / client band (401 / 403): baar baar koshish bekaar — app khulne par page phir login karayega
                val code = response?.code ?: 0
                if (webSocket === ws && (code == 401 || code == 403)) {
                    connected = false
                    main.post { startAsForeground() }
                    main.postDelayed({ if (!stopped) reconnectNow() }, 15 * 60_000L) // shayad admin ne phir chalu kiya — 15 min baad ek baar
                    return
                }
                retry(webSocket)
            }
        })
    }

    private fun retry(socket: WebSocket) {
        if (socket !== ws || stopped) return
        connected = false
        main.post { startAsForeground() }
        val wait = minOf(60_000L, 1000L shl minOf(tries++, 6))
        main.postDelayed({ if (!stopped) reconnectNow() }, wait)
    }

    // ---------- Alert ----------
    private fun onAlert(text: String, kind: String, quiet: Boolean = false) {
        if (text.isBlank()) return
        val voice = Prefs.mode(this) == Prefs.MODE_VOICE && !quiet
        notifyText(titleFor(kind), text, if (voice) CH_VOICE else CH_NOTIFY)
        if (voice && ttsReady) {
            val t = tts ?: return
            val id = System.currentTimeMillis()
            // Speaker / awaaz ka rasta der se jaagta hai — pehle 0.4 sec khamoshi, taaki shuru ke shabd kat kar
            // jhatke se tez na lagein; kai alert ek saath aayen to beech mein bhi chhota sa vakfa
            t.setSpeechRate(Prefs.rate(this)) // v28: abhi ki raftaar (beech mein badli ho to)
            t.playSilentUtterance(if (t.isSpeaking) 350L else 400L, TextToSpeech.QUEUE_ADD, "s$id")
            t.speak(text, TextToSpeech.QUEUE_ADD, null, "a$id")
        }
    }

    private fun titleFor(kind: String) = when (kind) {
        "open" -> "Trade opened"
        "close" -> "Trade closed"
        "error" -> "Error"
        "float" -> "Floating limit"
        "mt5" -> "MT5 / data"
        "keyword" -> "Log"
        else -> "Naina"
    }

    private fun notifyText(title: String, text: String, channel: String) {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) return
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE
        )
        val n = NotificationCompat.Builder(this, channel)
            .setSmallIcon(android.R.drawable.stat_notify_more)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setSilent(channel == CH_VOICE)
            .build()
        try {
            NotificationManagerCompat.from(this).notify(nextNotifId++, n)
            if (nextNotifId > 400) nextNotifId = 100
        } catch (_: SecurityException) {
        }
    }

    // ---------- Foreground (hamesha dikhne wala notification) ----------
    private fun statusNotification(): Notification {
        val voice = Prefs.mode(this) == Prefs.MODE_VOICE
        val toggle = PendingIntent.getService(
            this, 1, Intent(this, AlertService::class.java).setAction(ACTION_TOGGLE_MODE),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val state = if (connected) "Connected" else "Connecting…"
        val mode = if (voice) "🔊 Voice + notification" else "🔕 Notification only (meeting)"
        return NotificationCompat.Builder(this, CH_STATUS)
            .setSmallIcon(android.R.drawable.stat_notify_sync_noanim)
            .setContentTitle("Naina · $state")
            .setContentText(mode)
            .setOngoing(true)
            .setContentIntent(open)
            .addAction(0, if (voice) "Meeting mode" else "Voice on", toggle)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun startAsForeground() {
        val n = statusNotification()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(ID_FG, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(ID_FG, n)
        }
    }

    private fun createChannels() {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CH_STATUS, "Running", NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel(CH_VOICE, "Alerts (voice mode)", NotificationManager.IMPORTANCE_HIGH).apply {
            setSound(null, null)
        })
        nm.createNotificationChannel(NotificationChannel(CH_NOTIFY, "Alerts (meeting mode)", NotificationManager.IMPORTANCE_HIGH))
    }
}
