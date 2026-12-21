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
body=dict(part='기타',ids=[1],method=0,images=[url],draft=[[[4,0,0,[[4,f,'']]] for f in [3,5,8,9]]])
def stub(data,**kwargs):
 return dict(pages=[dict(same=False,sure=True,reason='test',beats=[[4,0,0,[[4,f,'']]] for f in [3,5,7,9]])])
env['review']=stub
assert test(body)['pages'][0]['beats'][2][3][0][1]==7
assert test(body)['pages'][0]['held']
assert api['GUITAR_STATS']['calls']==1
assert api['GUITAR_STATS']['held']==1
print('PASS six lines, independent transcription, no duplicate review')
