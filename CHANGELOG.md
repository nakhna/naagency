# N.A. Agency Website — Changelog

## Version 27 (2026-12-11) — Website ab cinematic scroll film (film site version 3)
- Purani site (version 26) ki jagah nayi film site live. Purani site branch `backup/site-v26` me poori rakhi hai.
- Scroll se film aage/peeche, ruko to frame ruka rahe; 6 scene: raat ka shehar, ek business, website aur app banti hui,
  code, customer ki call ka jawab, phir N.A. AGENCY + "REQUEST A PRIVATE CONSULTATION" (form WhatsApp kholta hai).
- Purani site se bachi cheezein: WhatsApp/Facebook share tasveer (og.jpg) aur title, phone icon, Google ke liye business
  ki jaankari (pata sirf Uttar Pradesh, India), robots.txt. Sitemap me ab sirf home page.
- Purane pages (/hinglish/, /hi/, /ur/, /demo/) ab home page par le jaate hain (`docs/_redirects`).
- `src/` aur `build/` (purani site ka code) `main` se hataye; woh backup branch me hain. Film ke tools `film/` me.
- Film site ke apne version aur badlaav: `film/CHANGELOG.md`.

## Version 26 (2026-12-05) — Poori website me chalta background: sunehre zarre + awaaz ki lehrein
- Har hisse ke peechhe dheere upar uthte sunehre zarre (kuchh bade dhundhle gole bhi) aur awaaz jaisi sunehri lehrein.
- Sirf peechhe: likhai, card, button, photo, robot sab iske upar rehte hain; likhai ke aas-paas zarre/lehrein apne aap halke.
  Page jaise kaale hisson ka rang hata kar peechhe ki canvas dikhti hai; ivory aur alag rang wale hisson me unke rang ke upar,
  unki har cheez ke neeche ek parat lagti hai. Ivory hisson me zarre/lehrein kaanse rang ke.
- Ungli ya mouse ke paas se zarre hat jaate hain. Website bolti hai (Suniye ya Jarvis) to zarre aur lehrein tez chamakte hain.
- Halka: phone par kam zarre, dheema phone (lite) par aur kam, page chhupa ho to ruk jaata hai, "kam motion" setting par band,
  print me nahi aata. Pehle jaisa sab kaam (bhasha, Suniye, Jarvis, robot, menu) waise hi.

## Version 25 (2026-12-04) — Photos wala thodi der ka folder hataya
- Google Business Profile par 7 photos upload ho gayi (logo, cover aur 5 photos), isliye version 24 ka `/gbp/` folder
  aur `_headers` file hata di. Website ab bilkul version 23 jaisi hai (sirf version number badla).

## Version 24 (2026-12-04) — Google profile ki photos ke liye thodi der ka folder
- Website par `/gbp/` naam ka ek folder joda, jisme Google Business Profile ki 7 photos hain (logo, cover, website ke
  screenshots, Jarvis robot). Yeh website ke kisi page par nahi dikhti; sirf Google profile par upload karne ke liye hain.
- `_headers` file: sirf `/gbp/` ki photos doosri site (Google) se padhi ja sakein (CORS ki ijazat).
- Upload ke baad yeh folder aur `_headers` hata diye jayenge (agla version). Website ke dikhne ya kaam me koi badlaav nahi.

## Version 23 (2026-12-04) — Website se Deoria hataya: "aapki dukaan ki apni tech team"
- Website par ab kahin bhi Deoria nahi likha hai. Jahan likha tha, wahan aisi lines hain jo kisi bhi shehar ke client ko
  apni lagein (chaaron bhasha me):
  - Hero: "Website · App · AI voice assistant — aapki dukaan ki apni tech team". Neeche: "Subah shutter uthane se raat ka
    hisaab milane tak: website, mobile app aur Hindi me bolne wala Jarvis…"
  - Services: "Hum kya banate hain — aapki dukaan ke naap ka, aapke naam se".
    Website wala hissa: "Website design — mohalle se poore shehar tak, grahak aapko dhoondh lein".
  - Sawaal-jawaab: "Mujhe website ya app banwani hai, shuru kaise karun?" aur "Aap mere shehar me nahi hain, phir bhi kaam
    ho jayega?" (naya jawab: saari baat phone/WhatsApp par, likhit plan, har kadam par manzoori, launch ke baad bhi saath).
  - Jarvis demo: "Aaj bahar 18° hai…", phone me "Kal halki thand rahegi.", namoone ki website ab sirf "Sharma Sweets".
  - Footer: "Aapki dukaan ki apni tech team — website design, …".
