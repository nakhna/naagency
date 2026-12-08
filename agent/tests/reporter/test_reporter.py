# Naina Reporter ki jaanch (Windows/MT5 ke bina — nakli MT5 se). Chalao: python3 tests/reporter/test_reporter.py
import sys, os, time, types, threading, tempfile, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, "..", "..", "..", "reporter")))
import naina_reporter as nr
FAILS = 0
def ok(c, m):
    global FAILS
    print(("PASS " if c else "FAIL ") + m)
    if not c: FAILS += 1
T = tempfile.mkdtemp(prefix="naina_rep_")
# --- 1. login hatana / khaali list (v30)
def t_prune():
    R = nr.Reporter.__new__(nr.Reporter)
    R.reporter_id="vps1"; R.pruned=set(); R.prune_tokens=set(); R.probe_dirs=[]; R.unpicked=0
    binds=[{"token":"A","accounts":[1001,1002]},{"token":"B","accounts":[]}]
    R.bindings=lambda: binds
    R.scan_terminals=lambda: [{"login":1001,"dir":"d1","exe":"e1","term":{"x":1},"frag":None}]
    R._merge_frags=lambda f: {"offsets":{},"tickets":{},"presets":{},"charts":{}}
    j=R.build_jobs()
    ok=lambda c,m: print(("PASS " if c else "FAIL ")+m)
    ok(any(x.get("prune") and x["token"]=="B" for x in j), "khaali login B -> khaali list job")
    ok([x for x in j if x["token"]=="A"][0]["body"]["bound"]==[1001,1002], "login A -> bound [1001,1002]")
    R.pruned.add("B")
    ok(not any(x.get("prune") for x in R.build_jobs()), "B ek baar ja chuka -> dobara nahi")
    R.prune_tokens.add("C")
    ok(any(x.get("prune") and x["token"]=="C" for x in R.build_jobs()), "hataya login C -> ek baar batana")
    binds[:] = []
    j=R.build_jobs(); ok(len(j)==1 and j[0]["token"]=="C", "koi login nahi par C ka batana phir bhi jaata hai")

# --- 2. purana hisaab + EA files (v31)
def t_history():
    d = os.path.join(T, "rt31", "MQL5", "Experts", "Ladder"); os.makedirs(d, exist_ok=True); os.makedirs(os.path.join(T, "rt31", "MQL5", "Files"), exist_ok=True)
    open(os.path.join(d, "LadderEA.mq5"), "w").write("input int MagicNumber = 2258; // pehchaan\ninput int Step = 300; // doori\n")
    open(os.path.join(d, "LadderEA_SSD.txt"), "w").write("SSD: ladder EA ki jaankari\n"); open(os.path.join(d, "LadderEA.ex5"), "w").write("x")
    from collections import namedtuple
    D = namedtuple("D", "ticket time type entry volume price profit swap commission magic symbol comment position_id order")
    now = int(time.time())
    deals = [D(1, now-90*86400, 2, 0, 0, 0, 1000.0, 0, 0, 0, "", "Deposit", 0, 0)]
    for i in range(40):
        t = now - (80 - i) * 86400
        deals.append(D(10+2*i, t, 0, 0, 0.01, 2000.0, 0, 0, 0, 2258, "XAUUSD", "", 100+i, 0))
        deals.append(D(11+2*i, t+600, 1, 1, 0.01, 2001.0, 1.0 if i % 4 else -2.0, 0, -0.07, 2258, "XAUUSD", "", 100+i, 0))
    class FakeMT5:
        TIMEFRAME_M15 = 15
        def initialize(self, **k): return True
        def shutdown(self): pass
        def history_deals_get(self, a, b): return tuple(deals)
        def symbol_select(self, s, on): return True
        def symbol_info(self, s): return types.SimpleNamespace(digits=2, point=0.01)
        def copy_rates_range(self, s, tf, a, b): return [{"time": now - i*900, "high": 2001.0, "low": 1999.0} for i in range(300, 0, -1)]
    R = nr.Reporter.__new__(nr.Reporter)
    R.mt5 = FakeMT5(); R.mt5_lock = threading.Lock(); R.srv_cfg = {"tzMin": 330}
    R.state = {"srv_offset": {}, "hist_v": {}, "px_ts": {}, "eaf_sig": {}}
    h = R.collect_history("x.exe", "1004@S", True, True)
    days = h["hist"]["days"]
    ok(len(days) == 40, f"40 din ({len(days)})")
    tot = round(sum(g["r"] for g in days.values()), 2)
    ok(abs(tot - (30*0.93 + 10*-2.07)) < 0.01, f"kul munafa {tot}")
    ok(h["hist"]["ops"][0][2] == 1000.0, "deposit mila")
    ok(len(h["hist"]["deals"]["rows"]) == 80 and h["hist"]["deals"]["syms"] == ["XAUUSD"], "150 din ki trades")
    ok("XAUUSD" in h["px"] and len(h["px"]["XAUUSD"]["t"]) == 300 and h["px"]["XAUUSD"]["h"][0] == 200100, "bhav ka raasta")
    ef = R.collect_eafiles(os.path.join(T, "rt31"), ["LadderEA"], None)
    ok(ef and {i["name"] for i in ef["items"]} == {"LadderEA.mq5", "LadderEA_SSD.txt"}, "EA ka code + SSD mila")
    ok(R.collect_eafiles(os.path.join(T, "rt31"), ["LadderEA"], ef["sig"]) is None, "badla nahi to dobara nahi padha")
    ok(R.collect_eafiles(os.path.join(T, "rt31"), [], None) is None, "chart par EA nahi to kuch nahi")
    # extras band hone par 1 ghanta ruko
    R.xfail = {"1004@S": time.time()}
    ok(R._extras_for(os.path.join(T, "rt31"), "x.exe", "1004@S", None) is None, "nakaami ke baad ghante bhar ruka")
    R.xfail = {}; R.state["hist_v"]["1004@S"] = R.HIST_V; R.state["px_ts"]["1004@S"] = time.time(); R.state["eaf_sig"]["1004@S"] = ef["sig"]
    ok(R._extras_for(os.path.join(T, "rt31"), "x.exe", "1004@S", {"list": [{"expert": "LadderEA"}]}) is None, "sab ek baar ja chuka — dobara nahi")

