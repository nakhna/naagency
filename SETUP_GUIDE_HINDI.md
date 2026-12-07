# Naina — Setup Guide (Version 34)

Yeh system teen hisson mein hai:

| Hissa | Kahan chalta hai | Kaam |
|---|---|---|
| **Agent** (`agent/`) | Cloudflare (aapka account, muft plan) | Data jama, alert banana, roz ka saar, AI baat-cheet, app ki screens |
| **Reporter** (`reporter/`) | VPS par, jahan MT5 chal raha hai | MT5 ke logs + live data padh kar agent ko bhejna |
| **Android app** (`android/`) | Aapka phone | Screen band ho tab bhi bol kar alert / sirf notification |

Windows computer par alag app ki zaroorat nahi: wahi agent ka page Edge mein "app" ban kar install hota hai (neeche Step 3).

> Yeh system **sirf dekhta aur batata hai**. MT5 mein kuch nahi badalta: na trade, na EA, na settings.

---

## Step 1 — Agent ko Cloudflare par chalana (ek baar)

1. Apne computer par **Node.js** (LTS) install karo: https://nodejs.org
2. Zip kholo, `agent` folder mein Command Prompt kholo, phir:
   ```
   npm install
   npx wrangler login
   ```
   Browser khulega. Wahi Cloudflare account chuno jisme aapki website hai.
3. **Gemini key** (muft): https://aistudio.google.com par "Get API key" se key banao, phir:
   ```
   npx wrangler secret put GEMINI_API_KEY
   ```
   Poochhe to key paste karo.
   *Key na daalo to AI seedha Workers AI se jawab dega.*
4. Chalao:
   ```
   npx wrangler deploy
   ```
   Aakhir mein ek pata milega, jaise `https://naina-trade.<aapka-naam>.workers.dev`. **Yahi aapka "Server" hai.**

**Workers AI** (Gemini ka free khatam hone par jawab dene wala) Cloudflare account mein apne aap hota hai. Iska roz ka muft hissa milta hai.

## Step 2 — Admin panel aur clients (v19 se)

Ab client ko koi code ya server nahi diya jaata. Aap admin panel se client banate ho aur use **username (email) + password** dete ho.

1. Browser mein `<server ka pata>/admin` kholo (jaise `https://naina-trade.nakhan1523.workers.dev/admin`).
2. **Pehli baar sirf ek baar:** "Admin banao" — pehchaan ke liye apna **purana Hub Code** daalo (jis par aapke accounts dikhte the), apna admin email aur naya password rakho. Uske baad admin panel sirf email + password se khulta hai.
3. **Naya client:** naam, email (yahi username banega), mobile → "Client banao". Username aur password dikhega — "Copy" ya "WhatsApp par bhejo". Password dobara nahi dikhta; bhool jaaye to client ke page par "Naya password banao".
   - Aapka apna purana data: apna client banate waqt "Pehle se data hai? Purana Hub Code jodo" kholo aur purana Hub Code daalo — data waisa hi rahega.
4. **Features ke tick:** list mein client par click → har feature ka tick (Screens, Alerts, Naina, Khabrein, Madad) → "Save karo". Client ke app mein turant wahi dikhta hai, aur server bhi bina tick wala kaam nahi karta. Naye client par sab tick laga hota hai.
5. **Band karo / Chalu karo:** client ke saare phone/laptop aur Reporter turant band (data rehta hai).
6. Client apne app ki Settings (floating had, kis par alert) khud badal sakta hai — sirf woh alert jinka tick aapne diya hai.
7. **Admin password bhool gaye (v20):** admin login par "Password bhool gaye?" → "OTP bhejo" → email par aaya 6 ankon ka code + naya password. Iske liye ek baar:
   - resend.com par **usi email se** account banao jo aapka admin email hai (muft plan)
   - Resend mein **API Keys → Create API Key** (Sending access) — key copy karo
   - Cloudflare → Workers → `naina-trade` → Settings → Variables and Secrets → **Add** → Type: Secret, Name: `RESEND_API_KEY`, Value: wahi key → Deploy
   - OTP wala email pehli baar Spam folder mein ja sakta hai
