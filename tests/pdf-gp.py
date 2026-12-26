"""Local fixture only. No account, API, or user files. Run with python tests/pdf-gp.py."""
import base64,io,json,sys,tempfile,subprocess,zipfile
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'pc-helper'))
import pdf_gp as p
import runpy
from unittest.mock import patch
def test():
    f=io.BytesIO()
    Image.new('RGB',(240,360),'white').save(f,'PDF')
    part='일렉기타 1'
    body={'pdf':base64.b64encode(f.getvalue()).decode(),'part':part}
    args={'title':'테스트','bpm':120,'artist':'','tuning':[64,59,55,50,45,40],'bars':[[4,4,[1,0,[1,7,0]]],[4,4,[1,0]]]}
    def ask(job):
        assert job.path.read_bytes()==f.getvalue()
        assert job.invoke('open_pdf',{'page':1})['type']=='image'
        job.invoke('save_gp',args)
    with tempfile.TemporaryDirectory() as d:
        try:
            p.run_pdf(body,d,lambda job:'1.1.1')
        except ValueError as e:
            assert 'GP' in str(e)
        else:
            raise AssertionError('text accepted')
        r=p.run_pdf(body,d,ask)
        data=base64.b64decode(r['gp'])
        assert r['filename']=='테스트.gp'
        assert 'Content/score.gpif' in zipfile.ZipFile(io.BytesIO(data)).namelist()
        subprocess.run([p.node_path(),'tests/pdf-gp.cjs',str(Path(d)/r['filename'])],check=True)
    with tempfile.TemporaryDirectory() as d:
        def duet(job):
            job.invoke('open_pdf',{'page':1})
            job.invoke('save_gp',dict(args,tuning=[],bars=[[4,4,[1,0,64,{'lyric':'test'}]]]))
            bass=dict(args,tuning=[43,38,33,28],bars=[[4,4,[1,0,[1,3,0]]]])
            try:job.invoke('save_gp',dict(bass,bpm=90))
            except p.Fix:pass
            else:raise AssertionError('mismatched tempos')
            job.invoke('save_gp',bass)
        pair=p.run_pdf(dict(body,part=p.DUET),d,duet)
        assert [t['part'] for t in pair['parts']]==['보컬','베이스']
        subprocess.run([p.node_path(),'tests/pdf-gp.cjs',str(Path(d)/'보컬.gp'),str(Path(d)/'베이스.gp')],check=True)
    # 잇단음·꾸밈음·주법·고스트가 남고, 길이가 안 맞는 마디는 한 번만 다시 묻는다
    with tempfile.TemporaryDirectory() as d:
        Path(d,'source.pdf').write_bytes(f.getvalue())
        job=p.Job(d,'드럼');job.invoke('open_pdf',{'page':1})
        drum=dict(args,tuning=[],bars=[[4,4,[8,0,[38,0,'g']],[8,0,36,92],[16,0,38,{'grace':True}],[4,0,38],[2,0]],[4,4,[4,0,49]]])
        try:job.invoke('save_gp',drum)
        except p.Fix as e:assert 'measure 2 is 1/4' in str(e),e
        else:raise AssertionError('short measure')
        try:job.invoke('save_gp',dict(drum,bars=[[4,4,[1,0,200]]]))
        except p.Fix as e:assert 'measure 1' in str(e),e
        else:raise AssertionError('bad note')
        assert job.invoke('save_gp',drum)['text']=='Saved 테스트.gp'
        xml=zipfile.ZipFile(Path(d)/'테스트.gp').read('Content/score.gpif').decode()
        assert 'HALF OPEN' in xml and '<GraceNotes>' in xml and '<AntiAccent>' in xml
        assert 'half-open hi-hat 92' in job.prompt
    with tempfile.TemporaryDirectory() as d:
        Path(d,'source.pdf').write_bytes(f.getvalue())
        req=[dict(jsonrpc='2.0',id=i,method='tools/call',params=dict(name=name,arguments=x))
             for i,(name,x) in enumerate([('open_pdf',{'page':1}),('save_gp',args)])]
        proc=subprocess.run([sys.executable,p.__file__,part,d],input=''.join(json.dumps(x)+'\n' for x in req).encode(),capture_output=True,check=True)
        assert all('isError' not in json.loads(line)['result'] for line in proc.stdout.splitlines())
        assert Path(d,'테스트.gp').is_file()
    # Both adapters must ignore the final message and take only the saved binary.
    h=runpy.run_path('pc-helper/astra-review.py')['pdf_review'].__globals__
    class Simulated:
        def __init__(self,cmd,**options):
            self.stdin=io.StringIO()
            self.stdin.close=lambda:None
            self.stdout=self.responses()
        def kill(self):pass
        def wait(self,**kwargs):pass
        def responses(self):
            def reply(i,data):return json.dumps(dict(id=i,result=data))
            model=h['MODELS'][h['AI']]
            if h['AI']=='claude':
                content=json.loads(self.stdin.getvalue())['message']['content']
                assert content[0]['type']=='document' and content[0]['source']['data']==body['pdf']
                yield json.dumps(dict(type='system',subtype='init',model=model,apiKeySource='none'))
                yield json.dumps(dict(type='assistant',message=dict(model=model)))
                yield json.dumps(dict(type='result',subtype='success',result='text only'))
                return
            yield reply(1,{})
            yield reply(2,dict(account=dict(type='chatgpt',planType='plus')))
            yield reply(3,dict(data=[dict(model=model,inputModalities=['image'])]))
            yield reply(4,dict(ordinaryUsageAllowed=True,rateLimits=dict(credits=dict(hasCredits=False,unlimited=False))))
            params=json.loads(self.stdin.getvalue().splitlines()[-1])['params']
            assert Path(params['cwd'],'source.pdf').read_bytes()==f.getvalue()
            assert [x['name'] for x in params['dynamicTools']]==['open_pdf','save_gp']
            yield reply(5,dict(model=model,modelProvider='openai',sandbox={'type':'readOnly'},thread={'id':'thread'}))
            yield reply(6,dict(turn={'id':'turn'}))
            for i,(name,x) in enumerate([('open_pdf',{'page':1}),('save_gp',args)]):
                yield json.dumps(dict(id=10+i,method='item/tool/call',params=dict(threadId='thread',turnId='turn',tool=name,arguments=x)))
                assert json.loads(self.stdin.getvalue().splitlines()[-1])['result']['success']
            yield json.dumps(dict(method='turn/completed',params=dict(threadId='thread',turn=dict(id='turn',status='completed'))))
    real=subprocess.Popen
    def start(cmd,*a,**kw):
        return Simulated(cmd,**kw) if cmd[0]=='mock' else real(cmd,*a,**kw)
    with tempfile.TemporaryDirectory() as cache,patch.dict(h,KEEP=cache,EXE='mock',claude_login=lambda:'mock'),patch.object(subprocess,'Popen',start):
        h['AI']='astra'
        assert h['pdf_review'](body)['filename']=='테스트.gp'
        assert next(Path(cache).rglob('테스트.gp')).read_bytes()[:4]==b'PK\x03\x04'
        h['AI']='claude'
        try:h['pdf_review'](body)
        except ValueError as e:assert 'GP' in str(e)
        else:raise AssertionError('Claude text accepted')
    print('PASS PDF reader, GP writer, stdio tools')
if __name__=='__main__':
    test()
