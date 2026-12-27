from script import A,C,B,Eo,G,C3,D,POS,KO,BAP,Q,ANS,W4,W3
import subprocess
INK,LIME,HOT,YEL='#25330c','#a9cf46','#e4572e','#ffe04a'
def phrase(bars,labs=None,hot=()):
    """bars: [(notes, syl, chord)] → 말풍선 악보 + 타브"""
    n=len(bars); w=680; bw=w/n; o=[]; top=58; lo,hi=62,73; Y=lambda m:top+118-(max(lo,m)-lo)/(hi-lo)*84
    for i,(ns,syl,ch) in enumerate(bars):
        x=i*bw+4; ww=bw-8; o.append(f'<rect x="{x}" y="14" width="{ww}" height="166" rx="16" fill="#fff" stroke="{LIME}" stroke-width="2"/><path d="M{x+26} 179 l20 0 l-20 14z" fill="#fff" stroke="{LIME}" stroke-width="2"/><rect x="{x+27}" y="176" width="17" height="4" fill="#fff"/><text x="{x+12}" y="36" class="ch">{ch}</text>')
        pad=16; u=(ww-2*pad)/4; [o.append(f'<path d="M{x+pad+k*u} 46V170" stroke="#dfe8c4"/>') for k in range(5)]
        for q in (1,2,3): 0
        for s in range(6): o.append(f'<path d="M{x} {214+s*13}H{x+ww}" stroke="#8a9470"/>')
        o.append(f'<path d="M{x} 214V279M{x+ww} 214V279" stroke="{INK}" stroke-width="1.5"/>')
        t=0; j=0
        for m,b in ns:
            if m:
                x0=x+pad+t*u+2; x1=x+pad+(t+b)*u-3; y=Y(m); s,f=POS[m]; h=(i,j) in hot; c=HOT if h else INK; sy=syl[j] if j<len(syl) else ''; j+=1
                o.append(f'<rect x="{x0}" y="{y-13}" width="{x1-x0}" height="26" rx="{min(10,(x1-x0)/2)}" fill="{c}"/>')
                o.append(f'<text x="{(x0+x1)/2 if x1-x0>=26 else (x0+x1)/2}" y="{y+6 if x1-x0>=26 else y-17}" text-anchor="middle" class="sy" fill="{"#fff" if x1-x0>=26 else INK}">{sy}</text>')
                o.append(f'<rect x="{x0+1}" y="{214+(s-1)*13-7}" width="13" height="14" fill="#fff"/><text x="{x0+7.5}" y="{214+(s-1)*13+5}" text-anchor="middle" class="tb" fill="{c}">{f}</text><text x="{x0+7.5}" y="296" text-anchor="middle" class="nt">{KO[m]}</text>')
            t+=b
    return f'<svg viewBox="0 0 {w} 302" class="ph">{"".join(o)}</svg>'
def board(P,barre=None):
    X=lambda f:44+(f-3+.5)*78; Y=lambda s:16+(s-1)*20; o=['<rect x="0" y="0" width="672" height="150" rx="10" fill="#3b2519"/>']
    for f in range(3,12): o.append(f'<path d="M{44+(f-3)*78} 10V122" stroke="#b9b3a4" stroke-width="3"/>')
    for s in range(1,7): o.append(f'<path d="M44 {Y(s)}H672" stroke="#d8d3c6" stroke-width="{1+s*.35}"/><text x="24" y="{Y(s)+4}" class="fb" text-anchor="middle">{s}</text>')
    for f in range(3,11): o.append(f'<text x="{X(f)}" y="142" class="fb" text-anchor="middle">{f}</text>')
    if barre: o.append(f'<rect x="{X(5)-14}" y="4" width="28" height="124" rx="14" fill="{LIME}" opacity=".4"/>')
    for s,f,l,k in P: c,i={'a':(LIME,INK),'b':(HOT,'#fff'),'y':(YEL,INK)}[k]; o.append(f'<circle cx="{X(f)}" cy="{Y(s)}" r="10.5" fill="{c}" stroke="#fff" stroke-width="1.5"/><text x="{X(f)}" y="{Y(s)+4}" text-anchor="middle" font-size="11.5" font-weight="900" fill="{i}">{l}</text>')
    return f'<svg viewBox="0 0 672 150" class="bd">{"".join(o)}</svg>'