8. **Seekhne ke liye sawal (v28):** admin panel mein "Sawal dekho" — pichhle 30 din mein clients ne kya poochha. Sabse upar **⚠ privacy khatra** (Naina ke jawab mein andar ki baat aa gayi), phir **Naina atki** wale EA sawal. Inhe dekh kar batao ki Naina ko kya aur sikhana hai.
9. **Naye features (v30):** stop-out doori, sehat ka number, settings ka farq, EA ka anokha bartaav, badi news se pehle khatra, subah ki baat — har ek ka alag tick.
10. **Reporter v29 (server v51) — sab clients ke VPS par lagao:** `Naina_Reporter_v29.zip` (purana Reporter band karo, naya chalao — login dobara nahi maangta). Ye server se ek **khuli line** rakhta hai: app khuli ho to har 5 min data, app band ho to chup; trade lagi/kati/partial/cycle band aur khatra (margin, floating, error, MT5 band) **turant**. Purana Reporter (v28) bhi chalta rahega, par woh har 5 sec bhejta hai — Cloudflare ki muft had jaldi khatam karta hai. (Broker ki nigrani wali report v51 se band — spread wagairah MT5 khud dikhata hai.)

## Step 3 — Windows computer par (sunne aur dekhne ke liye)

1. **Edge** (ya Chrome) browser mein Server ka pata kholo aur apna username + password daal kar Login karo. Claude app ke andar wale browser mein mat chalao — usme sirf Windows ki purani robot awaazein hoti hain.
2. Edge menu (…) → **Apps → "Install this site as an app"**. Isse desktop par Naina ka icon aa jaayega.
3. App kholte hi **"🔊 Awaaz chalu karo"** ek baar dabao. Browser bina click ke bolne nahi deta.
4. Hindi awaaz na mile to: Windows Settings → Time & Language → Speech → **Hindi** add karo.

*Dhyan rahe: computer par awaaz tabhi aati hai jab app khuli ho (minimize chalega, band nahi).*

## Step 4 — VPS par Reporter

