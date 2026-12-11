/* N.A. Agency cinematic film — scroll engine, v1
   The scroll position decides video.currentTime. Nothing autoplays.
   1. Load the film file fully into memory (blob) so every seek is local and smooth.
   2. GSAP ScrollTrigger pins the stage and turns scroll into a progress value.
   3. A frame loop eases the shown frame towards the scroll's frame, so fast
      scrolling glides instead of jumping, and stopping holds the exact frame.
   4. After the film ends, the same scroll drives scene 06 (brand reveal + CTA). */
(() => {
  'use strict';
  const C = window.NAA;
  const $ = (id) => document.getElementById(id);
  const video = $('video'), poster = $('poster'), loader = $('loader');
  const fill = $('loaderFill'), ltxt = $('loaderTxt');
  const black = $('black'), reveal = $('reveal'), hint = $('hint');
  const prFill = $('prFill'), prScene = $('prScene');

  if (!window.gsap || !window.ScrollTrigger) { loader.classList.add('done'); document.body.classList.remove('is-loading'); return; }
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  // ---------- Which file: portrait screens get the 9:16 cut ----------
  const isPortrait = window.innerHeight > window.innerWidth;
  const set = isPortrait ? C.video.mobile : C.video.desktop;
  poster.style.backgroundImage = 'url("' + set.poster + '")';
  const probe = document.createElement('video');
  const mp4OK = probe.canPlayType('video/mp4; codecs="avc1.640028"') !== '';
  const webmOK = probe.canPlayType('video/webm; codecs="vp9"') !== '';
  const sources = [];
  if (mp4OK) sources.push({ src: set.mp4, type: 'video/mp4' });
  if (webmOK) sources.push({ src: set.webm, type: 'video/webm' });
  if (!sources.length) sources.push({ src: set.mp4, type: 'video/mp4' });

  let duration = C.duration;
  let filmOK = false;
  const frame = 1 / (C.fps || 30);

  // ---------- Loading ----------
  const setProgress = (f) => { fill.style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + '%'; };

  async function fetchBlob(s) {
    const r = await fetch(s.src);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const total = +r.headers.get('content-length') || 0;
    if (!r.body || !r.body.getReader) { setProgress(0.9); return URL.createObjectURL(await r.blob()); }
    const reader = r.body.getReader(); const parts = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
      if (total) setProgress(got / total * 0.95);
    }
    return URL.createObjectURL(new Blob(parts, { type: s.type }));
  }

  function attach(url, readyEvent) {
    return new Promise((resolve, reject) => {
      let timer;
      const done = (ok, err) => {
        clearTimeout(timer);
        video.removeEventListener(readyEvent, onReady);
        video.removeEventListener('error', onErr);
        ok ? resolve() : reject(err);
      };
      const onReady = () => done(true);
      const onErr = () => done(false, new Error('video error'));
      video.addEventListener(readyEvent, onReady);
      video.addEventListener('error', onErr);
      timer = setTimeout(() => done(false, new Error('timeout')), 45000);
      video.src = url;
      video.load();
    });
  }

  // iOS shows no frame until the video has been played once; muted inline play is allowed.
  function prime() {
    return new Promise((resolve) => {
      const p = video.play();
      const settle = () => {
        video.pause();
        let ok = false;
        const fin = () => { if (!ok) { ok = true; resolve(); } };
        video.addEventListener('seeked', fin, { once: true });
        video.currentTime = 0;
        setTimeout(fin, 600);
      };
      if (p && p.then) p.then(settle, settle); else settle();
    });
  }

  async function loadFilm() {
    for (const s of sources) {
      try { // best: whole file in memory
        const url = await fetchBlob(s);
        await attach(url, 'loadeddata');
        return true;
      } catch (e) { /* try streaming the same file */ }
      try {
        ltxt.textContent = 'Preparing the film';
        await attach(s.src, 'canplay');
        return true;
      } catch (e) { /* next format */ }
    }
    return false;
  }

  // ---------- Scroll mapping ----------
  const filmScreens = () => duration * C.screensPerSecond;
  const totalScreens = () => filmScreens() + C.revealScreens;
  let vh = window.innerHeight;
  let tgtT = 0, curT = 0, tgtR = 0, curR = 0, prog = 0;
  let sceneShown = '01';
  let seekingSince = 0;

  // Scene 06 timeline: film darkens, name forms letter by letter, line, then CTA.
  const chars = gsap.utils.toArray('#rvBrand .ch');
  const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.out' } });
  tl.to(black, { opacity: 0.88, duration: 0.3, ease: 'none' }, 0)
    .to(video, { scale: 1.06, duration: 0.45, ease: 'none' }, 0)
    .to('#rvRule', { opacity: 1, duration: 0.1 }, 0.12)
    .from('#rvRule', { scaleY: 0, transformOrigin: 'top', duration: 0.12 }, 0.12)
    .to('#rvBrand', { opacity: 1, duration: 0.01 }, 0.18)
    .fromTo(chars, { opacity: 0, y: 34, filter: 'blur(14px)' },
      { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.16, stagger: 0.012 }, 0.18)
    .fromTo('#rvBrand', { letterSpacing: '0.34em' }, { letterSpacing: isPortrait ? '0.08em' : '0.14em', duration: 0.3 }, 0.18)
    .fromTo('#rvLine', { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.1 }, 0.42)
    .fromTo('#rvCta', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.14 }, 0.56)
    .to({}, { duration: 0.3 }, 0.7); // hold to the end

  function onScroll(self) {
    prog = self.progress;
    const s = prog * totalScreens();
    const f = filmScreens();
    if (s <= f) { tgtT = (s / f) * duration; tgtR = 0; }
    else { tgtT = duration; tgtR = Math.min(1, (s - f) / C.revealScreens); }
  }

  function sceneFor(t, r) {
    if (r > 0.02) return '06';
    let n = C.scenes[0].n;
    for (const sc of C.scenes) if (t >= sc.start) n = sc.n;
    return n;
  }

  function tick(time, dtMs) {
    const k = 1 - Math.pow(0.84, (dtMs || 16.7) / 16.7); // frame-rate independent easing
    curT += (tgtT - curT) * k; if (Math.abs(tgtT - curT) < 0.0005) curT = tgtT;
    curR += (tgtR - curR) * k; if (Math.abs(tgtR - curR) < 0.0005) curR = tgtR;

    if (filmOK) {
      const want = Math.max(0, Math.min(curT, duration - frame)); // never sit in the "ended" state
      const now = performance.now();
      if (video.seeking) { if (!seekingSince) seekingSince = now; }
      else seekingSince = 0;
      const stuck = seekingSince && now - seekingSince > 800;
      if ((!video.seeking || stuck) && Math.abs(video.currentTime - want) > frame * 0.5) {
        video.currentTime = want; seekingSince = 0;
      }
    }

    tl.progress(curR);
    reveal.classList.toggle('live', curR > 0.6);
    prFill.style.transform = 'scaleY(' + prog.toFixed(4) + ')';
    hint.classList.toggle('gone', prog > 0.004);
    const sc = sceneFor(curT, curR);
    if (sc !== sceneShown) {
      sceneShown = sc; prScene.textContent = sc;
      if (window.NAASound) window.NAASound.cue();
    }
  }

  function start() {
    window.scrollTo(0, 0);
    ScrollTrigger.create({
      trigger: '#film',
      start: 'top top',
      end: () => '+=' + Math.round(totalScreens() * vh),
      pin: '#stage',
      pinSpacing: true,
      anticipatePin: 1,
      invalidateOnRefresh: true,
      onUpdate: onScroll,
      onRefresh: onScroll
    });
    window.addEventListener('resize', () => {
      // Only real size changes (rotation, desktop resize), not the mobile address bar.
      const nv = window.innerHeight;
      if (Math.abs(nv - vh) > 160 || !('ontouchstart' in window)) { vh = nv; ScrollTrigger.refresh(); }
    });
    gsap.ticker.add(tick);
    ScrollTrigger.refresh();
    document.body.classList.remove('is-loading');
    loader.classList.add('done');
    setTimeout(() => loader.remove(), 1200);
  }

  // ---------- Go ----------
  (async () => {
    filmOK = await loadFilm();
    if (filmOK) {
      if (isFinite(video.duration) && video.duration > 0) duration = video.duration;
      await prime();
      video.classList.add('ready');
      setProgress(1);
    } else {
      // Graceful fallback: the still frame stays, scene 06 and the CTA keep working.
      video.removeAttribute('src'); video.load();
      ltxt.textContent = 'Film unavailable. Scroll to continue';
      setProgress(1);
      await new Promise((r) => setTimeout(r, 900));
    }
    start();
  })();

  // For testing in the browser console: NAAFilm.state()
  window.NAAFilm = {
    state: () => ({ filmOK, duration, target: tgtT, shown: video.currentTime, progress: prog, reveal: curR, scene: sceneShown, cut: isPortrait ? 'mobile' : 'desktop', seeking: video.seeking, paused: video.paused, src: (video.currentSrc || '').slice(0, 40) })
  };
})();
