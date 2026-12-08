# Test Naina + sirf jaanchi hui cheez live — ek baar ka setup (lagbhag 10 minute)

## Ab kaam aise chalega
1. Main naya version `naina-build` par bhejta hoon.
2. GitHub saari jaanch chalata hai (~190). **Pass** hui to wahi version `naina-ready` ban jaata hai. **Fail** hui to laal nishaan, aage kuch nahi.
3. Wahi version **test Naina** (naina-test) par bhi chala jaata hai — upar laal patti "TEST NAINA". Aap 10 minute chala kar dekhte ho.
4. Aap "live kar do" kahte ho -> main sirf `naina-ready` wala version `naina-live` par bhejta hoon -> clients ka Naina badalta hai.

## Aapko Cloudflare mein 3 kaam (sirf ek baar)

### A. Live Naina ka branch badlo
Cloudflare dashboard -> **Workers & Pages** -> **naina-trade** -> **Settings** -> **Build** -> **Branch control**
- **Production branch:** `naina-build` ki jagah **`naina-live`** likho -> Save
- **Builds for non-production branches:** band (off) kar do
(`naina-live` abhi wahi version hai jo live chal raha hai — isse kuch nahi badlega.)

### B. Test Naina banao
**Workers & Pages** -> **Create** -> **Import a repository** -> GitHub -> `nakhna/naagency`
- **Project name:** `naina-test`
- **Production branch:** `naina-build`
- **Root directory (Advanced):** `agent`
- **Deploy command:** `npx wrangler deploy --env staging`
-> **Deploy**

### C. Test Naina mein Gemini ki chaabi
**naina-test** -> **Settings** -> **Variables and Secrets** -> **Add** -> Type **Secret**
- Name: `GEMINI_API_KEY` , Value: wahi Gemini key (aap khud daalna) -> Save

## Test Naina mein data (aapke apne VPS se)
Reporter v33 -> tray icon -> right click -> **"Test Naina ko bhi bhejo (chalu/band)…"** -> Haan.
Ek Hub Code dikhega (copy bhi ho jaata hai). `https://naina-test.nakhan1523.workers.dev/admin` kholo -> pehli baar admin banate waqt yahi Hub Code daalo.
Live Naina par iska koi asar nahi.

## Dhyan
- Test Naina aur live Naina Cloudflare ki muft had **saath** batte hain. Test kam chalta hai, isliye asar thoda.
- GitHub ki jaanch har push par ~10-15 minute leti hai (private repo mein mahine ke 2000 muft minute).
