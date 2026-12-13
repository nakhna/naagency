# Naina — Changelog

## Version 74 — 2026-12-13 (Admin panel: har client ki apni Groq chaabi, Gemini key jaisi)
- **User ki maang (13 Dec):** "Jaise isme option hai Gemini ka waise hi Groq ka bhi bana do"; "jo client pahle se bane hue hain usme bhi Groq wala option daal do jisme add kiya ja sake"
- **Naya client:** Gemini API key ke neeche naya box "Groq API key (is client ki apni)". Khaali chhodo to Backup AI (Groq) wali sab ki chaabi chalegi
- **Purane client (client ke page par):** wahi box. Misal: Raju ki apni chaabi daali -> Gemini ruke to Raju ke sawal Raju ki chaabi se Groq jaate hain; Sonu ki nahi daali -> Sonu ke sawal Backup AI wali chaabi se
  - Page par sirf "chaabi lagi hai (…AB12)" dikhta hai, box khaali rehta hai — poori chaabi kabhi wapas page par nahi aati (Gemini key se alag, woh pehle jaisi dikhti hai)
  - Box khaali chhod kar Save (jaise sirf naam badla) = chaabi jaisi thi waisi. Nayi chipkao = badal jaati hai. "Apni Groq chaabi hatao" tick + Save = hatti hai, phir Backup AI wali chalti hai
  - Badlaav turant client ke agle sawal se lagu (app dobara kholna nahi padta)
- **Kaunsi pehle (maana hua, Gemini key jaisa):** client ki apni chaabi pehle, na ho to Backup AI (Groq) wali. Backup AI wali hatai to bhi apni chaabi wale client ko Groq milta rahta hai. Model sab ke liye ek (Backup AI wale hisse se)
- Admin ne kisi client ka "Gemini istemaal" band kiya ho to us client ko Groq bhi nahi — pehle jaisa
- Galat (chhoti) chaabi naye aur purane dono client par mana; galat chaabi dene se purani nahi hatti
- Nayi jaanch: e2e 21_groq_backup_client (16 PASS), browser jaanch mein admin panel (Playwright: naya client, purane mein daalna, hatao, poori chaabi page par nahi; browser jaanch ab 26). Admin panel v30, registry v32, server v42. App (phone/laptop), APK, Reporter, Setup, MQL5 mein badlaav nahi — app asset v73 hi

## Version 73 — 2026-12-13 (Do mic wali galti theek, har build par browser jaanch, alert insaan jaise, Gemini ke baad Groq backup)
- **User ki maang (13 Dec):** "1 2 3 kar do" — v72 live + Playwright jaanch; Naina ke alert/jawab insaan jaise (Humanizer); OmniRoute ke saath doosra AI. Phir: "jo tumhe sahi lage lagao" (Groq), aur "Server par" (OmniRoute har laptop par ~2.4 GB leta, isliye wahi kaam server par)
- **Asli galti mili aur theek ki (laptop par sunne ki galti ki ek wajah):** page par pehla click aur 🎤 dabana — dono ek saath "sunna shuru" chala dete the. Do mic khulte, dono ki recording mil jaati, Gemini/Whisper ko do baar mili-juli awaaz jaati. Misal: aap "abhi kitni trade khuli hain" bole, Naina ko jaise "abhi abhi kitni trade trade..." pahuncha. Ab ek waqt mein ek hi baar sunna shuru hota hai (`LS.starting`). Ye galti v72 aur usse pehle ke live mein thi
- **Playwright browser jaanch (naya, `tests/browser`):** har build par asli Chromium mein Naina khulti hai, nakli mic mein ladki jaisi awaaz ki recording bajti hai (9 "shabd", 3.8 sec), aur jaancha jaata hai:
  - Recording raasta: **ek hi mic khula** (seedhi ginti), poori baat pahunchi (lambai 3.8 sec, pehla/aakhri shabd nahi kata), 16 kHz awaaz, Gemini ne suna, sahi jawab aaya, koi JS galti nahi
  - Jarvis raasta: browser ka likha sawal 1.2 sec ke andar gaya, recording nahi gayi, "Naina" naam hata
  - Ye jaanch pass na ho to build naina-ready tak nahi jaata. Purana (bina theek kiye) code is jaanch mein FAIL hua: 2 mic ek saath khule, aur 3.8 sec ki baat 9.8 sec ki mili-juli awaaz ban kar pahunchi
  - Sirf jaanch mein Chrome ka shor-hatana band: woh nakli (ek jaisi pitch wali) awaaz ke shabd daba deta tha. App mein shor-hatana pehle jaisa chalu
- **Gemini ke baad Groq backup (server par, `src/ai.ts`):** Gemini ki limit khatam ho, woh der kare ya band ho to Naina ka server **Groq** se jawab leta hai (model openai/gpt-oss-120b, kam sochna = tez), wahi tools ke saath — data wale sawal bhi (trade, cycle). Misal: Gemini ka free khatam -> "pichhle hafte trade kaisi rahi" -> Groq ne data tool chala kar jawab diya. Groq bhi na chale (10 sec / galti) to pehle jaisa Workers AI
  - **Chaabi sirf server par:** admin panel mein naya hissa "Backup AI (Groq)" — chaabi chipkao, sab clients tak turant. Panel sirf aakhri 4 akshar dikhata hai, poori chaabi kabhi wapas nahi. Khaali karke lagao = backup band. Model badalna ho to wahin
  - Admin ne kisi client ka "Gemini istemaal" band kiya ho to us client ka kuch Groq tak bhi nahi jaata (koi bahar ka AI nahi)
  - Laptop par kuch naya nahi (OmniRoute nahi lagaya). Laptop ka Ollama apne sawal pehle jaisa deta hai
  - Groq ko bhi trade data jaata hai (Gemini ki tarah), jab Groq jawab deta hai
- **Alert insaan jaise (Humanizer):** wahi baat, wahi number, bas bolne layak vaakya. Misal: pehle "Gold: Sell (S3) opened, lot 0.04, XAUUSD at 2650", ab "Gold: new Sell trade (S3) on XAUUSD at 2650, lot 0.04."; pehle "cycle closed — 2 steps, 2h 5m, biggest lot 0.02, plus 18 dollars", ab "cycle finished, plus 18 dollars. 2 steps in 2 hours 5 minutes, biggest lot 0.02". MT5 band, broker connection, AutoTrading, floating limit, trade khuli/band, stop-out, health, news, data na aana — sab badle. Awaaz ladki wali hi (koi badlaav nahi)
- Nayi jaanch: e2e 20_groq_backup (nakli Gemini 429 + nakli Groq, 18 PASS), browser jaanch 17. App asset v73 (APP_VERSION 46), sw v73, admin panel v29, ai.ts v28, registry v31. APK v31, Reporter, Setup, MQL5 mein badlaav nahi

## Version 72 — 2026-12-13 (Naina sahi sune: laptop par Jarvis wala tareeqa, recording par Gemini sunta hai)
- **User ki maang (13 Dec):** "Naina sunne mein galti kar rahi hai, isko sahi karo"; "jo client bole wo Gemini sune aur text mein jawab de"; "time kam rakho, Jarvis itna fast kaise hai"
- **Asli dikkat:** saadhe raaste (bina Gemini Live) mein client ki recording Whisper likhta tha. Whisper sirf awaaz se andaza lagata hai — baat ka sandarbh, client ke naam (Raju, GBPUSD, EA) nahi jaanta — isliye jaldi-jaldi wali Hinglish mein galat shabd. Upar se recording upload + Whisper ka intezaar
- **Jarvis itna tez kyun:** Jarvis ka code dekha — woh browser ki apni speech-pehchaan (Chrome/Edge, Google/Microsoft ki) use karta hai jo **bolte-bolte hi likhti** rehti hai; aap chup hue to likha taiyaar. Upar se chhoti hidayat, tez model, koi tool nahi
- **Laptop (Chrome/Edge, Naina ka Windows app bhi): Jarvis wala tareeqa** — Naina mein ye pehchaan pehle se sirf "Naina" naam dhoondhne ke liye chalti thi; ab wahi likha seedhe sawal banta hai (recording/Whisper nahi). Sirf Hindi/Hinglish baat-cheet par (pehchaan "hi-IN" hai)
  - Bharosa na ho (kuch nahi likha, ya 3 sec bole aur 1 shabd likha) to recording server ko — wahan Gemini sunta hai
  - Naina ki apni awaaz ki goonj wale shabd nahi jodte; aakhri shabd pakke hone ka 0.9 sec tak intezaar
- **Recording (phone, aur laptop jab browser ka likha na chale): Gemini sunta hai** (`src/hear.ts`): asli awaaz seedhe Gemini (tez model) ko, saath mein client ke pair/EA naam aur pichhli 4 baatein — jaldi bola, shabd khaaya to bhi sandarbh se sahi shabd. Misal: "raju ka floting" -> "Raju ka floating". Jawab nahi deta, sirf likhta hai; shor/khamoshi = khaali (Whisper jaisa "thank you for watching" nahi)
  - Whisper saath-saath chalta hai: Gemini band / fail / 5 sec mein na sune to Whisper ka likha turant (alag intezaar nahi). Gemini band (admin) ho to pehle jaisa sirf Whisper
  - Uske baad sab pehle jaisa: naam hatana, taiyar jawab (code) / laptop Ollama / Gemini likha, aur awaaz laptop/phone ki apni ladki wali
- **Laptop mic phone call jaisa:** goonj hatana + shor hatana (pehle se) + **awaaz ka level apne aap** (naya). Phone (APK) pehle se call wale mode mein sunta hai (VOICE_COMMUNICATION + goonj/shor hatana) — wahan badlaav nahi
- Browser ke likhe "नीना", "नैनां", "नैणा", "नाइना", "Neena" bhi naam maane jaate hain
- "Pehla shabd kitni der mein" log mein ab kisne suna bhi (`|suna:browser/gemini/whisper`)
- Mard ki awaaz kahin nahi — awaaz ke raaste mein koi badlaav nahi
- Nayi jaanch: unit v72 (39), e2e 19_gemini_sune (nakli Gemini). App asset v72 (APP_VERSION 45), hearpick.js v1, sw v72. APK v31 (badlaav nahi), Reporter / Setup / MQL5 mein badlaav nahi

## Version 71 — 2026-12-13 (Naina Setup v3: purane install par sirf badli cheez badle, purani hate)
- **User ki maang (13 Dec):** naya setup download karke chalayein to purani install wali file hat jaaye; sirf wahi badle jo naya aaya, awaaz (Piper) aur settings na badlein
- **Setup v3 (installer/naina_setup.py):**
  1. **Model badla to purana hatta hai** — naya model poora aane ke BAAD, aur sirf wahi jo setup ne khud laaya tha (`pulled` list). Misal: agle version mein 7b ki jagah naya model -> client naya setup chalata hai -> naya aata hai, purana 7b (4.7 GB) hat jaata hai. Naya download fail ho to purana rehta hai (Naina bina model ke nahi rehti), agli baar phir koshish
  2. Pichhla chuna model agar is version mein bhi diya jaata hai to wahi rehta hai (dobara download nahi). Client ke apne model (jo setup ne nahi laaye, jaise pehle se pada 3b) kabhi nahi hatte
  3. **Ijazat (OLLAMA_ORIGINS):** setup ne pehle jo page daala aur ab nahi chahiye, sirf wahi hatta hai (client ke likhe page rehte hain); hata ho to Ollama nayi ijazat ke saath dobara chalu
  4. **Setup ki apni purani files hatti hain:** "agli baar aage" ke liye rakhi `Naina_Setup.exe` copy (v1/v2 ise chhod dete the), aur beech mein ruke Ollama download ka kachra (1 ghante se purana)
  5. Kabhi nahi chhoota: Naina ki awaaz (Piper) aur settings (ye Edge mein Naina ke saath rehti hain), Ollama khud, log
  6. v1/v2 ke haal ko samajhta hai: unka chuna model unhi ka laaya maana jaata hai
- Same version dobara chalane par: na download, na delete, na restart (2 sec)
- **Jaanch:** local 40+ PASS (nakli Ollama). Asli Windows: (a) khaali Windows par pehli baar install — sab PASS, Ollama jawab 1.1 sec; (b) **abhi clients wala live setup (v2) se install, phir naya v3 upar se** — naya model aaya, purana model hata, client ka apna model (all-minilm) nahi chhua, purani copy hati, ijazat/icon/Ollama wahi, 6 sec; dobara chalane par kuch nahi badla; (c) Defender + ClamAV saaf
- **Nahi kiya:** Downloads mein padi purani `Naina_Setup.exe` (jo client ne browser se download ki) setup nahi mitata — woh client ki apni file hai
- Setup version 2 → 3 (file version 1.0.2.0). Server/app v68 hi, APK v31 aur Reporter v34 nahi badle

## Version 70 — 2026-12-13 (Naina Setup v2: antivirus scan mein paas)
- **User ki maang (13 Dec):** pehle "Windows protected khatm ho", phir "filhaal free wala aisa banao jo scan mein paas ho jaye". Microsoft Store wala raasta chhoda (government ID chahiye)
- **Setup v2 (installer/build_setup.ps1):** code wahi, sirf banane ka tareeka badla:
  1. PyInstaller ka **bootloader ab yahin source se banta hai**. Misal: bana-banaya bootloader hazaaron programs (kuch virus bhi) mein ek jaisa hota hai, isliye kuch antivirus use dekhte hi shak karte hain; apna bana hua alag hota hai
  2. **UPX se file nahi dabate** (`--noupx`) — dabi hui EXE antivirus ko sandigdh lagti hai
  3. Alag venv, taaki Reporter ke build par asar na pade
- **"Build Naina" ab har baar Windows Defender (naye signature) se scan karta hai**; khatra mila to publish hi nahi hota (installer/scan_defender.ps1)
- "Naina Setup jaanch" mein naya + purana (v69 tareeka) dono banta hai, dono Defender aur ClamAV se scan
- **Asli Windows jaanch (13 Dec):** Defender (signature 1.465.72.0) — naya PASS, purana bhi PASS; ClamAV 1.5.5 — dono saaf. Install jaanch phir se poori PASS (Ollama, ijazat, model, icon, jawab 1.2 sec, dobara 3 sec, purana Ollama)
- **Nahi hatta:** neeli "Windows protected your PC" (SmartScreen) — yeh sirf sign certificate ya Store se jaati hai; bina sign file ke tab tak aayegi jab tak kaafi download na ho jaayein
- Setup version 1 → 2 (file version 1.0.1.0). Server/app v68 hi, APK v31 aur Reporter v34 nahi badle

## Version 69 — 2026-12-13 (Naina Setup: laptop par ek hi install — Naina + Ollama + model)
- **User ki maang (13 Dec):** "Naina ke sath hi Ollama install ho, sab ek hi install mein, client ko alag se kuchh na karna pade"
- **Naya `Naina_Setup.exe` (installer/naina_setup.py, Setup v1):** client sirf ise chalata hai. Admin/password nahi maangta. Apne aap:
  1. Desktop + Start Menu par **Naina ka icon** (Edge app ki tarah khulta hai) — Naina pehle minute se chalti hai (Gemini se)
  2. **Ollama ko Naina ke page se baat karne ki ijazat** (`OLLAMA_ORIGINS` = live + test Naina). Misal: bina iske laptop par Ollama ho tab bhi browser ka sawal Ollama mana kar deta tha (403), aur v68 ka laptop raasta hamesha Gemini par chala jaata
  3. Ollama na ho to **Ollama ki apni site se download**, Ollama ka digital sign jaanch kar chupchaap install. Pehle se ho to wahi; purani ijazat ke saath chal raha ho to nayi ijazat ke saath dobara chalu
  4. **Model laptop ke hisaab se:** 12 GB+ RAM aur 10 GB+ khaali jagah = `qwen2.5:7b` (~4.7 GB, zyada sahi), warna `qwen2.5:3b` (~1.9 GB). 5 GB se kam jagah = model nahi (Naina Gemini se). Pehle se 7b/3b pada ho to wahi
  5. Download ki progress khidki mein. Net gaya to 3 koshish; phir bhi na hua ya khidki band ki to **agli baar computer chalu hone par chupchaap wahin se aage** (Windows Run mein ek line, kaam poora hote hi hat jaati hai)
- GitHub "Build Naina" ab `Naina_Setup.exe` bhi banata hai (naina-apps mein `Naina_Setup.exe`). Asli Windows par jaanch ke liye alag "Naina Setup jaanch" workflow (sirf branch `naina-setup-jaanch`, kuch publish nahi)
- **Asli Windows par jaanch (GitHub ka khaali Windows, chhota model):** icon + Ollama download (1.9 GB) + Ollama ka sign + install + model — ~2.5 min mein poora; Naina ka page Ollama se baat kar paya (anjaan site ko mana); Ollama ne 1.2–1.7 sec mein jawab diya; dobara chalane par 3–4 sec, kuch dobara download nahi; purane (bina ijazat chal rahe) Ollama ko setup ne nayi ijazat ke saath dobara chalaya
  - Jaanch mein mile aur theek kiye: kuch PC par Windows ki "Run" key hoti hi nahi (setup ruk jaata tha); PowerShell 7 ke andar se chalane par sign jaanch fail hoti thi
- Nayi jaanch: tests/installer/test_setup.py (nakli Ollama: purani ijazat par restart, model chunna, net jaane par dobara, jagah kam, dobara chalane par kuch dobara nahi)
- Server/app v68 hi (koi badlaav nahi). APK v31, Reporter v34 — koi badlaav nahi
- Dhyan: Edge/Chrome ka naya niyam — https page jab laptop ke andar (127.0.0.1) se baat kare to browser **pehli baar ek "Allow" pooch sakta hai**

