import sys,prac,cv2,eng
for n in range(int(sys.argv[1]),int(sys.argv[2])+1):
    P=prac.load(f'{n:02d}'); im=prac.opener(P,dict(k='open',txt=P['sub']),1,9,eng.Clip(P['vid'],.45,1)) if 0 else None
    c=eng.Clip(P['vid'],.45,1); a=cv2.cvtColor(c.get(1,9),cv2.COLOR_BGR2BGRA); z=prac.cairo.ImageSurface.create_for_data(memoryview(a).cast('B'),prac.cairo.FORMAT_RGB24,1920,1080); x=prac.cairo.Context(z)
    prac.text(x,f'타브 연습 {n}',960,400,96,prac.LIME,'c','Black'); eng.font(x,170); s=170*min(1,1700/x.text_extents(P['title'])[4]); prac.text(x,P['title'],960,620,s,prac.rgbW,'c','Black'); z.flush()
    cv2.imwrite(f'/home/claude/sooho-program-list/solo9/solo-{60+n}.jpg',cv2.resize(a[:,:,:3],(640,360),interpolation=cv2.INTER_AREA),[1,86])
