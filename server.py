"""Single-process, public web edition of downloader 11."""
import urllib.request, urllib.error, http.client
import json, os, queue, re, secrets, shutil, subprocess, tempfile, threading, time
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from flask import Flask, abort, request, send_file, session
from waitress import serve

ROOT = Path(__file__).resolve().parent
HIDE = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
lock = threading.RLock()
jobs, pending = [], queue.Queue()
tools = {k: shutil.which(k) for k in ('yt-dlp','ffmpeg','ffprobe','deno','node')}
required_tools=('ffmpeg','ffprobe') if os.getenv('COBALT11')=='1' else ('yt-dlp','ffmpeg','ffprobe')
storage = tempfile.TemporaryDirectory(prefix='web11-')
app = Flask(__name__, static_folder=None)
app.config.update(SECRET_KEY=secrets.token_bytes(32), MAX_CONTENT_LENGTH=16384,
                  SESSION_COOKIE_SAMESITE='Strict', SESSION_COOKIE_SECURE=True)

def normalize(url):
    u=urlsplit(url.strip())
    host=(u.hostname or '').lower()
    q=parse_qs(u.query)
    if u.scheme not in ('https','http') or host not in ('youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be','www.youtube-nocookie.com'):
        raise ValueError('유튜브 주소를 확인해 주세요.')
    parts=u.path.strip('/').split('/')
    key=parts[0] if host=='youtu.be' else parts[1] if len(parts)>1 and parts[0] in ('shorts','embed','live') else q.get('v',[''])[0]
    if not re.fullmatch(r'[a-zA-Z0-9_-]{11}',key):
        raise ValueError('동영상 주소를 확인해 주세요. 영상 한 개씩 저장할 수 있어요.')
    return 'https://www.youtube.com/watch?v='+key

recent_starts = []
blocked_until=0

def cooldown():
    return max(0,int(blocked_until-time.monotonic()+0.99))

def check_limit():
    if cooldown():
        raise ValueError('유튜브 요청 제한(429)으로 서버가 요청을 잠시 멈췄습니다.')


def enqueue(url,kind,height,owner):
    if kind not in ('mp4','mp3','m4a') or height not in (360,480,720,1080,1440,2160):
        raise ValueError('형식을 확인해 주세요.')
    with lock:
        check_limit()
        if len(jobs)>=20:
            raise ValueError('작업 공간이 가득 찼어요. 저장한 항목을 지워 주세요.')
        if any(j['owner']==owner and j['url']==url and j['kind']==kind and j['height']==height and j['state'] in ('대기','분석','받는 중','변환','검사') for j in jobs):
            raise ValueError('이미 대기열에 있어요.')
        j=dict(id=secrets.token_hex(10),url=url,kind=kind,height=height,owner=owner,
               dest=str(Path(storage.name)/secrets.token_hex(16)),title= url.split('=')[-1],state='대기',pct=0,detail='')
        now=time.monotonic()
        recent_starts[:]=[t for t in recent_starts if now-t<600]
        if len(recent_starts)>=12:
            raise ValueError('서버의 10분당 12건 한도에 도달했습니다. 잠시 후 다시 시도하세요.')
        if sum(x['owner']==owner and 'expires' not in x for x in jobs)>=2:
            raise ValueError('한 번에 두 건까지 진행할 수 있습니다.')
        recent_starts.append(now)
        jobs.insert(0,j)
        pending.put(j)
    return j

def check(j):
    if j.get('cancel'):
        raise InterruptedError()

def common():
    opts=[tools['yt-dlp'],'--ignore-config','--no-plugin-dirs','--no-cache-dir','--encoding','utf-8','--no-color',
          '--socket-timeout','15','--retries','2','--fragment-retries','2','--extractor-retries','1','--ffmpeg-location',str(Path(tools['ffmpeg']).parent)]
    if tools['deno']:
        opts+=['--js-runtimes','deno:'+tools['deno']]
    elif tools['node']:
        opts+=['--js-runtimes','node:'+tools['node']]
    return opts

