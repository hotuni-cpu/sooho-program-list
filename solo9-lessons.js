/* 9번 일렉 솔로 레슨 — 교재. 새 레슨은 LESSONS 에 한 덩어리 더 넣으면 된다.
   단계 하나 = 말하기(say) → 시범(demo) → 듣기(listen) 또는 퀴즈(quiz) → 판단(judge) → 답(cases)
   음은 [줄, 프렛, 박]. 쉼은 [0, 0, 박]. judge 는 기기가 들은 음(n)만 보고 경우의 이름을 고른다.
   cases 의 글은 AI 가 없을 때 그대로 말하고, AI 가 있을 때는 AI 에게 「가르칠 뜻」으로 준다. */
(function (root) {
  'use strict';
  var OPEN = [0, 64, 59, 55, 50, 45, 40], midi = function (s, f) { return OPEN[s] + f; };
  var KO = ['도', '도♯', '레', '레♯', '미', '파', '파♯', '솔', '솔♯', '라', '라♯', '시'], ko = function (m) { return KO[((m % 12) + 12) % 12]; };
  var RA = [1, 5], DO = [1, 8], SI = [1, 7], MI = [2, 5], SOL = [2, 8], DO3 = [3, 5], RE = [3, 7];
  var A = 69, C = 72, B = 71, E = 64, G = 67, C3 = 60, D = 62;
  var pc = function (m) { return ((m % 12) + 12) % 12; }, is = function (n, m) { return !!n && pc(n.midi) === pc(m); };
  var last = function (n) { return n[n.length - 1]; };
  var gaps = function (n) { var g = []; for (var i = 1; i < n.length; i++) g.push(n[i].start - n[i - 1].start); return g; };
  var shape = function (n) { var g = gaps(n), s = g.reduce(function (a, b) { return a + b; }, 0) || 1; return g.map(function (x) { return x / s; }); };
  var near = function (a, b, tol) { return a.length === b.length && a.every(function (x, i) { return Math.abs(x - b[i]) <= tol; }); };
  var even = function (n) { var g = gaps(n), m = g.reduce(function (a, b) { return a + b; }, 0) / g.length; return g.every(function (x) { return Math.abs(x - m) < m * 0.17; }); };
  var seq = function (n, w) { return n.length === w.length && n.every(function (x, i) { return is(x, w[i]); }); };
  var only = function (n, w) { return n.every(function (x) { return w.some(function (m) { return is(x, m); }); }); };
  var inBar = function (n, b) { return n.filter(function (x) { return x.bar === b; }); };
  var NONE = { again: 1, say: '아무 소리도 못 들었습니다. 기타 볼륨과 앰프를 확인하고, 이 기기를 앰프 가까이에 놓아 보세요. 다시 해 보겠습니다.' };
  var AM = { style: 'ballad', chords: ['Am'] }, BLUES = { style: 'blues', chords: ['Am'] }, FOUR = { style: 'ballad', chords: ['Am', 'F', 'C', 'G'] };

  var LESSONS = [
    { id: 'c1l1', name: '한 음으로 말하기', idea: '멜로디는 음보다 말투가 먼저입니다.', steps: [
      { id: 'one', back: AM, say: '오늘은 음을 하나만 쓰겠습니다. 1번 줄 5플랫, 라입니다. 듣고 한 번만 쳐 보세요.', demo: [[1, 5, 3]], show: [RA], listen: { gap: 1.5 },
        judge: function (n) { return !is(n[0], A) ? 'wrong' : n.length > 1 ? 'many' : 'ok'; },
        cases: { ok: { say: '네, 라가 또렷하게 들렸습니다. 이 음 하나로 말을 해 보겠습니다.' }, many: { say: '라는 맞습니다. 한 번보다 많이 들렸지만 괜찮습니다. 이제 이 음으로 말을 해 보겠습니다.' },
          wrong: { again: 1, say: '{first} 소리가 났습니다. 불이 켜진 1번 줄 5플랫, 라를 눌러 보세요.' } } },
      { id: 'bap', back: AM, say: '입으로 「밥, 먹었어?」 해 보세요. 그 말투 그대로 네 번 칩니다. 이렇게요.', demo: [[1, 5, 1], [1, 5, 0.5], [1, 5, 0.5], [1, 5, 2]], show: [RA], listen: { gap: 1.7 },
        judge: function (n) { return !only(n, [A]) ? 'wrong' : n.length !== 4 ? 'count' : even(n) ? 'robot' : gaps(n)[0] > gaps(n)[1] * 1.25 ? 'ok' : 'other'; },
        cases: { ok: { say: '방금 저한테 물어보신 것 같았습니다. 「밥」 뒤에 틈을 두고 「먹었어」는 붙이셨습니다.' },
          robot: { again: 1, say: '네 음의 간격이 똑같아서 로봇이 묻는 것 같습니다. 「밥」 뒤에 틈을 조금 두고, 「먹었어」는 붙여 보세요.' },
          count: { again: 1, say: '{count}번 들렸습니다. 밥, 먹, 었, 어, 네 글자에 한 번씩 쳐 보세요.' },
          other: { say: '저와는 다른 말투지만, 간격이 서로 달라서 말처럼 들립니다. 그게 중요합니다.' },
          wrong: { again: 1, say: '중간에 다른 음이 섞였습니다. 이번에는 라만 쓰고 리듬에만 신경 써 보세요.' } } },
      { id: 'free', back: AM, say: '이번에는 하고 싶은 말을 속으로 하면서 쳐 보세요. 음은 그대로 라 하나입니다. 말은 마음대로 고르세요.', show: [RA], listen: { gap: 2 },
        judge: function (n) { return !only(n, [A]) ? 'wrong' : n.length < 2 ? 'short' : n.length > 3 && even(n) ? 'robot' : 'ok'; },
        cases: { ok: { say: '아까와 음은 똑같은데 전혀 다른 말로 들렸습니다. 음 하나로 두 가지 말을 하신 겁니다.' },
          short: { again: 1, say: '한 음은 아직 외마디입니다. 두세 글자 넘는 말로 해 보세요. 「집에 가자」도 좋습니다.' },
          robot: { again: 1, say: '간격이 모두 같습니다. 입으로 먼저 말해 보고, 말이 쉬는 곳에서 손도 쉬어 보세요.' },
          wrong: { say: '다른 음도 쓰셨네요. 말은 됐습니다. 다만 이 레슨에서는 라 하나로도 말이 된다는 것만 기억해 주세요.' } } } ] },

    { id: 'c1l2', name: '두 음으로 묻고 답하기', idea: '어디에서 끝나느냐가 질문과 대답을 가릅니다.', steps: [
      { id: 'answer', back: BLUES, say: '라와 도, 두 음만 씁니다. 1번 줄 5플랫과 8플랫입니다. 제가 물을 테니 기타로 대답해 보세요.', demo: [[1, 5, 1], [1, 5, 0.5], [1, 5, 0.5], [1, 8, 2]], show: [RA, DO], listen: { gap: 1.8 },
        judge: function (n) { return !only(n, [A, C]) ? 'wrong' : is(last(n), C) ? 'question' : n.length < 2 ? 'short' : 'ok'; },
        cases: { ok: { say: '대답으로 들립니다. 라로 내려와서 말이 끝났습니다.' }, question: { again: 1, say: '저한테 되물으셨네요. 도에서 끝나면 말이 공중에 떠 있습니다. 이번에는 라로 끝내 보세요.' },
          short: { say: '짧게 「응」 하셨네요. 라로 끝났으니 그것도 대답입니다.' }, wrong: { again: 1, say: '두 음 밖의 소리가 섞였습니다. 불이 켜진 라와 도만 써 보세요.' } } },
      { id: 'ask', back: BLUES, say: '이번에는 저한테 물어봐 주세요. 도에서 끝내면 질문이 됩니다. 제가 대답하겠습니다.', show: [RA, DO], listen: { gap: 1.8 },
        judge: function (n) { return !only(n, [A, C]) ? 'wrong' : is(last(n), C) ? 'ok' : 'closed'; }, after: { ok: [[1, 8, 0.5], [1, 8, 0.5], [1, 5, 2]] },
        cases: { ok: { say: '질문으로 들렸습니다. 제 대답입니다.' }, closed: { again: 1, say: '라로 끝나서 혼자 묻고 혼자 답하신 셈입니다. 마지막만 도로 올려 보세요.' }, wrong: { again: 1, say: '다른 음이 섞였습니다. 라와 도만 쓰고, 도에서 끝내 보세요.' } } },
      { id: 'quiz', back: BLUES, say: '귀로 맞혀 보세요. 두 가지를 들려드립니다. 어느 쪽이 대답인가요?', demo: [[1, 8, 0.5], [1, 5, 0.5], [1, 8, 2], [0, 0, 1], [1, 5, 0.5], [1, 8, 0.5], [1, 5, 2]], hide: 1, quiz: { opts: ['첫 번째', '두 번째'], ans: 1 },
        cases: { ok: { say: '맞습니다. 두 번째는 라로 내려와서 끝났습니다.' }, no: { again: 1, say: '첫 번째는 도에서 끝나서 아직 뜬 느낌입니다. 끝 음만 집중해서 다시 들어 보세요.' } } } ] },

    { id: 'c1l3', name: '입 다물기', idea: '쉬는 것도 연주입니다.', steps: [
      { id: 'fill', back: AM, say: '라와 도로 두 마디 동안 쉬지 말고 계속 쳐 보세요. 네 박을 세고 시작합니다.', show: [RA, DO], listen: { bars: 2 },
        judge: function (n) { return n.length < 6 ? 'few' : 'ok'; },
        cases: { ok: { say: '{count}번 치셨습니다. 숨을 안 쉬고 말하는 사람 같았습니다. 이 느낌을 기억해 두세요.' }, few: { say: '벌써 쉬면서 치셨네요. 좋은 버릇입니다. 이번에는 일부러 더 비워 보겠습니다.' } } },
      { id: 'rest', back: AM, say: '이번에는 첫 마디에만 네 음 정도 치세요. 둘째 마디는 손을 떼고 듣기만 합니다.', show: [RA, DO], listen: { bars: 2 },
        judge: function (n) { return inBar(n, 1).length > 1 ? 'leak' : inBar(n, 0).length > 6 ? 'many' : 'ok'; },
        cases: { ok: { say: '둘째 마디를 비우셨습니다. 앞에 친 말이 그 사이에 남아 있습니다.' }, leak: { again: 1, say: '둘째 마디에서 {bar2}번 더 치셨습니다. 못 참으신 겁니다. 이번에는 손을 줄에서 떼고 있어 보세요.' },
          many: { say: '둘째 마디는 잘 쉬셨습니다. 첫 마디는 {bar1}번이라 조금 바빴습니다. 네 번이면 충분합니다.' } } },
      { id: 'feel', back: AM, say: '방금 두 번 가운데 어느 쪽이 더 노래처럼 들리셨나요?', quiz: { opts: ['계속 친 쪽', '비운 쪽'], ans: 1, soft: 1 },
        cases: { ok: { say: '더 적게 치셨는데도 더 노래 같았습니다. 듣는 사람은 쉬는 동안 앞의 말을 알아듣습니다.' }, no: { say: '그렇게 느끼실 수 있습니다. 다만 부르시는 노래를 떠올려 보세요. 숨 쉬는 곳이 꼭 있습니다.' } } } ] },

    { id: 'c1l4', name: '같은 말 두 번 하기', idea: '두 번 들려줘야 바꾼 것이 들립니다.', steps: [
      { id: 'word', back: BLUES, say: '짧은 말 하나를 정하겠습니다. 라, 도, 라. 듣고 따라 쳐 보세요.', demo: [[1, 5, 0.5], [1, 8, 0.5], [1, 5, 2]], show: [RA, DO], listen: { gap: 1.6 },
        judge: function (n) { return seq(n, [A, C, A]) ? 'ok' : 'wrong'; },
        cases: { ok: { say: '그대로 들렸습니다. 이 말을 기억해 두세요.' }, wrong: { again: 1, say: '저는 {heard} 순서로 들었습니다. 라, 도, 라입니다. 천천히 다시 해 보세요.' } } },
      { id: 'twice', back: BLUES, say: '똑같은 말을 두 번 하세요. 라 도 라, 잠깐 쉬고, 라 도 라.', demo: [[1, 5, 0.5], [1, 8, 0.5], [1, 5, 1], [0, 0, 1], [1, 5, 0.5], [1, 8, 0.5], [1, 5, 1]], show: [RA, DO], listen: { gap: 2.4 },
        judge: function (n) { if (!seq(n, [A, C, A, A, C, A])) return n.length < 5 ? 'once' : 'differ'; var g = gaps(n); return g[2] < Math.max(g[0], g[1]) * 1.15 ? 'norest' : near(shape(n.slice(0, 3)), shape(n.slice(3)), 0.16) ? 'ok' : 'rhythm'; },
        cases: { ok: { say: '두 번이 똑같았습니다. 듣는 사람은 이제 이 말을 외웠습니다.' }, once: { again: 1, say: '한 번으로는 아직 못 외웁니다. 쉬었다가 같은 말을 한 번 더 해 주세요.' },
          differ: { again: 1, say: '두 번째가 달라졌습니다. 새로운 말을 하신 셈입니다. 심심할 만큼 똑같이 해 보세요.' }, norest: { again: 1, say: '두 말이 붙어서 한 문장이 됐습니다. 가운데에서 한 박 쉬어 보세요.' },
          rhythm: { say: '음은 똑같고 리듬이 조금 달랐습니다. 다음에는 리듬까지 똑같이 해 보세요.' } } },
      { id: 'twist', back: BLUES, say: '이제 두 번 하고, 세 번째는 끝만 바꿉니다. 마지막 음을 2번 줄 8플랫, 솔로 가세요.', demo: [[1, 5, 0.5], [1, 8, 0.5], [1, 5, 1], [0, 0, 1], [1, 5, 0.5], [1, 8, 0.5], [1, 5, 1], [0, 0, 1], [1, 5, 0.5], [1, 8, 0.5], [2, 8, 2]], show: [RA, DO, SOL], listen: { gap: 2.6 },
        judge: function (n) { return seq(n, [A, C, A, A, C, A, A, C, G]) ? 'ok' : is(last(n), G) ? 'near' : n.length < 8 ? 'short' : 'end'; },
        cases: { ok: { say: '세 번째에서 귀가 번쩍 뜨였습니다. 앞에서 두 번 똑같이 하셨기 때문입니다.' }, near: { say: '끝을 솔로 바꾼 것은 맞습니다. 앞의 두 번을 더 똑같이 하면 그 솔이 훨씬 크게 들립니다.' },
          short: { again: 1, say: '세 번째까지 다 못 들었습니다. 같은 말 두 번, 그리고 끝만 바꾼 한 번입니다.' }, end: { again: 1, say: '마지막이 {last}로 끝났습니다. 세 번째 끝만 2번 줄 8플랫, 솔로 가 보세요.' } } } ] },

    { id: 'c1l5', name: '코드에서 한 음 꺼내기', idea: '코드가 바뀌면 앉을 자리도 바뀝니다.', steps: [
      { id: 'barre', back: AM, say: '늘 잡으시던 5플랫 Am 바레를 잡으세요. 그대로 1번, 2번, 3번 줄을 하나씩 쳐 보세요. 라, 미, 도입니다.', demo: [[1, 5, 1], [2, 5, 1], [3, 5, 2]], show: [RA, MI, DO3], listen: { gap: 1.8 },
        judge: function (n) { return !only(n, [A, E, C3]) ? 'wrong' : [A, E, C3].every(function (m) { return n.some(function (x) { return is(x, m); }); }) ? 'ok' : 'miss'; },
        cases: { ok: { say: '세 음 다 들었습니다. 새로 배운 자리가 아닙니다. 늘 잡던 코드 안에 솔로의 첫 음이 들어 있었습니다.' }, miss: { again: 1, say: '{heard}만 들렸습니다. 얇은 줄 세 개를 하나씩 따로 쳐 보세요.' }, wrong: { again: 1, say: '다른 음이 섞였습니다. 바레를 잡은 채로 얇은 줄 세 개만 하나씩 쳐 보세요.' } } },
      { id: 'quiz', back: { style: 'ballad', chords: ['G'] }, say: '퀴즈입니다. 라, 미, 도 가운데 G 코드 안에 들어 있는 음은 무엇일까요?', quiz: { opts: ['라', '미', '도', '없다'], ans: 3 },
        cases: { ok: { say: '맞습니다. G는 솔, 시, 레로 되어 있습니다. 세 음 가운데 하나도 없습니다.' }, no: { again: 1, say: '아닙니다. G는 솔, 시, 레로 되어 있습니다. 이 셋과 비교해서 다시 골라 보세요.' } } },
      { id: 'sit', back: { style: 'ballad', chords: ['G'] }, say: '코드가 G일 때 라를 길게 끌면 이렇습니다. 여기서 두 칸 올려, 1번 줄 7플랫에 앉아 보세요.', demo: [[1, 5, 4]], show: [SI], listen: { gap: 1.7 },
        judge: function (n) { return is(last(n), B) ? 'ok' : is(last(n), A) ? 'stay' : 'wrong'; },
        cases: { ok: { say: '시입니다. G 코드 안의 음이라서 자리에 앉은 느낌이 납니다.' }, stay: { again: 1, say: '아직 라에 계십니다. 두 칸 위, 7플랫으로 옮겨 보세요.' }, wrong: { again: 1, say: '{last}에서 끝났습니다. 1번 줄 7플랫, 시로 가 보세요.' } } },
      { id: 'move', back: { style: 'ballad', chords: ['Am', 'G'] }, say: '두 마디입니다. 첫 마디 Am에서는 라로 끝내고, 둘째 마디 G에서는 시로 끝내세요. 중간에는 마음대로 치셔도 됩니다.', show: [RA, DO, SI], listen: { bars: 2 },
        judge: function (n) { var a = is(last(inBar(n, 0)), A), b = is(last(inBar(n, 1)), B); return a && b ? 'ok' : a ? 'second' : b ? 'first' : 'both'; },
        cases: { ok: { say: '두 번 다 제자리에 앉으셨습니다. 코드를 듣고 음을 고르신 겁니다.' }, second: { again: 1, say: '첫 마디는 앉았습니다. 둘째 마디는 {end2}로 끝나서 떠 있었습니다. G에서는 시입니다.' },
          first: { again: 1, say: 'G에서는 잘 앉으셨습니다. 첫 마디 끝만 라로 맞춰 보세요.' }, both: { again: 1, say: '끝 음 두 개만 지키면 됩니다. 한 마디에 한 음씩만 쳐 보세요. 라, 그다음 시입니다.' } } } ] },

    { id: 'c1l6', name: '네 마디 말하기', idea: '외운 솔로가 아니라, 직접 만드신 솔로입니다.', steps: [
      { id: 'follow', back: FOUR, say: '지금까지 한 것을 모두 모읍니다. 네 마디입니다. 한마디 하고, 또 하고, 끝을 바꾸고, 길게 앉습니다. 먼저 들어 보세요.', demo: [[1, 5, 0.5], [1, 8, 0.5], [1, 5, 2], [0, 0, 1], [1, 5, 0.5], [1, 8, 0.5], [1, 5, 2], [0, 0, 1], [1, 5, 0.5], [1, 8, 0.5], [2, 5, 2], [0, 0, 1], [1, 7, 4]], show: [RA, DO, MI, SI], ends: [RA, RA, MI, SI], listen: { bars: 4 },
        judge: function (n) { var w = [A, A, E, B], k = w.filter(function (m, i) { return is(last(inBar(n, i)), m); }).length; return k === 4 ? 'ok' : k >= 2 ? 'some' : 'few'; },
        cases: { ok: { say: '네 마디 모두 제자리에서 끝났습니다. 이제 손을 풀어 드리겠습니다.' }, some: { again: 1, say: '끝 음은 라, 라, 미, 시입니다. 저는 {ends}로 들었습니다. 다른 곳은 그대로 두고 끝만 맞춰 보세요.' }, few: { again: 1, say: '한꺼번에 하기에는 많습니다. 한 마디에 끝 음 하나씩만 쳐 보세요. 라, 라, 미, 시.' } } },
      { id: 'mine', back: FOUR, say: '이번에는 끝 음만 지키세요. 라, 라, 미, 시. 나머지는 마음대로입니다. 쉬는 것도 잊지 마세요.', show: [RA, DO, MI, SOL, SI], ends: [RA, RA, MI, SI], listen: { bars: 4 },
        judge: function (n) { var w = [A, A, E, B], k = w.filter(function (m, i) { return is(last(inBar(n, i)), m); }).length; return n.length > 26 ? 'busy' : k >= 3 ? 'ok' : k ? 'some' : 'few'; },
        cases: { ok: { say: '끝 음을 지키면서 사이를 직접 채우셨습니다. 방금 것은 외운 솔로가 아니라 직접 만드신 솔로입니다.' }, busy: { again: 1, say: '{count}번 치셨습니다. 쉴 틈이 없었습니다. 절반만 치고 다시 해 보세요.' },
          some: { again: 1, say: '사이는 자유로웠는데 앉을 자리를 몇 번 놓치셨습니다. 저는 끝을 {ends}로 들었습니다. 라, 라, 미, 시입니다.' }, few: { again: 1, say: '끝 음이 다 달랐습니다. 저는 {ends}로 들었습니다. 음을 줄이고 끝 음부터 정해 놓고 쳐 보세요.' } } } ] }
  ];
  root.SOLO9 = { chapter: '1장. 멜로디는 말이다', LESSONS: LESSONS, NONE: NONE, midi: midi, ko: ko, last: last, inBar: inBar };
  if (typeof module !== 'undefined') module.exports = root.SOLO9;
})(typeof window !== 'undefined' ? window : globalThis);
