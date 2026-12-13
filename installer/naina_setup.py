# Naina Setup — Windows laptop par EK hi install: Naina app + Ollama (laptop wala dimaag) + model
# Version 3  (Naina v71)
#
# v3 — naya setup purane install par chale to SIRF badli cheez badalti hai, uski purani file hatti hai:
#   - model badla (naye setup mein naya model) -> naya aane ke BAAD purana hatta hai (sirf wahi jo setup ne laaya tha)
#   - ijazat (OLLAMA_ORIGINS) se setup ka hataya hua page nikalta hai; client/doosre program ke likhe page rehte hain
#   - setup ki apni purani files (beech mein ruke download ka kachra, "agli baar aage" wali copy) hatti hain
#   - Naina ki awaaz (Piper), settings, Ollama khud aur doosre model: kabhi nahi chhoota
# Misal: v4 mein 7b ki jagah naya model aaya -> client naya setup chalata hai -> naya model aata hai, purana 7b (4.7 GB) hat jaata hai.
#
# Client sirf Naina_Setup.exe chalata hai. Baaki sab apne aap:
#   1. Desktop aur Start Menu par "Naina" ka icon (Edge app ki tarah khulta hai) — Naina turant chal sakti hai (Gemini se)
#   2. Ollama ko Naina ke page se baat karne ki ijazat (OLLAMA_ORIGINS) — iske bina browser Ollama tak pahunch hi nahi sakta
#   3. Ollama nahi hai to Ollama ki apni site se download, Ollama ka digital sign jaancha, chupchaap install (admin nahi chahiye)
#   4. Laptop ki RAM/jagah dekh kar model: 12 GB+ RAM aur 10 GB+ jagah = qwen2.5:7b (zyada sahi), warna qwen2.5:3b (halka)
#   5. Model download (bada hai: 7b ~4.7 GB, 3b ~1.9 GB). Beech mein net gaya / window band ki to agli baar
#      computer chalu hone par apne aap wahin se aage (Windows "Run" mein ek line, kaam poora hote hi hat jaati hai)
#
# Misal: client ne Naina_Setup.exe chalaya -> 1 minute mein Naina ka icon; model aate hi "Raju ka floating kitna hai?"
#        jaisa data wala sawal laptop par hi banta hai. Model aane tak Naina Gemini se jawab deti rehti hai.
#
# Kya NAHI karta: MT5 ko nahi chhoota. Koi password nahi maangta. Admin nahi maangta.

import json
import logging
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

VERSION = 3
IS_WIN = sys.platform.startswith("win")

APP_URL = "https://naina-trade.nakhan1523.workers.dev"
# Ollama sirf inhi pages ki baat sunega (live Naina + test Naina)
ORIGINS = ["https://naina-trade.nakhan1523.workers.dev", "https://naina-test.nakhan1523.workers.dev"]
OLLAMA_DL = "https://ollama.com/download/OllamaSetup.exe"
API = "http://127.0.0.1:11434"
MODEL_BIG, MODEL_SMALL = "qwen2.5:7b", "qwen2.5:3b"
RUN_NAME = "Naina_Setup_Baaki"

HOME = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), ".local", "share")
APP_DIR = os.path.join(HOME, "Naina")
STATE_PATH = os.path.join(APP_DIR, "setup.json")
LOG_PATH = os.path.join(APP_DIR, "setup.log")

log = logging.getLogger("naina_setup")


def setup_log():
    os.makedirs(APP_DIR, exist_ok=True)
    h = logging.FileHandler(LOG_PATH, encoding="utf-8")
    h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    log.addHandler(h)
    log.setLevel(logging.INFO)


# ---------------------------------------------------------------- chhote kaam (inki jaanch Linux par bhi hoti hai)

def pick_model(ram_gb, free_gb):
    """Laptop ke hisaab se model. None = jagah hi nahi (Naina Gemini se chalti rahegi)."""
    if ram_gb >= 12 and free_gb >= 10:
        return MODEL_BIG
    if free_gb >= 5:
        return MODEL_SMALL
    return None


def merge_origins(existing, drop=()):
    """Pehle se likhe OLLAMA_ORIGINS ko rakho, apne page jodo (dohraav nahi).
    drop = setup ke purane version ke daale page jo ab nahi chahiye (v3) — sirf wahi hatte hain."""
    have = [x.strip() for x in str(existing or "").split(",") if x.strip() and x.strip() not in drop]
    for o in ORIGINS:
        if o not in have:
            have.append(o)
    return ",".join(have)


