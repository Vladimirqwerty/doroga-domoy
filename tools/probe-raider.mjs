/* Headless-тест игры: гоняет game.js в Node с DOM-заглушкой.
   Запуск: node tools/test-game.mjs                                              */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ---------------- DOM-заглушка ---------------- */
let clock = 0;
let rafCb = null;
const timers = [];

const ctxStub = new Proxy({}, {
  get(t, p) {
    if (p in t) return t[p];
    if (p === 'createRadialGradient' || p === 'createLinearGradient') return () => ({ addColorStop() {} });
    if (p === 'measureText') return () => ({ width: 10 });
    return () => {};
  },
  set(t, p, v) { t[p] = v; return true; }
});

function makeClassList() {
  const set = new Set();
  return {
    add: (...c) => c.forEach(x => set.add(x)),
    remove: (...c) => c.forEach(x => set.delete(x)),
    contains: c => set.has(c),
    has: c => set.has(c),
    toggle: (c, force) => {
      if (force === undefined) { if (set.has(c)) { set.delete(c); return false; } set.add(c); return true; }
      if (force) set.add(c); else set.delete(c);
      return !!force;
    },
    get value() { return [...set].join(' '); }
  };
}

class El {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase();
    this.children = [];
    this.style = {};
    this.classList = makeClassList();
    this._text = '';
    this._html = '';
    this.handlers = {};
    this.offsetWidth = 40;
    this.title = '';
    this.id = '';
    this.width = 0; this.height = 0;
    this.__b = null;
  }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v); }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = String(v); this.children = []; }
  appendChild(c) { this.children.push(c); return c; }
  removeChild(c) { this.children = this.children.filter(x => x !== c); }
  remove() {}
  addEventListener(t, fn) { (this.handlers[t] = this.handlers[t] || []).push(fn); }
  removeEventListener() {}
  setPointerCapture() {} releasePointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0 }; }
  querySelector(sel) {
    if (sel === 'b') { if (!this.__b) { this.__b = new El('b'); this.children.push(this.__b); } return this.__b; }
    return null;
  }
  querySelectorAll() { return []; }
  getContext() { return ctxStub; }
  click() { if (this.onclick) this.onclick({ preventDefault() {} }); }
  fire(type, ev) { (this.handlers[type] || []).forEach(fn => fn(ev)); }
  find(pred) {
    for (const c of this.children) { if (pred(c)) return c; const r = c.find && c.find(pred); if (r) return r; }
    return null;
  }
}

const IDS = ['game', 'dayLabel', 'waveLabel', 'killLabel', 'hpFill', 'hpText', 'foodFill', 'foodText',
  'powerText', 'powerFill', 'invBar', 'joy', 'joyKnob', 'btnCraft', 'btnHarvest', 'btnAttack',
  'btnCloseBuild', 'btnEraseTool', 'buildPanel', 'buildTabs', 'buildList', 'buildHint', 'toast',
  'startOverlay', 'menuOverlay', 'helpOverlay', 'overOverlay', 'overStats', 'btnStart', 'btnContinue',
  'btnResume', 'btnSave', 'btnReset', 'btnMenuHelp', 'btnCloseHelp', 'btnRestart', 'btnMenu',
  'btnHelp', 'btnSound', 'buildBar', 'buildBarText', 'btnCancelBuild', 'levelLabel', 'classLabel',
  'regionLabel', 'petLabel', 'armorLabel', 'btnBike', 'classPick',
  'meters', 'noteChip', 'btnJournal', 'journalOverlay',
  'journalList', 'journalStat', 'btnCloseJournal', 'letterOverlay', 'letterChapter', 'letterDate',
  'letterTitle', 'letterText', 'letterAuthor', 'letterPlace', 'btnCloseLetter',
  'finaleOverlay', 'finaleDay', 'finaleText', 'finaleStats', 'btnCloseFinale',
  'proOverlay', 'proChapter', 'proDate', 'proTitle', 'proText', 'proChoices', 'stabChip',
  'npcsOverlay', 'npcList', 'btnCloseNpcs', 'proTip', 'btnNpcs', 'proObj',
  'charOverlay', 'charStats', 'charSlots', 'charBag', 'charBagN', 'charBagCap', 'btnChar', 'btnCloseChar',
  'skillsBar', 'skDash', 'skHeal', 'skDrone', 'skillOverlay', 'skillTree', 'skillPts', 'btnCloseSkills',
  'traitList', 'traitPts', 'perkList',
  'tradeOverlay', 'tradeTitle', 'tradeGold', 'tradeList', 'btnCloseTrade'];

const registry = new Map();
for (const id of IDS) { const e = new El(id === 'game' ? 'canvas' : 'div'); e.id = id; registry.set(id, e); }
// начальные классы из HTML
for (const id of ['buildPanel', 'buildBar', 'menuOverlay', 'helpOverlay', 'overOverlay',
  'journalOverlay', 'letterOverlay', 'finaleOverlay', 'charOverlay', 'skillOverlay', 'tradeOverlay', 'proOverlay',
  'btnBike', 'petLabel', 'armorLabel', 'skDash', 'skHeal', 'skDrone', 'proObj']) registry.get(id).classList.add('hidden');
// карточка по названию (точное совпадение блока .cname)
const cardByName = (name) => el('buildList').find(c => (c._html || '').indexOf('"cname">' + name + '<') >= 0);
const tabByName = (name) => el('buildTabs').find(t => t.textContent === name);

