"""Private transport only. Does not start training or modify score4.BASE."""
import argparse, json, re
from pathlib import Path
from study4 import catalog, require, read_json
from study4_exchange import Exchange, digest

def fetch_pair(api, key, dest=None):
    require(re.fullmatch(r'pair/[a-f0-9]{64}', key), 'invalid pair')
    pair = json.loads(api.get(key))
    require(pair.get('schema') == 1 and pair.get('kind') == 'pair', 'invalid manifest')
    hashes = [pair[k+'_sha'] for k in ('pdf','gp')]
    require(all(re.fullmatch('[0-9a-f]{64}', h) for h in hashes), 'invalid hashes')
    require(digest(''.join(hashes).encode()) == pair['id'], 'pair mismatch')
    if dest:
        require(dest.is_absolute() and dest.resolve() == dest and not dest.exists(), 'new private directory required')
        dest.mkdir(mode=0o700)
    for kind, sha in zip(('pdf','gp'), hashes):
        data = api.get(kind+'/'+sha)
        require(digest(data)==sha,'download mismatch')
        if dest:
            path = dest/('source.'+kind)
            with path.open('xb') as f:
                f.write(data)
            require(digest(path.read_bytes())==sha, 'disk mismatch')
    return {'verified':True,'pair':key}

def main():
    p=argparse.ArgumentParser()
    p.add_argument('action',choices=['inspect','check','publish-one','download'])
    p.add_argument('--archive',type=Path)
    p.add_argument('--approved-legacy',type=Path)
    p.add_argument('--originals',type=Path)
    p.add_argument('--id')
    p.add_argument('--dest',type=Path)
    args=p.parse_args()
    if args.action=='check':
        return {'pairs':len(list(Exchange().listings('pair')))}
    if args.action=='download':
        require(args.id and args.dest,'pair hash and private destination required')
        return fetch_pair(Exchange(),'pair/'+args.id,args.dest)
    require(args.archive and args.archive.is_absolute(), 'score4.BASE required')
    rows,skipped=catalog(args.archive,
        read_json(args.originals) if args.originals else {},
        read_json(args.approved_legacy) if args.approved_legacy else {})
    if args.action=='inspect':
        return {'eligible':len(rows),'held':skipped,'ids':[p['id'] for p in rows]}
    selected=[p for p in rows if p['id']==args.id]
    require(len(selected)==1,'no approved pair')
    api=Exchange()
    key=api.publish({'pair':selected[0],'rounds':[]})['pair']
    require(key in api.listings('pair'),'missing from remote list')
    return fetch_pair(api,key)

if __name__=='__main__':
    try:
        print(json.dumps(main()))
    except Exception as err:
        print(json.dumps({'verified':False,'error':type(err).__name__,'status':getattr(err,'code',None)}))
        raise SystemExit(1)
