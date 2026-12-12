// Naina Android — Version 24
package com.naagency.naina

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import org.json.JSONObject
import org.vosk.LibVosk
import org.vosk.LogLevel
import org.vosk.Model
import org.vosk.Recognizer
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.ArrayDeque
import java.util.concurrent.Executors
import java.util.zip.ZipInputStream
import kotlin.math.sqrt

/**
 * "Naina" naam sun kar baat shuru karna — SIRF jab app khuli ho.
 *
 * Qaide (user ke tay kiye hue):
 *  - Naam ("Naina") sunte hi baat shuru. Baat chalti rahe to har baat ka jawab, naam ki zaroorat nahi.
 *  - dono taraf khamoshi (setting, pehle se 20 second) ho jaaye to phir naam bolna padega.
 *  - Mute = mic bilkul band, sirf alert.
 *
 * Battery bachane ke liye:
 *  - App band/background mein ho to mic band (MainActivity onPause par stop).
 *  - Mic ki awaaz pehle sirf "zor" (energy) se jaanchi jaati hai. Jab koi bol hi nahi raha, tab koi
 *    pehchaan (Vosk) nahi chalti. Koi bole tabhi Vosk us baat mein "Naina" dhoondhta hai.
 *  - Naam ki pehchaan phone par hi (offline Vosk model). Sirf "Naina" wali baat hi internet par jaati hai.
 */
class VoiceEngine(private val ctx: Context, private val cb: Callback) {

    interface Callback {
        fun onUtterance(wav: ByteArray, wake: Boolean) // agent ko bhejo
        fun onState(state: String, info: String) // "off" | "loading" | "idle" | "convo" | "error"
        fun onLiveAudio(pcm: ByteArray, loud: Boolean) // seedhi baat (Gemini Live): har 100 ms ki awaaz page ko
        fun onWakeEarly() // bolte bolte hi "Naina" suna — page Gemini se judaav pehle se bana le
        fun onBargeIn() // Naina bol rahi thi aur user beech mein bola — page Naina ko chup karaye
    }

    companion object {
        private const val RATE = 16000
        private const val FRAME = 1600 // 100 ms
        /** v65: dono taraf itni der khamoshi = baat khatam. Page client ki setting bhejta hai (pehle se 20 sec; pehle 10 sec pakka tha) */
        @Volatile var convoMs = 20_000L
        fun setConvoSec(sec: Int) { convoMs = sec.coerceIn(5, 120) * 1000L }
        private const val WAIT_REPLY_MS = 30_000L // jawab ka itna intezaar
        private const val MODEL_URL = "https://alphacephei.com/vosk/models/vosk-model-small-hi-0.22.zip"
        // "Naina" baat mein kahin bhi ho ("Naina", "Hello Naina", "Hi Naina, gold batao") — pehchaan ke saare roop
        private val WAKE = Regex("नैना|नयना|नायना|नाइना|नैनाँ|नैनां|नेना|नइना|नईना|नीना|नैणा|नैनना|naina|nayna|neena|nina", RegexOption.IGNORE_CASE)
        /** Shabd ke beech space aa jaaye ("नै ना") tab bhi */
        private fun isWake(t: String) = t.isNotBlank() && (WAKE.containsMatchIn(t) || WAKE.containsMatchIn(t.replace(" ", "")))
        /** Doosra, sirf-naam wala pehchaanne wala (grammar): inhi shabdon mein se chunta hai — naam pakadna aasaan */
        private const val WAKE_GRAMMAR = "[\"नैना\", \"नयना\", \"हेलो\", \"हैलो\", \"हाय\", \"[unk]\"]"
        private val WAKE_WORDS = setOf("नैना", "नयना")

        /** AlertService alert bol raha ho to mic use na sune */
        @Volatile var alertSpeakingUntil = 0L
    }

    private val io = Executors.newSingleThreadExecutor()
    @Volatile private var running = false
    @Volatile private var thread: Thread? = null
    @Volatile private var lastThread: Thread? = null // pichhla mic thread — naya tabhi jab woh mic chhod de
    private var model: Model? = null