def run(j,cmd,callback=None):
    global blocked_until
    check(j)
    tail=[]
    warnings=[]
    with subprocess.Popen(cmd,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                          encoding='utf-8',errors='replace',creationflags=HIDE) as proc:
        def stop():
            while proc.poll() is None:
                if j.get('cancel'):
                    proc.terminate()
                    break
                time.sleep(.25)
        threading.Thread(target=stop,daemon=True).start()
        for line in proc.stdout:
            line=line.strip()
            if line.startswith(('WARNING:', 'ERROR:')) and 'HTTP Error 429' in line:
                blocked_until=time.monotonic()+600
                proc.terminate()
                raise ValueError('유튜브가 서버 요청을 제한했습니다(429). 잠시 후 다시 시도하세요.')
            if line.startswith('WARNING:'):
                warnings.append(re.sub(r'https?://\S+', '[주소]', line)[:300])
            tail=(tail+[line])[-4:]
            if callback:
                callback(line)
        code=proc.wait()
    check(j)
    if code:
        msg=' '.join(tail)
        if 'Failed to extract any player response' in msg:
            detail=warnings[0] if warnings else '영상 정보 응답 없음'
            raise ValueError('서버에서 유튜브 영상 정보를 받지 못했습니다. '+detail)

        if '403' in msg:
            raise ValueError('사이트에서 요청을 거절했습니다 (HTTP 403).')
        if 'sign in' in msg.lower() or 'private video' in msg.lower():
            raise ValueError('로그인 또는 접근 권한이 필요한 영상입니다.')
        if 'not available' in msg or 'Video unavailable' in msg:
            raise ValueError('해당 영상이나 선택한 화질을 받을 수 없습니다.')
        raise ValueError(re.sub(r'https?://\S+','[주소]',msg)[-220:] or '작업이 중단됐습니다.')

def probe(path):
    data=json.loads(subprocess.check_output([tools['ffprobe'],'-v','error','-show_entries',
        'stream=codec_name,codec_type,height:format=duration,format_name','-of','json',str(path)],
        stderr=subprocess.DEVNULL,timeout=30,creationflags=HIDE))
    streams={s['codec_type']:s for s in data['streams']}
    return streams,float(data['format'].get('duration',0)),data['format']['format_name']

COBALT=os.getenv('COBALT11')=='1'
ENGINE='http://127.0.0.1:9000/'
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

internal=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect)

def cobalt_file(j,work):
    global blocked_until
    video=j['kind']=='mp4'
    limited=Path('/tmp/sooho-rate-limit')
    # One worker runs one Cobalt job at a time. Clear markers for each request.
    denied=Path('/tmp/sooho-denied')
    denied.unlink(missing_ok=True)
    limited.unlink(missing_ok=True)
    payload={'url':j['url'],'downloadMode':'auto' if video else 'audio',
             'videoQuality':str(j['height']),'audioFormat':'best',
             'youtubeVideoCodec':'h264','youtubeVideoContainer':'mp4',
             'alwaysProxy':True,'localProcessing':'disabled','disableMetadata':True}
    req=urllib.request.Request(ENGINE,json.dumps(payload).encode(),
        {'Accept':'application/json','Content-Type':'application/json'})
    try:
        try:
            with internal.open(req,timeout=55) as response:
                result=json.load(response)
        except urllib.error.HTTPError as e:
            if e.code==429:
                blocked_until=time.monotonic()+600
                raise ValueError('요청 제한(429)으로 10분간 새 요청을 멈춥니다.')
            try:
                result=json.loads(e.read(8192))
            except ValueError:
                raise ValueError('다운로드 엔진이 요청을 거절했습니다. HTTP '+str(e.code))
        check(j)
        if result.get('status')=='error':
            code=str(result.get('error',{}).get('code',''))
            if not re.fullmatch(r'[a-zA-Z0-9_.-]{1,100}',code):
                code='unknown'
            if limited.exists() or code=='error.api.fetch.rate' or 'rate_limit' in code or 'ratelimit' in code:
                blocked_until=time.monotonic()+600
                raise ValueError('유튜브 요청 제한으로 지금 받을 수 없습니다. 10분 후 다시 시도하세요.')
            if denied.exists() and code in ('error.api.fetch.fail','error.api.fetch.critical'):
                raise ValueError('유튜브가 11번 서버의 영상 정보 요청을 거절했습니다(HTTP 403). 파일이 생성되지 않았습니다.')
            msg='유튜브에서 로그인 또는 추가 확인을 요구했습니다.' if 'login' in code else '유튜브에서 미디어 정보를 가져올 수 없습니다.'
            raise ValueError(msg+' ('+code+')')
        link=result.get('url','')
        if result.get('status')!='tunnel' or not link.startswith(ENGINE+'tunnel?'):
            raise ValueError('다운로드 엔진에서 파일을 준비하지 못했습니다.')
        name=Path(str(result.get('filename') or j['title'])).stem
        name=re.sub(r'[^\w .()\[\]가-힣-]','_',name)[:96].strip('. ') or j['title']
        j.update(title=name,state='받는 중',detail='수호 서버에서 파일 받는 중')
        src=work/('source.mp4' if video else 'source.media')
        with internal.open(link,timeout=90) as response,src.open('wb') as f:
            total=int(response.headers.get('Content-Length') or 0)
            while True:
                check(j)
                buf=response.read(131072)
                if not buf:break
                if f.tell()+len(buf)>500*1024*1024:
                    raise ValueError('파일 용량이 500MB를 초과했습니다.')
                f.write(buf)
                j.update(pct=min(96,int(f.tell()*96/total)) if total else 0,detail=f'{f.tell()/1048576:.1f} MB')
            if not f.tell() or total and total!=f.tell():
                raise ValueError('파일 전송이 끝나기 전에 연결이 끊겼습니다.')
        return src
    except urllib.error.HTTPError as e:
        raise ValueError('파일을 받지 못했습니다. HTTP '+str(e.code))
    except (OSError,urllib.error.URLError,http.client.HTTPException):
        raise ValueError('다운로드 엔진에 연결할 수 없습니다. 잠시 후 다시 시도하세요.')

