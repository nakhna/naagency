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

VERSION = 27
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
    "interval_sec": 5,       # har kitne second mein bheje (floating isi raftaar se jama hota hai)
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


def term_id(data_dir):
    return os.path.basename(os.path.normpath(data_dir))[:40]


# ---------------------------------------------------------------- Reporter
class Reporter:
    def __init__(self):
        self.cfg = load_json(CONFIG_PATH, DEFAULT_CONFIG)
        self.state = load_json(STATE_PATH, {"offsets": {}, "last_ticket": {}, "preset_mtime": {}, "srv_offset": {}})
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
        self.terminals_seen = 0
        self.mt5_lock = threading.Lock()  # MT5 ek hi global judaav rakhta hai — loop aur GUI-scan takraye nahi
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
            return data, {"connected": bool(ti and ti.connected), "trade_allowed": bool(ti and ti.trade_allowed)}
        finally:
            mt5.shutdown()
            self.mt5_lock.release()

    # ---- login <-> account jodaayiyan (ek login = ek Naina = ek account)
    def bindings(self):
        """config se saari jodaayiyan: [{token/hub, user, account(login number ya None), label}].
        account None = purana tareeqa (us login ko saare account bhejo). accounts list na ho to purana single login."""
        accs = self.cfg.get("accounts")
        if isinstance(accs, list) and accs:
            return [a for a in accs if (a.get("token") or a.get("hub"))]
        if self.cfg.get("token") or self.cfg.get("hub"):  # legacy single login (migration ke pehle)
            return [{"token": self.cfg.get("token"), "hub": self.cfg.get("hub"), "user": self.cfg.get("user", ""),
                     "account": self.cfg.get("account"), "label": self.cfg.get("user", "")}]
        return []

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
    def scan_terminals(self):
        dirs = find_data_dirs(self.cfg)
        running = running_exes()
        budget = int(self.cfg.get("max_log_lines", 3000))
        items = []  # [{term, frag, login}]
        for d in dirs:
            exe = terminal_exe(d)
            is_running = True if running is None else os.path.normcase(os.path.abspath(exe)) in running
            t = {"account": None, "terminal": {"id": term_id(d), "path": d, "running": is_running, "connected": False, "trade_allowed": False}}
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
                    try:
                        ch = self.collect_charts(d, exe)
                    except Exception as e:
                        ch = None
                        log.info("chart files nahi padh paya %s: %s", d, e)
                    if ch is not None:
                        t["charts"] = {"profile": ch["profile"], "list": ch["charts"]}
                        frag["charts"][exe] = ch["sig"]
            items.append({"term": t, "frag": frag, "login": login})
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

    def build_jobs(self):
        items = self.scan_terminals()
        jobs = []
        for b in self.bindings():
            acc = b.get("account")
            if acc:  # sirf us ek account ka terminal
                sel = [it for it in items if it["login"] == int(acc)]
            else:  # purana: is login ko saare terminals (account null)
                sel = items
            body = {"v": 1, "batch": uuid.uuid4().hex,
                    "reporter": {"id": self.reporter_id, "host": os.environ.get("COMPUTERNAME", "VPS"), "version": VERSION},
                    "terminals": [it["term"] for it in sel]}
            commits = self._merge_frags([it["frag"] for it in sel])
            jobs.append({"token": b.get("token"), "hub": b.get("hub"), "body": body, "commits": commits,
                         "label": b.get("label") or b.get("user") or "", "account": acc,
                         "found": any(it["login"] is not None for it in sel)})
        return jobs

    def send_job(self, job):
        import requests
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
        self.state["offsets"].update(commits["offsets"])
        for k, v in commits["tickets"].items():
            self.state["last_ticket"][k] = max(int(self.state["last_ticket"].get(k, 0)), int(v))
        self.state["preset_mtime"].update(commits["presets"])
        for exe, sig in commits.get("charts", {}).items():
            self.chart_sig[exe] = (sig, time.time())
        save_json(STATE_PATH, self.state)

    def loop(self):
        while not self.stop.is_set():
            t0 = time.time()
            if not self.bindings():
                self.status, self.ok = "Login nahi kiya", False
            else:
                if self.pending_jobs is None:
                    self.pending_jobs = self.build_jobs()
                remaining, okc, last_err, miss = [], 0, None, 0
                for job in self.pending_jobs:
                    if job.get("account") and not job.get("found"):
                        miss += 1  # us login ka account abhi is machine par chalu nahi mila
                    try:
                        self.send_job(job)
                        self.commit(job["commits"])
                        okc += 1
                    except Exception as e:
                        remaining.append(job)
                        last_err = e
                        log.warning("send error (%s): %s", job.get("label", ""), e)
                if remaining:
                    self.pending_jobs = remaining  # wahi batch id — agli baar dobara; server dobara nahi ginega
                    self.ok = False
                    self.status = f"{okc} bheja, {len(remaining)} baaki — {str(last_err)[:60]}"
                else:
                    self.pending_jobs = None
                    self.last_send = time.time()
                    self.ok = True
                    extra = f" ({miss} ka account band)" if miss else ""
                    self.status = f"Chal raha hai · {okc} login{extra} · {datetime.now():%H:%M:%S}"
            wait = max(1.0, float(self.cfg.get("interval_sec", 5)) - (time.time() - t0))
            self.stop.wait(wait)


