"""수호 다운로드 도우미 — 유튜브 다운로더(10번 PC · 12번 폰/아이폰) 전용.
판: 2026-12-22 (12번 폰 중계 추가)
yt-dlp로 영상/음원을 받아 저장 폴더에 저장합니다.
API 키·요금 없음(yt-dlp는 무료 공개 엔진). 로컬(127.0.0.1)에서만 동작.
- 저장 폴더는 화면의 '폴더 설정'에서 폴더 선택 창으로 바꿀 수 있고, 기억됩니다.
- '받은 목록'은 이 프로그램으로 받은 것만 모읍니다.
- '링크 붙여넣기'는 복사해 둔 주소를 읽어 바로 받습니다.
같은 포트의 이전 도우미는 새로 켤 때 저절로 닫힙니다(마지막 것만 유지).
- 12번(폰·아이폰): 폰에서 맡긴 유튜브 주소를 공유 서버 대기열에서 가져와 이 PC가 받고,
  받은 파일을 서버에 잠깐 올려 폰이 내려받게 합니다. 이 PC의 열쇠는 처음 켤 때 저절로 만들고,
  10번 화면을 이 PC에서 한 번 열면 서버와 짝지어집니다(관리자 암호는 이 파일에 저장하지 않습니다).
"""
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

PORT = 47322
HERE = Path(__file__).resolve().parent
WINGET = Path.home() / "AppData/Local/Microsoft/WinGet/Packages"
CONFIG = HERE / "sooho-dl-config.json"
HISTORY_FILE = HERE / "sooho-dl-history.json"
DEFAULT_DIR = Path(r"D:\다운로드") / "sooho-program"
VERSION = "2026-12-22"
RELAY = os.environ.get("SOOHO_YT_RELAY", "https://sooho-sound.hotuni.workers.dev").rstrip("/")
PAGE_ORIGIN = "https://hotuni-cpu.github.io"      # 이 화면에서 온 짝짓기 요청만 받는다
PART = 32 * 1024 * 1024                           # 서버에 올릴 때 한 조각 크기
RELAY_STATE = {"paired": None, "last": "", "busy": False}

JOBS = {}
LOCK = threading.Lock()


# ---------- 저장 폴더 ----------
def load_config():
    try:
        c = json.loads(CONFIG.read_text(encoding="utf-8"))
        return c if isinstance(c, dict) else {}
    except Exception:
        return {}


def save_config(**changes):
    c = load_config()
    c.update(changes)
    CONFIG.write_text(json.dumps(c, ensure_ascii=False), encoding="utf-8")


def load_dir():
    d = load_config().get("save_dir")
    return Path(d) if d else DEFAULT_DIR


def worker_token():
    """12번 중계용 이 PC의 열쇠. 처음에 한 번 만들고 설정 파일에 둔다(서버에는 SHA-256 값만 간다)."""
    t = load_config().get("worker_token")
    if not (isinstance(t, str) and re.fullmatch(r"[A-Za-z0-9_-]{40,80}", t)):
        t = secrets.token_urlsafe(32)
        save_config(worker_token=t)
    return t


SAVE_DIR = load_dir()
SAVE_DIR.mkdir(parents=True, exist_ok=True)


def set_save_dir(p):
    global SAVE_DIR
    new = Path(str(p).strip())
    new.mkdir(parents=True, exist_ok=True)
    SAVE_DIR = new
    save_config(save_dir=str(new))
    return new


# ---------- 받은 목록(이 프로그램으로 받은 것만) ----------
def load_history():
    try:
        h = json.loads(HISTORY_FILE.read_text(encoding="utf-8"))
        return h if isinstance(h, list) else []
    except Exception:
        return []


