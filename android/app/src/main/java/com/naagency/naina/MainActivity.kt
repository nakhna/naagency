// Naina Android — Version 25
package com.naagency.naina

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.MediaStore
import android.provider.Settings
import android.speech.tts.TextToSpeech
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject
import java.io.File

class MainActivity : Activity() {

    private var web: WebView? = null
    private var fileCb: ValueCallback<Array<Uri>>? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val voiceOk = java.util.concurrent.ConcurrentHashMap<String, Boolean>() // v67: bhasha -> ladki ki awaaz hai?
    private var pendingMic: PermissionRequest? = null
    private var pendingCam: PermissionRequest? = null
    private var engine: VoiceEngine? = null
    private var resumed = false
    private var pausedAt = 0L
    // Server na khule to apni saaf screen (WebView ka angrezi "Webpage not available" nahi) + apne aap dobara koshish
    private var errBox: View? = null
    private var errInfo: TextView? = null
    private var loadFailed = false
    private var retryDelay = 5000L
    private val ui = Handler(Looper.getMainLooper())
    private val retryRun = Runnable { retryLoad() }

    companion object {
        private const val REQ_FILE = 10
        private const val REQ_NOTIF = 12
        private const val REQ_MIC = 13
        private const val REQ_CAM = 14
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // App saamne khula ho tab screen band na ho; minimize / doosra app = phone apne aap sleep (yeh flag sirf is screen par lagta hai)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        tts = TextToSpeech(this) { s ->
            ttsReady = s == TextToSpeech.SUCCESS
            if (ttsReady) tts?.setSpeechRate(Prefs.rate(this)) // v28: client ki raftaar (phone ki apni tez setting nahi)
            // Naina bol rahi ho tab mic na sune; bolna khatam = khamoshi ki ghadi chalu (setting, pehle se 20 sec)
            tts?.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
                override fun onStart(id: String?) { engine?.onSpeaking(true) }
                override fun onDone(id: String?) { if (tts?.isSpeaking != true) engine?.onSpeaking(false) }
                @Deprecated("old") override fun onError(id: String?) { engine?.onSpeaking(false) }
            })
        }
        engine = VoiceEngine(this, object : VoiceEngine.Callback {
            override fun onUtterance(wav: ByteArray, wake: Boolean) {
                val b64 = android.util.Base64.encodeToString(wav, android.util.Base64.NO_WRAP)
                runOnUiThread { web?.evaluateJavascript("window.onAndroidUtterance && window.onAndroidUtterance('$b64', $wake)", null) }
            }
            override fun onLiveAudio(pcm: ByteArray, loud: Boolean) {
                val b64 = android.util.Base64.encodeToString(pcm, android.util.Base64.NO_WRAP)
                runOnUiThread { web?.evaluateJavascript("window.onAndroidMic && window.onAndroidMic('$b64', $loud)", null) }
            }
            override fun onBargeIn() {
                runOnUiThread { web?.evaluateJavascript("window.onAndroidBargeIn && window.onAndroidBargeIn()", null) }
            }
            override fun onWakeEarly() {
                runOnUiThread { web?.evaluateJavascript("window.onAndroidWakeEarly && window.onAndroidWakeEarly()", null) }
            }
            override fun onState(state: String, info: String) {
                runOnUiThread {
                    web?.evaluateJavascript("window.onAndroidListenState && window.onAndroidListenState(${JSONObject.quote(state)}, ${JSONObject.quote(info)})", null)
                }
            }
        })
        showWeb() // server ka pata app ke andar pehle se hai (Prefs.DEFAULT_SERVER)
        askNotificationPermission()
    }

    // "Naina" naam se sunna sirf jab app saamne khuli ho (battery)
    override fun onResume() {
        super.onResume()
        resumed = true
        startListeningIfAllowed()
        if (loadFailed) retryLoad() // peechhe rahte server nahi khula tha — ab phir koshish
        // App wapas saamne aaya: ~5 min se zyada door raha ho to page phir swagat kare
        val away = if (pausedAt > 0) System.currentTimeMillis() - pausedAt else 0L
        web?.evaluateJavascript("window.onAndroidResume && window.onAndroidResume($away)", null)
    }

    override fun onPause() {
        resumed = false
        pausedAt = System.currentTimeMillis()
        // Page ko batao: chal rahi baat saaf band kare (wapas aane par Naina phir naam se sunegi, atki nahi rahegi)
        web?.evaluateJavascript("window.onAndroidPause && window.onAndroidPause()", null)
        engine?.stop()
        super.onPause()
    }

    private fun startListeningIfAllowed() {
        if (!resumed || web == null || !Prefs.listen(this)) return
        if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(android.Manifest.permission.RECORD_AUDIO), REQ_MIC)
            return
        }
        engine?.start()
    }

    override fun onDestroy() {
        ui.removeCallbacks(retryRun)
        engine?.stop()
        AlertService.onModeChanged = null
        tts?.shutdown()
        web?.destroy()
        super.onDestroy()
    }

    // ---------- App ki screens (WebView) ----------
    @SuppressLint("SetJavaScriptEnabled")
    private fun showWeb() {
        val w = WebView(this)
        web = w
        w.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        w.setBackgroundColor(Color.parseColor("#0f1a15"))
        w.addJavascriptInterface(Bridge(), "AndroidBridge")
        w.webViewClient = object : WebViewClient() {
            override fun onReceivedError(view: WebView, req: WebResourceRequest, err: android.webkit.WebResourceError) {
                if (req.isForMainFrame) showLoadError(err.description?.toString() ?: "error ${err.errorCode}")
            }
            override fun onReceivedHttpError(view: WebView, req: WebResourceRequest, resp: WebResourceResponse) {
                if (req.isForMainFrame && resp.statusCode >= 500) showLoadError("server ne ${resp.statusCode} lautaya")
            }
            override fun onPageFinished(view: WebView, url: String?) {
                if (!loadFailed) { errBox?.visibility = View.GONE; retryDelay = 5000L }
            }
        }
        w.webChromeClient = object : WebChromeClient() {
            // Mic (baat-cheet) aur camera (chehre se pehchaan) dono ke liye
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val res = request.resources
                    val wantAudio = res.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                    val wantVideo = res.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                    if (!wantAudio && !wantVideo) { request.deny(); return@runOnUiThread }
                    val audioOk = !wantAudio || checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                    val videoOk = !wantVideo || checkSelfPermission(android.Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                    if (audioOk && videoOk) {
                        val grant = ArrayList<String>()
                        if (wantAudio) grant.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                        if (wantVideo) grant.add(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                        request.grant(grant.toTypedArray()); return@runOnUiThread
                    }
                    // OS ki ijazat baaki (humari do zarooratein alag-alag aati hain: ya mic ya camera)
                    if (wantVideo && !videoOk) {
                        pendingCam = request
                        requestPermissions(arrayOf(android.Manifest.permission.CAMERA), REQ_CAM)
                    } else if (wantAudio && !audioOk) {
                        pendingMic = request
                        requestPermissions(arrayOf(android.Manifest.permission.RECORD_AUDIO), REQ_MIC)
                    }
                }
            }

            override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCb?.onReceiveValue(null)
                fileCb = cb
                return try {
                    startActivityForResult(params.createIntent(), REQ_FILE); true
                } catch (e: Exception) {
                    fileCb = null; false
                }
            }
        }
        AlertService.onModeChanged = { m -> runOnUiThread { w.evaluateJavascript("window.onAndroidModeChanged && window.onAndroidModeChanged(${JSONObject.quote(m)})", null) } }
        val root = FrameLayout(this)
        root.addView(w, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        val eb = buildErrorBox(); eb.visibility = View.GONE; errBox = eb
        root.addView(eb, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)
        loadFailed = false; retryDelay = 5000L
        w.loadUrl(Prefs.server(this) + "/")
        AlertService.start(this)
        startListeningIfAllowed()
    }

    // ---------- Server nahi khula: saaf screen, apne aap dobara koshish ----------
    private fun buildErrorBox(): View {
        val pad = (20 * resources.displayMetrics.density).toInt()
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad * 3, pad, pad)
            setBackgroundColor(Color.parseColor("#0f1a15"))
            gravity = Gravity.CENTER_HORIZONTAL
            isClickable = true // peechhe ka page na dabe
        }
        val title = TextView(this).apply { text = "Naina"; textSize = 28f; setTextColor(Color.WHITE) }
        val msg = TextView(this).apply {
            text = "Server se judaav nahi ho pa raha.\nInternet (data / Wi-Fi) chalu hai na? Naina thodi der mein apne aap phir koshish karegi."
            setTextColor(Color.parseColor("#d8f3ff")); textSize = 16f; setPadding(0, pad, 0, pad / 2); gravity = Gravity.CENTER
        }
        val info = TextView(this).apply { setTextColor(Color.parseColor("#6f93a8")); textSize = 12f; setPadding(0, 0, 0, pad); gravity = Gravity.CENTER }
        errInfo = info
        val retry = Button(this).apply { text = "Phir koshish karo" }
        retry.setOnClickListener { retryDelay = 5000L; retryLoad() }
        box.addView(title); box.addView(msg); box.addView(info); box.addView(retry)
        return box
    }

    private fun showLoadError(reason: String) {
        loadFailed = true
        errInfo?.text = "Kharabi: $reason"
        errBox?.visibility = View.VISIBLE
        ui.removeCallbacks(retryRun)
        ui.postDelayed(retryRun, retryDelay)
        retryDelay = minOf(retryDelay * 2, 30000L) // 5, 10, 20, 30 sec…
    }

    private fun retryLoad() {
        ui.removeCallbacks(retryRun)
        val w = web ?: return
        if (!resumed) return // app peechhe hai — saamne aane par (onResume)
        loadFailed = false
        w.loadUrl(Prefs.server(this) + "/")
    }

    override fun onBackPressed() {
        val w = web
        if (w != null && w.canGoBack()) w.goBack() else super.onBackPressed()
    }

    @Deprecated("Activity result")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            REQ_FILE -> {
                fileCb?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
                fileCb = null
            }
        }
    }

    // ---------- Ijazatein ----------
    private fun askNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIF)
        } else askBatteryOnce()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_NOTIF) askBatteryOnce()
        if (requestCode == REQ_MIC) {
            val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
            val req = pendingMic
            pendingMic = null
            if (req != null) {
                if (granted) req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else req.deny()
            }
            if (granted) startListeningIfAllowed()
        }
        if (requestCode == REQ_CAM) {
            val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
            val req = pendingCam
            pendingCam = null
            if (req != null) {
                if (granted) req.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else req.deny()
            }
        }
    }

    /** Phone battery bachane ke liye app ko band na kare — ek baar poochho */
    @SuppressLint("BatteryLife")
    private fun askBatteryOnce() {
        if (Prefs.askedBattery(this)) return
        Prefs.setAskedBattery(this)
        val pm = getSystemService(PowerManager::class.java)
        if (!pm.isIgnoringBatteryOptimizations(packageName)) {
            try {
                startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
            } catch (_: Exception) {
            }
        }
    }

    // ---------- Web page se baat ----------
    inner class Bridge {
        @JavascriptInterface fun getMode(): String = Prefs.mode(this@MainActivity)

        @JavascriptInterface fun setMode(m: String) {
            Prefs.setMode(this@MainActivity, m)
            AlertService.start(this@MainActivity) // status notification taaza
            if (m == Prefs.MODE_NOTIFY) tts?.stop()
        }

        @JavascriptInterface fun setConfig(origin: String, hub: String) {
            val ctx = this@MainActivity
            Prefs.setHub(ctx, hub)
            if (hub.isBlank()) AlertService.stop(ctx) else AlertService.start(ctx)
        }

        /** Purane page ka "Server badlo" — ab server app ke andar pakka hai, isliye kuch nahi karta */
        @JavascriptInterface fun resetServer() {}

        /** Baat-cheet ka jawab usi bhasha mein, ladki ki awaaz mein bolo (mode ka faisla page karta hai) */
        /** v28: raftaar badli (Settings ya "Naina dheere bolo") — chat aur alert dono ki awaaz */
        @JavascriptInterface fun setRate(r: Float) {
            Prefs.setRate(this@MainActivity, r)
            runOnUiThread { tts?.setSpeechRate(Prefs.rate(this@MainActivity)) }
        }

        /** v67: page poochhe — is bhasha mein phone ki ladki wali awaaz hai? Hai to Gemini ka text aate hi phone khud bolta hai
         *  (Kore ke liye internet par awaaz banne ka intezaar nahi). Nahi to page Gemini Kore se bulvata hai. Mard ki awaaz kabhi nahi. */
        @JavascriptInterface fun hasVoice(bcp47: String): Boolean {
            val t = tts ?: return false
            if (!ttsReady) return false
            return voiceOk.getOrPut(bcp47) { try { VoicePick.has(t, bcp47) } catch (_: Exception) { false } }
        }

        @JavascriptInterface fun speak(text: String, bcp47: String) {
            runOnUiThread {
                val t = tts ?: return@runOnUiThread
                if (!ttsReady) return@runOnUiThread
                if (!VoicePick.apply(t, bcp47)) {
                    Toast.makeText(this@MainActivity, "Is bhasha ($bcp47) ki awaaz phone mein nahi — download karo", Toast.LENGTH_LONG).show()
                    VoicePick.askInstallOnce(this@MainActivity, bcp47)
                    return@runOnUiThread
                }
                t.speak(text, TextToSpeech.QUEUE_ADD, null, "c${System.currentTimeMillis()}")
            }
        }

        /** Page khud (Gemini ki saaf awaaz) bol raha hai: tab mic apni hi awaaz na sune, khatam par khamoshi ki ghadi */
        @JavascriptInterface fun setSpeaking(on: Boolean) {
            engine?.onSpeaking(on)
        }

        @JavascriptInterface fun stopSpeaking() {
            runOnUiThread { tts?.stop(); engine?.onSpeaking(false) }
        }

        /** Mute button: false = mic bilkul band (sirf alert), true = "Naina" naam se sunna */
        @JavascriptInterface fun setListening(on: Boolean) {
            Prefs.setListen(this@MainActivity, on)
            runOnUiThread { if (on) startListeningIfAllowed() else engine?.stop() }
        }

        @JavascriptInterface fun getListening(): Boolean = Prefs.listen(this@MainActivity)

        /** 🎤 button: sunne wala engine chal raha ho to bina naam baat shuru. false = engine band (tab page khud record kare) */
        @JavascriptInterface fun forceConvo(): Boolean = engine?.forceConvo() ?: false

        /** Seedhi baat (Gemini Live) shuru/khatam: chalu = mic ki awaaz page ko. false = sunna band hai */
        @JavascriptInterface fun setLive(on: Boolean): Boolean = engine?.setLive(on) ?: false

        /** Gemini Live nahi chala — purana tareeqa (awaaz agent ko) */
        @JavascriptInterface fun liveFallback(awaiting: Boolean) {
            engine?.liveFallback(awaiting)
        }

        /** v65: client ki setting — dono taraf kitne second khamoshi par baat khatam */
        @JavascriptInterface fun setConvoSec(sec: Int) { VoiceEngine.setConvoSec(sec) }

        /** Jawab dikh gaya (bola nahi gaya, jaise meeting mode) ya baat bekaar thi — khamoshi ki ghadi chalu */
        @JavascriptInterface fun replyDone() {
            engine?.replyDone()
        }

        /** .set file Downloads mein save (MT5 .set ke liye Windows line endings) */
        @JavascriptInterface fun saveFile(name: String, text: String): Boolean {
            val safeName = name.replace(Regex("[^A-Za-z0-9._ -]"), "_")
            val bytes = text.replace("\r\n", "\n").replace("\n", "\r\n").toByteArray(Charsets.UTF_8)
            return try {
                if (Build.VERSION.SDK_INT >= 29) {
                    val cv = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, "text/plain")
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv) ?: return false
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return false
                } else {
                    val dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: return false
                    File(dir, safeName).writeBytes(bytes)
                }
                true
            } catch (e: Exception) {
                false
            }
        }
    }
}
