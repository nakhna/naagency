# NainaNewsData script — kaise chalayein (sirf aapke apne VPS par, saal mein 1-2 baar)

1. `NainaNewsData.mq5` ko MT5 ke `MQL5\Scripts` folder mein rakho (File → Open Data Folder → MQL5 → Scripts).
2. MetaEditor mein kholo aur **Compile** dabao (F7).
3. MT5 mein Navigator → Scripts → **NainaNewsData** ko kisi bhi chart par kheencho.
4. Inputs mein pair ke naam apne broker jaise likho (jaise `XAUUSD` ya `XAUUSD.m`), phir **OK**.
5. Kaam poora hone par message aayega. File bani: `MQL5\Files\naina_news_history.json`
6. Admin panel → **News ka itihaas** → file chuno → **File daalo**.

Misal: 2015 se ab tak, USD/EUR/GBP ki saari badi news ke baad gold, euro aur pound 5, 15, 30 aur 60 minute mein kitna upar/neeche gaye.

Dhyan: script koi trade nahi karti, koi setting nahi badalti. Pehli baar purani 1-minute candles download hone mein der lag sakti hai.
Andaza (forecast) ka data May 2017 se hai, isliye "aankda andaze se upar/neeche" wala hisaab usi se.
