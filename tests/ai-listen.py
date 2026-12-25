"""AI가 녹음을 듣는 싱크 검사 (2026-12-25 14:38 수호). mp3 셋이 파일로 Codex(가짜)에 넘어가는지, 못 듣는 때와 틀린 답을 막는지."""
import base64,importlib.util,json,stat,sys,tempfile
from pathlib import Path
spec=importlib.util.spec_from_file_location('helper',Path(__file__).resolve().parents[1]/'pc-helper'/'astra-review.py')
h=importlib.util.module_from_spec(spec);spec.loader.exec_module(h)
T=Path(tempfile.mkdtemp());C=T/'c.json';S=T/'s.json';exe=T/'codex'
exe.write_text('#!'+sys.executable+'\nimport json,sys,os\nC=json.load(open('+repr(str(C))+'))\nout=lambda o:print(json.dumps(o),flush=True)\n'+'''
for line in sys.stdin:
    m=json.loads(line);k=m['method'];r=lambda v:out({'id':m['id'],'result':v})
    if k=='initialize':r({})
    if k=='account/read':r({'account':{'type':'chatgpt','planType':'pro'}})
    if k=='model/list':r({'data':[{'model':'gpt-6.3-astra','inputModalities':C['can']}]})
    if k=='account/rateLimits/read':r({'ordinaryUsageAllowed':True,'rateLimits':{'credits':{'hasCredits':False,'unlimited':False}}})
    if k=='thread/start':r({'model':'gpt-6.3-astra','modelProvider':'openai','sandbox':{'type':'readOnly'},'thread':{'id':'t'}})
    if k=='turn/start':
        got=[[x['type'],x.get('text') or [x['path'],open(x['path'],'rb').read().hex()],sorted(x)] for x in m['params']['input']]
        json.dump(got,open('''+repr(str(S))+''','w'));r({'turn':{'id':'u'}})
        out({'method':'item/completed','params':{'threadId':'t','turnId':'u','item':{'type':'agentMessage','text':C['say']}}})
        out({'method':'turn/completed','params':{'threadId':'t','turn':{'id':'u','status':'completed'}}})
''');exe.chmod(exe.stat().st_mode|stat.S_IEXEC);h.EXE=str(exe)
def ctl(say='{}',can=('text','image','audio')):C.write_text(json.dumps(dict(say=say,can=can)))
clip=lambda n:base64.b64encode(b'\xff\xfb'+bytes([n])*400).decode()
body=dict(listen=dict(source=clip(1),score=clip(2),both=clip(3)),sections=[[1,.5,8.5,1,4,-3.2,17],[2,8.5,12,5,6,None,0]])
ctl();code,st=h.serve('/status','connect',{'ai':'astra'});assert code==200 and st['listen'] is True
say=json.dumps(dict(shifts=[[2,0],[1,-3]],note='잘 맞습니다.'),ensure_ascii=False)
ctl(say);code,d=h.serve('/sync',st['session'],body);assert code==200 and d['shifts']==[[1,-3],[2,0]] and d['note']=='잘 맞습니다.' and d['model']=='gpt-6.3-astra',d
got=json.loads(S.read_text());assert [g[0] for g in got]==['text']+['text','localAudio']*3
assert [bytes.fromhex(g[1][1])[2] for g in got if g[0]=='localAudio']==[1,2,3] and all(g[2]==['path','type'] for g in got if g[0]=='localAudio')
assert not any(Path(g[1][0]).exists() for g in got if g[0]=='localAudio')   # 들려준 뒤 지운다
for bad in ('{"shifts":[[1,0]]}','{"shifts":[[1,0],[2,999]]}','{"shifts":[[1,0],[1,0]]}','{}'):
    ctl(bad);assert h.serve('/sync',st['session'],body)[0]==400,bad
ctl(say)
for bad in (dict(body,x=1),dict(body,listen=dict(body['listen'],both='AAAA')),dict(body,listen=dict(body['listen'],both=base64.b64encode(b'RIFF'*99).decode())),dict(body,sections=[])):
    assert h.serve('/sync',st['session'],bad)[0]==400
ctl(say,['text','image']);code,s2=h.serve('/status','connect',{'ai':'astra'});assert code==200 and s2['listen'] is False
code,d=h.serve('/sync',st['session'],body);assert code==400 and '업데이트' in d['error']
code,d=h.serve('/sync',st['session'].split(':')[0]+':claude',body);assert code==400 and '아스트라' in d['error']
print('PASS AI 듣기: mp3 셋 전달·지움, 못 듣는 연결·틀린 답 막음')
