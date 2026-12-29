# -*- coding: utf-8 -*-
"""수호 PC 도우미 (2026-12-16 수호: 「도우미 프로그램 만들자」 — ⑤ 클로드 데스크톱 앱 없이 homr·녹음 저장·ffmpeg)

깃허브 버전(https://hotuni-cpu.github.io/sooho-program-list/)의 1번 뷰어가 이 PC 에서
homr(악보 멜로디 읽기)·ffmpeg(녹음)·녹음 파일 저장을 할 수 있게 해 주는 작은 프로그램.
클로드 데스크톱 앱의 desktop 기능(fs · os · childProcess)과 같은 일을 이 PC 안에서만 한다.

지키는 것
  · 이 PC 안(127.0.0.1)에서만 받는다 — 다른 컴퓨터·인터넷에서는 닿지 않는다.
  · 수호의 깃허브 사이트에서 온 요청만 받는다(Origin 확인).
  · 처음 켤 때 만든 열쇠(~/.sooho/helper-token)를 가진 화면만 받는다. 켤 때 뷰어를 열며 열쇠를 넘겨준다.
  · 파이썬 기본 부품만 쓴다(따로 설치할 것 없음).

켜기: 이 파일을 두 번 누르거나  py -3.12 sooho-helper.py
저절로 켜기(12-16 11:20 수호: 「수호 프로그램이 켜지면 자동으로 켜지게」 → 2번 「주소 연결」):
  한 번 켜면 윈도에 sooho-helper: 주소를 등록한다(이 PC 사용자만, 관리자 권한 필요 없음). 깃허브 버전을 열 때 도우미가 꺼져 있으면
  화면이 그 주소를 불러 이 파일을 창 없이(pythonw) 켠다. 파일을 옮기면 옮긴 곳에서 한 번 두 번 눌러 주면 다시 등록된다.
"""
import base64, json, os, secrets, shutil, subprocess, sys, threading, time, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

VERSION = '2026-12-16'
PORT = 47321
VIEWER = 'https://hotuni-cpu.github.io/sooho-program-list/viewer.html'
ORIGINS = ('https://hotuni-cpu.github.io',)
HOME = os.path.expanduser('~')
TOKEN_FILE = os.path.join(HOME, '.sooho', 'helper-token')


def token():
    os.makedirs(os.path.dirname(TOKEN_FILE), exist_ok=True)
    try:
        with open(TOKEN_FILE, encoding='utf-8') as f:
            t = f.read().strip()
            if len(t) >= 32:
                return t
    except OSError:
        pass
    t = secrets.token_urlsafe(32)
    with open(TOKEN_FILE, 'w', encoding='utf-8') as f:
        f.write(t)
    return t


TOKEN = token()


def say(*a):   # 창 없이(pythonw) 켜면 글을 쓸 곳이 없다
    try:
        print(*a)
    except Exception:
        pass


def fix(p):
    """'~/Music/수호 녹음' 처럼 오는 경로를 이 PC 의 경로로"""
    p = str(p or '')
    if p == '~' or p.startswith('~/') or p.startswith('~\\'):
        p = HOME + p[1:]
    return os.path.normpath(p)


def dec(b):
    if not b:
        return ''
    for enc in ('utf-8', 'cp949'):
        try:
            return b.decode(enc)
        except UnicodeDecodeError:
            pass
    return b.decode('utf-8', 'replace')


NOWIN = getattr(subprocess, 'CREATE_NO_WINDOW', 0)   # 명령마다 검은 창이 뜨지 않게


# ---------- 오래 도는 프로그램(녹음 ffmpeg 등) ----------
class Proc:
    def __init__(self, exe, args):
        self.p = subprocess.Popen([exe] + [str(a) for a in args], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE, creationflags=NOWIN)
        self.out, self.err, self.code, self.lock = [], [], None, threading.Lock()
        self.changed = threading.Condition(self.lock)
        self.pumps = []
        self.at = time.time()
        for src, dst in ((self.p.stdout, self.out), (self.p.stderr, self.err)):
            pump = threading.Thread(target=self.pump, args=(src, dst), daemon=True)
            self.pumps.append(pump)
            pump.start()
        threading.Thread(target=self.wait, daemon=True).start()

    def pump(self, src, dst):
        while True:
            b = src.read1(65536) if hasattr(src, 'read1') else src.read(4096)
            if not b:
                break
            with self.lock:
                dst.append(b)
                self.changed.notify_all()

    def wait(self):
        code = self.p.wait()
        for pump in self.pumps:
            pump.join()
        with self.changed:
            self.code = code
            self.changed.notify_all()

    def take(self):
        with self.changed:
            # Only the active child process can wake its output reader.
            self.changed.wait_for(lambda: self.out or self.err or self.code is not None)
            o, e = b''.join(self.out), b''.join(self.err)
            self.out.clear()
            self.err.clear()
            return o, e, self.code


