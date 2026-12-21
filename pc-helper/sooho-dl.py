"""수호 다운로드 도우미 — 유튜브 다운로더(10번) 전용.
판: 2026-12-22
yt-dlp로 영상/음원을 받아 저장 폴더에 저장합니다.
API 키·요금 없음(yt-dlp는 무료 공개 엔진). 로컬(127.0.0.1)에서만 동작.
- 저장 폴더는 화면의 '폴더 설정'에서 폴더 선택 창으로 바꿀 수 있고, 기억됩니다.
- '받은 목록'은 이 프로그램으로 받은 것만 모읍니다.
- '링크 붙여넣기'는 복사해 둔 주소를 읽어 바로 받습니다.
같은 포트의 이전 도우미는 새로 켤 때 저절로 닫힙니다(마지막 것만 유지).
"""
import json
import os
import shutil
import subprocess
import threading
import time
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
            return self._json(200, {"ok": True, "version": VERSION})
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
    print("끄려면 이 창을 닫으세요.")
    server.serve_forever()