## Version 68 — 2026-12-13 (Laptop ka Ollama pehle se chalu)
- **User ka faisla (13 Dec):** laptop ka Ollama (`n_laptop`) ab har client ke liye **pehle se chalu**. Data ke seedhe sawal ("Raju ka floating kitna hai") us laptop ke Ollama se, naye/gehre sawal Gemini se
  - Jis laptop par Ollama nahi, ya Ollama 2.5 sec mein pehla shabd na de, ya aankda data se mel na khaye — wahan apne aap Gemini (jawab hamesha milta hai)
  - Naap (4-core laptop, bina GPU): 7B model pehla vakya 2.9–6.1 sec, 3B 2.0–3.2 sec — 1.5 sec ke lakshya se dheema
  - Admin kisi client ke liye tick hata de to us client ke liye band
- Auto voice (`n_autovoice`) pehle jaisa band. Nayi jaanch: unit v68 (3), e2e 18 section 6 (pehle se chalu, admin tick hataye to band)
- App asset v68 (APP_VERSION 44). APK v31 (v67 wala, koi badlaav nahi). Reporter / MQL5 mein koi badlaav nahi

## Version 67 — 2026-12-13 (Text aate hi bolna — vakya poora hone ka intezaar nahi; phone par phone ki ladki wali awaaz pehle; mard ki awaaz kahin nahi, Jarvis bhi ladki ki awaaz)
- **Text aate hi bolna (laptop aur phone dono):** pehle Naina jawab ka **pehla poora vakya** aane ka intezaar karti thi, aur baaki hissa **poora jawab** aane par bolti thi. Ab Gemini ka text jaise-jaise aata hai, waise-waise tukdon mein bolti hai
  - Pehla tukda: vakya poora ho to wahin, warna comma par, warna **~5 shabd** aate hi aakhri poore shabd tak. Misal: Gemini ne abhi "Aaj aapka munafa 200 dollar raha aur" bheja — Naina turant "Aaj aapka munafa 200 dollar raha" bolne lagti hai, baaki aata rehta hai
  - Baad ke tukde har vakya (ya lambe comma wale hisse) ke aate hi line mein — pichhla tukda bol hi raha hota hai, isliye beech mein chuppi nahi. Jo bola ja chuka, dobara nahi
  - "1.5" ya "1,234" beech se nahi kat-te; .set file wala jawab tukdon mein nahi
  - Laptop par tukde Piper (laptop ki apni ladki ki awaaz) bolta hai
- **Phone (APK v31): phone ki apni ladki wali awaaz pehle:** pehle phone par Gemini ka likha text dobara internet par Gemini "Kore" se awaaz banwata tha (~1–3 sec extra, andaza). Ab phone mein us bhasha ki ladki wali awaaz ho to text aate hi **phone khud turant bolta hai**; Kore sirf tab jab phone mein us bhasha ki ladki ki awaaz na ho
  - Naya `AndroidBridge.hasVoice(bhasha)`: phone batata hai ladki wali awaaz hai ya nahi (sirf mard ki awaaz = "nahi")
  - Purane APK (v30 tak) par pehle jaisa (Kore pehle) — iske liye naya APK v31 chahiye
- **Mard ki awaaz kahin nahi:**
  - **Jarvis skin:** Gemini ki awaaz "Charon" (mard) thi — ab **"Aoede" (ladki)**
  - Gemini ki awaaz ab sirf ladki wali list se (Kore, Aoede, Leda, Zephyr…). Koi aur naam aaye — chahe admin galti se `GEMINI_VOICE` mein mard ki awaaz rakh de — to "Kore". Server aur browser dono jagah ye jaanch
  - Jaancha har raasta: Gemini (Live + likha jawab ki awaaz, teeno skin), laptop Piper (sirf ladki ke model), computer ki awaaz (sirf ladki wali, na ho to Kore ya sirf likha), phone (VoicePick: mard = awaaz nahi), phone ke alerts (en-IN/en-GB/en-US ladki)
- Nayi jaanch: unit v67 (26). sw unit v67 ke hisaab se
- App asset v67 (APP_VERSION 43), voicepath v3, APK v31 (yahan banaya nahi). Reporter / MQL5 mein koi badlaav nahi

## Version 66 — 2026-12-13 (Jawab ke 3 raaste, chhota saar, kam tool; laptop ki apni ladki wali awaaz (Piper); har raaste par sirf ladki ki awaaz)
- **3 raaste (router, `src/route.ts` `localKind`):** sawal aate hi tay hota hai jawab kaun dega
  - **Code (turant):** 15–20 aam sawal (aaj ka munafa/floating, khuli trades, kis EA ki kitni trade, account balance, gold ki trade…) ka jawab Naina ka apna code deta hai, Gemini nahi. Naap: **2–5 ms**. Misal: "gold mein kitni trade khuli hain" → "Gold mein 3 trade khuli hain." turant
  - **Laptop ka Ollama (data wale sawal):** jo sawal pehle se aaye data se ho, laptop ka model jawab de. **Pehle se band** (setting `n_laptop`) — naap mein ye 1.5 sec se dheema nikla (neeche), user ki haan par chalu
  - **Gemini (naye/gehre sawal):** "kyun", "samjhao", "kya karna chahiye", khabar wagairah
  - Code jawab ki kamiyan theek: EA ki salah wale sawal (".set badal doon?") ab setting ka hukm nahi samjhe jaate; "dobara batao" par laptop ko chhod kar seedha Gemini
- **Chhota saar (raw data ki jagah):** Reporter ka data seedha hidayat mein nahi, ek chhota taiyaar saar (P&L, khuli trades, har EA) — data wale sawal ki hidayat 24,231 → **19,250 akshar**, halki baat 17,934 → **17,318**
- **Kam tool, kam chakkar:** Gemini ke tool **17 → 5**, ek jawab mein tool ke chakkar **4 → 2** (har chakkar = ek aur intezaar)
- **Pehla shabd kitni der mein (ttfw):** har jawab ka "sawal se pehli awaaz tak" samay raaste ke naam ke saath (code / ollama / gemini / piper / kore / device / phone) log hota hai, lakshya 1.5 sec
- **Laptop ki apni awaaz (Piper, setting `n_piper`, pehle se chalu):** Gemini sirf likha jawab deta hai, awaaz laptop par banti hai — internet ki awaaz ka intezaar nahi. Misal: jawab ka pehla chhota tukda ("Abhi 1065 ka floating,") laptop par ~0.5–0.65 sec mein bolne lagta hai, baaki peechhe-peechhe
  - Hindi (priyamvada) aur English (amy) pehli baar khulne par apne aap download (~160 MB ek baar, phir computer se). Telugu, Malayalam, Gujarati, Kannada, Tamil settings se ek baar download
  - Settings mein saari bhashayein, **sirf ladki ki awaaz** — koi mard ki awaaz ka vikalp nahi. Jin bhashaon mein Piper ki ladki ki awaaz nahi (Punjabi, Odia, Marathi, Bangla) unke liye online Gemini ki ladki wali awaaz "Kore"
  - Client aisi bhasha mein bole jo download nahi: Naina usi bhasha mein batati hai ki settings se download ho sakti hai (10 min mein ek baar). Client kahe "tum khud kar do" ya "Tamil download karo" to Naina khud download karti hai aur usi bhasha mein batati hai ab kaun-kaun si bhasha bol sakti hai
  - Piper atke ya 4 sec mein shuru na ho to Gemini Kore / computer ki ladki wali awaaz, warna sirf likha — mard ki awaaz kabhi nahi
  - Phone (APK) par phone ki apni awaaz pehle jaisi
- **Sirf ladki ki awaaz — har raaste par:** computer ki awaaz chunne ki list aur apne aap chunna sirf ladki wali awaaz; kisi bhasha mein sirf mard ki awaaz ho to Gemini Kore ya sirf likha. **APK v30:** `VoicePick` ab mard wali awaaz ko "awaaz nahi" maanta hai (naya APK banana padega)
- **`sw.js` v66:** Piper ke bhashaon ke model alag dabbe (`naina-piper-1`) mein, naye version par mitte nahi; `/piper/*.wasm|.data` ek baar download
- Naye/badle file: `src/piper.ts`, `public/piper.js`, `public/piper/` (phonemizer + onnxruntime-web), `public/localai.js`, `tests/bench/tez_baat_laptop.mjs`
- Nayi jaanch: unit piper (35), unit v66, e2e 18_tez_baat section 6–7. Saari purani jaanch pass
- App asset v66 (APP_VERSION 42), piper.js v1, localai.js v1, APK v30 (yahan banaya nahi). Reporter / MQL5 mein koi badlaav nahi. Jarvis skin ki Gemini awaaz pehle jaisi

## Version 65 — 2026-12-12 (Baat tez — Jarvis jaisi: chhoti hidayat, halki baat ka tez model, jawab likhte-likhte dikhe aur bole; app ka code computer par; bolte bolte standby nahi; pehle awaaz, phir likha)
- **Naap (nakli Gemini, wahi data: 150 trades, 12k preset, 30k jaankari):** har sawal ke saath Gemini ko jaane wali hidayat
  - Halki baat ("namaste, ek sher sunao"): **84,016 → 17,934 akshar (79% kam)**, model gemini-3.5-flash-lite (tez), database ki trades/alerts/logs nahi padhi jaati (Cloudflare ki rows bhi kam)
  - Data ka sawal ("gold wale EA ka drawdown"): **84,016 → 24,231 (71% kam)**
  - .set / preset / niyam ka sawal: 84,016 → 69,027 (EA ki files sirf isi par)
- **Hidayat ka kram:** pehle na badalne wale niyam, phir badalta data — Gemini pichhli baat ka shuruaati hissa yaad rakh kar tez padhta hai (prefix cache)
- **Naya `src/route.ts`:** sawal mein ankh, kamai/trade/cycle/account/khabar/report/setting jaisa shabd (Hindi + Devanagari) ya client ka EA/symbol ho to data wala raasta, warna halka. EA files sirf .set/preset/input/niyam/source code ke sawal par; baaki ke liye naya tool `ea_files` (likh kar + Live dono)
- **Aaj ki trades:** chat mein 40 (pehle 150); .set wale raaste mein 150 hi
- **Jawab bahta hua (streaming):** Gemini ka jawab tukdon mein aata hai (`chat_part`), app mein bubble badhta dikhta hai ("likh rahi hai…"), awaaz mode mein pehla vaakya pehle hi bol diya jaata hai (ab phone par bhi), baaki hissa poora jawab aane par — dohraav nahi. Tool ka chakkar aaye to dikha hissa hat jaata hai
- **LAMBAI niyam:** jab tak detail na maangi ho, 2–4 vaakya
- Tez model na mile (400/404) to apne aap main model; dono fail to Workers AI (pehle jaisa). "Sochna band" har model ka alag yaad
- **Live awaaz:** Live pehle se hi pehle se khuli rehti thi (warm); ab uski shuruaati hidayat bhi halki
- **App ka code computer par (`sw.js` v65):** app ka code ek baar download, phir computer se (naya version = naya download). Awaaz/chehre ke model (~35 MB) alag dabbe mein, ek hi baar. index.html pehle internet se (naya version turant), internet na ho to computer wali copy. Data (/api, /ws, /agents, /admin) kabhi cache nahi — hamesha live. Ye Cloudflare Assets se aata hai, jo rows-read had mein ginta hi nahi
- **Bolte bolte standby (kami theek):** baat-cheet mein Naina bol rahi hoti thi aur client sun raha hota tha, phir bhi Naina standby mein chali jaati thi aur dobara "Naina" bolna padta tha. Wajah: phone (APK) mein 10 sec ki ghadi pakki thi aur Naina ke bolte waqt bhi chalti thi; Windows ke purane raaste mein bhi bolte waqt ghadi chalti thi; Live mein Gemini ki awaaz (alert / likha jawab) ke waqt bhi
  - Ab ghadi tabhi chalti hai jab **dono taraf** chup hon: Naina bol rahi ho (jawab, alert, Live, Gemini ya phone ki awaaz) ya user bol raha ho to ghadi ruki. Misal: Naina 45 sec ka jawab bole to beech mein standby nahi; bolna khatam hone ke baad 20 sec dono chup rahein tab standby
  - Pehle se **20 second** (pehle 30; phone par 10 pakka tha). Setting "Dono taraf kitni der chup rahein" se badal sakte hain (20 / 30 / 60 / 120 sec) — ab phone bhi isi setting ko maanta hai. Jin client ne pehle khud koi setting save ki hai unki saved value (aksar 30) wahi rehti hai
  - **APK v29** (naya): phone ki ghadi ka sudhaar APK mein hai. Purane APK par seedhi baat (Live) wala sudhaar page se mil jaata hai; purane raaste ke liye naya APK chahiye
- **Pehle awaaz, phir likha (Jarvis jaisa):** awaaz mode mein Naina ka jawab pehle screen par likha aa jaata tha aur awaaz baad mein; kabhi do sawal-jawab likhe aa jaate the aur awaaz tab bhi nahi. Wajah: likha turant dikhta tha jabki Gemini ki awaaz internet se shuru hone mein der leti thi; Gemini ki awaaz atak jaaye to 90 sec tak intezaar hota tha aur agle jawab line mein lag jaate the; phone par pehla vaakya pehle nahi bolti thi
  - Ab awaaz mode mein jawab ka likha **tab dikhta hai jab awaaz shuru ho** (bante-bante jawab bhi). Misal: client ne "aaj kitna munafa" poocha — Naina bolna shuru karti hai "Aaj 200 dollar…" aur usi pal likha dikhta hai, pehle nahi
  - Gemini ki awaaz **5 sec** mein shuru na ho to computer/phone ki apni awaaz turant bolti hai (1 minute tak wahi) — ab do jawab line mein nahi atakte
  - Awaaz kisi wajah se shuru hi na ho to bhi likha 6 sec mein dikh jaata hai (jawab kabhi chhupa nahi rehta)
  - **Phone (APK) par bhi** pehla vaakya pehle bolti hai, baaki baad mein; beech mein mic band rehta hai taaki Naina apni hi awaaz na sune
  - **Live** mein Naina ka likha uski awaaz ke saath aata hai, pehle nahi
  - Likh kar baat (text mode) pehle jaisi: likha turant
- Sirf test ke liye `GEMINI_BASE` (nakli Gemini) — sirf NAINA_TEST=1 par maana jaata hai
- Nayi jaanch: unit tezbaat (44), unit sw (10), unit convo (20), unit voicefirst (20), unit prompt (+9 = 45), e2e 18_tez_baat (22). Saari purani jaanch pass
- App asset v64 (APP_VERSION 41), voicepath v2, APK v29. Reporter / MQL5 mein koi badlaav nahi

## Version 64 — 2026-12-11 (Cloudflare ki roz ki "rows read" had ke andar — "Aaj ka saar" har baar database nahi padhta)
- **Kami (asli):** Cloudflare free plan mein Durable Objects roz 5,000,000 rows padh sakte hain. 6 aur 7 Dec ko had paar hui (Cloudflare ka email). Wajah naap kar mili (nakli data: 4 account, 7 din ki trades/floats/logs):
  - Windows app ka "Aaj ka saar" har **30 sec** saar maangta hai, aur har baar har account ki **poore 7 din** ki floats, trades aur logs padhi jaati thin — ek maang = **~58,000 rows**. App din bhar khuli rahe to roz ~16 crore rows tak (had se kai guna)
  - 5-min wali jaanch Naina ke so kar jaagne ke baad har baar 7 din ki trades dobara padhti thi (~8,300 rows)
- **Theek kiya (nateeja bilkul pehle jaisa — v63 se mila kar jaancha):**
  - Floats aur trades par (account, din, samay) ka index: ek account ke ek din ki lines hi padhi jaati hain, poore 7 din nahi. Floats ke purane do index (account+samay, din) hataye taaki har nayi float line par likhna (rows written) na badhe
  - "Aaj ka saar" ka trades/alerts/logs wala hissa yaad rehta hai jab tak us account mein nayi trade/alert/log line na aaye. Settings save hone, din badalne ya account hatne par sab dobara banta hai. Floats ka hisaab (pehli/aakhri line, sabse kam floating) memory mein, har nayi line par wahin jud jaata hai. Misal: app 30 sec par poochhe aur beech mein kuch naya na aaya ho to database se ~0 rows; nayi trade aayi to sirf us account ka aaj ka hissa dobara
  - Cycles ka aadhar (kal tak ki band cycles + EA ka aam) ab kv mein bhi rakha jaata hai — Naina so kar jaage to dobara nahi banta. Account hata, pichhle din ki trade der se aayi, ya magic naam / time zone badla to apne aap naya
  - Cycle ke drawdown wali query mein din ka daayra bhi (±1 din), taaki naya index kaam aaye
- **Naap (wahi nakli data):** app khulna + 1 saar: 59,666 → 14,496 rows; uske baad har saar: ~58,000 → ~4 rows (10 saar milakar 1,849). 5-min jaanch jaagne ke baad: 8,310 → 4,156. Chat ka pehla sawal: ~116,000 → ~71,000 (doosra ~1,200)
- **Deploy wale din ek baar:** naye index bante waqt purani floats + trades jitni rows ek baar likhi jaati hain (rows written, free had 100,000/din). Naina ke aam data par ye chhota hai
- Saari jaanch pass (bash tests/run.sh — unit, reporter, e2e 01–17). App asset, Reporter / APK / MQL5 mein koi badlaav nahi

## Version 63 — 2026-12-08 (Naina ki hidayat 58% chhoti — har sawal halka, Live ko purane din ka hisaab)
- **Asli naap (nakli data, 1 account, 150 din ka hisaab):** har sawal ke saath Gemini ko jaane wali hidayat **49,509 → 20,728 akshar (58% kam)**. Sabse bada bojh tha **60 din ka roz ka saar — poori hidayat ka ~65%** (32,018 akshar), jo har sawal ke saath jaata tha
  - Ab hidayat mein saar **sirf pichhle 7 din** ka. Usse purane din (hafta / mahina / koi tareekh) ka hisaab `din_saar` tool se — tool pehle se tha (v51), sirf ab hidayat se dohraav hata. Asar: har aam sawal halka (tez + kam kharch); 7 din se purane din ka sawal ek tool-chakkar leta hai
  - Live awaaz ki shuruaat (session) ki hidayat bhi utni hi chhoti (Live wahi hidayat use karti hai)