# --- 3. EA ki CSV (v32)
def t_csv():
    os.makedirs(os.path.join(T, "rc", "MQL5", "Files", "PPLE"), exist_ok=True)
    R = nr.Reporter.__new__(nr.Reporter); R.state = {"offsets": {}}
    p8 = os.path.join(T, "rc", "MQL5", "Files", "PPLE", "cycle_log.csv"); p16 = os.path.join(T, "rc", "MQL5", "Files", "u16.csv")
    open(p8, "w").write("Time;Cycle;Kisne;Profit;Partial\n" + "".join(f"2026.12.07 10:{i:02d};49;Chakki;{i};OFF\n" for i in range(5)) + "2026.12.07 10:59;49;Adh")
    open(p16, "wb").write("﻿Time,Cycle,Event\n2026.12.07,49,Cross ON\n".encode("utf-16-le"))
    out, offs = R.collect_csv(os.path.join(T, "rc"))
    d = {o["file"]: o for o in out}
    ok(d["PPLE/cycle_log.csv"]["header"] == "Time;Cycle;Kisne;Profit;Partial", "columns ke naam")
    ok(len(d["PPLE/cycle_log.csv"]["lines"]) == 5 and "Adh" not in "".join(d["PPLE/cycle_log.csv"]["lines"]), "5 poori lines, adhoori nahi")
    ok(d["u16.csv"]["lines"] == ["2026.12.07,49,Cross ON"] and d["u16.csv"]["header"] == "Time,Cycle,Event", "UTF-16 CSV")
    R.state["offsets"].update(offs)
    open(p8, "a").write("aar;12;OFF\n2026.12.07 11:00;50;Partial;30;ON\n")
    out, offs = R.collect_csv(os.path.join(T, "rc"))
    d = {o["file"]: o for o in out}
    ok(d["PPLE/cycle_log.csv"]["lines"] == ["2026.12.07 10:59;49;Adhaar;12;OFF", "2026.12.07 11:00;50;Partial;30;ON"], "agli baar sirf nayi lines (adhoori poori hui)")
    ok("u16.csv" not in d, "nayi line nahi to kuch nahi")
    R.state["offsets"].update(offs); R.state["offsets"]["csv|/old/x.csv"] = 5
    os.utime(p16, (time.time() - 9 * 86400, time.time() - 9 * 86400))
    R.collect_csv(os.path.join(T, "rc"))
    ok("csv|/old/x.csv" not in R.state["offsets"] and ("csv|" + p16.lower()) not in R.state["offsets"], "purani CSV ki yaad saaf")
    # bacha hissa
    big = os.path.join(T, "rc", "MQL5", "Files", "big.csv")
    open(big, "w").write("A;B\n" + "".join(f"{i};{'x'*100}\n" for i in range(6000)))
    R.state["offsets"] = {}; R.csv_more = False
    out, offs = R.collect_csv(os.path.join(T, "rc"))
    ok(R.csv_more, "300KB se zyada -> bacha hissa pakda")
    R.state["offsets"].update(offs); R.csv_more = False
    for _ in range(5):
        out, offs = R.collect_csv(os.path.join(T, "rc")); R.state["offsets"].update(offs)
        if not R.csv_more: break
        R.csv_more = False
    ok(not R.csv_more, "kuch chakkar mein poora pahuncha")

