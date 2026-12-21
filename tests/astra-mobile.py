import base64, io, json, sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'pc-helper'))
import astra_processor as p

if sys.argv[1]=='input':
    buf=io.BytesIO()
    Image.new('RGB',(1500,540),'white').save(buf,'JPEG')
    print(json.dumps({'whole':'write','meters':[[4,4]],'images':['data:image/jpeg;base64,'+base64.b64encode(buf.getvalue()).decode()],'issues':[]}))
else:
    body=json.load(sys.stdin)
    def mock(url,key,data,timeout):
        assert url==p.API and key=='test-only' and data['model']=='gpt-6.3-astra' and not data['store']
        assert data['input'][0]['content'][1]['type']=='input_image'
        answer={'bars':[[1,':1 5.3']]} if body['whole']=='write' else {'checked':[1],'issues':[]}
        return None,{'model':p.MODEL,'status':'completed','output':[{'type':'message','content':[{'type':'output_text','text':json.dumps(answer)}]}]}
    print(json.dumps(p.process(body,'test-only',mock)))
