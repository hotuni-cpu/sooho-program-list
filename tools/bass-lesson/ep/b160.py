INTRO('나의 작은 콘서트','백예순 번째 시간','p1','지난 시간에 세 곡을 골랐습니다. 오늘은 백예순 번째 시간. 여러분의 콘서트 날입니다.|손님이 한 명이어도, 한 명도 없어도 괜찮습니다. 오늘은 제가 손님입니다.')
CHEER()
WARM('p4')
A="C&E Do C Do | C&E E E/2 | G,&Do Do Do/2 | C&E G G/2 | C&E Do C Do | C&E E E/2 | G,&Do Do E Do | C&E/2 G,/2"; HA='C C G C C C G C:G'
B2="F,&A/2 G,&B/2 | A,&C'/2 B^,&D^'/2 | C^&E^'/2 B^,&D^'/2 | A,&C'/2 G,&B/2 | f, c f a a f c f, | g, d g b b g d g, | a, e^ a^ c' c' a^ e^ a, | g, d g b G/2"; HB='F:G Am:G C:G Am:G F G Am G'
C2="E/2 a, b, c d | E/1.5 c E/1.5 c | E/1.5 a, c a, f, c | A,/2.5 r R | Ao&E g a C'/2 | Ao&B a g E/2 | Do&A b a Go/2 | G,/2 b, d G,"; HC='Am Am Am:F Am Am Am Dm G'
D2="ct xt c'p xt ct ct c'p xt | a,t xt ap xt a,t a,t ap xt | f,t xt fp xt f,t f,t fp xt | g,t xt gp xt g,t a,h b, d | ct xt c'p xt ct ct c'p xt | a,t xt ap xt a,t a,t ap xt | f,t xt fp xt g,t g,t gp xt | C&C'/4"; HD='C Am F G C Am F:G C'
S('첫 곡, 비행기. 손님이 웃으면 성공입니다.'); P(A,HA,'solo',[(76,'첫 곡. 비행기'),(80,'한 번 더')],title='비행기')
S('둘째 곡. 창문을 열고, 물방울을 떨어뜨립니다.'); P(B2,HB,'solo',[(69,'둘째 곡. 창문과 물방울'),(72,'한 번 더')],title='창문과 물방울',ring=range(4,8))
S('셋째 곡. 백조가 지나가고, 산 위에서 노래합니다.'); P(C2,HC,'solo',[(69,'셋째 곡. 백조와 산'),(72,'한 번 더')],title='백조와 산')
S('마지막 곡, 일인 악단. 끝은 두 음으로 활짝 닫습니다.'); P(D2,HD,'solo',[(72,'마지막 곡. 일인 악단'),(80,'한 번 더')],title='일인 악단')
TK('콘서트 시작','휴대전화를 앞에 세워 두고, 녹화 단추를 누르세요. 십 년 뒤의 여러분이 볼 겁니다.|어깨를 내리고, 숨을 내쉬고. 첫 곡은 쉬운 곡입니다.')
Z=' | '.join((A,B2,C2,D2)); HZ=' '.join((HA,HB,HC,HD))
P(Z,HZ,'solo',[(74,'나의 작은 콘서트')],title='나의 작은 콘서트',keep=1.2,once=True,ring=range(12,16))
CHEER(); S('앙코르가 나왔습니다. 이번에는 정말로 여러분 혼자입니다. 저는 객석으로 내려갑니다.')
P(Z,HZ,'solo',[(74,'앙코르. 여러분의 무대',.15)],title='나의 작은 콘서트',keep=1.2,once=True,ring=range(12,16))
CHEER()
REC('p5',['바닥도, 노래도, 북도 내 손에 있다','쉬운 곡, 조용한 곡, 신나는 곡','틀려도 다음 첫 박에서 만난다'])
FIN('p1','줄 네 개로 여기까지 오셨습니다. 백예순 번을 함께 앉아 주셔서, 정말 고맙습니다.','이제 여러분은 혼자서도 밴드입니다. 그리고 누군가 옆에 앉으면, 더 좋은 밴드가 됩니다.')