def pull_progress(lines):
    """Ollama /api/pull ki lines padh kar (kitna aaya, kul kitna, haal). Har line par ek baar yield."""
    parts = {}
    for raw in lines:
        raw = raw.strip()
        if not raw:
            continue
        try:
            m = json.loads(raw)
        except ValueError:
            continue
        if m.get("error"):
            raise RuntimeError(str(m["error"]))
        d = m.get("digest")
        if d and m.get("total"):
            parts[d] = (int(m.get("completed") or 0), int(m["total"]))
        done = sum(c for c, _ in parts.values())
        total = sum(t for _, t in parts.values())
        yield done, total, str(m.get("status") or "")


def has_model(names, model):
    return any(n == model or n == model + ":latest" for n in names)


OFFERED = (MODEL_BIG, MODEL_SMALL)  # is version ke model — inke alawa setup ka laaya model "purana" hai


def old_origins(st):
    """Setup ke purane version ne jo page ijazat mein daale the aur ab nahi chahiye (v1/v2 ne ORIGINS hi daale the)."""
    return [o for o in (st.get("origins") or ORIGINS) if o not in ORIGINS]


def setup_pulled(st):
    """Setup ne khud kaun se model laaye. v1/v2 haal mein ye list nahi thi -> unka chuna model unhi ka laaya maana."""
    if isinstance(st.get("pulled"), list):
        return list(st["pulled"])
    return [st["model"]] if st.get("model") else []


def choose_model(force, st, names, ram, free):
    """Kaunsa model chahiye. Pichhla chuna model tabhi rehta hai jab woh is version mein bhi diya jaata ho."""
    if force:
        return force
    if st.get("model") in OFFERED:
        return st["model"]
    have = [m for m in OFFERED if has_model(names, m)]
    return have[0] if have else pick_model(ram, free)


def ram_gb():
    if IS_WIN:
        import ctypes

        class MS(ctypes.Structure):
            _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong), ("ullTotalPhys", ctypes.c_ulonglong),
                        ("ullAvailPhys", ctypes.c_ulonglong), ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                        ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong), ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
        s = MS()
        s.dwLength = ctypes.sizeof(MS)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(s))
        return s.ullTotalPhys / 2**30
    try:
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30
    except (ValueError, OSError, AttributeError):
        return 8.0


def models_dir():
    return os.environ.get("OLLAMA_MODELS") or os.path.join(os.path.expanduser("~"), ".ollama", "models")


def free_gb(path):
    p = path
    while p and not os.path.exists(p):
        p = os.path.dirname(p)
    try:
        return shutil.disk_usage(p or os.path.expanduser("~")).free / 2**30
    except OSError:
        return 0.0


def load_state():
    try:
        with open(STATE_PATH, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_state(st):
    os.makedirs(APP_DIR, exist_ok=True)
    tmp = STATE_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(st, f)
    os.replace(tmp, STATE_PATH)


# ---------------------------------------------------------------- Ollama se baat

def http(path, body=None, timeout=5, origin=None, method=None):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"content-type": "application/json", **({"Origin": origin} if origin else {})},
                                 method=method or ("POST" if body is not None else "GET"))
    return urllib.request.urlopen(req, timeout=timeout)


def api_up():
    try:
        with http("/api/version", timeout=3) as r:
            return r.status == 200
    except (OSError, ValueError):
        return False


def origin_ok():
    """Naina ka page (browser) Ollama se baat kar sakta hai? Wahi jaanch jo browser karta hai: Origin ke saath maango."""
    try:
        with http("/api/tags", timeout=5, origin=ORIGINS[0]) as r:
            return r.status == 200 and (r.headers.get("Access-Control-Allow-Origin") or "") in (ORIGINS[0], "*")
    except (OSError, ValueError):
        return False


def model_names():
    try:
        with http("/api/tags", timeout=10) as r:
            return [str(m.get("name") or m.get("model") or "") for m in json.load(r).get("models", [])]
    except (OSError, ValueError):
        return []


def pull(model, on_progress):
    with http("/api/pull", {"model": model, "stream": True}, timeout=600) as r:
        lines = (b.decode("utf-8", "replace") for b in r)
        for done, total, status in pull_progress(lines):
            on_progress(done, total, status)
    if not has_model(model_names(), model):
        raise RuntimeError("model download poora nahi hua")


def delete_model(model):
    """Purana model hatao (Ollama ka apna tareeka). Pehle se na ho to bhi theek."""
    try:
        with http("/api/delete", {"model": model}, timeout=60, method="DELETE") as r:
            return r.status == 200
    except urllib.error.HTTPError as e:
        return e.code == 404
    except (OSError, ValueError):
        return False


