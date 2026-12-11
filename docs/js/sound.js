/* N.A. Agency cinematic film — sound, v1
   Off by default. Starts only when the visitor presses the sound button
   (browsers allow audio only after a tap or click). The film works the same muted. */
window.NAASound = (() => {
  'use strict';
  const C = window.NAA.audio;
  const btn = document.getElementById('sound');
  const lbl = document.getElementById('soundLbl');
  let ctx = null, master = null, on = false, ready = null, lastCue = 0, offTimer = 0;
  const buf = {};

  const decode = (ab) => new Promise((res, rej) => {
    const p = ctx.decodeAudioData(ab, res, rej);
    if (p && p.then) p.then(res, rej);
  });

  async function loadAll() {
    await Promise.all(['score', 'ambience', 'whoosh'].map(async (n) => {
      try { const r = await fetch(C[n]); if (r.ok) buf[n] = await decode(await r.arrayBuffer()); }
      catch (e) { /* a missing sound file only means that layer stays silent */ }
    }));
    loop('score', C.scoreVolume);
    loop('ambience', C.ambienceVolume);
  }

  function loop(name, vol) {
    if (!buf[name]) return;
    const src = ctx.createBufferSource(); src.buffer = buf[name]; src.loop = true;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(g).connect(master); src.start();
  }

  function setUI() {
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? 'Sound on. Turn sound off' : 'Sound off. Turn sound on');
    lbl.textContent = on ? 'SOUND ON' : 'SOUND OFF';
  }

  function toggle() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC(); // created inside the click, so the browser allows it
      master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
      ready = loadAll();
    }
    on = !on; setUI();
    clearTimeout(offTimer);
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    if (on) { ctx.resume(); master.gain.linearRampToValueAtTime(1, t + 1.2); }
    else { master.gain.linearRampToValueAtTime(0, t + 0.6); offTimer = setTimeout(() => { if (!on) ctx.suspend(); }, 700); }
  }

  // Transition sound when the film crosses into a new scene (either direction).
  function cue() {
    if (!on || !buf.whoosh) return;
    const now = performance.now();
    if (now - lastCue < 700) return;
    lastCue = now;
    const src = ctx.createBufferSource(); src.buffer = buf.whoosh;
    const g = ctx.createGain(); g.gain.value = C.whooshVolume;
    src.connect(g).connect(master); src.start();
  }

  btn.addEventListener('click', toggle);
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !on) return;
    document.hidden ? ctx.suspend() : ctx.resume();
  });

  return { toggle, cue, isOn: () => on };
})();
