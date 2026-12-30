INTRO('네 가지 손맛','손맛 고개 졸업 연주','p1','지난 시간에 소리의 색을 배웠습니다. 오늘은 손맛 고개의 마지막 날입니다.|손바닥, 손가락, 피크, 엄지. 네 가지 손맛을 한 무대에 올립니다.')
WARM('p4')
TK('같은 네 집\n네 가지 맛','오늘은 코드가 똑같습니다. C, Am, F, G. 바뀌는 것은 오직 손입니다.|국수 하나로 비빔도 만들고 잔치도 만드는 것과 같습니다.')
A='C g c R c g | A, e a, R a, e | F, c f, R f, c | G, d g, R g, b, | C g c R c g | A, e a, R a, e | F, c f, G, d g, | C G, C R'
B2="C r. x. c g x. x. C | A, r. x. a, e x. x. A, | F, r. x. f, c x. x. F, | G, r. x. g, d x. x. G, | C r. x. c g x. x. c' r | A, r. x. a, e x. x. a r | F, r. x. f, G, r. x. g, | C G, C R"
C2='c! c c c! c c b,! b, | a,! a, a, a,! a, a, g,! g, | f,! f, f, f,! f, f, f,! f, | g,! g, g, g,! g, a, b, b, | c! c c c! c c b,! b, | a,! a, a, a,! a, a, g,! g, | f, f, f, f, g, g, g, g, | C G, C/2'
D2="Ct xt c'p r ct Gt | A,t xt ap r a,t Et | F,t xt fp r f,t Ct | G,t xt gp r g,t R | Ct xt c'p r ct Gt | A,t xt ap r a,t Et | F,t xt fp G,t xt gp | Ct C'p Ct R"
H='C Am F G C Am F:G C'
S('첫 번째 맛, 손바닥. 깔끔하고 구수한 맛입니다.'); P(A,H,'soul',[(80,'손날을 얹고 퍽퍽'),(80,'한 번 더. 셋째 박을 비우기')],title='손바닥의 맛',tone='pm')
S('두 번째 맛, 손가락과 툭. 쫄깃한 맛입니다.'); P(B2,H,'funk',[(63,'치도, 치도'),(63,'한 번 더. 툭은 작게')],title='툭의 맛')
S('세 번째 맛, 피크. 시원한 맛입니다.'); P(C2,H,'modern',[(96,'셋, 셋, 둘'),(96,'한 번 더. 고르게')],title='피크의 맛',tone='pick')
S('네 번째 맛, 엄지. 매콤한 맛입니다.'); P(D2,H,'funk',[(66,'똑 툭 딱'),(66,'한 번 더. 비우는 곳에서 웃기')],title='엄지의 맛')
CHEER()
EAR('어떤 손맛일까','소리만 듣고 손을 맞혀 보세요.',['손바닥/퍽퍽','엄지와 검지/똑딱'],1,"n:Ct C'p Ct C'p",'엄지와 검지였습니다. 똑, 딱.')
TK('손맛 무대','이제 이어서 가겠습니다. 바뀔 때마다 손을 바꿀 시간을 네 박씩 드립니다.')
P(A,H,'pop',[(76,'첫 무대. 손바닥')],title='무대 하나',tone='pm',once=True)
P(B2,H,'pop',[(76,'둘째 무대. 툭')],title='무대 둘',once=True)
P(C2,H,'pop',[(76,'셋째 무대. 피크')],title='무대 셋',tone='pick',once=True)
P(D2,H,'pop',[(76,'마지막 무대. 엄지')],title='무대 넷',once=True)
CHEER()
REC('p5',['코드가 같아도 손이 바뀌면 새 노래','노래에 어울리는 맛을 고른다','제일 좋아하는 맛 하나를 단골로'])
FIN('p1','네 가지 중에 제일 재미있던 것 하나를 고르세요. 그게 여러분의 단골 메뉴입니다.','다음 시간부터는 장르 여행입니다. 첫 역은, 트로트입니다.')