    // Baat ka silsila
    @Volatile private var convo = false
    @Volatile private var convoUntil = 0L
    @Volatile private var awaitingReply = false
    @Volatile private var awaitingSince = 0L
    @Volatile private var speakingUntil = 0L
    @Volatile private var liveMode = false // seedhi baat chal rahi hai: awaaz seedhe page (Gemini Live) ko
    @Volatile private var bargeAt = 0L // user ne beech mein bol kar Naina ko kab roka
    @Volatile private var echoFloor = 0.0 // Naina ki apni awaaz ki goonj mic mein kitni aati hai (ausat)
    @Volatile private var echoPeak = 0.0 // goonj ki haal ki sabse oonchi awaaz (dheere dheere ghatti hai)
    @Volatile private var speakStart = 0L // Naina ne bolna kab shuru kiya
    private var lastState = ""

    private val modelDir get() = File(ctx.filesDir, "vosk-hi")
    private val modelReady get() = File(modelDir, "ok").exists()

    // ---------- Bahar se ----------
    fun start() {
        if (running) return
        running = true
        speakingUntil = 0L // nayi shuruaat: "Naina bol rahi hai" ki purani haalat na atke
        io.execute {
            try {
                if (!modelReady) downloadModel()
                if (model == null) {
                    state("loading", "Naina ki taiyari ho rahi hai…")
                    LibVosk.setLogLevel(LogLevel.WARNINGS)
                    model = Model(File(modelDir, "model").absolutePath)
                }
                if (running) startMic()
            } catch (e: Exception) {
                if (!running) { state("off", ""); return@execute } // band kar diya gaya (mute/background)
                running = false
                state("error", "Naam se sunna abhi nahi chal paya (${e.message?.take(60)}). 🎤 button se bolo")
            }
        }
    }

    fun stop() {
        running = false
        val t = thread
        thread = null
        lastThread = t
        t?.interrupt()
        try { t?.join(300) } catch (_: InterruptedException) {}
        convo = false
        awaitingReply = false
        liveMode = false
        speakingUntil = 0L // app peechhe gaya tab Naina bol rahi thi — wapas aane par mic band na rahe
        state("off", "")
    }

    /**
     * Seedhi baat (Gemini Live) shuru/khatam — page batata hai.
     * Chalu: mic ki har 100 ms awaaz page ko (Naina khud bol rahi ho tab nahi). Baat khatam ka faisla page karta hai
     * (dono taraf khamoshi, setting ke hisaab se). false = engine band hai.
     */
    fun setLive(on: Boolean): Boolean {
        if (on) {
            if (!running || thread == null) return false
            liveMode = true
            convo = true
            awaitingReply = false
            state("convo", "")
        } else {
            liveMode = false
            convo = false
            awaitingReply = false
            state(if (running) "idle" else "off", "")
        }
        return true
    }

    /** Gemini Live nahi chala: purana tareeqa (awaaz agent ko). awaiting = pehli baat bhej di gayi, jawab ka intezaar */
    fun liveFallback(awaiting: Boolean) {
        liveMode = false
        convo = true
        awaitingReply = awaiting
        awaitingSince = System.currentTimeMillis()
        convoUntil = System.currentTimeMillis() + convoMs
        state("convo", "")
    }

    /** Naina bolna shuru/khatam (MainActivity ka TTS) */
    fun onSpeaking(on: Boolean) {
        if (on) {
            if (speakingUntil != Long.MAX_VALUE) { echoFloor = 0.0; echoPeak = 0.0; speakStart = System.currentTimeMillis() }
            speakingUntil = Long.MAX_VALUE
        } else {
            // Abhi abhi user ne beech mein bol kar roka ho to uski awaaz turant aage jaaye (400 ms ki rok nahi)
            speakingUntil = if (System.currentTimeMillis() - bargeAt < 1500) 0L else System.currentTimeMillis() + 400
            replyDone()
        }
    }

    /** 🎤 button dabaya: naam ke bina seedha baat shuru (agli baat sun kar bhejo). false = engine band hai */
    fun forceConvo(): Boolean {
        if (!running || thread == null) return false
        convo = true
        awaitingReply = false
        convoUntil = System.currentTimeMillis() + convoMs
        state("convo", "")
        return true
    }

    /** Jawab aa gaya (bola gaya ho ya sirf likha) ya baat bekaar thi — ab khamoshi ki ghadi chalu */
    fun replyDone() {
        if (convo) {
            awaitingReply = false
            convoUntil = System.currentTimeMillis() + convoMs
            state("convo", "")
        }
    }