def clean_leftovers():
    """Setup ki apni purani files: beech mein ruke Ollama download ka kachra (1 ghante se purana)."""
    base = tempfile.gettempdir()
    try:
        names = os.listdir(base)
    except OSError:
        return []
    gone = []
    for n in names:
        p = os.path.join(base, n)
        try:
            if n.startswith("naina_setup_") and os.path.isdir(p) and os.path.isfile(os.path.join(p, "OllamaSetup.exe")) \
                    and time.time() - os.path.getmtime(p) > 3600:
                shutil.rmtree(p, ignore_errors=True)
                gone.append(n)
        except OSError:
            pass
    return gone


def remove_resume_copy():
    """Kaam poora: 'agli baar aage' ke liye rakhi Naina_Setup.exe copy ki ab zaroorat nahi."""
    me = os.path.join(APP_DIR, "Naina_Setup.exe")
    if not os.path.isfile(me):
        return
    if getattr(sys, "frozen", False) and os.path.normcase(sys.executable) == os.path.normcase(me):
        if IS_WIN:  # khud chal rahi file abhi nahi mit sakti -> band hone ke thodi der baad
            subprocess.Popen('cmd /c ping -n 6 127.0.0.1 >nul & del /f /q "%s"' % me, creationflags=NOWIN | 0x00000008, close_fds=True)
        return
    try:
        os.remove(me)
        log.info("purani copy hatai: %s", me)
    except OSError as e:
        log.warning("purani copy nahi hati: %s", e)


def ollama_exe():
    cands = [os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "Ollama", "ollama.exe"),
             os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), "Ollama", "ollama.exe")]
    for c in cands:
        if c and os.path.isfile(c):
            return c
    return shutil.which("ollama") or ""


NOWIN = 0x08000000 if IS_WIN else 0  # CREATE_NO_WINDOW


def ps(script, env_extra=None, timeout=120):
    """PowerShell chalao. Values hamesha env se jaati hain (script mein jodi nahi jaatin)."""
    env = dict(os.environ, **(env_extra or {}))
    for k in [k for k in env if k.upper() == "PSMODULEPATH"]:  # PowerShell 7 se chalaya ho to purana PowerShell apne module nahi dhoondh pata
        env.pop(k)
    return subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
                          env=env, capture_output=True, text=True, timeout=timeout, creationflags=NOWIN)


def signed_by_ollama(path):
    """Download hui file sach mein Ollama ki hai? Windows ka Authenticode sign jaancho."""
    r = ps("$s = Get-AuthenticodeSignature -LiteralPath $env:NAINA_FILE; "
           "if ($s.Status -eq 'Valid' -and $s.SignerCertificate.Subject -match 'Ollama') { 'OK' } else { 'NO ' + $s.Status + ' ' + $s.SignerCertificate.Subject }",
           {"NAINA_FILE": path})
    log.info("Ollama sign: %s %s", r.stdout.strip()[:200], r.stderr.strip()[:300])
    return r.stdout.strip() == "OK"


def download(url, dest, on_progress, tries=3):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Naina-Setup/%d" % VERSION})
            with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as f:
                total = int(r.headers.get("Content-Length") or 0)
                got = 0
                while True:
                    b = r.read(1 << 20)
                    if not b:
                        break
                    f.write(b)
                    got += len(b)
                    on_progress(got, total)
            if total and got != total:
                raise IOError("adhoora download")
            return
        except (OSError, ValueError) as e:
            last = e
            log.warning("download koshish %d: %s", i + 1, e)
            time.sleep(5 * (i + 1))
    raise RuntimeError("Ollama download nahi hua: %s" % last)


def set_user_env(name, value):
    if not IS_WIN:
        return
    import ctypes
    import winreg
    k = winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, "Environment", 0, winreg.KEY_SET_VALUE)
    try:
        winreg.SetValueEx(k, name, 0, winreg.REG_SZ, value)
    finally:
        winreg.CloseKey(k)
    res = ctypes.c_ulong()
    ctypes.windll.user32.SendMessageTimeoutW(0xFFFF, 0x001A, 0, "Environment", 0x0002, 5000, ctypes.byref(res))


def get_user_env(name):
    if not IS_WIN:
        return os.environ.get(name, "")
    import winreg
    try:
        k = winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment")
        try:
            return str(winreg.QueryValueEx(k, name)[0])
        finally:
            winreg.CloseKey(k)
    except OSError:
        return ""