def download(j):
    kind=j['kind']
    video=kind=='mp4'
    limit=j['height']
    dest=Path(j['dest'])
    dest.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest,prefix='.sooho9-') as temp:
        work=Path(temp)
        final=[]
        def progress(line):
            if line.startswith('FILE:'):
                final.append(Path(line[5:]))
            elif line.startswith('NAME:'):
                j['title']=line[5:][:180]
            elif line.startswith('PCT:'):
                match=re.search(r'([\d.]+)%',line)
                if match:
                    j.update(state='받는 중',pct=min(96,int(float(match[1]))),detail=line[4:].strip())
        with lock:
            local=next((x for x in jobs if not video and x['owner']==j['owner'] and x['state']=='완료' and x['kind']=='mp4' and x['url']==j['url'] and Path(x['path']).is_file()),None)
            if local:
                src=work/'source.mp4'
                os.link(local['path'],src)
                final=[src]
                j.update(local=True,title=Path(local['title']).stem)
        if not final and COBALT:
            final=[cobalt_file(j,work)]
        elif not final:
            fmt=(f'bv[height<={limit}][vcodec^=avc1]+ba[ext=m4a]/b[height<=?{limit}][vcodec^=avc1]' if video else 'ba[ext=m4a]/ba/b')
            args=common()+['--max-filesize','500M','--no-playlist','--no-simulate','--windows-filenames','--newline','--progress','--progress-delta','0.4',
              '--match-filter','!is_live & duration <= 3600','--print','before_dl:NAME:%(title)s','--print','after_move:FILE:%(filepath)s',
              '--progress-template','download:PCT:%(progress._percent_str)s · %(progress._speed_str)s',
              '--concurrent-fragments','3','-o',str(work/'%(title).100B [%(id)s].%(ext)s'),'-f',fmt]
            if video:
                args+=['--merge-output-format','mp4','-S','res,vcodec:h264,acodec:m4a']
            run(j,args+['--',j['url']],progress)
        if not final or not final[-1].is_file():
            raise ValueError('완료된 파일을 찾지 못했습니다. 1시간 이하 영상과 스트림당 500MB까지 지원합니다.')
        src=final[-1]
        j.update(state='검사',pct=97,detail='트랙 확인')
        streams,duration,container=probe(src)
        if 'audio' not in streams or (video and 'video' not in streams):
            raise ValueError('필요한 영상 또는 음성 트랙이 없습니다.')
        out=work/('converted.'+kind)
        if duration>3601:raise ValueError('1시간 이하 영상만 지원합니다.')
        if video and src.suffix.lower()=='.mp4' and 'mp4' in container and streams['audio']['codec_name']=='aac' and streams['video']['codec_name']=='h264':
            out=src
        else:
            j.update(state='변환',pct=98,detail=kind.upper()+' 저장 준비')
            cmd=[tools['ffmpeg'],'-nostdin','-loglevel','error','-i',str(src)]
            if video:
                # Preserve the video stream and normalize the audio for MP4 players.
                cmd+=['-map','0:v:0','-c:v','copy','-movflags','+faststart']
            cmd+=['-map','0:a:0']
            if kind=='mp3':
                cmd+=['-c:a','libmp3lame','-q:a','0']
            elif streams['audio']['codec_name']=='aac':
                cmd+=['-c:a','copy']
            else:
                cmd+=['-c:a','aac','-b:a','192k']
            run(j,cmd+[str(out)])
        j.update(state='검사',pct=99,detail='최종 파일 확인')
        streams,seconds,container=probe(out)
        if (not seconds or 'audio' not in streams or video!=('video' in streams) or
            (video and streams['video']['height']>limit) or abs(duration-seconds)>max(2,duration*.01)):
            raise ValueError('최종 파일의 길이, 화질 또는 트랙 확인에 실패했습니다.')
        check(j)
        path = dest / ('result.'+kind)
        out.replace(path)
        desc = f'{int(seconds)//60}:{int(seconds)%60:02d} · {path.stat().st_size/1048576:.2f} MB'
        if video:
            desc = str(streams['video']['height'])+'p · '+desc
        j.update(state='완료',pct=100,path=str(path),title=(j['title'] if COBALT or j.get('local') else src.stem)+'.'+kind,
                 detail=desc,at=time.strftime('%m.%d %H:%M'))

