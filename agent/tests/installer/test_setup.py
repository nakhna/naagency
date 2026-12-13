# Naina Setup (Windows installer) ki jaanch — Windows/Ollama ke bina, nakli Ollama server se.
# Chalao: python3 tests/installer/test_setup.py
import json, os, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

T = tempfile.mkdtemp(prefix="naina_setup_")
os.environ["LOCALAPPDATA"] = T
os.environ.pop("OLLAMA_ORIGINS", None)
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, "..", "..", "..", "installer")))
import naina_setup as ns

FAILS = 0
def ok(c, m):
    global FAILS
    print(("PASS " if c else "FAIL ") + m)
    if not c: FAILS += 1

# --- 1. model laptop ke hisaab se
ok(ns.pick_model(16, 50) == "qwen2.5:7b", "16 GB RAM + jagah -> 7b")
ok(ns.pick_model(8, 50) == "qwen2.5:3b", "8 GB RAM -> 3b")
ok(ns.pick_model(32, 7) == "qwen2.5:3b", "RAM bahut par jagah 7 GB -> 3b")
ok(ns.pick_model(16, 3) is None, "jagah 3 GB -> koi model nahi (Gemini)")

# --- 2. OLLAMA_ORIGINS: purana rakho, apna jodo, dohraav nahi
ok(ns.merge_origins("") == ",".join(ns.ORIGINS), "khaali -> dono Naina pages")
m = ns.merge_origins("http://x.local, " + ns.ORIGINS[0])
ok(m.split(",")[0] == "http://x.local" and m.count(ns.ORIGINS[0]) == 1 and ns.ORIGINS[1] in m, "pehle wala rehta hai, dohraav nahi")
ok(ns.merge_origins(ns.merge_origins("a")) == ns.merge_origins("a"), "do baar chalane par wahi")
ok("https://naina-trade.nakhan1523.workers.dev" in ns.ORIGINS and ns.APP_URL == ns.ORIGINS[0], "live Naina ka page ijazat mein")

# --- 3. pull ki progress
lines = ['{"status":"pulling manifest"}', '{"status":"pulling a","digest":"a","total":100,"completed":40}',
         '', 'kachra', '{"status":"pulling b","digest":"b","total":300,"completed":0}', '{"status":"pulling a","digest":"a","total":100,"completed":100}',
         '{"status":"pulling b","digest":"b","total":300,"completed":300}', '{"status":"success"}']
p = list(ns.pull_progress(lines))
ok(p[-1][:2] == (400, 400) and p[-1][2] == "success", "progress jodti hai: 400/400")
ok(p[1][:2] == (40, 100) and p[2][:2] == (40, 400), "beech ki progress sahi")
try:
    list(ns.pull_progress(['{"error":"pull model manifest: file does not exist"}'])); ok(False, "error par rukna")
except RuntimeError as e:
    ok("does not exist" in str(e), "Ollama ka error -> ruk jaata hai")
ok(ns.has_model(["qwen2.5:7b"], "qwen2.5:7b") and ns.has_model(["qwen2.5:3b:latest"], "qwen2.5:3b") and not ns.has_model(["qwen2.5:3b"], "qwen2.5:7b"), "model pehchaan")

# --- 4. poora setup, nakli Ollama ke saath
class Fake:
    allow = False      # purana Ollama: Naina ke page ko ijazat nahi
    models = []
    pulls = 0
    fail_pull = 0
    up = True
    deleted = []
