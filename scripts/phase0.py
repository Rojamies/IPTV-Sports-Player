"""Phase 0 discovery spike. Read-only. Never prints credentials or stream URLs."""
import base64, json, re, sys, time, urllib.request, urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
env = {}
for line in (ROOT / "xtream.env").read_text().splitlines():
    if "=" in line and not line.lstrip().startswith("#"):
        k, v = line.split("=", 1); env[k.strip()] = v.strip().strip('"\'')
BASE = env["XTREAM_URL"].rstrip("/")
if not BASE.startswith("http"): BASE = "http://" + BASE
U, P = env["XTREAM_USER"], env["XTREAM_PASS"]
UA = {"User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile"}
out = []
def say(s=""): print(s); out.append(s)
def scrub(s): return str(s).replace(P, "<pw>").replace(U, "<user>").replace(BASE, "<server>")

def api(action=None, **kw):
    q = {"username": U, "password": P}
    if action: q["action"] = action
    q.update(kw)
    req = urllib.request.Request(f"{BASE}/player_api.php?" + urllib.parse.urlencode(q), headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r: return json.loads(r.read())

say(f"Server scheme: {BASE.split(':')[0]} (https needed for PWA without proxy)")
try:
    info = api()
except Exception as e:
    say("LOGIN FAILED: " + scrub(e)); Path(ROOT/"reports/phase0.txt").write_text("\n".join(out)); sys.exit(1)
ui, si = info.get("user_info", {}), info.get("server_info", {})
say(f"Auth: {ui.get('auth')}  status: {ui.get('status')}  max_connections: {ui.get('max_connections')}  active: {ui.get('active_cons')}")
say(f"Allowed output formats: {ui.get('allowed_output_formats')}")
say(f"Server protocol: {si.get('server_protocol')}  timezone: {si.get('timezone')}")

cats = {str(c["category_id"]): c["category_name"] for c in api("get_live_categories")}
streams = api("get_live_streams")
say(f"Live categories: {len(cats)}   Live channels: {len(streams)}")
kw = re.compile(r"sport|nfl|nba|nhl|mlb|mls|soccer|football|ufc|f1|espn|ppv|event|premier|ncaa|college", re.I)
sc = [(i, n) for i, n in cats.items() if kw.search(n)]
say(f"Sports-like categories ({len(sc)}):")
for i, n in sc[:40]: say(f"  - {n}  [{sum(1 for s in streams if str(s.get('category_id'))==i)} ch]")
with_epg = [s for s in streams if s.get("epg_channel_id")]
say(f"Channels with an epg_channel_id: {len(with_epg)} / {len(streams)}")
ev = [s for s in streams if re.search(r" vs\.? | @ | v ", s.get("name",""), re.I)]
say(f"Channels whose name looks like an event (contains vs/@): {len(ev)}")
for s in ev[:10]: say(f"  e.g. {s['name']}")

sports_ids = {i for i, _ in sc}
sports = [s for s in streams if str(s.get("category_id")) in sports_ids]
say("\nEPG sample (sports channels with EPG):")
n = 0
for s in sports:
    if not s.get("epg_channel_id"): continue
    try:
        e = api("get_short_epg", stream_id=s["stream_id"], limit=3).get("epg_listings", [])
    except Exception as ex: say("  epg error " + scrub(ex)); break
    if e:
        t = lambda x: base64.b64decode(x).decode("utf8", "ignore") if x else ""
        say(f"  {s['name']}: " + " | ".join(t(x.get("title")) for x in e[:3])); n += 1
    if n >= 5: break
if n == 0: say("  (no EPG listings returned for sampled sports channels)")

# ---- TS codec sniffing (PAT/PMT) ----
ST = {0x1b: "H.264", 0x24: "HEVC", 0x02: "MPEG-2 video", 0x0f: "AAC", 0x11: "AAC-LATM", 0x03: "MP3", 0x04: "MP3", 0x81: "AC-3", 0x87: "E-AC-3"}
def ts_codecs(buf):
    i = buf.find(b"\x47"); 
    while i != -1 and i + 188*3 < len(buf) and not (buf[i+188]==0x47 and buf[i+376]==0x47): i = buf.find(b"\x47", i+1)
    if i == -1: return None
    pmt_pids, found = set(), []
    for o in range(i, len(buf)-188, 188):
        p = buf[o:o+188]
        if p[0] != 0x47: continue
        pid = ((p[1]&0x1f)<<8)|p[2]
        if not (p[1]&0x40): continue
        a = 4 + (p[4]+1 if p[3]&0x20 else 0) if False else 4
        if p[3]&0x20: a = 5 + p[4]
        pl = p[a:]; 
        if not pl: continue
        sec = pl[1+pl[0]:]
        if pid == 0 and sec and sec[0] == 0:
            ln = ((sec[1]&0xf)<<8)|sec[2]; j = 8
            while j+4 <= ln-1+3-4+4 and j+4 <= len(sec):
                prog = (sec[j]<<8)|sec[j+1]; pp = ((sec[j+2]&0x1f)<<8)|sec[j+3]
                if prog: pmt_pids.add(pp)
                j += 4
        elif pid in pmt_pids and sec and sec[0] == 2:
            ln = ((sec[1]&0xf)<<8)|sec[2]; pil = ((sec[10]&0xf)<<8)|sec[11]; j = 12+pil
            while j+5 <= ln+3-4:
                st = sec[j]; el = ((sec[j+3]&0xf)<<8)|sec[j+4]; found.append(ST.get(st, f"type 0x{st:02x}")); j += 5+el
            return found
    return found or None

def fetch(url, nbytes=1_500_000, secs=12):
    req = urllib.request.Request(url, headers=UA); t0 = time.time()
    r = urllib.request.urlopen(req, timeout=15)
    h = {k.lower(): v for k, v in r.headers.items()}
    data = b""
    while len(data) < nbytes and time.time()-t0 < secs:
        c = r.read(65536)
        if not c: break
        data += c
    r.close(); return r.status, h, data, time.time()-t0

say("\nStream tests (uses 1 connection at a time, closed right after):")
lin = [s for s in streams if cats.get(str(s.get("category_id")),"").startswith("USA | Sports") and re.search(r"espn|fs1|tnt|nbc sports|cbs sports", s.get("name",""), re.I) and s.get("epg_channel_id")]
cand = lin or sports
for s in cand[:3]:
    say(f"Channel: {s['name']}")
    for ext in ("ts", "m3u8"):
        url = f"{BASE}/live/{urllib.parse.quote(U)}/{urllib.parse.quote(P)}/{s['stream_id']}.{ext}"
        try:
            st, h, d, dt = fetch(url)
            kind = "HLS playlist" if d[:7] == b"#EXTM3U" else ("MPEG-TS" if d[:1] == b"\x47" else "other")
            say(f"  .{ext}: HTTP {st}, {kind}, content-type={h.get('content-type')}, {len(d)} bytes in {dt:.1f}s, CORS={h.get('access-control-allow-origin')}")
            codecs = None
            if kind == "MPEG-TS": codecs = ts_codecs(d)
            elif kind == "HLS playlist":
                txt = d.decode("utf8", "ignore"); say(f"    playlist lines: {len(txt.splitlines())}; has variants: {'STREAM-INF' in txt}")
                m = re.search(r"CODECS=\"([^\"]+)\"", txt); codecs = [m.group(1)] if m else None
                m = re.search(r"RESOLUTION=(\S+?)[,\s]", txt+" ")
                if m: say(f"    resolution: {m.group(1)}")
            if codecs: say(f"    codecs: {codecs}")
        except Exception as ex:
            say(f"  .{ext}: ERROR {scrub(ex)}")
        time.sleep(2)
(ROOT/"reports/phase0.txt").write_text("\n".join(out), encoding="utf8")
