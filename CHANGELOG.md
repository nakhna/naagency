# Naina — Changelog

## Version 2 — 2026-12-05 (naam badla: Naina)
- Poore system ka naam **"PPLE Monitor" se "Naina"** (N.A. + "naina" = aankh — "aapke trade ki aankh")
- Agent: Cloudflare naam `naina-trade` (pata: `naina-trade.<naam>.workers.dev`); AI apna parichay "Main Naina hoon, aapke trade ki aankh" se deti hai, stri-ling mein bolti hai
- App: title, logo ke paas naam, install naam, notification ka naam, .set file ka naam (`Naina_…set`)
- Reporter: `Naina_Reporter.exe`, settings folder `%APPDATA%\Naina_Reporter`, Windows autostart naam `Naina_Reporter`
- Android: app ka naam "Naina", package `com.naagency.naina` (v1 APK alag app mani jayegi — use hata dena)
- Build: GitHub branch `naina-build` (code) aur `naina-apps` (bani hui APK/EXE); workflow "Build Naina"
- Koi kaam ka qaida nahi badla — sirf naam

## Version 1 — 2026-12-05 (pehli build)

### Agent (Cloudflare, `agent/`)
- Har user ka alag "Hub" (Hub Code = password), har hub ka apna database
- Reporter se data lena (`POST /api/ingest/<HubCode>`), retry mein dobara aaya batch dobara nahi ginta
- Alerts: trade lagi / kati, error (Hindi matlab ke saath), floating had paar, MT5 band, broker connection toota/wapas, AutoTrading band/chalu, data ruka, log khamosh, log ke khaas shabd
- Ek hi error baar baar aaye to tay second mein ek baar (ginti ke saath); ek saath kai trades = ek alert
- Roz ka saar (har account): trades Buy/Sell, kati, realized, max floating + waqt, sabse bada lot, errors ki ginti, khaas shabd ki ginti, strategy-wise hisaab
- Data: trades hamesha; floating (har 5 sec) aur logs 30 din (saar banne ke baad hi hatte hain); database bharne lage to purana kachcha pehle
- AI baat-cheet: pehle Gemini, free khatam / limit / band ho to Workers AI par shift; data + "Strategy ki jaankari" files padh kar jawab; .set file sirf kehne par
- Sirf dekhta aur batata hai: MT5 mein koi badlav nahi

### App (`agent/public/`, browser + Windows Edge app + Android ke andar)
- 6 hisse: Live, Alerts, Report, Baat-cheet, Settings, Jodna
- Alert ka tareeqa: Awaaz + notification / Sirf notification (meeting)
- Hindi awaaz (device ki muft awaaz), awaaz aur raftaar chunna
- Bol kar sawal (Chrome/Edge; Android mein phone ka apna)
- .set file Copy / Save

### Reporter (Windows, `reporter/`)
- Saare MT5 terminal apne aap dhoondhna
- Experts + Journal log (UTF-16) padhna, adhoori line agli baar
- MetaTrader5 package se live data + nayi deals (broker time ko asli UTC mein badal kar)
- Presets (.set) bhejna, sirf badli hui
- Bhej na paaye to wahi batch dobara (kuch nahi chhootta)
- Tray icon (hara/laal), "App kholo", "Windows ke saath chalu ho", log file

### Android (`android/`)
- Background service: screen band ho tab bhi alert (Hindi TTS + notification)
- Notification se seedha Meeting mode / Awaaz chalu
- Phone restart ke baad apne aap chalu
- APK GitHub Actions se banta hai (`.github/workflows/build.yml`), branch `pple-monitor-build` par push hote hi; bani hui APK + EXE branch `pple-monitor-apps` mein rakhi jaati hain
