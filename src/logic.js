/* 捉黑尖单机规则引擎 —— 纯逻辑，无 DOM 依赖。
 * 本作口径（三人 54 张，含大小王）：
 * - 黑桃 A 持有者为“黑尖”，单独一方；另外两家为“捉方”。
 * - 先出完手牌者所属一方获胜，立即结束本局。
 * - 暗黑尖：无底牌，18 张均发，首局黑桃 3 先出，之后上局头游先出。
 * - 明黑尖：身份公开；无底 18 张；有底 16 张 + 6 张底牌归黑尖，黑尖先出。
 * - 明+有底且黑桃 A 在底牌中：按黑桃 2、3、4… 顺位找持有者作为黑尖。
 * - 牌点：3 < ... < A < 2 < 小王 < 大王；A 只作高；2/王不进顺子、连对。
 * - 基础牌型：单、对、三、三带一、三带二。可选：顺子、连对、炸弹（四同点）。
 * - 可以自由过牌；没有“有大必出”。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ZhuoheijianLogic = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SUITS = ['♠', '♥', '♣', '♦'];
  const PLAYER_COUNT = 3;
  const RANK_LABEL = {
    2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9',
    10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '小王', 16: '大王',
  };
  const MOVE_NAMES = {
    single: '单张', pair: '对子', triple: '三张', triple1: '三带一', triple2: '三带二',
    straight: '顺子', pairseq: '连对', bomb: '炸弹',
  };
  const DEFAULT_SETTINGS = {
    visible: false,
    bottom: false,
    straight: false,
    pairseq: false,
    bomb: false,
  };

  function cardPower(card) {
    if (card.rank === 16) return 17;
    if (card.rank === 15) return 16;
    if (card.rank === 2) return 15;
    return card.rank;
  }
  function rankPower(rank) {
    if (rank === 16) return 17;
    if (rank === 15) return 16;
    if (rank === 2) return 15;
    return rank;
  }
  function rankLabel(rank) {
    return RANK_LABEL[rank] || String(rank);
  }
  function cardText(card) {
    if (card.rank >= 15) return rankLabel(card.rank);
    return `${SUITS[card.suit]}${rankLabel(card.rank)}`;
  }
  function sortHand(cards) {
    return cards.slice().sort((a, b) => {
      const pa = cardPower(a);
      const pb = cardPower(b);
      if (pa !== pb) return pb - pa;
      if (a.rank !== b.rank) return b.rank - a.rank;
      return a.suit - b.suit;
    });
  }
  function consecutive(ranks) {
    for (let i = 1; i < ranks.length; i++) {
      if (ranks[i] !== ranks[i - 1] + 1) return false;
    }
    return true;
  }
  function countsOf(cards) {
    const counts = new Map();
    for (const c of cards) counts.set(c.rank, (counts.get(c.rank) || 0) + 1);
    return counts;
  }
  function makeMove(type, cards, rank) {
    return { type, cards: sortHand(cards), size: cards.length, rank, name: MOVE_NAMES[type] };
  }
  function isSeqRank(rank) { return rank >= 3 && rank <= 14; }
  function isSpadeAce(card) { return card.suit === 0 && card.rank === 14; }
  function normalizeSettings(options) {
    const o = options || {};
    const visible = o.visible === true;
    return {
      visible,
      bottom: visible && o.bottom === true,
      straight: o.straight === true,
      pairseq: o.pairseq === true,
      bomb: o.bomb === true,
    };
  }

  function makeDeck() {
    const cards = [];
    let id = 0;
    for (let suit = 0; suit < 4; suit++) {
      for (let rank = 2; rank <= 14; rank++) cards.push({ id: id++, suit, rank });
    }
    cards.push({ id: id++, suit: 0, rank: 15 });
    cards.push({ id: id++, suit: 0, rank: 16 });
    return cards;
  }
  function shuffle(cards, rng) {
    const arr = cards.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor((rng || Math.random)() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function identifyMove(cards, options) {
    if (!Array.isArray(cards) || cards.length === 0) return null;
    const ids = new Set(cards.map((c) => c.id));
    if (ids.size !== cards.length) return null;
    const settings = normalizeSettings(options);
    const n = cards.length;
    if (n === 1) return makeMove('single', cards, cardPower(cards[0]));

    const counts = countsOf(cards);
    const ranks = [...counts.keys()].sort((a, b) => a - b);
    const p = (r) => rankPower(r);
    const all = (v) => ranks.every((r) => counts.get(r) === v);

    if (n === 2 && ranks.length === 1 && counts.get(ranks[0]) === 2) {
      return makeMove('pair', cards, p(ranks[0]));
    }
    if (n === 3 && ranks.length === 1 && counts.get(ranks[0]) === 3) {
      return makeMove('triple', cards, p(ranks[0]));
    }
    if (n === 4 && ranks.length === 1 && counts.get(ranks[0]) === 4) {
      return settings.bomb ? makeMove('bomb', cards, p(ranks[0])) : null;
    }
    if (n === 4 && ranks.length === 2) {
      const tr = ranks.find((r) => counts.get(r) === 3);
      if (tr != null && ranks.some((r) => counts.get(r) === 1)) {
        return makeMove('triple1', cards, p(tr));
      }
    }
    if (n === 5) {
      const tr = ranks.find((r) => counts.get(r) === 3);
      if (tr != null) {
        const others = ranks.filter((r) => r !== tr);
        if (others.length >= 1 && others.every((r) => counts.get(r) <= 2)) {
          return makeMove('triple2', cards, p(tr));
        }
      }
    }
    if (settings.straight && n >= 5 && all(1) && ranks.every(isSeqRank) && consecutive(ranks)) {
      return makeMove('straight', cards, ranks[ranks.length - 1]);
    }
    if (settings.pairseq && n >= 4 && n % 2 === 0 && all(2) && ranks.length >= 2
        && ranks.every(isSeqRank) && consecutive(ranks)) {
      return makeMove('pairseq', cards, ranks[ranks.length - 1]);
    }
    return null;
  }

  function beats(move, topPlay) {
    if (!topPlay) return true;
    if (move.type === 'bomb') {
      if (topPlay.type === 'bomb') return move.rank > topPlay.rank;
      return true;
    }
    if (topPlay.type === 'bomb') return false;
    return move.type === topPlay.type
      && move.cards.length === topPlay.cards.length
      && move.rank > topPlay.rank;
  }

  function allMoves(hand, options) {
    const settings = normalizeSettings(options);
    const moves = new Map();
    const add = (cards) => {
      const m = identifyMove(cards, settings);
      if (!m) return;
      const key = m.cards.map((c) => c.id).sort((a, b) => a - b).join(',');
      if (!moves.has(key)) moves.set(key, m);
    };
    const groups = new Map();
    for (const c of hand) {
      if (!groups.has(c.rank)) groups.set(c.rank, []);
      groups.get(c.rank).push(c);
    }
    for (const g of groups.values()) sortHand(g);
    const groupList = [...groups.entries()].sort((a, b) => rankPower(a[0]) - rankPower(b[0]));

    for (const c of hand) add([c]);
    for (const [, g] of groupList) {
      if (g.length >= 2) add(g.slice(0, 2));
      if (g.length >= 3) add(g.slice(0, 3));
      if (g.length >= 4 && settings.bomb) add(g.slice(0, 4));
    }

    const othersByRank = (excludeRanks) => {
      const arr = [];
      for (const [rank, g] of groupList) {
        if (excludeRanks.has(rank)) continue;
        arr.push(...g);
      }
      return arr.sort((a, b) => cardPower(a) - cardPower(b) || a.rank - b.rank);
    };
    const addWithAttachments = (base, count, excludeRanks) => {
      const others = othersByRank(excludeRanks);
      if (others.length < count) return;
      add([...base, ...others.slice(0, count)]);
    };
    for (const [rank, g] of groupList) {
      if (g.length >= 3) {
        const base = g.slice(0, 3);
        const exclude = new Set([rank]);
        addWithAttachments(base, 1, exclude);
        addWithAttachments(base, 2, exclude);
      }
    }

    const cardOfRank = (r, cnt) => {
      const g = groups.get(r);
      return g && g.length >= cnt ? g.slice(0, cnt) : null;
    };
    if (settings.straight) {
      for (let start = 3; start <= 10; start++) {
        for (let len = 5; start + len - 1 <= 14; len++) {
          const cards = [];
          let ok = true;
          for (let r = start; r < start + len; r++) {
            const g = cardOfRank(r, 1);
            if (!g) { ok = false; break; }
            cards.push(g[0]);
          }
          if (ok) add(cards);
        }
      }
    }
    if (settings.pairseq) {
      for (let start = 3; start <= 13; start++) {
        for (let len = 2; start + len - 1 <= 14; len++) {
          const cards = [];
          let ok = true;
          for (let r = start; r < start + len; r++) {
            const g = cardOfRank(r, 2);
            if (!g) { ok = false; break; }
            cards.push(...g);
          }
          if (ok) add(cards);
        }
      }
    }
    return [...moves.values()];
  }

  function moveCost(move) {
    if (move.type === 'bomb') return 600 + move.rank * 10;
    const sum = move.cards.reduce((s, c) => s + cardPower(c), 0);
    const avg = sum / move.cards.length;
    const extra = { triple1: 0.5, triple2: 0.8, pairseq: 0.6 };
    return move.rank * 0.55 + avg * 0.2 - move.cards.length * 0.75 + (extra[move.type] || 0);
  }
  function leadGroup(move) {
    if (move.type === 'bomb') return 2;
    if (move.type === 'single') return 1;
    return 0;
  }
  function sortMoves(moves, leading) {
    return moves.slice().sort((a, b) => {
      if (leading) {
        const ga = leadGroup(a);
        const gb = leadGroup(b);
        if (ga !== gb) return ga - gb;
      }
      const ca = moveCost(a);
      const cb = moveCost(b);
      if (ca !== cb) return ca - cb;
      if (a.cards.length !== b.cards.length) return b.cards.length - a.cards.length;
      return a.rank - b.rank;
    });
  }
  function shouldPassOptional(engine, seat, legal) {
    if (!engine.topPlay) return false;
    const best = sortMoves(legal, false)[0];
    const handSize = engine.hands[seat].length;
    if (best.type === 'bomb' && engine.topPlay.type !== 'bomb' && handSize > 4) return true;
    if (engine.topPlay.rank <= 12 && best.rank >= 15 && handSize > 3) return true;
    return false;
  }
  function chooseAIMove(engine, seat) {
    const legal = engine.legalFor(seat);
    if (!legal.length) return null;
    const finish = legal.filter((m) => m.cards.length === engine.hands[seat].length);
    if (finish.length) return sortMoves(finish, !engine.topPlay)[0];
    if (shouldPassOptional(engine, seat, legal)) return null;
    return sortMoves(legal, !engine.topPlay)[0];
  }

  class Engine {
    constructor(rng) {
      this.rng = rng || Math.random;
      this.settings = normalizeSettings();
      this.phase = 'idle';
      this.roundNo = 0;
      this.hands = [[], [], []];
      this.blackSeat = null;
      this.roleRevealed = false;
      this.bottomUsed = false;
      this.blackInBottom = false;
      this.triggerRank = null;
      this.triggerCard = null;
      this.initialHand = 18;
      this.lastWinner = null;
      this.leader = null;
      this.topPlay = null;
      this.topPlayer = null;
      this.passers = new Set();
      this.turn = null;
      this.roundResult = null;
      this.roundInfo = null;
      this.revealedByCard = false;
      this.bottomCards = [];
    }

    newMatch(options) {
      this.settings = normalizeSettings(options);
      this.roundNo = 0;
      this.lastWinner = null;
      this.phase = 'idle';
      this.beginNextRound();
      return this;
    }

    beginNextRound() {
      this.roundNo += 1;
      const deck = shuffle(makeDeck(), this.rng);
      const useBottom = this.settings.visible && this.settings.bottom;
      const initial = useBottom ? 16 : 18;
      const hands = [[], [], []];
      if (useBottom) {
        for (let i = 0; i < 48; i++) hands[i % 3].push(deck[i]);
        this.bottomCards = deck.slice(48);
      } else {
        for (let i = 0; i < 54; i++) hands[i % 3].push(deck[i]);
        this.bottomCards = [];
      }
      hands.forEach((h) => sortHand(h));
      this.hands = hands;
      this.initialHand = initial;
      this.bottomUsed = useBottom;
      this.blackInBottom = false;
      this.triggerRank = null;
      this.triggerCard = null;
      this.revealedByCard = false;
      this.roleRevealed = false;

      let blackSeat = hands.findIndex((h) => h.some(isSpadeAce));
      if (useBottom && blackSeat < 0) {
        this.blackInBottom = true;
        for (let rank = 2; rank <= 13 && blackSeat < 0; rank++) {
          for (let seat = 0; seat < 3; seat++) {
            const card = hands[seat].find((c) => c.suit === 0 && c.rank === rank);
            if (card) {
              blackSeat = seat;
              this.triggerRank = rank;
              this.triggerCard = card;
              break;
            }
          }
        }
      }
      if (blackSeat < 0) blackSeat = 0;
      this.blackSeat = blackSeat;
      if (useBottom) {
        this.hands[blackSeat] = sortHand([...this.hands[blackSeat], ...this.bottomCards]);
      }
      const holder = this.hands[blackSeat];
      if (!holder.some(isSpadeAce)) {
        // 正常发牌不会走到这里；保底防止底牌/顺位逻辑异常。
        const fallback = this.bottomCards.find(isSpadeAce);
        if (fallback) holder.push(fallback);
        sortHand(holder);
      }
      this.roleRevealed = this.settings.visible;
      this.phase = 'play';
      this.topPlay = null;
      this.topPlayer = null;
      this.passers = new Set();
      this.roundResult = null;

      if (this.settings.visible) {
        this.turn = this.blackSeat;
      } else if (this.roundNo === 1) {
        this.turn = this.hands.findIndex((h) => h.some((c) => c.suit === 0 && c.rank === 3));
      } else {
        this.turn = this.lastWinner;
      }
      if (this.turn == null || this.turn < 0) {
        this.turn = this.hands.findIndex((h) => h.some((c) => c.suit === 0 && c.rank === 3));
      }
      this.leader = this.turn;
      this.roundInfo = {
        roundNo: this.roundNo,
        visible: this.settings.visible,
        bottom: useBottom,
        straight: this.settings.straight,
        pairseq: this.settings.pairseq,
        bomb: this.settings.bomb,
        blackInBottom: this.blackInBottom,
        triggerRank: this.triggerRank,
        blackSeat: this.blackSeat,
        initialHand: initial,
        leader: this.leader,
      };
      return this.roundInfo;
    }

    publicBlackSeat() {
      return this.roleRevealed ? this.blackSeat : null;
    }

    allMoves(seat) {
      return allMoves(this.hands[seat] || [], this.settings);
    }

    legalFor(seat) {
      if (this.phase !== 'play') return [];
      const moves = this.allMoves(seat);
      if (!this.topPlay) return sortMoves(moves, true);
      return sortMoves(moves.filter((m) => beats(m, this.topPlay)), false);
    }

    previewPlay(seat, ids) {
      if (this.phase !== 'play' || this.turn !== seat) {
        return { ok: false, reason: '还没轮到你' };
      }
      const wanted = new Set(ids);
      const cards = (this.hands[seat] || []).filter((c) => wanted.has(c.id));
      if (cards.length !== wanted.size || cards.length === 0) {
        return { ok: false, reason: '手牌不对' };
      }
      const move = identifyMove(cards, this.settings);
      if (!move) return { ok: false, reason: '这手牌不是本作允许的牌型' };
      if (this.topPlay && !beats(move, this.topPlay)) {
        return { ok: false, reason: '这手牌压不过上家' };
      }
      return { ok: true, move };
    }

    play(seat, ids) {
      const preview = this.previewPlay(seat, ids);
      if (!preview.ok) throw new Error(preview.reason);
      const move = preview.move;
      const used = new Set(move.cards.map((c) => c.id));
      this.hands[seat] = this.hands[seat].filter((c) => !used.has(c.id));
      this.topPlay = move;
      this.topPlayer = seat;
      this.passers = new Set();
      let revealedNow = false;
      if (!this.roleRevealed && move.cards.some(isSpadeAce)) {
        this.roleRevealed = true;
        this.revealedByCard = true;
        revealedNow = true;
      }
      if (this.hands[seat].length === 0) {
        this.settleRound(seat);
        return { type: 'play', seat, move, finished: true, roundEnded: true, revealedByCard: revealedNow };
      }
      this.turn = (seat + 1) % PLAYER_COUNT;
      return { type: 'play', seat, move, finished: false, roundEnded: false, revealedByCard: revealedNow };
    }

    pass(seat) {
      if (this.phase !== 'play' || this.turn !== seat) throw new Error('还没轮到你');
      if (!this.topPlay) throw new Error('领出不能不要');
      this.passers.add(seat);
      const opponents = [0, 1, 2].filter((s) => s !== this.topPlayer);
      if (opponents.every((s) => this.passers.has(s))) {
        const leader = this.topPlayer;
        this.topPlay = null;
        this.topPlayer = null;
        this.passers = new Set();
        this.turn = this.leader = leader;
        return { type: 'pass', seat, trickEnded: true, leader };
      }
      this.turn = (seat + 1) % PLAYER_COUNT;
      return { type: 'pass', seat, trickEnded: false };
    }

    chooseAI(seat) {
      return chooseAIMove(this, seat);
    }

    hintMoves(seat) {
      const legal = this.legalFor(seat);
      const seen = new Set();
      return legal.filter((m) => {
        const sig = `${m.type}:${m.rank}:${m.size}`;
        if (seen.has(sig)) return false;
        seen.add(sig);
        return true;
      });
    }

    settleRound(winner) {
      const winnerSide = winner === this.blackSeat ? 'black' : 'catchers';
      const hands = this.hands;
      this.roundResult = {
        roundNo: this.roundNo,
        winner,
        winnerSide,
        blackSeat: this.blackSeat,
        visible: this.settings.visible,
        bottom: this.bottomUsed,
        blackInBottom: this.blackInBottom,
        triggerRank: this.triggerRank,
        straight: this.settings.straight,
        pairseq: this.settings.pairseq,
        bomb: this.settings.bomb,
        remaining: hands.map((h) => h.length),
        initialHand: this.initialHand,
      };
      this.lastWinner = winner;
      this.roleRevealed = true;
      this.phase = 'roundEnded';
      this.turn = null;
      this.topPlay = null;
      this.topPlayer = null;
      this.passers = new Set();
      return this.roundResult;
    }
  }

  return {
    SUITS, PLAYER_COUNT, RANK_LABEL, MOVE_NAMES, DEFAULT_SETTINGS,
    normalizeSettings, cardPower, rankPower, rankLabel, cardText, sortHand,
    makeDeck, shuffle, identifyMove, beats, allMoves,
    moveCost, sortMoves, chooseAIMove,
    Engine,
  };
});
