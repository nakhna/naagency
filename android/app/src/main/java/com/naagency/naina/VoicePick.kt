// Naina Android — Version 8
package com.naagency.naina

import android.content.Context
import android.content.Intent
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import java.util.Locale

/**
 * Har bhasha ke liye ladki ki awaaz apne aap chunna.
 * Android awaaz ke saath "ladki/ladka" aam taur par nahi batata, isliye naam se pehchaan:
 *  - naam mein "female" ya Samsung ka "SMTf" = ladki (pasand)
 *  - naam mein "male" ya "SMTm" = ladka (kabhi nahi)
 *  - warna engine ki default awaaz (Google ki Hindi/English default awaaz ladki ki hoti hai)
 */
object VoicePick {
    private val FEMALE = Regex("female|smtf|woman", RegexOption.IGNORE_CASE)
    private val MALE = Regex("(?<!fe)male|smtm|\\bman\\b", RegexOption.IGNORE_CASE)

    fun localeOf(bcp47: String): Locale = Locale.forLanguageTag(bcp47.ifBlank { "hi-IN" })

    /** Is bhasha ki sabse achhi ladki ki awaaz dhoondo (kuch badalta nahi).
     *  ok=false: awaaz phone mein nahi, ya sirf mard ki. ok=true + voice=null: engine ki default (Google ki default ladki ki). */
    private fun pick(tts: TextToSpeech, loc: Locale): Pair<Boolean, Voice?> {
        val avail = tts.isLanguageAvailable(loc)
        if (avail < TextToSpeech.LANG_AVAILABLE) return false to null
        val def = tts.voice
        val voices: List<Voice> = try {
            tts.voices?.filter { v ->
                v.locale.language == loc.language &&
                    !v.features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)
            } ?: emptyList()
        } catch (_: Exception) {
            emptyList()
        }
        if (voices.isEmpty()) return true to null
        fun score(v: Voice): Int {
            var s = 0
            if (FEMALE.containsMatchIn(v.name)) s += 5
            if (MALE.containsMatchIn(v.name) && !FEMALE.containsMatchIn(v.name)) s -= 20
            if (v.locale.country.equals(loc.country, true)) s += 2
            if (def != null && v.name == def.name) s += 3
            if (!v.isNetworkConnectionRequired) s += 1
            return s
        }
        val best = voices.maxByOrNull { score(it) }
        // v66: sirf ladki ki awaaz — is bhasha mein sirf mard ki awaaz ho to mat bolo (false = "awaaz nahi")
        if (best == null || score(best) <= -10) return false to null
        return true to best
    }

    /** Locale set karo aur ladki ki awaaz chuno. false = is bhasha ki (ladki ki) awaaz phone mein nahi. */
    fun apply(tts: TextToSpeech, bcp47: String): Boolean {
        val loc = localeOf(bcp47)
        val (ok, best) = pick(tts, loc)
        if (!ok) return false
        tts.language = loc
        if (best != null) tts.voice = best
        return true
    }

    /** v67: sirf poochho — is bhasha mein phone ki ladki wali awaaz hai? (kuch set nahi karta) */
    fun has(tts: TextToSpeech, bcp47: String): Boolean = pick(tts, localeOf(bcp47)).first

    /** Phone mein us bhasha ki awaaz na ho to ek baar download wali screen kholo */
    fun askInstallOnce(c: Context, bcp47: String) {
        val sp = c.getSharedPreferences("naina", Context.MODE_PRIVATE)
        val key = "asked_tts_$bcp47"
        if (sp.getBoolean(key, false)) return
        sp.edit().putBoolean(key, true).apply()
        try {
            c.startActivity(Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Exception) {
        }
    }
}
