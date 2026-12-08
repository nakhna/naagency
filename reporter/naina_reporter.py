# Naina Reporter — VPS par chalne wali Windows app
# Version 26
#
# Kya karti hai:
#   * VPS par chal rahe saare MT5 terminal dhoondhti hai
#   * Har terminal ke dono log padhti hai: Experts (MQL5\Logs) aur Journal (Logs)
#   * MT5 se seedha live data leti hai (MetaTrader5 Python package): balance, equity, floating,
#     khuli trades, pending orders ki ginti, nayi deals (lagi/kati trades)
#   * MQL5\Presets ki .set files (EA ke inputs) bhejti hai
#   * (v26) har pair ka bhav/spread/aam roz ka hilna, stop-out ki had, pending orders, deal ka maanga hua bhav,
#     aur chart par chal rahe EA ki settings (MT5 ki chart files se)
#   * Sab kuch Naina agent (Cloudflare) ko bhejti hai
#
#   * (v33) Test Naina: chaho to wahi data test Naina (naina-test) ko bhi (sirf apne VPS par; tray menu se chalu/band).
#     Live Naina ka kuch nahi badalta — ye alag, purane raaste (/api/ingest/<code>) se, minute mein max ek baar.
#   * (v32) Strategy Tester: Naina ki salah ko ALAG MT5 copy (portable) mein purane bhav par chala kar pakka karna.
#     Live MT5 ko kabhi nahi chhoota. Alag copy "Strategy Tester ka alag MT5" se chuno (tray menu).
#   * (v32) EA ki apni CSV files (MQL5\\Files, pichhle 7 din mein badli) — sirf nayi lines, columns ke naam ke saath
#   * (v31) Account judte hi ek baar poora purana hisaab; EA ki jaankari; bhav ka raasta (har hafte) — alag raaste se
#   * (v30) Har bhejne mein "is login mein kaun-kaun se account chune hain" — VPS par account hataya to app se bhi hat jaata hai,
#     joda to turant aa jaata hai (Save dabate hi bhejta hai). Login hataya / saare account hataye to bhi server ko batata hai.
#   * (v29) Server se ek KHULI LINE (WebSocket). Har 2 sec MT5 ko computer par hi jaanchti hai:
#       trade lagi/kati/partial, MT5/judaav/AutoTrading badla, margin/floating khatre ki had, log mein error,
#       log khamosh — kuch bhi ho to USI PAL bhejti hai. App khuli ho to har 5 min poora data, band ho to chup.
#       Line na jude to purana tareeqa (HTTP) har 5 min.
#
# Kya NAHI karti: MT5 mein kuch nahi badalti. Na trade, na EA, na settings.

import json
import logging
import os
import re
import sys
import threading
import time
import uuid
import webbrowser
from datetime import datetime, timedelta, timezone

VERSION = 34
IS_WIN = sys.platform.startswith("win")

APP_DIR = os.path.join(os.environ.get("APPDATA", os.path.expanduser("~")), "Naina_Reporter")
CONFIG_PATH = os.path.join(APP_DIR, "config.json")
STATE_PATH = os.path.join(APP_DIR, "state.json")
LOG_PATH = os.path.join(APP_DIR, "reporter.log")

# Hamara server — app ke andar pakka (client ko sirf apna username + password daalna hota hai)
SERVER = "https://naina-trade.nakhan1523.workers.dev"

DEFAULT_CONFIG = {
    "server": SERVER,        # pakka — config.json mein kuch bhi likha ho, yahi chalta hai
    "token": "",             # login ki chaabi (username + password se ek baar milti hai; password yahan save nahi hota)
    "user": "",              # username (email) — sirf dikhane ke liye
    "hub": "",               # purana tareeqa (v18 tak): Hub Code — token na ho to yahi chalta hai
    "interval_sec": 300,     # (v29) sirf tab jab server se khuli line na jude: har kitne second mein bheje
    "extra_data_dirs": [],   # portable MT5 ka data folder haath se (aam taur par khaali)
    "skip_data_dirs": [],    # jin terminals ko nahi dekhna (data folder ka path)
    "max_log_lines": 3000,   # ek baar mein zyada se zyada log lines
}

os.makedirs(APP_DIR, exist_ok=True)
logging.basicConfig(
    filename=LOG_PATH, level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", encoding="utf-8"
)
log = logging.getLogger("reporter")


# ---------------------------------------------------------------- config / state
def load_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(default, dict):
            out = dict(default)
            out.update(data)
            return out
        return data
    except Exception:
        return json.loads(json.dumps(default))