def stop_ollama():
    for im in ("ollama app.exe", "ollama.exe"):
        subprocess.run(["taskkill", "/IM", im, "/F"], capture_output=True, creationflags=NOWIN)
    time.sleep(2)


def start_ollama(serve=False):
    exe = ollama_exe()
    if not exe:
        return False
    app = os.path.join(os.path.dirname(exe), "ollama app.exe")
    # Tray wala Ollama app khud "serve" chalata hai aur Windows ke saath chalu hota hai; na mile / na chale to seedha serve
    cmd = [app] if os.path.isfile(app) and not serve else [exe, "serve"]
    subprocess.Popen(cmd, env=dict(os.environ), creationflags=NOWIN | 0x00000008, close_fds=True)  # DETACHED_PROCESS
    return True


def wait_up(sec):
    end = time.time() + sec
    while time.time() < end:
        if api_up():
            return True
        time.sleep(1)
    return False


def set_run_baaki(on):
    """Kaam adhoora reh jaaye to agli baar Windows chalu hone par chupchaap wahin se aage."""
    if not IS_WIN:
        return
    import winreg
    k = winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, winreg.KEY_SET_VALUE)  # kuch PC par ye key hoti hi nahi
    try:
        if on:
            me = os.path.join(APP_DIR, "Naina_Setup.exe")
            if getattr(sys, "frozen", False) and os.path.normcase(sys.executable) != os.path.normcase(me):
                try:
                    shutil.copy2(sys.executable, me)
                except OSError as e:
                    log.warning("copy: %s", e)
                    me = sys.executable
            elif not getattr(sys, "frozen", False):
                return
            winreg.SetValueEx(k, RUN_NAME, 0, winreg.REG_SZ, '"%s" --baaki' % me)
        else:
            try:
                winreg.DeleteValue(k, RUN_NAME)
            except FileNotFoundError:
                pass
    finally:
        winreg.CloseKey(k)


def edge_exe():
    la = os.environ.get("LOCALAPPDATA", "")
    for p in (os.path.join(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"), "Microsoft", "Edge", "Application", "msedge.exe"),
              os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), "Microsoft", "Edge", "Application", "msedge.exe"),
              os.path.join(la, "Microsoft", "Edge", "Application", "msedge.exe") if la else ""):
        if p and os.path.isfile(p):
            return p
    return ""


def resource(name):
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, name)


def make_shortcuts():
    """Desktop + Start Menu par 'Naina' (Edge app window). Edge na ho to default browser."""
    os.makedirs(APP_DIR, exist_ok=True)
    ico = os.path.join(APP_DIR, "naina.ico")
    try:
        shutil.copy2(resource("naina.ico"), ico)
    except OSError:
        ico = ""
    edge = edge_exe()
    env = {"NAINA_TARGET": edge or APP_URL, "NAINA_ARGS": ("--app=" + APP_URL) if edge else "", "NAINA_ICO": ico}
    r = ps("$w = New-Object -ComObject WScript.Shell; "
           "$dirs = @([Environment]::GetFolderPath('Desktop'), (Join-Path ([Environment]::GetFolderPath('Programs')) '')); "
           "foreach ($d in $dirs) { $s = $w.CreateShortcut((Join-Path $d 'Naina.lnk')); $s.TargetPath = $env:NAINA_TARGET; "
           "$s.Arguments = $env:NAINA_ARGS; if ($env:NAINA_ICO) { $s.IconLocation = $env:NAINA_ICO }; $s.Description = 'Naina'; $s.Save() }; 'OK'", env)
    log.info("shortcut: %s %s", r.stdout.strip(), r.stderr.strip()[:200])
    return r.stdout.strip().endswith("OK")


def open_naina():
    edge = edge_exe()
    if edge:
        subprocess.Popen([edge, "--app=" + APP_URL], creationflags=NOWIN)
    else:
        import webbrowser
        webbrowser.open(APP_URL)


# ---------------------------------------------------------------- poora kaam