- **Live ko `din_saar` (purani kami theek):** pehle sirf likh kar baat mein tha — Live awaaz mein Naina 60 din se purana hisaab bata hi nahi sakti thi. Ab Live bhi kisi bhi purane din/hafte/mahine ka hisaab laati hai. Dono raaste ek hi `dinSaar()` se
- **Live tool bhejne ki suchi:** app mein Live ke data-tools server tak bhejne wali haath se likhi alag suchi thi (naya tool jodo aur suchi mein bhool jao = Naina tool bulaye, jawab kabhi na aaye). Ab suchi seedhe `DATA_TOOLS` se — bhoolna mumkin nahi
- **Gopniyata ka niyam ek jagah:** "kahan se / kis file se pata chala mat batao" pehle 5 jagah dohraya tha — ab sirf GOPNIYATA mein ek baar, sab par laagu (EA samajh / ghatna / diary / salah ki lines chhoti). **Koi niyam nahi hata** — har niyam ka nishaan test mein (dohraav kam = Gemini ka dhyaan na bate)
- Nayi jaanch: unit prompt (36 — har zaroori niyam bacha, saar 7 din), unit livetools (16 — app ka har Live data-tool server jaanta hai), e2e 17_dinsaar_live (7 — Live se 30–60 din purana hisaab asli numbers ke saath)
- App asset v61. Reporter / APK / MQL5 mein koi badlaav nahi

## Version 62 — 2026-12-08 (EA Card — Naina EA ko bariki se samajhti hai; file daalne ka aasaan option; "ek pal" wala turant jawab)
- **EA Card (naya `src/eacard.ts`, Naina ka apna dimaag — bina Gemini):** jo mile usi se samajh
  - Chart ki setting (Reporter) ya daali hui **.set file** — har input ka matlab EA ki aam bhasha se (lot, multiplier, doori, max trades, TP/SL, trail, BE, samay, news, spread…). Naam shabdon mein tod kar milaya jaata hai (misal: "Trend" mein "end" samay nahi, "Capacity" mein "cap" lakshya nahi)
  - **Source code** mila (Reporter ya client ne daala) to code ke comment = banane wale ka apna matlab (pakka)
  - Trades ke bartaav se **EA ki jaat**: martingale grid / grid / dono taraf (ladder-hedge) / ek trade, aur uska khatra
  - **Gadbad pakadna:** setting kya kehti hai vs EA ne asal mein kya kiya (misal: "MaxTrades = 2 hai, par ek cycle mein 14 trade tak khuli"; multiplier / doori ka farq). Kam data par ilzaam nahi
  - **Code ke usool:** code milte hi Gemini se EA ke usool ek baar (har code-version par sirf ek baar, peeche se) — andar rehte hain, client ko file/code kabhi nahi dikhta
  - Kuch kam ho to Naina khud kehti hai kaunsi file daalein ("source code ya guide daal dein to aur bariki se samjhungi")
  - Naya tool `ea_samajh` (likh kar + awaaz dono); Naina ka turant jawab (~0.2 sec): "mera EA kya karta hai", "setting ka matlab samjhao", "kuch gadbad". "Setting kya hai" pehle jaisa list deta hai
- **File daalna aasaan:** Settings mein "Apne EA ki files" — .set, .mq5/.mqh, .txt/.md. .ex5 daalne par saaf sandesh (compile ki hui file padhi nahi jaati), PDF/Word par ".txt mein save karke daalein". "File kahan daalun" poochhne par Naina khud batati hai; Naina ki app-jaankari mein bhi
- **"Ek pal, dekh rahi hoon…":** jo sawal Gemini ko jaata hai aur 1.2 sec mein jawab na aaye, us par turant ye line (awaaz mode mein boli jaati hai). Turant wale jawab par nahi. Seedhi Live baat mein Gemini khud bolta hai
- Nayi jaanch: unit eacard (21), e2e 15_eacard (16)
- App asset v58
- **Gemini atke to Naina na phanse (badi kami, live mein bhi thi):** Gemini ko bheje sawal par koi samay-seema nahi thi — Gemini atak jaaye to Naina hamesha "soch rahi hoon" mein (test mein 50+ sec, jawab hi nahi). Ab poore jawab (tool ke chakkar mila kar) ko **12 sec**; usse zyada to turant Workers AI se jawab ("Gemini ne der ki"). Awaaz wali baat ki chaabi (8 sec) aur khabrein (25 sec) par bhi had. Jaanch: unit ai (5)
- Sirf test Naina: Cloudflare logs chalu (`observability`), har Gemini jawab ka samay/chakkar log mein
- Fallback ladder se `gemini-3.6-flash-lite` hataya (API par 404 — maujood nahi)
- **Gemini ke jawab tez:** Gemini 3 bina kahe "medium" star par sochta tha — test mein har jawab 20–30 sec. Ab aam baat-cheet mein `thinkingLevel: "low"` (Google ki apni setting, kam sochna = tez jawab). Gemini ye setting na maane to apne aap bina setting dobara (jawab kabhi nahi rukta). EA code ke usool jaisa gehra kaam (peeche se, ek baar) poore sochne ke saath
- **Naina ke apne dimaag ke 2 galat milaan theek (test Naina par asli jaanch mein pakde):** "stop loss aur take profit mein kya farq hai" par aaj ka munafa bata deti thi ("profit" shabd se) — ab samajhne wale sawal (farq / matlab / kya hota / samjhao, take profit / stop loss) Gemini samjhata hai. "Grid EA ka sabse bada khatra kya hai" par "aaj kisi EA ki band trade nahi" — ab "sabse achha/bura EA" tabhi jab achha/bura/best/worst jaisa shabd ho
- **Naya sawal = naya jawab:** jawab aane se pehle naya sawal aa gaya to purana (der se aaya) jawab chhod diya jaata hai, sirf naye ka jawab; purane sawal ka "ek pal" bhi nahi. App mein naya sawal bhejte hi (likh kar ya bol kar) Naina ka chalta / line mein laga bolna ruk jaata hai
- **Baar-baar "Naina" bolna (sudhaar):** Naina ke jawab ke baad bina naam ke baat ab pehle se **30 second** (pehle 10 — aam insaan itna to chup rehta hi hai). Settings → "Naam ke bina baat kitni der": 20 sec / 30 sec / 1 min / 2 min (har device par ek jaisa).
- **■ STOP (mic ke daayein):** Naina bol rahi ho (jaise shuru ka swagat) tabhi mic button ke daayein chhota laal "■ STOP" dikhta hai — dabaate hi Naina turant chup, "Ji, boliye" kehti hai aur bina naam ke sunna shuru (Live tab, Windows ki neeche wali patti, Baat-cheet mein 🎤 ke paas)
- Naina jawab bana rahi ho tab "naam ke bina" wali ghadi nahi chalti. Phone ke purane saadhe raaste (Gemini band) mein abhi 10 sec hi — naye APK par. App asset v60. Jaanch: e2e 16_convo (4)
- **Sudhaar (sirf TEST Naina):** test Naina mein Gemini "User location is not supported" de raha tha (Naina ka dimaag/DO aisi jagah bana jahan Gemini band hai; Workers AI se jawab aa raha tha). Test mein hub ka DO ab naye naam (`eu-…`) se Europe mein banta hai (Cloudflare location hint); Registry bhi wahi naam use karta hai. Live par koi badlaav nahi. Test snapshot mein DO ka data-center (colo) bhi