F = Fake()

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _send(self, code, body, ctype="application/json"):
        self.send_response(code)
        o = self.headers.get("Origin")
        if o and F.allow and o in ns.ORIGINS:
            self.send_header("Access-Control-Allow-Origin", o)
        self.send_header("content-type", ctype)
        self.end_headers()
        self.wfile.write(body if isinstance(body, bytes) else json.dumps(body).encode())
    def do_GET(self):
        if not F.up: self.send_response(503); self.end_headers(); return
        o = self.headers.get("Origin")
        if o and not (F.allow and o in ns.ORIGINS):  # asli Ollama: anjaan page = 403
            self._send(403, {"error": "origin"}); return
        if self.path == "/api/version": self._send(200, {"version": "0.0-fake"})
        elif self.path == "/api/tags": self._send(200, {"models": [{"name": n} for n in F.models]})
        else: self._send(404, {})
    def do_POST(self):
        n = int(self.headers.get("content-length") or 0); body = json.loads(self.rfile.read(n) or b"{}")
        if self.path != "/api/pull": self._send(404, {}); return
        if F.up is False: self.send_response(503); self.end_headers(); return
        F.pulls += 1
        self.send_response(200); self.send_header("content-type", "application/x-ndjson"); self.end_headers()
        if F.fail_pull > 0:
            F.fail_pull -= 1
            self.wfile.write(b'{"error":"net gaya"}\n'); return
        for c in (0, 50, 100):
            self.wfile.write(json.dumps({"status": "pulling x", "digest": "x", "total": 100, "completed": c}).encode() + b"\n")
        F.models.append(body["model"])
        self.wfile.write(b'{"status":"success"}\n')

    def do_DELETE(self):
        n = int(self.headers.get("content-length") or 0); body = json.loads(self.rfile.read(n) or b"{}")
        if self.path != "/api/delete": self._send(404, {}); return
        m = body.get("model")
        if m in F.models:
            F.models.remove(m); F.deleted.append(m); self._send(200, {})
        else:
            self._send(404, {"error": "model not found"})

srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
ns.API = "http://127.0.0.1:%d" % srv.server_address[1]
calls = []
ns.ollama_exe = lambda: "/fake/ollama.exe"
ns.stop_ollama = lambda: (calls.append("stop"), setattr(F, "up", False))
ns.start_ollama = lambda serve=False: (calls.append("start:" + os.environ.get("OLLAMA_ORIGINS", "")), setattr(F, "up", True),
                           setattr(F, "allow", ns.ORIGINS[0] in os.environ.get("OLLAMA_ORIGINS", "")))
ns.wait_up = lambda sec: ns.api_up()
ns.time.sleep = lambda s: None
ns.ram_gb = lambda: 16.0
ns.free_gb = lambda p: 50.0
ns.setup_log()

ok(ns.api_up() and not ns.origin_ok(), "purana Ollama: chalu hai par Naina ke page ko mana (jaise asli Ollama)")
steps = []
res = ns.Setup(lambda s, f, d="": steps.append((s, f)), shortcuts=False).run()
ok(res == "ok", "setup poora: " + str(res))
ok(calls[:2] == ["stop", "start:" + ",".join(ns.ORIGINS)], "purani ijazat -> Ollama band + nayi ijazat ke saath chalu: " + str(calls))
ok(ns.origin_ok(), "ab Naina ka page Ollama se baat kar sakta hai")
ok(F.models == ["qwen2.5:7b"], "16 GB laptop par 7b aaya")
dl = [f for s, f in steps if "dimaag" in s]
ok(dl and dl[0] == 0.0 and dl[-1] == 1.0, "khidki mein model ki progress 0% se 100%: " + str(dl))
st = ns.load_state()
ok(st.get("done") and st.get("model") == "qwen2.5:7b", "haal file: poora + model")

# dobara chalao (jaise agli baar Windows chalu): kuch dobara download nahi
calls.clear(); F.pulls = 0
ok(ns.Setup(shortcuts=False).run() == "ok" and F.pulls == 0 and calls == [], "dobara chalane par na restart, na download")

# net beech mein gaya: 2 baar fail, teesri baar ho jaata hai
F.models = []; F.fail_pull = 2; F.pulls = 0
os.remove(ns.STATE_PATH)
ok(ns.Setup(shortcuts=False, model="qwen2.5:3b").run() == "ok" and F.pulls == 3 and "qwen2.5:3b" in F.models, "net 2 baar gaya -> teesri koshish mein aaya")
# teeno baar fail -> error (khidki 'agli baar khud aage' dikhati hai, haal 'done' nahi)
F.models = []; F.fail_pull = 5
os.remove(ns.STATE_PATH)
try:
    ns.Setup(shortcuts=False).run(); ok(False, "teen baar fail -> rukna chahiye")
except RuntimeError:
    ok(not ns.load_state().get("done"), "teen baar fail -> ruki, 'done' nahi (agli baar aage)")
