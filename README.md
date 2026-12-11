# N.A. Agency — Website (cinematic scroll film)

Website ab ek scroll se chalne wali film hai: neeche scroll karo to film aage, upar karo to peeche,
ruko to wahi frame ruka rahe. Koi play button nahi. Film ke ant me N.A. AGENCY aur
"REQUEST A PRIVATE CONSULTATION" button, jo form bhar kar WhatsApp (+91 78601 99955) kholta hai.

**Live:** https://naagency.nakhan1523.workers.dev/ (Cloudflare Workers, `docs/` folder ki files).
`main` branch par push karte hi Cloudflare (Workers Builds: naagency) apne aap naya version live karta hai.

## Folder
- `docs/` — live website. Badlaav yahin: `docs/js/config.js` (film ki lambai, scene ka time, scroll ki lambai,
  WhatsApp number), `docs/index.html`, `docs/css/style.css`.
- `docs/assets/video/` — film: computer ke liye 1920x1080, phone ke liye 720x1280 (MP4 + WebM, har file 25 MiB se kam).
- `film/` — film banane ke tools aur jaanch: `build/edit-master.py` (clips kaat kar ek graded film),
  `build/encode.sh` (film se website ki 4 video files + poster), `build/make-sound.py` (score, ambience, whoosh),
  `tests/acceptance.mjs` (7 acceptance test, desktop + Android size), `CREDITS.md` (har clip aur uska licence),
  `CHANGELOG.md` aur `VERSION` (film site ke version).
- Full-quality master film repo me nahi hai (68 MB); woh N.A. Agency ki apni copy me hai.
- `CHANGELOG.md` — website ka itihaas (version 1–26 purani site, 27 se film site).

## Purani site (version 26) wapas laani ho
Purani site poori ki poori branch `backup/site-v26` me rakhi hai.
- **Sabse aasaan, ek kadam:** Cloudflare → Workers & Pages → naagency → Deployments → purana deployment
  (version 26 wala, 11 Dec 2026 se pehle ka) → Rollback.
- **Code se:** `main` ko `backup/site-v26` jaisa kar ke push karein (agla push phir se film site hata dega,
  isliye code bhi wapas lana zaroori hai).

## Film badalni ho
```
python3 film/build/edit-master.py <clips ka folder> master.mp4
film/build/encode.sh master.mp4 docs/assets
```
Phir `docs/js/config.js` me `duration` aur scene ke `start` time, aur `film/CREDITS.md` me clips.

## Local chalana
```
cd docs && python3 -m http.server 8080
```
http://localhost:8080 kholein (file seedha kholne par video scroll se nahi chalti, server chahiye).
