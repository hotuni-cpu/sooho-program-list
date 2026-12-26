"""Offline synthetic video and score. Never call a provider."""
import sys, tempfile, runpy, subprocess, io, base64
from pathlib import Path
from PIL import Image
import pypdfium2 as pdfium
sys.path.insert(0,'pc-helper')
import pdf_gp
helper=runpy.run_path('pc-helper/astra-review.py')
with tempfile.TemporaryDirectory() as root:
    clip=str(Path(root,'example.mp4'))
    subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=white:s=320x180:d=3','-an',clip],check=True)
    shots=helper['cover_samples'](clip)
    assert len(shots)==8
    helper['validate_song'](dict(images=shots,name='test',coverParts=True))
    buf=io.BytesIO()
    Image.new('RGB',(500,200),'white').save(buf,'PDF',save_all=True,append_images=[Image.new('RGB',(420,210),'white')])
    for i in [1,2]:
        path=Path(root,str(i))
        path.mkdir()
        def ask(job):
            assert 'sourcePages' in job.tools()[1]['inputSchema']['required']
            for k in [1,2]:
                job.invoke('open_pdf',dict(page=k))
            job.invoke('save_gp',dict(title='연습',artist='',bpm=120,tuning=[64,59,55,50,45,40],
                bars=[[4,4,[1,0,[1,i,0]]]],sourcePages=[i]))
        r=pdf_gp.run_pdf(dict(pdf=base64.b64encode(buf.getvalue()).decode(),part='일렉기타 '+str(i),coverPages=True),path,ask)
        with pdfium.PdfDocument(base64.b64decode(r['partPdf'])) as doc:
            assert len(doc)==1 and int(doc[0].get_size()[0])==[500,420][i-1]
        assert base64.b64decode(r['gp'])[:4]==b'PK\x03\x04'
    print('PASS video samples, separate PDFs and GP files')
