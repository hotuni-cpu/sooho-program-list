"""Explicit, private exchange. No polling, remote commands or automatic installation."""
import hashlib, json, os, re
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.parse import urlencode, urlsplit
from study4 import require, file_ok

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args):return None

def digest(data):
    return hashlib.sha256(data).hexdigest()

class Exchange:
    def __init__(self):
        self.base=os.environ['SOOHO_STUDY4_ORIGIN'].rstrip('/')
        u=urlsplit(self.base)
        require(u.scheme=='https' and u.hostname and not (u.username or u.password or u.path or u.query or u.fragment),'approved HTTPS origin required')
        self.token=os.environ['SOOHO_STUDY4_TOKEN']
        require(self.token,'missing credential')
        self.client=build_opener(NoRedirect())

    def request(self,key,data=None):
        req=Request(self.base+'/study4/'+key,data=data,method='GET' if data is None else 'PUT',
                    headers={'Authorization':'Bearer '+self.token,'Content-Type':'application/octet-stream'})
        with self.client.open(req,timeout=45) as r:
            raw=r.read(64*1024**2+1)
            require(len(raw)<=64*1024**2,'oversize')
            return raw

    def get(self,key):
        require(re.fullmatch(r'(pair|result|review|status|pdf|gp)/[0-9a-f]{64}',key),'invalid key')
        raw=self.request(key)
        require(digest(raw)==key.split('/')[1],'readback mismatch')
        return raw

    def put(self,kind,data,expected=None):
        ident=digest(data)
        require(expected is None or expected==ident,'local file changed')
        key=kind+'/'+ident
        ack=json.loads(self.request(key,data))
        require(ack.get('verified') is True and ack.get('id')==ident and self.get(key)==data,'unverified receipt')
        return key

    def record(self,kind,fields):
        require(kind in ('pair','result','review','status'),'kind')
        return self.put(kind,json.dumps({**fields,'schema':1,'kind':kind},sort_keys=True,allow_nan=False).encode())

    def listings(self,kind):
        cursor=None; seen=set()
        while True:
            query={'kind':kind}
            if cursor:query['cursor']=cursor
            page=json.loads(self.request('list?'+urlencode(query)))
            for key in page['keys']:
                require(key.startswith(kind+'/'),'wrong kind')
                yield key
            cursor=page['cursor']
            if cursor is None:return
            require(cursor and cursor not in seen,'incomplete listing')
            seen.add(cursor)

    def publish(self,session):
        p=session['pair']
        for kind in ('pdf','gp'):
            path=Path(p[kind])
            require(file_ok(path) and path.stat().st_size<=64*1024**2,'invalid file')
            self.put(kind,path.read_bytes(),p[kind+'_sha'])
        key=self.record('pair',{k:p[k] for k in ('id','job','group','title','part','pdf_sha','gp_sha','source','model') if k in p})
        results=[]
        for i,r in enumerate(session['rounds'],1):
            path=Path(r['candidate'])
            require(file_ok(path) and path.stat().st_size<=64*1024**2,'candidate missing')
            self.put('gp',path.read_bytes(),r['candidate_sha'])
            fields={k:r[k] for k in ('engine_hash','engine','processing_ms','candidate_sha','result')}
            fields.update(pair=key,slot=session['slot'],round=i)
            results.append(self.record('result',fields))
            if 'review' in r:
                self.record('review',dict(result=results[-1],feedback=r['review']))
        return dict(pair=key,results=results,verified=True)

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['list','get','review'])
    parser.add_argument('key')
    parser.add_argument('--file',type=Path)
    args=parser.parse_args()
    api=Exchange()
    if args.action=='list':
        print(json.dumps(list(api.listings(args.key))))
    elif args.action=='get':
        data=api.get(args.key)
        with args.file.open('xb') as f:f.write(data)
        require(args.file.read_bytes()==data,'download mismatch')
    else:
        require(args.key.startswith('result/'),'result required')
        result=json.loads(api.get(args.key))
        feedback=json.loads(args.file.read_text(encoding='utf8'))
        require(all(feedback[k]==result[k] for k in ('round','candidate_sha')),'wrong result')
        print(api.record('review',dict(result=args.key,feedback=feedback)))