- Pata: ghar ke pate ki jagah ab sirf "N.A. Agency, Uttar Pradesh, India". Pate wale card par bada shabd "U.P." (pehle "Deoria").
- Sampark form me "Shehar" ka khana ab khaali aata hai (pehle usme "Deoria" bhara rehta tha).
- Jo screen par nahi dikhta, wahan bhi: browser tab ka naam aur share title ab "N.A. Agency | …", Google ke liye description
  aur business ki jaankari (pata ab sirf Uttar Pradesh, India), aur film page ka footer.
- WhatsApp par link bhejne par dikhne wali photo me ab sirf "N.A. Agency" (pehle "N.A. Agency · Deoria").
- "Google par dekhein" button pehle jaisa hai.

## Version 22 (2026-12-04) — Naya live pata: naagency.nakhan1523.workers.dev
- Website Cloudflare par `https://naagency.nakhan1523.workers.dev/` par live hui (pehle pata naagency.pages.dev socha tha).
  Isliye site ko naye pate se dobara banaya.
- Jo cheezein pate par tiki thi, ab naye pate par hain: Google ko asli pata batane wali line (canonical) aur bhasha wale
  pages ke link, sitemap aur robots.txt, WhatsApp/Facebook par link bhejne par dikhne wali tasveer, browser tab ka icon,
  aur Google ke liye business ki jaankari.
- Live site par bhasha badalne par ab us bhasha ka apna page khulta hai (/hinglish/, /hi/, /ur/) aur dobara aane par
  wahi bhasha khulti hai. Pehle purane pate ki wajah se bhasha usi page par badal jaati thi aur yaad nahi rehti thi.
- Design aur kaam me koi badlaav nahi.

## Version 21 (2026-12-04) — Robot ka naya roop: robot chehra, insaani bhav
- Sunehra gola sar wahi hai. Ab kaale visor (chehre ki kaali patti) me insaan jaisi aankhein hain (safed hissa,
  putli aur chamak), bhauhen, gaalon par halki taambe jaisi laali aur muskaan.
- Bolte waqt muskaan ki jagah khula munh hilta hai. Bolte waqt, sandesh dikhate waqt aur haath hilate waqt bhauhen thodi upar uthti hain.
- Haath: kandhe aur kohni par gol jod, dastane jaise panje me teen ungliyan aur angootha. Pair: ghutne ka jod aur joote.
- Sar ki chamak ab sar ke andar hi rehti hai (pehle uska ek tukda sar ke upar ke kinare se bahar dikhta tha).
- Sharir ab chauda-gol ki jagah thoda lamba hai. Isliye chaudai kam ki, taaki robot utni hi khaali jagah me aaye:
  computer par robot lagbhag 72px chauda, 116px lamba (pehle 84 x 101); phone par 40 x 65 (pehle 50 x 60).
  Suniye wala robot computer par 58 x 94 (pehle 66 x 79), phone par 40 x 65 (pehle 46 x 55).
- Phone par hisse ke upar ki khaali patti chhoti ho to robot us patti me pura aane jitna chhota ho jaata hai,
  taaki pehle ki tarah likhai na dhake.
- Baaki sab pehle jaisa: chal kar aana, ishara, sandesh, tap par padh kar sunana, Suniye me shabd ke saath chalna, aankh jhapakna.

## Version 20 (2026-12-04) — Suniye ke waqt robot shabd-shabd ke saath chalta hai
- Jis shabd par awaaz chal rahi hai, us shabd ke peeche halki sunehri patti aati hai.
- Robot chal kar us shabd ke paas jaata hai aur us par ishara karta hai. Shabd aage badhe, line badle ya
  agla vakya shuru ho, to robot chal kar wahan pahunchta hai (chalte waqt pair aur haath hilte hain, aankhein
  jaane ki disha me dekhti hain).
