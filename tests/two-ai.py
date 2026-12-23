"""아스트라와 클로드가 같은 물음(글·그림·정성)을 받고, 같은 답이면 같은 결과가 되는지. 두 프로그램 모두 가짜이고 실제 AI·로그인은 쓰지 않는다."""
import base64,importlib.util,io,json,os,stat,sys,tempfile
from pathlib import Path
from PIL import Image
spec=importlib.util.spec_from_file_location('helper',Path(__file__).resolve().parents[1]/'pc-helper'/'astra-review.py')
h=importlib.util.module_from_spec(spec);spec.loader.exec_module(h)
T=Path(tempfile.mkdtemp());CTL=T/'ctl.json';SEEN=T/'seen.json'
def ctl(**k):CTL.write_text(json.dumps(k))
def exe(name,code):
    p=T/name;p.write_text('#!'+sys.executable+'\nimport json,sys,os\nC=json.load(open('+repr(str(CTL))+'))\nout=lambda o:print(json.dumps(o),flush=True)\ndef seen(o):json.dump(o,open('+repr(str(SEEN))+',"w"))\n'+code)
    p.chmod(p.stat().st_mode|stat.S_IEXEC);return str(p)
codex=exe('codex','''
assert 'OPENAI_API_KEY' not in os.environ
dev=''
for line in sys.stdin:
    m=json.loads(line);k=m['method'];r=lambda v:out({'id':m['id'],'result':v})
    if k=='initialize':r({})
    if k=='account/read':r({'account':{'type':'chatgpt','planType':'pro' if C.get('gpt',1) else 'free'}})
    if k=='model/list':r({'data':[{'model':'gpt-6.3-astra','inputModalities':['image']}]})
    if k=='account/rateLimits/read':r({'ordinaryUsageAllowed':True,'rateLimits':{'credits':{'hasCredits':False,'unlimited':False}}})
    if k=='thread/start':
        dev=m['params']['developerInstructions'];r({'model':C.get('gptModel','gpt-6.3-astra'),'modelProvider':'openai','sandbox':{'type':'readOnly'},'thread':{'id':'t'}})
    if k=='turn/start':
        p=m['params'];seen([dev,p['effort'],[x.get('text') or x['url'] for x in p['input']]]);r({'turn':{'id':'u'}})
        out({'method':'item/completed','params':{'threadId':'t','turnId':'u','item':{'type':'agentMessage','text':C['say']}}})
        out({'method':'turn/completed','params':{'threadId':'t','turn':{'id':'u','status':'completed'}}})
''')
claude=exe('claude','''
assert not [k for k in os.environ if k.startswith(('ANTHROPIC_','CLAUDE_CODE_USE_'))]
a=sys.argv[1:]
if a[:2]==['auth','status']:
    out({'loggedIn':C.get('login',True),'authMethod':C.get('method','claude.ai'),'apiProvider':'firstParty','subscriptionType':C.get('plan','max')});sys.exit()
v=lambda n:a[a.index(n)+1]
assert v('--model')=='claude-opus-5-6' and v('--tools')=='' and '--fallback-model' not in a
m=json.loads(sys.stdin.readline())['message']['content']
seen([v('--system-prompt'),v('--effort'),[x.get('text') or 'data:image/jpeg;base64,'+x['source']['data'] for x in m]])
out({'type':'system','subtype':'init','model':'claude-opus-5-6','apiKeySource':C.get('key','none')})
out({'type':'rate_limit_event','rate_limit_info':{'status':'allowed','isUsingOverage':C.get('over',False)}})
out({'type':'assistant','message':{'model':C.get('model','claude-opus-5-6')}})
out({'type':'result','subtype':'success','is_error':C.get('err',False),'result':C['say']})
''')
h.EXE=codex;h.claude_exe=lambda:claude
os.environ.update(ANTHROPIC_API_KEY='x',OPENAI_API_KEY='x',CLAUDE_CODE_USE_BEDROCK='1')
def pic(w=1500,hh=540,c='white'):
    b=io.BytesIO();Image.new('RGB',(w,hh),c).save(b,'JPEG');return 'data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
def status(**k):
    code,d=h.serve('/status','connect',k);return code,d
