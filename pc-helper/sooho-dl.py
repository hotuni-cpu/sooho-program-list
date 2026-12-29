"""수호 다운로드 도우미 — 유튜브 다운로더(10번) 전용.
판: 2026-12-22
yt-dlp로 영상/음원을 받아 저장 폴더에 저장합니다.
API 키·요금 없음(yt-dlp는 무료 공개 엔진). 로컬(127.0.0.1)에서만 동작.
- 저장 폴더는 화면의 '폴더 설정'에서 폴더 선택 창으로 바꿀 수 있고, 기억됩니다.
- '받은 목록'은 이 프로그램으로 받은 것만 모읍니다.
- '링크 붙여넣기'는 복사해 둔 주소를 읽어 바로 받습니다.
이미 켜진 도우미는 그대로 둡니다.
"""
import re
from urllib.parse import quote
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
VERSION = "2026-12-23"


JOBS = {}
FINISH = {}
# Opaque job ids only. Do not accept paths or search the download history.
SCORE4_FILES = {}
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


HISTORY_LOCK = threading.RLock()
TRASH_TOKENS = {}


def history_target(entry):
    # No client path. Only a regular file in the recorded local download folder.
    name = entry.get("name")
    if not isinstance(name, str) or any(ch in name for ch in "/\\:*?<>|\0") or not name:
        return None
    if Path(name).suffix.lower() not in (".mp4", ".mp3", ".m4a", ".webm", ".mkv"):
        return None
    try:
        root = Path(entry.get("folder") or DEFAULT_DIR).resolve(strict=True)
        path = root / name
        if not path.is_file() or path.is_symlink() or path.resolve(strict=True) != path:
            return None
        st = path.stat()
        if st.st_size != entry.get("size") or st.st_nlink != 1:
            return None
        identity = [st.st_dev, st.st_ino, st.st_mtime_ns, st.st_size]
        if "identity" in entry:
            if entry["identity"] != identity:
                return None
        elif st.st_mtime > entry.get("mtime", 0) + 1 or not __import__("re").search(r"\[[\w-]{11}\]\.", name):
            return None
        return path, identity
    except (ValueError, TypeError, OSError):
        return None


def public_history(allow_delete):
    with HISTORY_LOCK:
        result = []
        for entry in load_history()[:200]:
            item = {k: entry[k] for k in ("name","size","mtime","ext","kind","rate") if k in entry}
            target = history_target(entry) if allow_delete else None
            if target:
                identity = (entry["name"], entry["mtime"], *target[1])
                item["deleteKey"] = TRASH_TOKENS.setdefault(identity, uuid.uuid4().hex)
            result.append(item)
        return result


def recycle_file(path):
    import ctypes
    from ctypes import wintypes as wt
    class Operation(ctypes.Structure):
        _fields_ = [("hwnd", wt.HWND), ("wFunc", wt.UINT), ("pFrom", wt.LPCWSTR),
                    ("pTo", wt.LPCWSTR), ("fFlags", wt.WORD), ("aborted", wt.BOOL),
                    ("mappings", wt.LPVOID), ("progress", wt.LPCWSTR)]
    if ctypes.windll.kernel32.GetDriveTypeW(str(path.anchor)) != 3:
        raise OSError("local drive required")
    op = Operation()
    op.wFunc = 3  # FO_DELETE
    op.pFrom = str(path) + "\0"
    op.fFlags = 0x40 | 0x10 | 0x04 | 0x400  # allow undo, no confirmation, silent, no error UI
    if ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op)) or op.aborted or path.exists():
        raise OSError("recycle failed")


def trash_download(token):
    if not isinstance(token, str) or len(token) != 32:
        return False
    with HISTORY_LOCK:
        identity = next((k for k, v in TRASH_TOKENS.items() if v == token), None)
        if not identity:
            return False
        items = load_history()
        for item in items:
            if (item.get("name"),item.get("mtime")) != identity[:2]:
                continue
            target = history_target(item)
            if not target or tuple(target[1]) != identity[2:]:
                return False
            recycle_file(target[0])
            TRASH_TOKENS.pop(identity,None)
            items.remove(item)
            HISTORY_FILE.write_text(json.dumps(items,ensure_ascii=False),encoding="utf-8")
            return True
        return False


