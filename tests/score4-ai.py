"""Offline — two agents, one upload, independent results, immutable stored copies."""
import io,sys,threading,tempfile,json,subprocess,zipfile,base64
from pathlib import Path
sys.path.insert(0,str(Path('pc-helper').resolve()))
import score4 as s
barrier=threading.Barrier(2)
def agent(ai,work,src):
    assert src.read_bytes()==b'video'
    barrier.wait(timeout=5)
    if ai=='claude':raise ValueError('offline')
    for part in ['일렉기타 1','일렉기타 2','베이스']:
        body=dict(title='test',part=part,bpm=120,artist='',tuning=[43,38,33,28] if part=='베이스' else [64,59,55,50,45,40],bars=[[4,4,[1,0,[1,0,0]]]])
        gp=subprocess.check_output(['node','pc-helper/pdf-gp.cjs'],input=json.dumps(body).encode())
        (work/(part+'.gp')).write_bytes(gp)
        (work/(part+'.pdf')).write_bytes(b'%PDF-test\n%%EOF')
with tempfile.TemporaryDirectory() as folder:
    key=s.start(io.BytesIO(b'video'),5,['astra','claude'],'.mp4',Path(folder)/'AI',agent,'sample')['id']
    s.JOBS[key][1]['astra'].result(timeout=12)
    data=s.result(key,'astra')
    assert len(data['parts'])==3
    assert len(list(Path(data['folder']).iterdir()))==6
    assert not list((Path(folder)/'AI').rglob('*.mp4'))
    assert next((Path(folder)/'원본 동영상').glob('*sample.mp4')).read_bytes()==b'video'
    try:s.result(key,'claude')
    except ValueError as e:assert str(e)=='offline'
    else:raise AssertionError
    (Path(data['folder'])/'베이스.gp').write_bytes(b'invalid')
    try:s.result(key,'astra')
    except ValueError:pass
    else:raise AssertionError
print('PASS concurrent jobs, separate files, validation and archive')

with tempfile.TemporaryDirectory() as folder:
    src=Path(folder)/'source.mp4'
    subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=c=blue:size=96x54:duration=1','-an',str(src)],check=True)
    job=s.VideoJob(folder,src)
    def invoke(mode,code):
        text=job.invoke('analyze_video',dict(mode=mode,code=code))['text']
        assert 'Execution failed' not in text,text[:700]
        return text
    assert 'codec_type' in invoke('info','console.log(new TextDecoder().decode(await raw()))')
    assert '2073600' in invoke('video','console.log((await raw()).length)')
    assert 'OK' in invoke('original','''
        const A=await alpha();
        if(!A.exporter.Gp7Exporter)throw Error('GP');
        const settings=new A.Settings();
        const sc=A.importer.ScoreLoader.loadAlphaTex('0.1.1',settings);
        sc.tracks[0].name='일렉기타 1';
        const bytes=new A.exporter.Gp7Exporter().export(sc,settings);
        await Deno.writeFile('일렉기타 1.gp',bytes);
        await Deno.writeTextFile('일렉기타 1.pdf','%PDF-test\\n%%EOF');
        await Deno.writeTextFile('scratch.json','data');
        for(const op of [()=>Deno.readFile(video),()=>Deno.readFile('../outside'),()=>Deno.writeTextFile(video,'bad'),()=>Deno.env.get('PATH'),()=>new Deno.Command('C:/Windows/System32/whoami.exe').output()]){
          try{await op();throw Error('unsafe')}catch(e){if(e.name!=='NotCapable')throw e;}
        }
        console.log('OK');
    ''')
    s.collect(Path(folder),['일렉기타 1'])
    requests=[dict(id=1,method='tools/list'),dict(id=2,method='tools/call',params=dict(name='analyze_video',
            arguments=dict(code='console.log(await Deno.readTextFile("scratch.json"))',mode='original')))]
    out=subprocess.check_output([sys.executable,'-B','pc-helper/score4.py',folder],
                                input=''.join(json.dumps(r)+'\n' for r in requests).encode())
    listed,called=map(json.loads,out.splitlines())
    assert listed['result']['tools'][0]['name']=='analyze_video'
    assert called['result']['content'][0]['text'].strip()=='data'
    assert 'audio' not in listed['result']['tools'][0]['inputSchema']['properties']['mode']['enum']
print('PASS local agent runtime, raw video, GP library, restricted permissions')

from email.message import Message
import runpy
review=runpy.run_path('pc-helper/astra-review.py')
def test_handler(path,key,body,kind='application/json'):
    h=review['Handler'].__new__(review['Handler'])
    h.connection=type('Connection',(),{'settimeout':lambda *_:None})()
    h.headers=Message()
    h.headers['X-Sooho-Drum']=key
    h.headers['Origin']=review['ORIGIN']
    h.headers['Host']='127.0.0.1:47863'
    h.headers['Content-Type']=kind
    h.headers['Content-Length']=str(len(body))
    h.path='/score4-'+path
    h.rfile=io.BytesIO(body)
    h.reply=lambda status,data:(status,data)
    return h.do_POST()
status,data=test_handler('open','connect',b'{}')
assert status==200 and data['key']==s.KEY
assert test_handler('result','bad',b'{}')[0]==403
assert test_handler('result',s.KEY,b'{"id":"unknown","ai":"astra"}')[0]==400
assert test_handler('run',s.KEY+':unapproved:mp4:test',b'fake','application/octet-stream')[0]==400
print('PASS local helper and unsupported model rejection')

with tempfile.TemporaryDirectory() as folder:
    tmp=Path(folder)
    release=threading.Event()
    def partial(ai,work,src):
        (work/'베이스.pdf').write_bytes(b'%PDF-test\n%%EOF')
        release.wait(8)
    k=s.start(io.BytesIO(b'synthetic'),9,['astra'],'.mp4',tmp/'AI',partial)['id']
    try:
        for _ in range(40):
            result=s.result(k,'astra')
            if result.get('parts'):break
            s.time.sleep(.1)
        assert result['pending'] and result['parts'][0]['part']=='베이스'
        assert s.result(k,'astra',1)=={'wait':True}
    finally:
        release.set()
        s.JOBS[k][1]['astra'].result(timeout=4)
    assert not s.result(k,'astra',1)['pending']
print('PASS first PDF visible before completion')