# ---------------------------------------------------------------- Windows UI (tray + settings)
def _migrate_cfg(cfg):
    """Purana single-login config -> nayi accounts list (ek entry)."""
    if not isinstance(cfg.get("accounts"), list):
        cfg["accounts"] = []
    if (cfg.get("token") or cfg.get("hub")) and not cfg["accounts"]:
        cfg["accounts"].append({"token": cfg.get("token", ""), "hub": cfg.get("hub", ""), "user": cfg.get("user", ""),
                                "account": cfg.get("account"), "label": cfg.get("user", "")})
    for k in ("token", "hub", "account"):  # ab accounts list mein — do baar na jaaye
        cfg.pop(k, None)


def _add_account_dialog(parent, rep, cfg, on_done):
    """Ek login jodo: username+password se login -> machine ke account mein se ek chuno."""
    import tkinter as tk
    from tkinter import messagebox
    import requests
    import threading as _th

    win = tk.Toplevel(parent)
    win.title("Account jodo")
    win.geometry("500x460")
    win.transient(parent)
    win.grab_set()
    st = {"token": None, "user": "", "accounts": []}
    pick = tk.StringVar(win)
    manual = tk.StringVar(win)

    tk.Label(win, text="Us aadmi ka username (email)").pack(anchor="w", padx=12, pady=(12, 2))
    e1 = tk.Entry(win, width=58)
    e1.pack(padx=12, fill="x")
    tk.Label(win, text="Password").pack(anchor="w", padx=12, pady=(8, 2))
    e2 = tk.Entry(win, width=58, show="•")
    e2.pack(padx=12, fill="x")
    info = tk.Label(win, text="", wraplength=470, justify="left", fg="#555")
    info.pack(anchor="w", padx=12, pady=(8, 2))
    pickframe = tk.Frame(win)
    pickframe.pack(fill="both", expand=True, padx=12)
    btn_save = tk.Button(win, text="Save", width=14, state="disabled")
    btn_save.pack(pady=(0, 10))

    def render_accounts():
        for w in pickframe.winfo_children():
            w.destroy()
        pick.set("")
        tk.Label(pickframe, text="Is login ko kaun sa account dena hai? (ek chuno)", fg="#111").pack(anchor="w", pady=(6, 2))
        for a in st["accounts"]:
            tk.Radiobutton(pickframe, variable=pick, value=str(a["login"]),
                           text=f"{a['login']}  —  {a.get('name', '')} ({a.get('server', '')})").pack(anchor="w")
        if not st["accounts"]:
            tk.Label(pickframe, text="Koi chalu account nahi mila (MT5 band ho sakta hai).").pack(anchor="w")
        tk.Label(pickframe, text="…ya account ka login number khud daalo:").pack(anchor="w", pady=(8, 2))
        tk.Entry(pickframe, textvariable=manual, width=24).pack(anchor="w")

    def do_login():
        user, pw = e1.get().strip().lower(), e2.get().strip()
        if not user or not pw:
            messagebox.showerror("Naina Reporter", "Username aur password dono daalo")
            return
        info.config(text="Login ho raha hai…")
        win.update()
        try:
            r = requests.post(SERVER + "/api/login", json={"email": user, "password": pw, "kind": "reporter"}, timeout=20)
            j = r.json()
        except Exception as ex:
            messagebox.showerror("Naina Reporter", f"Server se judaav nahi hua: {str(ex)[:80]}")
            info.config(text="")
            return
        if not j.get("ok"):
            messagebox.showerror("Naina Reporter", j.get("error") or "Login nahi hua")
            info.config(text="")
            return
        st["token"], st["user"] = j["token"], user
        info.config(text="Login ho gaya. Machine par account dhoondh rahe hain…")
        win.update()

        def scan():
            accs = rep.list_accounts()

            def apply():
                st["accounts"] = accs
                info.config(text=(f"{len(accs)} account mile — ek chuno." if accs else "Koi chalu account nahi mila — login number khud daalo."))
                render_accounts()
                btn_save.config(state="normal")
            win.after(0, apply)
        _th.Thread(target=scan, daemon=True).start()

    def do_save():
        if not st["token"]:
            messagebox.showerror("Naina Reporter", "Pehle login karo")
            return
        acc = (pick.get() or manual.get()).strip()
        if not acc.isdigit():
            messagebox.showerror("Naina Reporter", "Ek account chuno (ya login number daalo)")
            return
        cfg.setdefault("accounts", [])
        cfg["accounts"] = [a for a in cfg["accounts"] if not (a.get("user") == st["user"] and str(a.get("account")) == acc)]
        cfg["accounts"].append({"token": st["token"], "hub": "", "user": st["user"], "account": int(acc), "label": st["user"]})
        on_done()
        win.destroy()

    btn_save.config(command=do_save)
    tk.Button(win, text="Login karo", width=14, command=do_login).pack(pady=(10, 4))