P=pic();beat=[[4,0,0,[[1,3,'']]]]
whole=lambda part=None,kind='write',**k:('/score-review',dict(whole=kind,meters=[[4,4]]*2,images=[P,P],issues=[],**({'part':part} if part else {}),**k))
cases={
 '기타 제작':(whole(),{'bars':[[1,':4 5.3'],[2,':1 r']]}),
 '베이스 제작':(whole('bass',strings=5),{'bars':[[1,':4 3.4'],[2,':1 r']]}),
 '보컬 제작':(whole('vocal'),{'bars':[[1,':4 c5'],[2,'?']]}),
 '건반 대조':(whole('keys','check'),{'checked':[1,2],'issues':[[2,'rhythm']]}),
 '쪽 통째 드럼':(('/score-review',dict(whole='pages',part='drum',images=[P,P])),{'tempo':81.2,'meters':[[1,4,4]],'systems':[3],'bars':[[1,'1:36+42 5:38g 9:92'],[2,'-'],[3,'?']]}),
 '쪽 통째 기타':(('/score-review',dict(whole='pages',part='guitar',images=[P])),{'tempo':None,'meters':[],'systems':None,'bars':[[1,':4 5.3']]}),
 '박자표':(('/score-review',dict(whole='meter',meters=[[4,4]],images=[P],issues=[])),{'meter':[6,8]}),
 '드럼':(('/review',dict(bars=[{'bar':1,'slots':[[]]*16}],images=[P])),{'bars':[{'bar':1,'sure':True,'edits':[{'slot':1,'ids':[36,49]}]}]}),
 '싱크':(('/sync',dict(rows=[[1,4,20,300,700,8,500]])),{'accept':[1],'cause':'early'}),
 '쪽 검사':(('/score-review',dict(part='베이스',images=[P])),{'pages':['ok']}),
 '곡 정보':(('/song-review',dict(name='가수 - 노래',images=[])),{'title':'노래','artist':'가수','sure':True,'source':'name'}),
 '기타 마디 대조':(('/score-review',dict(part='일렉기타',draft=[beat],images=[P],retry=[0],ids=[1],method=1,feedback=[None],run='r')),{'pages':[{'same':True,'sure':True,'reason':'','beats':[]}]}),
}
for name,((path,body),say) in cases.items():
    got={}
    for ai in ('astra','claude'):
        ctl(say=json.dumps(say) if ai=='astra' else '답입니다.\n```json\n'+json.dumps(say)+'\n```')
        code,s=status(ai=ai);assert code==200 and s['model']==h.MODELS[ai],s
        code,r=h.serve(path,s['session'],body);assert code==200,(name,ai,r)
        assert r.pop('model')==h.MODELS[ai]
        for p in r.get('pages',[]):
            if isinstance(p,dict) and 'reviewedBy' in p:assert p.pop('reviewedBy')==h.MODELS[ai]
        got[ai]=(r,json.loads(SEEN.read_text()))
    assert got['astra'][0]==got['claude'][0],(name,got);assert got['astra'][1]==got['claude'][1],name+' 물음이 다름'
    print('같음 ·',name)
# 자동: 구독 중인 쪽
ctl(say='{}');assert status()[1]['model']==h.MODEL
ctl(say='{}',gpt=0);assert status()[1]['model']=='claude-opus-5-6'
assert status(ai='astra')[0]==400
ctl(say='{}',login=False);assert status()[1]['model']==h.MODEL;assert status(ai='claude')[0]==400
ctl(say='{}',gpt=0,login=False);c,e=status();assert c==400 and '아스트라' in e['error'] and '클로드' in e['error']
# 다른 모델·유료로는 절대 넘어가지 않는다
ask=lambda s:h.serve('/sync',s,cases['싱크'][0][1])
ctl(say='{}');S=status(ai='claude')[1]['session']
say=json.dumps(cases['싱크'][1])
for bad,word in ((dict(model='claude-sonnet-5-6'),'오퍼스 5.6이 아닌'),(dict(over=True),'유료'),(dict(key='ANTHROPIC_API_KEY'),'확인 실패'),(dict(method='api_key'),'API'),(dict(plan='free'),'구독')):
    ctl(say=say,**bad);c,e=ask(S);assert c==400 and word in e['error'],(bad,e)
ctl(say="You've hit your weekly limit",err=True);c,e=ask(S);assert c==400 and '사용량' in e['error'],e
A=status(ai='astra')
ctl(say=say);A=status(ai='astra')[1]['session'];ctl(say=say,gptModel='gpt-6.3-mini');assert ask(A)[0]==400
assert ask('x:claude')[0]==403
print('PASS 두 AI 가 같은 물음·같은 검사·같은 결과, 모델 고정, 유료 전환 막기, 자동 고르기')