def add_history(entry):
    with HISTORY_LOCK:
        _add_history(entry)


def _add_history(entry):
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


MP3_RATES = ("128K", "192K", "256K", "320K")


def build_args(exe, url, kind, quality, folder=None):
    folder = folder or SAVE_DIR
    out = str(folder / "%(title).150B [%(id)s].%(ext)s")
    bitrate = quality if kind == "audio" and quality in MP3_RATES else "0"
    if bitrate != "0":
        out = str(folder / ("%(title).150B [%(id)s] " + bitrate + ".%(ext)s"))
    args = [exe, "--no-playlist", "--restrict-filenames",
            "--print", "after_move:filepath", "--no-simulate",
            "-o", out]
    ff = ffmpeg_dir()
    if ff:
        args += ["--ffmpeg-location", ff]
    if kind == "audio":
        return args + ["-x", "--audio-format", "mp3", "--audio-quality", bitrate, url]
    if quality in ("1080", "720", "480"):
        fmt = "bv*[height<=%s]+ba/b[height<=%s]/b" % (quality, quality)
    else:
        fmt = "bv*+ba/b"
    return args + ["-f", fmt, "--merge-output-format", "mp4", url]


VIDEO_LOCKS = [threading.Lock() for _ in range(64)]

def run_job(job_id, url, kind, quality, score4=False, player=False, reuse=False):
    if reuse and score4 and kind == 'video' and re.fullmatch(r'https://youtu\.be/[A-Za-z0-9_-]{11}',url):
        token = '[' + url[-11:] + ']'
        with VIDEO_LOCKS[hash(token) % len(VIDEO_LOCKS)]:
            try:
                with HISTORY_LOCK:
                    records = load_history()
                for entry in records:
                    if not isinstance(entry,dict) or entry.get('kind')!='video' or not entry.get('identity'):
                        continue
                    if not Path(str(entry.get('name'))).stem.endswith(token):
                        continue
                    match = history_target(entry)
                    if not match:
                        continue
                    path, identity = match
                    if not identity[-1] or path.suffix.lower() not in ('.mp4','.webm','.mkv'):
                        continue
                    with LOCK:
                        SCORE4_FILES[job_id]=(path,tuple(identity),time.monotonic())
                        JOBS[job_id].update(state='done',file=path.name,reused=True,elapsed=0)
                    return
                if SAVE_DIR.exists() and any(p.stem.endswith(token) and p.suffix.lower() in ('.mp4','.webm','.mkv') for p in SAVE_DIR.iterdir()):
                    raise ValueError('같은 영상이 있지만 저장 기록과 일치하지 않습니다. 파일 선택으로 기존 영상을 열어 주세요.')
            except Exception as exc:
                with LOCK:
                    JOBS[job_id].update(state='error',error=str(exc)[:200])
                return
            return download_job(job_id,url,kind,quality,score4,player)
    return download_job(job_id,url,kind,quality,score4,player)

