import io,sys,tempfile,json,subprocess
from pathlib import Path
sys.path.insert(0,str(Path('pc-helper').resolve()))
import score4 as s

def agent(ai,work,src):
    assert set(s.VideoJob(work,src).outputs)==expected
    body=dict(title='test',part='베이스',bpm=120,artist='',tuning=[43,38,33,28],bars=[[4,4,[1,0,[1,0,0]]]])
    gp=subprocess.check_output(['node','pc-helper/pdf-gp.cjs'],input=json.dumps(body).encode())
    (work/'베이스.gp').write_bytes(gp)
    (work/'베이스.pdf').write_bytes(b'%PDF-test\n%%EOF')

for fmt in ('pdf','gp','both'):
    expected={'gp','pdf'} if fmt=='both' else {fmt}
    with tempfile.TemporaryDirectory() as folder:
        key=s.start(io.BytesIO(b'video'),5,['astra'],'.mp4',Path(folder)/'AI',agent,'sample',output=fmt)['id']
        s.JOBS[key][1]['astra'].result(timeout=12)
        data=s.result(key,'astra')
        assert {p.suffix[1:] for p in Path(data['folder']).iterdir()}==expected
        print(fmt,'PASS')
