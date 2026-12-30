INTRO('명곡 이어 달리기','앙코르 고개 졸업 연주','p1','지난 시간에 캉캉을 추셨습니다. 이제 앙코르 고개의 마지막 날입니다.|아홉 곡 중에서 네 곡을 골라, 끊지 않고 이어 달립니다. 명곡 이어 부르기입니다.')
CHEER()
WARM('p4')
A='C/2 G,/2 | A,/2 Eo/2 | F,/2 C/2 | F,/2 G,/2 | C c b, G, g, g, | A, a, g, Eo eo eo | F, f, a, C c c | F, f, f, G, a, b,'; HA='C:G Am:Em F:C F:G C:G Am:Em F:C F:G'
LA="E/2 D/2 | C/2 B,/2 | A,/2 G,/2 | A,/2 B,/2 | C'/2 B/2 | A/2 G/2 | F/2 E/2 | F/2 G/2"
B2='C/2 G,/2 | A,/2 a, b, C | D/2 A,/2 | G,/2 g, a, b, d | C/2 G,/2 | A,/2 a, b, C | D/2 G,/2 | C/2 G,/2'; HB='C Am Dm G C Am Dm:G C'
LB_='E/1.5 g G/2 | E/1.5 d C/2 | D E G E | D/4 | E/1.5 g G/2 | E/1.5 d C/2 | D E D C | C/4'
C2='C G, C G, | C G, C G, | C G, C B, | C D E C | F, C F, C | C G, C G, | G, D G, B, | C G, C/2'; HC='C C C C F C G C'
LC='E E E/2 | E E E/2 | E G C/1.5 d | E/4 | F F F/1.5 f | F E E e e | G G F D | C/4'
D2='C G, C G, | C G, C G, | G, D G, D | g, a, b, d C/2 | C/2 d f e d | G G g a e f | D D d f e d | C&C\'/4'; HD='C C G G:C C C G C'
LD='C/2 d f e d | G G g a e f | D D d f e d | c g d e C/2 | R/4 | R/4 | R/4 | C/4'
S('첫 곡은 캐논. 여덟 음을 넓게, 그다음은 걸어서.'); P(A,HA,'pop',[(76,'첫 곡. 캐논'),(80,'한 번 더')],title='캐논',lead=LA)
S('둘째 곡, 꿈속의 고향. 캐논의 마지막 솔에서 숨을 내쉬면, 바로 노을입니다.'); P(B2,HB,'pop',[(76,'둘째 곡. 꿈속의 고향'),(80,'한 번 더')],title='꿈속의 고향',lead=LB_)
S('셋째 곡, 징글벨. 노을이 지고 눈이 옵니다. 발이 빨라집니다.'); P(C2,HC,'pop',[(84,'셋째 곡. 징글벨'),(92,'한 번 더')],title='징글벨',lead=LC)
S('마지막 곡, 캉캉. 앞은 받쳐 주고, 뒤는 앞으로 나가 춤을 춥니다. 끝은 두 음으로 활짝.'); P(D2,HD,'pop',[(80,'마지막 곡. 캉캉'),(88,'한 번 더')],title='캉캉',lead=LD)
TK('네 곡을\n한 번에','이어 달리기의 비밀은 바통입니다. 곡이 바뀌는 첫 박. 거기만 정확하면 아무도 넘어지지 않습니다.')
Z=' | '.join((A,B2,C2,D2)); HZ=' '.join((HA,HB,HC,HD)); LZ=' | '.join((LA,LB_,LC,LD))
P(Z,HZ,'pop',[(84,'명곡 이어 달리기')],title='앙코르 명곡',keep=1.2,once=True,lead=LZ)
CHEER(); S('한 번 더 나오랍니다. 이번에는 제 소리를 작게 줄이겠습니다. 노래는 그대로 있으니 믿고 치세요.')
P(Z,HZ,'pop',[(84,'앙코르. 여러분의 무대',.15)],title='앙코르 명곡',keep=1.2,once=True,lead=LZ)
CHEER()
REC('p5',['명곡의 바닥도 결국 같은 여섯 집','곡이 바뀌는 첫 박이 바통','받쳐 주기도 하고, 앞에 나서기도 한다'])
FIN('p1','삼백 년 전 노래부터 운동회 노래까지, 다 여러분 손에서 나왔습니다. 정말 멋졌습니다.','다음 시간부터는 음이 아니라, 음과 음 사이를 봅니다. 박자의 속살입니다.')
