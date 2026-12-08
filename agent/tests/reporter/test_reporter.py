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

# --- 6. Data khud aaye (v34): badlaav par turant, kuch na badle to sirf "sab waisa hi"
def t_push():
    class Ln:
        def __init__(s): s.ok, s.live, s.sent = True, True, []
        ws = None
    ln = Ln(); ln.ws = types.SimpleNamespace(send=lambda m: ln.sent.append(m))
    R = nr.Reporter.__new__(nr.Reporter)
    R.mt5 = object(); R.probe_dirs = [("d", "e.exe", 1)]; R.probe_st = {}; R.fmin = {}; R.lines = {"A": ln}
    R.srv_cfg = {"moveSec": 15, "movePct": 0.25, "moveMin": 2, "liveSec": 300}
    R.pending_jobs = None; R.force_send = False; R.csv_more = False; R.last_send = 0; R.status = ""
    R.fl_base, R.probe_fl, R.moved, R.changed, R.still_sent, R.ev_size = {}, {}, False, False, 0, {}
    cur = {"fl": -10.0}
    R._probe_mt5 = lambda exe: {"sig": (1, 2, 0.02, 5, True, True), "acc": "1004@S", "profit": cur["fl"], "balance": 1000.0, "ml": 5000.0, "npos": 2}
    R._probe_logs = lambda *a: False
    real = nr.running_exes; nr.running_exes = lambda: None
    try:
        R.probe_all(); ok(R.changed, "pehli baar: abhi kuch bheja nahi -> badla maana")
        R.fl_base = dict(R.probe_fl); R.last_send = 1000.0
        cur["fl"] = -11.0; R.probe_all()
        ok(R.changed and not R.moved, "$1 hili (had $2.5) -> chhota badlaav, turant nahi")
        d, _ = R._decide(1020.0, True, True, False, False, 2000.0, 0)
        ok(not d, "chhota badlaav: 5 min ki baari tak ruko")
        cur["fl"] = -14.0; R.probe_all()
        ok(R.moved, "$4 hili -> had paar")
        d, _ = R._decide(1010.0, True, True, False, False, 2000.0, 0)
        ok(not d, "had paar par 15 sec se pehle nahi (1010-1000=10s)")
        d, _ = R._decide(1016.0, True, True, False, False, 2000.0, 0)
        ok(d, "had paar + 16 sec -> turant bhejo")
        d, _ = R._decide(1016.0, True, False, False, False, 2000.0, 0)
        ok(not d, "app band ho to floating hilne par nahi bhejta")
        R.fl_base = dict(R.probe_fl); R.probe_all()
        ok(not R.changed, "kuch nahi badla")
        d, nf = R._decide(2001.0, True, True, False, False, 2000.0, 0)
        ok(not d and len(ln.sent) == 1 and '"still"' in ln.sent[0] and "1004@S" in ln.sent[0] and nf > 2001, "baari aayi, kuch nahi badla -> sirf 'sab waisa hi' (poora data nahi)")
        cur["fl"] = -14.5; R.probe_all()
        d, _ = R._decide(2400.0, True, True, False, False, 2300.0, 0)
        ok(d, "baari aayi aur kuch badla -> poora data")
        d, _ = R._decide(2400.0, True, True, True, False, 9999.0, 0)
        ok(d, "trade/khatra -> hamesha turant")
        ln.ok = False
        cur["fl"] = -14.5; R.fl_base = dict(R.probe_fl); R.probe_all()
        d, _ = R._decide(3000.0, False, False, False, False, 2900.0, 0)
        ok(d, "line na ho to purana tareeqa (baari par poora data)")
    finally:
        nr.running_exes = real

