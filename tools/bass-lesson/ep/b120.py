INTRO('노래 하나로 세계 일주','장르 고개 졸업 연주','p5','지난 시간에 라틴 거리를 걸었습니다. 아홉 역을 모두 지나왔습니다.|오늘은 졸업 연주입니다. 노래 하나를 들고 다섯 나라를 돌겠습니다.')
WARM('p4')
L='E E F G | G F E D | C C D E | E/1.5 d D/2 | E E F G | G F E D | C C D E | D/1.5 c C/2'; H='C G C G C G C G:C'
TK('가락은 그대로\n옷만 갈아입기','노래는 환희의 송가입니다. 아흔다섯 번째 시간에 줄 하나로 불렀던 그 노래죠.|오늘은 가락을 악기들에게 맡기고, 우리는 옷을 맡습니다.')
P('C/4 | G,/4 | C/4 | G,/4 | C/4 | G,/4 | C/4 | G,/2 C/2',H,'hymn',[(80,'먼저 원래 모습. 집주인만')],title='원래 모습',lead=L)
A='C/2 E/2 | G,/2 B,/2 | C/2 G,/2 | G,/2 D/2 | C/2 E/2 | G,/2 B,/2 | C E G C | G, B, C/2'
B2='Cs R G,s R | G,s R Ds R | Cs R G,s R | G, A, B, D | Cs R G,s R | G,s R Ds R | C D E C | G,s G,s C/2'
C2="C/1.5 c' g a g e | G,/1.5 g d e d b, | C/1.5 c' g a g e | G,/1.5 g d b, g, b, | C/1.5 c' g a g e | G,/1.5 g d e d b, | C/1.5 c g e c a, | G, B, C/2"
D2='c c c c c c c c | g, g, g, g, g, g, g, g, | c c c c c c c c | g, g, g, g, g, g, a, b, | c c c c c c c c | g, g, g, g, g, g, g, g, | c c c c c c a, a, | g, g, g, g, C/2'
E2='r c r c r c r c | r g, r g, r g, r g, | r c r c r c r c | r g, r g, g, a, b, d | c c r c r c r c | g, g, r g, r g, r g, | c c r c r c r c | g, g, b, b, C/2'
S('첫 나라, 천장이 높은 합창단.'); P(A,H,'hymn',[(80,'합창단의 낮은 목소리'),(80,'한 번 더')],title='합창단',lead=L)
S('둘째 나라, 쿵짝 트로트. 베토벤이 들으면 깜짝 놀라겠죠.'); P(B2,H,'trot',[(108,'통통하게 쿵짝'),(108,'한 번 더. 어깨도 같이')],title='쿵짝 송가',lead=L)
S('셋째 나라, 밤거리의 시티팝.'); P(C2,H,'city',[(88,'위층에서 내려오기'),(88,'한 번 더')],title='네온사인 송가',lead=L)
S('넷째 나라, 우르릉거리는 공연장.'); P(D2,H,'modern',[(112,'고르게 달리기'),(112,'한 번 더')],title='록 송가',lead=L,tone='pick')
S('다섯째 나라, 조명이 도는 댄스 무대.'); P(E2,H,'dance',[(112,'쿵 사이의 빰'),(112,'한 번 더')],title='댄스 송가',lead=L)
CHEER()
TK('세계 일주','이제 쉬지 않고 돕니다. 나라가 바뀔 때마다 네 박을 세어 드립니다. 여권 챙기세요.')
for nm,x,sty,b,tn in (('합창단',A,'hymn',84,'bass'),('트로트',B2,'trot',108,'bass'),('시티팝',C2,'city',92,'bass'),('록',D2,'modern',112,'pick'),('댄스',E2,'dance',112,'bass')): P(x,H,sty,[(b,'세계 일주. '+nm)],title='세계 일주',lead=L,once=True,tone=tn,keep=.4)
CHEER()
REC('p5',['가락은 그대로, 베이스가 옷을 정한다','장르는 어디를 치고 어디를 비우느냐','마음에 드는 나라에 자주 놀러 가기'])
FIN('p5','방금 여러분은 같은 노래를 다섯 번 새로 만드셨습니다. 베이스가 바뀌니 노래가 바뀌었죠.','다음 시간부터는 마지막 고개입니다. 이제 내 반주를 내가 짓습니다.')
