# Changelog — N.A. Agency cinematic film site

## Version 3 — 11 Dec 2026
- Goes live in place of the earlier naagency site (its version 26), at https://naagency.nakhan1523.workers.dev/.
  The film, scenes, sound and form are the same as version 2.
- Kept from the earlier site so links keep working: share picture (og.jpg) and share title/description for WhatsApp
  and Facebook, phone home-screen icon, Google's business details (address only Uttar Pradesh, India), canonical
  address, robots.txt; sitemap now lists only the home page.
- _redirects: the earlier site's pages (/hinglish/, /hi/, /ur/, /demo/) now open the home page instead of an error.
- _headers: film, posters and sound are cached for 1 day (was 1 year), so a new film reaches returning visitors.

## Version 2 — 11 Dec 2026
- Real film in place of the test pattern: 49.5 s edit of 14 night-time Mixkit clips (free for commercial use,
  each listed in CREDITS.md), about N.A. Agency's own work:
  01 the city at dusk and night from the air · 02 down into the street, a business open at night, inside ·
  03 a website and an app being built · 04 code, screens, fingers on a phone ·
  05 the phone lights up with a customer's call, the voice that answers, the whole city, fade to dark · 06 brand reveal + CTA.
- One colour grade over every clip (deep blacks, cool blue shadows, warm highlights, softer colour) and
  half-second dissolves, so the clips read as one film. They come from different shoots, so it is a cut film,
  not one unbroken camera move.
- Film is 24 fps (was 30 for the test pattern); scene start times and length updated in js/config.js.
- build/edit-master.py: new, cuts and grades the clips into the master film. build/make-test-video.sh removed.
- build/encode.sh: 24 fps; WebM now two-pass with a fixed average bitrate so every file stays under 25 MiB.
- Portrait (phone) cut checked frame by frame: every scene keeps its subject in the 720x1280 crop.
- Phones: the scene counter now sits in the top-right corner so it no longer touches the CTA lines in scene 06.
- README and CREDITS updated (no more test-pattern notes; full clip list with licence).

## Version 1 — 11 Dec 2026
- New standalone project (does not touch the live naagency site).
- Scroll engine: GSAP ScrollTrigger pins the stage; scroll position sets `video.currentTime`.
  Film file is loaded fully into memory (blob) so every seek is instant; a frame loop eases the
  shown frame towards the scroll's frame (smooth on fast scroll, exact frame when you stop).
- Portrait screens load a 720x1280 cut, landscape screens a 1920x1080 cut. MP4 (H.264) first, WebM (VP9) fallback.
- Loading screen with progress bar; poster frame underneath so there is never a black screen.
- Fallback: if the film can't load, the poster stays and scene 06 + the form still work.
- Scene 06: film darkens, "N.A. AGENCY" forms letter by letter, line "Websites · Apps · AI Voice Assistants",
  CTA "YOUR VISION DESERVES A DIFFERENT REALITY." / "Let's Create Something Extraordinary." / REQUEST A PRIVATE CONSULTATION.
- Consultation form (name, phone, business, need, message) opens WhatsApp with the details filled in, same as the live site.
- Sound: off by default, SOUND ON/OFF button; original synthesised score, ambience and scene-change whoosh (Web Audio).
- Minimal UI: thin progress line with scene number, SCROLL TO EXPLORE hint.
- build/encode.sh: one master video -> 4 seek-friendly files (keyframe every 4 frames, no B-frames, under 25 MiB each).
- tests/acceptance.mjs: automated acceptance tests (desktop wheel + Android-size real touch swipes).
- FOOTAGE: the film in assets/video was a labelled TEST pattern (replaced in version 2).