## Version 61 — 2026-12-08 (Plan ke kadam 2–6 ek saath) + Reporter v34
- **2. Data khud aaye (Reporter v34):** app khuli ho aur floating had se zyada hile (balance ka 0.25% ya $2) to 15 sec mein taaza data — 5 min ka intezaar nahi. Trade/khatra pehle ki tarah turant. Baari aaye aur MT5 mein kuch na badla ho to poora data nahi, sirf chhota "sab waisa hi" sandesh — server use database mein likhe bina data ko taaza maanta hai (Cloudflare likhna bacha)
- **3. EA khud bataye:** nayi MQL5 file `mql5/NainaEvents.mqh` (+ `NainaEvents_GUIDE.md`). EA mein 3 line jodne ke baad har faisla `NainaEvent("skip", "Partial nahi chala kyunki Cross OFF tha", 49, "Cross=OFF")` se `MQL5\Files\Naina\` mein likha jaata hai; Reporter v34 file badalte hi turant bhejta hai
  - Server: ghatnayein 14 din (max 30,000), dobara aayi ghatna ek hi baar; naya tool `ea_ghatna` (text + awaaz dono mein) — "kyun" wale sawal par diary se pehle
  - Naina ka apna turant jawab (bina Gemini): "cycle 49 mein partial kyun nahi chala" -> EA ki apni wajah + us waqt ki setting (~0.1 sec). Jis cycle ki ghatna na ho uska andaza nahi
  - Naya admin tick "EA khud bataye" (h_events, default chalu)
- **4. Awaaz ka ek raasta:** naya `public/voicepath.js` — Live ya saadha raasta, faisla sirf ek jagah. Ek baat jis raaste shuru hui usi par khatam (Live beech mein toote to baaki baat saadhe raaste par, dono saath nahi). Live baat ke dauraan server ka likha jawab dobara nahi bola jaata; 8 sec mein wahi baat dobara nahi (dohri awaaz band). Alerts pehle ki tarah bole jaate hain. Upar "Awaaz" patti mein abhi ka raasta (LIVE BAAT / SAADHI AWAAZ)
- **5. Paanch mukhya cheezein pakki:** naya "abhi kya ho raha hai" saar — har account: khuli trades, floating, aaj band hisaab, broker/AutoTrading, kam margin ya stop-out paas; khatre wale account pehle; bolne mein ~10 sec. Jaanch (13_core5): trade alert 8 ms, saar 50 ms, EA kyun 52 ms, floating chetavni 6 ms, aaj ki report 5 ms — sab 1.5 sec ki had mein
- **6. Ek engine, kai roop:** naya `src/skins.ts` — Naina / Jarvis / Dukaan Sahayak. Worker setting `NAINA_SKIN` (khaali = Naina, live par kuch nahi badla). Roop badalta hai naam, awaaz, jagane ka shabd (Windows/browser), swagat, pehchaan; aam roop (Jarvis/Dukaan) mein trading ke screens/alerts/tools band. Phone APK abhi "Naina" hi sunta hai. Dukaan ke bikri/stock tools abhi nahi bane
- Nayi jaanch: Reporter (+18), unit voicepath (19), unit skins (14), e2e 11_push, 12_events, 13_core5, 14_skin_jarvis
- App asset v57
- Sudhaar (isi version mein): `reporter/version.txt` Windows EXE ki version-jaankari file hai — galti se sirf "34" likh diya tha, EXE nahi bana. Wapas sahi roop mein (34.0.0.0); build.yml mein zip ka naam v34. Nayi jaanch jo ye galti aage pakdegi

## Version 60 — 2026-12-08 (Suraksha ka jaal: jaanch + test Naina + sirf jaanchi hui cheez live) + Reporter v33
- **Saari jaanch repo mein** (`agent/tests/`): code ki banawat, chhote test (parser 33, setting doctor 7), Reporter (32, nakli MT5 se), 10 bade test asli local server par (alerts, der se trade, settings, account hatana, admin sawal, kahani/doctor/news/Tester, CSV diary, taaza data, raftaar) — lagbhag 190 jaanch. Chalao: `bash agent/tests/run.sh`
- **GitHub par har push par apne aap jaanch** (`.github/workflows/naina-check.yml`). Pass -> wahi version `naina-ready`. Fail -> laal nishaan
- **Live sirf `naina-live` branch se** (Cloudflare setting badalni hai — `TEST_NAINA_SETUP.md`); main `naina-live` par sirf `naina-ready` wala version bhejta hoon, aapke "live kar do" ke baad
- **Test Naina** (`naina-test`, wrangler env staging): alag data, alag admin; screen par laal patti "TEST NAINA"
- **Reporter v33:** tray menu "Test Naina ko bhi bhejo (chalu/band)…" — apne VPS ka data test Naina ko bhi (minute mein max ek baar, purane raaste se, live par koi asar nahi)
- Jaanch ke liye chhupe raaste (`/__t_daily`, `/__t_age`) sirf test mein (`NAINA_TEST=1`) — live mein band
- Purane 4 test naye bartaav ke hisaab se theek kiye (aaj ka hisaab band+khuli alag, taaza tool v59)
- App asset v56

## Version 59 — 2026-12-08 (Naina phir se turant — v58 ki deri hatayi)
- **Galti (v58):** data 90 sec se purana hone par Naina har sawal se pehle VPS se naya data maang kar 10 sec tak rukti thi, aur awaaz wali baat mein "aaj ka total" jaise aam sawal par bhi taaza data maangti thi (3–12 sec deri). Isse baat bahut dheemi ho gayi thi
- **Ab:** jawab kabhi nahi rukta (jaanch mein ~0.1 sec). Data purana ho to Naina sirf peeche se VPS ko "abhi bhejo" kehti hai (minute mein ek baar) — agla sawal taaza data par
- "Taaza karo" tool sirf tab jab client saaf kahe "taaza karo / refresh / hisaab galat hai"; data 30 sec tak naya ho to intezaar nahi, warna max 8 sec
- App asset v55

## Version 58 — 2026-12-07 (Naina khud taaza data maange + aaj ka hisaab saaf)
- **Naina Reporter se taaza data maangti hai:** sawal aane par data 90 second se purana ho aur VPS ka Reporter juda ho, to Naina usi pal "abhi bhejo" kehti hai aur naya data aane tak (max 10 sec) rukti hai, phir jawab
  - Naya tool "data taaza karo": client kahe "taaza karo / refresh / hisaab galat lag raha hai" -> Naina har haal mein naya data maangti hai (max ~12 sec) aur har account ka: aaj band trades se, khuli trades abhi, dono ka jod — likh kar aur seedhi baat (awaaz) dono mein
  - Reporter juda na ho (VPS band / purana Reporter) to saaf batati hai ki ye aakhri mila hua data hai
- **Aaj ka hisaab do hisson mein:** "aaj kitna munafa hua" -> "band hui trades se −1400, khuli trades abhi +2100 — dono milakar +700". Pehle sirf band trades ka (realized) "kul" bola jaata tha, jisse khuli trades plus mein hone par bhi "−1400" dikhta tha
- Naina ko pata rehta hai data kitna purana hai (3 minute se purana ho to jawab mein batati hai)
- App asset v54

## Version 57 — 2026-12-07 (EA ki apni diary — CSV, Strategy Tester se pakki jaanch) + Reporter v32
- **Reporter v32 EA ki CSV padhta hai:** MT5 ke `MQL5\Files` (aur 2 tak andar ke folder) ki .csv jo pichhle 7 din mein badli — har baar sirf nayi lines, columns ke naam (pehli line) ke saath. Pehli baar file ke aakhri ~1MB se. Adhoori aakhri line agli baar. UTF-8 aur UTF-16 dono. Ek baar mein kul ~300KB tak; bacha ho to har 10 sec mein agla hissa jab tak poora na pahunche, phir wahi 5 min wala niyam
  - App khulte hi aur MT5 terminal chalu/band hote hi turant bhejna (pehle se tha) — ab CSV ka saara bacha hissa bhi turant
- **Naina ka naya tool (EA ki diary):** "cycle 49 mein partial kyun nahi chala", "10:25 wali trade kisne kaati", "kab kya ON tha" — Naina diary mein cycle number / shabd se khojti hai, columns ke naam se matlab samajhti hai aur wajah jod kar batati hai
  - Misal: "10:25 aur 10:44 wali Buy 30 Chakki ne kaati — tab Partial ON tha par Cross aur Solo OFF the, isliye Partial ko mauqa nahi mila"
  - Number poora milta hai (49 likhne par 149 nahi aata)
  - Ye kaam Gemini wala dimaag karta hai (bina Gemini ke diary samajhna abhi nahi)
- **Strategy Tester — salah ki pakki jaanch:** jab Naina koi setting badlaav ki salah banati hai, server Reporter ko jaanch ka kaam bhejta hai. Reporter VPS par ek ALAG MT5 copy (portable) mein pichhle 90 din par maujooda aur nayi setting dono chalata hai, MT5 ki report padh kar nateeja (munafa, sabse bada girna %, trades) wapas bhejta hai
  - Nayi setting mein sabse bada girna (equity drawdown %) kam nikla -> Naina salah ke saath batati hai: "pakki jaanch mein bhi: girna 85% se 22%, munafa 5000 se 1800"
  - Kam nahi nikla -> salah radd: "andaze mein jo achha laga, wo pakki jaanch mein behtar nahi nikla"
  - Jaanch chal rahi ho to Naina yahi kehti hai. Ek salah ki jaanch hafte mein ek baar; ek baar mein ek hi jaanch; 45 minute se zyada chale to roki jaati hai
  - **Live MT5 kabhi nahi chhoota:** Reporter live wala folder Tester ke liye mana kar deta hai. EA ki .ex5 sirf copy hoti hai (live se padh kar alag copy mein)
  - Reporter tray menu: "Strategy Tester ka alag MT5…" — folder chuno (us MT5 ko ek baar /portable se khol kar broker mein login karna hota hai)
- **Server:** ek bhejne ki lines ek hi row mein (Cloudflare ki likhne ki had bachat); 7 din / 3000 tukde tak
- **Gopniyata:** diary app ya admin mein kahin nahi dikhti; Naina "diary / CSV / file" ka zikr nahi karti
- **Admin:** naya tick "EA ki apni diary (CSV) padhna" (apne aap chalu)
- App asset v53

## Version 56 — 2026-12-07 (Account ki kahani, Setting doctor, News ka itihaas) + Reporter v31
- **Account ki poori kahani (judte hi purana hisaab):** Reporter v31 account judte hi MT5 ki poori history ek baar bhejta hai
  - Naina batati hai: pehla deposit kab/kitna, kul deposit/nikasi, kitne din trade nahi hui (3+ din ke khaali daur), sabse neeche kab gaya, kab se munafe mein aana shuru hua, mahine-wise munafa
  - Kisi bhi tareekh se tareekh ka hisaab (jaise 1 Jan se 2 Feb) — purane din ab report ki din-list mein bhi
  - Sirf un dinon ka jo Naina ke judne se pehle ke hain (Naina ka apna bana saar nahi chhedta). Judne ke baad aaye deposit/withdraw bhi yaad rehte hain
- **Setting doctor:** "2258 ki setting kya hai" -> setting batati hai (sirf usi client ko)
  - "setting kaise behtar karein" -> Naina pehle 3 jaanch karti hai (setting ka matlab pakka, bura waqt dekha, data ke dono hisson mein ek jaisa). Teeno poori hon tabhi salah; warna: "Abhi main ye setting chalti hui dekh rahi hoon…"
  - Salah purane bhav par andaza: kai vikalp (step 25%/50%/dugna, lot ka guna kam, dono) — sabse buri floating, gehraai, munafa
  - Salah chunne ka niyam: (1) maujooda setting par floating balance ke 80% se zyada jaati to pehle account bachao — bachne wale vikalpon mein sabse zyada munafa; (2) warna floating kam se kam 15% kam, munafa 25% se zyada na ghate, aur fayda data ke dono hisson mein dikhe
  - **Bachne ki doori:** EA aage jo trades kholega unhe milakar account stop-out tak kitne points jhel sakta hai ("kitna jhel sakta hai")
  - **Pehle/baad ka saboot:** setting badli to Naina yaad rakhti hai — kya badla, kab, aur badlaav se pehle vs baad (cycles, gehraai, munafa, sabse buri floating)
  - Strategy Tester se jaanch: abhi nahi (manzoori baaki)
- **News ka itihaas:** MT5 ke apne calendar se (naya MQL5 script NainaNewsData, admin panel mein file daalo — saare clients ke liye)
  - "NFP par gold kitna hilta hai" -> 30 min mein aam/10 mein 8 baar/10 mein 9 baar/sabse zyada; aankda andaze se upar/neeche aane par pehle kidhar gaya
  - News se 1 ghanta pehle wale alert mein: pichhle saalon ki aam halchal + jis account ki stop-out tak doori usse kam ho uski chetavni
  - Aankda aate hi: "pichhli N baar jab andaze se upar aaya, gold X baar neeche…" (pakka nahi)
  - Naina apna hisaab khud jaanchti hai: har news ke baad dekha ki halchal batayi seema ke andar rahi ya nahi
- **Reporter v31:** poori history (ek baar), 150 din ki trades + 150 din ka M15 bhav (har hafte), chart par lage EA ki files (code/SSD/docs — sirf MT5 folder ke andar, sirf badalne par). Ye alag raaste se jaata hai; na jaaye to roz ka live data nahi rukta (ghante baad phir koshish)
- **Gopniyata:** "kaise pata chala / folder padhti ho" -> "Ye hamari agency ka apna tareeqa hai." EA ka code/document kabhi dikhaya ya sunaya nahi jaata; setting sirf apne client ko; kisi aur client ka zikr nahi
- **T&C version 2:** ek gol-mol line ("trading data and related information from your MT5 terminal") — dobara "I Agree" nahi maanga jaata
- **Admin panel:** naye tick — Setting doctor, Account ki kahani, News ka itihaas (naye feature apne aap chalu); "News ka itihaas" file daalne ka dabba
- **Sudhaar (v55 ki galti):** "Sab saaf karo" ke usi second mein poochha gaya naya sawal bhi chhup jaata tha — ab nahi
- App asset v52, admin asset v46

## Version 55 — 2026-12-07 (Admin panel: seekhne wale sawal hatana)
- **Admin panel → "Seekhne ke liye sawal" mein hatane ke 3 tareeke:**
  - **Har sawal ke saath 🗑 icon:** ek sawal hatao (poochh kar). Wahi sawal kai clients ne ya kai baar poochha ho to sab jagah se hat-ta hai
  - **Bulk:** har sawal ke aage chunne ka dabba + "Sab chuno" (jo chhanni lagi hai usi ke sawal) -> "Chune hue hatao (n)"
  - **Sab saaf karo:** chune hue client ke (ya "Saare clients" par sabke) ab tak ke saare sawal; iske baad sirf naye sawal dikhte hain
- Hatana sirf admin ki is list se hai — **client ke app ki baat-cheet nahi mitti** (chat jaisi thi waisi). Hataye sawal wapas nahi aate; ginti (Kul sawal) bhi unke bina
- Ye raasta sirf admin login se chalta hai (client ka token mana)
- Admin asset v45

## Version 54 — 2026-12-07 (Settings ki har cheez bolkar)
- **Ab Settings ki har cheez Naina se bolkar badal sakte hain** (v52 wali ke upar ye nayi jodi). Har badlaav par Naina batati hai kya badla aur asar kya hoga
  - **Settings poochhna (kuch nahi badalta):** "meri settings kya hain", "kaun se alert chalu hain", "floating ki had kitni hai" -> Naina sab ya wahi hissa bata deti hai
  - **Ek account ki alag had hatana:** "1004 ki alag had hata do" -> us account par sab wali had lagti hai
  - **Naam hatana:** "account 1004 ka naam hatao", "magic 778101 ka naam hata do"
  - **Log ke khaas shabd:** "NEW CYCLE shabd jodo" / "khaas shabd STOP hatao" (ab bina Gemini bhi)
  - **Error dobara kab bataye:** "ek hi error 5 minute mein ek baar batao"; **ek saath kitni trade = ek alert:** "ek saath 5 trade par ek alert do" (ab bina Gemini bhi)
  - **Alert ki awaaz (sirf is device par):** "alert ki awaaz badlo" -> agli awaaz, naam screen par; "apne aap wali awaaz karo" -> pehle jaisi. Jis device par chunne ko doosri awaaz nahi (Android), Naina saaf bata deti hai — jhootha "ho gaya" nahi
  - **Mic se sunna (sirf is device par):** "mic band karo" / "mat suno" -> jawab poora bolkar 2-3 sec mein mic band; wapas chalu karne ke liye mic button ya likh kar "sunna chalu karo"
  - **Awaaz-pehchaan list se kisi ko hatana:** "Rahul ki awaaz bhool jao" — sirf malik hata sakte hain; akele malik ko bolkar nahi hataati (button se, jaise pehle confirm ke saath); hatate hi sab devices se hat-ta hai
- **Bolkar nahi:** Strategy ki file daalna, Logout, Gemini / Auto-voice chalu-band (ye plan ki suvidha hai, admin ke haath mein)
- App asset v51

## Version 53 — 2026-12-07 (VPS par account joda/hataya -> app mein turant) + Reporter v30
- **Account hatana/jodna turant app tak:** Reporter v30 har bhejne mein batata hai "is login mein kaun-kaun se account chune hain" (bound list). Jo account list mein nahi, server use app (phone + Windows) se turant hata deta hai; joda to turant dikhta hai
  - Misal: VPS par 4 account the, Reporter ke "Accounts" se 1004 hataya, Save dabaya -> usi pal Reporter server ko bhejta hai -> app mein 1004 gayab
  - Save dabate hi bhejna (5 min intezaar nahi)
  - Login hi hata diya, ya login ke saare account hata diye -> server ko ek baar khaali list jaati hai, us Naina login se saare account hat-te hain
  - **Nahi hatta:** MT5 band ho par account Reporter ki list mein ho (sirf "band" dikhega); purana Reporter (v29 ya pehle) list nahi bhejta to kuch nahi hatta; doosre VPS ka account nahi chhua jaata (sirf usi Reporter ke)
  - **Purani report:** pichhle dinon ki report mein hataye gaye account ka hisaab "(hataya gaya)" naam se rehta hai; uski kachi trades 7 din mein apne aap mitengi
  - Hataye account ki EA nigrani bhi band
- **Sudhaar (v51 se aayi galti):** EA nigrani mein "kitne minute chala/ruka" ki ginti — jaanch ab har 5 min hoti hai par har baar 1 minute gina ja raha tha (5 guna kam). Ab beete minute gine jaate hain
- Reporter v30 (version.txt, build naam Naina_Reporter_v30.zip); app asset v50

## Version 52 — 2026-12-07 (awaaz atakna kam, raftaar dheemi, bolkar settings badlo) + APK v28
- **Awaaz atakna kam (jitter buffer):** Gemini ki awaaz internet se tukdon mein aati hai; koi tukda der se aaye to awaaz atak kar phir jaldi-jaldi lagti thi. Ab jawab shuru karne se pehle ~0.45 sec awaaz jama, beech mein khatam hone lage to ~0.3 sec phir jama (0.7 sec se zyada intezaar nahi). Seedhi baat (Live) aur Gemini-awaaz dono mein. "Chup karo" par jama awaaz bhi hat-ti hai
  - Nakli test: jhatkedar internet par atkaav 7 -> 3, Gemini dheere banaye to 14 -> 0. Keemat: bolna ~0.45 sec der se shuru
- **Bolne ki raftaar — client ki apni setting (voiceRate), har device par ek jaisi:** shuru mein pehle se dheemi (0.85, "aaram se"). Seedhi baat mein Naina ko raftaar batai jaati hai, Gemini-awaaz bhi usi raftaar se, phone/computer ki awaaz bhi (Android: APK v28)
  - Settings mein slider ab server par save (pehle sirf us device par)
- **Naina bolkar settings badalti hai** — aur batati hai **kya badla, pehle kya tha, ab kya, aur ASAR kya hoga:**
  - Misal: "floating ki had 300 kar do" -> "Ho gaya: floating ki had −200 se −300 ki. Asar: ab floating −300 se neeche jaaye tab alert aayega."
  - Kya-kya: har alert chalu/band (trade lagi, kati/partial, cycle, error, floating, MT5/data ruka, khaas shabd, stop-out, news khatra, EA anokha, settings farq, sehat), "saare alert", floating ki had (sab ki ya ek account ki), data ruka / log khamosh ka samay, error dobara batane ka samay, ek saath kitni trade par ek alert, raftaar (dheere/tez/normal), account ka naam, EA (magic) ka naam, log ke khaas shabd jodna/hatana, Meeting mode (sirf us device par), awaaz-lock
  - Aam hukm bina Gemini ke (Naina ka apna dimaag); baaki Gemini ke tool se — text, purani awaaz aur seedhi baat (Live) teeno mein
  - Suraksha: sawal se setting nahi badalti ("floating ki had kitni hai?" -> had batati hai); plan mein band suvidha nahi badalti; awaaz-lock sirf malik badal sakte hain; "saare alert band" par khatre ki chetavni; pehle se waisa ho to "kuch nahi badla"
- **Naya: "Cycle band hone par" alert ka apna tick** (Settings mein) — client chalu/band kar sake
- Settings se "kachcha data kitne din" aur "database MB" hataye — v51 se inka asar nahi (data hamesha 7 din)
- APK v28: setRate (chat + alert ki awaaz client ki raftaar se). Reporter waise hi (v29)
- Badla: server (settingcmd.ts naya, settingChange, setting_badlo tool, Live raftaar, VERSION 52), app.js (jitter buffer, raftaar, setting tool, Meeting mode; asset v49), index.html, Android (Prefs/MainActivity/AlertService, v28), CI (Naina_v28.apk)

## Version 51 — 2026-12-07 (Cloudflare kharch ~99% kam, turant alert, report din mein ek baar) + Reporter v29
**Kyun:** Free plan ki "rows read" (50 lakh roz) ek hi client mein dopahar tak khatam ho rahi thi. Wajah mili: har 15 min poore database ka scan (din ke saar ke liye), Reporter ka har 5 sec likhna, spread/bhav har minute, aur ek bug.
- **Reporter v29 — server se khuli line (WebSocket):**
  - Har 2 sec MT5 ko **computer par hi** jaanchta hai (Cloudflare ka kharch nahi). Trade lagi / kati / partial, MT5 band-chalu, broker judaav, AutoTrading, margin ki seedhi neeche (1000/500/300/200/150/120/100/80/60/50%), floating had paar, floating balance ka har 5% aur gehra, log mein error / khaas shabd, log khamosh — **usi pal** bhejta hai
  - **App khulte hi** server Reporter ko "abhi bhejo" bolta hai — screen turant taaza; **app khuli ho to har 5 min**; **app band ho to chup** (sirf upar wale pal)
  - Har 2 sec ka **sabse kam floating** yaad rakh kar saath bhejta hai — cycle ka drawdown sahi
  - Line na jude (firewall) to purana HTTP tareeqa, har 5 min (alert phir bhi turant)
  - Reporter / computer band = line kati -> server ko pata ("no data" alert); purane 5-sec wale "data ruka" aur "log khamosh" ke jaanch v29 par nahi (galat alert na aaye)
- **Naye alert:** **partial close** ("0.1 of 0.2 still open") aur **cycle band** ("PPLE XAUUSD cycle closed — 7 steps, 1h 20m, biggest lot 0.2, plus 12.40 dollars") — admin mein naya tick "Cycle band hui"
- **Din ka saar (report) din mein EK baar** — din badalne ke baad, jab poora data aa chuka ho. Der se aayi trade (computer band tha) -> us din ka saar apne aap dobara
- **Saar ab pair-wise:** har pair ka trade, buy/sell, jeet/haar, munafa, sabse badi jeet/haar, lot, EA. Poore din ki jeet/haar bhi
- **Kachcha data sirf 7 din** (trades, floating, log, alerts) + ginti ki had (trades 20,000, log 20,000, alerts 2,000). **Saar hamesha rehta hai.** Deploy ke baad pehli baar: jitne din ki trades hain sabka saar naye pair-wise tareeqe se dobara, PHIR safai (report mein kami nahi)
- **Naina purane din ke sawal saar se:** "pichhle mahine ka profit", "kal GBPUSD", "pichhle 2 din", "kal sabse achha EA" — saar wale din saar se, aaj trades se, dono jodkar. Data hi na ho to saaf "itna purana hisaab nahi" (0 nahi bolti). Gemini ke liye naya tool "din_saar"
- **Padhna kam:** purane din ki cycles + EA ka aam din mein ek baar (badalta nahi), aaj ka chhota hissa sirf nayi trade par; trades par samay / position / EA ke index
- **Likhna kam:** account ki halat memory mein (database 1 min mein ek baar ya bade badlaav par); log mein sirf error/khaas shabd wali lines; spread aur broker ki nigrani band (MT5 khud dikhata hai — "Broker ki nigrani" report hata di); bhav sirf badi news ke aas-paas
- **Server ke timer kam:** har 5 min (data ruka / EA nigrani), har 5 min (aankde), har 15 min (khabar), har ghante (saar); purane timer apne aap hatte hain
- **Bug theek:** purani trades hatane wali line `id` column dhundhti thi (hai hi nahi) — error se baaki safai (bhav, spread) kabhi nahi chalti thi
- EA ka "anokha bartaav" ab pichhle 7 din ke aam se (pehle 30)
- **Andaza (ek client, roz):** requests ~17,300 -> ~50 · likhna ~1.6 lakh -> ~200 · padhna ~1.2 crore -> ~10,000. Free plan mein ~200 client tak (asli number deploy ke agle din Cloudflare par dekhna)
- Jaanch: local server par poore test (line, alert, partial/cycle, saar, Naina ke jawab, purane Reporter, timer upgrade, 20 din purane data ka saar), Reporter ki 2-sec jaanch nakli MT5 se
- Badla: server (VERSION 51, KEEP_DAYS, /rws, acceptIngest, cycleData, dailyCheck, cleanup, rangeStats, din_saar), registry (a_cycle, r_broker band), insights (7 din), wrangler (/rws), Reporter v29 (HubLine, probe, loop; websocket-client), CI (Reporter_v29). App/APK waise hi

## Version 50 — 2026-12-07 (Niyam aur Shartein — sehmati ke bina app aage nahi)
- **Naya:** phone aur Windows app mein **login ke baad "Terms & Conditions" ki screen** — sehmati ke bina app aage nahi
  - Pehle **neeche tak padhna** padta hai, tab tick ("Maine padh li hain aur sehmat hoon") lagta hai, tab "Main sehmat hoon — aage badhein" button chalu hota hai
  - "Sehmat nahi" dabaya to app wahin rukti hai ("sehmat hue bina app istemaal nahi ho sakti")
  - Niyam load na hon (internet nahi) to bina padhe aage nahi — "Phir koshish karein" button
- **Ek account = ek baar:** ek jagah (phone ya Windows) "I Agree" kiya to server yaad rakhta hai — doosre device par, naye phone par, app dobara install karne par **dobara nahi poochhti**. Niyam badlein tab bhi nahi (naya matter Settings ke link par; T&C mein likha hai ki app istemaal karte rehna = naye niyam maanna)
  - Sehmati server par save na ho sake (internet nahi) to app aage nahi badhti — "try again"
  - Usi device par doosre account se login ho to us account se alag poochhti hai
- **Saboot:** sehmati server par record (kis version par, kab, phone/windows) — client ke hub mein "terms_log"; naya rasta /api/terms (login token se)
- Settings mein "Niyam aur Shartein padhiye" link + kab sehmati di thi; poore niyam /terms.html par bhi khulte hain
- **Poori T&C screen English mein** (matter, tick, buttons "I Agree — Continue" / "I Do Not Agree", Settings ka link)
- Niyam ka matter (draft, Version 1, English): app kya hai, sirf padhti hai (trade nahi karti), financial advice nahi, jawab/alert ki guarantee nahi, kaun sa data aur kyun (photo save nahi), mic/camera, user ki zimmedari, nuksaan ki zimmedari ki seema, seva badal sakti hai, niyam badalna. Koi company/agency ka naam nahi
- Badla: public/terms.html (naya), index.html (screen + link, asset v48), app.css, app.js (ek-baar sehmati gate), server (terms_ok record, VERSION 50). Reporter/APK waise hi (APK app ko server se hi kholta hai, isliye screen naye APK ke bina bhi aayegi)

## Version 49 — 2026-12-07 (Naina khud hafta/mahina/tareekh samjhe + "Gemini istemaal" option)
- **Naya: Naina din-daayra khud samajhti hai** (bina Gemini). Misal (aaj 7 Dec, Somvaar):
  - "is hafte" → Somvaar se aaj tak · "pichhle hafte" → 30 Nov – 6 Dec
  - "is mahine" → 1 Dec se aaj · "pichhle mahine" → 1 – 30 Nov
  - "5 December" / "December 5" / "5 tareekh" → wahi din (aage ki tareekh ho to pichhle mahine/saal ki)
  - "pichhle 3 din" / "pichhle 2 hafte" / "pichhle 2 mahine", "is saal"; Hindi lipi mein bhi (इस हफ्ते, पिछले महीने)
  - Profit, trade ginti, sabse achha/bura EA — sab in daayron ke saath, pair/EA filter ke saath bhi ("pichhle hafte GBPUSD ka profit")
  - Jawab mein daayra bolti hai: "Pichhle hafte (30 Nov – 6 Dec) kul P&L: ..."
  - Data sirf pichhle 45 din ka rehta hai — usse purana poochha to saaf bata deti hai (andaaza nahi)
  - Na samajh aaye ("1 se 5 December tak") to pehle jaisa Gemini (ya Gemini band ho to mana)
- **Naya option (admin): "Gemini istemaal"** (n_gemini) — **default chalu** (sab pehle jaisa). Kisi client par **band** karo to uska **koi bhi kaam Gemini tak nahi jaata:**
  - Sawal: sirf Naina ka apna dimaag. Samajh na aaye to: "Ye sawal main abhi nahi samajh paayi — aap profit, trades, floating, balance, khuli trades ya account ka haal poochh sakte hain..."
  - Awaaz: apne aap Whisper → Naina → phone ki awaaz (Gemini Live/Gemini awaaz nahi); awaaz-lock aur pehchaan chalti rahti hai
  - Band ho jaate hain: khule sawal, .set file banana/jaanch, strategy files par sawal, khabar dhundhna, breaking-news chhaanta, AI wala subah ka saar (data wala saar milta hai), Gemini Live
  - Chalte rahte hain: data ke sawal (upar ke saare daayron ke saath), seekhi baatein, store ki khabrein, alerts, margin chetavni, news alert, pehchaan
- **Naya: "Yaad rakhna" ab Naina khud** (pehle Gemini samajhta tha) — Gemini chalu ho ya band, dono mein chalta hai, aur Gemini ka ek call bachta hai:
  - "yaad rakhna kal subah 10 baje broker ko call karna hai" / "note kar lo: ..." / "... yaad rakhna" / "याद रखना ..." → asli baat nikaal kar save ("Theek hai, yaad rakh liya: ...")
  - "maine kya yaad rakhne ko kaha tha" / "meri baatein batao" / "notes sunao" / "yaad dilao" → saved baatein sunati hai
  - "baatein bhula do" / "notes hata do" → mita deti hai ("seekhi baatein bhula do" alag — woh seekhe jawab mitata hai)
  - Awaaz se pehchaana mehmaan bole to "<naam> ne kaha: ..." ke saath; 1 hafte baad apne aap mitti hain (pehle jaisa). Admin ka "n_notes" tick hata ho to band
- Sudhaar: "abhi tak kitni trade hui" ko galti se "abhi khuli trades" samajh leti — ab ise aaj ki ginti maanti hai
- Sudhaar: Hindi lipi ke shabd (maatra wale, jaise सोना, परसों) ab Naina ke dimaag mein sahi pakde jaate hain
- Badla: server (dates.ts naya, localAnswer daayra, notesLocal, gemOn/autoOn, VERSION 49), registry (n_gemini), app.js (Gemini band ho tab bhi awaaz-lock; asset v47). Reporter/APK waise hi

## Version 48 — 2026-12-07 (Stage 2: awaaz bhi Naina ke apne dimaag se)
- **Naya option (admin): "Auto voice"** (n_autovoice) — **default BAND**, sirf jis client par tick lagao. Chalu ho to awaaz ka poora raasta Naina ka apna: **Whisper (Cloudflare) se sunna → Naina ka dimaag (local jawab) → zaroorat ho tabhi Gemini-text → phone ki apni awaaz se bolna**. Gemini Live aur Gemini ki awaaz (TTS) is client par nahi lagte — RPD/kharch kaafi kam
  - Misal: client bola "Naina, aaj ka profit" → Naina khud ginti karke phone ki awaaz mein bolti hai; Gemini ko call hi nahi
  - Farq: awaaz phone ki (Live jaisi natural nahi). Band rakho to sab pehle jaisa (Gemini Live)
- **Sunne ki galti sudhaar (vocab snap)** — Auto mode (n_auto) ke saath, awaaz wale sawal par:
  - Whisper ko pehle se client ke **apne pair + EA naam** bataye jaate hain (sunne mein galti kam)
  - Galat suna shabd client ke apne pair par sudhrta hai: "GBP UST" / "g b p u s d" → GBPUSD; "gold/sona" → XAUUSD; "silver/chandi" → XAGUSD (sirf jo pair client trade karta hai)
  - EUR↔GBP ulat-pulat: client sirf GBPUSD trade karta ho aur suna "EURUSD" → GBPUSD maana jaata hai
  - Kuch sudhra ho to jawab ke shuru mein **"Maine GBPUSD samjha."** — galat ho to client turant dobara bol sake (rukta nahi)
- **Naina ka dimaag — naye local sawal (bina Gemini):**
  - Din/pair/EA ke saath: "kal ka profit", "GBPUSD ka aaj profit", "PPLE ki kal kitni trade", "kal sabse achha EA"
  - "Abhi kitni trade khuli hain" (pair ke saath bhi), "balance / equity batao"
  - Hafta/mahina/tareekh wale sawal jaan-boojhkar Gemini (tool) par — wahan sahi daayra
  - **Sudhaar:** pehle "kal ka profit" poochhne par bhi aaj ka bata deti thi — ab sahi din
- **Pehchaan Auto voice mein bhi:** har baat se awaaz pehchaan (Awaaz se pehchaan) + chehra (camera) — **awaaz-lock** pehle jaisa (anjaan/bina ijazat awaaz par chup). Naina ko pata hota hai kaun bol raha hai (naam se baat); mehmaan ne "yaad rakhna" kaha to "<naam> ne kaha: ..." ke saath note
- Badla: server (vocab.ts naya, voice() mein Whisper hint + snap + who, localAnswer filters/intents, VERSION 48), registry (n_autovoice + DEFAULT_OFF), app.js (Fon, liveAvailable gate, speak gate, autoVoiceWho/sendVoice; asset v46). Reporter/APK waise hi

## Version 47 — 2026-12-07 (Naina Gemini se seekhti hai — khud smart hoti jaati hai)
- **Naya:** jab koi sawal Gemini ko jaata hai aur uska jawab **sthir** hota hai (koi number/date/"aaj" nahi — jaise "cycle kya hai", "ye EA kaise kaam karta hai", app ki madad), Naina us **sawal→jawab ko seekh leti hai**. Agli baar **milta-julta sawal** aaye to **khud jawab** deti hai, Gemini nahi
- Jaise-jaise log poochhte jaate hain, Naina **zyada sawal khud** sambhalti hai — Gemini (RPD/kharch) ghatta jaata hai
- **Safety:** badalne wale jawab (profit/trade/status/news — jinme number/date ho) **kabhi yaad nahi** hote (woh hamesha fresh, pehle se local). Match **pakka** hone par hi khud jawab (warna Gemini). 30 din baad seekhi baat apne aap hat jaati. "**seekhi baatein bhula do**" kaho to turant clear
- Auto mode ke saath chalta hai (band ho to ye bhi band)
- Badla: server (learnMaybe/learnedFind + chat path wiring, VERSION 47). App/Reporter/APK waise hi

## Version 46 — 2026-12-07 (Naina ka apna dimaag — Auto mode, Stage 1)
- **Naya:** "Auto mode" (n_auto, default chalu) — Naina **aam sawal ka jawab khud, bina Gemini** deti hai (fast, free, pakka). Gemini sirf tab jab sawal samajh na aaye ya khuli baat ho (apne aap fallback)
- **Abhi ye sawal local (bina Gemini):** aaj ka profit/P&L, aaj kitni trade, floating, account status/sehat (margin), sabse achha/bura EA (aaj), taaza khabrein (store se). Baaki sab pehle jaisa Gemini se
- Sab jawab **ganit/data se** (dataQuery, account view) — andaaza nahi; koi dikkat ho to chup se Gemini par chala jaata hai (safe)
- Admin se per-client **band** kar sakte ho (Auto mode tick hatao)
- **Ye Stage 1 (text chat).** Aage: Stage 2 — voice ko device STT se isi "dimaag" par laana (bina Gemini sunna); Stage 3 — Whisper (behtar sunai), aur intents/templates/memory badhaana
- Badla: server (localAnswer router + deterministic jawab, chat path mein Gemini se pehle, VERSION 46), registry (n_auto feature). App/Reporter/APK waise hi

## Version 45 — 2026-12-07 (Saari news — ek baar laakar, har baar nayi)
- **Naya option:** admin mein "Saari news (economics, GDP, Indian business)" tick. On karo to client Naina se aam news par baat kar sakta hai — economics, GDP, Indian business
- **Kaam ka tareeqa (kharcha bachane):** Naina din mein **ek baar** saari news laakar apne store (KV) mein rakh leti hai; phir client jab bhi poochhe ("news batao / aur sunao / kya chal raha hai") to **har baar nayi** khabar nikaalti hai (pointer aage badhta hai) — baar-baar fetch/AI nahi, isliye read/kharch bachta hai
- Text aur voice dono mein: naya tool khabar_sunao; jo store se aaye wahi sunati hai, apne se khabar nahi banati
- Yeh **alag** hai trading wali high-impact risk-news se (woh pehle jaisa apne aap aata hai, aur woh filter default on hai — admin se per-client band/chaloo)
- Badla: registry (k_allnews feature), server (allNewsPool/allNewsNext store+rotate, tool, ws handler, prompt, VERSION 45), app.js (voice tool + ws round-trip), app asset v45

## Version 44 — 2026-12-07 (Har client ki apni Gemini API key)
- **Naya:** admin mein client banate/badalte waqt ek khaana — **"Gemini API key"**. Owner us client ki key (aistudio.google.com/apikey se banayi) daal de; us client ki Naina (text + voice dono) **usi key se** chalegi
- Faida: har client ki **apni free quota** (uske apne Google account ki) — ek ki limit bhare to baaki par asar nahi; AI ka kharcha/limit per-client baant jaata hai
- Khaali chhodo to purane jaisa **owner ki default key** (GEMINI_API_KEY) chalegi — kuch toota nahi
- Key server par surakshit (hub ke plan ke saath), kabhi client ko nahi dikhti; text chat, voice (Live token), news — sab is key par
- Badla: registry (clients mein gkey + sync), server (plan gkey, askAi/liveToken/geminiJson us key par, VERSION 44), admin UI (create+edit mein key field, admin.js v44). App/Reporter/APK waise hi

## Version 43 — 2026-12-07 (Pair/awaaz accuracy + baatein yaad rakhna + news behtar)
- **Pair ki galti theek:** Naina ab pair/symbol ka naam hamesha data se hu-ba-hu bolegi — GBPUSD ko kabhi EURUSD nahi kahegi. Jo pair data mein na ho uske baare mein poochho to saaf kahegi "us pair par trade nahi", galat pair nahi banayegi
- **Awaaz pehchaan sakht:** thresholds badhaye (pehle 0.5 par alag insaan bhi "match" ho jaata tha — yahi galti). Ab zyada milti awaaz par hi pakka; aur agar camera ne abhi kisi aur ko pehchaana ho to **chehre ko maanti hai** (awaaz se zyada pakka). Shak ho to guess ki jagah naam poochhti hai
- **Baatein yaad rakhna (nayi — "Baatein yaad rakhna" tick, default on):** koi kahe "yeh yaad rakhna" to Naina yaad rakh leti hai — **har insaan ki apni** (awaaz/chehre ki pehchaan se judi; text chat mein owner ki). Sirf jab wahi insaan khud poochhe tabhi uski baatein sunati hai, **kisi aur ko nahi**. Recall par camera se pakka karti hai saamne wahi hai. Yaad dilane par poochhti hai "rakhun ya hata doon". **1 hafte baad apne aap mit** jaati hain. Anjaan ho to pehle naam poochhti hai
- **News behtar:** ab **sirf high-impact** news, aur **sirf client ke pairs** ki. Poore hafte ka data **din mein ek baar** store (baar-baar nahi padhti). Badi news se **1 ghanta pehle** alert (pehle 35 min). "Aaj / is hafte kaun si news" poochho to store se bata degi
- Badla: server (prompt pair+notes niyam, owner notes, news filter+cache, VERSION 43), app.js (voice thresholds, chehra-jeet, voice notes + recall camera trigger), registry (n_notes feature), app asset v43. Reporter/APK waise hi

## Version 42 — 2026-12-06 (Reporter: ek login mein ek ya kai account, number daal kar jodo)
- **Badlaav (v41 par):** ab ek login mein **ek ya kai account** jod sakte ho — account ka **login number daal kar** (search karke) jodo, ya machine par mile account mein se ek-click. Jaise kisi ek aadmi ke paas 534675 aur 4578433 dono — uski ek hi Naina mein dono
- **Khud se koi account nahi judega** — sirf jo tum jodo wahi us login/Naina mein dikhenge (pehle ka "saare utha lo" wala vyavhaar poori tarah khatam)
- Reporter "Accounts" khidki: **Naya login jodo** (id/password), **Account badlo** (mojooda login mein account add/hataao — dobara login nahi), **Login hatao**
- Status mein saaf: kitne login chal rahe, kitne account band (chune par bhi VPS par abhi nahi chalu), kitne login mein account chuna nahi
- Purana v41 single-account aur usse bhi purana login apne aap nayi list mein — kuch toota nahi
- Badla: Reporter (naina_reporter.py) + version.txt, Reporter v27 → v28. Product version 42. App/APK waisa hi

## Version 41 — 2026-12-06 (Reporter: ek login = ek account; ek VPS par kai aadmi)
- **Dikkat:** Reporter us computer ke **saare** MT5 account ek hi Naina (ek login) mein daal deta tha. Jisko account diya woh baaki sab account bhi dekh leta tha
- **Hal:** ab Reporter mein ek **"Accounts" khidki** — har login (id/password) ke saamne **ek chuna hua account**. Us aadmi ki Naina mein sirf wahi ek account dikhega
- **Ek VPS, kai aadmi:** ek hi Reporter mein kai login jod sakte ho — har account alag aadmi ko. Misal: account 12345 → Rahul ka login; 67890 → Amit ka login; har aadmi apni Naina mein sirf apna account
- Login karte hi Reporter machine par chalu account dikhata hai → ek tick karo (ya login number khud daalo). Account na chuna ho to purana vyavhaar (us login ko saare)
- Har login ka data alag se uske hub ko jaata hai; ek ka account band ho to baaki par asar nahi; MT5 padhne mein do kaam takraye nahi (lock)
- Purana single-login setup apne aap nayi list mein badal jaata hai — kuch toota nahi
- Badla: Reporter (naina_reporter.py) + version.txt, Reporter v26 → v27. Server/app/APK waisa hi (sirf product version 41)

## Version 40 — 2026-12-06 (Chehre se pehchaan — camera)
- **Naya:** Naina ab camera se saamne wale ka chehra dekh kar pehchaan sakti hai ki kaun hai — awaaz se zyada pakka. Chehre ka "face-print" (128 anke) us insaan ki awaaz wale khate ke saath hi device mein rehta hai; chehre ki photo kahin save nahi hoti, server par bhi nahi
- **Camera sirf teen mauke par** ek pal ke liye khulti hai, phir band (baaki waqt band):
  1. Jab baat shuru ho
  2. Jab beech mein awaaz badle (lage koi doosra bol raha hai)
  3. (Aage notes feature ke saath) jab koi yaad rakhi hui baat poochhe — taaki pakka ho wahi insaan hai
- **Chehra + awaaz dono:** camera dikhe to chehre se (jyada pakka, awaaz ki galti theek kar deta hai); andhera/jeb mein ho to apne-aap awaaz par. Camera na ho (jaise VPS) to bhi apne-aap awaaz par
- **Naya chehra:** Naina pyaar se ek baar naam poochhti hai; naam batao to awaaz aur chehra dono us insaan ke saath jud jaate hain. Shak ho to guess nahi karti — naam poochhti hai (galat insaan ko kisi ki baat nahi batati)
- Settings → pehchaane log mein "📷 chehra" dikhta hai jiska chehra yaad hai
- Nayi setting (feature): "Chehre se pehchaan" (n_faceid) — band bhi kar sakte hain
- **Phone par naya APK (v27) chahiye** — camera ki permission native taraf jodni padti hai (sirf page badalne se nahi hoti); pehli baar camera maangne par ijazat deni hogi. Windows par browser khud ijazat maang lega (jahaan webcam ho)
- Pehli baar chehra pehchaan ke liye ~8 MB (face-api + model) ek hi baar download, phir device mein hi
- **Note (antimalware):** APK mein ab CAMERA permission hai — antimalware ka dhyaan thoda badh sakta hai (pehle humne ghataya tha), yeh pata tha
- Badla: app page (app.js, index.html, naya faceid.js + faceapi.js + models/face), server prompt (Naina ko chehre ki samajh), registry (nayi feature), Android (camera permission + WebView), APK v26 → v27

## Version 39 — 2026-12-06 (Baat-cheet ka "data padhna" ~100 guna kam)
- Pakda: har ek baat-cheet (ek message / voice turn) "aaj ki cycles" jaanne ke liye 50,000 line tak padh rahi thi, aur "broker ki nigrani" feature on ho to 20,000 aur. Yani ~100 message mein muft plan ki poori din ki had
- Theek kiya:
  - "Aaj ki cycles" ka saar ab 10 minute cache se — har message par naya 50,000 scan nahi
  - "Broker ki nigrani" bhi 10 minute cache — har message/report par naya 20,000 scan nahi
- Ab ek baat-cheet sirf kuch sau line padhti hai (~100 guna sasti); hazaaron message had ke andar
- Sirf server badla — naya APK / Reporter nahi chahiye

## Version 38 — 2026-12-06 (Admin / app band hone ki asli wajah theek ki — "rows read" limit)
- **Dikkat:** admin portal aur app ka data "Server se judaav nahi hua" / 500 de raha tha. Asli wajah: Cloudflare ke muft plan ki rozana "data padhne" (rows read) ki had khatam ho rahi thi — v30/v31 ke kuch hisse har minute (aur app khulne par har 30 sec) poora trades table (80,000 line tak) padh rahe the. Ek hub ghante bhar mein had paar kar deta tha, phir saari DB reads fail
- **Theek kiya (reads ~95% kam):**
  - Trades ka bhaari scan ab ek hi jagah, 30 minute mein ek baar, cache ke saath (pehle har minute / har 30 sec). Rows 80,000 → 20,000, window 37 → 30 din, aur sabse naye rows (purane nahi)
  - Command Center ka saar 60 sec cache; app ka poll 30 sec → 120 sec
  - Har nayi trade par dobara hisaab nahi (pehle hota tha)
  - Purane trades apne aap saaf (45 din / zyada se zyada 40,000 line) taaki table chhoti rahe
  - Admin API error aane par ab saaf message: "Aaj ka data-limit poora ho gaya…" (500 ke bajaye)
- Isse rozana reads muft plan ki had ke andar rahenge. **Note:** jis din had already khatam ho chuki ho, us din reset (raat 12 UTC ≈ subah 5:30 IST) tak dikkat reh sakti hai. Kai client/VPS ke liye pakka hal: Cloudflare ka $5/mahina Workers Paid plan (yeh had hat jaati hai)
- Sirf server + app page badla — naya APK / Reporter nahi chahiye

## Version 37 — 2026-12-06 (Naina pehle apne baare mein batati hai)
- "Yeh app kisne banaya / woh kya karte hain / mera data kyun le rahe ho" jaise sawal par Naina ab seedha "yeh mera kaam nahi, mujhe jaankari nahi" nahi kehti — pehle apne baare mein batati hai: "Main Naina hoon, aapki account assistant — main aapke account ka data dekh kar analysis, report aur alert deti hoon." Zyada zor de to itna: "iske aage mujhe nahi pata"
- Parichay par bhi: "Main Naina hoon, aapki account assistant — aapke trade ki aankh. Main aapke trading data ka analysis, report aur alert deti hoon."
- Pehle jaisa: kisi agency/company ka naam nahi, kisi ko account ka maalik nahi batati, "data kahin nahi jaata" nahi kehti
- Sirf server badla — naya APK / Reporter nahi chahiye

## Version 36 — 2026-12-06 (Naina "N.A. Agency" ka naam nahi legi)
- Naina ab kisi bhi company/agency/service ka naam (N.A. Agency samet) khud kabhi nahi bolti — sirf apne baare mein baat karti hai (kya karti hai, kya nahi)
- Kisi ko "sampark karein" kehna ho (feature plan mein nahi, data wali baat) to bina naam ke: "jinhone aapko yeh app diya unse baat kar lijiye"
- Parichay se bhi "N.A. Agency ki banayi hui" hata diya
- Account band hone wala login error bhi ab naam ke bina: "Login band hai — jinhone aapko yeh app diya unse sampark karein"
- Sirf server badla — naya APK / Reporter nahi chahiye

## Version 35 — 2026-12-06 (Naina ka N.A. Agency se koi matlab nahi — sirf account assistant)
- Dikkat (asli baat-cheet se): client ne poochha "N.A. Agency kaun hai", Naina ne kaha "N.A. Agency aapke account ke system aur details ko sambhaalti hai" — isse client ko laga agency uska account control karti/data chura rahi hai; phir "mera data kaun sa chura rahe ho" par Naina ne "N.A. Agency se poochho" keh kar shak aur badha diya
- Theek kiya:
  - **N.A. Agency se Naina ka koi lena-dena nahi:** agency kya/kaise karti hai, data uske paas jaata hai ya nahi, woh kya karti hai — yeh Naina ka kaam hi nahi aur use jaankari nahi. Aisa sawal → "Yeh mera kaam nahi, mujhe iski jaankari nahi — main to aapki account assistant hoon." Agency ko "account ka maalik / sambhaalne wali" nahi batayegi, na uski safai degi
  - **Tum kaun ho:** "Main aapki account assistant hoon — aapke trading data ka analysis, report aur alert deti hoon." Sirf dekhti aur batati hai — password/OTP nahi leti, paisa nahi hilati, MT5 nahi badalti
  - **Data chori ka darr ho to** sirf apne baare mein sach: account ka data padh kar analysis/alert deti hoon, password/OTP nahi leti, paisa nahi hilati, MT5 nahi badalti. ("Koi data kahin nahi jaata / koi nahi dekhta" phir bhi nahi kahegi)
  - **Andar ka kaam** (number kis formula se, alert ka niyam, Reporter/server) ab "yeh andar ki baat hai, main nahi bata sakti" — pehle galti se "N.A. Agency se lijiye" keh deti thi
- Voice aur text dono par lagu
- Sirf server badla — naya APK / Reporter nahi chahiye

## Version 34 — 2026-12-06 (Antimalware kam pakde — build saaf kiya)
- **Android:** ab **release** APK banti hai (pehle debug banti thi). Debug APK ko Play Protect sabse zyada "unsafe" dikhata tha; release-signed APK par warning kaafi kam. Wahi fixed key hai, isliye purane app ke upar seedhe chadh jaayegi (uninstall nahi). versionCode 25 → 26
- **Windows Reporter:** ab **onedir** mode (folder + exe) mein banti hai, pehle `--onefile` thi. onefile EXE chalte waqt khud ko temp folder mein kholti hai — antivirus isi ko malware samajh kar pakadta tha. Ab woh dikkat nahi. EXE par company/version ki jaankari (metadata) bhi daali, jisse false-positive aur kam hote hain
  - **Delivery badli:** Reporter ab `Naina_Reporter_v26.zip` hai. VPS par extract karo, `Naina_Reporter` folder ke andar wali exe chalao, poora folder saath rakho
- Setup guide mein: APK pehli baar install karne par Play Protect ki "Install anyway" wali baat, aur Reporter zip ka tareeqa
- App ka code nahi badla — sirf build/packaging. Phone par naya APK (v26) tabhi chahiye jab aap chaaho; purana bhi chalta rahega
- Note: Android ka "Enabled apps / Naina active" wala chip app se nahi hataya ja sakta — yeh OS ka niyam hai har background-service app par, aur isi se band app par alert aata hai

## Version 33 — 2026-12-06 (App par baat-cheet rakhne wali line hatayi)
- Login screen aur Jodna tab se "Naina aapki baat-cheet 30 din tak sambhaal kar rakhti hai…" wali line hata di — app par ab is baare mein kuch likha nahi aata
- Naina bhi is baare mein kuch nahi bolti (v32 jaisa)
- Sirf web page badla — naya APK / Reporter nahi chahiye

## Version 32 — 2026-12-06 (Naina sirf data analyst aur account assistant)
- Naina ko ab app ke andar ke kaam ki koi jaankari nahi: data kahan rakha / bheja jaata hai, kitne din rehta hai, kaun dekhta hai; sehat, stop-out doori, cycle, aam step ya alert kaise / kis formula ya had se nikalte hain; alert kab aur kyun banta hai; Reporter ya server kya karta hai
  - Aisa sawal → sirf "Iski jaankari N.A. Agency se lijiye." — na andaza, na haan, na naa
  - Misal: "Meri baatein save hoti hain?" → "Iski jaankari N.A. Agency se lijiye." (pehle Naina "30 din tak rakhi jaati hain" batati thi — woh hata diya)
  - Naina kabhi nahi kehti ki "koi nahi dekhta" ya "baat-cheet kahin nahi jaati"
- Jo Naina karti rahegi:
  - Account ka data aur analysis, kaaran data se — misal "Raju ki sehat 38 hai kyunki margin level 200% hai aur floating balance ka 80% hai" (number kis formula se banta hai, woh nahi)
  - Report ke shabdon ka seedha matlab — misal "cycle matlab pehli trade khulne se sab band hone tak"
  - App chalane ki madad — button kahan hai, kaise chalu / band karein
- Naina ke paas jaane wali jaankari se andar ke niyam hataye ("alert 35 min pehle", "settings chart files se")
- App ki screen par (login aur Jodna tab) baat-cheet 30 din rakhne wali chhoti line pehle jaisi hai
- Sirf server badla — naya APK / Reporter nahi chahiye

## Version 31 — 2026-12-06 (Naya roop: Command Center + Naina ka 3D sar)
- **Windows / bada screen — Command Center** (mockup jaisa):
  - Upar: N.A.I.N.A. nishaan, ghadi, tabs (Command Center, Live, Alerts, Report, Baat-cheet, Settings, Jodna), "System ka haal" (misal: "1 KHATRA · BAAKI THEEK"), naye alerts ki ghanti (ginti; Alerts kholte hi saaf), Mute / Awaaz button, client ka naam
  - Baayein: Accounts ka haal (kul equity, floating, khuli trades, pending, aaj ki cycles, munafe wali, aaj ka munafa + sehat ka gol number aur sabse kam sehat wala account), Jude accounts (Live/ruka, broker, pair, sehat), Aaj ki badi news (samay, asar, kaun se pair, kitni trade khuli), Zaroori alerts
  - Beech: Naina Core — system ki jaanch (AI core, awaaz, bhasha, accounts, Reporter, aaj ki cycles, app kitni der se khula) + **Naina ka 3D sar** + awaaz ki patti (mic, haal, lehar, Sun rahi / Soch rahi / Bol rahi); neeche Chal rahi cycles (har EA ka step aur uske aam se tulna — misal "6 step · aam 3 · ab tak ka sabse zyada") aur Stop-out tak doori
  - Daayein: Sabse bada khatra (account, sehat, kitne point par stop-out, "Naina se poochho" — Baat-cheet mein khud sawal bhejta hai), Abhi (sabse zaroori 3 baatein: loss, 1 ghante mein badi news, EA ka anokha bartaav, munafa), Jaldi kaam (Naina se baat, Aaj ki report, Cycles ki jaanch, Broker ki nigrani) aur Poochh ke dekho
  - Neeche: Naina OS, market khula/band (Gold, BTC…), Reporter chal raha / ruka, bada "NAINA SE BAAT KARO" button, alert awaaz on/off
  - Baat-cheet ab bhi ek tab hai (baaki tabs ki tarah Command Center ke upar khulti hai, "✕ Wapas" se band)
- **Phone**: upar chhoti patti (nishaan, khatra, ghanti, Mute, Awaaz); Live tab mein Naina ka sar, sehat + 4 aankde, "Abhi" (2 zaroori baatein), accounts ke chips mein sehat, aur "NAINA SE BAAT KARO" button; neeche ke tabs naye nishaan ke saath
- **Naina ka 3D sar**: hazaaron roshni ke kanon se bana sar, 360° ghoomta; aankh / naak / kaan / honth nahi. Haalat rang aur chaal se:
  - Shant (cyan) — sab theek · Khush (hara-sunehra) — munafe wali cycle abhi band hui (25 sec) · Bol rahi — kanon mein awaaz ki lehrein (Naina ki awaaz ke saath) · Dhoondh rahi — data / khabar dhoondhte waqt sar panel ki taraf mudta hai · Gambhir (laal)
  - **Qaida**: kisi account mein khatra (sehat laal, stop-out 1 din ke aam hilne se kam, ya pichhle 10 min mein loss wali cycle) ho to Naina kabhi shant ya khush nahi dikhti — bolna / dhoondhna bhi laal-narangi mein
  - Phone dheema pade to kan apne aap kam; app peechhe ho ya sar na dikh raha ho to rukta hai (battery bachat)
- Server: Command Center ka saar (chal rahi cycles + aam, aaj ka hisaab, aakhri band cycle, agli badi news + khuli trades, market khula/band, Reporter kitni der pehle bola) — har 30 sec aur cycle band hote hi
- AI provider ka naam (Gemini waghera) ab client ki screen par nahi dikhta — sirf "Online"
- Naya APK / Reporter nahi chahiye (phone app yahi naya page kholta hai)

## Version 30 — 2026-12-06 (Aage ka khatra aur EA ki samajh) · Reporter v26
Naye features (admin panel mein har ek ka alag tick; naye tick sab clients par apne aap chalu — admin hata sakta hai):

- **1. Stop-out tak doori** (Live kaard par + alert)
  - Har pair ke liye dono taraf: bhav kitna point neeche / upar gaya to account stop-out ho jaayega. Raaste mein lagne wale **pending orders bhi gine** (misal: PPLE ka buy limit neeche hai to woh lag kar lot badhayega — doori usi hisaab se kam)
  - Pair ke **roz ke aam hilne** (pichhle 14 din ka ausat) se naapa: misal Gold roz ~3000 point hilta hai → doori 6000 se kam = Warning, 3000 se kam = Danger, 1500 se kam = "Danger, act now". Har seedhi par ek baar; doori wapas 25% upar jaaye tabhi dobara tayyar. BTC apne hisaab se
  - Andaza hai: baaki pair jahan hain wahin maane; naye trade ka poora margin gina (hedge ki chhoot nahi) — yaani thoda saavdhaan hisaab
- **3. Badi news se pehle khatra** (alert): agle 35 min mein high impact news (US, UK, Euro, Japan, India…) aur us currency wale pair par khuli trade / pending ho to ek baar: kaun sa pair, kitni trade, kitne account, floating, pending. Misal: "Heads up: United States CPI, high impact, in 30 minutes. XAUUSD: 14 open trades in 3 accounts, floating -120…"
  - "Pichhli baar kitna hila" — har badi news ke 30 min baad pair ka hilna jama hota hai; **agli baar wahi news aane par** saath mein bataya jaata hai (pehli baar yeh hissa nahi hoga)
- **5. EA ka anokha bartaav** (alert): har EA (account + magic + pair) ka pichhle 30 din ka "aam" (kam se kam 10 band cycles ke baad):
  - Step: cycle mein aam se zyada step (95% cycles se upar) ya ab tak ka sabse zyada — misal "this cycle has 9 steps; 98% of cycles closed with fewer"
  - Time: cycle aam se zyada der chali (sirf market khula rehne ka time; gold/forex mein weekend nahi gina)
  - Chup: market khula hai par aam se kaafi zyada der se nayi cycle nahi (misal: aam taur par 20 min mein agli cycle, 2 ghante se kuch nahi). 3 din se chup EA par nazar nahi (band kiya hoga)
  - Har baat har cycle mein ek baar. Naina ko bhi har EA ka aam pata hai ("PPLE aam taur par kitne step leta hai?")
- **6. Settings ka farq** (Report → "Settings ka farq" + alert): ek hi EA + pair alag charts / accounts par alag setting ho to — misal "PPLE on XAUUSD — Account 5 has Mult=2.0 (other 3 charts: 1.5)". Naya farq milne par ek baar alert
  - Setting MT5 ki **chart files** se padhi jaati hai — MT5 inhe profile save karte waqt (band karte waqt / profile badalte waqt) taaza karta hai. Magic number aur comment ka farq nahi gina jaata
- **7. Broker ki nigrani** (Report → "Broker ki nigrani", **sirf report — koi alert/awaaz nahi**): har broker aur pair ka aam aur sabse bada spread, achanak bada spread (24 ghante ke aam se 3 guna) kitni baar, slippage (maange bhav se kitna bura bhara — aam, sabse bura, kitne % bure), connection kitni baar kata, swap kab badla. 7 ya 30 din
- **8. Account ki sehat 0–100** (Live kaard par + alert): stop-out doori, margin level, floating ka balance mein hissa, EA ka anokha bartaav, 1 ghante mein badi news, data ruka / MT5 band / broker / AutoTrading — sab mila kar ek number aur rang (70+ theek, 40–69 dhyan, 40 se kam khatra) aur sabse bade 3 karan. **40 se neeche jaate hi ek baar alert**; 50 par wapas aaye tabhi dobara tayyar
- **9. Subah ki baat**: din mein pehli baar app khulte hi (headlines se pehle) Naina pichhle 12 ghante ka saar bolti hai — band cycles aur munafa, chal rahi cycles, floating, sehat / stop-out, zaroori alert, aaj ki badi news ka samay. Baat-cheet ki bhasha mein
- Client apne app ki Settings mein naye alert khud chalu / band kar sakta hai; Alerts list mein naye filter
- Naina ke jawab mein bhi yeh sab: stop-out doori, sehat, EA ka aam, settings farq, broker saar, agle 24 ghante ki badi news
- Economic calendar na khule to 5 min tak dobara koshish nahi (har minute ki jaanch atke nahi); tab pichhla calendar kaam aata hai
- **Reporter v26 (naya EXE zaroori)**: har pair ka bhav, spread, roz ka aam hilna, margin; stop-out ki had; pending orders; deal ka maanga hua bhav; chart par chal rahe EA ki settings. Purane Reporter par baaki sab pehle jaisa chalta hai, bas yeh naye hisse khaali rehte hain
- Phone app (APK) nahi badla — naye alert notification mein "Naina" naam se aate hain

## Version 29 — 2026-12-06 (Baat-cheet ki privacy — Naina kitna bataye)
- Client poochhe ki baatein save hoti hain kya → Naina pehle jaisa batati hai: "haan, 30 din tak rakhi jaati hai taaki aapko achhe se samajh sakun aur behtar ho sakun"
- Isse aage kuch nahi: baat-cheet ke saath kya hota hai, kaun dekhta hai, kahan jaati hai — is par Naina na haan kehti hai, na naa
  - Misal: "Kya koi insaan meri baatein padhta hai?" → Naina is par haan/naa nahi kehti; zor dene par sirf "Iski poori jaankari N.A. Agency se mil sakti hai"
  - Naina kabhi jhooth nahi bolti ki "koi nahi dekhta" ya "kahin nahi jaati"
- Pehle (v28) seedha poochhne par Naina bata deti thi ki agency ise Naina ko behtar banane ke liye istemaal karti hai — woh hata diya
- Sirf server badla — naya APK / Reporter nahi chahiye

## Version 28 — 2026-12-06 (Sawal-jawab se Naina ko behtar banana)
- **Admin panel → "Seekhne ke liye sawal"** (naya hissa): clients ne Naina se kya poochha, pichhle 30 din ka
  - Saare clients ek saath ya ek client chuno; chhanni: privacy khatra / Naina atki (EA wale) / Naina atki (sab) / EA ke sawal / baaki
  - **Anokhe sawal**: ek jaisa sawal ek hi baar dikhta hai — saath mein "kitni baar poochha" aur kin clients ne
  - **Naina atki**: jawab nahi aaya, ya Naina ne kaha "nahi pata / samajh nahi aaya / jaankari nahi", ya client ne turant kaha "nahi, maine ye nahi poochha" (misal: "PPLE ka grid step kitna rakhun?" → "Maaf kijiye, jaankari nahi" = atki + EA)
  - **EA wale sawal** (cycle, lot, trade, setting, drawdown, grid, SL/TP, account, pair…) — atki + EA sabse upar (privacy khatre ke baad)
  - **Gopniya sawal** (source code, server, kaunsa AI, prompt…) ka text nahi rakha jaata — sirf ginti. **Par** agar Naina ke jawab mein andar ki baat aa gayi (misal: "Tum kis AI par chalti ho?" → jawab mein "Gemini" / "Cloudflare") to woh **⚠ privacy khatra** ban kar sabse upar dikhta hai — sawal aur jawab dono ke saath, taaki privacy majboot ki ja sake
  - Har sawal ke saath: client, samay, awaaz ya likh kar, kyun atki, aur Naina ka jawab (khol kar dekho)
- Baat-cheet ab **30 din** tak rakhi jaati hai (pehle sirf aakhri 500 line); 30 din se purani apne aap mit jaati hai
- Client ko jaankari: login screen aur Jodna tab mein chhoti line — "Naina aapki baat-cheet 30 din tak sambhaal kar rakhti hai, taaki aapko aur achhe se samajh sake aur behtar ho sake". Naina se poochho to wahi batati hai
- Sirf server + web badla — naya APK / Reporter nahi chahiye

## Version 27 — 2026-12-06 (Cycles ki jaanch — client ke liye report; khabrein sirf trading ki)
- **Report → "Cycles ki jaanch"** (naya button): har **account + pair + EA ka alag hisaab** aur har **cycle ki alag jaanch**
  - Upar: daayra (upar chuna din / pichhle 7 din / pichhle 30 din), account aur pair chunne ka filter
  - Har account + pair + EA ka kaard: kitni cycles, jeet-dar %, munafa / nuksaan / chal rahi, ausat munafa, ausat time aur trades, sabse badi kamai / nuksaan, sabse gehra drawdown
  - Har cycle: kab se kab, kitni trades (Buy/Sell), kitni der, lot kahan se kahan tak, ek saath kitne lot, drawdown, bhav ka daayra, munafa — aur **jaanch** jaise "aam se zyada step: 9 (aam taur par 3)", "lambi chali: 3 ghante 10 min", "sabse gehra drawdown", "lot 256 guna tak badha", "kharche ne kamai ka 40% khaya", "abhi chal rahi — 17 trade khuli"
  - Tulna "aam taur par" (beech wale aankde) se — ek-do anokhi cycle se baaki ki jaanch nahi bigadti
- Naina ko bhi yahi group-wise hisaab aur har cycle ki jaanch milti hai — "report do" kaho to pehle account / pair wise saar, phir khaas cycles
- **Khabrein sirf trading ki**: Bharat ka bazaar (Sensex, Nifty, RBI, rupaya, mehngai), forex (dollar, pound, euro), gold/silver aur bade aarthik aankde — wahi fundamental baatein jo bazaar hilaayein. Rajneeti, khel, filmi, apradh, mausam jaisi idhar-udhar ki khabar nahi (subah ki headlines, din ki badi khabar aur poochhne par dhoondhna — teeno mein)
- Windows/browser: pehla click galat jagah lagne ki gadbad theek (awaaz chalu karne wala banner hatne se page khisakta tha)
- Sirf server + web badla — naya APK nahi chahiye

## Version 26 — 2026-12-06 (Naina ko cycle aur trade data ki gehri samajh)
- **Cycle ki pehchaan**: ek EA (account + magic + pair) ki ek poori baari — pehli trade khulne se saari band hone tak. Misal: PPLE ne 10:02 par Gold mein pehli Buy kholi, 7 aur trades khuli, 11:40 par sab band = ek cycle
  - Har cycle ka hisaab: kab shuru/khatam, kitni der, kitni trades (ladder ke step), buy/sell, pehla/sabse bada/kul lot, ek saath sabse zyada khuli trades aur lot, entry bhav ka daayra, munafa/nuksaan (swap + commission samet), cycle ke dauraan sabse gehra floating, band hone ka comment; chal rahi cycle bhi
  - Saar: ginti, munafa/nuksaan wali, ausat munafa / time / trades, sabse badi jeet/haar, sabse lambi, sabse zyada trades, sabse gehra drawdown, EA-wise
- **Filter** (bahut accounts aur pair ke liye): account (naam/login), EA (naam/magic), pair (XAUUSD, EURUSD, "gold", "silver" — broker ke XAUUSDm jaise naam bhi), din ya din-daayra ("aaj", "kal", "parson", tareekh), sirf munafa / nuksaan / chal rahi
- **Trade ka hisaab** kisi bhi din-daayre ka: din-wise, EA-wise, pair-wise; sabse badi jeet/haar; aakhri trades
- Naina khud zaroorat par yeh data maangti hai — **awaaz aur likh kar dono mein** (misal: "kal PPLE Gold ki sabse lambi cycle?", "is hafte kitni cycle nuksaan mein gayi?", "Gold vs Silver kaunsa achha?")
- Naina ko samjhaya: cycle kya hai, har aankde ka matlab, filter kab lagana, saaf na ho to chhota sawal poochhna, jawab analyst ki tarah (pehle aankda, phir matlab), andaza kabhi nahi; aaj ki cycles ka chhota saar hamesha saath; aaj ka din (vaar) bhi, taaki "is hafte" sahi nikle
- Feature: "Roz ki report" ya "Trades ki list" ka tick ho tabhi
- Sirf server + web badla — naya APK nahi chahiye

## Version 25 — 2026-12-06 (Phone: alert ki awaaz normal raftaar mein)
- Alert (notification) bolte waqt awaaz bahut tez / jhatke se shuru hoti lagti thi
  - Bolne ki raftaar ab pakki: normal se thodi dheemi (0.9) — phone ki apni TTS raftaar setting par nahi chalti
  - Har alert se pehle 0.4 sec khamoshi: speaker jaagne mein jo shuru ke shabd kat-te the (aur awaaz jhatke se tez lagti thi), woh ab nahi
  - Kai alert ek saath aayen to beech mein chhota vakfa — ek ke upar ek bhaagte hue nahi bolte
- Sirf APK badla (v25) — purane app ke upar seedha install

## Version 24 — 2026-12-06 (Phone: doosre app / settings se lautne par Naina atki nahi rehti)
- **Gadbad**: app se bahar (doosra app, phone ki settings, minimize) jaakar lautne par Naina "Naina" sunne ke baad bhi jawab nahi deti thi
  - Wajah: bahar jaate waqt Naina bol rahi ho to "Naina bol rahi hai" ki haalat atki reh jaati thi — mic us dauraan sunta hi nahi (taaki apni awaaz na sune), isliye lautne ke baad bhi bahra rehta tha. Kabhi purana mic chhoot-ne se pehle naya khulne ki koshish bhi fail hoti thi
  - Ab: bahar jaate hi chal rahi baat saaf band (bolna ruk jaata hai); lautne par sab saaf shuruaat se — naam lete hi phir jawab
  - Mic khulne mein dikkat ho to thoda ruk kar 4 baar aur koshish (pichhla mic chhootne ka intezaar)
  - Suraksha: "bol rahi hai" ki haalat 2 minute se zyada atke to mic apne aap phir khul jaata hai
- Naya APK (v24) — purane app ke upar seedha install

## Version 23 — 2026-12-05 (Sirf naam lene se Naina bol uthe — "Naina" baat mein kahin bhi)
- Phone par 🎤 dabane ki zaroorat nahi: app khula ho to **"Naina"**, **"Hello Naina"**, **"Hi Naina, gold batao"** — baat mein kahin bhi "Naina" aaye to Naina sunne lagti hai
  - Naam pehchaanne ke ab do raste ek saath: (1) aam Hindi pehchaan — "Naina" ke kai roop (नैना, नयना, नाइना, नीना, नै ना…) kahin bhi; (2) ek alag sirf-naam wala pehchaanne wala jo bas "Naina / Hello / Hi" mein se chunta hai (chhoti baat mein) — naam pakadna kaafi aasaan
  - Bolte-bolte naam milte hi judaav pehle se banne lagta hai (jawab jaldi)
  - Chhota sa sirf "Naina" bhi (0.3 sec awaaz) chalta hai
- Windows/browser par bhi naam ke zyada roop pehchaane jaate hain
- Naya APK (v23) — purane app ke upar seedha install

## Version 22 — 2026-12-05 (Phone: Naina apni hi awaaz par na ruke; app khula ho to screen on)
- **Naina apni hi awaaz par chup ho jaati thi aur uski awaaz "user ki baat" ban kar likhi jaati thi** — teen sudhaar:
  - Phone ka **"call wala" mic** (VOICE_COMMUNICATION) aur goonj kaatne wala hissa (AEC — Acoustic Echo Canceller) + shor kam karna, jahan phone mein ho: speaker se nikli Naina ki awaaz mic mein bahut kam aati hai
  - **Beech mein bolna (barge-in) ab sakht**: Naina ke bolne ke pehle 0.8 sec sirf goonj seekhti hai; "aap bole" tabhi maana jaata hai jab awaaz goonj ke ausat se 4 guna aur haal ki sabse oonchi goonj se 1.5 guna zor ki ho, lagataar ~0.5 sec (pehle 0.3 sec, 3 guna)
  - Naina ka bolna khatam hone par mic phone ke speaker ki der (output latency) jitna ruk kar khulta hai — uski aakhri awaaz mic mein nahi jaati
- **App khula ho to screen band nahi hoti** (baat ho rahi ho ya na ho); minimize karo ya doosra app kholo to phone pehle ki tarah apne aap sleep
- Naya APK chahiye (v22) — purane app ke upar seedha install hota hai

## Version 21 — 2026-12-05 (Admin setup ki gadbad theek)
- Pehli baar "Admin banao" mein purana Hub Code "nahi chala" aata tha jab VPS par Reporter abhi laga na ho (pehchaan sirf accounts/trades se hoti thi). Ab baat-cheet, alerts, strategy files, saar ya .set file — koi bhi purana istemaal ho to code maan liya jaata hai

## Version 20 — 2026-12-05 (Admin password bhool gaye: email par OTP)
- Admin login par **"Password bhool gaye?"** → "OTP bhejo" → admin email par 6 ankon ka OTP (ek baar chalne wala code) → OTP + naya password → admin seedha khul jaata hai
  - OTP 10 minute tak; 5 baar galat = naya mangwao; 1 minute mein ek hi OTP, ghante mein 5 tak
  - Password badalte hi baaki jagah ke purane admin login band
  - Email Resend (muft) se jaata hai — Cloudflare mein `RESEND_API_KEY` secret chahiye; Resend account usi email se bane jo admin email hai (bina apne domain ke Resend sirf account wale email par bhejta hai)
  - Sirf admin ke liye — clients ka password pehle jaisa admin panel se ("Naya password banao")
- App, Android APK aur Reporter mein koi badlaav nahi (v19 wale hi)

## Version 19 — 2026-12-05 (Admin panel: clients, login, har client ke features ke tick)
- **Admin panel** (`<server>/admin`) — ek jagah se sab:
  - Pehli baar admin banane ke liye pehchaan: apna purana Hub Code (jis par data hai); uske baad sirf admin email + password (galat password 10 baar = 15 min ruko)
  - **Naya client**: naam, email (= username), mobile → password apne aap banta hai aur dikhta hai (Copy / WhatsApp par bhejo). Password dobara nahi dikhta — "Naya password banao" se naya
  - Purana data wala client: "Purana Hub Code jodo" — data waisa hi rehta hai
  - **Har client ke alag tick** (23 features: Screens, Alerts, Naina, Khabrein, Madad); naye client par sab tick. Misal: Raju ke liye sirf Live + Alerts + Report — uske app mein bas wahi
  - Tick badalte hi client ke khule app turant badal jaate hain (naya APK nahi chahiye)
  - **Band karo / Chalu karo**: band = saare phone/laptop turant login screen par ("Aapka login abhi band hai — N.A. Agency se sampark karein") aur Reporter ka data bhi ruk jaata hai; data rehta hai
  - Naya password dene par client ke chalu devices log out nahi hote
  - Paisa/keemat ka koi hissa nahi (woh aap khud dekhte ho)
- **Server ki pabandi**: bina tick wala kaam server bhi nahi karta (app mein chhed-chhaad se bhi nahi milega) — misal: awaaz wali baat ka tick nahi to Gemini ka judaav hi nahi milta; trade lagi ka tick nahi to woh alert banta hi nahi; khabar dhundhne ka tick nahi to Naina kehti hai "yeh suvidha aapke plan mein nahi"
- **Client app**: "Hub Code" aur "Naya Hub banao" hata diye — sirf **username + password** se login; app login yaad rakhta hai; "Jodna" tab mein "Logout"
  - Settings client khud badal sakta hai (sirf unhi alerts ke checkbox dikhte hain jinka tick hai)
  - Swagat mein Naina sirf wahi kaam batati hai jo client ke paas hain
- **Naina Reporter**: username + password se login (password save nahi hota, sirf login ki chaabi); purana Hub Code wala Reporter bhi chalta rehta hai
- **Android (naya APK)**: alert wala hissa (screen band hone par) bhi login se judta hai; "alert awaaz mein" ka tick na ho to sirf notification. Purana APK (v18) ab alert nahi le paayega — v19 lagana hoga (v18 se seedha upar install hota hai, uninstall nahi)
- Purana seedha rasta (Hub Code se app jodna) band — har device ek baar login karega

## Version 18 — 2026-12-05 (Awaaz pehchaan + awaaz-lock; Android app ki "Webpage not available" gadbad theek)
- **Awaaz pehchaan**: Naina baat-cheet se khud awaaz pehchaanti hai — koi alag training nahi
  - **Sabse pehli awaaz = malik** (kul 3 malik tak); Naina pyaar se ek baar naam poochhti hai aur yaad rakhti hai, phir naam se bulati hai (misal: "Ji Noor ji")
  - Koi nayi awaaz apna naam bataye, ya malik kisi ka parichay de ("yeh Rahul hain") to Naina uska naam aur awaaz yaad rakhti hai (mehmaan)
  - Malik hi kisi ko malik bana sakte hain; mehmaan khud ko malik nahi bana sakta
  - Har baat ke saath pehchaan pakki hoti jaati hai; list phone aur laptop dono par ek hi (server par)
  - Pehchaan phone/laptop par hi hoti hai; pehli baar ~30 MB ek hi baar download (baat shuru hote hi, apne aap)
  - Naina kabhi nahi batati ki awaaz kaise pehchaanti hai
- **Settings → "Awaaz pehchaan"**: pehchaani awaazon ki list (👑 malik / mehmaan), har ek ke saath "Hatao"; akele malik ko hatane se pehle poochhti hai
- **🔒 Awaaz-lock (Settings mein, jab chaho chalu/band)**: chalu ho to Naina sirf malik se baat karti hai, aur unse jinke liye malik ne kaha "inse baat karo"
  - Misal: lock chalu, koi anjaan "Naina, gold kitna hai?" poochhe — Naina chup; aap kahein "Naina, yeh Rahul hain, inse baat karo" — Naina Rahul se baat karti hai aur unka naam-awaaz yaad rakhti hai
  - Mehmaan ki ijazat 30 minute tak (baat chalti rahe to aage badhti hai); app band karke kholne par phir malik ki ijazat
  - Pehchaan pakki na ho to lock mein Naina chup rehti hai (malik dobara bolein); anjaan ka jawab na sunaya jaata hai, na likha jaata hai
  - Alerts har haal mein bole jaate hain; likh kar baat-cheet par lock nahi
  - Lock tab tak kaam nahi karta jab tak koi malik pehchaana na gaya ho (pehli awaaz malik banti hai)
- **Android app (naya APK)**:
  - **Gadbad**: pehli screen par jo misal wala pata likha tha (`naina-trade.aapka-naam.workers.dev`) wahi save ho jaata tha → "Webpage not available". Ab **server ka koi option nahi** — pata app ke andar pakka hai; client sirf **Hub Code** daalta hai
  - Internet na ho / server na khule to saaf Hindi screen ("Phir koshish karo"), aur Naina apne aap 5–30 sec mein phir koshish karti hai
  - **Har APK ab ek hi sign se**: aage ke update purane app ke upar seedhe install honge. *Is baar ek baar purana app uninstall karna hoga* (purane APK har baar alag sign se bante the, isliye "App not installed" aata)
- **Naina Reporter (VPS)**: server ka pata andar pakka — sirf Hub Code daalna hai; app ke "Jodna" tab mein bhi ab sirf Hub Code

## Version 17 — 2026-12-05 (Apne system ki jaankar Naina, swagat, beech mein bolo to chup)
- **Naina apne app ki jaankar**: tabs, baat karne ka tareeqa, Mute/Meeting, saari Settings (floating had, kis par alert, magic naam, data, strategy files), naya VPS jodna, khabrein, .set file — client ko istemaal aur settings samjhati hai
  - **Gopniyata**: coding, source code, path, server/AI/service ke naam, andar ki banawat — kabhi nahi batati; poochhne par: "Yeh jaankari hamari agency N.A. Agency ke paas hai — main istemaal aur settings mein madad kar sakti hoon"
  - Settings ya MT5 khud nahi badalti — sirf tareeqa batati hai; .set file bana sakti hai
  - **.set file ki jaankh**: data ke aadhaar par settings mein takraav/galti batati hai (misal: shuru ka lot max lot se bada, lot balance ke hisaab se bahut bada, floating had equity ke paas, log ki error kisi setting se judi)
- **App khulte hi swagat**: Naina apna naam aur kaam 1–2 vakya mein batati hai (har baar kholne par; ~5 min se kam mein dobara nahi); swagat ke baad baat bina "Naina" bole shuru kar sakte ho; din ki pehli khabrein swagat ke baad
- **Beech mein bolo to Naina chup**: Naina bol rahi ho (jawab, swagat, alert ya khabar) aur aap bol pado to woh turant chup hokar aapki baat sunti hai — aapki baat shuru se Gemini tak jaati hai; alert bolte waqt bole to seedhi baat shuru
  - Naina ki apni awaaz ki goonj se galti se na ruke, isliye "aapki awaaz" tabhi maani jaati hai jab goonj se kaafi zor ki ho (~0.3 sec)
- Android: naya APK chahiye (beech mein bolna + wapas aane par swagat)

## Version 16 — 2026-12-05 (Aankde: samay + asli number, client ko kuch nahi karna)
- **Economic calendar** (Myfxbook — server khud padhta hai, MT5 mein kuch nahi lagta): US / UK / Euro (Germany, France samet) ke madhyam aur bade aankde
  - Subah ki headlines mein aaj ke aankde samay aur anumaan ke saath (misal: "US CPI — 7:00 PM IST, anumaan 3.0%")
  - **Aankda aate hi Naina bolti hai**: "United States CPI ka aankda aaya: 3.1% (anumaan 3.0%, pichhla 2.9%)" — seedha calendar se, AI apne se nahi banata; har 2 min jaanch, aankde ke samay ke aas-paas har baar taaza
  - Naina ko aaj ke aankde yaad: "aaj kaun se aankde hain?" / "CPI kitna aaya?" ka jawab
- Jaanch wale purane raste (kisi bhi URL ko kholne wale) hataye — suraksha

## Version 15 — 2026-12-05 (Khabrein muft sroton se — Google Search grounding is key par muft nahi)
- Jaanch mein mila: Gemini ki "Google Search" suvidha is (muft) key par band hai — har maang par 429, aur Live baat mein jodne se baat-cheet hi toot jaati. v14 ka wo hissa hataya (Live baat pehle jaisi chalti hai)
- **Khabrein ab muft sroton se**: Google News (RSS) + economic calendar (aaj ke bade aankde: US/UK/Euro, samay aur anumaan); Gemini ka likhit model inhi khabron se Hindi headlines banata hai — **apne se koi khabar ya aankda nahi banata**
- **Baat ke beech khoj**: Naina zaroorat par khud "khabar_dhundo" chalati hai (awaaz aur likh kar dono) → server Google News se taaza khabrein deta hai → Naina unhi se, source ke saath, batati hai
- Beech wali jaanch (har 10 min, app khuli ho tab): sirf nayi khabron par hi Gemini se poochha jaata hai — muft had bachti hai
- Likhit Gemini ki muft had ek model par khatam ho to agle model par (gemini-3.6-flash → 3.5-flash → flash-lite …)
- Backup AI (Workers AI) ko saaf hidayat: taaza bhav/khabar/aankda kabhi apne se nahi banana (pehle usne sone ka bhav bana diya tha)

## Version 14 — 2026-12-05 (Khabrein + Search)
- **Din mein pehli baar app khulne par aaj ki headlines (Hindi)** — Desh-duniya (current affairs), Sona (gold), Dollar, Pound, Euro, aur aaj ke bade aankde (US/UK/Euro: CPI, NFP, GDP, PMI, byaaj dar — aaya ho to asli aankda + anumaan, aana ho to samay)
  - Har device par din mein ek baar (phone aur laptop dono); baat-cheet log mein bhi likhi aati hai
  - Browser mein awaaz chalu na ho to pehle click par sunati hai; Meeting mode mein sirf likhi
- **Beech mein nayi badi khabar ya aankda** — har 10 min jaanch (sirf jab koi app khuli ho); naya mila to Hindi mein bolti hai ("Nayi khabar …"), Alerts mein 📰 KHABAR ke saath; pehle batayi khabar dobara nahi
- **Search**: baat-cheet (awaaz aur likh kar dono) mein koi bhi khabar, bhav, aankda ya taaza jaankari poochho — Naina Google Search se dhoondh kar batati hai; kisi khabar ka detail poochho to detail mein
- Naina ko aaj ki khabrein yaad rehti hain (headlines ke baad "is khabar ka detail batao" kaam karta hai)
- Alerts ke filter mein "Khabar"

## Version 13 — 2026-12-05 (Laptop par dheemi awaaz ki asli wajah theek)
- Wajah mili: page par "Awaaz chalu karo" dabaya nahi gaya tha — isliye "Naina" wala sunna aur tez seedhi baat band thi, aur 🎤 button purane dheeme tareeqe (awaaz → likhna → jawab → bolna, 7+ sec) se chal raha tha
- **🎤 button ab seedhi tez baat (Gemini Live) shuru karta hai** — awaaz/mic band ho to khud chalu karke; jawab ~1 sec mein, saath saath likha hua
- **Page par pehla click/tap hi kaafi** — awaaz apne aap chalu, judaav pehle se taiyaar; "Awaaz chalu karo" alag se dabane ki zaroorat nahi
- Jis browser mein "Naina" naam pehchaanna nahi chalta, wahan bhi mic khulta hai — 🎤 se seedhi baat
- Mute mein 🎤 pehle jaisa (ek baar record karke bhejna)

## Version 12 — 2026-12-05 (Mark-LVI Jarvis se seekh)
- "Chup hue" ki ghadi 0.55 sec (pehle 0.6), shuru ki gaddi 150 ms — bilkul aapke Mark-LVI Jarvis jaisi setting
- Server: app jaanch ke liye jaani-maani Live models mein se chun sakti hai (gemini-3.8-live / gemini-3.1-flash-live-preview / gemini-2.5-flash-native-audio) — naap mein 3.8-live sabse tez nikla (chup hone ke ~1.4 sec baad awaaz, 0.55 sec khamoshi ki ghadi samet), wahi chalta rahega

## Version 11 — 2026-12-05 (Tezi: judaav hamesha taiyaar — Jarvis jaisa)
- **Gemini ka baat-cheet wala judaav pehle se khula** rehta hai jab app saamne ho aur Mute na ho — "Naina" bolte hi naya judaav banane ke 3–4 sec bach gaye; jawab ~1 sec mein (jaanch: aapke chup hone ke 1.1 sec baad awaaz)
  - Baat khatam (10 sec khamoshi) hone par bhi judaav khula rehta hai — agli baar bhi turant; ~8 min baad apne aap naya
  - Baat shuru hote hi Naina ko abhi ka taaza data (accounts, floating, trades, alerts, aaj ka saar, bhasha) diya jaata hai — purana data nahi bolti
  - "Chup hue" ko jaldi pakadna: END_SENSITIVITY_HIGH + 0.6 sec (Google ke "prewarmed Live" project aur Ultron se seekha)
- **Bolne wala judaav bhi pehle se taiyaar** (alerts aur likhe jawab): bolna ~0.5 sec mein shuru (pehle ~2.5 sec); har baat apne saaf judaav par, bolte hi agla taiyaar
- Mute / Meeting mode / app peechhe = judaav band (battery aur muft had bachane ke liye)

## Version 10 — 2026-12-05 (Windows: aadhi screen Naina, saath mein chat aur report)
- **Windows/bada screen ka naya bantwara**: baayein **aadhi screen mein Naina ka gola**; daayein upar **baat-cheet**, daayein neeche **report** — teeno hamesha saath chalte hain
- Report hisse mein teen cheezein ek saath, apne aap taaza:
  - **Live accounts** — har account ki floating, equity, balance, trades, MT5/AutoTrading; kul floating
  - **Aaj ka saar** — realized profit/loss, kitni trades lagi (Buy/Sell) aur kati, max floating, errors aur khaas shabd (jaise NEW CYCLE); har account ki ek line (har 30 sec aur har alert ke baad taaza)
  - **Alerts** — sabse naye 20 alert, rang ke saath (laal = error/floating, peela = MT5, cyan = trade lagi, hara = trade kati)
- AI CORE / AWAAZ / BHASHA ab gole ke neeche
- Baaki tabs (Live, Alerts, Report, Settings, Jodna) daayein hisse ke upar khulte hain — gola dikhta rehta hai; "✕ Wapas" ya "Naina" tab se wapas
- Phone par koi badlav nahi

## Version 9 — 2026-12-05 (Jarvis jaisa HUD interface)
- **Naya rang-roop**: gehra neela-kaala HUD, chamakti cyan lines, kone wale frame, ghadi (Windows par)
- **Naina ka gola (orb)** ghoomte gheron ke saath — rang se haal pata chalta hai: cyan = intezaar ("Naina" boliye), hara = sun rahi, chamakdaar cyan = bol rahi, peela = soch rahi, laal = mute
- Naina bolte waqt gola awaaz ke saath dhadakta hai aur neeche **awaaz ki lehar** (waveform) chalti hai; aap bolte ho tab bhi lehar
- **Windows/bada screen (3 hisse)**: baayein Account monitor (har account ki floating, equity, balance, trades, MT5/AutoTrading; kul floating), beech mein gola + tabs, daayein baat-cheet ka log hamesha khula
- Baat-cheet log Jarvis jaisa: "AAP:" / "NAINA:" ke saath; seedhi baat mein likhte-likhte cursor
- Naye button: **✋ Chup karo** (Naina ko beech mein rok do — Esc) aur **🎙 Mic chalu / Mute** (F4) — Mute pehle jaisa hi
- Phone: wahi rang-roop; gola Live aur Baat-cheet tab par, neeche tabs
- Koi purana kaam nahi badla — sirf dikhawat aur ye do button

## Version 8 — 2026-12-05 (Real-time baat-cheet: Jarvis jaisi)
- **Seedhi awaaz wali baat (Gemini Live)** — "Naina" bolte hi aapki awaaz seedhe Gemini tak jaati hai; aap chup hote hi (~0.7 sec) Naina turant bolna shuru karti hai, aur jo aap aur Naina bolte ho woh **saath saath likha jaata hai** (Baat-cheet tab mein)
  - Pehle: awaaz → likhna → poora jawab likhna → phir bolna (~8–10 sec). Ab: jawab ~1 sec mein shuru
  - Naam suna nahi ki Gemini se judaav pehle se banna shuru (bolte bolte hi), taake pehla jawab bhi jaldi aaye
  - Naina ko wahi poori jaankari milti hai: accounts, trades, alerts, saar, set files, aapki di hui files, aur pichhli baat
  - Purane qaide waise hi: baat chalti rahe to har baat ka jawab; Naina ke jawab ke baad 10 sec khamoshi = phir naam bolna; Mute = mic band; Naina bolte waqt mic apni awaaz nahi sunta
  - Bhasha ka lock waise hi: doosri bhasha mein bolo to pehle usi bhasha mein poochhti hai; likhi hui baat aur agli awaaz wali baat usi bhasha mein
  - Awaaz se ".set file bana do" kaha to file pehle ki tarah chat mein likhi aati hai (Naina awaaz mein file nahi padhti)
  - Gemini Live na chale (key/had/net) to apne aap purana tareeqa; Meeting mode mein bhi purana (sirf likha jawab)
- Android: phone ka mic baat ke dauran awaaz seedhe page ko deta hai; naam bolte bolte hi pehchaan (naya APK chahiye — purane APK mein purana tareeqa chalta rahega)
- Windows/browser: koi naya install nahi — page apne aap naya ho jaata hai

## Version 7 — 2026-12-05 (Gemini key lagi + model sudhaar)
- Gemini key server (Cloudflare) par lag gayi — ab baat-cheet Gemini se, Workers AI sirf zaroorat par
- Baat-cheet ka model `gemini-2.5-flash` Google ne band kar diya tha → ab `gemini-3.6-flash`
- Awaaz ka token: Google ka naya format (`bidiGenerateContentSetup`) — purana `liveConnectConstraints` Google ab nahi maanta tha, isliye saaf awaaz shuru hi nahi ho rahi thi
- Awaaz ka token na mile to app ko Google ki asli wajah bhi milti hai (sirf code + chhota sandesh, key kabhi nahi) — galti pakadna aasaan

## Version 6 — 2026-12-05 (Jarvis jaisi saaf awaaz: Gemini Live)
- **Saaf, insaan jaisi ladki ki awaaz** — Jarvis wala tareeqa: text Gemini Live ko jaata hai, Gemini bolkar audio bhejta hai, app chalati hai. Windows, browser aur Android (app khuli ho tab) sab mein ek jaisi; device ki awaaz ki zaroorat nahi
  - Baat-cheet ke jawab, "Ji, boliye", aur alerts (app khuli ho tab) — sab Gemini awaaz mein, usi bhasha ke uchcharan ke saath
  - Gemini ki awaaz: "Kore" (ladki) — `GEMINI_VOICE` se badal sakte hain
  - Gemini na chale (key nahi / roz ki muft had khatam / net) to apne aap device ki awaaz (had khatam par 10 min, baaki par 1 min baad phir Gemini try)
  - Asli Gemini key sirf server par; app ko har baar ek baar chalne wala chhota token milta hai
- Android: app khud bol rahi ho to mic apni awaaz nahi sunta (setSpeaking)
- Android: screen band hone par aane wale alert pehle jaise phone ki awaaz mein (background mein Gemini nahi chal sakta)

## Version 5 — 2026-12-05 (lambi baat saaf)
- Lamba jawab ab chhote tukdon (vakya-vakya) mein bola jaata hai — Chrome/Edge lambi line beech mein kaat dete the, ab poora aur saaf sunai deta hai (website ke Jarvis demo jaisa)
- Agent Cloudflare par live: `https://naina-trade.nakhan1523.workers.dev` (branch `naina-build` se apne aap deploy)

