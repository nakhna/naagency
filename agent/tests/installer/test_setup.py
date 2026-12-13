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
        F.pulls += 1
        self.send_response(200); self.send_header("content-type", "application/x-ndjson"); self.end_headers()
        if F.fail_pull > 0:
            F.fail_pull -= 1
            self.wfile.write(b'{"error":"net gaya"}\n'); return
        for c in (0, 50, 100):
            self.wfile.write(json.dumps({"status": "pulling x", "digest": "x", "total": 100, "completed": c}).encode() + b"\n")
        F.models.append(body["model"])
        self.wfile.write(b'{"status":"success"}\n')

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

# --- 5. Naina ka laptop code isi model ko pehchanta hai (localai.js ki pasand)
la = open(os.path.join(HERE, "..", "..", "public", "localai.js"), encoding="utf-8").read()
ok('"qwen2.5:7b"' in la and '"qwen2.5:3b"' in la and "127.0.0.1:11434" in la, "localai.js wahi model aur wahi pata")

srv.shutdown()
print("SETUP:", "SAB PASS" if FAILS == 0 else "%d FAIL" % FAILS)
sys.exit(1 if FAILS else 0)
