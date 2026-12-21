"""Offline BS RoFormer SW. One fixed-length stereo block, no files supplied by callers."""
from pathlib import Path
import hashlib
import threading

MODEL = Path(__file__).resolve().parents[2] / 'AI data' / 'sooho-stems' / 'bs_roformer_sw_6stem.onnx'
SHA = '718c3304a4a051bc8b1adfa776ce0aeab54165e207d0a5f5890d683c16188e5e'
N = 131072
LOCK = threading.Lock()
_session = None
_timer = None


def unload():
    global _session
    with LOCK:
        if _timer is threading.current_thread():
            _session = None


def separate(raw):
    global _session, _timer
    import numpy as np
    import onnxruntime as ort
    x = np.frombuffer(raw, dtype='<f4').reshape(1, 2, N)
    if not np.isfinite(x).all() or np.abs(x).max() > 16:
        raise ValueError('음원 신호 범위 오류')
    if _session is None:
        with MODEL.open('rb') as file:
            if hashlib.file_digest(file, 'sha256').hexdigest() != SHA:
                raise ValueError('PC 분리 모델 파일 확인 실패')
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 4
        opts.inter_op_num_threads = 1
        opts.enable_cpu_mem_arena = False
        _session = ort.InferenceSession(str(MODEL), opts, providers=['CPUExecutionProvider'])
    if _timer:
        _timer.cancel()
    _timer = threading.Timer(150, unload)
    _timer.daemon = True
    _timer.start()
    y = _session.run(['stems'], {'audio': x})[0]
    if y.shape != (1, 6, 2, N) or not np.isfinite(y).all():
        raise ValueError('음원 분리 결과 오류')
    return y.astype('<f4', copy=False).tobytes()


def handle(h):
    if h.headers.get('Content-Type') != 'application/octet-stream' or h.headers.get('X-Sooho-Drum') != 'guitar-v1':
        return h.reply(403, {})
    if h.headers.get('Content-Length') != str(N * 8):
        return h.reply(400, {'error': '음원 조각 크기 오류'})
    if not LOCK.acquire(False):
        return h.reply(409, {'error': 'PC가 다른 음원을 분리하고 있습니다. 잠시 후 다시 시도하세요.'})
    try:
        h.connection.settimeout(15)
        data = separate(h.rfile.read(N * 8))
    except FileNotFoundError:
        return h.reply(503, {'error': 'PC에 BS RoFormer SW 모델이 필요합니다.'})
    except Exception:
        return h.reply(503, {'error': 'PC의 분리 모델과 ONNX Runtime을 확인하세요.'})
    finally:
        LOCK.release()
    h.send_response(200)
    h.send_header('Access-Control-Allow-Origin', h.headers['Origin'])
    h.send_header('Cache-Control', 'no-store')
    h.send_header('Content-Type', 'application/octet-stream')
    h.send_header('Content-Length', str(len(data)))
    h.end_headers()
    h.wfile.write(data)