# --- 4. Strategy Tester: report padhna, live MT5 mana (v32)
def t_tester():
    real_find, real_exe = nr.find_data_dirs, nr.terminal_exe
    try:
        html = """<html><body><table><tr><td>Total Net Profit:</td><td><b>1 234.56</b></td><td>Gross Profit:</td><td>5 000.00</td></tr>
        <tr><td>Balance Drawdown Maximal:</td><td><b>300.00 (12.50%)</b></td></tr><tr><td>Equity Drawdown Maximal:</td><td><b>1 020.40 (40.81%)</b></td></tr>
        <tr><td>Total Trades:</td><td><b>812</b></td><td>Profit Factor:</td><td><b>1.37</b></td></tr></table></body></html>"""
        p = os.path.join(T, "rep.htm"); open(p, "wb").write(b"\xff\xfe" + html.encode("utf-16-le"))
        r = nr.Reporter.parse_report(p); print(r)
        ok(r["munafa"] == 1234.56 and r["sabseBadaGirnaPratishat"] == 40.81 and r["trades"] == 812 and r["profitFactor"] == 1.37, "MT5 report padha (UTF-16)")
        R = nr.Reporter.__new__(nr.Reporter); R.cfg = {}
        os.makedirs(os.path.join(T, "tdir"), exist_ok=True); open(os.path.join(T, "tdir", "terminal64.exe"), "w").write("x")
        nr.find_data_dirs = lambda cfg: [os.path.join(T, "tdir")]
        nr.terminal_exe = lambda d: os.path.join(d, "terminal64.exe")
        ok(not R.tester_dir_ok(os.path.join(T, "tdir"))[0], "live MT5 ko Tester ke liye mana")
        nr.find_data_dirs = lambda cfg: [os.path.join(T, "live")]
        ok(R.tester_dir_ok(os.path.join(T, "tdir"))[0], "alag copy theek")
        ok(not R.tester_dir_ok(T)[0], "terminal64.exe na ho to mana")
    finally:
        nr.find_data_dirs, nr.terminal_exe = real_find, real_exe

# --- 5. Test Naina ko bhi bhejna (v33)
def t_mirror():
    sent = []
    fake = types.SimpleNamespace(post=lambda url, json=None, timeout=None: sent.append((url, json)))
    real = sys.modules.get("requests"); sys.modules["requests"] = fake
    try:
        R = nr.Reporter.__new__(nr.Reporter); R.reporter_id = "abc123def456"; R.cfg = {}
        R._mirror_test({"v": 1, "terminals": [1]}); time.sleep(0.3)
        ok(not sent, "band ho to test Naina ko kuch nahi")
        R.cfg = {"test_on": True}
        R._mirror_test({"v": 1, "terminals": [1], "batch": "x"}); time.sleep(0.3)
        ok(len(sent) == 1 and sent[0][0] == "https://naina-test.nakhan1523.workers.dev/api/ingest/NAINATEST_ABC123DEF456" and sent[0][1]["batch"] != "x", "chalu: test Naina ke pate par, naya batch")
        R._mirror_test({"v": 1, "terminals": [1]}); time.sleep(0.3)
        ok(len(sent) == 1, "minute mein ek hi baar")
        ok(len(R.test_hub()) >= 12, "hub code sahi lambai ka")
    finally:
        if real is not None: sys.modules["requests"] = real
        else: del sys.modules["requests"]

for fn in (t_prune, t_history, t_csv, t_tester, t_mirror):
    try:
        fn()
    except Exception as e:
        import traceback; traceback.print_exc(); ok(False, fn.__name__ + " toot gaya: " + str(e))
shutil.rmtree(T, ignore_errors=True)
print("\nREPORTER: " + ("SAB PASS" if not FAILS else f"{FAILS} FAIL"))
sys.exit(1 if FAILS else 0)