    // ---------- Model (ek baar download, phone par hi chalta hai) ----------
    private fun downloadModel() {
        state("loading", "Naina ki awaaz pehchaan download ho rahi hai (sirf pehli baar, ~40 MB)…")
        val zip = File(ctx.cacheDir, "vosk-hi.zip")
        val conn = URL(MODEL_URL).openConnection() as HttpURLConnection
        conn.connectTimeout = 20_000
        conn.readTimeout = 30_000
        conn.inputStream.use { input ->
            val total = conn.contentLengthLong
            zip.outputStream().use { out ->
                val buf = ByteArray(64 * 1024)
                var done = 0L
                var lastPct = -1
                while (true) {
                    if (!running) throw InterruptedException("ruk gaya")
                    val n = input.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                    done += n
                    if (total > 0) {
                        val pct = (done * 100 / total).toInt()
                        if (pct != lastPct && pct % 5 == 0) {
                            lastPct = pct
                            state("loading", "Naina ki awaaz pehchaan download: $pct%")
                        }
                    }
                }
            }
        }
        state("loading", "Taiyar kar rahi hoon…")
        modelDir.deleteRecursively()
        val target = File(modelDir, "model")
        target.mkdirs()
        ZipInputStream(zip.inputStream()).use { zin ->
            while (true) {
                val e = zin.nextEntry ?: break
                // Zip ke andar pehla folder (vosk-model-small-hi-0.22/) hata kar "model/" mein rakho
                val rel = e.name.substringAfter('/', "")
                if (rel.isEmpty()) continue
                val f = File(target, rel)
                if (!f.canonicalPath.startsWith(target.canonicalPath)) continue
                if (e.isDirectory) f.mkdirs() else {
                    f.parentFile?.mkdirs()
                    f.outputStream().use { zin.copyTo(it) }
                }
            }
        }
        zip.delete()
        File(modelDir, "ok").writeText("1")
    }

    // ---------- Mic ----------
    @SuppressLint("MissingPermission")
    private fun startMic() {
        val t = Thread({ loop() }, "naina-mic")
        thread = t
        t.start()
    }