/* заглушка WebAudio: у Node его нет, а амбиент должен жить и в тестах */
class FakeAudioNode {
  constructor() {
    this.gain = { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
    this.frequency = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    this.Q = { value: 0.8 }; this.type = ''; this.buffer = null; this.loop = false;
  }
  connect() {} disconnect() {} start() {} stop() {}
}
class FakeAudioContext {
  constructor() {
    this.sampleRate = 44100; this.currentTime = 0;
    this.state = 'running'; this.destination = new FakeAudioNode();
  }
  resume() { return Promise.resolve(); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
  createBufferSource() { return new FakeAudioNode(); }
  createBiquadFilter() { return new FakeAudioNode(); }
  createGain() { return new FakeAudioNode(); }
  createOscillator() { return new FakeAudioNode(); }
}

const store = new Map();
const sandbox = {
  console,
  Math, Date, JSON, Object, Array, String, Number, Boolean, Error, Set, Map, isFinite, parseInt, parseFloat,
  AudioContext: FakeAudioContext,
  setTimeout: (fn) => { timers.push(fn); return timers.length; },
  clearTimeout: () => {},
  requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
  cancelAnimationFrame: () => {},
  performance: { now: () => clock },
  location: { search: '?dev=1', protocol: 'http:', href: 'http://localhost/' },
  navigator: {},
  localStorage: {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  },
  document: {
    hidden: false,
    // чипы ресурсов создаются динамически внутри #invBar — ищем и там
    getElementById: id => registry.get(id) || registry.get('invBar').find(c => c.id === id) || null,
    createElement: tag => new El(tag),
    querySelector: sel => (sel && sel[0] === '#' ? sandbox.document.getElementById(sel.slice(1)) : null),
    addEventListener: () => {},
    body: new El('body')
  }
};
sandbox.window = sandbox;
sandbox.addEventListener = () => {};
sandbox.innerWidth = 800; sandbox.innerHeight = 600; sandbox.devicePixelRatio = 1;

/* ---------------- Запуск игры ---------------- */
const errors = [];
vm.createContext(sandbox);
try {
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'art.js'), 'utf8'), sandbox, { filename: 'art.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'story.js'), 'utf8'), sandbox, { filename: 'story.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8'), sandbox, { filename: 'game.js' });
} catch (e) { errors.push('запуск: ' + e.message + '\n' + e.stack); }

const Z = () => sandbox.__zs;
if (errors.length) { console.log('Ошибки при запуске:\n' + errors.join('\n---\n')); process.exit(1); }
if (!Z()) { console.log('Отладочный хук не создан — init() не отработал'); process.exit(1); }
const el = id => registry.get(id);
const step = (seconds) => {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    clock += 16.7;
    if (!rafCb) break;
    const cb = rafCb; rafCb = null;
    try { cb(clock); } catch (e) { errors.push('кадр: ' + e.message + '\n' + e.stack); break; }
  }
};

/* ---------------- Проверки ---------------- */
const results = [];
const check = (name, cond, extra) => {
  results.push({ name, ok: !!cond, extra: extra === undefined ? '' : String(extra) });
};
/* сброс: sandbox = обычная песочница (пролог снят), prologue = новая игра с прологом */
const goSandbox = () => { el('btnReset').click(); Z().state.campaign.prologue = null; Z().state.campaign.act1 = true; Z().state.props = []; Z().state.time = 12; Z().state.paused = false; };
const goPrologue = () => { el('btnReset').click(); Z().state.paused = false; };
/* рестарт после смерти/миграции: resetGame даёт пролог — sandbox-блокам он мешает */
const zRestart = () => { el('btnRestart').click(); Z().state.campaign.prologue = null; Z().state.campaign.act1 = true; Z().state.props = []; };
const canvas = el('game');
const put = (wx, wy) => {
  const zz = 1.22;
  const ax = Z().player.x - Z().cam.x, ay = Z().player.y - Z().cam.y;
  const sx = zz * (wx - Z().cam.x) + (1 - zz) * ax, sy = zz * (wy - Z().cam.y) + (1 - zz) * ay;
  const ev = { clientX: sx, clientY: sy, bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true };
  canvas.fire('pointerdown', ev);
  canvas.fire('pointerup', ev);
};
  canvas.fire('pointerdown', ev);
  canvas.fire('pointerup', ev);
};
const out = [];
const note = (n, v) => out.push(n + ': ' + v);
try {
  el('btnStart').click();
  Z().state.campaign.prologue = null; Z().state.campaign.act1 = true; Z().state.props = []; Z().state.time = 12; Z().state.paused = false;
  const st = Z().state;
  const car = st.structs.find(s => s.type === 'car_wreck');
  st.time = Z().DAY_LEN + 2;
  const raiders = [];
  for (let i = 0; i < 4; i++) {
    const z = Z().spawnZombie('raider');
    if (z) { z.x = car.x * 36 + 18 + Math.round(Math.random() * 100 - 50); z.y = car.y * 36 + 18 + 200; raiders.push(z); }
  }
  note('рейдеров напущено', raiders.length);
  const hp0 = car.hp;
  for (let i = 0; i < 90; i++) step(1);
  note('остов после 90 с ночи с рейдерами', 'hp ' + hp0 + ' → ' + Math.round(car.hp) + (st.structs.includes(car) ? ' (стоит)' : ' (УНИЧТОЖЕН — removeStruct)'));
  note('цель рейдера — остов?', 'ближайшая структура от рейдера: ' + (st.structs[0] ? st.structs[0].type + '@' + st.structs[0].x + ',' + st.structs[0].y : 'нет структур'));
} catch (e) { note('ERROR', e.message); }
console.log(out.join('\n'));