- Har naye vakya par robot kabhi shabd ke daayein, kabhi baayein jaata hai, taaki lage wo poori website me ghoom raha hai.
- Robot shabd ke upar wali (padhi ja chuki) line par khada hota hai, aage ki likhai nahi dhakta. Upar jagah na ho to neeche se ishara.
- Phone par bhi yahi (chhota robot). Pehle phone par robot neeche kone me khada rehta tha.
- Kaunsa shabd bola ja raha hai: jo browser batata hai wahan bilkul sahi shabd; jo nahi batata wahan bolne ki raftaar se andaza.
  Hinglish page par awaaz Hindi padhti hai, isliye wahan shabd andaze se aage badhta hai.

## Version 19 (2026-12-04) — Awaaz na hone par robot ki galti theek
- Kuchh jagah phone ki padhne wali awaaz nahi hoti (misal: Claude app ke andar khula preview, Facebook/Instagram ke
  andar khulne wala browser). Wahan Suniye button pehle ki tarah chhupa rehta hai.
- Galti: aisi jagah robot par tap karne se script me error aata tha. Ab wahan robot sirf sandesh dikhata hai,
  "Mujhe tap karein…" wali line nahi aati, aur tap par kuchh nahi hota.

## Version 18 (2026-12-04) — Jarvis robot aur Novu ki 6 cheezein
**Jarvis robot (code se bana 2D character, sunehra gola, chehra, haath-pair):**
- Har hisse ki khaali jagah par chal kar aata hai, us taraf ishara karta hai aur chhota sandesh dikhata hai
  (chaaron bhasha me). Misal, Demo ke paas: "Kisi bhi sawaal par tap kijiye, main jawab dunga."
  Jagahein: hero (dukaan chunne ke paas), Pareshani, Dukaan Jarvis (phone ke paas), Hisaab, Farak, Demo, Sawaal, Sampark.
- Us par tap karne se wo us hisse ko padh kar sunata hai (Suniye wali awaaz). Urdu page par tap se awaaz nahi.
- Phone par chhota robot har hisse ke upar ki khaali patti me aata hai, likhai nahi dhakta. Phone par hero me nahi aata.
- Suniye chalu ho to ek robot padhi ja rahi line ke paas, page ke kinare ki khaali jagah me chal kar jaata hai,
  usi taraf ishara karta hai aur bolte waqt uska munh chalta hai. Jagah kam ho to neeche-baayein kone me khada rehta hai.
  Suniye band karne par haath hila kar chala jaata hai. Us waqt baaki robot chhup jaate hain.
- Har robot pehli baar dikhne par ek hi baar chal kar aata hai. Sandesh 7 second dikhta hai; computer par mouse le jaane par phir.
**Novu se:**
1. Footer me bada naam "N.A. AGENCY", poori chaudai me, sunehra; akshar ek-ek karke uthte hain.
2. Film grain: poore page par bahut halke hilte daane. Kamzor phone aur "kam hilna-dulna" par band.
3. Phone ka menu ab poori screen par: bade link "01 Home, 02 Services…" ek-ek karke uthte hain. Esc se band.
4. Naya hissa "Har dukaan ka apna Jarvis": chaaron dukaanon (Raju Dhaba, Sharma Kirana, City Medical, Style Point)
   ki phone screens ki sarakti patti. Apne aap dheere sarakti hai, mouse se kheench sakte hain, chhoone par ruk jaati hai.
5. Smooth scroll sirf computer par (Lenis library, jsDelivr se). Phone, kamzor device aur "kam hilna-dulna" par nahi.
6. Asli video scene ka dhaancha: `src/scene/scene.mp4` rakh kar build chalane par video ke 120 frame ban jaate hain
   aur hero ke baad ek hissa scroll ke saath video aage-peeche chalata hai. Video nahi hai to yeh hissa chhupa rehta hai.
- Footer ke neeche jagah badhayi, taaki tairte button bade naam ko na dhakein.