class Setup:
    def __init__(self, ui=None, model=None, shortcuts=True):
        self.ui = ui or (lambda step, frac, detail="": None)
        self.force_model = model
        self.shortcuts = shortcuts
        self.model = ""

    def say(self, step, frac=None, detail=""):
        now = time.time()
        if step != getattr(self, "_ls", None) or frac in (None, 1.0) or now - getattr(self, "_lt", 0) > 10:  # log mein har 10 sec, khidki mein har baar
            self._ls, self._lt = step, now
            log.info("%s %s %s", step, "" if frac is None else "%.0f%%" % (frac * 100), detail)
        self.ui(step, frac, detail)

    def bring_up(self):
        start_ollama()
        if wait_up(60):
            return
        start_ollama(serve=True)  # tray app na chala to seedha
        if not wait_up(60):
            raise RuntimeError("Ollama chalu nahi hua")

    def run(self):
        st = load_state()
        gone = clean_leftovers()
        if gone:
            log.info("purana kachra hataya: %s", gone)
        set_run_baaki(True)  # beech mein ruke to agli baar aage — sab hone par hat jaata hai
        if self.shortcuts:
            self.say("Naina ka icon bana rahi hoon…")
            make_shortcuts()

        # Naina ke page ko Ollama se baat karne ki ijazat — Ollama chalu hone se PEHLE (woh shuru mein hi padhta hai)
        drop = old_origins(st)
        was = get_user_env("OLLAMA_ORIGINS")
        want = merge_origins(was, drop)
        if want != was:
            set_user_env("OLLAMA_ORIGINS", want)
        os.environ["OLLAMA_ORIGINS"] = merge_origins(os.environ.get("OLLAMA_ORIGINS"), drop)
        st["origins"] = list(ORIGINS)
        dropped = [o for o in drop if o in was.split(",")]

        fresh = False
        if not ollama_exe():
            fresh = True
            self.say("Ollama download ho raha hai…", 0.0)
            tmpd = tempfile.mkdtemp(prefix="naina_setup_")
            f = os.path.join(tmpd, "OllamaSetup.exe")
            try:
                download(OLLAMA_DL, f, lambda g, t: self.say("Ollama download ho raha hai…", g / t if t else None, "%d MB" % (g >> 20)))
                if not signed_by_ollama(f):
                    raise RuntimeError("download hui file par Ollama ka sign nahi mila — install nahi ki")
                self.say("Ollama install ho raha hai…")
                r = subprocess.run([f, "/VERYSILENT", "/NORESTART", "/SUPPRESSMSGBOXES", "/SP-"], env=dict(os.environ),
                                   timeout=1800, creationflags=NOWIN)
                log.info("OllamaSetup exit %s", r.returncode)
            finally:
                shutil.rmtree(tmpd, ignore_errors=True)
            if not ollama_exe():
                raise RuntimeError("Ollama install nahi hua")

        self.say("Ollama chalu kar rahi hoon…")
        if not wait_up(20):  # naya install hua ho to Ollama khud chalu ho raha hoga — do-do mat chalao
            self.bring_up()
        if not origin_ok() or (dropped and not fresh):  # purani ijazat ke saath chal raha (ya hataya page abhi bhi maan raha) — nayi ke saath dobara
            self.say("Ollama ko nayi ijazat ke saath dobara chala rahi hoon…")
            stop_ollama()
            self.bring_up()
            if not origin_ok():
                raise RuntimeError("Ollama Naina ke page ko jawab nahi de raha (OLLAMA_ORIGINS)")

        names = model_names()
        pulled = setup_pulled(st)
        model = choose_model(self.force_model, st, names, ram_gb(), free_gb(models_dir()))
        if not model:
            st.update(done=True, model="", pulled=pulled, note="jagah kam")  # jo pehle se hai use nahi chhoota
            save_state(st)
            set_run_baaki(False)
            remove_resume_copy()
            return "nospace"
        self.model = model
        st["model"] = model
        st["pulled"] = pulled
        save_state(st)
        if not has_model(names, model):
            self.say("Naina ka laptop wala dimaag aa raha hai (%s)…" % model, 0.0)
            last = [0.0]
            def prog(done, total, status):
                if total and (time.time() - last[0] > 0.5 or done >= total):
                    last[0] = time.time()
                    self.say("Naina ka laptop wala dimaag aa raha hai (%s)…" % model, done / total,
                             "%.1f / %.1f GB" % (done / 2**30, total / 2**30))
            for i in range(3):
                try:
                    pull(model, prog)
                    break
                except (OSError, RuntimeError) as e:
                    log.warning("pull koshish %d: %s", i + 1, e)
                    if i == 2:
                        raise
                    time.sleep(10 * (i + 1))
            if model not in pulled:
                pulled.append(model)
        # naya model aa gaya — ab setup ke laaye purane model hatao (client ke apne / doosre model nahi)
        if has_model(model_names(), model):
            for old in [m for m in pulled if m != model]:
                self.say("Purana model hata rahi hoon (%s)…" % old)
                if delete_model(old):
                    pulled.remove(old)
                    log.info("purana model hataya: %s", old)
                else:
                    log.warning("purana model nahi hata: %s (agli baar phir koshish)", old)
        st.update(pulled=pulled, done=True, version=VERSION, at=int(time.time()))
        save_state(st)
        set_run_baaki(False)
        remove_resume_copy()
        self.say("Ho gaya", 1.0)
        return "ok"