PROCS = {}


def do_fs(op, a):
    p = fix(a.get('path'))
    if op == 'exists':
        return os.path.exists(p)
    if op == 'mkdir':
        os.makedirs(p, exist_ok=True) if a.get('recursive', True) else os.mkdir(p)
        return True
    if op == 'readText':
        with open(p, encoding=a.get('enc') or 'utf-8', errors='replace') as f:
            return f.read()
    if op == 'writeText':
        os.makedirs(os.path.dirname(p) or '.', exist_ok=True)
        data = base64.b64decode(a.get('b64') or '') if a.get('b64') is not None else str(a.get('text') or '').encode('utf-8')
        with open(p, 'wb') as f:
            f.write(data)
        return True
    if op == 'readdir':
        out = []
        for e in os.scandir(p):
            out.append({'name': e.name, 'isFile': e.is_file(), 'isDirectory': e.is_dir()})
        return out
    if op == 'stat':
        s = os.stat(p)
        return {'size': s.st_size, 'mtimeMs': s.st_mtime * 1000, 'isFile': os.path.isfile(p), 'isDirectory': os.path.isdir(p)}
    if op == 'rm':
        if os.path.isdir(p):
            if a.get('recursive'):
                shutil.rmtree(p, ignore_errors=bool(a.get('force')))
            else:
                os.rmdir(p)
        elif os.path.exists(p):
            os.remove(p)
        elif not a.get('force'):
            raise FileNotFoundError(p)
        return True
    if op == 'trash':   # 휴지통으로 (윈도)
        ps = "Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($env:SOOHO_P,'OnlyErrorDialogs','SendToRecycleBin')"
        env = dict(os.environ, SOOHO_P=p)
        subprocess.run(['powershell', '-NoProfile', '-Command', ps], env=env, creationflags=NOWIN, timeout=60)
        return True
    raise ValueError('모르는 일: ' + op)


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def cors(self):
        o = self.headers.get('Origin') or ''
        if o in ORIGINS:
            self.send_header('Access-Control-Allow-Origin', o)
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Sooho-Token')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Private-Network', 'true')   # 크롬: 웹사이트 → 이 PC

    def send(self, code, obj=None, raw=None, ctype='application/json'):
        body = raw if raw is not None else json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.cors()
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def ok(self):
        o = self.headers.get('Origin')
        if o and o not in ORIGINS:
            return False
        return secrets.compare_digest(self.headers.get('X-Sooho-Token') or '', TOKEN)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return self.rfile.read(n) if n else b''

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == '/hello':   # 켜져 있는지만 (열쇠 없이도) — 열쇠가 맞는지도 알려 줌
            return self.send(200, {'ok': True, 'app': 'sooho-helper', 'ver': VERSION, 'paired': self.ok(), 'outputEvents': True})
        if not self.ok():
            return self.send(403, {'error': '열쇠가 맞지 않아요'})
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == '/home':
            return self.send(200, {'home': HOME})
        if u.path == '/read':   # 파일 그대로 받기 (녹음 파일 등)
            try:
                with open(fix(q.get('path')), 'rb') as f:
                    return self.send(200, raw=f.read(), ctype='application/octet-stream')
            except OSError as e:
                return self.send(404, {'error': str(e)})
        if u.path == '/proc':   # 도는 프로그램의 새 출력
            P = PROCS.get(q.get('id'))
            if not P:
                return self.send(404, {'error': '없는 프로그램'})
            o, e, code = P.take()
            done = code is not None and not o and not e
            if done:
                PROCS.pop(q.get('id'), None)
            return self.send(200, {'out': base64.b64encode(o).decode(), 'err': base64.b64encode(e).decode(), 'code': P.code if done else None})
        return self.send(404, {'error': '없는 길'})

    def do_POST(self):
        u = urlparse(self.path)
        if not self.ok():
            return self.send(403, {'error': '열쇠가 맞지 않아요'})
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == '/write':   # 파일 그대로 쓰기
            try:
                p = fix(q.get('path'))
                os.makedirs(os.path.dirname(p) or '.', exist_ok=True)
                with open(p, 'wb') as f:
                    f.write(self.body())
                return self.send(200, {'ok': True})
            except OSError as e:
                return self.send(500, {'error': str(e)})
        try:
            a = json.loads(self.body() or b'{}')
        except ValueError:
            return self.send(400, {'error': '잘못된 글'})
        try:
            if u.path == '/exec':
                try:
                    r = subprocess.run(a.get('cmd') or '', shell=True, capture_output=True, timeout=(a.get('timeout') or 60000) / 1000,
                                       creationflags=NOWIN, cwd=HOME)
                    return self.send(200, {'code': r.returncode, 'stdout': dec(r.stdout), 'stderr': dec(r.stderr)})
                except subprocess.TimeoutExpired as e:
                    return self.send(200, {'code': -1, 'stdout': dec(e.stdout), 'stderr': '시간 초과'})
            if u.path == '/spawn':
                P = Proc(a.get('exe'), a.get('args') or [])
                pid = secrets.token_hex(8)
                PROCS[pid] = P
                return self.send(200, {'id': pid, 'outputEvents': True})
            if u.path == '/stdin':
                P = PROCS.get(a.get('id'))
                if not P:
                    return self.send(404, {'error': '없는 프로그램'})
                P.p.stdin.write(str(a.get('data') or '').encode('utf-8'))
                P.p.stdin.flush()
                return self.send(200, {'ok': True})
            if u.path == '/kill':
                P = PROCS.get(a.get('id'))
                if P and P.code is None:
                    P.p.kill()
                return self.send(200, {'ok': True})
            if u.path == '/fs':
                return self.send(200, {'v': do_fs(a.get('op'), a)})
        except FileNotFoundError as e:
            return self.send(404, {'error': str(e)})
        except Exception as e:   # noqa — 화면에 이유를 넘김
            return self.send(500, {'error': str(e)})
        return self.send(404, {'error': '없는 길'})


