import json, time, re, subprocess, urllib.request as u
from pathlib import Path
base='http://127.0.0.1:8099'
for i in range(45):
    try:
        with u.urlopen(base+'/healthz', timeout=4) as r:
            if r.status==200: break
    except OSError:
        time.sleep(1)
else:
    raise RuntimeError('11 health check failed')
print('11 health OK')
with u.urlopen(base+'/',timeout=5) as r:
    cookie=r.headers['Set-Cookie'].split(';')[0]
    csrf=re.search("let token='([^']+)'",r.read().decode())[1]
headers={'Cookie':cookie,'X-Sooho-11':csrf,'Content-Type':'application/json'}
def api(action,**kwargs):
    req=u.Request(base+'/api',json.dumps(dict(action=action,**kwargs)).encode(),headers)
    with u.urlopen(req,timeout=15) as r:return json.load(r)
media='https://www.youtube.com/watch?v=jNQXAC9IVRw'
for kind in ['mp4','mp3','m4a']:
    key=api('start',kind=kind,url=media,height=480)['created']
    for _ in range(100):
        time.sleep(1)
        job=next(j for j in api('state')['jobs'] if j['id']==key)
        if job['state'] in ('실패','완료','취소'):break
    print('RESULT',kind,job['state'],job['detail'][:150])
    if job['state']!='완료':
        raise SystemExit('Media unavailable; stopping without retries')
    with u.urlopen(u.Request(base+'/file/'+key,headers=headers),timeout=30) as r:
        file=Path('/tmp/check.'+kind)
        file.write_bytes(r.read())
    probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_name,codec_type:format=duration','-of','json',str(file)]))
    tracks={s['codec_type']:s['codec_name'] for s in probe['streams']}
    print('MEDIA',kind,tracks,probe['format']['duration'],file.stat().st_size)
    assert ('video' in tracks)==(kind=='mp4') and tracks['audio']==('mp3' if kind=='mp3' else 'aac')
    assert 17<float(probe['format']['duration'])<21
    subprocess.run(['ffmpeg','-v','error','-xerror','-i',str(file),'-f','null','-'],check=True)
    file.unlink()
    api('remove',id=key)
