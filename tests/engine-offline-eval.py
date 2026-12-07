import json,sys,itertools
D=json.load(open(sys.argv[1] if len(sys.argv)>1 else 'kiss-dump.json'))
def base(ev,b,GR):
    U=b['U'];ud=b['len']/U;on={}
    for e in ev:
        u=round((e['s']-b['bs'])/(ud*GR))*GR
        if u<0 or u>=U: continue
        if u not in on or e['a']>on[u]['a']: on[u]=e
    return {u:e['p'] for u,e in on.items()}
def new(ev,b,GR,amin=0.0,mask=0.2,mgap=0.8,keep=0.6,hrm=True,mrel=0.45):
    U=b['U'];ud=b['len']/U
    E=sorted([dict(e,u=(e['s']-b['bs'])/ud,ue=(e['e']-b['bs'])/ud) for e in ev],key=lambda e:e['u'])
    # 1) 배음 유령: 같은 때(±0.6칸) 아래쪽에 더 센 밑음이 있으면 버림
    if hrm:
        E=[e for e in E if not any(o is not e and abs(o['u']-e['u'])<=0.6 and (e['p']-o['p']) in (12,19,24,28) and o['a']>=e['a'] for o in E)]
    # 2) 같은 음이 잘게 쪼개진 것 잇기
    out=[]
    for e in E:
        m=None
        for o in reversed(out):
            if o['p']==e['p'] and e['u']-o['last']<mgap: m=o;break
        if m:
            m['last']=e['u'];m['ue']=max(m['ue'],e['ue'])
            if e['a']>m['a']:
                m['a']=e['a']
            m['parts'].append((e['u'],e['a']))
        else: out.append(dict(p=e['p'],u=e['u'],last=e['u'],ue=e['ue'],a=e['a'],parts=[(e['u'],e['a'])]))
    for o in out:
        mx=max(a for _,a in o['parts']);o['u']=min(u for u,a in o['parts'] if a>=keep*mx)
    # 3) 약한 음: 가까이(±1.5칸)에 훨씬 센 음이 있으면 버림, 아주 약하면 버림
    out=[o for o in out if o['a']>=amin and not (o['a']<mrel and any(x is not o and abs(x['u']-o['u'])<=1.5 and x['a']>=o['a']+mask for x in out))]
    on={}
    for o in out:
        u=round(o['u']/GR)*GR
        if u<0 or u>=U: continue
        if u not in on or o['a']>on[u]['a']: on[u]=o
    return {u:o['p'] for u,o in on.items()}
def score(fn,GR,**kw):
    ok=al=0
    for b in D['bars']:
        ev=[dict(e,s=e['s']-D['dt'],e=e['e']-D['dt']) for e in b['ev']]
        pred=fn(ev,b,GR,**kw) if kw or fn is new else fn(ev,b,GR)
        tru={}
        for x,p in b['truth']:
            u=round(x/b['q']*b['U']/GR)*GR
            if 0<=u<b['U'] and u not in tru: tru[u]=p
        for u in set(pred)|set(tru):
            al+=1; ok+= (u in pred and u in tru and pred[u]==tru[u])
    return round(100*ok/max(1,al),1)
if __name__=='__main__':
    print('예전 16분',score(base,1),'8분',score(base,2))
    print('새 방법 16분',score(new,1),'8분',score(new,2))
    best=[]
    for amin,mask,mgap,keep,mrel in itertools.product([0,0.3,0.35,0.4,0.45],[0.15,0.2,0.3],[0.6,0.8,1.0,1.3],[0.5,0.6,0.8],[0.4,0.45,0.5,0.6]):
        for GR in (1,2): best.append((score(new,GR,amin=amin,mask=mask,mgap=mgap,keep=keep,mrel=mrel),GR,amin,mask,mgap,keep,mrel))
    best.sort(reverse=True);print(best[:6]);print([b for b in best if b[1]==1][:4])
def detail(GR,**kw):
    miss=extra=wrong=ok=0;near=0;ex=[]
    for b in D['bars']:
        ev=[dict(e,s=e['s']-D['dt'],e=e['e']-D['dt']) for e in b['ev']]
        pred=new(ev,b,GR,**kw);tru={}
        for x,p in b['truth']:
            u=round(x/b['q']*b['U']/GR)*GR
            if 0<=u<b['U'] and u not in tru: tru[u]=p
        for u in set(pred)|set(tru):
            if u in pred and u in tru:
                if pred[u]==tru[u]: ok+=1
                else: wrong+=1;ex.append((b['bi']+1,u,'틀린음',tru[u],pred[u]))
            elif u in tru:
                miss+=1; near+= any(abs(v-u)<=1 and pred[v]==tru[u] for v in pred if v not in tru); ex.append((b['bi']+1,u,'놓침',tru[u]))
            else: extra+=1;ex.append((b['bi']+1,u,'없는음',pred[u]))
    return dict(ok=ok,miss=miss,missNear=near,extra=extra,wrong=wrong),ex