def accounts_manager(rep):
    """Kai login <-> ek account. Ek VPS par kai account alag-alag logon ko dene ke liye."""
    import tkinter as tk
    from tkinter import messagebox

    cfg = rep.cfg
    _migrate_cfg(cfg)
    root = tk.Tk()
    root.title(f"Naina Reporter v{VERSION} — Accounts")
    root.geometry("580x400")
    tk.Label(root, text="Har login ko ek account. Ek VPS par kai account alag-alag logon ko de sakte ho — har aadmi apni Naina mein sirf apna account dekhega.",
             wraplength=556, justify="left").pack(anchor="w", padx=12, pady=(12, 6))
    lb = tk.Listbox(root, height=11)
    lb.pack(fill="both", expand=True, padx=12)

    def refresh():
        lb.delete(0, tk.END)
        for a in cfg.get("accounts", []):
            acc = a.get("account")
            tag = f"account {acc}" if acc else "account: chuna nahi (saare aayenge)"
            lb.insert(tk.END, f"{a.get('user') or a.get('label') or '—'}   →   {tag}")
        if not cfg.get("accounts"):
            lb.insert(tk.END, "(abhi koi login nahi — niche 'Account jodo' dabao)")

    def save_cfg():
        cfg["server"] = SERVER
        save_json(CONFIG_PATH, cfg)

    def do_remove():
        sel = lb.curselection()
        accs = cfg.get("accounts", [])
        if not sel or not accs or sel[0] >= len(accs):
            return
        if messagebox.askyesno("Naina Reporter", "Yeh login hata dein?"):
            accs.pop(sel[0])
            save_cfg()
            refresh()

    def do_add():
        _add_account_dialog(root, rep, cfg, on_done=lambda: (save_cfg(), refresh()))

    refresh()
    btns = tk.Frame(root)
    btns.pack(fill="x", padx=12, pady=10)
    tk.Button(btns, text="Account jodo", width=16, command=do_add).pack(side="left")
    tk.Button(btns, text="Hatao", width=10, command=do_remove).pack(side="left", padx=8)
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
