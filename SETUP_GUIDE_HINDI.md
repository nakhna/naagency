# Naina — Setup Guide (Version 18)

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

## Step 2 — Hub banana

1. Server ka pata browser mein kholo.
2. **"Naya Hub banao"** dabao. Ek code banega (jaise `nk-7Fq2…`). **Ise likh kar sambhal lo, yeh password hai.** Jiske paas yeh code aur server ka pata hai, woh aapka data dekh sakta hai.
3. **"Is code se kholo"** dabao.

## Step 3 — Windows computer par (sunne aur dekhne ke liye)

1. **Edge** (ya Chrome) browser mein Server ka pata kholo aur Hub Code daalo. Claude app ke andar wale browser mein mat chalao — usme sirf Windows ki purani robot awaazein hoti hain.
2. Edge menu (…) → **Apps → "Install this site as an app"**. Isse desktop par Naina ka icon aa jaayega.
3. App kholte hi **"🔊 Awaaz chalu karo"** ek baar dabao. Browser bina click ke bolne nahi deta.
4. Hindi awaaz na mile to: Windows Settings → Time & Language → Speech → **Hindi** add karo.

*Dhyan rahe: computer par awaaz tabhi aati hai jab app khuli ho (minimize chalega, band nahi).*

## Step 4 — VPS par Reporter

**Naina_Reporter.exe banana.** Do mein se koi ek tareeqa:
- **(A) VPS par khud banao:** VPS par Python 3.12 (64-bit) install karo (https://python.org, "Add to PATH" tick karna). Phir `reporter` folder mein `build_exe.bat` par double-click karo. Isse `reporter\dist\Naina_Reporter.exe` banega.
- **(B) GitHub se banwao:** Step 5 wala tareeqa. Wahi build Android APK ke saath EXE bhi bana deta hai.

**Chalana:**
1. VPS par MT5 chalu rakho (jitne bhi terminal hon, sab apne aap mil jaayenge).
2. `Naina_Reporter.exe` chalao, sirf **Hub Code** daalo, phir **Save** dabao. (Server ka pata Reporter ke andar pehle se hai.)
3. Ghadi ke paas gol icon aayega: **hara** = data ja raha hai, **laal** = dikkat hai (icon par mouse rakhne se wajah dikhegi).
4. Icon par right-click → **"Windows ke saath chalu ho"** tick karo, taake VPS restart ke baad apne aap chal jaaye.
5. Kuch second mein app ke **Live** tab mein account dikh jaayega.

Reporter kya padhta hai:
- `MQL5\Logs\` (Experts log) aur `Logs\` (Journal): saare errors aur EA ki baatein
- MT5 se seedha: balance, equity, floating, khuli trades, pending orders ki ginti, nayi deals
- `MQL5\Presets\*.set`: EA ke inputs (AI se .set banwane ke liye)

## Step 5 — Android app (APK)

APK yahan (meri taraf) nahi ban saka, kyunki is jagah Android SDK download nahi hota. Isliye GitHub par apne aap banne ka setup diya hai:

1. GitHub par ek **private** repo banao aur poora `naina` folder usme daalo (`.github` folder samet).
2. Repo mein **Actions** tab → **"Build Naina"** → **Run workflow**.
3. 5–10 minute baad usi run mein neeche **Artifacts** mein `Naina_APK` aur `Naina_Reporter_EXE` (ya branch `naina-apps` mein `Naina_v18.apk` aur `Naina_Reporter_v18.exe`) milenge. Download karo.
4. Phone par APK install karo ("Unknown apps" ki ijazat deni padegi).
   - **v18 se pehle ka Naina phone mein ho to ek baar use uninstall karo**, phir v18 install karo. (Purane APK har baar alag "sign" se bante the; v18 se sab ek hi sign se bante hain, isliye aage ke update purane app ke upar seedhe chadh jaayenge.)
5. App kholo → sirf **Hub Code** daalo. Server ka pata app ke andar pehle se hai — koi pata type nahi karna. Internet na ho to app saaf screen dikhati hai ("Phir koshish karo") aur apne aap dobara koshish karti hai.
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