## Version 4 — 2026-12-05 ("Naina" naam se baat + Mute)
- **"Naina" bolkar baat shuru** (sirf jab app khuli ho — phone aur Windows dono). Button dabane ki zaroorat nahi
  - Baat chalti rahe to har baat ka jawab, naam ki zaroorat nahi
  - Naina ke jawab ke baad **10 second khamoshi** = baat khatam, phir naam bolna padega
  - Bina naam wali baat (jab baat nahi chal rahi) par chup — kisi aur se baat ho rahi ho to beech mein nahi bolti
  - Sirf "Naina" bola to usi bhasha mein "Ji, boliye" (jaise "ਜੀ, ਦੱਸੋ"), phir agli baat sunti hai
  - Naina khud bol rahi ho (ya alert bol raha ho) tab mic apni hi awaaz nahi sunta
- **Mute button (🔇)** upar: dabate hi mic bilkul band, sirf alert aate hain. Dobara dabao to phir "Naina" sunne lagti hai
- **Battery:** sunna sirf app saamne khuli ho tab; app band/background mein jaate hi mic band. Mic pehle sirf awaaz ka zor dekhta hai — koi bole tabhi naam dhoondha jaata hai
- **Android:** naam phone par hi pehchaana jaata hai (Vosk, offline, Apache 2.0) — sirf "Naina" wali baat hi internet par jaati hai. Pehli baar ~40 MB apne aap download (client ko kuch nahi karna)
- **Windows/browser:** naam Edge/Chrome ki apni speech pehchaan se
- 🎤 button bhi chalta hai: dabao aur bina naam bolo
- Agent: naam hata kar baaki baat ka jawab; phone ne naam suna par Whisper ko naam nahi mila to chup; Whisper ke bekaar jumle ("Thank you." jaise) chhode jaate hain
- APK sirf aaj ke phones (arm64 / armv7) ke liye, taake chhoti rahe

