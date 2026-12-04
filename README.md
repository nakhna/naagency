# N.A. Agency — Website

Deoria, Uttar Pradesh ki N.A. Agency ki website: Website, App aur Jarvis AI voice assistant.
4 bhasha: English (`/`), Hinglish (`/hinglish/`), हिंदी (`/hi/`), اردو (`/ur/`).

## Folder
- `src/index.html` — asli website (ek file). Badlaav yahin karein.
- `src/demo.html` — cinematic film demo page ("Awaaz se hisaab tak"). Build ise `docs/demo/` me daalta hai.
  Ek hi page hai, chaaron bhasha page ke andar hi badalti hain.
- `build/` — `export.js` + `build.py`: `src` se chaaron bhasha ke page `docs/` me banate hain.
  Saath me share tasveer (`og.jpg`), icon (`favicon.svg`, `apple-touch-icon.png`).
- `docs/` — live website (Cloudflare yahi folder dikhata hai).
- `CHANGELOG.md` — har version me kya badla.

"Suniye" button (padhkar sunana) `src/index.html` me hi hai: script me `RD=` wala hissa, aur CSS me `.rdfl`.
Jarvis robot: script me `JB=` wala hissa (jagahein `SP` list me, robot ki drawing `svg()` me), CSS me `.jb`. Sarakti patti: `JST=`, CSS `.jstrip`.

**Asli video scene (abhi band):** apna video `src/scene/scene.mp4` naam se rakhiye aur build chalaiye.
Build ffmpeg se 120 frame banata hai (`docs/scene/d` computer ke liye, `docs/scene/m` phone ke liye)
aur pages me `na-scene` jod deta hai. Video hata kar build chalane par scene apne aap hat jaata hai.

## Dobara build karna
```
node build/export.js src/index.html build/data.json
python3 build/build.py src/index.html build/data.json docs https://naagency.nakhan1523.workers.dev/
```
Aakhri hissa website ka pata (SITE) hai. Apna domain lene par yahi badal kar dobara build karein.

## Live karna (ek baar)
**Abhi live: Cloudflare (Workers)**, pata `https://naagency.nakhan1523.workers.dev/` (`docs/` folder ki files).
Pata badle (misal apna domain) to SITE badal kar dobara build karein.

**Rasta 1 — GitHub Pages (free):** Repo → Settings → General → "Change visibility" → Public.
Phir Settings → Pages → Source: "Deploy from a branch" → Branch `main`, folder `/docs` → Save.
Website: https://nakhna.github.io/naagency/

**Rasta 2 — Cloudflare Pages (free, repo private rehta hai):** Cloudflare → Workers & Pages → Create →
Pages → Connect to Git → yeh repo → Build command khaali, Output directory `docs` → Deploy.
Phir SITE ko `https://<naam>.pages.dev/` rakh kar dobara build karein.

## Phone number
`src/index.html` me `PHONE` aur `PHONE_SHOW` (script ke shuru me).