# --- 7. EA ki ghatnayein (v34, NainaEvents.mqh)
def t_events():
    import json as _j
    d = os.path.join(T, "rt34"); nd = os.path.join(d, "MQL5", "Files", "Naina"); os.makedirs(nd, exist_ok=True)
    f = os.path.join(nd, "ev_20261208_2258.jsonl")
    ev = lambda i, txt: _j.dumps({"ts": 1765180000 + i, "acc": 1004, "ea": "Ladder", "magic": 2258, "sym": "XAUUSD", "kind": "skip", "cycle": 49, "text": txt, "f": "Partial=OFF;Cross=OFF"}, ensure_ascii=False)
    open(f, "w", encoding="utf-8").write(ev(1, "Partial nahi chala kyunki Cross aur Solo OFF the") + "\n" + ev(2, "Chakki ne Buy 30 kaati — target") + "\n")
    R = nr.Reporter.__new__(nr.Reporter); R.state = {"offsets": {}}; R.ev_size = {}
    out, offs = R.collect_events(d)
    ok(len(out) == 2 and out[0]["cycle"] == 49 and out[0]["kind"] == "skip" and "Cross" in out[0]["f"] and "—" in out[1]["text"], f"2 ghatnayein, Hindi/— sahi ({len(out)})")
    R.state["offsets"].update(offs)
    out, offs = R.collect_events(d); ok(out == [], "dobara kuch nahi (sirf nayi)")
    with open(f, "a", encoding="utf-8") as fh: fh.write(ev(3, "Teesri") + "\n" + '{"ts":1,"text":"adhoori')
    out, offs = R.collect_events(d); R.state["offsets"].update(offs)
    ok(len(out) == 1 and out[0]["text"] == "Teesri", "sirf nayi poori line; adhoori agli baar")
    with open(f, "a", encoding="utf-8") as fh: fh.write('"}\n' + "kachra line\n")
    out, offs = R.collect_events(d); R.state["offsets"].update(offs)
    ok(len(out) == 1 and out[0]["text"] == "adhoori" and out[0]["cycle"] == -1, "adhoori line poori hui to aayi; kachra chhoda")
    ok(not R._probe_events(d), "pehli jaanch: sirf yaad")
    with open(f, "a", encoding="utf-8") as fh: fh.write(ev(4, "Nayi") + "\n")
    ok(R._probe_events(d), "nayi ghatna likhi -> turant bhejo")
    ok(not R._probe_events(d), "kuch naya nahi -> nahi")
    old = os.path.join(nd, "ev_20200101_1.jsonl"); open(old, "w").write(ev(9, "purani") + "\n"); os.utime(old, (time.time() - 5 * 86400,) * 2)
    out, _ = R.collect_events(d); ok(all(e["text"] != "purani" for e in out), "2 din se purani file nahi padhi")

# --- 8. Version file (Windows EXE banane wali) sahi roop mein aur VERSION se mel
def t_versionfile():
    vf = os.path.abspath(os.path.join(HERE, "..", "..", "..", "reporter", "version.txt"))
    txt = open(vf, encoding="utf-8").read()
    ok(txt.lstrip().split("\n", 1)[-1].lstrip().startswith("VSVersionInfo(") or "VSVersionInfo(" in txt, "version.txt PyInstaller ka VSVersionInfo hai (sirf number nahi)")
    ok(f"filevers=({nr.VERSION}, 0, 0, 0)" in txt and f"'{nr.VERSION}.0.0.0'" in txt, f"version.txt mein wahi version ({nr.VERSION}) jo code mein")
    wf = open(os.path.abspath(os.path.join(HERE, "..", "..", "..", ".github", "workflows", "build.yml")), encoding="utf-8").read()
    ok(f"Naina_Reporter_v{nr.VERSION}.zip" in wf, "build.yml mein zip ka naam naye version ka")

for fn in (t_prune, t_history, t_csv, t_tester, t_mirror, t_push, t_events, t_versionfile):
    try:
        fn()
    except Exception as e:
        import traceback; traceback.print_exc(); ok(False, fn.__name__ + " toot gaya: " + str(e))
shutil.rmtree(T, ignore_errors=True)
print("\nREPORTER: " + ("SAB PASS" if not FAILS else f"{FAILS} FAIL"))
sys.exit(1 if FAILS else 0)
