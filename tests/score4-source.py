"""No network or downloader. Exercise exact job / file identity."""
import io, json, runpy, tempfile, types
from pathlib import Path
from email.message import Message
from unittest.mock import patch
m=runpy.run_path('pc-helper/sooho-dl.py')
g=m['run_job'].__globals__
def read(job,origin='https://hotuni-cpu.github.io'):
    h=m['Handler'].__new__(m['Handler'])
    h.path='/score4-source'
    body=json.dumps({'job':job}).encode()
    h.headers=Message()
    for name,v in [('Content-Type','application/json'),('Origin',origin),('Host','127.0.0.1:47322'),('Content-Length',str(len(body)))]:
        h.headers[name]=v
    h.rfile=io.BytesIO(body)
    h.wfile=io.BytesIO()
    h.send_response=lambda code:setattr(h,'status',code)
    h.send_header=lambda *_:None
    h.end_headers=lambda:None
    h.do_POST()
    return h.status,h.wfile.getvalue()
with tempfile.TemporaryDirectory() as tmp:
    f=Path(tmp)/'test.mp4'
    f.write_bytes(b'synthetic')
    result=types.SimpleNamespace(stdout=str(f),returncode=0)
    with patch.dict(g, SAVE_DIR=f.parent,yt_dlp_path=lambda:'test',build_args=lambda *_:[],add_history=lambda _:None),patch('subprocess.run',return_value=result):
        for job,source in [('other',False),('only',True)]:
            g['JOBS'][job]={}
            g['run_job'](job,'','video','',source)
    assert read('other')[0]==404
    assert read(str(f))[0]==404
    assert read('only','https://invalid.example')[0]==403
    assert read('only')==(200,b'synthetic')
    f.write_bytes(b'changed')
    assert read('only')[0]==409
print('PASS only unchanged program 4 download available')
