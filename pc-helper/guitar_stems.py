"""PC 음원 분리: BS RoFormer SW를 모델이 배운 길이(13.35초)로 돌린다. 음원은 이 PC 밖으로 나가지 않는다."""
from pathlib import Path
import hashlib
import importlib.util
import os
import subprocess
import sys
import threading
import urllib.request

HERE = Path(__file__).resolve().parent
# D:/AI/AI helper 에서도 저장소의 pc-helper 에서도 같은 D:/AI/AI data 를 쓴다
FOLDER = next((p for p in HERE.parents if (p / 'AI data').is_dir()), HERE.parent) / 'AI data' / 'sooho-stems'
MODEL = FOLDER / 'BS-Rofo-SW-Fixed.ckpt'
URL = 'https://huggingface.co/enerjazzer/BS-ROFO-SW-Fixed/resolve/main/BS-Rofo-SW-Fixed.ckpt'
SHA = '24e7d35ee9c64415673d3fd33e06a67cac2c103c5df6267ba1576459c775916e'
SIZE = 699412152
N = 588800
LOCK = threading.Lock()
PREPARE = threading.Lock()
_model = None
_timer = None
_worker = None
_note = ''
_error = ''


def fetch(url=URL, size=SIZE, sha=SHA, target=None):
    """이어받기 없이 임시 파일로 받고, 지문이 맞을 때만 모델 자리에 놓는다."""
    global _note
    target = target or MODEL
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_suffix('.part')
    digest, done = hashlib.sha256(), 0
    try:
        with urllib.request.urlopen(url, timeout=60) as src, part.open('wb') as out:
            while data := src.read(1 << 20):
                done += len(data)
                if done > size:
                    raise ValueError('모델 파일 크기가 다릅니다.')
                out.write(data)
                digest.update(data)
                _note = f'처음 한 번만 받는 중 · 분리 모델 {done * 100 // size}% (약 {size // 1000000}MB)'
        if done != size or digest.hexdigest() != sha:
            raise ValueError('받은 모델 파일이 온전하지 않습니다. 다시 눌러 주세요.')
        part.replace(target)
    finally:
        part.unlink(missing_ok=True)


def prepare():
    global _note, _error
    try:
        if importlib.util.find_spec('torch') is None:
            _note = '처음 한 번만 설치하는 중 · PyTorch'
            subprocess.run([sys.executable, '-m', 'pip', 'install', 'numpy', 'torch', '--index-url',
                            'https://download.pytorch.org/whl/cpu', '--extra-index-url', 'https://pypi.org/simple'],
                           check=True, stdin=subprocess.DEVNULL)
            importlib.invalidate_caches()
        if not MODEL.exists():
            fetch()
    except subprocess.CalledProcessError:
        _error = 'PyTorch를 설치하지 못했습니다. PC 도우미 창의 글을 확인하세요.'
    except ValueError as e:
        _error = str(e)
    except OSError:
        _error = '분리 모델을 받지 못했습니다. 인터넷 연결과 D 드라이브 빈 공간을 확인하세요.'
    finally:
        _note = ''


def waiting():
    """준비가 끝났으면 None, 아니면 (상태, 답). 받는 일은 하나만 돈다."""
    global _worker, _error
    with PREPARE:
        if _worker and _worker.is_alive():
            return 202, {'wait': _note or '분리 엔진 준비 중'}
        if _error:
            message, _error = _error, ''
            return 503, {'error': message}
        if importlib.util.find_spec('torch') is not None and MODEL.exists():
            return None
        _worker = threading.Thread(target=prepare, daemon=True)
        _worker.start()
        return 202, {'wait': '분리 엔진 준비 중'}


def unload():
    global _model
    with LOCK:
        if _timer is threading.current_thread():
            _model = None


def separate(raw):
    global _model, _timer
    import numpy as np
    import torch
    import roformer_sw
    x = np.frombuffer(raw, dtype='<f4').reshape(2, N).copy()
    if not np.isfinite(x).all() or np.abs(x).max() > 16:
        raise ValueError('음원 신호 범위 오류')
    if _timer:
        _timer.cancel()
    if _model is None:
        with MODEL.open('rb') as file:
            if hashlib.file_digest(file, 'sha256').hexdigest() != SHA:
                raise ValueError('PC 분리 모델 파일 확인 실패')
        torch.set_num_threads(max(1, (os.cpu_count() or 2) // 2))
        _model = roformer_sw.load(MODEL)
    try:
        y = roformer_sw.separate(_model, x)
    finally:
        _timer = threading.Timer(150, unload)
        _timer.daemon = True
        _timer.start()
    if y.shape != (6, 2, N) or not np.isfinite(y).all():
        raise ValueError('음원 분리 결과 오류')
    return y.astype('<f4', copy=False).tobytes()


def handle(h):
    if h.headers.get('Content-Type') != 'application/octet-stream' or h.headers.get('X-Sooho-Drum') != 'guitar-v2':
        h.close_connection = True
        return h.reply(403, {'error': '뷰어를 새로고침해 주세요.'})
    if h.headers.get('Content-Length') != str(N * 8):
        return h.reply(400, {'error': '음원 조각 크기 오류'})
    h.connection.settimeout(30)
    raw = h.rfile.read(N * 8)
    if len(raw) != N * 8:
        return h.reply(400, {'error': '음원 조각 크기 오류'})
    wait = waiting()
    if wait and wait[0] == 202:
        worker = _worker
        worker.join(timeout=540)
        if worker.is_alive():
            return h.reply(503, {'error': '엔진 준비 시간이 초과되었습니다.'})
        if _error or not MODEL.exists() or importlib.util.find_spec('torch') is None:
            return h.reply(503, {'error': _error or '엔진 준비 실패'})
    elif wait:
        return h.reply(*wait)
    if not LOCK.acquire(False):
        return h.reply(409, {'error': 'PC가 다른 음원을 분리하고 있습니다. 잠시 후 다시 시도하세요.'})
    try:
        data = separate(raw)
    except MemoryError:
        return h.reply(503, {'error': 'PC 메모리가 부족합니다. 다른 프로그램을 닫고 다시 시도하세요.'})
    except ValueError as e:
        return h.reply(503, {'error': str(e)[:120]})
    except Exception as e:
        print('음원 분리 오류', type(e).__name__, str(e)[:300], flush=True)
        return h.reply(503, {'error': '음원을 분리하지 못했습니다. PC 도우미 창의 글을 확인하세요.'})
    finally:
        LOCK.release()
    h.send_response(200)
    h.send_header('Access-Control-Allow-Origin', h.headers['Origin'])
    h.send_header('Cache-Control', 'no-store')
    h.send_header('Content-Type', 'application/octet-stream')
    h.send_header('Content-Length', str(len(data)))
    h.end_headers()
    h.wfile.write(data)
