# tests/home-pc.cjs 가 켜는 PC 도우미. AI 부르는 곳만 가짜다.
import sys,os,time,json,importlib.util,threading
os.environ['LOCALAPPDATA']=sys.argv[2]+'/appdata'
sys.path.insert(0,sys.argv[1]);
spec=importlib.util.spec_from_file_location('h',sys.argv[1]+'/astra-review.py');h=importlib.util.module_from_spec(spec);spec.loader.exec_module(h)
h.HOME='http://127.0.0.1:8799/home-pc/'
def choose(w): h.AI=w if w in h.MODELS else 'astra'
h.choose=choose
def review(body,*a,**k):
    time.sleep(float(body.get('sleep',1))); 
    if body.get('bad'): raise ValueError('일부러 실패')
    return {'ok':True,'pages':['ok'],'ai':h.AI,'n':len(json.dumps(body))}
h.review=review
h.home_start(); print('ID',h.HOME_ID,flush=True)
for line in sys.stdin:
    if line.strip()=='cpu': print('CPU',time.process_time(),flush=True)
    if line.strip()=='line': h.LINE.set()
