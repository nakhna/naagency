//+------------------------------------------------------------------+
//| NainaNewsData.mq5 — Script (v1)                                  |
//| MT5 ke apne Economic Calendar + candles se har BADI news ke baad |
//| bhav kitna hila, uski file banata hai. Sirf padhta hai — koi     |
//| trade nahi, koi setting nahi badalti.                            |
//| Chalane ka tareeka: kisi bhi chart par script daalo, OK dabao.   |
//| File: MQL5\Files\naina_news_history.json  (admin panel mein daalo)|
//+------------------------------------------------------------------+
#property script_show_inputs
#property version   "1.00"

input string InpSymbols    = "XAUUSD,EURUSD,GBPUSD"; // kin pairs ki halchal (broker ka naam jaisa ho, jaise XAUUSD.m)
input string InpCurrencies = "USD,EUR,GBP";          // kin currencies ki news
input int    InpFromYear   = 2015;                   // kis saal se
input bool   InpOnlyHigh   = true;                   // sirf bade asar wali news

string g_out = "";
int    g_rows = 0;

string Num(const double v, const bool has)
{
   if(!has || !MathIsValidNumber(v)) return "null";
   return DoubleToString(v, 6);
}

string Esc(string s)
{
   StringReplace(s, "\\", "\\\\");
   StringReplace(s, "\"", "\\\"");
   return s;
}

// release (server time) ke baad: [tf, up5, dn5, up15, dn15, up30, dn30, up60, dn60, close60] points mein
bool Moves(const string sym, const datetime t, string &res)
{
   double pt = SymbolInfoDouble(sym, SYMBOL_POINT);
   if(pt <= 0) return false;
   ENUM_TIMEFRAMES tfs[2] = {PERIOD_M1, PERIOD_M5};
   for(int k = 0; k < 2; k++)
   {
      MqlRates r[];
      int n = -1;
      for(int tries = 0; tries < 3 && n <= 0; tries++)
      {
         n = CopyRates(sym, tfs[k], t, t + 3600, r);
         if(n <= 0) Sleep(200);
      }
      if(n < 3) continue;
      if(MathAbs((double)(r[0].time - t)) > (k == 0 ? 120 : 600)) continue; // release ke paas ka candle nahi mila
      double p0 = r[0].open;
      int wins[4] = {5, 15, 30, 60};
      string s = (k == 0 ? "1" : "5");
      double hi = p0, lo = p0, last = p0;
      int w = 0;
      for(int i = 0; i < n && w < 4; i++)
      {
         if(r[i].time >= t + wins[w] * 60)
         {
            s += "," + IntegerToString((int)MathRound((hi - p0) / pt)) + "," + IntegerToString((int)MathRound((p0 - lo) / pt));
            w++;
            if(w >= 4) break;
         }
         hi = MathMax(hi, r[i].high); lo = MathMin(lo, r[i].low); last = r[i].close;
      }
      while(w < 4) { s += "," + IntegerToString((int)MathRound((hi - p0) / pt)) + "," + IntegerToString((int)MathRound((p0 - lo) / pt)); w++; }
      s += "," + IntegerToString((int)MathRound((last - p0) / pt));
      res = "[" + s + "]";
      return true;
   }
   return false;
}

void OnStart()
{
   string syms[], curs[];
   int ns = StringSplit(InpSymbols, ',', syms);
   int nc = StringSplit(InpCurrencies, ',', curs);
   for(int i = 0; i < ns; i++) { StringTrimLeft(syms[i]); StringTrimRight(syms[i]); SymbolSelect(syms[i], true); }
   long gmtOff = (long)(TimeTradeServer() - TimeGMT()); // broker ka abhi ka faasla (purane din mein 1 ghanta idhar-udhar ho sakta hai)
   datetime from = StringToTime(IntegerToString(InpFromYear) + ".01.01");
   datetime to = TimeTradeServer();
   g_out = "{\"v\":1,\"made\":" + IntegerToString((long)TimeGMT()) + ",\"syms\":[";
   for(int i = 0; i < ns; i++) g_out += (i ? "," : "") + "\"" + Esc(syms[i]) + "\"";
   g_out += "],\"rows\":[";
   for(int c = 0; c < nc; c++)
   {
      string cur = curs[c]; StringTrimLeft(cur); StringTrimRight(cur);
      MqlCalendarValue vals[];
      if(CalendarValueHistory(vals, from, to, NULL, cur) <= 0) { Print("Naina: ", cur, " ka calendar nahi mila (", GetLastError(), ")"); continue; }
      for(int i = 0; i < ArraySize(vals); i++)
      {
         if(IsStopped()) return;
         MqlCalendarEvent ev;
         if(!CalendarEventById(vals[i].event_id, ev)) continue;
         if(ev.type != CALENDAR_TYPE_INDICATOR) continue;
         if(InpOnlyHigh && ev.importance != CALENDAR_IMPORTANCE_HIGH) continue;
         if(!vals[i].HasActualValue()) continue;
         string mv = "";
         for(int s = 0; s < ns; s++)
         {
            string one;
            if(Moves(syms[s], vals[i].time, one)) mv += (mv == "" ? "" : ",") + "\"" + Esc(syms[s]) + "\":" + one;
         }
         if(mv == "") continue;
         g_out += (g_rows ? "," : "") + "{\"e\":\"" + Esc(ev.name) + "\",\"c\":\"" + cur + "\",\"t\":" + IntegerToString((long)vals[i].time - gmtOff)
                + ",\"a\":" + Num(vals[i].GetActualValue(), vals[i].HasActualValue())
                + ",\"f\":" + Num(vals[i].GetForecastValue(), vals[i].HasForecastValue())
                + ",\"p\":" + Num(vals[i].GetPreviousValue(), vals[i].HasPreviousValue())
                + ",\"m\":{" + mv + "}}";
         g_rows++;
         if(g_rows % 200 == 0) Comment("Naina: ", g_rows, " news ho gayi…");
      }
   }
   g_out += "]}";
   int h = FileOpen("naina_news_history.json", FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(h == INVALID_HANDLE) { Print("Naina: file nahi bani ", GetLastError()); return; }
   FileWriteString(h, g_out);
   FileClose(h);
   Comment("");
   Print("Naina: ", g_rows, " news likhi — MQL5\\Files\\naina_news_history.json. Ise admin panel mein daalo.");
   MessageBox("Naina: " + IntegerToString(g_rows) + " news ki file ban gayi.\nMQL5\\Files\\naina_news_history.json\nIse admin panel mein 'News ka itihaas' mein daalo.", "Naina", MB_OK);
}