# pehle se 3b pada hai -> wahi, naya download nahi
F.models = ["qwen2.5:3b"]; F.fail_pull = 0; F.pulls = 0
os.remove(ns.STATE_PATH)
ok(ns.Setup(shortcuts=False).run() == "ok" and F.pulls == 0, "laptop par pehle se 3b -> wahi chalega, download nahi")
# jagah kam
F.models = []; os.remove(ns.STATE_PATH); ns.free_gb = lambda p: 2.0
ok(ns.Setup(shortcuts=False).run() == "nospace" and F.pulls == 0, "jagah kam -> model nahi, Naina Gemini se")
# --baaki: kaam poora ho to turant nikal jaata hai
ok(ns.main(["--baaki"]) == 0, "--baaki: pehle se poora -> chup")

# --- v3: naya setup purane install par — sirf badli cheez badle, purani hate
ns.free_gb = lambda p: 50.0
ok(ns.merge_origins("http://x.local,https://old.example," + ns.ORIGINS[0], drop=["https://old.example"]) ==
   "http://x.local," + ",".join(ns.ORIGINS), "ijazat: setup ka hataya page nikla, client ka page raha")
ok(ns.old_origins({}) == [] and ns.old_origins({"origins": ns.ORIGINS}) == [], "v1/v2 haal: koi page nahi hatta (wahi ORIGINS the)")
ok(ns.old_origins({"origins": ["https://old.example"] + ns.ORIGINS}) == ["https://old.example"], "purane version ka extra page pehchana")
ok(ns.setup_pulled({"model": "qwen2.5:3b"}) == ["qwen2.5:3b"] and ns.setup_pulled({}) == [] and
   ns.setup_pulled({"model": "a", "pulled": []}) == [], "v1/v2 haal: unka chuna model unhi ka laaya maana")
ok(ns.choose_model(None, {"model": "qwen2.5:3b"}, [], 16, 50) == "qwen2.5:3b", "pichhla model abhi bhi diya jaata hai -> wahi rehta (3b se 7b nahi)")
ok(ns.choose_model(None, {"model": "qwen2.5:1.5b"}, [], 16, 50) == "qwen2.5:7b", "pichhla model ab nahi diya jaata -> laptop ke hisaab se naya")
ok(ns.choose_model(None, {"model": "qwen2.5:1.5b"}, ["qwen2.5:3b"], 16, 50) == "qwen2.5:3b", "naya model pehle se pada -> wahi, download nahi")
ok(ns.choose_model("x:1", {"model": "qwen2.5:3b"}, [], 16, 50) == "x:1", "jaanch wala --model sabse upar")

# purana install (v2 jaisa haal): setup ka laaya qwen2.5:1.5b (maan lo purane version ka), client ka apna llama3:8b
ns.save_state({"done": True, "model": "qwen2.5:1.5b", "version": 2})
F.models = ["qwen2.5:1.5b", "llama3:8b"]; F.deleted = []; F.pulls = 0; F.fail_pull = 0
steps = []
ok(ns.Setup(lambda s_, f, d="": steps.append(s_), shortcuts=False).run() == "ok", "naya setup purane install par: ok")
ok("qwen2.5:7b" in F.models and F.pulls == 1, "naya model aaya")
ok(F.deleted == ["qwen2.5:1.5b"] and "llama3:8b" in F.models, "purana (setup ka) model hata; client ka apna llama3 nahi chhua: " + str(F.models))
ok(steps.index(next(x for x in steps if "Purana model" in x)) > steps.index(next(x for x in steps if "dimaag" in x)), "purana model naya aane ke BAAD hata")
st = ns.load_state()
ok(st.get("pulled") == ["qwen2.5:7b"] and st.get("model") == "qwen2.5:7b" and st.get("version") == ns.VERSION, "haal: ab sirf naya model setup ka")
# wahi setup dobara: kuch nahi badalta, kuch nahi hatta
F.deleted = []; F.pulls = 0; calls.clear()
ok(ns.Setup(shortcuts=False).run() == "ok" and F.deleted == [] and F.pulls == 0 and calls == [], "same version dobara: na download, na delete, na restart")
# naya model download fail -> purana nahi hatta (Naina bina model ke na rahe)
ns.save_state({"done": True, "model": "qwen2.5:1.5b", "version": 2})
F.models = ["qwen2.5:1.5b"]; F.deleted = []; F.fail_pull = 5
try:
    ns.Setup(shortcuts=False).run(); ok(False, "fail hona chahiye")