def add_history(entry):
    try:
        h = load_history()
        h.insert(0, entry)
        HISTORY_FILE.write_text(json.dumps(h[:200], ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass


# ---------- 윈도우 도움(폴더 선택 창 / 클립보드) ----------
def pick_folder():
    ps = ("Add-Type -AssemblyName System.Windows.Forms;"
          "$f=New-Object System.Windows.Forms.FolderBrowserDialog;"
          "$f.Description='Download folder';"
          "$f.ShowNewFolderButton=$true;"
          "if($f.ShowDialog() -eq 'OK'){[Console]::Out.Write($f.SelectedPath)}")
    out = subprocess.run(["powershell", "-NoProfile", "-STA", "-Command", ps],
                         capture_output=True, text=True, encoding="utf-8",
                         errors="replace", timeout=180)
    return out.stdout.strip()


def get_clipboard():
    try:
        out = subprocess.run(["powershell", "-NoProfile", "-Command", "Get-Clipboard -Raw"],
                             capture_output=True, text=True, encoding="utf-8",
                             errors="replace", timeout=15)
        return out.stdout.strip()
    except Exception:
        return ""


# ---------- yt-dlp / ffmpeg ----------
def find_exe(name):
    hit = shutil.which(name) or shutil.which(name + ".exe")
    if hit:
        return hit
    if WINGET.exists():
        for p in WINGET.rglob(name + ".exe"):
            return str(p)
    return None


def yt_dlp_path():
    exe = find_exe("yt-dlp")
    if not exe:
        raise RuntimeError("yt-dlp 가 설치돼 있지 않습니다.")
    return exe


def ffmpeg_dir():
    exe = find_exe("ffmpeg")
    return str(Path(exe).parent) if exe else None


def build_args(exe, url, kind, quality):
    out = str(SAVE_DIR / "%(title).150B [%(id)s].%(ext)s")
    args = [exe, "--no-playlist", "--restrict-filenames",
            "--print", "after_move:filepath", "--no-simulate",
            "-o", out]
    ff = ffmpeg_dir()
    if ff:
        args += ["--ffmpeg-location", ff]
    if kind == "audio":
        return args + ["-x", "--audio-format", "mp3", "--audio-quality", "0", url]
    if quality in ("1080", "720", "480"):
        fmt = "bv*[height<=%s]+ba/b[height<=%s]/b" % (quality, quality)
    else:
        fmt = "bv*+ba/b"
    return args + ["-f", fmt, "--merge-output-format", "mp4", url]


def run_job(job_id, url, kind, quality):
    started = time.monotonic()
    target = SAVE_DIR
    try:
        exe = yt_dlp_path()
        before = set(p.name for p in target.iterdir())
        proc = subprocess.run(build_args(exe, url, kind, quality),
                              capture_output=True, text=True,
                              encoding="utf-8", errors="replace")
        if proc.returncode != 0:
            tail = (proc.stderr or proc.stdout or "").strip().splitlines()
            raise RuntimeError(tail[-1] if tail else "다운로드 실패")
        # 저장된 파일 찾기: yt-dlp가 찍어 준 경로 우선, 없으면 새로 생긴 파일
        saved = None
        for line in reversed([l.strip() for l in proc.stdout.splitlines() if l.strip()]):
            if os.path.isfile(line):
                saved = Path(line)
                break
        if not saved:
            after = [p for p in target.iterdir() if p.name not in before]
            saved = max(after, key=lambda p: p.stat().st_mtime, default=None)
        if saved:
            add_history({"name": saved.name, "kind": kind,
                         "ext": saved.suffix.lower().lstrip("."),
                         "size": saved.stat().st_size, "mtime": time.time()})
        with LOCK:
            JOBS[job_id].update(state="done", elapsed=time.monotonic() - started,
                                file=(saved.name if saved else "저장 완료"))
    except Exception as exc:
        with LOCK:
            JOBS[job_id].update(state="error", error=str(exc)[:200])


# ---------- 12번: 폰에서 맡긴 주소를 이 PC가 받아 서버에 올리기 ----------
def relay_call(path, body=None, data=None, headers=None, timeout=60):
    h = {"User-Agent": "sooho-dl/" + VERSION, "X-Yt-Worker": worker_token()}
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        h["Content-Type"] = "application/json"
    h.update(headers or {})
    req = urllib.request.Request(RELAY + path, data=data, headers=h,
                                 method="PUT" if path.startswith("/yt/part/") else "POST")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8") or "{}")


def relay_download(job, claim):
    """yt-dlp 로 받는다. (저장된 파일, 문제 이름) 을 돌려준다. 폰에서 취소하면 멈춘다."""
    try:
        exe = yt_dlp_path()
    except Exception:
        return None, "no-tool"
    url = "https://www.youtube.com/watch?v=" + job["video"]
    kind = "audio" if job["kind"] == "mp3" else "video"
    args = build_args(exe, url, kind, str(job.get("height") or 720))
    args[1:1] = ["--progress", "--newline"]
    proc = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            text=True, encoding="utf-8", errors="replace")
    saved, lines, best, told = None, [], 0, 0.0
    for line in proc.stdout:
        line = line.strip()
        if not line:
            continue
        lines.append(line)
        del lines[:-40]
        m = re.match(r"\[download\]\s+([0-9.]+)%", line)
        if m:
            best = max(best, min(99, int(float(m.group(1)) * 0.9)))
            if time.monotonic() - told > 6:
                told = time.monotonic()
                try:
                    r = relay_call("/yt/progress", {"claim": claim, "id": job["id"], "pct": best, "step": "pc"})
                    if (r.get("job") or {}).get("state") != "claimed":
                        proc.kill()
                        return None, "cancelled"
                except Exception:
                    pass
        elif os.path.isfile(line):
            saved = Path(line)
    proc.wait()
    if proc.returncode != 0 or not saved:
        text = " ".join(lines[-6:])
        return None, ("login" if "Sign in" in text or "not a bot" in text else "engine")
    add_history({"name": saved.name, "kind": kind, "ext": saved.suffix.lower().lstrip("."),
                 "size": saved.stat().st_size, "mtime": time.time()})
    return saved, ""


def relay_upload(job, claim, saved):
    size = saved.stat().st_size
    if size <= 0 or size > PART * 60:
        return "too-big"
    count = (size + PART - 1) // PART
    with open(saved, "rb") as f:
        for n in range(count):
            chunk = f.read(PART)
            for attempt in range(3):
                try:
                    relay_call("/yt/part/%s/%d" % (job["id"], n), data=chunk,
                               headers={"X-Yt-Claim": claim, "Content-Type": "application/octet-stream"}, timeout=600)
                    break
                except urllib.error.HTTPError as e:
                    if e.code in (401, 409, 413):
                        return "upload"
                    if attempt == 2:
                        return "upload"
                except Exception:
                    if attempt == 2:
                        return "upload"
                time.sleep(3)
            try:
                r = relay_call("/yt/progress", {"claim": claim, "id": job["id"],
                                                "pct": 90 + int(9 * (n + 1) / count), "step": "up"})
                if (r.get("job") or {}).get("state") != "claimed":
                    return "cancelled"
            except Exception:
                pass
    name = re.sub(r"\s*\[[A-Za-z0-9_-]{11}\](?=\.[A-Za-z0-9]+$)", "", saved.name).replace("_", " ")
    relay_call("/yt/finish", {"claim": claim, "id": job["id"], "state": "done",
                              "parts": count, "size": size, "name": name})
    return ""


def relay_loop():
    claim = str(uuid.uuid4())
    while True:
        wait = 10
        try:
            job = relay_call("/yt/claim", {"claim": claim}, timeout=30).get("job")
            RELAY_STATE["paired"] = True
            if job:
                RELAY_STATE["busy"] = True
                RELAY_STATE["last"] = job["video"]
                saved, problem = relay_download(job, claim)
                if saved and not problem:
                    problem = relay_upload(job, claim, saved)
                if problem and problem != "cancelled":
                    try:
                        relay_call("/yt/finish", {"claim": claim, "id": job["id"], "state": "failed", "problem": problem})
                    except Exception:
                        pass
                wait = 1
        except urllib.error.HTTPError as e:
            if e.code == 401:
                RELAY_STATE["paired"] = False      # 아직 짝짓지 않음 — 10번 화면을 이 PC에서 한 번 열면 된다
                wait = 20
            else:
                wait = 30
        except Exception:
            wait = 30
        RELAY_STATE["busy"] = False
        time.sleep(wait)


class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Private-Network", "true")   # 크롬: 웹사이트 → 이 PC

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        parts = urlparse(self.path)
        if parts.path == "/status":
            job_id = parse_qs(parts.query).get("id", [""])[0]
            with LOCK:
                job = JOBS.get(job_id)
            return self._json(200 if job else 404, job or {"state": "error", "error": "없는 작업"})
        if parts.path == "/folder":
            return self._json(200, {"path": str(SAVE_DIR)})
        if parts.path == "/open":
            try:
                subprocess.Popen(["explorer", os.path.normpath(str(SAVE_DIR))])
                return self._json(200, {"ok": True})
            except Exception as exc:
                return self._json(500, {"ok": False, "error": str(exc)[:120]})
        if parts.path == "/pick":
            try:
                return self._json(200, {"path": pick_folder()})
            except Exception as exc:
                return self._json(500, {"error": str(exc)[:120]})
        if parts.path == "/clip":
            return self._json(200, {"text": get_clipboard()})
        if parts.path == "/history":
            return self._json(200, {"items": load_history()[:60]})
        if parts.path == "/ping":
            return self._json(200, {"ok": True, "version": VERSION, "relay": RELAY_STATE})
        if parts.path == "/pair":
            # 12번 짝짓기: 깃허브 화면에만, 열쇠 자체가 아니라 SHA-256 값만 알려 준다
            if self.headers.get("Origin") != PAGE_ORIGIN:
                return self._json(403, {"error": "forbidden"})
            return self._json(200, {"hash": hashlib.sha256(worker_token().encode("utf-8")).hexdigest()})
        self._json(404, {"error": "not found"})

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            length = int(self.headers.get("Content-Length") or 0)
            data = json.loads(self.rfile.read(length).decode("utf-8")) if length else {}
        except Exception:
            return self._json(400, {"error": "요청을 읽지 못했어요."})

        if path == "/folder":
            new = str(data.get("path", "")).strip()
            if not new:
                return self._json(400, {"error": "폴더 경로가 비었어요."})
            try:
                return self._json(200, {"path": str(set_save_dir(new))})
            except Exception as exc:
                return self._json(400, {"error": "폴더를 만들지 못했어요 · " + str(exc)[:100]})

        if path == "/dl":
            url = str(data.get("url", "")).strip()
            kind = "audio" if data.get("kind") == "audio" else "video"
            quality = str(data.get("quality", "1080"))
            if not (url.startswith("http://") or url.startswith("https://")):
                return self._json(400, {"error": "올바른 주소가 아니에요."})
            job_id = uuid.uuid4().hex
            with LOCK:
                JOBS[job_id] = {"state": "running", "started": time.time()}
            threading.Thread(target=run_job, args=(job_id, url, kind, quality), daemon=True).start()
            return self._json(200, {"id": job_id})

        self._json(404, {"error": "not found"})

    def log_message(self, *a):
        pass


def kill_existing(port):
    """이미 켜진 도우미(같은 포트)를 닫아 '마지막 것'만 남긴다."""
    try:
        out = subprocess.check_output(["netstat", "-ano", "-p", "tcp"],
                                      text=True, errors="replace")
    except Exception:
        return
    me = str(os.getpid())
    for line in out.splitlines():
        if (":%d " % port) in line and "LISTENING" in line.upper():
            pid = line.split()[-1]
            if pid.isdigit() and pid != me:
                subprocess.run(["taskkill", "/F", "/PID", pid], capture_output=True)


if __name__ == "__main__":
    kill_existing(PORT)
    time.sleep(0.5)
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        print("이미 도우미가 켜져 있어 이 창은 닫힙니다.")
        time.sleep(1.5)
        raise SystemExit
    print("수호 다운로드 도우미 실행 중 · http://127.0.0.1:%d" % PORT)
    print("저장 폴더: %s" % SAVE_DIR)
    print("yt-dlp:", find_exe("yt-dlp") or "(아직 못 찾음 — 설치 필요)")
    print("ffmpeg:", find_exe("ffmpeg") or "(아직 못 찾음 — 설치 필요)")
    print("12번(폰·아이폰) 중계: 켜짐 · 처음이면 이 PC에서 10번 화면을 한 번 열어 주세요.")
    print("끄려면 이 창을 닫으세요.")
    worker_token()
    threading.Thread(target=relay_loop, daemon=True).start()
    server.serve_forever()