# ---------------------------------------------------------------- khidki

def run_ui(model=None):
    import tkinter as tk
    from tkinter import ttk
    root = tk.Tk()
    root.title("Naina Setup")
    root.geometry("480x210")
    root.resizable(False, False)
    try:
        root.iconbitmap(resource("naina.ico"))
    except Exception:
        pass
    step = tk.StringVar(value="Shuru kar rahi hoon…")
    detail = tk.StringVar(value="")
    tk.Label(root, text="Naina", font=("Segoe UI", 16, "bold")).pack(pady=(14, 2))
    tk.Label(root, textvariable=step, font=("Segoe UI", 10)).pack()
    bar = ttk.Progressbar(root, length=420, mode="indeterminate")
    bar.pack(pady=8)
    bar.start(12)
    tk.Label(root, textvariable=detail, font=("Segoe UI", 9), fg="#555").pack()
    btns = tk.Frame(root)
    btns.pack(pady=8)
    out = {"res": None, "err": None}

    def ui(s, frac, d=""):
        def apply():
            step.set(s)
            detail.set(d)
            if frac is None:
                if str(bar["mode"]) != "indeterminate":
                    bar.config(mode="indeterminate")
                    bar.start(12)
            else:
                if str(bar["mode"]) != "determinate":
                    bar.stop()
                    bar.config(mode="determinate", maximum=1000)
                bar["value"] = int(frac * 1000)
        root.after(0, apply)

    def finish():
        bar.stop()
        bar.config(mode="determinate", maximum=1000)
        bar["value"] = 1000 if out["res"] else 0
        for w in btns.winfo_children():
            w.destroy()
        if out["res"] == "ok":
            step.set("Ho gaya! Naina ab data wale sawal laptop par hi samjhegi.")
            detail.set("Desktop par Naina ka icon hai.")
        elif out["res"] == "nospace":
            step.set("Naina lag gayi. Laptop par jagah kam hai, isliye laptop wala dimaag nahi aaya.")
            detail.set("Naina Gemini se poori tarah chalti rahegi.")
        else:
            step.set("Naina lag gayi, par laptop wala dimaag abhi poora nahi aaya.")
            detail.set("Agli baar computer chalu hone par main khud wahin se aage karungi.")
        tk.Button(btns, text="Naina kholo", width=14, command=lambda: (open_naina(), root.destroy())).pack(side="left", padx=6)
        tk.Button(btns, text="Band karo", width=10, command=root.destroy).pack(side="left", padx=6)

    def work():
        try:
            out["res"] = Setup(ui, model=model).run()
        except Exception as e:  # client ko ghabrahat wala error nahi; log mein poora
            log.exception("setup ruka")
            out["err"] = str(e)
        root.after(0, finish)

    def on_close():
        if out["res"] is None and out["err"] is None:
            # band kar diya — baaki kaam agli baar Windows chalu hone par (Run line pehle hi lag chuki)
            log.info("khidki band ki; baaki agli baar")
        root.destroy()
        os._exit(0)

    root.protocol("WM_DELETE_WINDOW", on_close)
    tk.Button(btns, text="Band karo", width=10, command=on_close).pack()
    threading.Thread(target=work, daemon=True).start()
    root.mainloop()


def main(argv):
    setup_log()
    model = None
    if "--model" in argv:  # sirf jaanch ke liye (GitHub par chhota model)
        model = argv[argv.index("--model") + 1]
    log.info("Naina Setup v%s %s", VERSION, " ".join(argv))
    if "--baaki" in argv or "--silent" in argv:
        if "--baaki" in argv and load_state().get("done"):
            set_run_baaki(False)
            return 0
        if "--baaki" in argv:
            time.sleep(60)  # Windows abhi-abhi chalu hua — net judne do
        try:
            res = Setup(model=model, shortcuts="--no-shortcut" not in argv).run()
            print("NAINA_SETUP", res)
            return 0
        except Exception as e:
            log.exception("setup ruka")
            print("NAINA_SETUP fail", e)
            return 1
    run_ui(model)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