    private fun loop() {
        // Pichhla mic thread abhi mic pakde ho (app jaldi peechhe-aage hua) to uske chhodne ka intezaar
        lastThread?.let { if (it !== Thread.currentThread()) try { it.join(1500) } catch (_: InterruptedException) {} }
        lastThread = null
        val minBuf = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        @SuppressLint("MissingPermission")
        // VOICE_COMMUNICATION = phone ka "call wala" mic: speaker ki goonj (Naina ki apni awaaz) khud kaat deta hai.
        // Kisi phone par na khule to purana VOICE_RECOGNITION.
        var rec = AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, FRAME * 4))
        if (rec.state != AudioRecord.STATE_INITIALIZED) {
            rec.release()
            @SuppressLint("MissingPermission")
            val r2 = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, FRAME * 4))
            rec = r2
        }
        // Mic abhi kisi aur ke paas ho to thoda ruk kar 4 baar aur koshish
        var tries = 0
        while (rec.state != AudioRecord.STATE_INITIALIZED && tries < 4 && running) {
            rec.release(); tries++
            try { Thread.sleep(400) } catch (_: InterruptedException) { break }
            @SuppressLint("MissingPermission")
            val r3 = AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, FRAME * 4))
            rec = r3
        }
        if (rec.state != AudioRecord.STATE_INITIALIZED) {
            rec.release()
            state("error", "Mic nahi khula — 🎤 button se bolo")
            running = false
            return
        }
        // Goonj kaatna (AEC) aur shor kam karna — jahan phone mein ho
        val aec = try { if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(rec.audioSessionId)?.also { it.enabled = true } else null } catch (_: Exception) { null }
        val ns = try { if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(rec.audioSessionId)?.also { it.enabled = true } else null } catch (_: Exception) { null }
        val recognizer = Recognizer(model, RATE.toFloat())
        val wakeRec = try { Recognizer(model, RATE.toFloat(), WAKE_GRAMMAR) } catch (_: Exception) { null }
        val frame = ShortArray(FRAME)
        val preroll = ArrayDeque<ShortArray>()
        val utt = ArrayList<ShortArray>()
        var inSpeech = false
        var loudRun = 0
        var quietRun = 0
        var speechFrames = 0
        var floor = 200.0
        var earlyWake = false
        var earlyPrep = false
        var bargeRun = 0
        val bargeBuf = ArrayDeque<ShortArray>()
        state("idle", "")
        try {
            rec.startRecording()
            while (running && !Thread.currentThread().isInterrupted) {
                val n = rec.read(frame, 0, FRAME)
                if (n <= 0) continue
                val now = System.currentTimeMillis()

                // Suraksha: "Naina bol rahi hai" 2 minute se zyada atka rahe (page ne band hone ki khabar nahi di) to mic phir kholo
                if (speakingUntil == Long.MAX_VALUE && now - speakStart > 120_000L) speakingUntil = 0L

                // Baat ka silsila khatam? (dono taraf convoMs khamoshi) — seedhi baat mein yeh faisla page karta hai
                // v65: Naina bol rahi ho (jawab ya alert) ya user bol raha ho to ghadi ruki rehti hai — bolte bolte standby nahi
                if (!liveMode && convo && !awaitingReply && (now < speakingUntil || now < alertSpeakingUntil || inSpeech)) convoUntil = now + convoMs
                if (!liveMode && convo && !awaitingReply && now > convoUntil) {
                    convo = false
                    state("idle", "")
                }
                if (!liveMode && convo && awaitingReply && now - awaitingSince > WAIT_REPLY_MS) {
                    awaitingReply = false
                    convoUntil = now + convoMs
                }

                // Naina khud bol rahi ho, alert bol raha ho, ya jawab ka intezaar ho — mat suno
                if (now < speakingUntil || now < alertSpeakingUntil || awaitingReply) {
                    if (inSpeech) { utt.clear(); inSpeech = false; recognizer.reset(); wakeRec?.reset() }
                    preroll.clear(); loudRun = 0
                    // Seedhi baat mein Naina bol rahi hai: user beech mein bola to use chup karao.
                    // Naina ki apni goonj se galti se na ruke: pehle 0.8 sec sirf goonj seekho; phir "user ki awaaz" tabhi
                    // jab goonj ke ausat se 4 guna aur haal ki sabse oonchi goonj se 1.5 guna zor ki ho, lagataar ~0.5 sec.
                    if (liveMode && now < speakingUntil && !awaitingReply) {
                        val r = rms(frame, n)
                        bargeBuf.addLast(frame.copyOf(n)); if (bargeBuf.size > 6) bargeBuf.removeFirst()
                        val warm = now - speakStart < 800
                        val thr = maxOf(echoFloor * 4.0, echoPeak * 1.5, 2000.0)
                        val userLoud = !warm && echoFloor > 0.0 && r > thr
                        if (!userLoud) { // sirf goonj jaisi awaaz se seekho
                            echoFloor = if (echoFloor <= 0.0) maxOf(r, 150.0) else echoFloor * 0.92 + r * 0.08
                            echoPeak = maxOf(r, echoPeak * 0.97)
                        }
                        bargeRun = if (userLoud) bargeRun + 1 else 0
                        if (bargeRun >= 5) {
                            bargeRun = 0; bargeAt = now; speakingUntil = 0
                            cb.onBargeIn()
                            for (b in bargeBuf) cb.onLiveAudio(pcmBytes(b, b.size), true) // user ki baat shuru se
                            bargeBuf.clear()
                        }
                    }
                    continue
                }
                bargeRun = 0; bargeBuf.clear()

                val rms = rms(frame, n)
                val thr = maxOf(floor * 2.5, 300.0)
                val loud = rms > thr

                // Seedhi baat: awaaz seedhe page ko (wahan se Gemini Live); khamoshi/baat ka faisla Gemini karta hai
                if (liveMode) {
                    if (inSpeech) { utt.clear(); inSpeech = false; recognizer.reset(); wakeRec?.reset() }
                    preroll.clear(); loudRun = 0
                    cb.onLiveAudio(pcmBytes(frame, n), loud)
                    continue
                }
                if (!inSpeech && !loud) floor = floor * 0.95 + rms * 0.05

                val copy = frame.copyOf(n)
                if (!inSpeech) {
                    preroll.addLast(copy)
                    if (preroll.size > 5) preroll.removeFirst()
                    loudRun = if (loud) loudRun + 1 else 0
                    if (loudRun >= 2) {
                        inSpeech = true; quietRun = 0; speechFrames = loudRun; earlyWake = false; earlyPrep = false
                        utt.clear(); utt.addAll(preroll); preroll.clear()
                        if (!convo) for (f in utt) { recognizer.acceptWaveForm(f, f.size); wakeRec?.acceptWaveForm(f, f.size) }
                    }
                    continue
                }
                // Bolna chal raha hai
                utt.add(copy)
                if (!convo) {
                    recognizer.acceptWaveForm(copy, copy.size) // sirf naam dhoondhne ke liye
                    wakeRec?.acceptWaveForm(copy, copy.size)
                    // Bolte bolte hi naam mil gaya to page ko pehle bata do (Gemini se judaav tab tak ban jaaye)
                    if (!earlyWake && utt.size % 3 == 0) {
                        val partial = try { JSONObject(recognizer.partialResult).optString("partial") } catch (_: Exception) { "" }
                        val gp = try { JSONObject(wakeRec?.partialResult ?: "{}").optString("partial") } catch (_: Exception) { "" }
                        if (isWake(partial)) { earlyWake = true; cb.onWakeEarly() }
                        else if (!earlyPrep && gp.split(" ").any { it in WAKE_WORDS }) { earlyPrep = true; cb.onWakeEarly() }
                    }
                }
                if (loud) { speechFrames++; quietRun = 0 } else quietRun++
                val ended = quietRun >= 8 || utt.size >= 200 // 0.8 s chup ya 20 s lambi
                if (!ended) continue

                inSpeech = false; loudRun = 0
                val enough = speechFrames >= 4
                if (!convo) {
                    val text = try { JSONObject(recognizer.finalResult).optString("text") } catch (_: Exception) { "" }
                    val gText = try { JSONObject(wakeRec?.finalResult ?: "{}").optString("text") } catch (_: Exception) { "" }
                    recognizer.reset(); wakeRec?.reset()
                    // Naam: aam pehchaan mein kahin bhi, ya naam wale pehchaanne wale mein (chhoti baat mein — lambi baat mein uska galat naam na maane)
                    val gTokens = gText.split(" ").filter { it.isNotBlank() }
                    val gWake = gTokens.size in 1..5 && gTokens.any { it in WAKE_WORDS }
                    if (speechFrames >= 3 && (earlyWake || isWake(text) || gWake)) {
                        convo = true
                        awaitingReply = true; awaitingSince = System.currentTimeMillis()
                        state("convo", "")
                        cb.onUtterance(toWav(utt), true)
                    }
                } else if (enough) {
                    awaitingReply = true; awaitingSince = System.currentTimeMillis()
                    cb.onUtterance(toWav(utt), false)
                }
                utt.clear()
            }
        } catch (_: Exception) {
        } finally {
            try { rec.stop() } catch (_: Exception) {}
            try { aec?.release(); ns?.release() } catch (_: Exception) {}
            rec.release()
            recognizer.close()
            try { wakeRec?.close() } catch (_: Exception) {}
        }
    }

    private fun rms(f: ShortArray, n: Int): Double {
        var sum = 0.0
        for (i in 0 until n) { val v = f[i].toDouble(); sum += v * v }
        return sqrt(sum / n)
    }

    /** 16 kHz PCM16 (little endian) — Gemini Live ka format */
    private fun pcmBytes(f: ShortArray, n: Int): ByteArray {
        val bb = ByteBuffer.allocate(n * 2).order(ByteOrder.LITTLE_ENDIAN)
        for (i in 0 until n) bb.putShort(f[i])
        return bb.array()
    }

    private fun toWav(frames: List<ShortArray>): ByteArray {
        val samples = frames.sumOf { it.size }
        val bb = ByteBuffer.allocate(44 + samples * 2).order(ByteOrder.LITTLE_ENDIAN)
        bb.put("RIFF".toByteArray()); bb.putInt(36 + samples * 2); bb.put("WAVE".toByteArray())
        bb.put("fmt ".toByteArray()); bb.putInt(16); bb.putShort(1); bb.putShort(1)
        bb.putInt(RATE); bb.putInt(RATE * 2); bb.putShort(2); bb.putShort(16)
        bb.put("data".toByteArray()); bb.putInt(samples * 2)
        for (f in frames) for (s in f) bb.putShort(s)
        return bb.array()
    }

    private fun state(s: String, info: String) {
        val key = "$s|$info"
        if (key == lastState) return
        lastState = key
        cb.onState(s, info)
    }
}
