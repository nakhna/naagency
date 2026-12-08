//+------------------------------------------------------------------+
//| NainaEvents.mqh  v1 — EA khud Naina ko bataye ki usne kya kiya aur kyun
//| N.A. Agency
//|
//| Kaise lagayein (3 line):
//|   1) Ye file  MQL5\Include\  mein rakhein
//|   2) EA ke upar:            #include <NainaEvents.mqh>
//|   3) OnInit() mein:         NainaInit(MagicNumber);
//|
//| Phir jahan bhi EA koi faisla le, ek line likhein. Misal:
//|   NainaEvent("close", "Chakki ne Buy 30 kaati, cycle target poora", 49, "Partial=OFF;Cross=OFF;Solo=OFF");
//|   NainaEvent("skip",  "Partial nahi chala kyunki Cross aur Solo OFF the", 49);
//|   NainaEvent("open",  "Sell S3 khola, lot 0.04", 49);
//|   NainaEvent("warn",  "Spread 80 se upar — nayi entry roki");
//|
//| kind:   open / close / skip / decision / warn / info  (koi bhi chhota shabd chalega)
//| cycle:  cycle number (na ho to -1)
//| fields: "Naam=Value;Naam=Value" — us waqt ki zaroori settings / halat
//|
//| Kya hota hai: har ghatna  MQL5\Files\Naina\  mein ek line ban kar likhi jaati hai.
//| Naina Reporter wahan se turant utha kar Naina tak pahunchata hai. Internet / WebRequest
//| ki zaroorat EA ko nahi. Strategy Tester mein kuch nahi likha jaata.
//+------------------------------------------------------------------+
#ifndef NAINA_EVENTS_MQH
#define NAINA_EVENTS_MQH

long   g_naina_magic = 0;
bool   g_naina_on    = true;

//--- JSON ke liye text saaf karna
string NainaEsc(string s)
  {
   string o = "";
   int n = StringLen(s);
   for(int i = 0; i < n; i++)
     {
      ushort c = StringGetCharacter(s, i);
      if(c == '\\')      o += "\\\\";
      else if(c == '"')  o += "\\\"";
      else if(c == '\n') o += " ";
      else if(c == '\r') o += " ";
      else if(c == '\t') o += " ";
      else if(c < 32)    continue;
      else               o += ShortToString(c);
     }
   return o;
  }

string NainaDay(datetime t)
  {
   MqlDateTime d;
   TimeToStruct(t, d);
   return StringFormat("%04d%02d%02d", d.year, d.mon, d.day);
  }

//--- 7 din se purani files hatao
void NainaCleanup()
  {
   string name;
   long h = FileFindFirst("Naina\\ev_*.jsonl", name);
   if(h == INVALID_HANDLE)
      return;
   string keep = NainaDay(TimeGMT() - 7 * 86400);
   do
     {
      string day = StringSubstr(name, 3, 8);
      if(StringLen(day) == 8 && day < keep)
         FileDelete("Naina\\" + name);
     }
   while(FileFindNext(h, name));
   FileFindClose(h);
  }

//--- OnInit mein ek baar
void NainaInit(long magic)
  {
   g_naina_magic = magic;
   g_naina_on = !(bool)MQLInfoInteger(MQL_TESTER) && !(bool)MQLInfoInteger(MQL_OPTIMIZATION);
   if(!g_naina_on)
      return;
   FolderCreate("Naina");
   NainaCleanup();
  }

//--- Ek ghatna likho
bool NainaEvent(string kind, string text, long cycle = -1, string fields = "")
  {
   if(!g_naina_on)
      return false;
   datetime now = TimeGMT();
   string line = StringFormat("{\"ts\":%I64d,\"acc\":%I64d,\"ea\":\"%s\",\"magic\":%I64d,\"sym\":\"%s\",\"kind\":\"%s\",\"cycle\":%I64d,\"text\":\"%s\",\"f\":\"%s\"}",
                              (long)now, AccountInfoInteger(ACCOUNT_LOGIN), NainaEsc(MQLInfoString(MQL_PROGRAM_NAME)), g_naina_magic,
                              NainaEsc(_Symbol), NainaEsc(kind), cycle, NainaEsc(text), NainaEsc(fields));
   string file = StringFormat("Naina\\ev_%s_%I64d.jsonl", NainaDay(now), g_naina_magic);
   int h = FileOpen(file, FILE_READ | FILE_WRITE | FILE_TXT | FILE_ANSI | FILE_SHARE_READ | FILE_SHARE_WRITE, 0, CP_UTF8);
   if(h == INVALID_HANDLE)
      return false;
   FileSeek(h, 0, SEEK_END);
   FileWriteString(h, line + "\n");
   FileClose(h);
   return true;
  }

#endif
//+------------------------------------------------------------------+
