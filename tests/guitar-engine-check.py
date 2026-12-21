import runpy,sys,io,base64
from PIL import Image,ImageDraw,ImageFont
api=runpy.run_path('pc-helper/astra-review.py')
test=api['guitar_review']
env=test.__globals__
pair=Image.new('RGB',(1500,540),'white')
d=ImageDraw.Draw(pair)
for x0,notes in ((0,[3,5,7,9]),(750,[3,5,8,9])):
 for y in range(55,181,25):d.line((x0+20,y,x0+600,y),'black',2)
 for x in [20,600]:d.line((x0+x,55,x0+x,180),'black',2)
 for i,f in enumerate(notes):
  x=x0+95+135*i
  d.rectangle((x-12,94,x+12,116),fill='white')
  d.text((x,105),str(f),font=ImageFont.truetype('arial.ttf',25),anchor='mm',fill='black')
  d.line((x,190,x,238),'black',3)
assert len(api['guitar_lines'](pair.crop((0,0,750,540)).convert('L')))==6
b=io.BytesIO()
pair.save(b,format='JPEG',quality=95)
url='data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
body=dict(part='기타',ids=[1],feedback=[None],method=0,images=[url],draft=[[[4,0,0,[[4,f,'']]] for f in [3,5,8,9]]])
def stub(data,**kwargs):
 return dict(pages=[dict(same=False,sure=True,reason='test',beats=[[4,0,0,[[4,f,'']]] for f in [3,5,7,9]])])
env['review']=stub
assert test(body)['pages'][0]['beats'][2][3][0][1]==7
assert test(body)['pages'][0]['held']
assert api['GUITAR_STATS']['calls']==1
assert api['GUITAR_STATS']['held']==1
print('PASS six lines, independent transcription, no duplicate review')

proposal=stub(None)['pages'][0]['beats']
hint=dict(focus='fret',events=[3],proposed=proposal)
assert 'unverifiedAlternative' not in api['guitar_hint'](hint,4)
def followup(data,**kwargs):
 assert data['hints'][0]['unverifiedAlternative']==proposal
 assert data['images'][0]!=api['guitar_image'](url,1)
 return stub(None)
env['review']=followup
assert test(dict(body,method=1,feedback=[hint]))['pages'][0]['focus']=='fret'
assert api['GUITAR_STATS']['feedback']==1
assert test(dict(body,feedback=None))['waiting']
try: api['guitar_hint'](dict(hint,focus='invalid'),1)
except Exception: pass
else: raise AssertionError('untrusted focus accepted')
print('PASS feedback, adaptive crop, blind isolation and legacy hold')

cached=test(dict(body,run='reopened'))['pages'][0]
assert cached['cached'] and cached['beats']==proposal
assert test(dict(body,run='reopened'))['pages'][0]['held']
assert api['GUITAR_STATS']['calls']==2
print('PASS no second vote or extra call for identical review')

def transcribe(data,**kwargs):
 assert data['direct'] and data['draft']==[[]] and kwargs['guitar_method']==0
 img=Image.open(io.BytesIO(base64.b64decode(data['images'][0].split(',')[1])))
 assert img.convert('L').crop((1600,5,2300,500)).getextrema()[0]>245
 return stub(None)
env['review']=transcribe
direct=test(dict(body,transcribe=True,draft=[[]]))['pages'][0]
assert direct['transcribed'] and direct['beats']==proposal and not direct['same']
try: test(dict(body,transcribe=True))
except ValueError: pass
else: raise AssertionError('GP data leaked to direct mode')
print('PASS direct transcription, blank comparison area and no input notes')

def with_context(data,**kwargs):
 assert data['contextMeter']==[4,4] and data['direct'] and data['draft']==[[]]
 im=Image.open(io.BytesIO(base64.b64decode(data['images'][0].split(',')[1])))
 assert im.size==(2320,1640)
 return dict(pages=[dict(same=False,sure=False,beats=[],reason='no evidence')])
env['review']=with_context
unknown=test(dict(body,transcribe=True,draft=[[]],context=dict(meter=[4,4],image=url)))['pages'][0]
assert not unknown['sure'] and not unknown['beats']
print('PASS marked context supplied without filling an uncertain bar')

whole=dict(whole='write',meters=[[4,4]]*64,images=[url]*64,issues=[])
api['validate_whole'](whole)
assert len(api['whole_payload'](whole))==12
result=api['whole_answer'](whole,dict(bars=[[i+1,':1 r'] for i in range(64)]))
assert len(result['bars'])==64
for invalid in [dict(checked=list(range(1,64)),issues=[]),dict(checked=list(range(1,65)),issues=[[65,'rest']])]:
 try: api['whole_answer'](dict(whole,whole='check'),invalid)
 except ValueError: pass
 else: raise AssertionError('incomplete check accepted')
print('PASS 64 measures, one whole-song input and strict complete audit')

audit=dict(whole,whole='check')
ids=list(range(1,65))
assert api['whole_answer'](audit,dict(checked=ids,issues=[[64,'unclear']]))['issues']==[[64,'detail']]
audit['perBar']=True
rows=[[i,'ok'] for i in ids]
assert api['whole_answer'](audit,dict(verdicts=rows))['issues']==[]
assert api['whole_answer'](audit,dict(verdicts=rows[:-1]+[[64,'rest']]))['issues']==[[64,'rest']]
for bad in (rows[1:],rows[:-1]+[[63,'ok']],rows[:-1]+[[64,'invalid']],rows[:-1]+[[64,[]]]):
 try: api['whole_answer'](audit,dict(verdicts=bad))
 except ValueError: pass
 else: raise AssertionError('invalid verdict accepted')
print('PASS uncertain measures retained, every verdict validated')

repair=dict(whole='write',meters=[[4,4]],images=[url],issues=[[1,'detail']],repair=[[1,':4 (17.1']],syntax=True)
api['validate_whole'](repair)
assert 'parser rejected' in api['whole_payload'](repair)[0]['text']
try: api['validate_whole'](dict(repair,repair=[[2,':4 (17.1']]))
except ValueError: pass
else: raise AssertionError('wrong local index accepted')
print('PASS isolated syntax repair')

refine=dict(repair,refine=['prior issue'],syntax=False)
api['validate_whole'](refine)
assert 'RIGHT failed GP' in api['whole_payload'](refine)[0]['text']
assert api['whole_answer'](refine,dict(bars=[[1,':1 8.3']],reasons=['slide']))['reasons']==['slide']
try: api['validate_whole'](dict(refine,refine=[]))
except ValueError: pass
else: raise AssertionError('missing history')
print('PASS paired repair with feedback')

meter=dict(whole='meter',meters=[[4,4]],images=[url],issues=[])
api['validate_whole'](meter)
assert len(api['whole_payload'](meter))==2
for value in (None,[6,8],[3,4]):
 assert api['whole_answer'](meter,dict(meter=value))['meter']==value
for bad in ([0,4],[3,0],[True,4],['3',4],[4,4,4]):
 try: api['whole_answer'](meter,dict(meter=bad))
 except Exception: continue
 raise AssertionError(bad)
print('PASS independent printed meter reading')
