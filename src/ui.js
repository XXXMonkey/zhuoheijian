(function () {
  'use strict';

  const P = window.ZhuoheijianLogic;
  const AudioCtor = window.ZhuoheijianAudio;
  const sound = AudioCtor ? new AudioCtor.AudioManager() : null;

  const PLAYERS = [
    { role: '' },
    { role: '右家' },
    { role: '左家' },
    { role: '上家' },
  ];
  const AI_NAME_POOL = [
    '老陈', '老周', '老李', '老吴', '老孙', '老唐', '老胡', '老冯', '老郑', '老赵',
    '老徐', '老何', '老郭', '老罗', '老梁', '老宋', '老韩', '老袁', '老谢', '老彭',
    '阿玫', '阿强', '阿芳', '阿杰', '阿珍', '阿凯', '阿琴', '阿伟', '阿丽', '阿勇',
    '阿欣', '阿宁', '阿康', '阿琪', '阿峰', '阿宝',
    '小马', '小许', '小苏', '小丁', '小秦', '小夏', '小顾', '小沈', '小陆', '小江',
    '王姐', '刘叔', '玲姐', '大鹏', '梅姨',
  ];
  const SUIT_NAMES = ['黑桃', '红桃', '梅花', '方块'];
  const SETTING_DEFAULTS = { visible: false, bottom: false, straight: false, pairseq: false, bomb: false };

  const ui = {
    startScreen: document.getElementById('startScreen'),
    gameScreen: document.getElementById('gameScreen'),
    startBtn: document.getElementById('startBtn'),
    startRulesBtn: document.getElementById('startRulesBtn'),
    rulesBtn: document.getElementById('rulesBtn'),
    newGameBtn: document.getElementById('newGameBtn'),
    historyBtn: document.getElementById('historyBtn'),
    roundNo: document.getElementById('roundNo'),
    modeSummary: document.getElementById('modeSummary'),
    seat1: document.getElementById('seat1'),
    seat2: document.getElementById('seat2'),
    tableFelt: document.getElementById('tableFelt'),
    trickLabel: document.getElementById('trickLabel'),
    trickCards: document.getElementById('trickCards'),
    turnStatus: document.getElementById('turnStatus'),
    hand: document.getElementById('hand'),
    playerCount: document.getElementById('playerCount'),
    roleTag: document.getElementById('roleTag'),
    playerPrompt: document.getElementById('playerPrompt'),
    actionBar: document.getElementById('actionBar'),
    modalLayer: document.getElementById('modalLayer'),
    toast: document.getElementById('toast'),
    soundBtn: document.getElementById('soundBtn'),
    soundPanel: document.getElementById('soundPanel'),
    musicToggle: document.getElementById('musicToggle'),
    sfxToggle: document.getElementById('sfxToggle'),
  };

  const state = {
    engine: new P.Engine(),
    screen: 'start',
    selected: new Set(),
    hintList: [],
    hintIndex: -1,
    hintSig: null,
    modalKind: null,
    modalClosable: false,
    epoch: 0,
    timer: null,
    toastTimer: null,
    resultOpen: false,
    names: ['你', '右家', '左家'],
    lastAINames: null,
    history: [],
    currentTrick: null,
    historyTab: 'all',
    historyFromResult: false,
    historyPausedAI: false,
    settingsFromResult: false,
    settings: { ...SETTING_DEFAULTS },
  };

  function avatarInitial(name) {
    if (!name) return '';
    if (name.length > 1 && '老小阿大'.includes(name[0])) return name[1];
    return name[0];
  }
  function pickAINames(count) {
    const previous = new Set(state.lastAINames || []);
    let pool = AI_NAME_POOL.filter((name) => !previous.has(name));
    if (pool.length < count) pool = AI_NAME_POOL.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, count);
  }
  function assignPlayerNames(players) {
    const picked = pickAINames(players - 1);
    state.names = ['你', ...picked];
    state.lastAINames = picked.slice();
  }
  function playerName(seat) {
    if (seat === 0) return '你';
    const p = PLAYERS[seat];
    return (p.role ? p.role + ' · ' : '') + state.names[seat];
  }
  function settingsEngineOptions(settings) {
    const st = settings || {};
    const visible = st.visible === true;
    return {
      visible,
      bottom: visible && st.bottom === true,
      straight: st.straight === true,
      pairseq: st.pairseq === true,
      bomb: st.bomb === true,
    };
  }
  function settingsSummary(settings) {
    const s = settings || {};
    return `${s.visible ? '明黑尖' : '暗黑尖'} · ${s.bottom ? '有底' : '无底'} · 顺${s.straight ? '开' : '关'} 联${s.pairseq ? '开' : '关'} 炸${s.bomb ? '开' : '关'}`;
  }
  function roleText(seat) {
    const e = state.engine;
    return seat === e.blackSeat ? '黑尖' : '捉方';
  }
  function roundInfoText() {
    const e = state.engine;
    const info = e.roundInfo;
    if (!info) return '';
    if (info.visible) {
      if (info.blackInBottom) {
        return `明黑尖 · 黑桃A在底，按♠${P.rankLabel(info.triggerRank)}顺位：${playerName(info.blackSeat)}为黑尖${info.bottom ? '，拿6张底牌' : ''}并先出。`;
      }
      return `明黑尖 · 黑尖：${playerName(info.blackSeat)}${info.bottom ? '，拿6张底牌' : ''}并先出。`;
    }
    return '暗黑尖 · 身份未公开；首局黑桃3先出，之后上局头游先出。';
  }

  // ── 本手牌出牌记录 ──────────────────────────────────────────────────────
  function resetHistory() {
    state.history = [];
    state.currentTrick = null;
    state.historyTab = 'all';
    state.historyFromResult = false;
    state.historyPausedAI = false;
    state.settingsFromResult = false;
  }
  function ensureTrick() {
    if (!state.currentTrick) {
      const trick = { number: state.history.length + 1, actions: [], ended: false, winner: null };
      state.history.push(trick);
      state.currentTrick = trick;
    }
    return state.currentTrick;
  }
  function recordAction(event) {
    if (!event || (event.type !== 'play' && event.type !== 'pass')) return;
    const trick = ensureTrick();
    if (event.type === 'play') {
      trick.actions.push({ type: 'play', seat: event.seat, move: event.move });
      if (event.roundEnded) {
        trick.ended = true;
        trick.winner = event.seat;
        state.currentTrick = null;
      }
      return;
    }
    trick.actions.push({ type: 'pass', seat: event.seat });
    if (event.trickEnded) {
      const lastPlay = trick.actions.slice().reverse().find((a) => a.type === 'play');
      trick.winner = lastPlay ? lastPlay.seat : null;
      trick.ended = true;
      state.currentTrick = null;
    }
  }

  function showScreen(name) {
    state.screen = name;
    ui.startScreen.hidden = name !== 'start';
    ui.gameScreen.hidden = name !== 'game';
  }
  function clearTimer() {
    if (state.timer != null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
  }
  function toast(message, ms) {
    if (state.toastTimer != null) clearTimeout(state.toastTimer);
    ui.toast.textContent = message;
    ui.toast.classList.add('show');
    state.toastTimer = setTimeout(() => {
      ui.toast.classList.remove('show');
      state.toastTimer = null;
    }, ms || 3400);
  }
  function hideToast() {
    if (state.toastTimer != null) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    if (ui.toast) ui.toast.classList.remove('show');
  }
  function sfx(name) {
    if (!sound) return;
    try { sound.playSfx(name); } catch (err) { /* 没有音频能力时保持安静 */ }
  }
  const MOVE_SFX = {
    single: 'single', pair: 'pair', triple: 'triple',
    triple1: 'fullhouse', triple2: 'fullhouse',
    straight: 'straight', pairseq: 'pairseq',
    airplane: 'steel', airplane1: 'steel', airplane2: 'steel',
    four2: 'fullhouse', bomb: 'bomb',
  };
  function playMoveSfx(move) {
    if (!move) return;
    sfx(MOVE_SFX[move.type] || 'single');
  }
  function updateSoundUI() {
    if (!ui.musicToggle) return;
    const hasAudio = !!sound;
    const musicOn = !!(sound && sound.musicEnabled);
    const sfxOn = !!(sound && sound.sfxEnabled);
    ui.musicToggle.textContent = musicOn ? '开' : '关';
    ui.musicToggle.setAttribute('aria-checked', musicOn ? 'true' : 'false');
    ui.musicToggle.classList.toggle('on', musicOn);
    ui.musicToggle.disabled = !hasAudio;
    ui.sfxToggle.textContent = sfxOn ? '开' : '关';
    ui.sfxToggle.setAttribute('aria-checked', sfxOn ? 'true' : 'false');
    ui.sfxToggle.classList.toggle('on', sfxOn);
    ui.sfxToggle.disabled = !hasAudio;
  }
  function openSoundPanel() {
    ui.soundPanel.hidden = false;
    ui.soundBtn.setAttribute('aria-expanded', 'true');
    updateSoundUI();
  }
  function closeSoundPanel() {
    if (!ui.soundPanel || ui.soundPanel.hidden) return;
    ui.soundPanel.hidden = true;
    ui.soundBtn.setAttribute('aria-expanded', 'false');
    scheduleNext();
  }

  // ── 弹层 ────────────────────────────────────────────────────────────────
  function showModal(html, kind, closable) {
    clearTimer();
    state.modalKind = kind;
    state.modalClosable = !!closable;
    ui.modalLayer.innerHTML = html;
    ui.modalLayer.hidden = false;
    const modal = ui.modalLayer.querySelector('.modal');
    if (modal && modal.focus) modal.focus();
  }
  function closeModal() {
    if (!state.modalKind) return;
    state.modalKind = null;
    state.modalClosable = false;
    ui.modalLayer.hidden = true;
    ui.modalLayer.innerHTML = '';
  }
  function closeTopModal() {
    if (!state.modalKind) return;
    const wasHistory = state.modalKind === 'history';
    const wasSettings = state.modalKind === 'settings';
    const backToResult = (wasHistory && state.historyFromResult) || (wasSettings && state.settingsFromResult);
    state.historyFromResult = false;
    state.historyPausedAI = false;
    state.settingsFromResult = false;
    closeModal();
    if (backToResult) {
      state.resultOpen = false;
      openResultModal(true);
      return;
    }
    scheduleNext();
  }

  const RULES_HTML = `
    <div class="modal rules-modal" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="rulesTitle">
      <button type="button" class="modal-close" data-modal-action="close" aria-label="关闭牌桌规矩">×</button>
      <h2 id="rulesTitle">捉黑尖规矩</h2>
      <div class="modal-kicker">三人 54 张 · 本作口径</div>
      <div class="rules-columns">
        <div>
          <h3>身份与发牌</h3>
          <ul>
            <li>三人 54 张（含大小王）。黑桃 A 持有者是“黑尖”，单独一方；另外两家是“捉方”，两人一队。</li>
            <li>先出完手牌的人所属一方获胜：黑尖先出完=黑尖胜；任一捉方先出完=捉方胜。先出完即结束，不继续打。</li>
            <li><strong>暗黑尖</strong>（默认）：身份不公开，三人各 18 张，无底牌。首局由持黑桃 3 的人先出，之后每局由上局头游（先出完者）先出。</li>
            <li><strong>明黑尖</strong>：身份公开，每局都由黑尖先出。无底牌时三人各 18 张；有底牌时每人 16 张 + 6 张底牌，底牌归黑尖，黑尖 22 张。</li>
            <li>明黑尖且有底牌时，如果黑桃 A 在底牌里：按黑桃 2、3、4… 的顺序，找到第一位拿着对应黑桃牌的人作为顺位黑尖，由其拿底并公开这张顺位黑桃牌和身份。</li>
            <li>底牌牌面只归黑尖所有，不向其他两家展示；其他两家只看到黑尖的手牌数变为 22 张。</li>
          </ul>
          <h3>明暗与出牌</h3>
          <ul>
            <li>暗黑尖时，界面只告诉你自己的身份，不公开电脑身份。若黑桃 A 被打出，按牌面自然公开该玩家的黑尖身份。</li>
            <li>明黑尖时，牌桌上直接标记“黑尖”座位；有底牌顺位时同样公开结果。</li>
            <li>可以自由出牌，也可以自由过牌；没有“有大必出”。</li>
            <li>接牌必须同牌型、同张数且点数更大；炸弹可以压普通牌型。</li>
            <li>其余两家都过牌后，最后出牌者领出新的一圈。</li>
          </ul>
        </div>
        <div>
          <h3>牌型</h3>
          <ul>
            <li>基础牌型：单张、对子、三张、三带一、三带二（带两张散牌或一对，不能带三张本人）。</li>
            <li>可选牌型（三个独立开关）：</li>
            <li>顺子：5 张以上连续单牌，3 到 A，不含 2/王，A 只作高。</li>
            <li>连对：2 对以上连续对子，3 到 A，不含 2/王。</li>
            <li>炸弹：四张同点数（含四张 2）；没有 AAA 炸弹、天王炸弹、同花顺。</li>
            <li>带牌可以包含 2/王；两张王不能组成对子/三张/炸弹（各只有一张）。</li>
            <li>不带飞机、四带二。</li>
          </ul>
          <h3>设置与记录</h3>
          <ul>
            <li>默认设置：暗黑尖、无底牌、顺子关、连对关、炸弹关。</li>
            <li>暗黑尖强制无底牌：底牌开关会禁用。明黑尖可选无底/6 张底牌。</li>
            <li>“开始”前在设置里选择；开局、顶栏“新开一场”、结算“新开一场”共用同一弹层，取消回到原处。</li>
            <li>右上角“记录”按圈显示本手牌各家的出牌、牌型和得主；可按座位筛选；打开时暂停电脑，关闭后继续；下一局清空。</li>
            <li>结算揭示三家的身份和胜负；可以查看记录、继续下一局或重开一场。</li>
            <li>刷新页面会重开，不保存进度；AI 名字每场随机，同一场跨局沿用。</li>
          </ul>
        </div>
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-primary" data-modal-action="close">知道了</button></div>
    </div>`;

  function openRules() {
    if (state.modalKind) return;
    sfx('click');
    showModal(RULES_HTML, 'rules', true);
  }

  function settingButton(label, setting, value, on, disabled) {
    return `<button type="button" class="setting-option${on ? ' on' : ''}" data-setting="${setting}" data-setting-value="${value}" ${disabled ? 'disabled' : ''} aria-pressed="${on ? 'true' : 'false'}">${label}</button>`;
  }
  function settingsModalHtml() {
    const s = state.settings;
    const visible = s.visible === true;
    const bottom = visible && s.bottom === true;
    const note = `当前：${settingsSummary({ ...s, bottom })}`;
    const cancelLabel = state.settingsFromResult ? '返回结算' : (state.screen === 'game' ? '继续这桌' : '取消');
    const kicker = state.settingsFromResult ? '本局已结束 · 重开' : (state.screen === 'start' ? '入座前先定设置' : '新开一场');
    return `<div class="modal settings-modal" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="settingsTitle">
      <button type="button" class="modal-close" data-modal-action="close" aria-label="关闭开局设置">×</button>
      <div class="modal-kicker">${kicker}</div>
      <h2 id="settingsTitle">开局设置</h2>
      <p class="settings-head-note">${note}</p>
      <p class="settings-head-note">暗黑尖强制无底；明黑尖可选 6 张底牌。顺子、连对、炸弹是三个独立开关；基础牌型始终保留单张、对子、三张、三带一、三带二。</p>
      <div class="settings-grid">
        <div class="setting-group">
          <div class="setting-label">身份</div>
          <div class="setting-row">
            ${settingButton('暗黑尖（隐藏）', 'visible', 'false', !visible, false)}
            ${settingButton('明黑尖（公开）', 'visible', 'true', visible, false)}
          </div>
        </div>
        <div class="setting-group">
          <div class="setting-label">底牌</div>
          <div class="setting-row">
            ${settingButton('无底牌', 'bottom', 'false', !bottom, !visible)}
            ${settingButton('6 张底牌', 'bottom', 'true', bottom, !visible)}
          </div>
          <p class="setting-hint">${visible ? '有底时每人 16 张 + 6 张底牌，归黑尖；黑桃 A 在底则按黑桃 2、3、4… 顺位确定黑尖。' : '暗黑尖强制无底：三人各 18 张。'}</p>
        </div>
        <div class="setting-group full">
          <div class="setting-label">可选牌型（基础牌型始终保留单张、对子、三张、三带一、三带二）</div>
          <div class="setting-lines">
            <div class="setting-line">
              <span class="setting-line-label">顺子</span>
              ${settingButton('关', 'straight', 'false', !s.straight, false)}
              ${settingButton('开', 'straight', 'true', !!s.straight, false)}
              <span class="setting-hint">5 张以上连续单牌，3–A，不含 2/王</span>
            </div>
            <div class="setting-line">
              <span class="setting-line-label">连对</span>
              ${settingButton('关', 'pairseq', 'false', !s.pairseq, false)}
              ${settingButton('开', 'pairseq', 'true', !!s.pairseq, false)}
              <span class="setting-hint">2 对以上连续对子，3–A，不含 2/王</span>
            </div>
            <div class="setting-line">
              <span class="setting-line-label">炸弹</span>
              ${settingButton('关', 'bomb', 'false', !s.bomb, false)}
              ${settingButton('开', 'bomb', 'true', !!s.bomb, false)}
              <span class="setting-hint">四张同点数（含四张 2）；不含 AAA、天王炸弹、同花顺</span>
            </div>
          </div>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-modal-action="close">${cancelLabel}</button>
        <button type="button" class="btn btn-primary" data-modal-action="start-match">开始</button>
      </div>
    </div>`;
  }
  function updateSettingsModal() {
    const modal = ui.modalLayer.querySelector('.settings-modal');
    if (!modal) return;
    const scrollTop = modal.scrollTop;
    ui.modalLayer.innerHTML = settingsModalHtml();
    const next = ui.modalLayer.querySelector('.settings-modal');
    if (next) {
      next.scrollTop = scrollTop;
      if (next.focus) next.focus();
    }
  }
  function openSettings(fromResult) {
    if (fromResult) {
      if (state.modalKind !== 'result') return;
      state.resultOpen = false;
    } else if (state.modalKind) {
      return;
    }
    state.settingsFromResult = !!fromResult;
    state.historyFromResult = false;
    state.historyPausedAI = false;
    if (sound) sound.prefetchNextMusic();
    sfx('click');
    showModal(settingsModalHtml(), 'settings', true);
  }

  function historyActionHtml(action) {
    const pass = action.type === 'pass';
    const cards = pass ? '' : `<div class="history-cards">${action.move.cards.map((c) => cardHtml(c, { tag: 'div', locked: true })).join('')}</div>`;
    return `<div class="history-action${pass ? ' pass' : ''}">
      <div class="history-meta"><span class="history-who">${playerName(action.seat)}</span><span class="history-what">${pass ? '不要' : moveText(action.move)}</span></div>
      ${cards}
    </div>`;
  }
  function historyListHtml() {
    const filter = state.historyTab;
    const tricks = state.history.map((trick) => {
      const actions = filter === 'all' ? trick.actions : trick.actions.filter((a) => String(a.seat) === filter);
      if (!actions.length) return '';
      const status = trick.ended
        ? `<span class="history-ended">${trick.winner != null ? `得主 ${playerName(trick.winner)}` : '本圈结束'}</span>`
        : '<span class="history-live">进行中</span>';
      return `<section class="history-trick">
        <div class="history-trick-head"><span>第 ${trick.number} 圈</span>${status}</div>
        ${actions.map(historyActionHtml).join('')}
      </section>`;
    }).join('');
    return tricks || '<p class="history-empty">还没有出牌记录。</p>';
  }
  function historyModalHtml() {
    const e = state.engine;
    const tabs = [['all', '全部'], ['0', '你'], ['1', PLAYERS[1].role], ['2', PLAYERS[2].role]];
    const tabHtml = tabs.map(([value, label]) => {
      const on = state.historyTab === value;
      return `<button type="button" class="history-tab${on ? ' on' : ''}" role="tab" aria-selected="${on ? 'true' : 'false'}" data-history-tab="${value}">${label}</button>`;
    }).join('');
    const paused = state.historyPausedAI ? '<span class="history-paused">已暂停电脑思考</span>' : '';
    let infoNote = roundInfoText();
    if (!e.settings.visible && e.roleRevealed && e.phase === 'play') {
      infoNote += ` 黑桃A已打出，黑尖身份公开：${playerName(e.blackSeat)}。`;
    } else if (!e.settings.visible && e.roleRevealed && e.phase === 'roundEnded') {
      infoNote += ` 本局黑尖：${playerName(e.blackSeat)}。`;
    }
    return `<div class="modal history-modal" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="historyTitle">
      <button type="button" class="modal-close" data-modal-action="close" aria-label="关闭出牌记录">×</button>
      <div class="modal-kicker">第 ${e.roundNo} 局 · 本手牌 ${paused}</div>
      <h2 id="historyTitle">本局出牌记录</h2>
      <p class="history-note">${state.historyFromResult ? '本局已结束，记录仅供查看；进入下一局后清空。' : '只记录当前这一手牌；进入下一局清空。打开记录会暂停电脑，关闭后继续。'}</p>
      <p class="history-note">${infoNote}</p>
      <div class="history-tabs" role="tablist" aria-label="按座位筛选">${tabHtml}</div>
      <div class="history-list" id="historyList">${historyListHtml()}</div>
      <div class="modal-actions"><button type="button" class="btn btn-primary" data-modal-action="close">${state.historyFromResult ? '返回结算' : '关闭'}</button></div>
    </div>`;
  }
  function updateHistoryModal() {
    const modal = ui.modalLayer.querySelector('.history-modal');
    if (!modal) return;
    modal.querySelectorAll('[data-history-tab]').forEach((btn) => {
      const on = btn.dataset.historyTab === state.historyTab;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const list = modal.querySelector('#historyList');
    if (list) {
      list.innerHTML = historyListHtml();
      list.scrollTop = 0;
    }
  }
  function openHistory(fromResult) {
    if (state.screen !== 'game') return;
    if (fromResult) {
      if (state.modalKind !== 'result') return;
    } else if (state.modalKind) {
      return;
    }
    if (!state.history.length) {
      if (!fromResult) toast('还没有出牌记录。');
      return;
    }
    state.historyTab = 'all';
    state.historyFromResult = !!fromResult;
    state.settingsFromResult = false;
    state.historyPausedAI = !fromResult && state.engine.phase === 'play' && state.engine.turn !== 0;
    if (fromResult) state.resultOpen = false;
    showModal(historyModalHtml(), 'history', true);
  }

  function handleModalAction(action) {
    sfx('click');
    if (action === 'close') {
      closeTopModal();
      return;
    }
    if (action === 'history') {
      openHistory(true);
      return;
    }
    if (action === 'new-match') {
      openSettings(true);
      return;
    }
    if (action === 'start-match') {
      startMatch();
      return;
    }
    if (action === 'next-round') {
      startNextRound();
    }
  }

  // ── 牌面 DOM ────────────────────────────────────────────────────────────
  function cardAria(card) {
    if (card.rank >= 15) return P.rankLabel(card.rank);
    return `${SUIT_NAMES[card.suit]}${P.rankLabel(card.rank)}`;
  }
  const JOKER_FIGURE = `
    <g stroke="#3b2418" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
      <path d="M18 63 L9 75 L21 70 L27 77 L32 70 L37 77 L43 70 L55 75 L46 63 Z" fill="#2d7c69"/>
      <circle cx="9" cy="75" r="2.4" fill="#e3aa4b"/>
      <circle cx="55" cy="75" r="2.4" fill="#e3aa4b"/>
      <ellipse cx="32" cy="50" rx="18.5" ry="16.5" fill="#f8e6cb"/>
      <circle cx="13.5" cy="50" r="4.6" fill="#f8e6cb"/>
      <circle cx="50.5" cy="50" r="4.6" fill="#f8e6cb"/>
      <ellipse cx="25" cy="47" rx="2.2" ry="3.1" fill="#271810" stroke="none"/>
      <ellipse cx="39" cy="47" rx="2.2" ry="3.1" fill="#271810" stroke="none"/>
      <path d="M20.2 41.4 Q24.8 38.4 29.4 41.2" fill="none" stroke-width="1.7"/>
      <path d="M34.6 41.2 Q39.2 38.4 43.8 41.4" fill="none" stroke-width="1.7"/>
      <circle cx="20.5" cy="55" r="3.1" fill="#e57d6a" stroke="none" opacity=".7"/>
      <circle cx="43.5" cy="55" r="3.1" fill="#e57d6a" stroke="none" opacity=".7"/>
      <circle cx="32" cy="51.5" r="2.6" fill="#c94838" stroke-width="1.2"/>
      <path d="M23 56 Q32 59 41 56 Q37 64 32 64 Q27 64 23 56 Z" fill="#631d18" stroke-width="1.5"/>
      <path d="M27.5 60.2 Q32 63.3 36.5 60.2" fill="none" stroke="#e8897b" stroke-width="1.8"/>
      <path d="M10 32 C9 23 7 17 4 11 C13 11 20 17 24 27 Z" fill="#c0392b"/>
      <path d="M21 29 C24 18 28 11 32 5 C36 11 40 18 43 29 Z" fill="#e0aa50"/>
      <path d="M40 27 C44 17 51 11 60 11 C57 17 55 23 54 32 Z" fill="#2d7c69"/>
      <path d="M11 30 Q32 23 53 30 L51.5 38 Q32 31 12.5 38 Z" fill="#c0392b"/>
      <circle cx="4" cy="10" r="3.2" fill="#e9b85e"/>
      <circle cx="32" cy="5" r="3.6" fill="#e9b85e"/>
      <circle cx="60" cy="10" r="3.2" fill="#e9b85e"/>
    </g>`;
  function jokerFace(where) {
    return `<svg class="joker-svg ${where}" viewBox="0 0 64 80" width="64" height="80" aria-hidden="true" focusable="false">${JOKER_FIGURE}</svg>`;
  }
  function cardHtml(card, opts) {
    const o = opts || {};
    const joker = card.rank >= 15;
    const red = joker ? card.rank === 16 : (card.suit === 1 || card.suit === 3);
    const classes = ['card'];
    if (red) classes.push('red');
    if (joker) classes.push('joker', card.rank === 16 ? 'big' : 'small');
    if (o.selected) classes.push('selected');
    if (o.locked) classes.push('locked');
    let inner;
    if (joker) {
      inner = jokerFace('corner') + jokerFace('center');
    } else {
      const suit = P.SUITS[card.suit];
      inner = `<span class="card-ranks"><span class="card-rank">${P.rankLabel(card.rank)}</span><span class="card-suit">${suit}</span></span><span class="card-center">${suit}</span>`;
    }
    if (o.tag === 'div') {
      return `<div class="${classes.join(' ')}" aria-hidden="true">${inner}</div>`;
    }
    return `<button type="button" class="${classes.join(' ')}" data-card-id="${card.id}" aria-pressed="${o.selected ? 'true' : 'false'}" aria-label="${cardAria(card)}">${inner}</button>`;
  }

  function rankText(rank) { return P.rankLabel(rank); }
  function moveRankText(move) {
    if (move.rank === 17) return '大王';
    if (move.rank === 16) return '小王';
    if (move.rank === 15) return '2';
    return rankText(move.rank);
  }
  function moveText(move) {
    if (!move) return '';
    return `${move.name} ${moveRankText(move)}`;
  }

  // ── 渲染 ────────────────────────────────────────────────────────────────
  function renderHeader() {
    const e = state.engine;
    ui.roundNo.textContent = String(e.roundNo);
    if (ui.modeSummary) ui.modeSummary.textContent = settingsSummary(e.settings);
    if (ui.roleTag) {
      const black = e.blackSeat === 0;
      const info = e.roundInfo;
      const fallback = black && info && info.visible && info.blackInBottom
        ? `（♠${P.rankLabel(info.triggerRank)}顺位）` : '';
      ui.roleTag.textContent = `身份：${black ? '黑尖' : '捉方'}${fallback}`;
      ui.roleTag.classList.toggle('catcher', !black);
    }
    const humanCount = e.hands[0] ? e.hands[0].length : 0;
    ui.playerCount.textContent = humanCount > 0 ? `${humanCount} 张` : '已出完';
    ui.playerCount.classList.toggle('low', humanCount > 0 && humanCount <= 5);
    if (ui.historyBtn) ui.historyBtn.disabled = state.history.length === 0;
    if (ui.tableFelt) {
      ui.tableFelt.classList.add('players-3');
      ui.tableFelt.classList.remove('players-4');
    }
  }

  function renderSeats() {
    const e = state.engine;
    const publicBlack = e.publicBlackSeat();
    for (let seat = 1; seat <= 2; seat++) {
      const el = seat === 1 ? ui.seat1 : ui.seat2;
      if (!el) continue;
      const name = state.names[seat];
      const count = e.hands[seat] ? e.hands[seat].length : 0;
      const info = e.roundInfo;
      const trigger = info && info.visible && info.blackInBottom && info.blackSeat === seat
        ? `·♠${P.rankLabel(info.triggerRank)}` : '';
      const badge = publicBlack === seat ? `<span class="seat-mark">黑尖${trigger}</span>` : '';
      el.innerHTML = `<span class="avatar">${avatarInitial(name)}</span><div class="seat-text"><span class="seat-name">${PLAYERS[seat].role} · ${name}${badge}</span><span class="seat-meta">剩 ${count} 张</span></div>`;
      el.classList.toggle('turn', e.phase === 'play' && e.turn === seat);
    }
    if (ui.seat3) ui.seat3.hidden = true;
  }

  function renderTrick() {
    const e = state.engine;
    const top = e.topPlay;
    if (top) {
      ui.trickLabel.textContent = `当前最大：${playerName(e.topPlayer)} · ${moveText(top)}`;
      ui.trickCards.innerHTML = top.cards.map((c) => cardHtml(c, { tag: 'div', locked: true })).join('');
    } else {
      ui.trickLabel.textContent = e.phase === 'roundEnded' ? '本局结束' : '新的一轮';
      ui.trickCards.innerHTML = '';
    }
    if (e.phase === 'roundEnded') {
      ui.turnStatus.textContent = '本局结束';
    } else if (e.turn === 0) {
      ui.turnStatus.textContent = '轮到你出牌';
    } else if (e.turn != null) {
      ui.turnStatus.textContent = `${playerName(e.turn)} 正在想…`;
    } else {
      ui.turnStatus.textContent = '牌局准备中';
    }
  }

  function selectionInfo() {
    if (!state.selected.size) return { ok: false, reason: '还没选牌' };
    return state.engine.previewPlay(0, Array.from(state.selected));
  }

  function renderPlayerPrompt() {
    const e = state.engine;
    let html = '';
    if (e.phase === 'roundEnded') {
      html = '这一局结束了';
    } else if (e.turn !== 0) {
      html = `${playerName(e.turn)} 正在想…`;
    } else {
      const info = selectionInfo();
      if (!e.topPlay) {
        if (info.ok) html = `将出：${moveText(info.move)}`;
        else if (state.selected.size) html = info.reason;
        else html = '你先领出，选牌出牌。';
      } else {
        const legal = e.legalFor(0);
        if (!legal.length) html = '没有能压过的牌，只能不要。';
        else if (info.ok) html = `将出：${moveText(info.move)}`;
        else if (state.selected.size) html = info.reason;
        else html = '跟牌：可以出牌，也可以不要。';
      }
    }
    ui.playerPrompt.innerHTML = html;
  }

  function renderActionBar() {
    const e = state.engine;
    const human = e.phase === 'play' && e.turn === 0;
    const legal = human ? e.legalFor(0) : [];
    const info = human ? selectionInfo() : { ok: false };
    const canPass = human && !!e.topPlay;
    const canHint = human && legal.length > 0;
    const canPlay = human && info.ok;
    const passTitle = !e.topPlay ? '领出不能不要' : '可以不要';
    let html = '';
    html += `<button type="button" class="btn btn-ghost" data-action="pass" title="${passTitle}" ${canPass ? '' : 'disabled'}>不要</button>`;
    html += `<button type="button" class="btn btn-ghost" data-action="hint" title="再点一次换一手" ${canHint ? '' : 'disabled'}>提示</button>`;
    html += `<button type="button" class="btn btn-primary" data-action="play" ${canPlay ? '' : 'disabled'}>出牌</button>`;
    ui.actionBar.innerHTML = html;
  }

  function layoutHand() {
    const rows = ui.hand.querySelectorAll('.hand-row');
    rows.forEach((row) => {
      const cards = Array.from(row.children);
      if (!cards.length) return;
      cards.forEach((el) => { el.style.marginLeft = ''; });
      if (cards.length === 1) return;
      const rowWidth = row.clientWidth;
      const cw = cards[0].getBoundingClientRect().width;
      if (!rowWidth || !cw) return;
      const step = Math.min(cw - 4, Math.max(8, (rowWidth - cw) / (cards.length - 1)));
      const overlap = cw - step;
      cards.forEach((el, i) => {
        if (i > 0) el.style.marginLeft = `${-overlap}px`;
      });
    });
  }

  function renderHand() {
    const e = state.engine;
    const cards = e.hands[0] || [];
    if (!cards.length) {
      ui.hand.innerHTML = '<div class="hand-empty">已出完</div>';
      return;
    }
    const width = ui.hand.clientWidth || window.innerWidth;
    const n = cards.length;
    const rows = (width < 820 && n > 10) || n > 18 ? 2 : 1;
    const perRow = Math.ceil(n / rows);
    const chunks = [];
    for (let i = 0; i < n; i += perRow) chunks.push(cards.slice(i, i + perRow));
    ui.hand.innerHTML = chunks.map((chunk) => {
      const inner = chunk.map((card) => cardHtml(card, { selected: state.selected.has(card.id) })).join('');
      return `<div class="hand-row">${inner}</div>`;
    }).join('');
    layoutHand();
  }

  function clearHints() {
    state.hintList = [];
    state.hintIndex = -1;
    state.hintSig = null;
  }

  function renderAll() {
    if (state.screen !== 'game') return;
    renderHeader();
    renderSeats();
    renderTrick();
    renderHand();
    renderPlayerPrompt();
    renderActionBar();
  }

  function refreshSelection() {
    ui.hand.querySelectorAll('.card[data-card-id]').forEach((el) => {
      const on = state.selected.has(Number(el.dataset.cardId));
      el.classList.toggle('selected', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    renderPlayerPrompt();
    renderActionBar();
  }

  // ── 牌局流程 ────────────────────────────────────────────────────────────
  function humanTurn() {
    const e = state.engine;
    return state.screen === 'game' && !state.modalKind && e.phase === 'play' && e.turn === 0;
  }

  function startMatch() {
    clearTimer();
    closeSoundPanel();
    hideToast();
    state.epoch += 1;
    closeModal();
    state.selected.clear();
    clearHints();
    resetHistory();
    state.resultOpen = false;
    const opts = settingsEngineOptions(state.settings);
    state.settings = { ...opts };
    showScreen('game');
    state.engine.newMatch(state.settings);
    assignPlayerNames(3);
    if (sound) {
      sound.startMatchMusic();
      sfx('deal');
    }
    renderAll();
    showRoundInfoToast(state.engine.roundInfo);
    scheduleNext();
  }

  function startNextRound() {
    const e = state.engine;
    if (e.phase !== 'roundEnded' || e.roundResult == null) return;
    clearTimer();
    closeModal();
    state.epoch += 1;
    state.resultOpen = false;
    state.selected.clear();
    clearHints();
    resetHistory();
    const info = e.beginNextRound();
    sfx('deal');
    renderAll();
    showRoundInfoToast(info);
    scheduleNext();
  }

  function showRoundInfoToast(info) {
    if (!info) return;
    if (info.visible) {
      if (info.blackInBottom) {
        toast(`黑桃A在底，按♠${P.rankLabel(info.triggerRank)}顺位：${playerName(info.blackSeat)}为黑尖${info.bottom ? '，拿6张底牌' : ''}并先出。`, 6200);
      } else if (info.bottom) {
        toast(`明黑尖：${playerName(info.blackSeat)}拿6张底牌并先出。`, 5200);
      } else {
        toast(`明黑尖：${playerName(info.blackSeat)}先出。`, 4200);
      }
    } else {
      toast(info.roundNo === 1 ? '暗黑尖：身份未公开，首局黑桃3先出。' : '暗黑尖：身份未公开，上局头游先出。', 4200);
    }
  }

  function showRevealToast(event) {
    if (event && event.revealedByCard) toast('黑桃A被打出，黑尖身份公开。', 4200);
  }

  function openResultModal(silent) {
    if (state.resultOpen) return;
    const r = state.engine.roundResult;
    if (!r) return;
    state.resultOpen = true;
    const humanIsBlack = r.blackSeat === 0;
    const humanWin = (r.winnerSide === 'black' && humanIsBlack)
      || (r.winnerSide === 'catchers' && !humanIsBlack);
    if (!silent) sfx(humanWin ? 'roundWin' : 'roundLose');
    const allSeats = [0, 1, 2];
    const rows = allSeats.map((seat) => {
      const black = seat === r.blackSeat;
      return `<div class="result-row ${seat === 0 ? 'our' : ''}">
        <span class="pos">${black ? '黑尖' : '捉方'}</span>
        <span class="who">${playerName(seat)}</span>
        <span class="result-rem">${seat === r.winner ? '先出完' : `余 ${r.remaining[seat]} 张`}</span>
      </div>`;
    }).join('');
    const catchers = allSeats.filter((s) => s !== r.blackSeat).map(playerName).join('、');
    const bottomText = r.visible
      ? (r.blackInBottom
        ? `黑桃A在底，按♠${P.rankLabel(r.triggerRank)}顺位确定黑尖`
        : (r.bottom ? '明黑尖，有 6 张底牌' : '明黑尖，无底牌'))
      : '暗黑尖，无底牌';
    const title = r.winnerSide === 'black' ? '黑尖胜！' : '捉方胜！';
    const html = `<div class="modal result-modal" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="resultTitle">
      <div class="modal-kicker">第 ${r.roundNo} 局 · ${r.visible ? '明黑尖' : '暗黑尖'}${r.bottom ? ' · 有底牌' : ' · 无底牌'}</div>
      <h2 id="resultTitle">${title}</h2>
      <div class="result-order">${rows}</div>
      <div class="result-summary">
        <div class="big">${playerName(r.winner)}先出完</div>
        <div class="sub">身份公开：黑尖 ${playerName(r.blackSeat)}；捉方 ${catchers}</div>
        <div class="sub">${bottomText}${r.visible && r.bottom ? `；${playerName(r.blackSeat)} 拿了 6 张底牌` : ''}</div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-modal-action="history">查看记录</button>
        <button type="button" class="btn btn-ghost" data-modal-action="new-match">新开一场</button>
        <button type="button" class="btn btn-primary" data-modal-action="next-round">继续下一局</button>
      </div>
    </div>`;
    showModal(html, 'result', false);
  }

  function scheduleNext() {
    clearTimer();
    if (state.screen !== 'game' || state.modalKind) return;
    const e = state.engine;
    if (e.phase === 'roundEnded') {
      state.timer = setTimeout(() => {
        state.timer = null;
        openResultModal();
      }, 650);
      return;
    }
    if (e.phase !== 'play') return;
    if (e.turn === 0) return;
    state.timer = setTimeout(() => {
      state.timer = null;
      runAITurn();
    }, 480);
  }

  function runAITurn() {
    if (state.screen !== 'game' || state.modalKind) return;
    const e = state.engine;
    if (e.phase !== 'play' || e.turn === 0 || e.turn == null) return;
    const seat = e.turn;
    try {
      const legal = e.legalFor(seat);
      if (e.topPlay && !legal.length) {
        const event = e.pass(seat);
        recordAction(event);
        sfx('pass');
      } else {
        const move = e.chooseAI(seat);
        if (!move) {
          if (!e.topPlay) return;
          const event = e.pass(seat);
          recordAction(event);
          sfx('pass');
        } else {
          const event = e.play(seat, move.cards.map((c) => c.id));
          recordAction(event);
          showRevealToast(event);
          playMoveSfx(move);
        }
      }
    } catch (err) {
      console.error(err);
    }
    clearHints();
    if (state.selected.size) state.selected.clear();
    renderAll();
    scheduleNext();
  }

  function humanPlay() {
    if (!humanTurn()) return;
    const info = selectionInfo();
    if (!info.ok) {
      sfx('invalid');
      toast(info.reason || '先选出一手合法的牌。');
      return;
    }
    try {
      const event = state.engine.play(0, Array.from(state.selected));
      recordAction(event);
      showRevealToast(event);
      playMoveSfx(event.move);
      state.selected.clear();
      clearHints();
      renderAll();
      scheduleNext();
    } catch (err) {
      sfx('invalid');
      toast('这手牌现在不能出：' + (err && err.message ? err.message : String(err)), 4200);
    }
  }

  function humanPass() {
    if (!humanTurn()) return;
    const e = state.engine;
    if (!e.topPlay) {
      sfx('invalid');
      toast('领出不能不要。');
      return;
    }
    try {
      const event = e.pass(0);
      recordAction(event);
      sfx('pass');
      state.selected.clear();
      clearHints();
      renderAll();
      scheduleNext();
    } catch (err) {
      sfx('invalid');
      toast(err && err.message ? err.message : '现在不能不要。');
    }
  }

  function humanHint() {
    if (!humanTurn()) return;
    const e = state.engine;
    const moves = e.hintMoves(0);
    if (!moves.length) {
      sfx('invalid');
      toast('没有能压过的牌，只能不要。');
      return;
    }
    const sig = moves.map((m) => m.cards.map((c) => c.id).sort((a, b) => a - b).join(',')).join('|');
    if (state.hintSig !== sig || state.hintIndex < 0) {
      state.hintSig = sig;
      state.hintIndex = -1;
      state.hintList = moves;
    }
    state.hintIndex = (state.hintIndex + 1) % state.hintList.length;
    const move = state.hintList[state.hintIndex];
    state.selected = new Set(move.cards.map((c) => c.id));
    sfx('hint');
    refreshSelection();
  }

  function onCardClick(ev) {
    const btn = ev.target.closest('.card[data-card-id]');
    if (!btn) return;
    if (!humanTurn()) return;
    const id = Number(btn.dataset.cardId);
    if (state.selected.has(id)) state.selected.delete(id);
    else state.selected.add(id);
    sfx(state.selected.has(id) ? 'select' : 'deselect');
    clearHints();
    refreshSelection();
  }

  function onActionClick(ev) {
    const btn = ev.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;
    if (action === 'play') humanPlay();
    else if (action === 'pass') humanPass();
    else if (action === 'hint') humanHint();
  }

  // ── 启动与事件绑定 ──────────────────────────────────────────────────────
  ui.startBtn.addEventListener('click', () => {
    openSettings(false);
  });
  ui.startRulesBtn.addEventListener('click', openRules);
  ui.rulesBtn.addEventListener('click', openRules);
  if (ui.historyBtn) {
    ui.historyBtn.addEventListener('click', () => {
      if (state.modalKind) return;
      sfx('click');
      openHistory(false);
    });
  }
  ui.newGameBtn.addEventListener('click', () => openSettings(false));
  ui.hand.addEventListener('click', onCardClick);
  ui.actionBar.addEventListener('click', onActionClick);
  ui.modalLayer.addEventListener('click', (ev) => {
    const settingBtn = ev.target.closest('[data-setting]');
    if (settingBtn) {
      const key = settingBtn.dataset.setting;
      let value = settingBtn.dataset.settingValue === 'true';
      if (key === 'visible' && !value) state.settings.bottom = false;
      if (key === 'bottom' && value && !state.settings.visible) return;
      state.settings[key] = value;
      updateSettingsModal();
      sfx('click');
      return;
    }
    const tabBtn = ev.target.closest('[data-history-tab]');
    if (tabBtn) {
      state.historyTab = tabBtn.dataset.historyTab;
      updateHistoryModal();
      sfx('click');
      return;
    }
    const actionBtn = ev.target.closest('[data-modal-action]');
    if (actionBtn) {
      handleModalAction(actionBtn.dataset.modalAction);
      return;
    }
    if (ev.target === ui.modalLayer && state.modalClosable) {
      closeTopModal();
    }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.modalKind && state.modalClosable) {
      closeTopModal();
    }
  });
  ui.soundBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (ui.soundPanel.hidden) openSoundPanel();
    else closeSoundPanel();
  });
  ui.soundPanel.addEventListener('click', (ev) => ev.stopPropagation());
  document.addEventListener('click', () => {
    if (ui.soundPanel && !ui.soundPanel.hidden) closeSoundPanel();
  });
  ui.musicToggle.addEventListener('click', () => {
    if (!sound) return;
    sound.setMusicEnabled(!sound.musicEnabled);
    updateSoundUI();
    sfx('click');
  });
  ui.sfxToggle.addEventListener('click', () => {
    if (!sound) return;
    sound.setSfxEnabled(!sound.sfxEnabled);
    updateSoundUI();
    sfx('click');
  });
  window.addEventListener('resize', () => {
    if (state.screen === 'game') renderHand();
  });

  showScreen('start');
  updateSoundUI();
})();
