// v72: Laptop par "Jarvis wala tareeqa" — browser ki apni speech-pehchaan (Chrome/Edge, Google/Microsoft ki) bolte-bolte hi
// likhti rehti hai. Aap chup hue to likha pehle se taiyaar: recording bhejne aur Whisper ke likhne ka intezaar nahi.
// Ye file sirf faisla karti hai: is baat (utterance) ka browser wala likha kaunsa hai, aur us par bharosa karein ya nahi.
// Bharosa nahi (kuch likha hi nahi, ya baat lambi aur likha bahut chhota) = recording server ko, wahan Gemini sunta hai.
(function (root) {
  "use strict";
  const HP = {
    WAIT_MS: 900,      // chup hone ke baad browser ke aakhri (pakke) shabd ka itna intezaar
    KEEP_MS: 30000,    // itne purane likhe yaad nahi
    finals: [],        // { t, text } — browser ke pakke tukde
    interim: { t: 0, text: "" }, // abhi bante hue (kachche) shabd

    /** browser ka onresult: ev.results (list), ev.resultIndex */
    onResult(results, resultIndex, now) {
      let inter = "";
      for (let i = resultIndex; i < results.length; i++) {
        const r = results[i], txt = String((r && r[0] && r[0].transcript) || "").trim();
        if (!txt) continue;
        if (r.isFinal) HP.finals.push({ t: now, text: txt }); else inter += (inter ? " " : "") + txt;
      }
      HP.interim = { t: now, text: inter };
      HP.finals = HP.finals.filter((f) => now - f.t < HP.KEEP_MS);
    },
    reset() { HP.finals = []; HP.interim = { t: 0, text: "" }; },

    /** Is baat ka likha: start = baat shuru (ms), after = isse pehle ke tukde nahi (Naina ka apna bolna) */
    textFor(start, after) {
      const from = Math.max(start - 300, after || 0);
      const parts = HP.finals.filter((f) => f.t >= from).map((f) => f.text);
      if (HP.interim.text && HP.interim.t >= from) parts.push(HP.interim.text);
      return parts.join(" ").replace(/\s+/g, " ").trim();
    },
    /** Abhi bhi kachche shabd ban rahe hain? (tab thoda aur ruko) */
    pending(start) { return !!HP.interim.text && HP.interim.t >= start - 300; },

    /** Bharosa? text = likha, secs = baat kitni lambi thi (sec) */
    trust(text, secs) {
      const words = String(text || "").split(/\s+/).filter(Boolean).length;
      if (!words) return false;
      if (secs > 2 && words < secs * 0.8) return false; // 3 sec bole aur 1 shabd likha = kuch chhoot gaya, Gemini sune
      return true;
    },
  };
  root.HearPick = HP;
  if (typeof module !== "undefined" && module.exports) module.exports = HP;
})(typeof window !== "undefined" ? window : globalThis);
