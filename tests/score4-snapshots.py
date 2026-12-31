import sys,io,base64,tempfile,subprocess
from pathlib import Path
sys.path.insert(0,str(Path('pc-helper').resolve()))
import score4 as s
with tempfile.TemporaryDirectory() as d:
    base=Path(d)/'AI'
    raw=subprocess.check_output(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=10','-t','3','-c:v','libx264','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'])
    key=s.start(io.BytesIO(raw),len(raw),['astra'],'.mp4',base,lambda *args:None)['id']
    frames=s.snapshots(base,key)['frames']
    assert len({f['jpeg'] for f in frames})==3
    assert all(base64.b64decode(f['jpeg']).startswith(b'\xff\xd8') for f in frames)
    print('3 snapshots PASS')