def les(n,name,idea,body): return f'<section><header><b>{n}</b><h2>{name}</h2></header>{body}<p class="idea">{idea}</p></section>'
def talk(*r): return '<table><tr><th>이렇게 쳤다면</th><th>선생님이 하는 말</th></tr>'+''.join(f'<tr><td>{a}</td><td>{b}</td></tr>' for a,b in r)+'</table>'
P=lambda *s:''.join(f'<p>{x}</p>' for x in s)
BUSY=[(x,.5) for x in (A,C,A,C,A,A,C,A)]; WE=[(A,.5),(C,.5),(Eo,2),(None,1)]
cover=f'''<section class="cover"><div class="big"><p>일렉 솔로 1장</p><h1>멜로디는<br>말이다</h1><p class="sub">코드는 오래 쳤는데 솔로는 무엇을 쳐야 할지 모르는 분께</p></div>
{phrase([(BAP,'밥먹었어','Am')])}
<div class="two"><div><h3>말풍선 악보 읽는 법</h3>{P('막대 하나가 음 하나입니다. <b>길이</b>는 끄는 시간, <b>높이</b>는 음의 높낮이, <b>글자</b>는 속으로 할 말입니다.','아래 여섯 줄은 타브입니다. 맨 위가 가장 얇은 1번 줄이고, 숫자는 누르는 플랫입니다.')}</div>
<div><h3>연습하는 순서</h3>{P('① 입으로 말합니다. ② 그 말투대로 칩니다. ③ 녹음해서 듣습니다.','하루에 한 레슨이면 됩니다. 앰프는 깨끗한 소리(클린)로 맞추세요.')}</div></div></section>'''
L=[les(1,'한 음으로 말하기','멜로디는 음보다 말투가 먼저다',
 P('음은 1번 줄 5플랫, <b>라</b> 하나만 씁니다. 먼저 네 번을 똑같은 간격으로 쳐 보세요. 로봇이 말하는 것 같습니다.')+phrase([([(A,1)]*4,'밥먹었어','로봇')])+P('이번에는 입으로 「밥, 먹었어?」 하고, 그 말투대로 칩니다. 음은 같은데 간격만 바뀝니다.')+phrase([(BAP,'밥먹었어','사람')])
 +talk(('네 음의 간격이 똑같다','「밥」 뒤에 틈을 두고, 「먹었어」는 붙여 보세요.'),('네 번이 아니다','글자 하나에 한 번씩입니다. 밥, 먹, 었, 어.'),('다른 말투로 들린다','괜찮습니다. 간격이 서로 다르면 말처럼 들립니다.'))+P('<b>해 보기</b> &nbsp; 「집에 가자」, 「배고파 죽겠네」도 라 하나로 쳐 보세요.')),
les(2,'두 음으로 묻고 답하기','끝나는 자리가 질문과 대답을 가른다',
 P('같은 줄 8플랫, <b>도</b>를 더합니다. 도에서 끝나면 물어본 것 같고, 라로 내려오면 대답한 것 같습니다.')+board([(1,5,'라','a'),(1,8,'도','b')])+phrase([(Q,'밥먹었어','질문 (도에서 끝)'),(ANS,'응먹었어','대답 (라에서 끝)')],hot={(0,3),(1,3)})
 +talk(('도에서 끝났다','저한테 되물으셨네요. 대답하려면 라로 내려오세요.'),('라로 끝났다','말이 끝났습니다. 그 전에 무엇을 쳤든 대답입니다.'))+P('<b>둘이서 해 보기</b> &nbsp; 한 사람은 도에서 끝내고, 다른 사람은 라로 끝냅니다. 밴드에서 바로 할 수 있습니다.','<b>왜 그럴까요?</b> &nbsp; 반주가 Am일 때 라는 코드의 뿌리 음입니다. 그래서 돌아온 느낌이 가장 강합니다.')),
les(3,'입 다물기','쉬는 것도 연주다',
 P('쉬지 않고 치면 스케일 연습처럼 들립니다. 앞의 세 음만 남기고 다 지워 보세요. 새로 넣은 것은 없습니다.')+phrase([(BUSY,'','쉬지 않고')])+phrase([(W4,'있잖아','Am'),([(None,4)],'','비워 두기')])
 +talk(('둘째 마디에서도 쳤다','못 참으신 겁니다. 이번에는 손을 줄에서 떼고 있어 보세요.'),('둘째 마디를 비웠다','앞에 한 말이 그 사이에 남아 있습니다.'))+P('<b>해 보기</b> &nbsp; 평소 부르시는 노래를 떠올리고, 숨 쉬는 곳에 표시해 보세요. 솔로도 거기서 쉬면 됩니다.')),
les(4,'같은 말 두 번 하기','두 번 들려줘야 바꾼 것이 들린다',
 P('쉰 다음에 할 말은 새로 생각하지 않습니다. 같은 말을 한 번 더 하고, 세 번째는 끝만 2번 줄 8플랫 <b>솔</b>로 바꿉니다.')+board([(1,5,'라','a'),(1,8,'도','a'),(2,8,'솔','b')])+phrase([(W4,'있잖아','한 번'),(W4,'있잖아','두 번'),(W3,'배고파','끝만 바꿔서')],hot={(2,2)})
 +talk(('두 번째가 달라졌다','새로운 말을 하셨습니다. 심심할 만큼 똑같이 해 보세요.'),('두 말이 붙었다','가운데에서 한 박 쉬어 보세요.'),('세 번째 끝이 솔이다','귀가 번쩍 뜨입니다. 앞에서 두 번 똑같이 했기 때문입니다.'))+P('<b>해 보기</b> &nbsp; 좋아하는 노래의 첫 두 줄을 비교해 보세요. 똑같은 곳과 바뀐 곳을 찾으면 됩니다.')),
les(5,'코드에서 한 음 꺼내기','코드가 바뀌면 앉을 자리도 바뀐다',
 P('라와 도는 새로운 자리가 아닙니다. 늘 잡던 5플랫 Am 바레의 얇은 세 줄이 라, 미, 도입니다.')+board([(1,5,'라','y'),(2,5,'미','y'),(3,5,'도','y'),(4,7,'라','a'),(5,7,'미','a'),(6,5,'라','a')],1)+P('코드가 G로 바뀌면 이 셋은 모두 G 코드 밖의 음이 됩니다. 라에서 두 칸 올린 <b>시</b>로 옮기면 자리에 앉습니다.')+board([(1,7,'시','b'),(2,8,'솔','b'),(3,7,'레','b')])
 +'''<table><tr><th>코드</th><th>오래 머물기 좋은 음</th><th>1장에서 쓴 자리</th></tr><tr><td>Am</td><td>라, 도, 미</td><td>1번 줄 5플랫 라</td></tr><tr><td>F</td><td>파, 라, 도</td><td>1번 줄 5플랫 라</td></tr><tr><td>C</td><td>도, 미, 솔</td><td>2번 줄 5플랫 미</td></tr><tr><td>G</td><td>솔, 시, 레</td><td>1번 줄 7플랫 시</td></tr></table>'''+P('지나가는 음은 편하게 치세요. <b>오래 머무는 음만</b> 지금 코드 안에서 고르면 됩니다.','<b>해 보기</b> &nbsp; Am 한 마디, G 한 마디를 녹음해 틀어 놓고, 한 마디에 한 음씩만 칩니다. 라, 그다음 시.')),
les(6,'네 마디 말하기','외운 솔로가 아니라, 하고 싶은 말이다',
 P('다섯 가지를 모두 모읍니다. 한마디 하고, 또 하고, 끝을 바꾸고, 길게 앉습니다. 빠르기는 한 박에 0.8초쯤(♩=72)입니다.')+phrase([(W4,'있잖아','Am'),(W4,'있잖아','F'),(WE,'오늘은','C'),([(B,4)],['좋다'],'G')],hot={(0,2),(1,2),(2,2),(3,0)})
 +P('익숙해지면 빨간 끝 음 <b>라, 라, 미, 시</b>만 지키고 사이는 마음대로 채웁니다. 이런 모습도 됩니다.')+phrase([([(A,.5),(C,.5),(A,1),(None,.5),(G,.5),(A,1)],'','Am'),([(A,.5),(C,.5),(A,1),(None,.5),(C,.5),(A,1)],'','F'),([(A,.5),(C,.5),(A,.5),(G,.5),(Eo,2)],'','C'),([(G,.5),(A,.5),(B,3)],'','G')],hot={(0,4),(1,4),(2,4),(3,2)})
 +'''<h3>스스로 확인하기</h3><ul class="chk"><li>입으로 먼저 말해 보고 쳤다</li><li>쉬는 곳이 있었다</li><li>같은 말을 두 번 했다</li><li>코드마다 끝 음이 제자리에 앉았다</li><li>녹음해서 들어 봤다</li></ul>''')]