def worker():
    while True:
        j=pending.get()
        try:
            check(j)
            check_limit()
            j.update(state='분석',detail='주소 확인 중')
            if any(not tools[k] for k in required_tools):
                raise ValueError('yt-dlp, FFmpeg, ffprobe 설치를 확인하세요.')
            download(j)
        except InterruptedError:
            j.update(state='취소',detail='')
        except Exception as e:
            j.update(state='실패',detail=str(e)[:230])
        finally:
            j['expires']=time.monotonic()+1800
            pending.task_done()



def discard(job):
    shutil.rmtree(job['dest'],ignore_errors=True)
    jobs.remove(job)

def cleanup():
    while True:
        time.sleep(15)
        with lock:
            for j in jobs[:]:
                if j.get('expires',float('inf'))<=time.monotonic():
                    discard(j)

@app.before_request
def verify_session():
    if request.method=='POST' and (not session.get('owner') or
            request.headers.get('X-Sooho-11')!=session.get('owner')):
        abort(403)

@app.after_request
def headers(response):
    response.headers.update({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
        'X-Content-Type-Options':'nosniff','Content-Security-Policy':
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src https://i.ytimg.com; frame-ancestors 'none'; base-uri 'none'"})
    return response

@app.get('/session')
def refresh():
    if request.headers.get('X-Sooho-11')!='refresh':
        abort(403)
    return {'token':session.setdefault('owner',secrets.token_urlsafe(32))}

@app.get('/healthz')
def health():
    ready=all(tools[k] for k in required_tools)
    if COBALT:
        try:
            with internal.open(ENGINE,timeout=3) as r: ready=ready and r.status==200
        except OSError: ready=False
    return ('ok',200) if ready else ('unavailable',503)

@app.get('/')
def home():
    if request.args.get('legacy') != '1':
        return '', 302, {'Location':'https://hotuni-cpu.github.io/sooho-program-list/download11.html'}
    owner=session.setdefault('owner',secrets.token_urlsafe(32))
    return (ROOT/'ui.html').read_text(encoding='utf8').replace('__TOKEN__',owner)

def lookup(key):
    return next((j for j in jobs if j['id']==key and j['owner']==session.get('owner')),None)

@app.get('/file/<key>')
def file(key):
    with lock:
        job=lookup(key)
        if not job or job['state']!='완료':
            abort(404)
        return send_file(job['path'],as_attachment=True,download_name=job['title'],conditional=True)

@app.post('/api')
def api():
    data=request.get_json()
    if not isinstance(data,dict):
        abort(400)
    action=data.get('action')
    owner=session['owner']
    with lock:
        try:
            if action=='start':
                enqueue(normalize(str(data.get('url',''))),data.get('kind'),data.get('height'),owner)
            elif action!='state':
                j=lookup(data.get('id'))
                if not j:
                    raise ValueError('목록을 새로 확인해 주세요.')
                if action=='cancel':
                    if 'expires' not in j:
                        j['cancel']=True
                elif action=='remove' and 'expires' in j:
                    discard(j)
                elif action=='retry' and 'expires' in j:
                    enqueue(j['url'],j['kind'],j['height'],owner)
                else:
                    raise ValueError('현재 처리할 수 없는 작업입니다.')
        except ValueError as exc:
            wait=cooldown()
            if wait and action in ('start','retry'):
                return {'error':str(exc),'cooldown':wait},429,{'Retry-After':str(wait)}
            return {'error':str(exc)},400
        fields=('id','kind','title','url','height','state','pct','detail','at','cancel')
        return {'created':jobs[0]['id'] if action in ('start','retry') else None,'cooldown':cooldown(),'jobs':[{k:j.get(k) for k in fields} for j in jobs if j['owner']==owner],
                'missing':[k for k in required_tools if not tools[k]]}

if __name__=='__main__':
    host=os.getenv('HOST11','127.0.0.1')
    app.config['SESSION_COOKIE_SECURE']=host!='127.0.0.1'
    if COBALT:
        def supervise():
            while True:
                env=dict(API_URL=ENGINE,API_LISTEN_ADDRESS='127.0.0.1',API_PORT='9000',DURATION_LIMIT='3600',PATH=os.environ['PATH'],HOME='/tmp',NODE_ENV='production')
                subprocess.run(['node','--require','/srv/sooho/status.cjs','src/cobalt'],cwd='/app',env=env)
                time.sleep(5)
        threading.Thread(target=supervise,daemon=True).start()
    for target in (worker,cleanup):
        threading.Thread(target=target,daemon=True).start()
    serve(app,host=host,port=int(os.getenv('PORT','8099')),max_request_body_size=16384)
