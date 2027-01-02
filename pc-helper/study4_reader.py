"""Private Linux transport. No training, Windows imports, uploads or credential arguments."""
import argparse, json, os, re, sys, tempfile
from pathlib import Path
from urllib.request import Request
from study4 import require, PARTS
from study4_exchange import Exchange, digest

ORIGIN = 'https://sooho-study4-private.hotuni.workers.dev'

class Reader(Exchange):
    def __init__(self):
        os.environ['SOOHO_STUDY4_ORIGIN'] = ORIGIN
        super().__init__()

    def request(self, key, data=None):
        require(data is None and (re.fullmatch(r'(pair|pdf|gp)/[0-9a-f]{64}', key)
                or re.fullmatch(r'list\?kind=pair(&cursor=[a-zA-Z0-9.+%_~-]+)?', key)), 'read only')
        req = Request(ORIGIN+'/study4/'+key, headers={
            'Authorization':'Bearer '+self.token, 'User-Agent':'Sooho-Study4/3.1 (private reader)'})
        with self.client.open(req,timeout=45) as res:
            raw=res.read(64*1024**2+1)
            require(res.status==200 and len(raw)<=64*1024**2,'response')
            return raw

def inspect_pair(api,key):
    require(re.fullmatch('pair/[0-9a-f]{64}',key),'manifest key')
    p=json.loads(api.get(key))
    require(p['kind']=='pair' and p['schema']==1 and p['model'] in ('astra','claude')
            and p['source'] in ('ai-pair','user-original-pdf') and p['part'] in PARTS
            and re.fullmatch('[0-9a-f]{32}',p['job']),'metadata')
    hashes=[p[x+'_sha'] for x in ('pdf','gp')]
    require(all(re.fullmatch('[0-9a-f]{64}',h) for h in hashes)
            and digest(''.join(hashes).encode())==p['id'],'pair mismatch')
    return hashes

def receive(api,key,dest):
    hashes=inspect_pair(api,key)
    require(dest.is_absolute() and dest.resolve()==dest and not dest.exists(),'new private path')
    with tempfile.TemporaryDirectory(dir=dest.parent) as d:
        for kind,h in zip(('pdf','gp'),hashes):
            data=api.get(kind+'/'+h)
            require(data.startswith(b'%PDF-' if kind=='pdf' else b'PK') and digest(data)==h,'content')
            path=Path(d)/('source.'+kind)
            path.write_bytes(data)
            require(digest(path.read_bytes())==h,'disk')
        require(not dest.exists(),'destination exists')
        Path(d).rename(dest)
    return {'download_verified':True}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--key')
    parser.add_argument('--dest',type=Path)
    args=parser.parse_args()
    if not os.environ.get('SOOHO_STUDY4_TOKEN'):
        return {'error':'missing_private_credential'}
    api=Reader()
    keys=list(api.listings('pair'))
    require(all(re.fullmatch('pair/[0-9a-f]{64}',k) for k in keys),'invalid listing')
    if not args.key and not args.dest:
        return {'listed':len(keys),'keys':keys}
    require(args.key in keys and args.dest,'listed key and new destination required')
    return receive(api,args.key,args.dest)

if __name__=='__main__':
    try: result=main()
    except Exception as exc:
        result={'error':type(exc).__name__,'http':getattr(exc,'code',None)}
    print(json.dumps(result))
    sys.exit(int('error' in result))