css='''@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font:400 12pt/1.6 "Noto Sans CJK KR",sans-serif;color:#25330c;word-break:keep-all}
section{width:210mm;height:297mm;padding:15mm 16mm 26mm;position:relative;break-after:page;overflow:hidden;background:#fbfdf3}p{margin:0 0 2mm}section>*+*{margin-top:5.5mm}
header{display:flex;align-items:center;gap:5mm;margin:-15mm -16mm 0;padding:7mm 16mm;background:#a9cf46}header b{font:900 30pt/1 "Noto Sans CJK KR";}h2{margin:0;font:900 23pt/1.1 "Noto Sans CJK KR"}h3{margin:0 0 2mm;font:900 13pt/1.3 "Noto Sans CJK KR"}
.ph,.bd{display:block;width:100%}.bd{width:88%;margin-inline:auto}.ch{font:700 13px "Noto Sans CJK KR";fill:#5d7420}.sy{font:900 15px "Noto Sans CJK KR"}.tb{font:900 14px "Noto Sans CJK KR"}.nt{font:700 11px "Noto Sans CJK KR";fill:#5d7420}.fb{font:700 11px "Noto Sans CJK KR";fill:#e9dfc8}
table{border-collapse:collapse;width:100%;font-size:11pt}th{text-align:left;background:#e3efbd;padding:1.8mm 3mm;font-weight:700}td{padding:1.8mm 3mm;border-bottom:1px solid #d3e0ab}td:first-child{width:36%;font-weight:700}
.idea{position:absolute;left:0;right:0;bottom:0;margin:0;padding:5mm 16mm;background:#25330c;color:#fff;font:900 15pt/1.3 "Noto Sans CJK KR"}
.cover{background:#a9cf46;padding-top:26mm}.cover h1{margin:3mm 0 5mm;font:900 62pt/1.12 "Noto Sans CJK KR"}.big p{font-weight:700;font-size:15pt}.cover .two{display:grid;grid-template-columns:1fr 1fr;gap:9mm}.cover .nt,.cover .ch{fill:#25330c}.cover .ph{background:#fbfdf3;border-radius:5mm;padding:4mm}
.chk{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:1.5mm 6mm}.chk li::before{content:"";display:inline-block;width:4mm;height:4mm;border:1.5px solid #25330c;border-radius:1mm;margin-right:2.5mm;vertical-align:-.6mm}'''
open('book.html','w').write(f'<!doctype html><html lang="ko"><meta charset="utf-8"><title>일렉 솔로 1장 교재</title><style>{css}</style>{cover}{"".join(L)}</html>')
subprocess.run(['google-chrome','--headless','--no-sandbox','--disable-gpu','--no-pdf-header-footer','--print-to-pdf=일렉 솔로 1장 교재.pdf','book.html'],stderr=subprocess.DEVNULL)