except RuntimeError:
    ok(F.deleted == [] and "qwen2.5:1.5b" in F.models and ns.load_state().get("pulled") == ["qwen2.5:1.5b"], "naya na aaya -> purana model raha, agli baar phir")
F.fail_pull = 0
ok(ns.Setup(shortcuts=False).run() == "ok" and F.deleted == ["qwen2.5:1.5b"], "agli baar naya aaya -> tab purana hata")
# client ka apna 3b pehle se tha (setup ne nahi laaya): setup use use karta hai, aur kabhi nahi hatata
os.remove(ns.STATE_PATH); F.models = ["qwen2.5:3b"]; F.deleted = []; F.pulls = 0
ok(ns.Setup(shortcuts=False).run() == "ok" and F.pulls == 0 and ns.load_state().get("pulled") == [], "pehle se pada 3b setup ka nahi gina")
ns.save_state(dict(ns.load_state(), model="qwen2.5:1.5b"))  # maan lo agla version 3b nahi deta
ns.Setup(shortcuts=False, model="qwen2.5:7b").run()
ok("qwen2.5:3b" in F.models and F.deleted == [], "client ka apna 3b kabhi nahi hata")
# ijazat se setup ka hataya page: Ollama dobara chalu hota hai, client ka page rehta hai
ns.save_state(dict(ns.load_state(), origins=["https://old.example"] + ns.ORIGINS))
os.environ["OLLAMA_ORIGINS"] = "http://x.local,https://old.example," + ",".join(ns.ORIGINS)
calls.clear()
ok(ns.Setup(shortcuts=False).run() == "ok", "ijazat badli: ok")
ok(os.environ["OLLAMA_ORIGINS"] == "http://x.local," + ",".join(ns.ORIGINS) and calls[:1] == ["stop"] and ns.load_state().get("origins") == ns.ORIGINS,
   "purana page hata, client ka raha, Ollama nayi ijazat ke saath dobara: " + str(calls))
# setup ki apni purani files
import time as _t
tmpb = tempfile.gettempdir()
oldd = tempfile.mkdtemp(prefix="naina_setup_", dir=tmpb); open(os.path.join(oldd, "OllamaSetup.exe"), "w").close(); os.utime(oldd, (_t.time() - 7200,) * 2)
newd = tempfile.mkdtemp(prefix="naina_setup_", dir=tmpb); open(os.path.join(newd, "OllamaSetup.exe"), "w").close()
otherd = tempfile.mkdtemp(prefix="naina_setup_", dir=tmpb); os.utime(otherd, (_t.time() - 7200,) * 2)
open(os.path.join(ns.APP_DIR, "Naina_Setup.exe"), "w").close()
ok(ns.Setup(shortcuts=False).run() == "ok", "safai ke saath: ok")
ok(not os.path.exists(oldd) and os.path.exists(newd) and os.path.exists(otherd), "1 ghante purana ruka Ollama download hata; naya aur anjaan folder nahi chhue")
ok(not os.path.exists(os.path.join(ns.APP_DIR, "Naina_Setup.exe")), "'agli baar aage' wali purani copy hati")
ok(os.path.exists(ns.LOG_PATH) and os.path.exists(ns.STATE_PATH), "log aur haal file rahe")
import shutil as _sh; _sh.rmtree(newd, ignore_errors=True); _sh.rmtree(otherd, ignore_errors=True)

# --- 5. Naina ka laptop code isi model ko pehchanta hai (localai.js ki pasand)
la = open(os.path.join(HERE, "..", "..", "public", "localai.js"), encoding="utf-8").read()
ok('"qwen2.5:7b"' in la and '"qwen2.5:3b"' in la and "127.0.0.1:11434" in la, "localai.js wahi model aur wahi pata")

srv.shutdown()
print("SETUP:", "SAB PASS" if FAILS == 0 else "%d FAIL" % FAILS)
sys.exit(1 if FAILS else 0)