**Naina_Reporter.exe banana.** Do mein se koi ek tareeqa:
- **(A) VPS par khud banao:** VPS par Python 3.12 (64-bit) install karo (https://python.org, "Add to PATH" tick karna). Phir `reporter` folder mein `build_exe.bat` par double-click karo. Isse `reporter\dist\Naina_Reporter\` folder banega jisme `Naina_Reporter.exe` hoga.
- **(B) GitHub se banwao:** Step 5 wala tareeqa. Wahi build Android APK ke saath EXE bhi bana deta hai.

**Chalana (v28 se — har login ke apne account, sirf jo jodo wahi):**
1. VPS par MT5 chalu rakho (jitne bhi terminal/account hon).
2. `Naina_Reporter.exe` chalao → **"Accounts"** khidki → **"Naya login jodo"** → us aadmi ka **username/password** daal kar **Login karo**. Phir us login ke **account jodo**: account ka **login number daalo → "Jodo"** (ya machine par mile account mein se ek-click). Ek login mein **ek ya kai** account jod sakte ho. **Save**.
3. **Ek VPS par kai aadmi:** har aadmi ke liye Step 2 dohraao — ek hi Reporter mein kai login, har login ke apne account. Us aadmi ki Naina mein **sirf wahi account** dikhenge jo tumne jode, baaki koi nahi (khud se kuch nahi judta). Baad mein account add/hatana: **"Account badlo"**; login hatana: **"Login hatao"**.
4. Ghadi ke paas gol icon: **hara** = data ja raha hai, **laal** = dikkat (mouse rakho to wajah dikhegi; "X ka account band" matlab us login ka chuna account abhi VPS par chalu nahi).
5. Icon par right-click → **"Windows ke saath chalu ho"** tick karo, taake VPS restart ke baad apne aap chal jaaye.
6. Kuch second mein har aadmi ke app ke **Live** tab mein uska account dikh jaayega.

Reporter kya padhta hai:
- `MQL5\Logs\` (Experts log) aur `Logs\` (Journal): saare errors aur EA ki baatein
- MT5 se seedha: balance, equity, floating, khuli trades, pending orders ki ginti, nayi deals
- `MQL5\Presets\*.set`: EA ke inputs (AI se .set banwane ke liye)

## Step 5 — Android app (APK)

APK yahan (meri taraf) nahi ban saka, kyunki is jagah Android SDK download nahi hota. Isliye GitHub par apne aap banne ka setup diya hai:

1. GitHub par ek **private** repo banao aur poora `naina` folder usme daalo (`.github` folder samet).
2. Repo mein **Actions** tab → **"Build Naina"** → **Run workflow**.
3. 5–10 minute baad usi run mein neeche **Artifacts** mein `Naina_APK` aur `Naina_Reporter_EXE` (ya branch `naina-apps` mein `Naina_v27.apk` aur `Naina_Reporter_v29.zip`) milenge. Download karo.
   - **Reporter ab ek zip hai** (v34 se, antivirus kam pakadta hai): zip ko VPS par extract karo, phir `Naina_Reporter` folder ke andar `Naina_Reporter.exe` chalao. Poora folder saath rakho — akeli exe mat nikalo.
4. Phone par APK install karo ("Unknown apps" ki ijazat deni padegi).
   - Pehli baar **Play Protect** warning aa sakti hai ("unsafe / unknown app"). Yeh har bahar se install hone wale app par aati hai, galat kuch nahi: **"More details" → "Install anyway"** dabao. (v34 se APK release-signed hai, isliye warning pehle se kam aati hai.)
   - **v18 se pehle ka Naina phone mein ho to ek baar use uninstall karo**, phir v18 install karo. (Purane APK har baar alag "sign" se bante the; v18 se sab ek hi sign se bante hain, isliye aage ke update purane app ke upar seedhe chadh jaayenge.)
5. App kholo → **username aur password** daal kar Login. Server ka pata app ke andar pehle se hai — koi pata type nahi karna. App login yaad rakhta hai. Internet na ho to app saaf screen dikhati hai ("Phir koshish karo") aur apne aap dobara koshish karti hai.
6. **Notification** ki ijazat do, aur battery wale sawal par **"Allow"** do. Warna phone app ko band kar sakta hai.
7. Upar hamesha ek chhota notification rahega ("Naina · Juda hua"). Usi par **"Meeting mode"** button hai.

**Alert ke do tareeqe** (app ke upar wala button, Settings, ya notification ka button):
- **🔊 Awaaz + notification:** alert bol kar sunayega + chup notification
- **🔕 Sirf notification (meeting):** koi awaaz nahi, sirf likha hua notification

## Bhasha aur awaaz (sab apne aap — client ko kuch set nahi karna)

- **Alerts:** notification, alerts ki list aur bolne wale alert **English** mein, ladki ki awaaz mein.
- **Baat-cheet:** shuruaat **Hindi** se. Client kisi aur bhasha mein bole/likhe (Punjabi, Kannada, Tamil, Telugu, Marathi, Gujarati, Bengali, Malayalam, Odia, English) to Naina **usi bhasha mein poochhti hai** "kya aap … mein baat karenge?". Haan kahe to wahi bhasha lock, Nahi kahe to purani chalti hai.
- Jawab **likh kar bhi aur bol kar bhi** aata hai, poora ek hi bhasha mein. Meeting mode mein sirf likha hua.
- **"Naina" bolkar baat (app khuli ho tab):** "Naina, aaj ka hisaab batao". Baat chalti rahe to bina naam bolo; Naina ke jawab ke baad 10 second chup rahe to phir "Naina" bolna hoga.
- **🔇 Mute** (upar ka button): Naina sunna band, sirf alert aate hain. Dobara dabao to phir sunne lagti hai.
- 🎤 button bhi hai: dabao aur bina naam bolo.
- Android par pehli baar app "Naina" pehchaanne ka chhota model (~40 MB) khud download karti hai, aur mic ki ijazat maangti hai — client ko sirf "Allow" dabana hai.
- **Chehre se pehchaan (v40):** baat shuru hone par (ya awaaz badalne par) camera ek pal ke liye khul kar dekhta hai saamne kaun hai. Pehli baar **camera ki ijazat** maangega — "Allow" dabana hai (v27 APK se). Chehre ki photo kahin save nahi hoti, sirf pehchaan ke anke device mein. Camera na ho ya ijazat na de to Naina apne-aap awaaz par pehchaanti hai. Band karna ho to Settings → "Chehre se pehchaan" off.
- Windows par "Awaaz chalu karo" ek baar dabane ke baad Naina sunne lagti hai (Edge ya Chrome mein).
- Phone mein kisi bhasha ki awaaz na ho to app download wali screen khud khol degi — ek baar "Install" dabana hai.

## Step 6 — Settings (app ke andar)

- **Floating ki had:** sab accounts ki ek had + har account ki alag had (khaali = upar wali)
- **Account ka naam:** jaise "Client Raju", taake alert mein number ki jagah naam bole
- **Strategy ke naam:** magic number = naam (jaise `778101=PPLE`)
- **Kis par alert aaye:** har tarah ka alert alag on/off
- **Strategy ki jaankari:** PPLE ki SSD, input guide, handoff file yahan daalo. AI inhe padh kar PPLE ke qaidon ke hisaab se jawab dega.

---

## Maine kya maan kar default rakha (sab Settings mein badle ja sakte hain)

| Cheez | Default | Wajah |
|---|---|---|
| Floating ki had | −200 | Client ki tay ki hui had |
| Ek hi error baar baar aaye | 120 second mein ek baar bole, ginti ke saath | Har tick par bolta to pareshani hoti. *Misal:* "10040 (pichhle 2 minute mein 14 baar)" |
| Ek saath 3 se zyada trades lagi/kati | Ek hi alert, kul ke saath | Cycle band hone par 20 trades ek saath katti hain |
| Data na aaye | 3 minute baad alert | VPS/reporter ruk gaya ho to pata chale |
| Log khamosh | 60 minute (sirf Somvaar–Shukravaar) | Shanivaar/Itvaar market band rehta hai |
| Log ke khaas shabd | `NEW CYCLE` | PPLE ka cycle shuru hone ka nishaan |
| Kachcha data (floating har 5 sec, logs) | 30 din, phir hatega (saar banne ke baad hi) | Trades aur roz ka saar hamesha rehte hain |
| Database 800 MB se upar | Purana kachcha data pehle hatega | Muft plan ki had 1 GB hai |
| Purane alerts | 90 din | Jagah bachane ke liye |
| Din ka hisaab | IST (raat 12 baje se) | |
| Switch ke sawal par haan/nahi na bole, seedha usi nayi bhasha mein agla sawal pooche | Use "haan" maana jaata hai | Client usi bhasha mein chal raha hai, dobara poochhna pareshan karta |
| 1–2 shabd ki baat (jaise "ok") | Bhasha nahi badalti | Chhoti baat se bhasha pakki nahi hoti |
| Meeting mode | Baat-cheet ka jawab bhi bola nahi jaata | Meeting mein koi awaaz nahi |
| Roz ka saar | Har din khatam hone ke baad (15 minute ke andar) | |

## Abhi kya NAHI hai (baad mein jod sakte hain)

- WhatsApp/Telegram/email par report bhejna
- Reminder, internet se news
- MT5 mein koi badlav (jaan boojh kar nahi, taake sirf dekhe aur salaah de)

## Kuch zaroori baatein

- Muft plan mein Cloudflare ki roz ki had hai: poore account ke liye ~1 lakh requests. Reporter har 5 second mein bhejta hai, yaani ek VPS se roz ~17,000 requests. Is hisaab se muft plan par lagbhag 4–5 VPS tak aaraam se chalenge; zyada ho to reporter ka `interval_sec` badhao, ya Cloudflare ka paid plan lo.
- Reporter ko **64-bit Python** wala MetaTrader5 package chahiye. EXE mein yeh pehle se hota hai.
- Agar reporter ka icon laal ho: right-click → "Log file kholo" se wajah dekho.