def download_job(job_id, url, kind, quality, score4, player):
    started = time.monotonic()
    target = Path("D:/다운로드") if player else SAVE_DIR
    try:
        target.mkdir(parents=True, exist_ok=True)
        exe = yt_dlp_path()

        proc = subprocess.run(build_args(exe, url, kind, quality, target),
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
        if not saved or saved.parent.resolve() != target.resolve() or saved.is_symlink():
            raise RuntimeError("저장된 파일을 확인하지 못했습니다.")
        if saved:
            st = saved.stat()
            add_history({"folder": str(target.resolve()), "identity":[st.st_dev,st.st_ino,st.st_mtime_ns,st.st_size], "name": saved.name, "kind": kind, "rate": quality if kind == "audio" and quality in MP3_RATES else "",
                         "ext": saved.suffix.lower().lstrip("."),
                         "size": saved.stat().st_size, "mtime": time.time()})
        with LOCK:
            if (player and saved.suffix.lower()=='.mp3') or score4 and kind == 'video' and saved.suffix.lower() in ('.mp4','.webm','.mkv','.mov','.m4v'):
                SCORE4_FILES[job_id]=(saved.resolve(),(st.st_dev,st.st_ino,st.st_mtime_ns,st.st_size),time.monotonic())
                for old in list(SCORE4_FILES):
                    if time.monotonic()-SCORE4_FILES[old][2]>3600:
                        del SCORE4_FILES[old]
            JOBS[job_id].update(state="done", elapsed=time.monotonic() - started,
                                file=(saved.name if saved else "저장 완료"))
    except Exception as exc:
        with LOCK:
            JOBS[job_id].update(state="error", error=str(exc)[:200])


class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "https://hotuni-cpu.github.io")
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
                done = FINISH.get(job_id)
            if done and parse_qs(parts.query).get('finish') == ['1']:
                done.wait(900)
            with LOCK:
                job = JOBS.get(job_id)
                snapshot = dict(job) if job else None
            return self._json(200 if snapshot else 404, snapshot or {"state": "error", "error": "없는 작업"})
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
            trusted = self.headers.get("Origin") == "https://hotuni-cpu.github.io"
            return self._json(200, {"items": public_history(trusted)})
        if parts.path == "/ping":
            return self._json(200, {"ok": True, "version": VERSION, "viewerMP3": True, "mp3Rates": MP3_RATES})
        self._json(404, {"error": "not found"})

    def capture7(self, data):
        if (self.headers.get("Origin") != "https://hotuni-cpu.github.io" or
                self.headers.get("Host") != f"127.0.0.1:{PORT}" or
                self.headers.get_content_type() != "application/json"):
            return self._json(403, {"error": "허용되지 않은 요청입니다."})
        video = data.get("video") if isinstance(data, dict) else None
        if not isinstance(video, str) or not re.fullmatch(r"[A-Za-z0-9_-]{11}", video):
            return self._json(400, {"error": "영상 주소를 확인해 주세요."})
        with HISTORY_LOCK:
            entries = load_history()[:200]
        for entry in entries:
            if (entry.get("kind") != "video" or not entry.get("identity") or
                    not entry.get("name", "").endswith((f"[{video}].mp4", f"[{video}].webm"))):
                continue
            target = history_target(entry)
            if not target:
                continue
            path, identity = target
            try:
                stream = path.open("rb")
            except OSError:
                continue
            with stream:
                st = os.fstat(stream.fileno())
                if [st.st_dev, st.st_ino, st.st_mtime_ns, st.st_size] != identity:
                    continue
                self.send_response(200)
                self._cors()
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Type", "video/" + path.suffix[1:])
                self.send_header("Content-Length", str(st.st_size))
                self.send_header("Access-Control-Expose-Headers", "X-Sooho-Name")
                self.send_header("X-Sooho-Name", quote(path.name))
                self.end_headers()
                try:
                    shutil.copyfileobj(stream, self.wfile, 256 * 1024)
                except ConnectionError:
                    pass
                return
        return self._json(404, {"missing7": True})

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            length = int(self.headers.get("Content-Length") or 0)
            data = json.loads(self.rfile.read(length).decode("utf-8")) if length else {}
        except Exception:
            return self._json(400, {"error": "요청을 읽지 못했어요."})

        if path == "/capture7":
            return self.capture7(data)
        if path in ("/score4-source","/viewer-mp3"):
            if (self.headers.get("Origin")!="https://hotuni-cpu.github.io" or
                    self.headers.get("Host")!="127.0.0.1:47322" or
                    self.headers.get_content_type()!="application/json" or not isinstance(data,dict)):
                return self._json(403,{"error":"허용되지 않은 요청입니다."})
            with LOCK:
                source=SCORE4_FILES.get(str(data.get('job','')))
            if not source or time.monotonic()-source[2]>3600:
                return self._json(404,{"error":"저장한 영상 파일을 직접 선택해 주세요."})
            file,identity,_=source
            if (path == "/viewer-mp3") != (file.suffix.lower()==".mp3"):
                return self._json(404,{"error":"파일 형식이 다릅니다."})
            try:
                stream=file.open('rb')
            except OSError:
                return self._json(404,{"error":"저장한 영상을 찾지 못했습니다."})
            with stream:
                st=os.fstat(stream.fileno())
                if file.is_symlink() or file.resolve()!=file or (st.st_dev,st.st_ino,st.st_mtime_ns,st.st_size)!=identity:
                    return self._json(409,{"error":"저장 후 파일이 변경되었습니다."})
                self.send_response(200)
                self._cors()
                self.send_header('Content-Type',{'.mp3':'audio/mpeg','.webm':'video/webm','.mkv':'video/x-matroska','.mov':'video/quicktime'}.get(file.suffix.lower(),'video/mp4'))
                self.send_header('Content-Length',str(st.st_size))
                self.send_header('Cache-Control','no-store')
                self.end_headers()
                try:
                    shutil.copyfileobj(stream,self.wfile,262144)
                except ConnectionError:
                    pass
                return
        if path == "/trash11":
            if (self.headers.get("Origin") != "https://hotuni-cpu.github.io" or
                    self.headers.get("Host") != "127.0.0.1:47322" or
                    self.headers.get_content_type() != "application/json" or not isinstance(data, dict)):
                return self._json(403, {"error":"허용되지 않은 요청입니다."})
            try:
                if trash_download(data.get("deleteKey")):
                    return self._json(200, {"ok": True})
            except OSError:
                return self._json(409, {"error":"파일을 처리하지 못했습니다. 저장 폴더를 확인하세요."})
            return self._json(409, {"error":"파일이 바뀌었거나 없습니다. 새로고침해 주세요."})
        if path == "/folder":
            new = str(data.get("path", "")).strip()
            if not new:
                return self._json(400, {"error": "폴더 경로가 비었어요."})
            try:
                return self._json(200, {"path": str(set_save_dir(new))})
            except Exception as exc:
                return self._json(400, {"error": "폴더를 만들지 못했어요 · " + str(exc)[:100]})

        if path == "/dl":
            player = data.get("source")==1
            if player and (self.headers.get("Origin")!="https://hotuni-cpu.github.io" or
                    self.headers.get("Host")!="127.0.0.1:47322" or self.headers.get_content_type()!="application/json" or
                    data.get("kind")!="audio" or not re.fullmatch(r"https://youtu\.be/[\w-]{11}",str(data.get("url","")),re.ASCII)):
                return self._json(403,{"error":"음원 링크를 확인해 주세요."})
            url = str(data.get("url", "")).strip()
            kind = "audio" if data.get("kind") == "audio" else "video"
            quality = str(data.get("quality", "1080"))
            if not (url.startswith("http://") or url.startswith("https://")):
                return self._json(400, {"error": "올바른 주소가 아니에요."})
            job_id = uuid.uuid4().hex
            with LOCK:
                JOBS[job_id] = {"state": "running", "started": time.time()}
            reuse = (self.headers.get("Origin")=="https://hotuni-cpu.github.io" and
                     self.headers.get("Host")=="127.0.0.1:47322" and self.headers.get_content_type()=="application/json")
            with LOCK:
                done = FINISH[job_id] = threading.Event()
            def run_and_notify():
                try:
                    run_job(job_id, url, kind, quality, data.get("source")==4, player, reuse)
                finally:
                    with LOCK:
                        if JOBS[job_id]['state']=='running':
                            JOBS[job_id].update(state='error',error='다운로드 중단')
                        FINISH.pop(job_id, None)
                    done.set()
            threading.Thread(target=run_and_notify,daemon=True).start()
            return self._json(200, {"id": job_id})

        self._json(404, {"error": "not found"})

    def log_message(self, *a):
        pass


if __name__ == "__main__":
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
    # Block in the OS until a local request arrives, without periodic wakeups.
    while True:
        server.handle_request()
