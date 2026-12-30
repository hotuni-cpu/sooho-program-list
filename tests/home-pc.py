# tests/home-pc.cjs 가 켜는 PC 도우미. AI 부르는 곳만 가짜다.
import sys,os,time,json,importlib.util,threading
os.environ['LOCALAPPDATA']=sys.argv[2]+'/appdata'
sys.path.insert(0,sys.argv[1]);
spec=importlib.util.spec_from_file_location('h',sys.argv[1]+'/astra-review.py');h=importlib.util.module_from_spec(spec);spec.loader.exec_module(h)
h.HOME='http://127.0.0.1:8798/home-pc/'   # 시험이 끊었다 이을 수 있는 길
def choose(w): h.AI=w if w in h.MODELS else 'astra'
h.choose=choose
def review(body,*a,**k):
    time.sleep(float(body.get('sleep',1))); 
    if body.get('bad'): raise ValueError('일부러 실패')
    return {'ok':True,'pages':['ok'],'ai':h.AI,'n':len(json.dumps(body))}
h.review=review
from http.server import ThreadingHTTPServer
ThreadingHTTPServer.allow_reuse_address=True
threading.Thread(target=ThreadingHTTPServer((h.HOST,h.PORT),h.Handler).serve_forever,daemon=True).start()   # /ready 와 /log 도 진짜로 답한다
h.home_start(); print('ID',h.HOME_ID,flush=True)
for line in sys.stdin:
    if line.strip()=='cpu': print('CPU',time.process_time(),flush=True)
    if line.strip()=='wake': h.wake()   # Windows 가 네트워크가 바뀌었다고 알린 것