def save_json(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


# ---------------------------------------------------------------- text files
def read_text_any(path, limit=200_000):
    """MT5 ki files aksar UTF-16 hoti hain; BOM dekh kar sahi tarah padho."""
    with open(path, "rb") as f:
        raw = f.read(limit)
    if raw[:2] == b"\xff\xfe":
        return raw[2:].decode("utf-16-le", errors="replace")
    if raw[:2] == b"\xfe\xff":
        return raw[2:].decode("utf-16-be", errors="replace")
    if raw[:3] == b"\xef\xbb\xbf":
        return raw[3:].decode("utf-8", errors="replace")
    # BOM nahi: agar har doosra byte 0 hai to UTF-16
    if len(raw) > 4 and raw[1:20:2].count(0) > 5:
        return raw.decode("utf-16-le", errors="replace")
    return raw.decode("utf-8", errors="replace")


TIME_RE = re.compile(r"(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?")
CODE_PREFIX_RE = re.compile(r"^[A-Z]{2}\s+\d+\s+")


def parse_log_line(line, file_day):
    """MT5 log line: 'XX<TAB>0<TAB>10:00:00.123<TAB>Source<TAB>Message' -> (unix_ts, saaf line)."""
    clean = CODE_PREFIX_RE.sub("", line.strip("\r\n"))
    m = TIME_RE.search(clean[:20])
    ts = 0
    if m and file_day:
        try:
            dt = datetime.strptime(file_day, "%Y%m%d").replace(
                hour=int(m.group(1)), minute=int(m.group(2)), second=int(m.group(3))
            )
            ts = int(time.mktime(dt.timetuple()))  # VPS ka local time -> asli UTC unix
        except ValueError:
            ts = 0
        clean = clean[m.end():].lstrip("\t ")
    return ts, clean.replace("\t", "  ").strip()


def tail_utf16(path, offset, max_lines):
    """offset se aage ki poori lines padho. Adhoori aakhri line agli baar ke liye chhod do.
    Lautata hai: (lines, naya_offset). MT5 log UTF-16 LE hota hai (shuru mein BOM)."""
    size = os.path.getsize(path)
    if offset > size:  # file chhoti ho gayi (nayi file) -> shuru se
        offset = 0
    if offset == size:
        return [], offset
    with open(path, "rb") as f:
        f.seek(offset)
        raw = f.read(min(size - offset, 8_000_000))
    start = 0
    if offset == 0 and raw[:2] == b"\xff\xfe":
        start = 2
    utf16 = True
    if offset == 0 and raw[:2] != b"\xff\xfe" and not (len(raw) > 4 and raw[1:20:2].count(0) > 5):
        utf16 = False
    lines = []
    pos = start
    nl = b"\n\x00" if utf16 else b"\n"
    step = 2 if utf16 else 1
    while len(lines) < max_lines:
        if utf16:
            # 2-byte seedh mein "\n" dhoondho
            i = pos
            found = -1
            while True:
                i = raw.find(nl, i)
                if i < 0:
                    break
                if (i - start) % 2 == 0:
                    found = i
                    break
                i += 1
        else:
            found = raw.find(nl, pos)
        if found < 0:
            break
        chunk = raw[pos:found]
        text = chunk.decode("utf-16-le" if utf16 else "utf-8", errors="replace").rstrip("\r")
        if text.strip():
            lines.append(text)
        pos = found + step
    return lines, offset + pos


# ---------------------------------------------------------------- MT5 terminals
def find_data_dirs(cfg):
    dirs = []
    base = os.path.join(os.environ.get("APPDATA", ""), "MetaQuotes", "Terminal")
    if os.path.isdir(base):
        for name in os.listdir(base):
            d = os.path.join(base, name)
            if os.path.isfile(os.path.join(d, "origin.txt")) and os.path.isdir(os.path.join(d, "MQL5")):
                dirs.append(d)
    for d in cfg.get("extra_data_dirs") or []:
        if os.path.isdir(d) and d not in dirs:
            dirs.append(d)
    skip = {os.path.normcase(os.path.abspath(x)) for x in cfg.get("skip_data_dirs") or []}
    return [d for d in dirs if os.path.normcase(os.path.abspath(d)) not in skip]


def terminal_exe(data_dir):
    origin = os.path.join(data_dir, "origin.txt")
    install = data_dir
    if os.path.isfile(origin):
        try:
            install = read_text_any(origin).strip().splitlines()[0].strip()
        except Exception:
            pass
    exe = os.path.join(install, "terminal64.exe")
    return exe if os.path.isfile(exe) else os.path.join(data_dir, "terminal64.exe")


def running_exes():
    try:
        import psutil
    except ImportError:
        return None
    out = set()
    for p in psutil.process_iter(["name", "exe"]):
        try:
            if (p.info.get("name") or "").lower() == "terminal64.exe" and p.info.get("exe"):
                out.add(os.path.normcase(os.path.abspath(p.info["exe"])))
        except Exception:
            continue
    return out


# v29: log ki in lines par turant bhejo (asli pehchaan server karta hai)
ERR_RE = re.compile(r"(error|failed|fail\b|reject|invalid|retcode|not enough|no money|off quotes|requote|denied|disabled|critical|cannot|stopped|removed|\b100\d\d\b)", re.I)
MARGIN_BANDS = [1000, 500, 300, 200, 150, 120, 100, 80, 60, 50]


class HubLine:
    """v29: ek login (hub) ki server se khuli line. Server batata hai: app khuli hai? (live), abhi bhejo (send_now), hadein (cfg)."""

    def __init__(self, rep, token):
        self.rep, self.token = rep, token
        self.ws = None
        self.ok = False
        self.live = False
        self.lock = threading.Lock()
        self.acks = {}  # batch -> [Event, result]
        self.dead = False  # login hata diya to line band
        threading.Thread(target=self._run, daemon=True).start()

    def close(self):
        self.dead = True
        try:
            if self.ws is not None:
                self.ws.close()
        except Exception:
            pass

    def _run(self):
        try:
            import websocket  # websocket-client
        except Exception as e:
            log.warning("websocket-client nahi mila — purana tareeqa (HTTP): %s", e)
            return
        back = 5
        while not self.rep.stop.is_set() and not self.dead:
            url = SERVER.replace("https://", "wss://").replace("http://", "ws://") + "/rws?token=" + self.token + "&rid=" + self.rep.reporter_id
            self.ws = websocket.WebSocketApp(url, on_open=self._open, on_message=self._msg, on_close=self._close, on_error=self._err)
            t0 = time.time()
            try:
                self.ws.run_forever(ping_interval=120, ping_timeout=30)
            except Exception as e:
                log.info("line toot gayi: %s", e)
            self.ok = False
            if time.time() - t0 > 60:
                back = 5
            self.rep.stop.wait(back)
            back = min(back * 2, 120)

    def _open(self, ws):
        self.ok = True
        log.info("server se khuli line judi")
        self.rep.force_send = True  # judte hi ek baar taaza data

    def _close(self, ws, *a):
        self.ok = False

    def _err(self, ws, e):
        log.info("line mein dikkat: %s", e)

    def _msg(self, ws, raw):
        try:
            m = json.loads(raw)
        except Exception:
            return
        t = m.get("t")
        if t == "cfg":
            self.live = bool(m.get("live"))
            if isinstance(m.get("cfg"), dict):
                self.rep.srv_cfg = m["cfg"]
        elif t == "mode":
            was = self.live
            self.live = bool(m.get("live"))
            if self.live and not was:
                self.rep.force_send = True
        elif t == "send_now":
            self.rep.force_send = True
        elif t == "tester_job":  # v32: Naina ki salah pakki karni hai
            try:
                self.rep.tester_add(m.get("job") or {}, self.token)
            except Exception as e:
                log.info("tester job: %s", e)
        elif t == "ack":
            with self.lock:
                w = self.acks.get(m.get("batch") or "")
            if w:
                w[1] = m
                w[0].set()

    def send_ingest(self, body, timeout=20):
        if not self.ok or self.ws is None:
            raise RuntimeError("line nahi")
        ev = threading.Event()
        with self.lock:
            self.acks[body.get("batch", "")] = [ev, None]
        try:
            self.ws.send(json.dumps({"t": "ingest", "body": body}))
            if not ev.wait(timeout):
                raise RuntimeError("server ka jawab nahi aaya")
            res = self.acks[body.get("batch", "")][1] or {}
            if not res.get("ok"):
                raise RuntimeError(res.get("error") or "server ne mana kiya")
            return res
        finally:
            with self.lock:
                self.acks.pop(body.get("batch", ""), None)


def term_id(data_dir):
    return os.path.basename(os.path.normpath(data_dir))[:40]


# ---------------------------------------------------------------- Reporter
class Reporter:
    def __init__(self):
        self.cfg = load_json(CONFIG_PATH, DEFAULT_CONFIG)
        self.state = load_json(STATE_PATH, {"offsets": {}, "last_ticket": {}, "preset_mtime": {}, "srv_offset": {}})
        for k in ("hist_v", "px_ts", "eaf_sig"):  # v31
            self.state.setdefault(k, {})
        self.sym_cache = {}    # pair -> {"t": samay, "atr": .., "m_buy": .., "m_sell": ..} (har 30 min taaza)
        self.chart_sig = {}    # terminal -> (files ka mtime-nishaan, aakhri bhejne ka samay)
        self.chart_symbols = {}  # terminal exe -> chart par khule pair
        self.reporter_id = self.state.get("reporter_id") or uuid.uuid4().hex[:12]
        self.state["reporter_id"] = self.reporter_id
        self.pending_jobs = None  # bheje nahi gaye jobs (har login ka alag) — retry ke liye
        self.status = "Shuru ho raha hai…"
        self.ok = False
        self.stop = threading.Event()
        self.last_send = 0
        self.fl_base, self.probe_fl = {}, {}  # v34: aakhri bheji floating / abhi ki floating (account -> $)
        self.moved, self.changed = False, False  # v34: floating had se zyada hili? / kuch bhi badla?
        self.still_sent = 0
        self.ev_size = {}  # v34: ghatna files ka kul size (data folder -> bytes)
        self.ev_more = False
        self.terminals_seen = 0
        self.unpicked = 0  # kitne login mein account chuna nahi
        self.mt5_lock = threading.Lock()  # MT5 ek hi global judaav rakhta hai — loop aur GUI-scan takraye nahi
        # v29: khuli line + 2 sec ki jaanch
        self.lines = {}          # token -> HubLine
        self.srv_cfg = {}        # server ki hadein (margin/floating/log)
        self.force_send = True   # shuru mein ek baar poora data
        self.probe_st = {}       # terminal exe -> pichhli jaanch ka nishaan
        self.fmin = {}           # account -> (sabse kam floating, samay) — pichhle bhejne ke baad se
        self.probe_off = {}      # log file -> kahan tak jaanch li (sirf jaanch ke liye; bhejne wala alag)
        self.log_act = {}        # data dir -> aakhri nayi log line ka samay
        self.log_silent = {}     # data dir -> log khamosh (server ko batana)
        self.probe_dirs = []     # [(data_dir, exe, login)] jinhe dekhna hai (chune hue accounts)
        # v30: account hatana server tak — jis login mein ab koi account nahi / jo login hataya, use ek baar "khaali list" bhejo
        self.pruned = set()       # tokens jinki khaali list server ko ja chuki
        self.xfail = {}           # v31: acc -> purana hisaab bhejne mein aakhri nakaami (ghante bhar ruko)
        self.csv_more = False     # v32: CSV ka bacha hissa — poora pahunchne tak har 10 sec
        self.state.setdefault("tester_done", {})  # v32: job id -> kab hua
        self.tester_q = []
        self.tester_lock = threading.Lock()
        self.tester_busy = False
        self._bound_now = set()
        self.prune_tokens = set()  # hataye gaye logins ke tokens (ek baar batana hai)
        try:
            import MetaTrader5 as mt5  # noqa: F401
            self.mt5 = mt5
        except Exception as e:
            self.mt5 = None
            log.warning("MetaTrader5 package nahi mila: %s", e)

    # ---- logs
    def collect_logs(self, data_dir, budget):
        """Experts + Journal ki nayi lines. Aaj aur kal ki file (aadhi raat ke aas-paas dono)."""
        out = []
        new_offsets = {}
        today = datetime.now()
        days = [(today - timedelta(days=1)).strftime("%Y%m%d"), today.strftime("%Y%m%d")]
        for src, sub in (("experts", os.path.join("MQL5", "Logs")), ("journal", "Logs")):
            for day in days:
                path = os.path.join(data_dir, sub, day + ".log")
                if not os.path.isfile(path):
                    continue
                key = path.lower()
                if key not in self.state["offsets"]:
                    # Pehli baar: kal ki file ko chhod do (sirf aaj ki shuru se)
                    if day != days[-1]:
                        self.state["offsets"][key] = os.path.getsize(path)
                        continue
                    self.state["offsets"][key] = 0
                off = self.state["offsets"][key]
                if budget - len(out) <= 0:
                    break
                try:
                    lines, new_off = tail_utf16(path, off, budget - len(out))
                except OSError as e:
                    log.warning("log padhne mein dikkat %s: %s", path, e)
                    continue
                for ln in lines:
                    ts, clean = parse_log_line(ln, day)
                    if clean:
                        out.append({"src": src, "ts": ts, "line": clean[:1000]})
                new_offsets[key] = new_off
        # purani (3 din se purani) offsets hata do
        cutoff = (today - timedelta(days=3)).strftime("%Y%m%d")
        for k in list(self.state["offsets"].keys()):
            m = re.search(r"(\d{8})\.log$", k)
            if m and m.group(1) < cutoff:
                del self.state["offsets"][k]
        return out, new_offsets

    # ---- v33: test Naina ko bhi wahi data (chalu ho tabhi; live par koi asar nahi)
    TEST_SERVER_DEFAULT = "https://naina-test.nakhan1523.workers.dev"
    def test_hub(self):
        return "NAINATEST_" + self.reporter_id.upper()

    def _mirror_test(self, body):
        if not self.cfg.get("test_on"):
            return
        if time.time() - getattr(self, "_mirror_at", 0) < 60:
            return
        self._mirror_at = time.time()
        url = (self.cfg.get("test_server") or self.TEST_SERVER_DEFAULT).rstrip("/") + "/api/ingest/" + self.test_hub()
        b = dict(body); b["batch"] = uuid.uuid4().hex
        def go():
            try:
                import requests
                requests.post(url, json=b, timeout=15)
            except Exception as e:
                log.info("test Naina tak nahi gaya: %s", e)
        threading.Thread(target=go, daemon=True).start()

    # ---- v32: Strategy Tester (ALAG MT5 copy — live ko kabhi nahi chhoona)
    def tester_dir_ok(self, tdir):
        if not tdir or not os.path.isfile(os.path.join(tdir, "terminal64.exe")):
            return False, "Is folder mein terminal64.exe nahi mila"
        live = {os.path.normcase(os.path.abspath(terminal_exe(d))) for d in find_data_dirs(self.cfg)}
        if os.path.normcase(os.path.abspath(os.path.join(tdir, "terminal64.exe"))) in live:
            return False, "Ye to live MT5 hai — Tester ke liye alag MT5 copy chahiye"
        return True, ""

    def tester_add(self, job, token):
        jid = str(job.get("id") or "")
        tdir = self.cfg.get("tester_dir") or ""
        if not jid or jid in self.state.get("tester_done", {}) or not self.tester_dir_ok(tdir)[0]:
            return
        login = int(str(job.get("account", "")).split("@")[0] or 0)
        if login not in self._bound_now:
            return
        with self.tester_lock:
            if any(j["id"] == jid for j, _ in self.tester_q):
                return
            self.tester_q.append((job, token))
            if self.tester_busy:
                return
            self.tester_busy = True
        threading.Thread(target=self._tester_loop, daemon=True).start()

    def _tester_loop(self):
        while True:
            with self.tester_lock:
                if not self.tester_q:
                    self.tester_busy = False
                    return
                job, token = self.tester_q.pop(0)
            try:
                res = self.run_tester_job(job)
                if res:
                    import requests
                    acc = str(job["account"])
                    r = requests.post(SERVER + "/api/history", timeout=60, headers={"Authorization": "Bearer " + token},
                                      json={"v": 1, "account": {"login": int(acc.split("@")[0]), "server": acc.split("@", 1)[1] if "@" in acc else ""}, "tester": res})
                    if r.status_code == 200:
                        self.state["tester_done"][job["id"]] = int(time.time())
                        done = self.state["tester_done"]
                        for k in sorted(done, key=lambda k: done[k])[:-200]:
                            del done[k]
                        save_json(STATE_PATH, self.state)
            except Exception as e:
                log.warning("tester: %s", e)

    @staticmethod
    def parse_report(path):
        txt = read_text_any(path, 3_000_000)
        txt = re.sub(r"<[^>]+>", " ", txt).replace("&nbsp;", " ")
        txt = re.sub(r"\s+", " ", txt)
        def num(label):
            m = re.search(re.escape(label) + r"\s*(-?[\d\s]+(?:[.,]\d+)?)", txt)
            if not m:
                return None
            try:
                return float(m.group(1).replace(" ", "").replace(",", "."))
            except ValueError:
                return None
        def pct(label):
            m = re.search(re.escape(label) + r"\s*-?[\d\s]+(?:[.,]\d+)?\s*\(([\d.,]+)%\)", txt)
            return float(m.group(1).replace(",", ".")) if m else None
        out = {"munafa": num("Total Net Profit:"), "sabseBadaGirnaEquity": num("Equity Drawdown Maximal:"), "sabseBadaGirnaPratishat": pct("Equity Drawdown Maximal:"),
               "trades": num("Total Trades:"), "profitFactor": num("Profit Factor:")}
        return out if out["munafa"] is not None else None

    def run_tester_job(self, job):
        """Ek job: maujooda aur nayi setting — dono purane bhav par alag MT5 copy mein. Nateeja dict ya None."""
        import subprocess
        tdir = self.cfg.get("tester_dir") or ""
        okd, why = self.tester_dir_ok(tdir)
        if not okd:
            log.info("tester: %s", why)
            return None
        stem = str(job.get("expert") or "").lower()
        src = rel = None
        for d in find_data_dirs(self.cfg):  # live MT5 se EA ki .ex5 (sirf padhna) -> alag copy mein
            ex = os.path.join(d, "MQL5", "Experts")
            for root, dirs, fs in os.walk(ex):
                if root[len(ex):].count(os.sep) > 4:
                    dirs[:] = []
                for f in fs:
                    if f.lower() == stem + ".ex5":
                        src, rel = os.path.join(root, f), os.path.relpath(os.path.join(root, f), ex)
                        break
                if src:
                    break
            if src:
                break
        if not src:
            log.info("tester: EA %s nahi mila", stem)
            return None
        import shutil
        dst = os.path.join(tdir, "MQL5", "Experts", rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if not os.path.isfile(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
            shutil.copy2(src, dst)
        prof = os.path.join(tdir, "MQL5", "Profiles", "Tester")
        os.makedirs(prof, exist_ok=True)
        out = {"id": job["id"], "magic": job.get("magic"), "label": job.get("label"), "from": job.get("from"), "to": job.get("to")}
        for v in ("base", "new"):
            inputs = job.get(v) or {}
            setn = f"naina_{job['id']}_{v}.set"
            with open(os.path.join(prof, setn), "w", encoding="utf-16") as fh:
                for k, val in inputs.items():
                    fh.write(f"{k}={val}\n")
            rep_name = f"naina_{job['id']}_{v}"
            ini = os.path.join(tdir, "naina_test.ini")
            with open(ini, "w", encoding="utf-8") as fh:
                fh.write("[Tester]\n" + "\n".join([
                    "Expert=" + os.path.splitext(rel)[0], "ExpertParameters=" + setn, "Symbol=" + str(job.get("symbol")), "Period=" + str(job.get("period") or "M15"),
                    "Model=1", "Optimization=0", "ForwardMode=0", "Visual=0", "FromDate=" + str(job.get("from")), "ToDate=" + str(job.get("to")),
                    "Deposit=" + str(int(job.get("deposit") or 10000)), "Currency=" + str(job.get("currency") or "USD"), "Leverage=" + str(int(job.get("leverage") or 100)),
                    "Report=" + rep_name, "ReplaceReport=1", "ShutdownTerminal=1"]) + "\n")
            for ext in (".htm", ".html"):
                try:
                    os.remove(os.path.join(tdir, rep_name + ext))
                except OSError:
                    pass
            log.info("tester: %s %s chala raha hoon", job["id"], v)
            try:
                p = subprocess.Popen([os.path.join(tdir, "terminal64.exe"), "/portable", "/config:" + ini], cwd=tdir)
                p.wait(timeout=45 * 60)
            except subprocess.TimeoutExpired:
                p.kill()
                log.info("tester: bahut der — roka")
                return None
            rp = next((os.path.join(tdir, rep_name + e) for e in (".htm", ".html") if os.path.isfile(os.path.join(tdir, rep_name + e))), None)
            r = self.parse_report(rp) if rp else None
            if not r:
                log.info("tester: report nahi mili (%s)", v)
                return None
            out[v] = r
        return out

    # ---- v32: EA ki apni CSV (MQL5\\Files) — sirf nayi lines; pehli baar aakhri ~1MB se shuru
    CSV_ROUND_BYTES = 300_000   # ek bhejne mein kul itna (server ki khuli line 1MB tak leti hai)
    def collect_csv(self, data_dir):
        base = os.path.join(data_dir, "MQL5", "Files")
        if not os.path.isdir(base):
            return [], {}
        files, n = [], 0
        for root, dirs, fs in os.walk(base):
            if root[len(base):].count(os.sep) >= 2:
                dirs[:] = []
            for f in fs:
                n += 1
                if n > 3000:
                    break
                if f.lower().endswith(".csv"):
                    pth = os.path.join(root, f)
                    try:
                        st = os.stat(pth)
                    except OSError:
                        continue
                    if time.time() - st.st_mtime < 7 * 86400:
                        files.append((st.st_mtime, pth, st.st_size))
        files = sorted(files, reverse=True)[:10]
        live = {"csv|" + p.lower() for _, p, _ in files}
        for k in [k for k in self.state["offsets"] if k.startswith("csv|") and k not in live]:
            del self.state["offsets"][k]  # purani / hati hui CSV
        out, offs, budget = [], {}, self.CSV_ROUND_BYTES
        more = False
        for _, pth, size in files:
            if budget <= 0:
                more = True  # aur files baaki
                break
            key = "csv|" + pth.lower()
            try:
                with open(pth, "rb") as fh:
                    head = fh.read(4096)
                    enc = "utf-16-le" if head[:2] == b"\xff\xfe" or (len(head) > 3 and head[1:2] == b"\x00" and head[3:4] == b"\x00") else "utf-8"
                    unit = 2 if enc == "utf-16-le" else 1
                    hdr_txt = head.decode(enc, errors="replace").lstrip("\ufeff")
                    header = hdr_txt.splitlines()[0][:2000] if hdr_txt else ""
                    off = self.state["offsets"].get(key)
                    if off is None or off > size:  # pehli baar / file nayi bani: aakhri ~1MB se
                        off = max(0, size - 1_000_000)
                        off -= off % unit
                        first = True
                    else:
                        first = False
                    if off >= size:
                        continue
                    want = min(size - off, budget * unit)
                    fh.seek(off)
                    raw = fh.read(want)
                # adhoori aakhri line agli baar — bytes par hi kaato (decode/encode se ginti na bigde)
                nl = b"\n\x00" if unit == 2 else b"\n"
                cut = raw.rfind(nl)
                while unit == 2 and cut >= 0 and cut % 2:
                    cut = raw.rfind(nl, 0, cut)
                if cut < 0:
                    continue
                raw = raw[:cut + len(nl)]
                end = off + len(raw)
                txt = raw.decode(enc, errors="replace")
                lines = [ln.rstrip("\r") for ln in txt.split("\n") if ln.strip()]
                if first and off > 0 and lines:
                    lines = lines[1:]  # beech se shuru — pehli line adhoori ho sakti hai
                if off == 0 and lines and lines[0].lstrip("\ufeff") == header:
                    lines = lines[1:]
                lines = [ln.lstrip("\ufeff")[:800] for ln in lines][-4000:]
                if lines:
                    out.append({"file": os.path.relpath(pth, base)[:120], "header": header, "lines": lines})
                    budget -= sum(len(x) + 1 for x in lines)
                offs[key] = end
                if end < size - 4 * unit:
                    more = True  # is file mein aur bacha
            except OSError as e:
                log.info("csv nahi padh paya %s: %s", pth, e)
        self.csv_more = getattr(self, "csv_more", False) or more
        return out, offs

    # ---- v34: EA ki ghatnayein (NainaEvents.mqh — MQL5\Files\Naina\ev_*.jsonl)
    EV_ROUND = 1000  # ek baar mein zyada se zyada itni ghatnayein

    @staticmethod
    def ev_files(data_dir):
        base = os.path.join(data_dir, "MQL5", "Files", "Naina")
        if not os.path.isdir(base):
            return []
        out = []
        try:
            for f in os.listdir(base):
                if f.lower().startswith("ev_") and f.lower().endswith(".jsonl"):
                    p = os.path.join(base, f)
                    try:
                        st = os.stat(p)
                    except OSError:
                        continue
                    if time.time() - st.st_mtime < 2 * 86400:
                        out.append((p, st.st_size))
        except OSError:
            return []
        return sorted(out)

    def collect_events(self, data_dir):
        """Nayi poori lines -> ghatnayein. (events, offsets)"""
        files = self.ev_files(data_dir)
        live = {"ev|" + p.lower() for p, _ in files}
        for k in [k for k in self.state["offsets"] if k.startswith("ev|") and k not in live]:
            del self.state["offsets"][k]
        out, offs, more = [], {}, False
        for pth, size in files:
            if len(out) >= self.EV_ROUND:
                more = True
                break
            key = "ev|" + pth.lower()
            off = self.state["offsets"].get(key)
            if off is None or off > size:
                off = max(0, size - 300_000)  # pehli baar: aakhri ~300KB
            if off >= size:
                continue
            try:
                with open(pth, "rb") as fh:
                    fh.seek(off)
                    raw = fh.read(min(size - off, 600_000))
            except OSError as e:
                log.info("ghatna file %s: %s", pth, e)
                continue
            cut = raw.rfind(b"\n")
            if cut < 0:
                continue  # adhoori line — agli baar
            raw = raw[:cut + 1]
            first_mid = off > 0 and self.state["offsets"].get(key) is None
            lines = raw.decode("utf-8", errors="replace").split("\n")
            if first_mid and lines:
                lines = lines[1:]
            used = 0
            for ln in lines:
                used += len(ln.encode("utf-8", errors="replace")) + 1
                ln = ln.strip().lstrip("\ufeff")
                if not ln:
                    continue
                try:
                    e = json.loads(ln)
                except Exception:
                    continue
                if not isinstance(e, dict) or not str(e.get("text") or "").strip():
                    continue
                out.append({"ts": int(e.get("ts") or 0), "ea": str(e.get("ea") or "")[:60], "magic": int(e.get("magic") or 0),
                            "sym": str(e.get("sym") or "")[:20], "kind": str(e.get("kind") or "info")[:20],
                            "cycle": int(e.get("cycle") if e.get("cycle") is not None else -1),
                            "text": str(e.get("text"))[:400], "f": str(e.get("f") or "")[:400]})
                if len(out) >= self.EV_ROUND:
                    more = True
                    break
            offs[key] = off + (used if more else len(raw))
        self.ev_more = getattr(self, "ev_more", False) or more
        return out, offs

    def _probe_events(self, d):
        """Nayi ghatna likhi gayi? (file ka size badla) -> turant bhejo"""
        tot = sum(sz for _, sz in self.ev_files(d))
        key = d.lower()
        was = self.ev_size.get(key)
        self.ev_size[key] = tot
        return was is not None and tot != was

    # ---- presets
    def collect_presets(self, data_dir):
        out, marks = [], {}
        pdir = os.path.join(data_dir, "MQL5", "Presets")
        if not os.path.isdir(pdir):
            return out, marks
        for name in os.listdir(pdir):
            if not name.lower().endswith(".set"):
                continue
            p = os.path.join(pdir, name)
            try:
                mt = int(os.path.getmtime(p))
            except OSError:
                continue
            key = p.lower()
            if self.state["preset_mtime"].get(key) == mt:
                continue
            try:
                out.append({"name": name, "content": read_text_any(p, 100_000)})
                marks[key] = mt
            except OSError:
                continue
        return out[:20], marks

    # ---- v26: har pair ki jaankari (bhav, spread, aam roz ka hilna, margin)
    def collect_symbols(self, names, srv_off):
        mt5, out, now = self.mt5, [], time.time()
        for name in names:
            try:
                si = mt5.symbol_info(name)
                tk = mt5.symbol_info_tick(name)
                if si is None or tk is None:
                    continue
                c = self.sym_cache.get(name)
                if not c or now - c["t"] > 1800:
                    atr = 0.0
                    try:
                        rates = mt5.copy_rates_from_pos(name, mt5.TIMEFRAME_D1, 1, 14)
                        if rates is not None and len(rates):
                            atr = float(sum(float(r["high"]) - float(r["low"]) for r in rates) / len(rates))
                    except Exception:
                        pass
                    mb = ms = 0.0
                    try:
                        mb = float(mt5.order_calc_margin(mt5.ORDER_TYPE_BUY, name, 1.0, float(tk.ask)) or 0)
                        ms = float(mt5.order_calc_margin(mt5.ORDER_TYPE_SELL, name, 1.0, float(tk.bid)) or 0)
                    except Exception:
                        pass
                    c = {"t": now, "atr": atr, "m_buy": mb, "m_sell": ms}
                    self.sym_cache[name] = c
                pt = float(si.point or 0) or 0.00001
                out.append({
                    "name": name, "bid": float(tk.bid), "ask": float(tk.ask),
                    "spread": int(round((float(tk.ask) - float(tk.bid)) / pt)) if tk.ask and tk.bid else int(si.spread or 0),
                    "tick_time": int(tk.time - srv_off), "point": pt, "digits": int(si.digits),
                    "contract": float(si.trade_contract_size or 0), "tick_value": float(si.trade_tick_value or 0),
                    "tick_size": float(si.trade_tick_size or 0), "swap_long": float(si.swap_long or 0), "swap_short": float(si.swap_short or 0),
                    "atr_d1": c["atr"], "margin_buy": c["m_buy"], "margin_sell": c["m_sell"], "trade_mode": int(si.trade_mode),
                })
            except Exception as e:
                log.info("pair %s ki jaankari nahi mili: %s", name, e)
        return out

    # ---- v26: chart par chal rahe EA ki settings (MT5 ki chart files — MT5 jab profile save kare tab taazi hoti hain)
    def collect_charts(self, data_dir, exe):
        prof = "Default"
        try:
            ini = read_text_any(os.path.join(data_dir, "config", "common.ini"), 50_000)
            m = re.search(r"^\s*ProfileLast\s*=\s*(.+?)\s*$", ini, re.M)
            if m:
                prof = m.group(1)
        except OSError:
            pass
        cdir = os.path.join(data_dir, "MQL5", "Profiles", "Charts", prof)
        if not os.path.isdir(cdir):
            return None
        files = sorted(f for f in os.listdir(cdir) if f.lower().endswith(".chr"))
        sig = []
        for f in files:
            try:
                sig.append((f, int(os.path.getmtime(os.path.join(cdir, f)))))
            except OSError:
                pass
        sig = tuple(sig)
        last = self.chart_sig.get(exe)
        if last and last[0] == sig and time.time() - last[1] < 1800:
            return None  # badla nahi (har 30 min ek baar phir bhejte hain, taaki server ke paas rahe)
        charts, syms = [], []
        for f, mt in sig:
            try:
                txt = read_text_any(os.path.join(cdir, f), 300_000)
            except OSError:
                continue
            sm = re.search(r"^symbol=(.+)$", txt, re.M)
            sym = sm.group(1).strip() if sm else ""
            if sym and sym not in syms:
                syms.append(sym)
            em = re.search(r"<expert>(.*?)</expert>", txt, re.S)
            if not em:
                continue
            ex = em.group(1)
            nm = re.search(r"^name=(.+)$", ex, re.M)
            inputs = {}
            im = re.search(r"<inputs>(.*?)</inputs>", ex, re.S)
            if im:
                for ln in im.group(1).splitlines():
                    if "=" in ln:
                        k, v = ln.split("=", 1)
                        k = k.strip()
                        if k and len(inputs) < 300:
                            inputs[k] = v.strip()[:200]
            pm = re.search(r"^period_type=(\d+)", txt, re.M)
            ps = re.search(r"^period_size=(\d+)", txt, re.M)
            charts.append({"file": f, "mtime": mt, "symbol": sym, "expert": (nm.group(1).strip() if nm else "")[:80],
                           "period": f"{pm.group(1) if pm else ''}:{ps.group(1) if ps else ''}", "inputs": inputs})
        self.chart_symbols[exe] = syms[:20]
        return {"profile": prof, "sig": sig, "charts": charts[:100]}

    # ---- v31: ek baar poora purana hisaab + har hafte bhav ka raasta (sirf padhna)
    HIST_V = 1
    def collect_history(self, exe, acc_id, want_hist, want_px):
        mt5 = self.mt5
        if mt5 is None or not (want_hist or want_px):
            return None
        tzs = int((self.srv_cfg or {}).get("tzMin", 330)) * 60
        self.mt5_lock.acquire()
        try:
            if not mt5.initialize(path=exe, timeout=15000):
                return None
            try:
                srv_off = int(self.state["srv_offset"].get(acc_id, 0))
                now_srv = datetime.fromtimestamp(time.time() + srv_off, tz=timezone.utc)
                out = {}
                deals_raw = mt5.history_deals_get(datetime(2000, 1, 1, tzinfo=timezone.utc), now_srv + timedelta(days=1)) or ()
                trades = [d for d in deals_raw if int(d.type) in (0, 1)]
                if want_hist:
                    days, ops = {}, []
                    for d in deals_raw:
                        t = int(d.time - srv_off)
                        typ = int(d.type)
                        if typ not in (0, 1):
                            if typ in (2, 3, 4, 5, 6):  # balance / credit / charge / correction / bonus
                                ops.append([t, typ, round(float(d.profit), 2), (d.comment or "")[:40]])
                            continue
                        day = datetime.fromtimestamp(t + tzs, tz=timezone.utc).strftime("%Y-%m-%d")
                        g = days.setdefault(day, {"o": 0, "ob": 0, "os": 0, "c": 0, "r": 0.0, "w": 0, "l": 0, "lots": 0.0, "m": {}, "s": {}})
                        sym = d.symbol or "?"
                        mg = str(int(d.magic))
                        m = g["m"].setdefault(mg, [0, 0, 0.0])
                        sm = g["s"].setdefault(sym, [0, 0, 0, 0, 0, 0, 0.0, 0.0, 0.0, 0.0])  # o c buy sell w l r best worst lots
                        if int(d.entry) == 0:
                            g["o"] += 1; m[0] += 1; sm[0] += 1; g["lots"] += float(d.volume); sm[9] += float(d.volume)
                            if typ == 0:
                                g["ob"] += 1; sm[2] += 1
                            else:
                                g["os"] += 1; sm[3] += 1
                        else:
                            pl = float(d.profit) + float(d.swap) + float(d.commission)
                            g["c"] += 1; g["r"] += pl; m[1] += 1; m[2] += pl; sm[1] += 1; sm[6] += pl
                            if pl > 0:
                                g["w"] += 1; sm[4] += 1; sm[7] = max(sm[7], pl)
                            elif pl < 0:
                                g["l"] += 1; sm[5] += 1; sm[8] = min(sm[8], pl)
                    for g in days.values():
                        g["r"] = round(g["r"], 2); g["lots"] = round(g["lots"], 2)
                        for m in g["m"].values():
                            m[2] = round(m[2], 2)
                        for sm in g["s"].values():
                            for i in (6, 7, 8, 9):
                                sm[i] = round(sm[i], 2)
                    # EA ki jaanch ke liye pichhle 150 din ki trades (chhota roop)
                    cut = time.time() - 150 * 86400
                    syms, rows = [], []
                    for d in trades:
                        t = int(d.time - srv_off)
                        if t < cut:
                            continue
                        if d.symbol not in syms:
                            syms.append(d.symbol)
                        rows.append([t, syms.index(d.symbol), int(d.type), int(d.entry), float(d.volume), float(d.price),
                                     round(float(d.profit) + float(d.swap) + float(d.commission), 2), int(d.magic), int(d.position_id)])
                    out["hist"] = {"days": days, "ops": ops[-2000:], "deals": {"syms": syms, "rows": rows[-20000:]},
                                   "first": int(deals_raw[0].time - srv_off) if deals_raw else 0}
                if want_px:
                    cnt = {}
                    for d in trades[-5000:]:
                        cnt[d.symbol] = cnt.get(d.symbol, 0) + 1
                    pxs = {}
                    for sym in sorted(cnt, key=lambda k: -cnt[k])[:3]:
                        try:
                            mt5.symbol_select(sym, True)
                            info = mt5.symbol_info(sym)
                            rates = mt5.copy_rates_range(sym, mt5.TIMEFRAME_M15, now_srv - timedelta(days=150), now_srv)
                        except Exception:
                            continue
                        if info is None or rates is None or len(rates) < 100:
                            continue
                        k = 10 ** int(info.digits)
                        pxs[sym] = {"digits": int(info.digits), "point": float(info.point), "t": [int(r["time"] - srv_off) for r in rates],
                                    "h": [int(round(float(r["high"]) * k)) for r in rates], "l": [int(round(float(r["low"]) * k)) for r in rates]}
                    out["px"] = pxs
                return out
            finally:
                mt5.shutdown()
        except Exception as e:
            log.info("purana hisaab nahi mila %s: %s", exe, e)
            return None
        finally:
            self.mt5_lock.release()

    # ---- v31: EA ki jaankari (MT5 folder ke andar hi — bahar kuch nahi)
    @staticmethod
    def _doc_text(path):
        low = path.lower()
        try:
            if low.endswith((".txt", ".md", ".mq5", ".mqh", ".set")):
                return read_text_any(path, 300_000)
            if low.endswith(".docx"):
                import zipfile
                with zipfile.ZipFile(path) as z:
                    x = z.read("word/document.xml").decode("utf-8", errors="replace")
                x = re.sub(r"</w:p>", "\n", x)
                return re.sub(r"<[^>]+>", "", x)
            if low.endswith(".pdf"):
                try:
                    import pypdf
                except Exception:
                    return ""
                r = pypdf.PdfReader(path)
                return "\n".join((pg.extract_text() or "") for pg in r.pages[:60])
        except Exception:
            return ""
        return ""

    def collect_eafiles(self, data_dir, experts, prev_sig=None):
        base = os.path.join(data_dir, "MQL5")
        exdir = os.path.join(base, "Experts")
        if not os.path.isdir(exdir) or not experts:
            return None
        want = {re.split(r"[\\/]", e)[-1].lower().replace(".ex5", "").strip() for e in experts if e}
        found, folders, n = [], set(), 0
        for root, dirs, files in os.walk(exdir):
            if root[len(exdir):].count(os.sep) > 4:
                dirs[:] = []
                continue
            for f in files:
                n += 1
                if n > 5000:
                    break
                stem, ext = os.path.splitext(f)
                if stem.lower() in want and ext.lower() in (".mq5", ".ex5"):
                    folders.add(root)
                    if ext.lower() == ".mq5":
                        found.append(os.path.join(root, f))
        docs = []
        for fd in list(folders) + [os.path.join(base, "Files")]:
            if not os.path.isdir(fd):
                continue
            for f in sorted(os.listdir(fd))[:200]:
                pth = os.path.join(fd, f)
                if os.path.isfile(pth) and f.lower().endswith((".txt", ".md", ".pdf", ".docx")) and os.path.getsize(pth) < 5_000_000:
                    docs.append(pth)
        paths = found[:10] + docs[:20]
        sig = "|".join(f"{os.path.basename(x)}:{int(os.path.getmtime(x))}" for x in paths)
        if not paths or sig == prev_sig:
            return None  # badla nahi — dobara padhne ki zaroorat nahi
        items, total = [], 0
        for pth in paths:
            txt = self._doc_text(pth)
            if not txt.strip():
                continue
            txt = txt[:120_000 if pth.lower().endswith(".mq5") else 60_000]
            if total + len(txt) > 600_000:
                break
            total += len(txt)
            items.append({"name": os.path.basename(pth), "kind": "code" if pth.lower().endswith(".mq5") else "doc", "text": txt})
        return {"sig": sig, "items": items}

    # ---- MT5 live data
    def collect_mt5(self, exe):
        """Chalu terminal se jud kar live data lo. Terminal band ho to kuch nahi (MT5 ko khud nahi kholte)."""
        mt5 = self.mt5
        if mt5 is None:
            return None, {"connected": False, "trade_allowed": False}
        self.mt5_lock.acquire()
        if not mt5.initialize(path=exe, timeout=15000):
            self.mt5_lock.release()
            log.warning("MT5 se nahi jud paya %s: %s", exe, mt5.last_error())
            return None, {"connected": False, "trade_allowed": False}
        try:
            ai = mt5.account_info()
            ti = mt5.terminal_info()
            if ai is None:
                return None, {"connected": bool(ti and ti.connected), "trade_allowed": bool(ti and ti.trade_allowed)}
            acc_id = f"{ai.login}@{ai.server}"
            positions = mt5.positions_get() or ()
            orders = mt5.orders_total() or 0
            # Broker server ka time -> UTC: tick ke time se faasla (aadhe ghante tak gol)
            srv_off = self.state["srv_offset"].get(acc_id, 0)
            syms = [p.symbol for p in positions] or ["XAUUSD"]
            tick = mt5.symbol_info_tick(syms[0])
            if tick is not None:
                diff = tick.time - time.time()
                rounded = round(diff / 1800.0) * 1800
                # Sirf taaza tick (aadhe ghante ki seedh se 2 minute ke andar) par bharosa; Shanivaar/Itvaar ka purana tick nahi
                if abs(diff) < 15 * 3600 and abs(diff - rounded) < 120:
                    srv_off = int(rounded)
                    self.state["srv_offset"][acc_id] = srv_off
            last_ticket = int(self.state["last_ticket"].get(acc_id, 0))
            # MT5 package UTC-naam wala (server) time leta hai; timezone-aware datetime do taake local time se na khiske
            now_srv = datetime.fromtimestamp(time.time() + srv_off, tz=timezone.utc)
            if last_ticket == 0:
                frm = now_srv.replace(hour=0, minute=0, second=0, microsecond=0)  # pehli baar: aaj se
            else:
                frm = now_srv - timedelta(days=3)
            deals_raw = mt5.history_deals_get(frm, now_srv + timedelta(days=1)) or ()
            # v26: deal ka maanga hua bhav (order ka bhav) — slippage ke liye
            req = {}
            try:
                for o in (mt5.history_orders_get(frm, now_srv + timedelta(days=1)) or ()):
                    req[int(o.ticket)] = (float(o.price_open or 0), int(o.type))
            except Exception as e:
                log.info("orders history nahi mili: %s", e)
            deals = []
            max_t = last_ticket
            for d in deals_raw:
                if d.ticket <= last_ticket:
                    continue
                max_t = max(max_t, d.ticket)
                deals.append({
                    "ticket": int(d.ticket), "time": int(d.time - srv_off), "symbol": d.symbol, "type": int(d.type),
                    "entry": int(d.entry), "volume": float(d.volume), "price": float(d.price), "profit": float(d.profit),
                    "swap": float(d.swap), "commission": float(d.commission), "magic": int(d.magic),
                    "comment": d.comment or "", "position_id": int(d.position_id),
                    "order": int(d.order), "req_price": req.get(int(d.order), (0.0, -1))[0], "order_type": req.get(int(d.order), (0.0, -1))[1],
                })
            # v26: pending orders (sirf padhna)
            pend = []
            try:
                for o in (mt5.orders_get() or ())[:500]:
                    pend.append({"ticket": int(o.ticket), "symbol": o.symbol, "type": int(o.type), "volume": float(o.volume_current),
                                 "price": float(o.price_open), "stoplimit": float(o.price_stoplimit or 0), "sl": float(o.sl or 0),
                                 "tp": float(o.tp or 0), "magic": int(o.magic), "comment": o.comment or ""})
            except Exception as e:
                log.info("pending orders nahi mile: %s", e)
            want = []
            for x in [p.symbol for p in positions] + [o["symbol"] for o in pend] + self.chart_symbols.get(exe, []) + [d.symbol for d in deals_raw]:
                if x and x not in want:
                    want.append(x)
            symbols = self.collect_symbols(want[:20], srv_off)
            data = {
                "account": {"login": int(ai.login), "server": ai.server, "name": ai.name, "currency": ai.currency, "company": ai.company,
                            "leverage": int(getattr(ai, "leverage", 0) or 0), "so_mode": int(getattr(ai, "margin_so_mode", 0) or 0),
                            "so_level": float(getattr(ai, "margin_so_so", 0) or 0), "so_call": float(getattr(ai, "margin_so_call", 0) or 0),
                            "margin_mode": int(getattr(ai, "margin_mode", -1) if getattr(ai, "margin_mode", None) is not None else -1)},
                "live": {
                    "balance": float(ai.balance), "equity": float(ai.equity), "profit": float(ai.profit),
                    "margin": float(ai.margin), "margin_level": float(ai.margin_level or 0), "orders_count": int(orders),
                    "positions": [{
                        "ticket": int(p.ticket), "symbol": p.symbol, "type": int(p.type), "volume": float(p.volume),
                        "price_open": float(p.price_open), "profit": float(p.profit + p.swap), "magic": int(p.magic),
                        "comment": p.comment or "", "time": int(p.time - srv_off),
                    } for p in positions][:500],
                    "orders": pend,
                    "symbols": symbols,
                },
                "deals": deals[:2000],
                "_max_ticket": max_t if len(deals) <= 2000 else int(deals[1999]["ticket"]),
                "_acc_id": acc_id,
            }
            # v29: pichhle bhejne se ab tak ka sabse kam floating (har 2 sec ki jaanch se) — drawdown sahi rahe
            fm = self.fmin.get(acc_id)
            cur = float(ai.profit)
            if fm is None or cur <= fm[0]:
                fm = (cur, int(time.time()))
            data["live"]["float_min"] = float(fm[0])
            data["live"]["float_min_ts"] = int(fm[1])
            return data, {"connected": bool(ti and ti.connected), "trade_allowed": bool(ti and ti.trade_allowed)}
        finally:
            mt5.shutdown()
            self.mt5_lock.release()

    # ---- login <-> account jodaayiyan (ek login mein ek ya kai account; sirf jo jode wahi)
    def bindings(self):
        """config se saari jodaayiyan: [{token/hub, user, label, accounts:[login numbers]}].
        accounts khaali = us login ko kuch mat bhejo (khud se koi account nahi jodte)."""
        src = self.cfg.get("accounts")
        if not (isinstance(src, list) and src):
            if self.cfg.get("token") or self.cfg.get("hub"):  # legacy single login (migration ke pehle)
                src = [{"token": self.cfg.get("token"), "hub": self.cfg.get("hub"), "user": self.cfg.get("user", ""),
                        "accounts": ([self.cfg["account"]] if self.cfg.get("account") else []), "label": self.cfg.get("user", "")}]
            else:
                return []
        out = []
        for a in src:
            if not (a.get("token") or a.get("hub")):
                continue
            al = a.get("accounts")
            if not isinstance(al, list):  # purana single "account" -> list
                al = [a["account"]] if a.get("account") else []
            al = [int(x) for x in al if str(x).strip().lstrip("-").isdigit()]
            out.append({"token": a.get("token"), "hub": a.get("hub"), "user": a.get("user", ""),
                        "label": a.get("label") or a.get("user", ""), "accounts": al})
        return out

    def list_accounts(self):
        """Is machine par chalu terminals ke account (login chunne ke liye). [{login, server, name, company}]"""
        out = []
        if self.mt5 is None:
            return out
        running = running_exes()
        for d in find_data_dirs(self.cfg):
            exe = terminal_exe(d)
            if running is not None and os.path.normcase(os.path.abspath(exe)) not in running:
                continue
            with self.mt5_lock:
                try:
                    if not self.mt5.initialize(path=exe, timeout=15000):
                        continue
                    ai = self.mt5.account_info()
                    if ai:
                        out.append({"login": int(ai.login), "server": ai.server, "name": ai.name or "", "company": ai.company or ""})
                except Exception:
                    pass
                finally:
                    try:
                        self.mt5.shutdown()
                    except Exception:
                        pass
        # ek hi login do baar na aaye
        seen, uniq = set(), []
        for a in out:
            if a["login"] in seen:
                continue
            seen.add(a["login"])
            uniq.append(a)
        return uniq

    # ---- ek chakkar: saare terminal ek baar padho, phir har login ko sirf uska account bhejo
    def _extras_for(self, d, exe, acc_id, charts):
        if time.time() - self.xfail.get(acc_id, 0) < 3600:
            return None  # pichhli baar nahi gaya — ghante baad phir
        ex = {"acc": acc_id}
        want_hist = self.state["hist_v"].get(acc_id) != self.HIST_V
        want_px = time.time() - float(self.state["px_ts"].get(acc_id, 0)) > 7 * 86400
        h = self.collect_history(exe, acc_id, want_hist, want_px)
        if h:
            if "hist" in h:
                ex["hist"] = h["hist"]
            if "px" in h:
                ex["px"] = h["px"]
        try:
            experts = [c.get("expert") for c in ((charts or {}).get("list") or []) if c.get("expert")]
            ef = self.collect_eafiles(d, experts, self.state["eaf_sig"].get(acc_id))
            if ef:
                ex["eafiles"] = ef
        except Exception as e:
            log.info("EA files nahi padh paya: %s", e)
        return ex if len(ex) > 1 else None

    def scan_terminals(self):
        self.csv_more = False  # v32: is chakkar mein CSV ka bacha hissa?
        self.ev_more = False  # v34: ghatnayein baaki?
        self._bound_now = {a for b in self.bindings() for a in (b.get("accounts") or [])}
        dirs = find_data_dirs(self.cfg)
        running = running_exes()
        budget = int(self.cfg.get("max_log_lines", 3000))
        items = []  # [{term, frag, login}]
        for d in dirs:
            exe = terminal_exe(d)
            is_running = True if running is None else os.path.normcase(os.path.abspath(exe)) in running
            t = {"account": None, "terminal": {"id": term_id(d), "path": d, "running": is_running, "connected": False, "trade_allowed": False}}
            if self.log_silent.get(d):
                t["log_silent"] = True  # v29: Reporter ne dekha — log khamosh
            frag = {"offsets": {}, "tickets": {}, "presets": {}, "charts": {}}
            login = None
            if is_running:
                data, tinfo = self.collect_mt5(exe)
                t["terminal"].update(tinfo)
                if data:
                    login = int(data["account"]["login"])
                    t["account"] = data["account"]
                    t["live"] = data["live"]
                    t["deals"] = data["deals"]
                    frag["tickets"][data["_acc_id"]] = data["_max_ticket"]
                    # Logs/presets sirf tab jab account pata ho (warna agli baar)
                    logs, offs = self.collect_logs(d, budget)
                    budget -= len(logs)
                    t["logs"] = logs
                    frag["offsets"].update(offs)
                    presets, marks = self.collect_presets(d)
                    t["presets"] = presets
                    frag["presets"].update(marks)
                    try:  # v34: EA ki ghatnayein (NainaEvents)
                        evs, eoffs = self.collect_events(d)
                        if evs:
                            t["events"] = evs
                        frag["offsets"].update(eoffs)
                    except Exception as e:
                        log.info("ghatna: %s", e)
                    try:  # v32: EA ki CSV
                        csvs, coffs = self.collect_csv(d)
                        if csvs:
                            t["csv"] = csvs
                        frag["offsets"].update(coffs)
                    except Exception as e:
                        log.info("csv: %s", e)
                    try:
                        ch = self.collect_charts(d, exe)
                    except Exception as e:
                        ch = None
                        log.info("chart files nahi padh paya %s: %s", d, e)
                    if ch is not None:
                        t["charts"] = {"profile": ch["profile"], "list": ch["charts"]}
                        frag["charts"][exe] = ch["sig"]
            extras = None
            if login is not None and login in self._bound_now:  # v31: sirf chune hue account
                extras = self._extras_for(d, exe, data["_acc_id"], t.get("charts"))
            items.append({"term": t, "frag": frag, "login": login, "dir": d, "exe": exe, "extras": extras})
        self.terminals_seen = len(dirs)
        return items

    @staticmethod
    def _merge_frags(frags):
        c = {"offsets": {}, "tickets": {}, "presets": {}, "charts": {}}
        for f in frags:
            c["offsets"].update(f.get("offsets", {}))
            c["tickets"].update(f.get("tickets", {}))
            c["presets"].update(f.get("presets", {}))
            c["charts"].update(f.get("charts", {}))
        return c

    def _prune_job(self, token):
        return {"token": token, "hub": None, "prune": True, "label": "account hataye", "accounts": [], "want": 0, "found": 0,
                "body": {"v": 1, "batch": uuid.uuid4().hex, "terminals": [], "bound": [],
                         "reporter": {"id": self.reporter_id, "host": os.environ.get("COMPUTERNAME", "VPS"), "version": VERSION}},
                "commits": {"offsets": {}, "tickets": {}, "presets": {}, "charts": {}}}

    def build_jobs(self):
        binds = self.bindings()
        self.unpicked = sum(1 for b in binds if not b.get("accounts"))
        # v30: jin logins mein ab koi account nahi (ya jo login hataya) — server ko ek baar khaali list
        prune = [b["token"] for b in binds if b.get("token") and not b.get("accounts") and b["token"] not in self.pruned]
        prune += [t for t in self.prune_tokens if t not in self.pruned and t not in prune]
        jobs = [self._prune_job(t) for t in prune]
        if not any(b.get("accounts") for b in binds):  # kahin koi account chuna hi nahi — scan bhi nahi
            self.probe_dirs = []
            return jobs
        items = self.scan_terminals()
        probe = []
        for b in binds:
            accs = b.get("accounts") or []
            if not accs:  # khud se koi account nahi jodte — sirf jo jode wahi
                continue
            if b.get("token"):
                self.pruned.discard(b["token"])  # phir se account jude — aage khaali hone par phir batana
            aset = set(accs)
            sel = [it for it in items if it["login"] in aset]
            for it in sel:
                if (it["dir"], it["exe"]) not in [(x[0], x[1]) for x in probe]:
                    probe.append((it["dir"], it["exe"], it["login"]))
            body = {"v": 1, "batch": uuid.uuid4().hex,
                    "reporter": {"id": self.reporter_id, "host": os.environ.get("COMPUTERNAME", "VPS"), "version": VERSION},
                    "terminals": [it["term"] for it in sel],
                    "bound": [int(x) for x in accs]}  # v30: is login ke chune hue account — baaki server se hatenge
            commits = self._merge_frags([it["frag"] for it in sel])
            jobs.append({"token": b.get("token"), "hub": b.get("hub"), "body": body, "commits": commits,
                         "label": b.get("label") or b.get("user") or "", "accounts": accs,
                         "want": len(accs), "found": sum(1 for it in sel if it["login"] is not None)})
            for it in sel:  # v31: purana hisaab / EA jaankari / bhav — alag (bada) sandesh, sirf HTTP se
                ex = it.get("extras")
                if ex and b.get("token"):
                    jobs.append({"token": b.get("token"), "hub": None, "extra": True, "label": "purana hisaab", "accounts": [], "want": 0, "found": 0,
                                 "body": {"v": 1, "account": {"login": it["login"], "server": (it["term"].get("account") or {}).get("server", "")},
                                          **{k: v for k, v in ex.items() if k != "acc"}},
                                 "commits": {"offsets": {}, "tickets": {}, "presets": {}, "charts": {}},
                                 "xcommit": {"acc": ex["acc"], "hist": "hist" in ex, "px": "px" in ex, "eaf": (ex.get("eafiles") or {}).get("sig")}})
        self.probe_dirs = probe
        return jobs

    def send_job(self, job):
        import requests
        if job.get("extra"):  # v31
            r = requests.post(SERVER + "/api/history", json=job["body"], timeout=120, headers={"Authorization": "Bearer " + job["token"]})
            if r.status_code != 200:
                raise RuntimeError(f"history {r.status_code}: {r.text[:120]}")
            return r.json()
        ln = self.lines.get(job.get("token") or "")
        if ln is not None and ln.ok:
            try:
                return ln.send_ingest(job["body"])
            except Exception as e:
                log.info("line se nahi gaya, HTTP se: %s", e)
        if job.get("token"):
            r = requests.post(SERVER + "/api/ingest", json=job["body"], timeout=20, headers={"Authorization": "Bearer " + job["token"]})
        elif job.get("hub"):
            r = requests.post(SERVER + "/api/ingest/" + job["hub"], json=job["body"], timeout=20)
        else:
            raise RuntimeError("login nahi")
        if r.status_code in (401, 403):
            try:
                msg = r.json().get("error", "")
            except Exception:
                msg = ""
            raise RuntimeError(msg or ("Login band hai" if r.status_code == 403 else "Login galat — dobara login karo"))
        if r.status_code != 200:
            raise RuntimeError(f"server {r.status_code}: {r.text[:200]}")
        return r.json()

    def commit(self, commits):
        for k in commits["tickets"].keys():
            self.fmin.pop(k, None)  # v29: naya daur — sabse kam floating phir se ginna
        self.state["offsets"].update(commits["offsets"])
        for k, v in commits["tickets"].items():
            self.state["last_ticket"][k] = max(int(self.state["last_ticket"].get(k, 0)), int(v))
        self.state["preset_mtime"].update(commits["presets"])
        for exe, sig in commits.get("charts", {}).items():
            self.chart_sig[exe] = (sig, time.time())
        save_json(STATE_PATH, self.state)

    # ---- v29: har 2 sec ki jaanch (sirf computer par — server ko kuch nahi jaata)
    def _probe_mt5(self, exe):
        mt5 = self.mt5
        self.mt5_lock.acquire()
        try:
            if not mt5.initialize(path=exe, timeout=5000):
                return None
            try:
                ai = mt5.account_info()
                ti = mt5.terminal_info()
                conn, algo = bool(ti and ti.connected), bool(ti and ti.trade_allowed)
                if ai is None:
                    return {"sig": ("noacc", conn, algo), "acc": None}
                pos = mt5.positions_get() or ()
                nowu = datetime.now(timezone.utc)
                dt = mt5.history_deals_total(nowu - timedelta(days=2), nowu + timedelta(days=2)) or 0
                sig = (int(ai.login), len(pos), round(sum(float(p.volume) for p in pos), 2), int(dt), conn, algo)
                return {"sig": sig, "acc": f"{ai.login}@{ai.server}", "profit": float(ai.profit), "balance": float(ai.balance),
                        "ml": float(ai.margin_level or 0), "npos": len(pos)}
            finally:
                mt5.shutdown()
        finally:
            self.mt5_lock.release()

    def _probe_logs(self, d, is_run, cfg, now):
        """Nayi log lines mein error / khaas shabd? Log khamosh? (True = bhejo)"""
        kws = [str(k).upper() for k in (cfg.get("keywords") or []) if k]
        found, act = False, False
        today = datetime.now().strftime("%Y%m%d")
        for sub in (os.path.join("MQL5", "Logs"), "Logs"):
            path = os.path.join(d, sub, today + ".log")
            if not os.path.isfile(path):
                continue
            key = path.lower()
            off = self.probe_off.get(key)
            if off is None:  # pehli baar: abhi se aage dekho
                self.probe_off[key] = os.path.getsize(path)
                continue
            try:
                lines, new_off = tail_utf16(path, off, 500)
            except OSError:
                continue
            if new_off != off:
                act = True
            self.probe_off[key] = new_off
            for ln in lines:
                if ERR_RE.search(ln) or any(k in ln.upper() for k in kws):
                    found = True
        if act:
            self.log_act[d] = now
            self.log_silent[d] = False
        else:
            self.log_act.setdefault(d, now)
        silmin = float(cfg.get("logSilenceMin") or 0)
        if silmin and is_run and datetime.now().weekday() < 5 and not self.log_silent.get(d) and now - self.log_act[d] > silmin * 60:
            self.log_silent[d] = True
            found = True
        return found

    def probe_all(self):
        """(turant_bhejo, log_wajah) — trade/MT5/khatra = turant; log = thoda ruk kar (bahut baatooni EA ke liye)"""
        if self.mt5 is None or not self.probe_dirs:
            return False, False
        cfg = self.srv_cfg or {}
        running = running_exes()
        now = time.time()
        core, logt = False, False
        mv_min = float(cfg.get("moveMin", 2) or 0)
        mv_pct = float(cfg.get("movePct", 0.25) or 0)
        moved, changed, seen = False, False, {}
        for d, exe, _login in list(self.probe_dirs):
            st = self.probe_st.setdefault(exe, {})
            is_run = True if running is None else os.path.normcase(os.path.abspath(exe)) in running
            info = self._probe_mt5(exe) if is_run else None
            sig = ("off",) if info is None else info["sig"]
            if "sig" in st and st["sig"] != sig:
                core = True  # trade lagi/kati/partial, MT5 band/chalu, judaav, AutoTrading
            st["sig"] = sig
            if info and info.get("acc"):
                acc, fl, bal, ml, npos = info["acc"], info["profit"], info["balance"], info["ml"], info["npos"]
                fm = self.fmin.get(acc)
                if fm is None or fl < fm[0]:
                    self.fmin[acc] = (fl, int(now))
                band = sum(1 for b in (cfg.get("marginBands") or MARGIN_BANDS) if npos and ml and ml < b)
                if st.get("band") is not None and (band > st["band"] or st["band"] - band >= 2):
                    core = True  # margin ek seedhi neeche (ya kaafi sudhra)
                st["band"] = band
                lim = abs(float((cfg.get("floatLimits") or {}).get(acc, cfg.get("floatLimit", 0)) or 0))
                over = bool(lim and fl <= -lim)
                if st.get("over") is not None and over != st["over"]:
                    core = True  # floating had paar / wapas
                st["over"] = over
                pct = float(cfg.get("floatStepPct", 5) or 0)
                step = int(max(0.0, -fl) // (bal * pct / 100.0)) if bal > 0 and pct else 0
                if st.get("step") is not None and step > st["step"]:
                    core = True  # floating balance ka 5% aur gehra
                st["step"] = step
                # v34: data khud aaye — floating kitni hili (pichhli bheji halat se)
                seen[acc] = fl
                base = self.fl_base.get(acc)
                if base is None:
                    changed = True
                else:
                    diff = abs(fl - base)
                    if diff > 0.009:
                        changed = True
                    if diff >= max(mv_min, bal * mv_pct / 100.0 if bal > 0 else 0):
                        moved = True
            try:
                if self._probe_events(d):
                    core = True  # v34: EA ne nayi ghatna likhi — turant
            except Exception as e:
                log.info("ghatna jaanch: %s", e)
            try:
                if self._probe_logs(d, is_run, cfg, now):
                    logt = True
            except Exception as e:
                log.info("log jaanch: %s", e)
        self.probe_fl, self.moved, self.changed = seen, moved, changed
        return core, logt

    def send_still(self):
        """v34: kuch nahi badla — server ko bas itna batao ki data abhi bhi sahi hai (database mein kuch nahi likha jaata)"""
        accs = sorted(self.probe_fl.keys())
        if not accs:
            return False
        sent = False
        for ln in list(self.lines.values()):
            if ln.ok and ln.ws is not None:
                try:
                    ln.ws.send(json.dumps({"t": "still", "accs": accs}))
                    sent = True
                except Exception as e:
                    log.info("still: %s", e)
        if sent:
            self.still_sent += 1
            self.status = f"Chal raha hai · kuch nahi badla · {datetime.now():%H:%M:%S}"
        return sent

    def _ensure_lines(self):
        toks = {b.get("token") for b in self.bindings() if b.get("token") and b.get("accounts")}
        for t in toks:
            if t not in self.lines:
                self.lines[t] = HubLine(self, t)
        for t in list(self.lines.keys()):
            if t not in toks:
                self.lines.pop(t).close()

    def _send_round(self):
        if self.pending_jobs is None:
            self.pending_jobs = self.build_jobs()
        remaining, okc, last_err, want, found = [], 0, None, 0, 0
        for job in self.pending_jobs:
            want += job.get("want", 0)
            found += job.get("found", 0)
            try:
                self.send_job(job)
                self.commit(job["commits"])
                if not job.get("extra") and not job.get("prune"):
                    self._mirror_test(job["body"])  # v33
                if job.get("prune"):
                    self.pruned.add(job["token"])
                    self.prune_tokens.discard(job["token"])
                xc = job.get("xcommit")
                if xc:  # v31: ek baar ho gaya — dobara nahi
                    if xc["hist"]:
                        self.state["hist_v"][xc["acc"]] = self.HIST_V
                    if xc["px"]:
                        self.state["px_ts"][xc["acc"]] = time.time()
                    if xc["eaf"]:
                        self.state["eaf_sig"][xc["acc"]] = xc["eaf"]
                    save_json(STATE_PATH, self.state)
                okc += 1
            except Exception as e:
                if job.get("xcommit"):  # v31: bada sandesh nahi gaya — roz ka data na ruke; ghante baad phir
                    self.xfail[job["xcommit"]["acc"]] = time.time()
                    log.warning("purana hisaab nahi gaya: %s", e)
                    continue
                remaining.append(job)
                last_err = e
                log.warning("send error (%s): %s", job.get("label", ""), e)
        if remaining:
            self.pending_jobs = remaining  # wahi batch id — agli baar dobara; server dobara nahi ginega
            self.ok = False
            self.status = f"{okc} bheja, {len(remaining)} baaki — {str(last_err)[:60]}"
        elif not self.pending_jobs:  # koi job nahi — kisi login mein account chuna hi nahi
            self.pending_jobs = None
            self.ok = False
            self.status = "Account chuna nahi — 'Accounts' mein account number jodo"
        else:
            self.pending_jobs = None
            self.last_send = time.time()
            self.fl_base = dict(self.probe_fl)  # v34: is halat se aage ki hil-dul ginenge
            self.moved = self.changed = False
            self.ok = True
            bits = [f"{okc} login"]
            if want - found > 0:
                bits.append(f"{want - found} account band")
            if self.unpicked:
                bits.append(f"{self.unpicked} mein account chuna nahi")
            self.status = "Chal raha hai · " + ", ".join(bits) + f" · {datetime.now():%H:%M:%S}"

    def _decide(self, t0, line_ok, live, core, logt, next_full, last_try):
        """v34: bhejna hai? -> (due, next_full). Badlaav/khatra = turant; app khuli + floating hili = 15 sec; baari aane par kuch na badla = sirf 'sab waisa hi'"""
        if self.pending_jobs:  # pichhli baar nahi gaya — 10 sec baad dobara
            due = t0 - last_try >= 10
        else:
            cfg = self.srv_cfg or {}
            due = self.force_send or core or (logt and t0 - self.last_send >= 30) or (self.csv_more and t0 - self.last_send >= 10) or (getattr(self, "ev_more", False) and t0 - self.last_send >= 5)
            # v34: app khuli ho aur floating had se zyada hile to turant (kam se kam moveSec ke faasle par)
            if not due and live and line_ok and self.moved and t0 - self.last_send >= float(cfg.get("moveSec", 15) or 15):
                due = True
            if not due:
                due = (live and t0 >= next_full) if line_ok else t0 >= next_full
                # v34: baari aayi par MT5 mein kuch nahi badla -> poora data nahi, sirf "sab waisa hi" (chhota sandesh)
                if due and line_ok and self.probe_fl and not self.changed and self.send_still():
                    due = False
                    next_full = time.time() + float(cfg.get("liveSec", 300))
        return due, next_full

    def loop(self):
        next_full = 0.0
        last_try = 0.0
        while not self.stop.is_set():
            t0 = time.time()
            if not self.bindings() and not self.prune_tokens:
                self.status, self.ok = "Login nahi kiya", False
                self.stop.wait(3)
                continue
            self._ensure_lines()
            line_ok = any(ln.ok for ln in self.lines.values())
            live = any(ln.live for ln in self.lines.values() if ln.ok)
            core, logt = False, False
            try:
                core, logt = self.probe_all()
            except Exception as e:
                log.info("jaanch mein dikkat: %s", e)
            due, next_full = self._decide(t0, line_ok, live, core, logt, next_full, last_try)
            if due:
                self.force_send = False
                last_try = t0
                self._send_round()
                period = float((self.srv_cfg or {}).get("liveSec", 300)) if line_ok else max(60.0, float(self.cfg.get("interval_sec", 300)))
                next_full = time.time() + period
            elif self.ok and line_ok:
                self.status = ("Chal raha hai · app khuli — badlaav par turant" if live else "Chal raha hai · app band — sirf trade/khatre par") + f" · {datetime.now():%H:%M:%S}"
            self.stop.wait(2)


# ---------------------------------------------------------------- Windows UI (tray + settings)
def _migrate_cfg(cfg):
    """Purana config -> nayi accounts list jahaan har entry ka 'accounts' (login numbers ki list) ho."""
    if not isinstance(cfg.get("accounts"), list):
        cfg["accounts"] = []
    if (cfg.get("token") or cfg.get("hub")) and not cfg["accounts"]:  # pre-v41 single login
        cfg["accounts"].append({"token": cfg.get("token", ""), "hub": cfg.get("hub", ""), "user": cfg.get("user", ""),
                                "accounts": ([int(cfg["account"])] if str(cfg.get("account") or "").lstrip("-").isdigit() else []),
                                "label": cfg.get("user", "")})
    for k in ("token", "hub", "account"):  # top-level ab entry mein — do baar na jaaye
        cfg.pop(k, None)
    for e in cfg["accounts"]:  # v41 ka single "account" -> "accounts" list
        if not isinstance(e.get("accounts"), list):
            a = e.get("account")
            e["accounts"] = [int(a)] if str(a or "").lstrip("-").isdigit() else []
        e["accounts"] = [int(x) for x in e["accounts"] if str(x).strip().lstrip("-").isdigit()]
        e.pop("account", None)
        e.setdefault("label", e.get("user", ""))


def _edit_accounts_dialog(parent, rep, binding, title, on_save):
    """Ek login ke account (ek ya kai) jodo/hatao. Sirf jo yahaan ho wahi us Naina mein dikhenge — khud se kuch nahi."""
    import tkinter as tk
    from tkinter import messagebox
    import threading as _th

    win = tk.Toplevel(parent)
    win.title(title)
    win.geometry("540x520")
    win.transient(parent)
    win.grab_set()
    nums = [int(x) for x in (binding.get("accounts") or []) if str(x).strip().lstrip("-").isdigit()]

    tk.Label(win, text=f"Login: {binding.get('user') or binding.get('label') or '—'}", fg="#111").pack(anchor="w", padx=12, pady=(12, 2))
    tk.Label(win, text="Is login ke account (jitne jodoge utne is Naina mein dikhenge). Khud se koi account nahi judega — sirf jo yahaan honge.",
             wraplength=512, justify="left", fg="#555").pack(anchor="w", padx=12, pady=(0, 6))
    lb = tk.Listbox(win, height=6)
    lb.pack(fill="x", padx=12)

    def redraw():
        lb.delete(0, tk.END)
        for n in nums:
            lb.insert(tk.END, str(n))
        if not nums:
            lb.insert(tk.END, "(abhi koi account nahi — niche number daal kar 'Jodo')")

    def add_num(n=None):
        v = (str(n) if n is not None else nv.get()).strip()
        if not v.lstrip("-").isdigit():
            messagebox.showerror("Naina Reporter", "Account ka login number (sirf ank) daalo")
            return
        iv = int(v)
        if iv not in nums:
            nums.append(iv)
        nv.set("")
        redraw()

    def remove_sel():
        s = lb.curselection()
        if s and s[0] < len(nums):
            nums.pop(s[0])
            redraw()

    redraw()
    row = tk.Frame(win)
    row.pack(fill="x", padx=12, pady=(8, 2))
    tk.Label(row, text="Account number:").pack(side="left")
    nv = tk.StringVar(win)
    ent = tk.Entry(row, textvariable=nv, width=18)
    ent.pack(side="left", padx=6)
    ent.bind("<Return>", lambda e: add_num())
    tk.Button(row, text="Jodo", width=8, command=lambda: add_num()).pack(side="left")
    tk.Button(win, text="Chuna hua account hatao", command=remove_sel).pack(anchor="w", padx=12, pady=(4, 2))

    detf = tk.LabelFrame(win, text="Is machine par mile account (dabao to jud jaaye)")
    detf.pack(fill="both", expand=True, padx=12, pady=(8, 4))
    info = tk.Label(detf, text="Dhoondh rahe hain…", fg="#555")
    info.pack(anchor="w", padx=6, pady=4)

    def scan():
        accs = rep.list_accounts()

        def apply():
            info.destroy()
            if not accs:
                tk.Label(detf, text="Koi chalu account nahi mila (MT5 band ho sakta hai) — upar number khud daalo.",
                         fg="#555", wraplength=480, justify="left").pack(anchor="w", padx=6)
            for a in accs:
                tk.Button(detf, text=f"+ {a['login']}   {a.get('name', '')} ({a.get('server', '')})", anchor="w",
                          command=lambda L=a["login"]: add_num(L)).pack(fill="x", padx=6, pady=1)
        win.after(0, apply)
    _th.Thread(target=scan, daemon=True).start()

    def do_save():
        binding["accounts"] = list(nums)
        on_save()
        win.destroy()

    br = tk.Frame(win)
    br.pack(fill="x", padx=12, pady=10)
    tk.Button(br, text="Save", width=12, command=do_save).pack(side="left")
    tk.Button(br, text="Band karo", width=10, command=win.destroy).pack(side="right")


def _add_account_dialog(parent, rep, cfg, on_done):
    """Naya login jodo: username+password se login, phir uske account chuno."""
    import tkinter as tk
    from tkinter import messagebox
    import requests

    win = tk.Toplevel(parent)
    win.title("Naya login jodo")
    win.geometry("460x240")
    win.transient(parent)
    win.grab_set()
    tk.Label(win, text="Us aadmi ka username (email)").pack(anchor="w", padx=12, pady=(14, 2))
    e1 = tk.Entry(win, width=56)
    e1.pack(padx=12, fill="x")
    tk.Label(win, text="Password").pack(anchor="w", padx=12, pady=(8, 2))
    e2 = tk.Entry(win, width=56, show="•")
    e2.pack(padx=12, fill="x")

    def do_login():
        user, pw = e1.get().strip().lower(), e2.get().strip()
        if not user or not pw:
            messagebox.showerror("Naina Reporter", "Username aur password dono daalo")
            return
        try:
            r = requests.post(SERVER + "/api/login", json={"email": user, "password": pw, "kind": "reporter"}, timeout=20)
            j = r.json()
        except Exception as ex:
            messagebox.showerror("Naina Reporter", f"Server se judaav nahi hua: {str(ex)[:80]}")
            return
        if not j.get("ok"):
            messagebox.showerror("Naina Reporter", j.get("error") or "Login nahi hua")
            return
        binding = {"token": j["token"], "hub": "", "user": user, "label": user, "accounts": []}
        win.destroy()

        def saved():
            cfg.setdefault("accounts", [])
            cfg["accounts"] = [a for a in cfg["accounts"] if a.get("user") != user]  # wahi user do baar na ho
            cfg["accounts"].append(binding)
            on_done()
        _edit_accounts_dialog(parent, rep, binding, f"Account jodo — {user}", on_save=saved)

    tk.Button(win, text="Login karo", width=14, command=do_login).pack(pady=16)


def accounts_manager(rep):
    """Kai login, har login mein ek ya kai account. Ek VPS par kai alag logon ko kai account dene ke liye."""
    import tkinter as tk
    from tkinter import messagebox

    cfg = rep.cfg
    _migrate_cfg(cfg)
    root = tk.Tk()
    root.title(f"Naina Reporter v{VERSION} — Accounts")
    root.geometry("600x430")
    tk.Label(root, text="Har login (id/password) ke saath uske account jodo — sirf jo jodoge wahi us Naina mein dikhenge, khud se kuch nahi. Ek VPS par kai alag logon ko kai account de sakte ho.",
             wraplength=576, justify="left").pack(anchor="w", padx=12, pady=(12, 6))
    lb = tk.Listbox(root, height=11)
    lb.pack(fill="both", expand=True, padx=12)

    def refresh():
        lb.delete(0, tk.END)
        for a in cfg.get("accounts", []):
            accs = a.get("accounts") or ([a["account"]] if a.get("account") else [])
            tag = ", ".join(str(x) for x in accs) if accs else "account chuna nahi"
            lb.insert(tk.END, f"{a.get('user') or a.get('label') or '—'}   →   {tag}")
        if not cfg.get("accounts"):
            lb.insert(tk.END, "(abhi koi login nahi — niche 'Naya login jodo' dabao)")

    def save_cfg():
        cfg["server"] = SERVER
        save_json(CONFIG_PATH, cfg)
        rep.pending_jobs = None  # v30: naye chune account ke saath dobara
        rep.force_send = True    # Save dabate hi server ko — app mein turant jude / hate

    def sel_binding():
        s = lb.curselection()
        accs = cfg.get("accounts", [])
        return accs[s[0]] if (s and s[0] < len(accs)) else None

    def do_add():
        _add_account_dialog(root, rep, cfg, on_done=lambda: (save_cfg(), refresh()))

    def do_edit():
        b = sel_binding()
        if not b:
            messagebox.showinfo("Naina Reporter", "Pehle list mein ek login chuno")
            return
        _edit_accounts_dialog(root, rep, b, f"Account badlo — {b.get('user', '')}", on_save=lambda: (save_cfg(), refresh()))

    def do_remove():
        s = lb.curselection()
        accs = cfg.get("accounts", [])
        if not s or not accs or s[0] >= len(accs):
            return
        if messagebox.askyesno("Naina Reporter", "Yeh login hata dein?"):
            gone = accs.pop(s[0])
            if gone.get("token"):
                rep.prune_tokens.add(gone["token"])  # v30: us Naina se iske account bhi hatenge
            save_cfg()
            refresh()

    refresh()
    btns = tk.Frame(root)
    btns.pack(fill="x", padx=12, pady=10)
    tk.Button(btns, text="Naya login jodo", width=15, command=do_add).pack(side="left")
    tk.Button(btns, text="Account badlo", width=13, command=do_edit).pack(side="left", padx=6)
    tk.Button(btns, text="Login hatao", width=11, command=do_remove).pack(side="left")
    tk.Button(btns, text="Band karo", width=10, command=root.destroy).pack(side="right")
    root.mainloop()
    return bool(cfg.get("accounts"))


def set_autostart(enable):
    if not IS_WIN:
        return
    import winreg
    key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, winreg.KEY_SET_VALUE)
    try:
        if enable:
            exe = sys.executable if getattr(sys, "frozen", False) else f'"{sys.executable}" "{os.path.abspath(__file__)}"'
            winreg.SetValueEx(key, "Naina_Reporter", 0, winreg.REG_SZ, f'"{exe}"' if getattr(sys, "frozen", False) else exe)
        else:
            try:
                winreg.DeleteValue(key, "Naina_Reporter")
            except FileNotFoundError:
                pass
    finally:
        winreg.CloseKey(key)


def is_autostart():
    if not IS_WIN:
        return False
    import winreg
    try:
        key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run")
        winreg.QueryValueEx(key, "Naina_Reporter")
        winreg.CloseKey(key)
        return True
    except OSError:
        return False


def tray_icon_image(ok):
    from PIL import Image, ImageDraw
    im = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([4, 4, 60, 60], fill=(31, 157, 85) if ok else (217, 59, 48))
    d.line([(16, 44), (28, 32), (36, 38), (48, 20)], fill=(255, 255, 255), width=5)
    return im


def open_app(cfg):
    url = SERVER
    edge = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
    if IS_WIN and os.path.isfile(edge):
        import subprocess
        subprocess.Popen([edge, f"--app={url}"])
    else:
        webbrowser.open(url)


def main():
    rep = Reporter()
    if not rep.bindings():
        if not accounts_manager(rep):
            return
        rep.pending_jobs = None
    if rep.mt5 is None:
        log.warning("MetaTrader5 package ke bina sirf logs nahi bheje ja sakte (account pata nahi chalega)")
    worker = threading.Thread(target=rep.loop, daemon=True)
    worker.start()
    log.info("Naina Reporter v%s shuru (%s)", VERSION, rep.reporter_id)

    import pystray

    def on_testnaina(icon, _):  # v33
        def run():
            import tkinter as tk
            from tkinter import messagebox
            root = tk.Tk(); root.withdraw()
            on = not rep.cfg.get("test_on")
            if on:
                if messagebox.askyesno("Naina Reporter", "Is VPS ka data TEST Naina ko bhi bhejein?\n\n(Live Naina waisa hi chalta rahega.)\n\n"
                                       "Test Naina ke admin panel mein pehli baar ye Hub Code daalna:\n\n" + rep.test_hub()):
                    rep.cfg["test_on"] = True
                    save_json(CONFIG_PATH, rep.cfg)
                    rep.force_send = True
                    try:
                        root.clipboard_clear(); root.clipboard_append(rep.test_hub()); root.update()
                    except Exception:
                        pass
                    messagebox.showinfo("Naina Reporter", "Chalu. Hub Code copy ho gaya:\n" + rep.test_hub())
            else:
                if messagebox.askyesno("Naina Reporter", "Test Naina ko bhejna band karein?"):
                    rep.cfg["test_on"] = False
                    save_json(CONFIG_PATH, rep.cfg)
            root.destroy()
        threading.Thread(target=run, daemon=True).start()

    def on_tester(icon, _):  # v32
        def run():
            import tkinter as tk
            from tkinter import filedialog, messagebox
            root = tk.Tk(); root.withdraw()
            messagebox.showinfo("Naina Reporter", "Naina ki salah pakki karne ke liye ek ALAG MT5 copy chahiye (live wala nahi).\n\n"
                                "1. Wahi broker ka MT5 kisi naye folder mein install karo (jaise C:\\NainaTester)\n"
                                "2. Use ek baar /portable se khol kar login karo (demo bhi chalega), phir band karo\n"
                                "3. Ab wahi folder yahan chuno\n\nLive MT5 ko Tester kabhi nahi chhoota.")
            d = filedialog.askdirectory(title="Alag MT5 ka folder (jismein terminal64.exe hai)")
            if d:
                ok, why = rep.tester_dir_ok(d)
                if ok:
                    rep.cfg["tester_dir"] = d
                    save_json(CONFIG_PATH, rep.cfg)
                    messagebox.showinfo("Naina Reporter", "Ho gaya — Strategy Tester isi MT5 mein chalega.")
                else:
                    messagebox.showerror("Naina Reporter", why)
            root.destroy()
        threading.Thread(target=run, daemon=True).start()

    def on_settings(icon, _):
        def run():
            accounts_manager(rep)
            rep.pending_jobs = None
        threading.Thread(target=run, daemon=True).start()

    def on_autostart(icon, item):
        set_autostart(not is_autostart())

    def on_quit(icon, _):
        rep.stop.set()
        icon.stop()

    menu = pystray.Menu(
        pystray.MenuItem(lambda _: rep.status, None, enabled=False),
        pystray.MenuItem(lambda _: f"Terminal mile: {rep.terminals_seen}", None, enabled=False),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem("App kholo", lambda i, _: open_app(rep.cfg), default=True),
        pystray.MenuItem("Accounts (login/account)", on_settings),
        pystray.MenuItem("Strategy Tester ka alag MT5…", on_tester),
        pystray.MenuItem("Test Naina ko bhi bhejo (chalu/band)…", on_testnaina),
        pystray.MenuItem("Windows ke saath chalu ho", on_autostart, checked=lambda _: is_autostart()),
        pystray.MenuItem("Log file kholo", lambda i, _: os.startfile(LOG_PATH) if IS_WIN else None),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem("Band karo", on_quit),
    )
    icon = pystray.Icon("Naina_Reporter", tray_icon_image(False), f"Naina Reporter v{VERSION}", menu)

    def refresher():
        last = None
        while not rep.stop.is_set():
            if rep.ok != last:
                icon.icon = tray_icon_image(rep.ok)
                last = rep.ok
            icon.title = f"Naina Reporter v{VERSION}\n{rep.status}"[:120]
            icon.update_menu()
            time.sleep(2)

    threading.Thread(target=refresher, daemon=True).start()
    icon.run()


if __name__ == "__main__":
    main()
