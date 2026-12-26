"""Offline guard checks. No credentials, network or model requests."""
import runpy
from pathlib import Path

api = runpy.run_path(str(Path(__file__).resolve().parents[1]/'pc-helper'/'astra-review.py'))
account = dict(type='chatgpt', planType='prolite')
models = [dict(model=api['MODEL'], inputModalities=['image','text'])]
usage = dict(ordinaryUsageAllowed=True, rateLimits=dict(credits=dict(hasCredits=False, unlimited=False)))
api['guard'](account, usage, models)
for a,u,m in [
    ({'type':'apiKey'},usage,models),
    (account,{},models),
    (account,{**usage,'ordinaryUsageAllowed':False},models),
    (account,{**usage,'rateLimits':{'credits':{'hasCredits':True,'unlimited':False}}},models),
    (account,{**usage,'rateLimits':{}},models),
    (account,usage,[]),
    (account,usage,[dict(model=api['MODEL'], inputModalities=['text'])])
]:
    try:
        api['guard'](a,u,m)
    except ValueError:
        continue
    raise AssertionError('guard failed open')
print('PASS subscription only, no API, no credits, no model fallback')

body={'rows':[[1,4,230,0,880,20,500]]}
api['validate_sync'](body)
assert api['sync_answer'](body,dict(accept=[1],cause='early'))['accept']==[1]
for ids in [[0],[2],[True],[1,1]]:
    try:
        api['sync_answer'](body,dict(accept=ids,cause='early'))
    except ValueError:
        continue
    raise AssertionError('invalid sync selection')
for rows in [[],body['rows']*65,[[1,4,'text',0,880,20,500]],[[1,4,230,880,0,20,500]]]:
    try:
        api['validate_sync']({'rows':rows})
    except ValueError:
        continue
    raise AssertionError('invalid sync input')
print('PASS numeric sync data, selection bounds and duplicates')

audit=dict(rows=[],audit=[[0,100,0,0,4],[1,958,4,0,4]],eligible=[1])
api['validate_sync'](audit)
assert api['sync_answer'](audit,dict(choice=1,accept=[],cause='beat'))['choice']==1
for choice in (True,-1,2,9):
    try:
        api['sync_answer'](audit,dict(choice=choice,accept=[],cause='beat'))
    except ValueError:
        continue
    raise AssertionError('unverified measure shift')
print('PASS drum comparison without local repairs and unverified bar rejection')

starts=dict(rows=[],starts=[[0,400,250,20,20,240,260],[1,-1100,933,17,20,930,936]])
api['validate_sync'](starts)
assert api['sync_answer'](starts,dict(start=1,accept=[],cause='beat'))['start']==1
assert api['sync_answer'](starts,dict(listen=1,accept=[],cause='uncertain'))['listen']==1
for a in (dict(start=True),dict(start=-1),dict(start=2),dict(listen=2),dict(start=1,choice=1)):
    try:
        api['sync_answer'](starts,dict(accept=[],cause='beat',**a))
    except ValueError:
        continue
    raise AssertionError('invalid opening choice')
for bad in ('text',[[0,0,0,0,0,0,0],[1,-1100,900,30,20,500,700]],starts['starts']*11):
    try:
        api['validate_sync'](dict(rows=[],starts=bad))
    except ValueError:
        continue
    raise AssertionError('invalid opening evidence')
print('PASS signed start, listen-only and invalid candidate rejection')

for part in api['SCORE_PARTS']:
    body=dict(part=part,images=['data:image/jpeg;base64,/9j/'])
    api['validate_score'](body)
    assert api['score_answer'](body,dict(pages=['duplicate']))['ok']
for fn,args in [(api['validate_score'],(dict(body,part='드럼'),)),
                (api['validate_score'],(dict(body,images=['bad']),)),
                (api['validate_score'],(dict(body,images=body['images']*9),)),
                (api['score_answer'],(body,dict(pages=[]))),
                (api['score_answer'],(body,dict(pages=['invent'])))]:
    try:
        fn(*args)
    except ValueError:
        continue
    raise AssertionError(args)
print('PASS seven pitched parts, image and verdict checks')
song=dict(name='인사 - 범진 기타 커버',images=[])
api['validate_song'](song)
video=dict(url='https://www.youtube.com/watch?v=abcdefghijk',part='자동')
api['validate_song'](dict(song,video=video))
assert video['url'] in api['video_note'](dict(video=video))
answer=dict(title='인사',artist='범진',sure=True,source='name')
assert api['song_answer'](song,answer)['sure']
assert not api['song_answer'](song,dict(answer,artist='미상'))['sure']
assert not api['song_answer'](song,dict(answer,source='score'))['sure']
for bad in [dict(song,video=dict(video,url=video['url']+'&token=x')),dict(song,video=dict(video,part='a\nb')),dict(song,name='C:/test.mp4'),dict(song,images=['bad']),dict(song,extra=1)]:
    try:api['validate_song'](bad)
    except ValueError:continue
    raise AssertionError(bad)
print('PASS song evidence and filename validation')

# Upload comparisons use an ordered, bounded numeric transcript and independent verdicts.
for part in api['SCORE_PARTS']:
    body=dict(part=part,images=['data:image/jpeg;base64,/9j/'],draft=[[[4,0,0,[[3,12,'slide']]]]])
    api['validate_score'](body)
    page=dict(same=False,sure=True,reason='셋잇단음',beats=[[8,0,3,[[2,7,'pm']]]])
    assert api['score_answer'](body,dict(pages=[page]))['pages']==[page]
    for broken in [[],[dict(page,sure=1)],[dict(page,beats=[[8,0,3,[[3,'injected','']]]])]]:
        try: api['score_answer'](body,dict(pages=broken))
        except ValueError: continue
        raise AssertionError(broken)
print('PASS upload proof verdicts and invalid inputs')

# AI 결과 보관함: 제 폴더에만, 열쇠가 바를 때만 쓰고 그대로 꺼낸다.
import tempfile,json
with tempfile.TemporaryDirectory() as t:
    api['keep'].__globals__['KEEP']=t+'/ai-results'
    k='ab'*32
    assert api['keep'](dict(op='get',key=k))['data'] is None
    text=json.dumps(dict(title='드럼',bytes='AAEC'))
    assert api['keep'](dict(op='put',key=k,data=text))['ok']
    assert api['keep'](dict(op='get',key=k))['data']==text
    assert [p.name for p in Path(t,'ai-results').iterdir()]==[k+'.json']
    for bad in [dict(op='put',key='../x',data='{}'),dict(op='put',key=k.upper(),data='{}'),dict(op='put',key=k,data='[1]'),dict(op='put',key=k,data='x'),dict(op='rm',key=k),[]]:
        try:
            api['keep'](bad)
        except ValueError:
            continue
        raise AssertionError('keep accepted bad input')
    assert api['keep'](dict(op='get',key=k))['data']==text
print('PASS AI result shelf')
