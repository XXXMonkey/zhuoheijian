const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../src/logic.js');

function rng(seed) {
  return function next() {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pick(cards, rank, n = 1, suit = null) {
  return cards.filter((c) => c.rank === rank && (suit == null || c.suit === suit)).slice(0, n);
}
function ids(cards) { return cards.map((c) => c.id); }
const DECK = H.makeDeck();

test('牌堆 54 张，含大小王和四张 2', () => {
  assert.equal(DECK.length, 54);
  assert.equal(DECK.filter((c) => c.rank === 15).length, 1);
  assert.equal(DECK.filter((c) => c.rank === 16).length, 1);
  assert.equal(DECK.filter((c) => c.rank === 2).length, 4);
  assert.equal(new Set(DECK.map((c) => c.id)).size, 54);
});

test('暗黑尖：18 张均发、无底、身份不公开、首局黑桃 3 先出', () => {
  const e = new H.Engine(rng(3));
  e.newMatch({ bottom: true });
  assert.deepEqual(e.hands.map((h) => h.length), [18, 18, 18]);
  assert.equal(e.settings.bottom, false, '暗黑尖强制无底');
  assert.equal(e.roundInfo.bottom, false);
  assert.equal(e.roundInfo.visible, false);
  assert.equal(e.publicBlackSeat(), null);
  assert.ok(e.hands[e.blackSeat].some((c) => c.suit === 0 && c.rank === 14));
  assert.equal(e.turn, e.hands.findIndex((h) => h.some((c) => c.suit === 0 && c.rank === 3)));
  assert.ok(e.turn >= 0);
});

test('明黑尖有底：16+6，底牌归黑尖 22 张，黑尖先出', () => {
  const e = new H.Engine(rng(1));
  e.newMatch({ visible: true, bottom: true });
  assert.deepEqual(e.hands.map((h) => h.length).sort((a, b) => a - b), [16, 16, 22]);
  assert.equal(e.roundInfo.bottom, true);
  assert.equal(e.roundInfo.blackSeat, e.blackSeat);
  assert.equal(e.turn, e.blackSeat);
  assert.equal(e.publicBlackSeat(), e.blackSeat);
  assert.equal(e.hands[e.blackSeat].length, 22);
  assert.ok(e.hands[e.blackSeat].some((c) => c.suit === 0 && c.rank === 14));
  assert.equal(e.bottomCards.length, 6);
});

test('明黑尖无底：18 张，身份公开，黑尖先出', () => {
  const e = new H.Engine(rng(6));
  e.newMatch({ visible: true });
  assert.deepEqual(e.hands.map((h) => h.length), [18, 18, 18]);
  assert.equal(e.roundInfo.bottom, false);
  assert.equal(e.turn, e.blackSeat);
  assert.equal(e.publicBlackSeat(), e.blackSeat);
});

test('黑桃 A 在底牌里时按黑桃 2、3、4… 顺位确定黑尖', () => {
  let found = null;
  for (let seed = 1; seed <= 500; seed++) {
    const e = new H.Engine(rng(seed));
    e.newMatch({ visible: true, bottom: true });
    if (e.roundInfo.blackInBottom && e.roundInfo.triggerRank > 2) { found = e; break; }
  }
  assert.ok(found, '应能找到黑桃 A 在底且顺位不是 ♠2 的牌局');
  const e = found;
  assert.equal(e.roundInfo.visible, true);
  assert.equal(e.roundInfo.bottom, true);
  assert.equal(e.roundInfo.blackInBottom, true);
  assert.ok([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].includes(e.roundInfo.triggerRank));
  assert.ok(e.hands[e.blackSeat].some((c) => c.suit === 0 && c.rank === 14), '拿底后应持有黑桃 A');
  assert.ok(e.hands[e.blackSeat].some((c) => c.suit === 0 && c.rank === e.roundInfo.triggerRank));
  assert.equal(e.hands[e.blackSeat].length, 22);
  assert.equal(e.turn, e.blackSeat);
  assert.equal(e.publicBlackSeat(), e.blackSeat);

  const kittyIds = new Set(e.bottomCards.map((c) => c.id));
  const beforeKitty = e.hands.map((h) => h.filter((c) => !kittyIds.has(c.id)));
  let expectedSeat = -1;
  let expectedRank = null;
  for (let rank = 2; rank <= 13 && expectedSeat < 0; rank++) {
    for (let seat = 0; seat < 3; seat++) {
      if (beforeKitty[seat].some((c) => c.suit === 0 && c.rank === rank)) {
        expectedSeat = seat;
        expectedRank = rank;
        break;
      }
    }
  }
  assert.equal(e.roundInfo.triggerRank, expectedRank, '顺位应取手中最小的黑桃 2、3、4…');
  assert.equal(e.roundInfo.blackSeat, expectedSeat, '顺位黑桃的持有者应成为黑尖');
  assert.ok(e.bottomCards.some((c) => c.suit === 0 && c.rank === 14), '黑桃 A 确实在底牌里');
});

test('明+无底时黑桃 A 不可能在底，黑尖由手牌持有者担任', () => {
  const e = new H.Engine(rng(9));
  e.newMatch({ visible: true, bottom: false });
  assert.equal(e.roundInfo.blackInBottom, false);
  assert.equal(e.roundInfo.triggerRank, null);
  assert.ok(e.hands[e.blackSeat].some((c) => c.suit === 0 && c.rank === 14));
});

test('基础牌型：单/对/三/三带一/三带二；默认不带顺联炸', () => {
  const d = DECK;
  assert.equal(H.identifyMove(pick(d, 3, 1)).type, 'single');
  assert.equal(H.identifyMove(pick(d, 3, 2)).type, 'pair');
  assert.equal(H.identifyMove(pick(d, 3, 3)).type, 'triple');
  assert.equal(H.identifyMove([...pick(d, 3, 3), ...pick(d, 4, 1)]).type, 'triple1');
  assert.equal(H.identifyMove([...pick(d, 3, 3), ...pick(d, 4, 2)]).type, 'triple2');
  assert.equal(H.identifyMove([...pick(d, 3, 3), ...pick(d, 4, 1), ...pick(d, 5, 1)]).type, 'triple2');
  assert.equal(H.identifyMove([...pick(d, 3, 3), ...pick(d, 3, 1)]), null, '三带一不能带三张本人');
  const straight = [3, 4, 5, 6, 7].flatMap((r) => pick(d, r, 1));
  assert.equal(H.identifyMove(straight), null, '顺子默认关闭');
  assert.equal(H.identifyMove([3, 4, 5, 6, 7].flatMap((r) => pick(d, r, 2))), null, '连对默认关闭');
  assert.equal(H.identifyMove(pick(d, 3, 4)), null, '炸弹默认关闭');
});

test('顺/联/炸三个开关独立生效', () => {
  const d = DECK;
  const straight = [3, 4, 5, 6, 7].flatMap((r) => pick(d, r, 1));
  const pairseq = [3, 4, 5].flatMap((r) => pick(d, r, 2));
  assert.equal(H.identifyMove(straight, { straight: true }).type, 'straight');
  assert.equal(H.identifyMove(pairseq, { pairseq: true }).type, 'pairseq');
  assert.equal(H.identifyMove(pick(d, 3, 4), { bomb: true }).type, 'bomb');
  assert.equal(H.identifyMove(pick(d, 2, 4), { bomb: true }).type, 'bomb');
  assert.equal(H.identifyMove(straight, { pairseq: true }), null);
  assert.equal(H.identifyMove(pairseq, { straight: true }), null);
  assert.equal(H.identifyMove(pick(d, 3, 4), { straight: true, pairseq: true }), null);
  assert.equal(H.identifyMove(pick(d, 14, 3), { bomb: true }).type, 'triple', 'AAA 不是炸弹');
  assert.equal(H.identifyMove(pick(d, 14, 4), { bomb: true }).type, 'bomb');
  assert.equal(H.identifyMove([...pick(d, 3, 3), ...pick(d, 4, 2), ...pick(d, 5, 2)], { straight: true, pairseq: true, bomb: true }), null, '没有飞机');
  assert.equal(H.identifyMove([...pick(d, 3, 4), ...pick(d, 4, 1), ...pick(d, 5, 1)], { bomb: true }), null, '没有四带二');
});

test('2/王：可作对子/三张/炸弹/带牌，王不能成对；顺连主体不能含 2/王', () => {
  const d = DECK;
  assert.equal(H.identifyMove(pick(d, 2, 2)).type, 'pair');
  assert.equal(H.identifyMove(pick(d, 2, 3)).type, 'triple');
  assert.equal(H.identifyMove([...pick(d, 3, 3), ...pick(d, 2, 1)]).type, 'triple1');
  assert.equal(H.identifyMove([...pick(d, 3, 3), ...pick(d, 15, 1)]).type, 'triple1');
  assert.equal(H.identifyMove([...pick(d, 3, 3), ...pick(d, 15, 1), ...pick(d, 16, 1)]).type, 'triple2');
  assert.equal(H.identifyMove([...pick(d, 15, 1), ...pick(d, 16, 1)]), null, '两张王不是对子');
  assert.equal(H.identifyMove([...pick(d, 3, 4), ...pick(d, 2, 1)]), null, '炸弹关闭');
  const sWith2 = [3, 4, 5, 2, 6].flatMap((r) => pick(d, r, 1));
  const sWithJoker = [3, 4, 5, 6, 7, 15].flatMap((r) => pick(d, r, 1));
  assert.equal(H.identifyMove(sWith2, { straight: true }), null);
  assert.equal(H.identifyMove(sWithJoker, { straight: true }), null);
  const pairseqWith2 = [3, 4, 2].flatMap((r) => pick(d, r, 2));
  assert.equal(H.identifyMove(pairseqWith2, { pairseq: true }), null);
  const lowA = [14, 2, 3, 4, 5].flatMap((r) => pick(d, r, 1));
  assert.equal(H.identifyMove(lowA, { straight: true }), null, 'A 只作高');
});

test('牌型比较：2 < 小王 < 大王；炸弹压普通牌型；炸弹比大小', () => {
  const d = DECK;
  const single = (r, s = null) => H.identifyMove(pick(d, r, 1, s));
  assert.ok(H.beats(single(15), single(2)));
  assert.ok(H.beats(single(16), single(15)));
  assert.ok(H.beats(single(2), single(14)));
  const pair = H.identifyMove(pick(d, 4, 2));
  const b2 = H.identifyMove(pick(d, 2, 4), { bomb: true });
  const bA = H.identifyMove(pick(d, 14, 4), { bomb: true });
  assert.ok(H.beats(b2, pair));
  assert.ok(H.beats(b2, bA), '四张 2 大于四张 A');
  const s5 = H.identifyMove([3, 4, 5, 6, 7].flatMap((r) => pick(d, r, 1)), { straight: true });
  const s6 = H.identifyMove([3, 4, 5, 6, 7, 8].flatMap((r) => pick(d, r, 1)), { straight: true });
  const s6big = H.identifyMove([4, 5, 6, 7, 8, 9].flatMap((r) => pick(d, r, 1)), { straight: true });
  assert.equal(H.beats(s5, s6), false);
  assert.equal(H.beats(s6big, s6), true);
});

test('ALLMoves 生成的牌都能按当前开关重新识别', () => {
  const settings = { straight: true, pairseq: true, bomb: true };
  for (let seed = 1; seed <= 5; seed++) {
    const e = new H.Engine(rng(seed));
    e.newMatch(settings);
    for (let seat = 0; seat < 3; seat++) {
      const moves = e.allMoves(seat);
      for (const m of moves) {
        const again = H.identifyMove(m.cards, settings);
        assert.ok(again, `bad move ${m.type} ${m.cards.map(H.cardText).join(' ')}`);
        assert.equal(again.type, m.type);
      }
    }
  }
});

test('自由过牌：能压也可以通过；领出不能过', () => {
  const e = new H.Engine(rng(2));
  e.newMatch({});
  e.phase = 'play';
  e.leader = 0;
  e.topPlayer = 0;
  e.topPlay = H.identifyMove(pick(DECK, 3, 1));
  e.turn = 1;
  e.hands[1] = pick(DECK, 4, 1);
  const ev = e.pass(1);
  assert.equal(ev.type, 'pass');
  assert.equal(ev.trickEnded, false);
  assert.equal(e.turn, 2);
  e.hands[2] = pick(DECK, 5, 1);
  const end = e.pass(2);
  assert.equal(end.trickEnded, true);
  assert.equal(e.turn, 0);
  assert.throws(() => e.pass(0), /领出不能不要/);
});

test('先出完一方胜：黑尖先出完=黑尖胜；捉方先出完=捉方胜', () => {
  const e = new H.Engine(rng(4));
  e.newMatch({});
  e.phase = 'play';
  e.blackSeat = 0;
  e.turn = 0;
  e.topPlay = null;
  e.topPlayer = null;
  e.leader = 0;
  e.hands = [[pick(DECK, 3, 1)[0]], pick(DECK, 4, 1), pick(DECK, 5, 1)];
  const r = e.play(0, ids(e.hands[0]));
  assert.equal(r.roundEnded, true);
  assert.equal(e.roundResult.winner, 0);
  assert.equal(e.roundResult.winnerSide, 'black');

  const e2 = new H.Engine(rng(4));
  e2.newMatch({});
  e2.phase = 'play';
  e2.blackSeat = 1;
  e2.turn = 0;
  e2.topPlay = null;
  e2.topPlayer = null;
  e2.leader = 0;
  e2.hands = [[pick(DECK, 3, 1)[0]], pick(DECK, 4, 1), pick(DECK, 5, 1)];
  const r2 = e2.play(0, ids(e2.hands[0]));
  assert.equal(r2.roundEnded, true);
  assert.equal(e2.roundResult.winner, 0);
  assert.equal(e2.roundResult.winnerSide, 'catchers');
});

test('暗黑尖：打出黑桃 A 才自然公开身份；结算全部公开', () => {
  const e = new H.Engine(rng(5));
  e.newMatch({});
  assert.equal(e.publicBlackSeat(), null);
  const black = e.blackSeat;
  const ace = e.hands[black].find((c) => c.suit === 0 && c.rank === 14);
  assert.ok(ace);
  e.topPlay = null;
  e.topPlayer = null;
  e.leader = black;
  e.turn = black;
  e.phase = 'play';
  const ev = e.play(black, [ace.id]);
  assert.equal(ev.revealedByCard, true);
  assert.equal(e.publicBlackSeat(), black);
  e.phase = 'roundEnded';
  e.roundResult = { winner: black };
  e.settleRound(black);
  assert.equal(e.publicBlackSeat(), black);
});

test('暗黑尖后续局由上局头游先出；明黑尖每局由黑尖先出', () => {
  const e = new H.Engine(rng(7));
  e.newMatch({});
  let guard = 0;
  while (e.phase === 'play' && guard++ < 2000) {
    const s = e.turn;
    const m = e.chooseAI(s);
    if (m) e.play(s, ids(m.cards));
    else e.pass(s);
  }
  assert.equal(e.phase, 'roundEnded');
  const lastWinner = e.lastWinner;
  e.beginNextRound();
  assert.equal(e.turn, lastWinner);

  const v = new H.Engine(rng(7));
  v.newMatch({ visible: true, bottom: true });
  guard = 0;
  while (v.phase === 'play' && guard++ < 2000) {
    const s = v.turn;
    const m = v.chooseAI(s);
    if (m) v.play(s, ids(m.cards));
    else v.pass(s);
  }
  v.beginNextRound();
  assert.equal(v.turn, v.blackSeat);
});

test('AI 可打完隐藏/明+有底/开启顺联炸的完整一局', () => {
  const configs = [
    {},
    { straight: true, pairseq: true, bomb: true },
    { visible: true, bottom: true },
    { visible: true, bottom: true, straight: true, pairseq: true, bomb: true },
  ];
  for (const cfg of configs) {
    const e = new H.Engine(rng(11));
    e.newMatch(cfg);
    let guard = 0;
    while (e.phase === 'play' && guard++ < 3000) {
      const s = e.turn;
      const m = e.chooseAI(s);
      if (m) e.play(s, ids(m.cards));
      else e.pass(s);
    }
    assert.equal(e.phase, 'roundEnded');
    assert.ok(e.roundResult.winnerSide === 'black' || e.roundResult.winnerSide === 'catchers');
  }
});

test('隐藏模式 AI 决策不读取黑尖座位', () => {
  const e = new H.Engine(rng(12));
  e.newMatch({});
  e.turn = 1;
  e.phase = 'play';
  e.topPlay = null;
  e.topPlayer = null;
  e.leader = 1;
  const before = e.chooseAI(1);
  const seat = e.blackSeat;
  e.blackSeat = (seat + 1) % 3;
  const after = e.chooseAI(1);
  assert.equal(before && before.type, after && after.type);
  assert.equal(before && before.cards.map((c) => c.id).join(','), after && after.cards.map((c) => c.id).join(','));
});