## Version 17 (2026-12-03) — Embers page se 3 achhi cheezein
- Rang (3 number wala "mel"): button aur heading ka sona wahi. Peeche ka kaala ab thoda garam (#121110, #191512, #1F1815),
  likhai ka safed thoda garam (#EDE3DA). Headings ke upar ki chhoti lines (kick) ab taambe (copper #C5794B) rang me;
  halke hisson me gehra taamba (#9C5A34) taaki padhne me saaf rahe. Film page par bhi yahi rang.
- Parde se nikalti likhai: har section ki badi heading ab ek chhupi kinari ke peeche se upar sarak kar aati hai
  (pehle ghoomkar aati thi). Cards ka ghoomne wala effect pehle jaisa. "Kam hilna-dulna" setting par yeh band.
- Hero ke neeche 01-04 patti: "01 Website, 02 App, 03 Jarvis, 04 Google profile", har ek ke saath chhoti line aur
  taambe ki patli rekha. Lines ek-ek karke neeche se nikalti hain. Bade computer screen (1100px+ chauda, 880px+ ooncha)
  par hero ke andar neeche; chhote laptop, tablet aur phone par hero ke theek baad alag patti (phone par 2x2).
- Embers ki tasveerein/video nahi li (kisi aur ke Higgsfield account ki hain). Ek scroll par poora page badalne wala tareeka bhi nahi.

## Version 16 (2026-12-03) — Salon (men's salon) bhi dukaan ke chunaav me
- "Aapki dukaan kya hai?" me chautha button: Salon (kainchi ka nishaan), hero aur Pareshani hisse dono jagah.
- Salon chunne par, baaki dukaanon ki tarah, chaaron bhasha me badalta hai:
  1. Hero heading ("Aapka salon, ab aapki awaaz sunega") aur neeche ki line.
  2. Pareshani ke 6 cards: itwaar ki bheed, booking karke na aana, dopahar ki khaali kursi,
     kaarigar ka hisaab, purane grahak ka na lautna, wax/colour/blade khatam.
  3. Dukaan Jarvis hissa: "aapka receptionist", 5 features (online appointment, WhatsApp yaad-dahani,
     kaarigar ka hisaab, grahak wapas bulana, bolkar poochhiye) aur phone screen "Style Point Salon".
  4. Calculator: salon ke shuruaati aankde (maal ₹500, udhaar ₹500, roz 4 grahak laute, bill ₹200, 1 ghanta)
     aur misal ("Hair colour, wax, cream, shampoo…").
  5. Demo: naya "Salon" tab, 12 sawaal-jawab (booking, agla grahak, khaali slot, kamai, kaarigar ka commission,
     30 din se na aaye grahak, offer bhejna, stock, shaadi season, bikri badhana). Jarvis Hindi/English me bolta hai.
- Enquiry form ke "Business ka type" me "Salon" jodaa.
- Pareshani hisse ki upar wali line ab: "Dukaan, restaurant, kirana, medical store aur salon ke liye".
- Suniye button salon ke text ko bhi Hinglish page par Hindi me padhta hai.

## Version 15 (2026-12-03) — "Suniye" button: website padhkar sunana
- Naya tairta button "Suniye", WhatsApp button ke theek upar (phone par gol button, computer par naam ke saath).
  Dabane par screen par jo dikh raha hai, wo upar se neeche padhkar sunata hai. Phir neeche scroll karke rukne par
  jo naya dikhta hai, wo padhta hai. Dobara dabane par ("Rokiye") band.
- Bhasha: English page par English awaaz; Hindi aur Hinglish page par Hindi awaaz (Hinglish page par Hindi wala text
  padha jaata hai, taaki uchcharan sahi rahe). Urdu page par yeh button nahi hai.
- Jo hissa padha ja raha hai, uske charon taraf sunehri rekha dikhti hai.
- Ek hi cheez do baar nahi padhta. Wo screen se poori hat kar wapas aaye, tabhi dobara padhta hai.
- Padhte waqt agar wo hissa screen se hat gaya (scroll kar diya), to wahin rukkar naye dikhne wale hisse padhta hai.
- Nahi padhta: menu, buttons, form ke khaane, phone ke namoone, Jarvis demo ki chat, chalti patti.
- Jarvis demo ka sawaal ya mic dabate hi Suniye apne aap band ho jaata hai, taaki do awaazein saath na bolein.
- Phone me us bhasha ki awaaz na mile to chhota sandesh: "Is phone me Hindi awaaz nahi mili."
- Awaaz visitor ke phone/computer ki apni hoti hai (free). Har phone par thodi alag sunayi de sakti hai.

## Version 14 (2026-12-03) — Cloudflare Pages par live karne ki taiyaari
- Website ka pata (SITE) `https://nakhna.github.io/naagency/` se badal kar `https://naagency.pages.dev/` kiya.
  Iska asar: canonical, hreflang, share (OG) tasveer, sitemap, robots, bhasha badalne wale link aur film page ke link.
- Website ke kaam ya dikhawat me koi badlaav nahi.

## Version 13 (2026-12-03) — Cinematic film demo page
- Naya alag page `demo/` (src me `src/demo.html`): "Awaaz se hisaab tak".
  Scroll karne par film aage chalti hai, upar scroll karne par peeche. Koi video file nahi, sab code se bana hai,
  isliye page halka hai aur phone par bhi chalta hai.
- Film ke 7 hisse: sunehra bindu → dukandar ki awaaz ki lehar (bole gaye shabd ek-ek karke chamakte hain) →
  kan judkar phone bante hain, "Jarvis sunta hai" → order khud likh jaata hai → bill WhatsApp par jaata hai
  (sunehri dhaara grahak ke sandesh tak) → udhaar khaata aur reminder → raat ka hisaab (₹18,450 ginti, bars, sunehra ghera).
- Film ke baad asli page: "Ye film nahi, website hai", 3 baatein, WhatsApp button aur "Poori website dekhiye".
- Chaaron bhasha (Hinglish, हिंदी, English, اردو; Urdu me ulti disha). Bhasha main website se saath aati hai (`?l=`),
  aur page par badli bhi ja sakti hai.
- Main website ke "Demo" hisse ke neeche ek link: "Cinematic film dekhiye" (chaaron bhasha me).
- Build: `demo.html` ko `docs/demo/index.html` me daalta hai, sitemap me bhi jodta hai.
- Kam taaqat wale phone par kan kam aur 30 frame; "kam hilna-dulna" setting wale ke liye apne aap chalne wali halchal band.

## Version 12 (2026-12-03) — Har dukaan ko apni website lage
- Naya chunaav "Aapki dukaan kya hai?": Restaurant / Kirana / Medical store (+ "Sab" wapas aam roop ke liye).
  Hero me aur "Pareshani" hisse ke upar, dono jagah. Chuni hui dukaan us browser me yaad rehti hai.
- Dukaan chunne par yeh hisse us dukaan ke hisaab se badalte hain (chaaron bhasha me):
  1. Hero heading (typewriter dobara likhta hai, jaise "Aapki kirana dukaan, ab aapki awaaz sunegi") aur neeche ki line.
  2. Pareshani wale 6 cards — har dukaan ke apne (restaurant: rush, table, KOT; kirana: udhaar, expiry, phone order;
     medical: batch, rack, distributor, parcha).
  3. Dukaan Jarvis hissa: chhoti line, heading, jaankari, 5 features, aur phone ki screen
     (Raju Dhaba ke order / Sharma Kirana ka bill aur udhaar / City Medical ki expiry aur rack). 3D phone bhi wahi screen dikhata hai.
  4. Calculator: us dukaan ke hisaab se shuruaati aankde aur misal (jaise medical: "Expire dawa, syrup, ORS…").
  5. Demo: seedha us dukaan ke sawaal khulte hain.
- Phone par hero chhota kiya (upar ki chhoti line aur doosra button chhupaya, niche jagah badhayi) taaki chunaav ke saath sab fit ho.
- Badle gaye cards par bhi 3D scroll effect chalta hai.

## Version 11 (2026-12-03) — Live hone ki taiyari
- Har bhasha ka alag page (SEO): English `/` (mukhya), Hinglish `/hinglish/`, Hindi `/hi/`, Urdu `/ur/`.
  Har page me us bhasha ki likhai pehle se HTML me hai (Google padh sake), apna title, description,
  canonical aur hreflang link. Bhasha menu ab us bhasha ke page par le jaata hai.
  Jo visitor pehle koi bhasha chun chuka hai, mukhya page kholne par seedha usi bhasha ke page par jaata hai.
- FAQ ka structured data har page par usi bhasha me; services ki list bhi us bhasha me (Google ke liye).
- Share wali tasveer (og.jpg, 1200×630) — WhatsApp/Facebook par link bhejne par sunehra card dikhega.
- Browser tab ka sunehra "NA" icon (favicon) aur iPhone home-screen icon.
- sitemap.xml (chaaron page, hreflang ke saath) aur robots.txt.
- Naya enquiry form (Sampark hisse me): naam, shehar, business ka type, kya chahiye, sandesh →
  "WhatsApp par bhejein" dabate hi poora sandesh aapke WhatsApp par. Chaaron bhasha me.
- "Google par dekhein" button (Sampark aur footer me) — aapki Google Business Profile ka link.
- Halka mode: kam RAM/CPU wale phone ya data-saver par Jarvis animation 30 frame/second, kam kan,
  aur mehenge blur effect band — taaki sasta phone atke nahi.
- Sudhaar: anuvaad aur demo ke buttons ke attribute ka takraav theek kiya (data-t).
- Code ka dhancha: `src/index.html` (asli file), `build/` (page banane ka script), `docs/` (live website).

## Version 10 (2026-12-03) — 4 bhasha: Hinglish, Hindi, English, Urdu
- Bhasha chunne ka menu (globe icon): upar menu me (computer par) aur niche-baayein hamesha dikhne wala (phone aur computer dono).
  Visitor ki chuni bhasha us browser me yaad rehti hai.
- Poori website ka anuvaad 4 bhasha me: saari headings, likhai, pareshani cards, services (3D phone wala hissa),
  Dukaan Jarvis features, calculator ke sawaal aur ikaiyan, farak list, kadam, FAQ, sampark, footer, chips aur chalti patti,
  typewriter heading.
- Demo: 36 sawaal-jawaab chaaron bhasha me. English me Jarvis English me bolta aur sunta hai;
  Hinglish, Hindi aur Urdu me Hindustani awaaz me bolta hai (Urdu ki alag awaaz zyadatar phones me nahi hoti).
- Urdu: Nastaliq font, aur page daayein-se-baayein (RTL) — hero me text daayein aur Jarvis gola baayein,
  services hisse me bhi text daayein aur phone baayein.
- Fonts: Devanagari ke liye Tiro Devanagari Hindi + Mukta, Urdu ke liye Noto Nastaliq Urdu
  (sirf tab download hote hain jab us bhasha ke akshar dikhte hain).
- SEO: title, description, Open Graph aur Google structured data ab English me (Google par zyadatar English me search hota hai).
- Pehle (version 9 ke baad) ka ek-button Hindi switch is menu se badal diya gaya.
- Phone ke andar ki namoona screens (bill, order) jaan-boojhkar Hinglish me hi hain.
- Default bhasha abhi Hinglish hai.

## Version 9 (2026-12-03) — Luxury redesign + SEO + bechne wali wording
- Poori website naye "Onyx & Champagne" luxury rang me: gehra kaala (onyx), sunehra champagne gold, ivory.
  Services ke liye jewel rang (emerald, sapphire, burgundy, bronze, plum). Heading font Cormorant Garamond, text Geist.
  Purane fonts (Unbounded, Hind) aur purane rang (aqua/violet) poori tarah hata diye — file naye sire se likhi gayi.
- Jarvis hero: wahi animation, ab sone jaisa gola aur sunehre ghere. Typewriter heading ka doosra hissa sunehra italic.
- SEO:
  - Naya title aur meta description (Deoria, website, app, AI voice assistant, billing, GST, QR order).
  - Open Graph tags (WhatsApp/Facebook par link share karne par sahi title).
  - Google ke liye structured data: ProfessionalService (naam, pata, phone, samay, services, area) aur FAQPage.
  - Har hisse me keyword wali chhoti line (jaise "Website design — Deoria aur poora UP").
  - Services ki poori jaankari screen-reader/Google ke liye chhupi list me bhi.
  - Footer me naam, pata, phone (local SEO ke liye ek jaisa).
- Naye hisse:
  1. "Kya yeh pareshani aapki bhi hai?" — 6 roz ki pareshaniyan aur har ek ka hal.
  2. "Aapka chhupa hua nuksaan" — calculator: expire maal, doobta udhaar, khaali lautte customer, hisaab ka samay;
     mahine/saal ka nuksaan aur ghante sone ke bade number me.
  3. "Alag-alag banwaate, to kya hota?" — alag logon se vs N.A. Agency, aamne-saamne.
  4. "Aapke sawaal, seedhe jawab" — 7 FAQ, khulne-band hone wale.
  5. Har page par niche-daayein sunehra WhatsApp button.
- Hisson ka kram: Hero → Pareshani → Services (3D phone) → Toofan → Dukaan Jarvis → Nuksaan calculator →
  Ek chhat ke neeche (ghere) → Farak → Kaise kaam hota hai → Demo → FAQ → Sampark → Footer.
- Phone par: Jarvis gola thoda upar, aur Dukaan Jarvis hisse me phone text se pehle (taaki utarte waqt text par na aaye).
- Saare purane features (3D phone ka safar, bolne wala demo 36 sawaal, ghoomte ghere, typewriter, WhatsApp number) chalte hain.
- Koi nakli aankda, review ya daam nahi daala; calculator sirf visitor ke apne aankdon se hisaab lagata hai.

## Version 8 (2026-12-03)
- Neeche ke teen hisse "About the founders" prompt ke andaaz me naye banaye:
  halka background (#F0F5F7), gehra neela-hara text (#154359), bade UPPERCASE heading baayein,
  jaankari daayein, kate kono (chamfer) wale cards patli safed kinari ke saath, beech wale card neeche khiske hue (staggered),
  bade number neele gradient me, aur chhote kate-kone wale teer button wale link.
  1. "Kaise kaam hota hai": 4 cards (01 Baat-cheet, 02 Plan aur design, 03 Banana aur test, 04 Launch aur saath), har card ki apni line drawing.
  2. "Jarvis se baat karein" (demo): kate-kone wale tabs, kate-kone wali Jarvis screen, sawaal 2 column ke kate-kone wale button.
  3. "Apna project shuru karein": 3 cards — Deoria (pata), +91 78601 99955 (phone/WhatsApp), 10–7 (samay);
     WhatsApp aur Call ke teer wale link.
  - Footer bhi halke rang me.
- Hisson ka kram: ... Ek nazar → Kaise kaam hota hai → Demo → Sampark.
- Sudhaar: version 5 me demo ki baat-cheet ke bubble ka style galti se hat gaya tha; ab wapas theek hai.
- Prompt ke "7+ years / 15000+ / 120+" jaise aankde aur photos nahi liye; apni asli jaankari aur apni drawings lagayi.
- Upar ke saare hisse (Jarvis hero, 3D phone, ghoomte ghere) version 7 jaise hi hain.

## Version 7 (2026-12-03)
- Marketeam prompt ki cheezein apne andaaz me mila di:
  - Hero heading ab typewriter ki tarah ek-ek akshar likhi jaati hai (pehla hissa safed, baaki aqua), chamakta cursor ke saath.
    Likhai poori hone ke baad button aur pata dikhte hain.
  - "Apna project shuru karein" button ke chaaron taraf ghoomti rangeen border; mouse le jaane par aqua rang andar bhar jaata hai.
  - Naya hissa "Aapki dukaan ki poori digital duniya, ek hi jagah se" (Dukaan Jarvis ke baad, Demo se pehle):
    4 dheere ghoomte gol ghere, unpar chamakte service icons (mic, website, app, dukaan, Google star) jo udkar aate hain,
    beech me ginti 0 se 5 ("Services, ek chhat ke neeche"), ghoomti border wala "Project shuru karein" button,
    "Noor" naam wala cursor badge (sirf computer par), aur neeche lagataar chalti patti (Website, App, Jarvis, GST bill, UPI...).
- Marketeam ke logon ki photo, "20k+" aur partner logo nahi liye — unki jagah apne kaam ke icons aur asli ginti.
- Baaki sab version 6 jaisa hi hai.

## Version 6 (2026-12-03)
- Upar ka Jarvis hero (version 5) bilkul waisa hi rakha.
- Naya: ek hi 3D phone poore page par scroll ke saath safar karta hai (Woofle prompt ke andaaz me):
  1. Hero ke baad daayein se ghoomta hua udkar aata hai.
  2. "Hum kya banate hain" hissa screen par ruk jaata hai (pinned). Har service par phone 180° palatta hai
     aur uski screen par us service ka namoona dikhta hai: Jarvis, Website, App, Dukaan ka AI assistant, Online reputation.
  3. Har service ka apna rang; rang badalne par naya rang phone ke peeche se gol ghere me failta hai.
     Bada outline number 01–05 aur 5 progress lakeerein.
  4. "Ek hi jagah, sab kuch" hissa: phone ghoomta hai aur aas-paas Website, App, GST bill, UPI jaise chips udte hain.
  5. Phir phone "Dukaan Jarvis" hisse me apni jagah par theek se utar jaata hai, Raju Dhaba ke order dikhata hua.
- Hisson ka naya kram: Hero → Services (pinned) → Toofan → Dukaan Jarvis → Demo → Kaise kaam hota hai → Sampark.
- Purani service cards ki grid hata di (wahi jaankari ab pinned hisse me hai). Bina JavaScript ke bhi Dukaan Jarvis ka phone dikhta hai.
- Baaki hisse (demo, kadam, sampark, WhatsApp number) version 5 jaise hi hain.

## Version 5 (2026-12-03)
- Upar ka hissa (hero) naye "liquid glass" andaaz me: poori screen, Geist font.
- Background video ki jagah poori screen par chalta hua Jarvis: chamakta gola, bolti lehrein (bars),
  ghoomte HUD gol ghere, failti awaaz ki lehrein aur chamakte kan. Koi video file nahi, isliye halka aur tez.
- Menu: sheeshe ki patti (Home, Demo, Services, Dukaan Jarvis, Sampark) + WhatsApp (sheesha) aur
  "Baat karein" (safed) button. Phone par ☰ button se sheeshe ka menu khulta hai.
- Heading, line aur do button neeche-baayein: "Apna project shuru karein" (safed), "Jarvis se baat karein" (sheesha).
- Purana chipka (sticky) menu aur purane hero ki namoona chat hata di (demo wala hissa neeche pehle jaisa hai).
- Hero screen se bahar ho to Jarvis animation ruk jaata hai (battery bachane ke liye); "kam animation" setting par ruka rehta hai.
- Baaki saare hisse version 4 jaise hi hain.

## Version 4 (2026-12-03)
- Naya 3D scroll effect: neeche scroll karne par har hissa (headings, service cards, kadam,
  demo screen, sawaal list, phone namoona, sampark cards) daayein se 3D me ghoomte hue
  apni jagah aata hai. Upar scroll karne par ulta jaata hai.
- Ek hi row ke cards thode-thode antar se ek ke baad ek aate hain.
- Jinke phone/computer me "kam animation" setting on hai, unke liye effect band rehta hai.
- Baaki sab version 3 jaisa hi hai.

## Version 3 (2026-12-03)
- Phone/WhatsApp number joda: +91 78601 99955.
- "WhatsApp karein" button ab is number par WhatsApp kholta hai (pehle se likha sandesh ke saath).
- "Call karein" button is number par call lagata hai; Sampark me number dikhta hai.
- Baaki sab version 2 jaisa hi hai.

## Version 2 (2026-12-03)
- Naya hissa "Jarvis se baat karke dekhein" (#demo), hero ke turant baad.
- Teen dukaan: Restaurant, Kirana, Medical store — har ek ke 12 sawaal-jawaab (namoona aankde).
- Sawaal ka button dabane par Jarvis Hindi awaaz me bolkar jawab deta hai, gola chamakta hai.
- Mic button: bolkar poochh sakte hain (Chrome me). Pehchaana sawaal na mile to Jarvis bata deta hai ki yeh demo hai.
- Menu me "Demo" link joda; hero ka doosra button ab "Jarvis se baat karein" (#demo) par le jaata hai.
- Baaki saare hisse version 1 jaise hi hain. Phone number abhi bhi khali hai.

## Version 1 (2026-12-03)
- Pehla version: ek page ki website (Hinglish).
- Hissa: upar menu, hero (chamakta voice gola + namoona baat-cheet), 5 services
  (Jarvis, Website, App, Dukaan ka AI assistant, Online reputation),
  "Kaise kaam hota hai" ke 4 kadam, Dukaan Jarvis product ka hissa (phone namoona),
  Sampark (pata, phone/WhatsApp, samay), footer.
- Phone par aur computer par dono ke liye taiyar; dark aur light dono theme.
- Phone number abhi khali hai: index.html me script ke upar PHONE aur PHONE_SHOW bharna hai.