def register():
    """sooho-helper: 주소 → 이 파일을 창 없이 켬 (HKCU, 윈도만)"""
    if os.name != 'nt':
        return
    try:
        import winreg
        here = os.path.abspath(__file__)
        exe = sys.executable
        w = os.path.join(os.path.dirname(exe), 'pythonw.exe')
        if os.path.exists(w):
            exe = w
        cmd = '"%s" "%s" --quiet "%%1"' % (exe, here)
        base = r'Software\Classes\sooho-helper'
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, base) as k:
            winreg.SetValueEx(k, '', 0, winreg.REG_SZ, 'URL:Sooho Helper')
            winreg.SetValueEx(k, 'URL Protocol', 0, winreg.REG_SZ, '')
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, base + r'\shell\open\command') as k:
            winreg.SetValueEx(k, '', 0, winreg.REG_SZ, cmd)
    except Exception as e:   # noqa — 등록이 안 돼도 도우미는 돈다
        say('주소 등록 실패:', e)


def main():
    quiet = '--quiet' in sys.argv or any(str(a).startswith('sooho-helper:') for a in sys.argv[1:])   # 주소로 불렸으면 화면이 이미 열려 있음
    register()
    try:
        srv = ThreadingHTTPServer(('127.0.0.1', PORT), H)
    except OSError:
        if not quiet:
            say('도우미가 이미 켜져 있어요.')
            webbrowser.open(VIEWER + '#pchelper=' + TOKEN)
        return
    say('수호 PC 도우미 ' + VERSION + ' 켜짐 (127.0.0.1:' + str(PORT) + ') — 이 창을 닫으면 꺼져요.')
    if not quiet:
        webbrowser.open(VIEWER + '#pchelper=' + TOKEN)   # 뷰어에 열쇠를 넘겨줌(한 번)
    # Block in the OS until a local request arrives, without periodic wakeups.
    while True:
        srv.handle_request()


if __name__ == '__main__':
    main()