## Version 3 — 2026-12-05 (bhasha + ladki ki awaaz)
- **Alerts English mein:** notification, alerts ki list, aur bolne wale alert sab English mein (jaise "Warning! Gold: error 10040, broker order and position limit reached"). Error ke matlab bhi English mein
- **Ladki ki awaaz apne aap:** browser/Windows mein naam se ladki ki awaaz chunti hai (jaise Swara, Neerja, Vaani, Sapna); Android mein phone ki ladki ki awaaz (ladke ki awaaz kabhi nahi). Bhasha ki awaaz phone mein na ho to download wali screen apne aap khulti hai
- **Baat-cheet kisi bhi bhasha mein:** Hindi, Punjabi, Kannada, Tamil, Telugu, Marathi, Gujarati, Bengali, Malayalam, Odia, English
  - Bol kar: awaaz record hokar Whisper (Workers AI) se likhi jaati hai, bhasha Whisper khud pehchaanta hai
  - Likh kar: lipi aur shabdon se bhasha pehchaan
  - **Bhasha lock:** shuruaat Hindi se; jo bhasha lock hai usi mein baat
  - **Har switch se pehle poochhna:** nayi bhasha mein baat aaye to usi bhasha mein "Kya aap <bhasha> mein baat karenge?" — Haan = switch + lock, Nahi = purani bhasha; phir asli sawal ka jawab
  - Jawab poora ek hi bhasha mein (trading shabd Buy/Sell/lot/floating/EA English mein reh sakte hain)
- **Jawab likh kar bhi aur bol kar bhi** (usi bhasha mein, ladki ki awaaz). Meeting mode mein awaaz band, sirf likha hua
- Android: mic se recording (pehle phone ka speech-to-text tha, ab Whisper — taake bhasha apne aap pehchaane); status notification English mein
- Baat-cheet tab mein abhi ki bhasha dikhti hai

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
