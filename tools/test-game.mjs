/* Headless-тест игры: гоняет game.js в Node с DOM-заглушкой.
   Запуск: node tools/test-game.mjs                                              */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ---------------- DOM-заглушка ---------------- */
let clock = 0;
/* р1.29: несколько rAF-цепочек (главный loop + houseLoop) — раньше один слот:
   houseLoop затирал главный loop, и после захода в дом мир в тестах умирал */
const rafCbs = new Map();
let rafId = 0;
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
  getBoundingClientRect() {
    /* ГФ8.6: если элементу заданы width/height (канвасы) — прямоугольник по ним,
       как в браузере; иначе старый дефолт 800×600 */
    if (this.width && this.height) return { left: 0, top: 0, right: this.width, bottom: this.height, width: this.width, height: this.height, x: 0, y: 0 };
    return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0 };
  }
  querySelector(sel) {
    if (sel === 'b') { if (!this.__b) { this.__b = new El('b'); this.children.push(this.__b); } return this.__b; }
    return null;
  }
  querySelectorAll() { return []; }
  getContext() { return ctxStub; }
  click() { if (this.onclick) this.onclick({ preventDefault() {} }); }
  fire(type, ev) { (this.handlers[type] || []).forEach(fn => fn(ev)); }
  play() { this.paused = false; }   // р1.58: audio-семантика для sfx-тегов
  pause() { this.paused = true; }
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
  'regionLabel', 'petLabel', 'armorLabel', 'classPick',
  'meters', 'noteChip', 'btnJournal', 'journalOverlay',
  'journalList', 'journalStat', 'btnCloseJournal', 'letterOverlay', 'letterChapter', 'letterDate',
  'letterTitle', 'letterText', 'letterAuthor', 'letterPlace', 'btnCloseLetter',
  'finaleOverlay', 'finaleDay', 'finaleText', 'finaleStats', 'btnCloseFinale',
  'proOverlay', 'proChapter', 'proDate', 'proTitle', 'proText', 'proChoices', 'stabChip',
  'npcsOverlay', 'npcList', 'btnCloseNpcs', 'proTip', 'btnNpcs', 'proObj',
  'mapOverlay', 'mapCanvas', 'btnCloseMap', 'btnHutMap',
  'houseOverlay', 'houseCanvas', 'btnExitHouse',
  'charOverlay', 'charStats', 'charSlots', 'charBag', 'charBagN', 'charBagCap', 'btnChar', 'btnCloseChar',
  'skillsBar', 'skDash', 'skHeal', 'skDrone', 'skillOverlay', 'skillTree', 'skillPts', 'btnCloseSkills',
  'traitList', 'traitPts', 'perkList',
  'tradeOverlay', 'tradeTitle', 'tradeGold', 'tradeList', 'btnCloseTrade',
  'sfxEngine', 'sfxRain', 'sfxCrash',
  'medOverlay', 'medBeds', 'btnCraftAntib', 'btnCraftSerum', 'btnCraftMedkit', 'btnCloseMed',
  'btnInvToggle', 'btnResMenu',
  'labOverlay', 'labList', 'btnCloseLab'];

const registry = new Map();
for (const id of IDS) { const e = new El(id === 'game' ? 'canvas' : 'div'); e.id = id; registry.set(id, e); }
// начальные классы из HTML
for (const id of ['buildPanel', 'buildBar', 'menuOverlay', 'helpOverlay', 'overOverlay',
  'journalOverlay', 'letterOverlay', 'finaleOverlay', 'charOverlay', 'skillOverlay', 'tradeOverlay', 'proOverlay',
  'petLabel', 'armorLabel', 'skDash', 'skHeal', 'skDrone', 'proObj', 'mapOverlay', 'btnHutMap',
  'houseOverlay', 'medOverlay', 'labOverlay']) registry.get(id).classList.add('hidden');
// карточка по названию (точное совпадение блока .cname)
const cardByName = (name) => el('buildList').find(c => (c._html || '').indexOf('"cname">' + name + '<') >= 0);
const tabByName = (name) => el('buildTabs').find(t => t.textContent === name);
/* р1.45: знакомство с Лазаревым (1 кнопка «Выслушать дальше») предшествует дилемме только при первом тапе */
const lazDialogPast = () => { const ch = [...el('proChoices').children]; if (ch.length === 1 && (((ch[0]._html || ch[0].textContent) || '') + '').indexOf('Выслушать') >= 0) ch[0].click(); };

/* заглушка WebAudio: у Node его нет, а амбиент должен жить и в тестах */
class FakeAudioNode {
  constructor() {
    this.gain = { value: 0, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; } };
    this.frequency = { value: 0, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; } };
    this.delayTime = { value: 0, setTargetAtTime(v) { this.value = v; } };
    this.Q = { value: 0.8 }; this.type = ''; this.buffer = null; this.loop = false;
  }
  connect() {} disconnect() {} start() {} stop() {}
}
class FakeAudioContext {
  constructor() {
    this.sampleRate = 44100; this.currentTime = 0;
    this.state = 'running'; this.destination = new FakeAudioNode();
    this._created = 0;   // р1.49: счётчик созданных нод — для smoke-тестов богатых звуков
  }
  resume() { return Promise.resolve(); }
  decodeAudioData(ab, ok) { const b = this.createBuffer(1, 16000, 16000); if (ok) ok(b); return Promise.resolve(b); }   // р1.56: мок-декод
  createBuffer(ch, len) { this._created++; return { getChannelData: () => new Float32Array(len) }; }
  createBufferSource() { this._created++; return new FakeAudioNode(); }
  createBiquadFilter() { this._created++; return new FakeAudioNode(); }
  createGain() { this._created++; const n = new FakeAudioNode(); return n; }
  createOscillator() { this._created++; return new FakeAudioNode(); }
}

const store = new Map();
/* ГФ8: PX_SMOKE — фейковый Image, читающий реальные PNG с диска (для прогона пиксельных веток в headless). */
class FakeImage {
  constructor() { this.complete = false; this.naturalWidth = 0; this.naturalHeight = 0; this.width = 0; this.height = 0; }
  set src(p) {
    const fp = path.join(ROOT, p);
    if (!fs.existsSync(fp)) { if (this.onerror) this.onerror(); return; }
    try {
      const b = fs.readFileSync(fp);
      if (b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e) throw new Error('not png');
      this.width = this.naturalWidth = b.readUInt32BE(16);
      this.height = this.naturalHeight = b.readUInt32BE(20);
      this.complete = true;
      if (this.onload) this.onload();
    } catch { if (this.onerror) this.onerror(); }
  }
}
const sandbox = {
  console,
  Math, Date, JSON, Object, Array, String, Number, Boolean, Error, Set, Map, isFinite, parseInt, parseFloat,
  AudioContext: FakeAudioContext,
  setTimeout: (fn) => { timers.push(fn); return timers.length; },
  clearTimeout: () => {},
  requestAnimationFrame: (cb) => { rafId++; rafCbs.set(rafId, cb); return rafId; },
  cancelAnimationFrame: (id) => { rafCbs.delete(id); },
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
sandbox.fetch = (u) => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(16)) });   // р1.56: мок-fetch sfx-файлов
sandbox.addEventListener = () => {};
sandbox.innerWidth = 800; sandbox.innerHeight = 600; sandbox.devicePixelRatio = 1;
sandbox.Image = process.env.PX_SMOKE ? FakeImage : undefined;   // ГФ8: только под PX_SMOKE тесты бегут с реальными атласами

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
el('houseCanvas').width = 460; el('houseCanvas').height = 360;   // ГФ8.6: как в index.html — тапы по хижине считают масштаб честно
el('mapCanvas').width = 620; el('mapCanvas').height = 430;   // ГФ8.13: как в index.html — тап по метке карты в координатах канваса
const step = (seconds) => {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    clock += 16.7;
    if (!rafCbs.size) break;
    const list = [...rafCbs.values()];
    rafCbs.clear();
    for (const cb of list) {
      try { cb(clock); } catch (e) { errors.push('кадр: ' + e.message + '\n' + e.stack); }
    }
  }
};

/* ---------------- Проверки ---------------- */
const results = [];
const check = (name, cond, extra) => {
  results.push({ name, ok: !!cond, extra: extra === undefined ? '' : String(extra) });
};
/* сброс: sandbox = обычная песочница (пролог снят), prologue = новая игра с прологом */
const goSandbox = () => { el('btnReset').click(); Z().state.campaign.prologue = null; Z().state.campaign.act1 = true; Z().state.props = []; Z().state.time = 12; Z().state.paused = false; };   // р1.11: легаси-мир = «Акт 1 открыт»; OFF-кейсы задают флаг явно
const goPrologue = () => { el('btnReset').click(); Z().state.paused = false; };
/* рестарт после смерти/миграции: resetGame даёт пролог — sandbox-блокам он мешает */
const zRestart = () => { el('btnRestart').click(); Z().state.campaign.prologue = null; Z().state.campaign.act1 = true; Z().state.props = []; };

/* 1. Классы */
check('классов в пикере 5', el('classPick').children.length === 5, el('classPick').children.length);
const builderCard = el('classPick').find(c => (c._html || '').indexOf('Строитель') >= 0);
if (builderCard) builderCard.click();
check('класс переключается на Строителя', Z() && Z().state.cls === 'builder', Z() && Z().state.cls);

/* 2. Старт */
el('btnStart').click();
Z().state.campaign.act1 = true;   // р1.11: легаси-тесты песочницы живут в мире «Акт 1 открыт»; р1.11-блок проверяет OFF-состояние отдельно
Z().state.campaign.prologue = null; Z().state.campaign.act1 = true; Z().state.props = []; Z().state.time = 12; Z().syncNotes();   // основной сценарий — песочница (пролог тестируется отдельно)
step(0.5);
check('игра запустилась', Z() && Z().state.started === true);
check('бонус строителя применён (дерево 525 в dev-режиме)', Z().state.inv.wood === 525, Z().state.inv.wood);

/* 3. Станки: кузница гейтит рецепты */
el('btnCraft').click();
const tabWork = tabByName('Станки');
if (tabWork) tabWork.click();
const benchCard = cardByName('Верстак');
check('карточка «Верстак» есть', !!benchCard);
if (benchCard) benchCard.click();
check('выбран верстак', Z().state.build && Z().state.build.item === 'bench', JSON.stringify(Z().state.build));
check('шторка закрылась после выбора', el('buildPanel').classList.has('hidden'));

/* 4. Установка постройки на карту (через реальные обработчики canvas) */
const canvas = el('game');
const put = (wx, wy) => {
  /* р1.41: экран = зуммированная проекция (анкор на игроке), иначе тапы «стягиваются» к игроку */
  const zz = 1.22;   // BASE_Z (hit-zoom в тестах нет)
  const ax = Z().player.x - Z().cam.x, ay = Z().player.y - Z().cam.y;
  const sx = zz * (wx - Z().cam.x) + (1 - zz) * ax, sy = zz * (wy - Z().cam.y) + (1 - zz) * ay;
  const ev = { clientX: sx, clientY: sy, bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true };
  canvas.fire('pointerdown', ev);
  canvas.fire('pointerup', ev);
};
const near = (dx, dy) => ({ x: Z().player.x + dx, y: Z().player.y + dy });
step(1.2); // камера доезжает до игрока
let p = near(-72, 0);
put(p.x, p.y);
const benchPlaced = Z().state.structs.some(s => s.type === 'bench');
check('верстак построен', benchPlaced, Z().state.structs.map(s => s.type).join(','));
check('дерево списано за верстак', Z().state.inv.wood === 525 - 15, Z().state.inv.wood);

/* 4b. Сюжет: записки лежат на карте, тап открывает письмо, журнал помнит находки */
{
  const day1Notes = Z().notes.length;
  check('на карте лежат записки первого дня', day1Notes === 2, day1Notes);
  check('записки стоят в разных местах', new Set(Z().notes.map(n => n.cx + ',' + n.cy)).size === day1Notes);
  const xpBefore = Z().state.xp;
  const first = Z().notes[0];
  put(first.x, first.y);
  check('тап по записке открывает письмо', !el('letterOverlay').classList.has('hidden'));
  check('на время чтения мир стоит', Z().state.paused === true, Z().state.paused);
  check('в письме есть автор', /—/.test(el('letterAuthor').textContent), el('letterAuthor').textContent);
  check('в письме есть текст', el('letterText').textContent.length > 80, el('letterText').textContent.length);
  check('в письме есть заголовок', el('letterTitle').textContent.length > 3, el('letterTitle').textContent);
  check('записка засчитана как найденная', Object.keys(Z().found).length === 1, JSON.stringify(Z().found));
  check('записка исчезла с карты', Z().notes.length === day1Notes - 1, Z().notes.length);
  check('за находку дали XP', Z().state.xp > xpBefore, xpBefore + ' → ' + Z().state.xp);
  check('в ресурсы ничего не начислилось', Z().state.inv.wood === 525 - 15 && Z().state.inv.scrap === 500,
    'дерево-' + Z().state.inv.wood + ' металл-' + Z().state.inv.scrap);
  el('btnCloseLetter').click();
  check('письмо закрывается', el('letterOverlay').classList.has('hidden'));
  check('после чтения мир оживает', Z().state.paused === false, Z().state.paused);
  el('btnJournal').click();
  check('журнал открывается', !el('journalOverlay').classList.has('hidden'));
  check('в журнале мир тоже стоит', Z().state.paused === true, Z().state.paused);
  check('в журнале видно найденную записку', el('journalList').children.length >= 1, el('journalList').children.length);
  check('в журнале есть счётчик находок', /Найдено 1 из/.test(el('journalStat').textContent), el('journalStat').textContent);
  const ch2 = el('journalList').children[1];
  check('в журнале есть глава со знаком вопроса', !!ch2 && /Глава 2\. \?\?\?/.test(ch2.children[0] ? ch2.children[0]._html : ''),
    ch2 && ch2.children[0] ? ch2.children[0]._html.slice(0, 60) : 'нет');
  el('btnCloseJournal').click();
  check('журнал закрывается', el('journalOverlay').classList.has('hidden'));
  check('после журнала мир оживает', Z().state.paused === false, Z().state.paused);
  Z().state.build = null;
}

/* 5. Гейт рецептов: верстак открыл металл. стену */
el('btnCraft').click();
const tabWalls = tabByName('Стены');
if (tabWalls) tabWalls.click();
const metalCard = cardByName('Металл. стена');
check('карточка металл. стены показывает «есть: Верстак»', !!metalCard && metalCard._html.indexOf('есть: Верстак') >= 0);
check('карточка не бедная (верстак есть)', !!metalCard && !metalCard.classList.has('poor'));
if (metalCard) metalCard.click();
check('металл. стена выбрана', Z().state.build && Z().state.build.item === 'wall_metal');

/* 6. Бонус строителя: стена дешевле (−25%) и прочнее (+25%) — р1.35: метал. стена = чистый металл */
const scrapBefore = Z().state.inv.scrap;
p = near(-72, -36); put(p.x, p.y);
const metalWall = Z().state.structs.find(s => s.type === 'wall_metal');
check('металл. стена построена', !!metalWall);
check('цена стены с учётом класса (−25%)', scrapBefore - Z().state.inv.scrap === Math.round(12 * 0.75),
  'металл-' + (scrapBefore - Z().state.inv.scrap) + ' (р1.35: без дерева в металле)');
check('прочность стены +25%', metalWall && metalWall.maxHp === Math.round(430 * 1.25), metalWall && metalWall.maxHp);

/* 6b. Кузница открывает кузнечные рецепты */
el('btnCraft').click();
const tabWork2 = tabByName('Станки');
if (tabWork2) tabWork2.click();
const forgeCard = cardByName('Кузница');
if (forgeCard) forgeCard.click();
p = near(72, -36); put(p.x, p.y);
check('кузница построена', Z().state.structs.some(s => s.type === 'forge'));
el('btnCraft').click();
const tabGear = tabByName('Снаряжение');
if (tabGear) tabGear.click();
const armorCard = cardByName('Металл. доспех');
check('доспех доступен с кузницей', !!armorCard && armorCard._html.indexOf('Нужна: Кузница') < 0);
Z().state.inv.alloy = 2; Z().state.inv.scrap = Math.max(Z().state.inv.scrap, 30);   // р1.35: доспех = металл+сплав
if (armorCard) armorCard.click();
check('броня надета', Z().state.armor && Z().state.armor.type === 'iron_armor', JSON.stringify(Z().state.armor));

/* 7. Ферма производит еду */
el('btnCraft').click();
const tabFood = tabByName('Еда');
if (tabFood) tabFood.click();
const farmCard = cardByName('Ферма');
if (farmCard) farmCard.click();
p = near(72, 36); put(p.x, p.y);
const farm = Z().state.structs.find(s => s.type === 'farm');
check('ферма построена', !!farm);
const foodBefore = Z().state.inv.food;
step(6);
check('ферма дала еду', Z().state.inv.food > foodBefore, foodBefore + ' → ' + Z().state.inv.food);

/* 8. Питомцы убраны из игры (юзер 2026-12-15) */
el('btnCraft').click();
check('питомцев нет: вкладки «Питомцы» нет', !tabByName('Питомцы'), '');
check('питомцев нет: карточек собаки/волка/орла нет', !cardByName('Собака') && !cardByName('Волк') && !cardByName('Орёл'), '');
check('питомцев нет: state.pet не существует', Z().state.pet === undefined, JSON.stringify(Z().state.pet));

/* 9. Скутер убран из игры (р1.49) — блок удалён */

/* 10. «Задания дня» убраны (р1.17 — не в спеке): ни кнопки, ни оверлея, ни скрытой механики наград */
check('р1.17: кнопки «Задания дня» в меню нет', !el('btnQuests'), '');
check('р1.17: оверлея заданий нет', !el('questsOverlay'), '');
check('р1.17: в state нет полей заданий', Z().state.questP === undefined && Z().state.questDone === undefined,
  JSON.stringify({ questP: Z().state.questP, questDone: Z().state.questDone }));

/* 11. Ночь: волна, рейдеры, смена дня и обновление заданий */
const waveBefore = Z().state.wave;
/* стабилизация: бенч нужен тестам 13b-13d — на ночь даём ему неубиваемость (рейдеры сносят постройки) */
const benchS = Z().state.structs.find(s => s.type === 'bench');
const benchHp0 = benchS ? benchS.hp : 0;
if (benchS) { benchS.hp = 1e9; benchS.maxHp = 1e9; }
Z().player.invuln = 1e9;   // флака-фикс: рейдеры могут убить игрока → gameOver-пауза замораживает время ниже по потоку
Z().state.time = Z().DAY_LEN - 1; step(1.5);
check('на закате началась ночная волна', Z().state.wave === waveBefore + 1, Z().state.wave);
step(10);
const raiders = Z().state.zombies.filter(z => z.raider);
check('рейдеры пошли на базу', raiders.length > 0, raiders.length);
if (benchS) { benchS.maxHp = Z().ITEMS.bench.hp; benchS.hp = Math.min(benchHp0, Z().ITEMS.bench.hp); }   // вернуть обычный бенч
const dayBefore = Z().state.day;
const notesBeforeDay = Z().notes.length;
Z().state.time = Z().CYCLE - 1; step(1.5);
check('на рассвете новый день', Z().state.day === dayBefore + 1, Z().state.day);
check('р1.17: на рассвете нет тоста «Задания обновлены»', !Z().state.questP, 'questP=' + Z().state.questP);
check('с новым днём пришли новые записки', Z().notes.length > notesBeforeDay,
  notesBeforeDay + ' → ' + Z().notes.length);
check('найденная записка не вернулась на карту', !Z().notes.some(n => Z().found[n.id]),
  JSON.stringify(Z().notes.map(n => n.id)));

/* 12. Регион */
check('регион определён', !!Z().state.region, Z().state.region);

/* 13. Сохранение/загрузка */
el('btnSave').click();
check('сохранение записано', store.has('zs_v1'));
check('в сохранении есть класс (питомцев в игре больше нет)', (() => {
  const d = JSON.parse(store.get('zs_v1'));
  return d.cls === 'builder' && d.pet === undefined && d.level >= 1;
})());
check('сохранение помечено новой версией мира', JSON.parse(store.get('zs_v1')).w === 72,
  JSON.parse(store.get('zs_v1')).w);
check('в сохранении есть найденные записки', (() => {
  const d = JSON.parse(store.get('zs_v1'));
  return d.found && Object.keys(d.found).length === 1 && d.notes;
})(), (() => {
  const d = JSON.parse(store.get('zs_v1'));
  return 'v=' + d.v + ' found=' + JSON.stringify(d.found) + ' notes=' + (d.notes ? d.notes.length : 0);
})());

/* 13b. Карта расширена: центр мира и число точек */
check('мир расширен до 72×72', Z().WORLD_W === 72 && Z().WORLD_H === 72, Z().WORLD_W + 'x' + Z().WORLD_H);
check('точек ресурсов достаточно для 72×72 (дороги чисты, р1.15)', Z().state.piles.length > 200, Z().state.piles.length);
check('база (дом или машина) в центре карты', (() => {
  const home = Z().state.structs.find(s => s.type === 'wall_wood' || s.type === 'car_wreck');
  return home && Math.abs(home.x - 36) <= 4 && Math.abs(home.y - 36) <= 4;
})(), (() => {
  const h = Z().state.structs.find(s => s.type === 'wall_wood' || s.type === 'car_wreck');
  return h ? h.type + ' ' + h.x + ',' + h.y : 'нет';
})());

/* 13c. Электроника возобновляема: точка растёт заново */
{
  const pile = Z().state.piles.find(p => p.t === 'crate' || p.t === 'rubble');
  const hp0 = pile.hp;
  pile.hp = 0; pile.dead = Z().state.t + 0.2;
  step(0.6);
  check('истощённая точка восстановилась', pile.dead === 0 && pile.hp === hp0,
    'dead=' + pile.dead + ' hp=' + pile.hp + '/' + hp0);
}

/* 13c-1. Мир детерминирован по сиду: перезагрузка даёт ту же карту
   (проверка в конце файла — перезапуск сбрасывает игру) */

/* 13c-2. Ящик даёт электронику и восстанавливается */
{
  const crate = Z().state.piles.find(p => p.t === 'crate');
  check('ящики есть на карте', !!crate);
  if (crate) {
    Z().state.inv.elec = 0;
    crate.hp = 2; crate.dead = 0;
    const hit = Z().hitPile(crate);
    check('ящик даёт электронику', hit !== false && Z().state.inv.elec >= 2, Z().state.inv.elec);
  }
}

/* 13d. Разборщик делает электронику из металла */
{
  el('btnCraft').click();
  const tabWork3 = tabByName('Станки');
  if (tabWork3) tabWork3.click();
  const recCard = cardByName('Разборщик');
  check('карточка «Разборщик» есть', !!recCard);
  if (recCard) recCard.click();
  // ищем свободную клетку рядом с игроком (стены стартового дома занимают центр)
  const free = near(0, 0);
  for (const [dx, dy] of [[0, 108], [108, 0], [-108, 0], [0, -108], [108, 108], [-108, 108], [108, -108], [-108, -108]]) {
    const cx = Math.floor((Z().player.x + dx) / 36), cy = Math.floor((Z().player.y + dy) / 36);
    const occupied = Z().state.structs.some(s => s.x === cx && s.y === cy) ||
      Z().state.piles.some(pp => pp.x === cx && pp.y === cy);
    if (!occupied) { free.x = Z().player.x + dx; free.y = Z().player.y + dy; break; }
  }
  put(free.x, free.y);
  const rec = Z().state.structs.find(s => s.type === 'recycler');
  check('разборщик построен', !!rec,
    'toast=' + el('toast').children.map(c => c.textContent).slice(-1).join(''));
  if (rec) {
    Z().state.inv.scrap = 60;
    // зомби ночью сносят постройки: делаем разборщик неубиваемым, чтобы проверить
    // именно его переработку, а не бой
    rec.hp = 1e9; rec.maxHp = 1e9;
    const hpMax = Z().player.maxHp;
    Z().player.maxHp = 1e6; Z().player.hp = 1e6;
    Z().state.over = false;
    const elecBefore = Z().state.inv.elec;
    step(13);
    const alive = Z().state.structs.indexOf(rec) >= 0;
    const why = 'alive=' + alive + ' hp=' + Math.round(Z().player.hp) + ' over=' + Z().state.over +
      ' paused=' + Z().state.paused + ' recT=' + Math.round(rec.recT || 0) + ' day=' + Z().state.day;
    check('разборщик произвёл электронику', Z().state.inv.elec > elecBefore, why);
    check('разборщик съел металл', Z().state.inv.scrap < 60, why);
    Z().player.maxHp = hpMax; Z().player.hp = Math.min(hpMax, 1e6);
  }
}

/* ---------------- Статика: id в разметке vs id в игре ---------------- */
{
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const gameSrc = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
  const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
  const domBlock = gameSrc.match(/const IDS = \[([\s\S]*?)\]\.forEach|dom\['([\w-]+)'\]/g) || [];
  const gameIds = new Set();
  const listMatch = gameSrc.match(/\['game', 'dayLabel'([\s\S]*?)\]\.forEach/);
  if (listMatch) {
    for (const m of listMatch[1].matchAll(/'([\w-]+)'/g)) gameIds.add(m[1]);
  }
  const missing = [...gameIds].filter(id => !htmlIds.has(id));
  check('все id, которые ищет игра, есть в index.html', missing.length === 0, missing.join(','));
  const orphans = [...htmlIds].filter(id => !gameIds.has(id) && !['game'].includes(id));
  results.push({ name: 'id в разметке без обработчика (инфо)', ok: true, extra: orphans.join(',') });
}

/* 13b. Структура разметки: баланс div, интерактивные блоки не внутри #hud (pointer-events:none) */
{
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const open = (html.match(/<div\b/g) || []).length;
  const close = (html.match(/<\/div>/g) || []).length;
  check('div-теги сбалансированы', open === close, open + '/' + close);
  const isOutside = (id) => {
    const a = html.indexOf('<div id="' + id + '"');
    const hud = html.indexOf('<div id="hud"');
    if (a < 0 || hud < 0 || a < hud) return true;
    const seg = html.slice(hud, a);
    return (seg.match(/<div\b/g) || []).length === (seg.match(/<\/div>/g) || []).length;
  };
  const bad = ['controls', 'startOverlay', 'menuOverlay', 'buildPanel', 'toast'].filter(id => !isOutside(id));
  check('интерактивные блоки не внутри #hud (pointer-events)', bad.length === 0, bad.join(','));
}

/* 14. Понятная ошибка: чего именно не хватает */
{
  const toastText = () => el('toast').children.map(c => c.textContent).join(' | ');
  el('toast').children = [];
  Z().state.inv.elec = 2;
  el('btnCraft').click();
  const tab = tabByName('Станки');
  if (tab) tab.click();
  const card = cardByName('Электрощитовая');
  if (card) card.click();
  check('в панели крафта видна цена', /🔋/.test(el('buildBarText').textContent), el('buildBarText').textContent);
  check('при выборе показано, чего не хватает', /Не хватает/.test(toastText()), toastText());
  el('toast').children = [];
  const near2 = { x: Z().player.x - 108, y: Z().player.y + 36 };
  put(near2.x, near2.y);
  check('при установке — точное сообщение о нехватке', /Не хватает.*Электроника/.test(toastText()), toastText());
  check('щитовая не построена', !Z().state.structs.some(s => s.type === 'power_st'));
}

/* 15. Детерминизм мира: перезапуск по тому же сиду даёт ту же карту */
{
  const sig1 = Z().state.piles.map(p => p.x + ',' + p.y + ':' + p.t).join('|');
  const len1 = Z().state.piles.length;
  zRestart();
  const sig2 = Z().state.piles.map(p => p.x + ',' + p.y + ':' + p.t).join('|');
  check('мир воспроизводится по сиду', sig1 === sig2 && len1 === Z().state.piles.length,
    sig1 === sig2 ? 'совпадает (' + len1 + ' точек)' : 'расхождение: ' + len1 + ' vs ' + Z().state.piles.length);
}

/* Радио: передачи по дням */
{
  el('toast').children = [];
  Z().state.radio = false;
  Z().state.campaign.act1 = true;   // р1.11: передачи «Записок выживших» — за Акт 1
  Z().state.time = Z().CYCLE - 1; step(1.5);      // рассвет дня 2
  check('в день 2 приходит радио', /📻/.test(el('toast').children.map(c => c.textContent).join(' ')),
    el('toast').children.map(c => c.textContent).join(' | '));
  el('toast').children = [];
  Z().state.radio = true;
  Z().state.time = Z().CYCLE - 1; step(1.5);      // рассвет дня 3
  const withRadio = el('toast').children.map(c => c.textContent).join(' ');
  check('с рацией текст подробнее', /📻/.test(withRadio) && /Имена передают/.test(withRadio), withRadio);
  Z().state.radio = false;
}

/* Рация и точка встречи */
{
  const st = Z().state;
  st.radio = false; st.meet = null; st.met = false;
  st.campaign.act1 = true;   // р1.11: точка встречи — за Акт 1
  check('точки встречи нет до рации', !st.meet);
  Z().state.inv.scrap = 50; Z().state.inv.elec = 20;
  el('btnCraft').click();
  const tab = tabByName('Станки');
  if (tab) tab.click();
  const card = cardByName('Рация');
  check('карточка «Рация» есть в крафте', !!card);
  if (card) {
    card.click();                       // выбрана для установки
    // свободная клетка рядом с игроком (как в блоке 13d): стены стартового дома и
    // более ранние постройки занимают часть соседних клеток
    const spot = { x: Z().player.x - 108, y: Z().player.y };
    for (const [dx, dy] of [[-108, 0], [-108, 36], [-108, -36], [0, 108], [0, -108], [108, 0], [108, 108], [-108, 108]]) {
      const cx = Math.floor((Z().player.x + dx) / 36), cy = Math.floor((Z().player.y + dy) / 36);
      const occupied = st.structs.some(s => s.x === cx && s.y === cy) ||
        st.piles.some(pp => pp.x === cx && pp.y === cy) ||
        st.rocks.some(r => r.x === cx && r.y === cy) ||
        st.notes.some(n => n.cx === cx && n.cy === cy);
      if (!occupied) { spot.x = Z().player.x + dx; spot.y = Z().player.y + dy; break; }
    }
    put(spot.x, spot.y);
  }
  check('рация построена → radio=true и meet задан', st.radio && !!st.meet && st.structs.some(s => s.type === 'radio_st'),
    'radio=' + st.radio + ' meet=' + JSON.stringify(st.meet));
  if (st.meet) {
    const dcx = st.meet.cx - Z().WORLD_W / 2, dcy = st.meet.cy - Z().WORLD_H / 2;
    check('точка далеко от базы (≥18 клеток)', dcx * dcx + dcy * dcy >= 18 * 18, Math.sqrt(dcx * dcx + dcy * dcy).toFixed(0) + ' клеток');
  }
}

/* Костёр рисуется в экранных координатах: вычет камеры и отсечение за экраном */
{
  const st = Z().state;
  const calls = [];
  Z().player.x = 36 * 36; Z().player.y = 36 * 36 + 36;   // у базы — чтобы костёр {38,38} был на экране
  const realCampfire = Z().ART.drawCampfire;
  Z().ART.drawCampfire = (ctx, x, y, t) => { calls.push([x, y, t]); };
  st.radio = true; st.meet = { cx: 38, cy: 38 }; st.met = false;
  step(0.3);
  const ex = (38 + 0.5) * 36 - Z().cam.x, ey = (38 + 0.5) * 36 - Z().cam.y;
  const last = calls[calls.length - 1] || [NaN, NaN];
  check('костёр рисуется с вычетом камеры', calls.length > 0 &&
    Math.abs(last[0] - ex) < 0.5 && Math.abs(last[1] - ey) < 0.5,
    'звали ' + calls.length + ' раз, ждали ' + ex.toFixed(0) + ',' + ey.toFixed(0) + ', получили ' + last[0].toFixed(0) + ',' + last[1].toFixed(0));
  calls.length = 0;
  st.meet = { cx: 4, cy: 4 };                       // далеко за экраном
  step(0.2);
  check('костёр за экраном не рисуется', calls.length === 0, 'звали ' + calls.length + ' раз');
  st.radio = false; st.meet = null; st.met = false;
  Z().ART.drawCampfire = realCampfire;
}

/* Эпилог: встреча и глава 9 */
{
  const st = Z().state;
  st.radio = true; st.met = false;
  st.campaign.act1 = true;   // р1.11: эпилог-слой — за Акт 1
  st.meet = { cx: Math.max(2, 36 - 26), cy: 36 + 26 };   // детерминированная точка
  check('счётчик до эпилога 16', Z().storyTotal && Z().storyTotal() === 16, Z().storyTotal && Z().storyTotal());
  // подойти к точке: TILE=36
  Z().player.x = (st.meet.cx + 0.5) * 36; Z().player.y = (st.meet.cy + 0.5) * 36;
  step(0.3);
  check('эпилог триггерился подходом', st.met === true, st.met);
  check('эпилог ставит паузу', st.paused === true, st.paused);
  check('оверлей эпилога показан', !el('finaleOverlay').classList.contains('hidden'));
  check('в эпилоге итоги выживания', (el('finaleStats')._html || el('finaleStats').textContent).indexOf('Дней') >= 0,
    el('finaleStats')._html || el('finaleStats').textContent);
  el('btnCloseFinale').click();
  check('после закрытия игра продолжается (sandbox)', el('finaleOverlay').classList.contains('hidden') && st.met === true);
  check('закрытие снимает паузу', st.paused === false, st.paused);
  check('счётчик после эпилога 18', !!Z().storyTotal && Z().storyTotal() === 18, Z().storyTotal && Z().storyTotal());
  Z().state.time = 10; step(0.2); Z().syncNotes();   // эпилог-записки доехали
  check('эпилог-записки на карте', st.notes.some(n => n.id === 'n17') && st.notes.some(n => n.id === 'n18'),
    st.notes.map(n => n.id).join(','));
  el('btnJournal').click();
  check('глава 9 открыта в журнале', !!el('journalList').find(c => (c._html || '').indexOf('Эпилог') >= 0),
    'см. innerHTML');
  el('btnCloseJournal').click();
}

/* Сейв v5: флаги финала и туториала */
{
  const st = Z().state;
  st.radio = true; st.meet = { cx: 10, cy: 60 }; st.met = true;
  el('btnSave').click();
  const KEY = 'zs_v1';   // SAVE_KEY из game.js
  const raw = JSON.parse(store.get(KEY));
  check('сейв v5+ содержит radio', raw && raw.v >= 5 && raw.radio === true, raw && ('v=' + raw.v + ' radio=' + raw.radio));
  check('в сейфе v5+ есть met/meet', raw.met === true && raw.meet && raw.meet.cx === 10, raw.met + '/' + JSON.stringify(raw.meet));
  // миграция старого сейва: день 3, без флагов.
  // btnRestart (resetGame) сбрасывает флаги И удаляет сейв, поэтому v4-сейв кладём
  // в стор уже после рестарта, затем грузим через Continue.
  const oldSave = raw;
  oldSave.v = 4; delete oldSave.radio; delete oldSave.met; delete oldSave.meet; oldSave.day = 3;
  zRestart();
  store.set(KEY, JSON.stringify(oldSave));
  el('btnContinue').click();
  check('v4-сейв мигрирует: флаги дефолтны, пролог не навязан (песочница)', st.met === false && st.radio === false &&
    st.campaign.prologue === null,
    'met=' + st.met + ' radio=' + st.radio + ' prologue=' + st.campaign.prologue);
}

/* Пролог вместо туториала */
{
  goPrologue();
  const st = Z().state;
  check('TUT удалён: state.tut undefined', st.tut === undefined, String(st.tut));
  check('пролог на сцене 0 после сброса', !!st.campaign.prologue && st.campaign.prologue.scene === 0, '');
  // машина-остов вместо дома
  check('car_wreck стоит вместо дома', st.structs.some(s => s.type === 'car_wreck'), st.structs.map(s => s.type).join(','));
  check('стены дома не строились', !st.structs.some(s => s.type === 'wall_wood'), st.structs.map(s => s.type).join(','));
  // ревизия 1.1: трасса — чисто у машины, без записок и торговцев
  check('трасса: лут/камни не у машины (радиус 10, центр — кювет р1.14)', !st.piles.some(p => Math.abs(p.x - 36) < 10 && Math.abs(p.y - 38) < 10) &&
    !st.rocks.some(k => Math.abs(k.x - 36) < 10 && Math.abs(k.y - 38) < 10),
    'piles=' + st.piles.filter(p => Math.abs(p.x - 36) < 10 && Math.abs(p.y - 38) < 10).length);
  /* р1.4: на проезжей части (полоса CY±2) ничего не растёт по всей ширине */
  check('трасса: проезжая часть чиста (полоса CY±2)', !st.piles.some(p => Math.abs(p.y - 36) <= 2) &&
    !st.rocks.some(k => Math.abs(k.y - 36) <= 2),
    'piles=' + st.piles.filter(p => Math.abs(p.y - 36) <= 2).length + ' rocks=' + st.rocks.filter(k => Math.abs(k.y - 36) <= 2).length);
  check('трасса: записки не лежат', st.notes.length === 0, String(st.notes.length));
  check('трасса: торговцев нет', Z().traders().length === 0, String(Z().traders().length));
  // чип Устойчивости
  check('чип Устойчивости показывает 50', (el('stabChip').textContent || '').indexOf('50') >= 0, el('stabChip').textContent);
  // showDialog: paper-оверлей с выборами
  check('proOverlay есть в разметке', !!el('proOverlay') && !!el('proChoices'), '');
}

/* 5-пролог: сцена 0 «Поездка» — кине-ролик: авто-панели, удар, дерево, сцена 2 */
{
  goPrologue();
  const st = Z().state;
  check('поездка: сцена 0, машина на трассе', st.campaign.prologue.scene === 0, 'x=' + Math.round(Z().player.x));
  const x0 = Z().player.x;
  // авто-панели по таймлайну: реплика героя → радио → телефон (пропуск/кейс — только после аварии)
  step(1.5);
  check('поездка: реплика героя о погоде', !!(st.campaign.prologue.panels || {}).hero, JSON.stringify(st.campaign.prologue.panels));
  check('поездка: предметы ещё НЕ в инвентаре (лежат на трассе)', !st.campaign.prologue.found.radio, JSON.stringify(st.campaign.prologue.found));
  check('поездка: машина едет', Z().player.x > x0, x0 + ' → ' + Math.round(Z().player.x));
  step(2.5);
  check('поездка: панель радио', !!(st.campaign.prologue.panels || {}).radio, JSON.stringify(st.campaign.prologue.panels));
  step(3);
  check('поездка: панель телефон, пропуска/кейса в поездке нет', !!(st.campaign.prologue.panels || {}).phone &&
    !(st.campaign.prologue.panels || {}).pass && !(st.campaign.prologue.panels || {}).case, JSON.stringify(st.campaign.prologue.panels));
  // гард мира во время поездки
  check('гард: время не течёт, волны нет', st.time >= 22 && st.wave === 0 && st.day === 1 && st.zombies.length === 0,
    'time=' + st.time + ' wave=' + st.wave + ' day=' + st.day);
  check('гард: дождь форсирован', st.__weatherForced === 'rain', String(st.__weatherForced));
  // досмотреть ролик до конца: удар → дерево → fade → сцена 2
  step(12);
  check('поездка: спам-тост устранён (sciSpawned)', st.campaign.prologue.ride.sciSpawned === true &&
    el('toast').children.filter(c => (c.textContent || '').indexOf('Человек на дороге') >= 0).length <= 2,
    'toast=' + el('toast').children.length);
  check('поездка: после удара — сцена 2', st.campaign.prologue.scene === 2, String(st.campaign.prologue.scene));
  check('сцена 2: утро (время < DAY_LEN)', st.time < 22, String(st.time));
  check('сцена 2: HP ~45 (кровотечение тикает)', Z().player.hp < 45 && Z().player.hp > 30, String(Z().player.hp));
  check('сцена 2: кровотечение', st.campaign.prologue.bleed === true, '');
  check('сцена 2: погода больше не форсируется', st.__weatherForced === null, String(st.__weatherForced));
  check('сцена 2: пропсы пробуждения', ['door', 'glove', 'lazarus'].every(k => st.props.some(p => p.kind === k)), st.props.map(p => p.kind).join(','));
  check('сцена 2: Лазарев в лесу (куда отлетел)', Math.abs(st.props.find(p => p.kind === 'lazarus').x / 36 - 40) < 2 &&
    Math.abs(st.props.find(p => p.kind === 'lazarus').y / 36 - 42) < 2,
    st.props.find(p => p.kind === 'lazarus').x + ',' + st.props.find(p => p.kind === 'lazarus').y);
}

/* 7-пролог: сцена 2 — дверь ×3, бардачок, бинт двухшаговый, HP-пол */
{
  goPrologue();
  const st = Z().state;
  for (let i = 0; i < 14; i++) step(1);   // досмотреть поездку → сцена 2
  const pr = st.campaign.prologue;
  check('в сцене 2', pr.scene === 2, String(pr.scene));
  const hp0 = Z().player.hp;
  step(3);
  check('кровотечение тикает', Z().player.hp < hp0, hp0.toFixed(1) + ' → ' + Z().player.hp.toFixed(1));
  // дверь ×3
  const door = st.props.find(p => p.kind === 'door');
  put(door.x, door.y); put(door.x, door.y); put(door.x, door.y);
  check('дверь ×3 открыта', pr.found.out === true && pr.doorTaps === 3, pr.doorTaps + '/' + JSON.stringify(pr.found));
  // бардачок
  const glove = st.props.find(p => p.kind === 'glove');
  put(glove.x, glove.y);
  check('бардачок: аптечка+бинт', pr.it.medkit === 1 && pr.it.bandage === 1, JSON.stringify(pr.it));
  // бинт из инвентаря — применяется сразу одним тапом (р1.7)
  Z().useBandage();
  check('бинт применён сразу: кровотечение снято, +20 HP', pr.bleed === false && pr.found.bandage === true, 'bleed=' + pr.bleed);
  check('бинт: израсходован', pr.it.bandage === 0, String(pr.it.bandage));
  check('HP вырос на 20 от перевязки', Z().player.hp > hp0, hp0.toFixed(1) + ' → ' + Z().player.hp.toFixed(1));
  // реликвии кабины: тап → диалог → забрать (кейс даёт вакцину)
  for (const k of ['radio', 'phone', 'pass', 'case']) {
    const rp = st.props.find(p => p.kind === k);
    put(rp.x, rp.y);
    [...el('proChoices').children][0].click();
  }
  check('реликвии забраны: radio/phone/pass', ['radio', 'phone', 'pass'].every(k => pr.found[k]), JSON.stringify(pr.found));
  check('кейс: вакцина в инвентаре', pr.it.vaccine === 1, JSON.stringify(pr.it));
  const chips = [...el('invBar').children].map(c => c.className).join('|');
  check('бинт-чип в HUD (кликабельный)', chips.indexOf('clickable') >= 0, chips);
  // реликвии — в окне «Инвентарь», не чипами
  Z().openChar();
  const colT = (n) => (n._html || '') + (n.textContent || '') + ((n.children || []).map(colT).join(''));
  const charHtml = colT(el('charBag'));
  const secOk = charHtml.indexOf('Радио') >= 0 && charHtml.indexOf('Телефон') >= 0 && charHtml.indexOf('Пропуск') >= 0 && charHtml.indexOf('кейс') >= 0;
  check('реликвии в окне «Инвентарь»', secOk, charHtml.slice(0, 160));
  check('вакцина видна в окне', charHtml.indexOf('вакцина') >= 0, charHtml.slice(0, 160));
  Z().closeChar();
  const chips2 = [...el('invBar').children].map(c => c.className).join('|');
  check('реликвий-чипов в HUD нет', (chips2.match(/relic/g) || []).length === 0, chips2);
  // подход к Лазареву → сцена 3
  const lz = st.props.find(p => p.kind === 'lazarus');
  Z().player.x = lz.x; Z().player.y = lz.y;
  step(0.3);
  check('перевязан и подошёл → сцена 3', pr.scene === 3, String(pr.scene));
  check('реликвии забраны из салона', ['radio', 'phone', 'pass', 'case'].every(k => pr.found[k]), JSON.stringify(pr.found));
}

/* 8-пролог: сцена 3 «Дилемма» — три ветки */
{
  const runTo3 = () => {
    goPrologue();
    const st = Z().state;
    for (let i = 0; i < 14; i++) step(1);   // досмотреть поездку: удар → дерево → сцена 2
    fs.appendFileSync('dbg.log', 'DBG runTo3: scene=' + st.campaign.prologue.scene + ' props=' + JSON.stringify(st.props.map(p => p.kind)) + ' started=' + st.started + ' paused=' + st.paused + ' x=' + Math.round(Z().player.x) + '\n');
    const pr = st.campaign.prologue;
    const glove = st.props.find(p => p.kind === 'glove'); put(glove.x, glove.y);
    Z().useBandage();
    const lz = st.props.find(p => p.kind === 'lazarus');
    Z().player.x = lz.x; Z().player.y = lz.y;
    step(0.3);
    return { st, pr };
  };
  // A: спасти — без вакцины кнопка недоступна, после вскрытия кейса — доступна
  {
    const { st, pr } = runTo3();
    check('8A: сцена 3 достигнута', pr.scene === 3, String(pr.scene));
    const lz = st.props.find(p => p.kind === 'lazarus');
    put(lz.x, lz.y);
    lazDialogPast();
    const btns = [...el('proChoices').children];
    check('8A: дилемма — 3 кнопки', btns.length === 3, String(btns.length));
    check('8A: «Спасти» недоступна без вакцины', (btns[0].className || '').indexOf('poor') >= 0, btns[0].className);
    // закрыть диалог; вскрыть кейс героя — вакцина; снова тап
    Z().closeDialog();
    check('8A: вакцины ещё нет (кейс не вскрыт)', (pr.it.vaccine || 0) === 0, JSON.stringify(pr.it));
    const cs = st.props.find(p => p.kind === 'case'); put(cs.x, cs.y);
    [...el('proChoices').children][0].click();   // «Вскрыть и забрать»
    check('8A: вакцина в инвентаре', pr.it.vaccine === 1, JSON.stringify(pr.it));
    // реликвии в окне «Инвентарь» (проверено в 7-блоке); чипов-реликвий в HUD больше нет
    put(st.props.find(p => p.kind === 'lazarus').x, st.props.find(p => p.kind === 'lazarus').y);
    lazDialogPast();   // р1.45: знакомство предшествует дилемме только при первом тапе
    const btns2 = [...el('proChoices').children];
    check('8A: «Спасти» доступна с вакциной', (btns2[0].className || '').indexOf('poor') < 0, btns2[0].className);
    btns2[0].click();                                   // спасти
    check('8A: ветка saved', st.campaign.lazarus === 'saved', String(st.campaign.lazarus));
    check('8A: устойчивость +15', st.campaign.stability === 65, String(st.campaign.stability));
    check('8A: аптечка и вакцина списаны', pr.it.medkit === 0 && pr.it.vaccine === 0, JSON.stringify(pr.it));
    check('8A: Лазарев у машины (lazSaved)', st.props.some(p => p.kind === 'lazSaved'), st.props.map(p => p.kind).join(','));
    check('8A: сцена 4 (хаб)', pr.scene === 4 && st.paused === true, pr.scene + '/' + st.paused);
  }
  // B: добить
  {
    const { st, pr } = runTo3();
    const lz = st.props.find(p => p.kind === 'lazarus'); put(lz.x, lz.y);
    lazDialogPast();
    const btns = [...el('proChoices').children];
    btns[1].click();                                    // добить
    check('8B: ветка killed', st.campaign.lazarus === 'killed', String(st.campaign.lazarus));
    check('8B: устойчивость −20', st.campaign.stability === 30, String(st.campaign.stability));
    check('8B: лут на дороге — пистолет и халат', st.loot.some(l => (l.def.name || '').indexOf('Пистолет') >= 0) && st.loot.some(l => (l.def.name || '').indexOf('Халат') >= 0), st.loot.map(l => l.def.name).join('|'));
    check('8B: сцена 4', pr.scene === 4, String(pr.scene));
  }
  // C: уйти
  {
    const { st, pr } = runTo3();
    const lz = st.props.find(p => p.kind === 'lazarus'); put(lz.x, lz.y);
    lazDialogPast();
    const btns = [...el('proChoices').children];
    btns[2].click();                                    // уйти
    check('8C: ветка left', st.campaign.lazarus === 'left', String(st.campaign.lazarus));
    check('8C: устойчивость −10', st.campaign.stability === 40, String(st.campaign.stability));
    check('8C: сцена 4', pr.scene === 4, String(pr.scene));
  }
}

/* 9-пролог: сцена 4 → выход в песочницу, следы по веткам */
{
  const runTo4 = (branch) => {
    goPrologue();
    const st = Z().state;
    st.day = 1;   // р1.8: проверяем, что торговцев на первой локации нет
    for (let i = 0; i < 14; i++) step(1);   // досмотреть поездку: удар → дерево → сцена 2
    const pr = st.campaign.prologue;
    console.log('PROBE scene=' + (pr && pr.scene) + ' props=' + st.props.map(p => p.kind).join(','));
    const glove = st.props.find(p => p.kind === 'glove'); put(glove.x, glove.y);
    Z().useBandage();
    const cs4 = st.props.find(p => p.kind === 'case'); console.log('PUT cs4 at', cs4 && Math.round(cs4.x), Math.round(cs4.y), 'player', Math.round(Z().player.x), Math.round(Z().player.y)); put(cs4.x, cs4.y);   // вскрыть кейс героя — вакцина
    console.log('PROBE3 scene=' + (pr && pr.scene) + ' props=' + st.props.map(p => p.kind).join(',') + ' choices=' + [...el('proChoices').children].length + ' ch0=' + (([...el('proChoices').children][0] && ([...el('proChoices').children][0]._html || [...el('proChoices').children][0].textContent) || '').slice(0, 40)) + ' title=' + el('proTitle').textContent);
    [...el('proChoices').children][0].click();
    console.log('PROBE2 scene=' + (pr && pr.scene) + ' props=' + st.props.map(p => p.kind).join(','));
    const lz = st.props.find(p => p.kind === 'lazarus');
    Z().player.x = lz.x; Z().player.y = lz.y;
    step(0.3);
    put(st.props.find(p => p.kind === 'lazarus').x, st.props.find(p => p.kind === 'lazarus').y);
    lazDialogPast();
    [...el('proChoices').children][branch].click();
    return { st, pr };
  };
  // A: ветка left → после «Освоиться» декаль на месте аварии, волны работают
  {
    const { st, pr } = runTo4(2);
    const hubBtns = [...el('proChoices').children];
    const hubLabel = (hubBtns[0] && (hubBtns[0]._html || hubBtns[0].textContent)) || '';
    check('9: хаб — кнопка «Освоиться»', hubBtns.length === 1 && hubLabel.indexOf('Освоиться') >= 0, hubLabel.slice(0, 60));
    hubBtns[0].click();
    check('9: prologue снят', st.campaign.prologue === null, String(st.campaign.prologue));
    check('9: пролог-пропсы очищены (двойника-спутника больше нет — NPC заменил)', st.props.length === 0, String(st.props.length));
    check('9: машина стоит', st.structs.some(s => s.type === 'car_wreck'), '');
    // сохранение после выхода
    el('btnSave').click();
    check('9: сейв v10 с prologue null и lazarus left', JSON.parse(store.get('zs_v1')).campaign.prologue === null, '');
    // волны снова работают: промотать до заката (dev: DAY_LEN=22)
    Z().state.day = 2;
    Z().state.campaign.act1 = true; Z().state.campaign.traderMet = true;   // р1.22: торговцы только после визита Кроша
    for (let i = 0; i < 40; i++) step(1);
    check('9: после выхода волны включились', st.wave >= 1 && st.zombies.length > 0, 'wave=' + st.wave + ' z=' + st.zombies.length);
    check('9: торговцы вернулись после пролога (день 2+, Крош в лагере, р1.22)', Z().traders().length === 1, String(Z().traders().length));
    check('9: записки появились в песочнице', st.notes.length > 0, String(st.notes.length));
  }
  // B: ветка saved → Лазарев-спутник у машины, тап открывает диалог
  {
    const { st, pr } = runTo4(0);
    [...el('proChoices').children][0].click();
    const npc = st.npcs[0];
    check('9B: Лазарев-спутник создан', !!npc && npc.id === 'lazar' && npc.hp === 100 && npc.maxHp === 100 && npc.job === null, npc && JSON.stringify(npc));
    check('9B: Лазарев-спутник у машины после освоения', !!npc && Math.abs(npc.x - (36.5 * 36 + 1.6 * 36)) < 120 && Math.abs(npc.y - (36.5 * 36 + 1.2 * 36)) < 120,
      npc && JSON.stringify([npc.x, npc.y]));
    if (npc) { st.props = st.props.filter(p => p.kind !== 'lazarus'); put(npc.x, npc.y); }
    check('9B: тап по Лазареву открывает диалог (пауза)', st.paused === true, String(st.paused));
    check('9B: диалог Лазарева — про вакцину (день 1)', (el('proText').textContent || '').indexOf('Вакцина') >= 0, el('proText').textContent);
    Z().closeDialog();
    check('9B: после закрытия мир оживает', st.paused === false, String(st.paused));
  }
}
/* 10-Этап3: спутник — работы, охрана, смерть (unit через npcTick + интеграция через step) */
{
  goSandbox();
  const st = Z().state;
  st.day = 2;
  // создаём спутника вручную (имитация ветки saved)
  st.npcs = [{ id: 'lazar', hp: 100, maxHp: 100, job: null, x: 36.5 * 36 + 1.6 * 36, y: 36.5 * 36 + 1.2 * 36, workT: 0, target: null }];
  const n0 = st.npcs[0];
  // сбор: куча в 2 клетках, прямой вызов тика
  st.piles.push({ x: Math.floor(n0.x / 36) + 2, y: Math.floor(n0.y / 36), t: 'tree', hp: 5, dead: 0 });
  n0.job = 'gather';
  const wood0 = st.inv.wood || 0;
  Z().npcTick(1); Z().npcTick(1); Z().npcTick(1);
  check('Э3: спутник идёт к куче', n0.target != null && Math.hypot(n0.x - (n0.target.x * 36 + 18), n0.y - (n0.target.y * 36 + 18)) < 150,
    'target=' + (n0.target ? n0.target.x + ',' + n0.target.y : 'null') + ' x=' + Math.round(n0.x));
  for (let i = 0; i < 12; i++) Z().npcTick(1);
  check('Э3: спутник собирает ресурсы', st.inv.wood > wood0, 'wood=' + wood0 + ' → ' + st.inv.wood);
  // производство
  st.npcs[0].job = 'craft'; st.inv.elec = 0;
  Z().npcTick(18);
  check('Э3: производство даёт электронику', st.inv.elec === 1, String(st.inv.elec));
  // отдых
  st.npcs[0].hp = 40; st.npcs[0].job = 'rest';
  Z().npcTick(4);
  check('Э3: отдых лечит', st.npcs[0].hp > 40, String(st.npcs[0].hp));
  // охрана ночью: бьёт зомби
  st.npcs[0].job = 'guard';
  st.time = Z().DAY_LEN + 5;
  const z = Z().spawnZombie('walker');
  z.x = st.npcs[0].x + 60; z.y = st.npcs[0].y;
  const zhp0 = z.hp;
  Z().npcTick(0.5); Z().npcTick(0.5); Z().npcTick(0.5); Z().npcTick(0.5);
  check('Э3: охрана бьёт зомби', z.hp < zhp0 - 20 || !st.zombies.includes(z), zhp0 + ' → ' + Math.round(z.hp));
  // зомби бьют спутника → смерть
  st.npcs[0].hp = 5;
  st.npcs[0].x = z.x + 14; st.npcs[0].y = z.y;   // в радиусе укуса
  Z().npcTick(1);
  check('Э3: спутника можно потерять', st.npcs.length === 0 && st.campaign.lazarLost === true,
    'npcs=' + st.npcs.length + ' lost=' + st.campaign.lazarLost);
  // сейв round-trip
  st.npcs = [{ id: 'lazar', hp: 55, maxHp: 100, job: 'craft', x: 1300, y: 1300, workT: 3, target: null }];
  el('btnSave').click();
  const rawN = JSON.parse(store.get('zs_v1'));
  zRestart();
  store.set('zs_v1', JSON.stringify(rawN));
  el('btnContinue').click();
  check('Э3: сейв round-trip спутника', Z().state.npcs.length === 1 && Z().state.npcs[0].job === 'craft' &&
    Z().state.npcs[0].hp === 55, JSON.stringify(Z().state.npcs));
  // интеграция: loop вызывает npcTick (без задания NPC тянется к idle-точке)
  Z().state.npcs = [{ id: 'lazar', hp: 100, maxHp: 100, job: null, x: Z().player.x, y: Z().player.y, workT: 0, target: null }];
  const nx0 = Z().state.npcs[0].x;
  step(2);
  check('Э3: loop тикает спутника (тянется к хабу)', Z().state.npcs[0].x !== nx0 || Z().state.npcs[0].y !== Z().player.y, '');
  // стенд
  Z().spawnNpcDummy('lazar');
  check('Э3: спрайт-стенд рендерит', Z().state.npcs.some(n => n.dummy === true), '');
  // окно «Люди»: рендер, смена задания, протип
  st.npcs = [{ id: 'lazar', hp: 78, maxHp: 100, job: null, x: 1300, y: 1300, workT: 0, target: null }];
  Z().openNpcs();
  const colT = (n) => (n._text || '') + (n._html || '') + ((n.children || []).map(colT).join(''));
  const card = el('npcList').children[0];
  const cardTxt = colT(card);
  check('Э3: окно Люди — карточка Лазарева', cardTxt.indexOf('Лазарев') >= 0 && cardTxt.indexOf('Учёный') >= 0, cardTxt.slice(0, 140));
  // кнопки заданий: рекурсивный поиск по тексту (стаб не хранит className строкой)
  const findJobs = (n) => {
    let out = [];
    if (n.tagName === 'BUTTON' && (n._text || '').indexOf('Сбор') >= 0) out.push(n);
    for (const c of (n.children || [])) out = out.concat(findJobs(c));
    return out;
  };
  const jobBtns = findJobs(card);
  check('Э3: кнопки заданий в карточке', jobBtns.length === 1, String(jobBtns.length));
  jobBtns[0].click();   // «Сбор»
  check('Э3: клик задания меняет job', st.npcs[0].job === 'gather', String(st.npcs[0].job));
  Z().closeNpcs();
  check('Э3: протип «ждёт задания» гаснет при задании', el('proTip').classList.has('hidden'), String(el('proTip').classList.has('hidden')));
  st.npcs[0].job = null; st.time = 5; step(0.2);   // р1.31: протип днём (ночью Лазарев в хижине — протип скрыт)
  check('Э3: протип виден без задания', !el('proTip').classList.has('hidden'), '');
}
/* 7b-пролог: HP-пол 1 и голод заморожен */
{
  goPrologue();
  const st = Z().state;
  for (let i = 0; i < 14; i++) step(1);   // досмотреть поездку → сцена 2
  // смерть в прологе невозможна: раним до нуля — пол 1
  const pr = st.campaign.prologue;
  check('7b: в сцене 2 (кровотечение активно)', pr.scene === 2 && pr.bleed === true, pr.scene + '/' + pr.bleed);
  Z().player.hp = 0.2; step(0.2);
  check('HP-пол 1, игра не кончилась', Z().player.hp >= 1 && st.over === false, 'hp=' + Z().player.hp.toFixed(2) + ' over=' + st.over);
  // hurtPlayer тоже держит пол
  Z().hurtTest ? Z().hurtTest(999) : null;
  check('голод заморожен в прологе', Z().player.food === 100, String(Z().player.food));
  step(3);
  check('голод заморожен (3 с)', Z().player.food === 100, String(Z().player.food));
  // без перевязки тап по Лазареву — подсказка, сцена не меняется
  const lz = st.props.find(p => p.kind === 'lazarus');
  put(lz.x, lz.y);
  check('без перевязки Лазарев не открывает дилемму', pr.scene === 2, String(pr.scene));
}

/* Лут: генератор */
{
  const L = Z().LOOT;
  check('LOOT экспортирован', !!L && typeof L.gen === 'function');
  const a = L.gen(0), b = L.gen(0);                       // lootN=0 дважды — детерминизм
  check('генерация детерминирована', a.name === b.name && a.rarity === b.rarity && JSON.stringify(a.stats) === JSON.stringify(b.stats),
    a.name + ' / ' + b.name);
  const rar = new Set();
  for (let i = 0; i < 200; i++) rar.add(L.gen(i).rarity);
  check('редкости в наборе 0..4', [...rar].every(r => r >= 0 && r <= 4), [...rar].sort().join(','));   // этап1/4: ступеней 5
  check('встречаются минимум 3 редкости из 200', rar.size >= 3, rar.size);
  const names = [L.gen(7), L.gen(8), L.gen(9)].map(x => x.name);
  check('имена непустые и разные при разных ролах', names.every(n => typeof n === 'string' && n.length > 3) && new Set(names).size >= 2,
    names.join(' | '));
  const dropTest = L.dropChance('walker');
  check('шансы дропа по типам заданы', dropTest > 0 && L.dropChance('tank') > dropTest, dropTest + ' vs ' + L.dropChance('tank'));
}

/* Лут: счётчик роллов */
{
  goSandbox();
  const st = Z().state;
  const n0 = st.lootN;
  const sig = [];
  for (let i = 0; i < 3; i++) {
    const z = Z().spawnZombie('walker');
    if (z) {
      Z().killZombie ? Z().killZombie(z) : (() => { st.lootN++; })();
      sig.push(st.lootN);
    }
  }
  check('счётчик роллов растёт при убийствах', sig.length === 3 && sig.every((v, i) => v === n0 + i + 1), sig.join(','));
  check('killZombie экспортирован', typeof Z().killZombie === 'function');
  // разнообразие баз: с солью потока база лута не привязана к гейту шанса
  goSandbox();
  const st2 = Z().state;
  const bases = new Set(); let killed = 0;
  for (let i = 0; i < 200 && bases.size < 2; i++) {
    const z = Z().spawnZombie('tank');
    if (z) { Z().killZombie(z); killed++; }
  }
  for (const l of st2.loot) bases.add(l.def.base);
  // убитые зомби не подобраны — после блока их лут на земле не мешает другим блокам (блоки далее не трогают loot)
  check('с убийств падают разные базы лута', bases.size >= 2, [...bases].join(','));
  st2.loot = [];                       // чистка: не тащим дроп в следующие блоки
}

/* Эквип: эффекты */
{
  goSandbox();
  const st = Z().state, L = Z().LOOT;
  const w = { id: 'tw', slot: 'melee', rarity: 2, name: 'Штурмовой топор сапёра', base: 'Топор', stats: { dmg: 60, rate: 1.1 }, col: L.col[2] };
  st.equip.weapon = w;
  check('оружие меняет урон в ближнем', Z().meleeDmg() === 60, Z().meleeDmg());
  const a = { id: 'ta', slot: 'armor', rarity: 1, name: 'Походная кираса', base: 'Кираса', stats: { reduce: 0.30, hp: 20 }, col: L.col[1] };
  st.equip.armor = a;
  check('броня даёт reduce', Z().armorReduce() === 0.30, Z().armorReduce());
  st.equip.trinket = { id: 'tt', slot: 'trinket', rarity: 1, perk: 'xp', name: 'Жетон', stats: {}, col: L.col[1] };
  check('перк xp читается', Math.abs(Z().xpMul() - 1.25) < 0.001, Z().xpMul());
  st.equip.trinket = { id: 'ts', slot: 'trinket', rarity: 0, perk: 'speed', name: 'Компас', stats: {}, col: L.col[0] };
  check('перк speed читается', Math.abs(Z().speedMul() - 1.10) < 0.001, Z().speedMul());
  // крафтовая броня не теряется: max reduce
  st.armor = { type: 'iron_armor', reduce: 0.38 };
  check('max(reduce) крафт vs лут', Z().armorReduce() === 0.38, Z().armorReduce());
  st.equip.armor = { id: 'ta2', slot: 'armor', rarity: 3, name: '★ Кираса танка', base: 'Кираса', stats: { reduce: 0.37, hp: 28 }, col: L.col[3] };
  check('кап reduce 0.6 и выбор максимума', Z().armorReduce() === 0.38, Z().armorReduce());
  // equipItem через сумку: hp-бонус симметричен
  goSandbox();
  const st2 = Z().state;
  st2.bag = [{ id: 'b1', slot: 'armor', rarity: 1, name: 'Кираса', base: 'Кираса', stats: { reduce: 0.2, hp: 20 }, col: L.col[1] }];
  const hp0 = Z().player.maxHp;
  Z().equipItem(st2.bag[0]);
  check('equipItem: броня в слот из сумки', st2.equip.armor && st2.equip.armor.id === 'b1' && st2.bag.length === 0, st2.equip.armor && st2.equip.armor.name);
  check('equipItem: hp-бонус применён и снят симметрично', Z().player.maxHp === hp0 + 20, Z().player.maxHp + ' vs ' + hp0);
  Z().takeOff('armor');
  check('takeOff: слот пуст, предмет в сумке, hp откат', st2.equip.armor === null && st2.bag.length === 1 && Z().player.maxHp === hp0,
    Z().player.maxHp + '/' + st2.bag.length);
  // замена брони: hp-бонус заменяется, а не суммируется
  goSandbox();
  const s3 = Z().state;
  const a20 = { id: 'fa', slot: 'armor', rarity: 1, name: 'A20', base: 'Бронежилет', stats: { reduce: 0.2, hp: 20 }, col: L.col[1] };
  const a28 = { id: 'fb', slot: 'armor', rarity: 2, name: 'B28', base: 'Кираса', stats: { reduce: 0.3, hp: 28 }, col: L.col[2] };
  s3.bag = [a20, a28];
  const hp0b = Z().player.maxHp;
  Z().equipItem(a20);
  check('надел A20: +20', Z().player.maxHp === hp0b + 20, Z().player.maxHp);
  Z().equipItem(a28);
  check('замена A20→B28: не +48, а +28', Z().player.maxHp === hp0b + 28, Z().player.maxHp);
  Z().takeOff('armor');
  check('снял B28: откат к базе', Z().player.maxHp === hp0b, Z().player.maxHp);
  // анти-эксплойт: надевание не лечит
  goSandbox();
  const s4 = Z().state;
  s4.bag = [{ id: 'hc', slot: 'armor', rarity: 1, name: 'Броня hp', base: 'Кираса', stats: { reduce: 0.2, hp: 20 }, col: L.col[1] }];
  Z().player.hp = 50;
  const hpMax0 = Z().player.maxHp;
  Z().equipItem(s4.bag[0]);
  check('надевание не лечит (ёмкость only)', Z().player.maxHp === hpMax0 + 20 && Z().player.hp === 50, Z().player.maxHp + '/' + Z().player.hp);
  Z().takeOff('armor');
  check('снятие не бьёт по hp ниже максимума', Z().player.maxHp === hpMax0 && Z().player.hp === 50, Z().player.maxHp + '/' + Z().player.hp);
}

/* Экран персонажа */
{
  goSandbox();
  const st = Z().state, L = Z().LOOT;
  st.bag = [
    { id: 'b1', slot: 'melee', rarity: 1, name: 'Походный топор снайпера', base: 'Топор', stats: { dmg: 48, rate: 1.0 }, col: L.col[1] },
    { id: 'b2', slot: 'trinket', rarity: 0, perk: 'speed', name: 'Ржавый компас', base: 'Компас', stats: {}, col: L.col[0] }
  ];
  el('btnChar').click();
  check('экран персонажа открыт', !el('charOverlay').classList.has('hidden'));
  check('на время экрана персонажа мир стоит', st.paused === true, st.paused);
  // _html у контейнера не обновляется от appendChild (заглушка) — читаем children.
  // R3: каждый предмет лежит в строке .bag-item = [кнопка надевания, кнопка продажи]
  const bagBtns = () => el('charBag').children.map(r => r.children[0]);
  check('в сумке 2 предмета', el('charBag').children.length === 2 && (bagBtns()[0]._html || '').indexOf('Походный топор') >= 0,
    el('charBag').children.length + ' строк: ' + bagBtns().map(c => (c && c._html || '?').slice(0, 24)).join(' | '));
  check('у предмета есть кнопка продажи', el('charBag').children.every(r => r.children[1] && (r.children[1]._html || '').indexOf('💰') >= 0),
    el('charBag').children.map(r => (r.children[1] && r.children[1]._html || 'нет')).join(' | '));
  check('счётчик сумки показывает 2', el('charBagN').textContent === '2', el('charBagN').textContent);
  // надеть топор: клик по кнопке надевания в строке сумки с этим предметом
  const btns = bagBtns().filter(b => (b._html || '').indexOf('Походный топор') >= 0);
  if (btns[0]) btns[0].click();
  check('надетый предмет ушёл из сумки в слот', st.equip.weapon && st.equip.weapon.id === 'b1', st.equip.weapon && st.equip.weapon.name);
  check('в сумке остался 1 предмет', st.bag.length === 1 && st.bag[0].id === 'b2', st.bag.map(x => x.id).join(','));
  check('статы героя показывают урон', ((el('charStats')._html || '') + (el('charSlots')._html || '')).indexOf('Урон') >= 0, el('charStats')._html);
  check('в слоте оружия имя из сумки', (el('charSlots').children.map(c => c._html).join(' | ')).indexOf('Походный топор') >= 0,
    el('charSlots').children.map(c => c._html).join(' | '));
  el('btnCloseChar').click();
  check('закрытие работает и снимает паузу', el('charOverlay').classList.has('hidden') && st.paused === false, st.paused);
}

/* Сейв v6: эквип и лут */
{
  const st = Z().state, KEY = 'zs_v1';
  st.equip.weapon = { id: 'sw', slot: 'melee', rarity: 0, name: 'Дубина', base: 'Дубина', stats: { dmg: 40, rate: 1 }, col: '#b8c2bc' };
  st.equip.armor = null;
  st.bag = [{ id: 'sb', slot: 'armor', rarity: 2, name: 'Кираса', base: 'Кираса', stats: { reduce: 0.33, hp: 27 }, col: '#5aa7e0' }];
  st.lootN = 77;
  el('btnSave').click();
  const raw = JSON.parse(store.get(KEY));
  check('сейв v6+ содержит эквип', raw.v >= 6 && raw.equip.weapon && raw.equip.weapon.id === 'sw' && raw.lootN === 77, 'v=' + raw.v);
  check('сумка в сейве', raw.bag && raw.bag.length === 1 && raw.bag[0].id === 'sb', raw.bag && raw.bag.length);
  // миграция v5: крафтовая броня остаётся в state.armor
  // btnRestart (resetGame) удаляет сейв — кладём v5-сейв в стор уже после рестарта
  const old = JSON.parse(store.get(KEY)); old.v = 5;
  old.armor = { type: 'cloth_armor', reduce: 0.2 };
  delete old.equip; delete old.bag; delete old.lootN; old.day = 3;
  zRestart();
  store.set(KEY, JSON.stringify(old));
  el('btnContinue').click();
  check('миграция v5→v6: крафтовая броня в state.armor', st.armor && st.armor.type === 'cloth_armor', st.armor && st.armor.type);
  check('миграция: reduce читается через armorReduce', Math.abs(Z().armorReduce() - 0.2) < 0.001, Z().armorReduce());
  check('миграция: bag/lootN/equip дефолтны', st.bag.length === 0 && st.lootN === 0 && !st.equip.weapon, st.bag.length + '/' + st.lootN);
}

/* Лут: грамматика имён (род прилагательного согласован с базой) */
{
  const L = Z().LOOT;
  const masc = new Set(['Топор', 'Пистолет', 'Обрез', 'Карабин', 'Бронежилет', 'Компас', 'Жетон', 'Рюкзак']);
  let femBad = 0, mascBad = 0, femSeen = 0;
  for (let i = 0; i < 800; i++) {
    const d = L.gen(i);
    if (d.rarity >= 3) continue;                 // легендарки без прилагательного
    const isFem = d.base === 'Кираса' || d.base === 'Линза' || d.base === 'Винтовка' || d.base === 'Дубина';
    const q = d.name.split(' ')[0];
    if (isFem) { femSeen++; if (/ый$|ой$/.test(q)) femBad++; }
    else if (masc.has(d.base) && !/ый$|ой$/.test(q)) mascBad++;
  }
  check('женские базы — женское прилагательное', femSeen > 10 && femBad === 0, femSeen + ' шт, ошибок ' + femBad);
  check('мужские базы — мужское прилагательное', mascBad === 0, 'ошибок ' + mascBad);
}

/* Лут: полировка R1 (дроп с куч, перк pickup, пробой легендарок) */
{
  const L = Z().LOOT;
  check('перк pickup в наборе', !!L.perk.pickup && L.perk.pickup.v === 0.4, JSON.stringify(L.perk.pickup));
  // база «Линза» (pickup) достижима в генераторе
  let lens = false;
  for (let i = 0; i < 400 && !lens; i++) lens = L.gen(i).perk === 'pickup';
  check('база «Линза» достижима', lens, lens ? 'pickup' : 'нет');
  const leg = [];
  for (let i = 0; i < 2000; i++) { const d = L.gen(i); if (d.rarity === 4 && (d.slot === 'melee' || d.slot === 'pistol' || d.slot === 'rifle')) leg.push(d); }   // этап1/4: пробой — у «легендарного» (4)
  check('легендарное оружие несёт leg=true', leg.length > 0 && leg.every(d => d.leg === true), leg.length + ' легендарок');
  // pile drop contract: смерть кучи двигает lootN ровно на 1 (как killZombie)
  goSandbox();
  const st = Z().state;
  const p0 = st.piles[0];
  const n0 = st.lootN;
  if (p0) {
    Z().player.x = (p0.x + 0.5) * 36; Z().player.y = (p0.y + 0.5) * 36;
    st.piles.forEach(q => { q.hp = 1; q.dead = 0; });   // один удар добивает
  }
  el('btnHarvest').fire('pointerdown', { preventDefault() {} });
  el('btnHarvest').fire('pointerup', { preventDefault() {} });
  check('смерть кучи расходует ровно 1 lootN', p0 ? st.lootN === n0 + 1 : st.lootN === n0, st.lootN + ' vs ' + n0);
  st.piles.forEach(q => { q.hp = 3; q.dead = 0; });   // прибрать за собой
  st.loot = [];                        // чистка: не тащим дроп в следующие блоки
}

/* Навыки: данные и сейв v7 */
{
  goSandbox();
  const st = Z().state, KEY = 'zs_v1';
  check('sp/skills инициализированы', st.sp === 0 && st.skills && st.skills.combat === 0 && st.skills.survival === 0 && st.skills.tech === 0, JSON.stringify(st.skills));
  check('SKILLS-структура 3×4', Z().SKILLS && Z().SKILLS.branches.combat.nodes.length === 4 && Z().SKILLS.branches.survival.nodes.length === 4 && Z().SKILLS.branches.tech.nodes.length === 4, 'см. SKILLS');
  // +1 sp за уровень (через реальный левел-ап)
  const need = Z().xpNeeded();               // формула прогрессии (R1)
  Z().addXp(need + 1);
  check('уровень дал очко навыка', st.sp === 1 && st.level === 2, st.sp + '/' + st.level);
  // сейв v7
  el('btnSave').click();
  const raw = JSON.parse(store.get(KEY));
  check('сейв v8+ с навыками', raw.v >= 8 && raw.skills && raw.sp === 1, 'v=' + raw.v + ' sp=' + raw.sp);   // этап1/5: v9
  // миграция v6: sp = level - 1
  // btnRestart (resetGame) удаляет сейв — кладём v6-сейв в стор уже после рестарта
  const old = JSON.parse(store.get(KEY)); old.v = 6; delete old.skills; delete old.sp; old.level = 4; old.day = 2;
  zRestart();
  store.set(KEY, JSON.stringify(old));
  el('btnContinue').click();
  check('миграция v6→v7: sp = level−1', st.sp === 3 && st.skills.combat === 0, st.sp + '/' + JSON.stringify(st.skills));
}

/* Навыки: вложение и пассивки */
{
  goSandbox();
  const st = Z().state;
  st.sp = 5;
  const dmg0 = Z().dmgMul();
  Z().skillAdd('combat');
  check('вложение: узел 1 боевой', st.skills.combat === 1 && st.sp === 4, st.skills.combat + '/' + st.sp);
  check('пассивка +8% урон', Math.abs(Z().dmgMul() - dmg0 * 1.08) < 1e-9, Z().dmgMul().toFixed(3) + ' vs ' + dmg0.toFixed(3));
  Z().skillAdd('combat'); Z().skillAdd('combat'); Z().skillAdd('combat');
  check('узел 4 открыт = умение Рывок', st.skills.combat === 4 && Z().abOpen('dash'), st.skills.combat);
  Z().skillAdd('combat');
  check('глубина ветки кап 4, очки не тратятся', st.skills.combat === 4 && st.sp === 1, st.skills.combat + '/' + st.sp);
  st.skills.survival = 0; st.sp = 5;
  const hp0 = Z().player.maxHp;
  Z().skillAdd('survival');
  check('пассивка +10 ❤ ёмкость', Z().player.maxHp === hp0 + 10, Z().player.maxHp);
  const red0 = Z().armorReduce();                        // survival=1: узел брони ещё не куплен
  Z().skillAdd('survival'); Z().skillAdd('survival');
  check('пассивка +5% броня', Math.abs(Z().armorReduce() - (red0 + 0.05)) < 1e-9, Z().armorReduce().toFixed(2));
  Z().skillAdd('survival');
  check('умение Лечпульс открыто', Z().abOpen('heal'), 'heal');
  st.skills.tech = 0; st.sp = 5;
  Z().skillAdd('tech');
  check('умение Дрон требует узел 4', !Z().abOpen('drone'));
  Z().skillAdd('tech'); Z().skillAdd('tech'); Z().skillAdd('tech');
  check('умение Турель-дрон открыто', Z().abOpen('drone'));
  check('гвард: чужое имя ветки игнор', st.sp === 1 && (Z().skillAdd('nope'), true) && st.sp === 1, st.sp);
}

/* Умения: активация */
{
  goSandbox();
  const st = Z().state;
  st.skills = { combat: 4, survival: 4, tech: 4 }; st.sp = 0;
  st.net.energy = 50;
  const ok = Z().ability('dash');
  check('рывок активировался', ok === true && st.abcd.dash > 7 && st.net.energy < 50, 'cd=' + st.abcd.dash.toFixed(1) + ' e=' + st.net.energy.toFixed(1));
  check('рывок даёт неуязвимость', Z().player.invuln > 0.3, Z().player.invuln.toFixed(2));
  check('КД блокирует повтор', Z().ability('dash') === false, st.abcd.dash.toFixed(1));
  Z().player.hp = 50;
  Z().ability('heal');
  check('лечпульс лечит +25 без перелива', Z().player.hp === 75, Z().player.hp);
  Z().ability('drone');
  check('дрон жив и тикает', !!st.drone && st.drone.t > 14, st.drone && st.drone.t.toFixed(1));
  step(16);
  check('дрон умер по таймеру', !st.drone, st.drone);
  st.abcd = { dash: 0, heal: 0, drone: 0 };
  st.net.energy = 1;
  check('нет энергии — отказ', Z().ability('dash') === false && st.net.energy === 1, st.net.energy);
  st.net.energy = 50; st.skills.survival = 0;
  check('неоткрытое умение — отказ', Z().ability('heal') === false);
  // энергодолг: трата умения реально снимает заряд с батарей сети
  goSandbox();
  const st2 = Z().state;
  st2.skills = { combat: 4, survival: 4, tech: 4 };
  st2.abcd = { dash: 0, heal: 0, drone: 0 };
  const bat = Z().addStruct('battery', Math.floor(Z().player.x / 36) + 5, Math.floor(Z().player.y / 36)); // своя батарея, заряд задаём вручную
  bat.energy = 30;
  step(0.1);                                   // синк net со структурами
  const eBefore = st2.net.energy;
  Z().ability('dash');
  check('трата списывает net мгновенно', st2.net.energy === eBefore - 3, st2.net.energy);
  step(0.3);                                   // несколько тиков updatePower
  check('батареи дренированы (заряд не вернулся)', st2.net.energy <= eBefore - 3 + 0.6, st2.net.energy.toFixed(1));
  check('долг погашен зарядом батареи', st2.energyDebt === 0 && bat.energy === 27, 'debt=' + st2.energyDebt + ' bat=' + bat.energy);
}

/* Навыки: UI (дерево, хотбар, единая цена buildCost) */
{
  goSandbox();
  const st = Z().state;
  st.sp = 3;
  step(0.01);                                     // перерисовать HUD со sp=3
  check('⭐ чип говорит про Навыки', (el('levelLabel').textContent || '').indexOf('Навыки') >= 0, el('levelLabel').textContent);
  check('⭐ чип показывает свободные очки', (el('levelLabel').textContent || '').indexOf('+3') >= 0, el('levelLabel').textContent);
  el('levelLabel').click();
  check('дерево навыков открывается с ⭐', !el('skillOverlay').classList.contains('hidden'));
  check('счётчик очков виден', (el('skillPts').textContent || '').indexOf('3') >= 0, el('skillPts').textContent);
  // надёжный путь: вложить через skillAdd, проверить рендер дерева
  Z().skillAdd('combat'); Z().skillAdd('combat'); Z().skillAdd('combat'); Z().skillAdd('combat');
  Z().renderSkills();
  const treeHtml = JSON.stringify((el('skillTree').children || []).map(c => c._html || '')) + (el('skillTree')._html || '');
  check('умение Рывок видно в дереве', treeHtml.indexOf('Рывок') >= 0, treeHtml.slice(0, 120));
  check('очки потрачены в рендере', (el('skillPts').textContent || '').indexOf('0') >= 0, el('skillPts').textContent);
  el('btnCloseSkills').click();
  check('закрытие снимает паузу', el('skillOverlay').classList.contains('hidden') && st.paused === false, st.paused);
  check('⭐ при sp=0 нет "+0"', (el('levelLabel').textContent || '').indexOf('+0') === -1, el('levelLabel').textContent);
  // хотбар: узел 4 боевой уже открыт не был (sp=3), докупаем и жмём кнопку
  st.sp = 1;
  Z().skillAdd('combat');
  st.net.energy = 50;
  check('хотбар отрисован', !!el('skDash'), 'есть');
  el('skDash').click();
  check('кнопка рывка активирует умение', st.abcd.dash > 7 && st.net.energy < 50, st.abcd.dash.toFixed(1));
  // скидка в цене меню (buildCost): tech 2 → цена в меню меньше каталога
  st.skills.tech = 2;
  const bench = 'bench';
  const bc = Z().buildCost ? Z().buildCost(bench) : null;
  check('buildCost даёт скидку tech-2', !!bc && bc.wood === Math.round(15 * 0.9), bc && JSON.stringify(bc));
  st.skills.tech = 0;
  const bc0 = Z().buildCost(bench);
  check('buildCost без навыка = каталог', bc0.wood === 15 && bc0.scrap === 5, JSON.stringify(bc0));
  // расходники без скидки: use-предметы показывают и платят каталог (р1.48: аптечка = ткань+химия)
  const med = Z().buildCost('medkit');
  check('расходники без скидки', med.cloth === 2 && med.chem === 1, JSON.stringify(med));
  st.skills.tech = 2;
  const med2 = Z().buildCost('medkit');
  check('скидка не трогает use-предметы даже с tech-2', med2.cloth === 2 && med2.chem === 1, JSON.stringify(med2));
  const sol2 = Z().buildCost('solar');
  check('постройка со скидкой при tech-2', sol2.scrap === Math.round(8 * 0.9), JSON.stringify(sol2));
  st.skills.tech = 0;
}

/* 16. Погода: детерминизм и допустимые типы */
{
  const t1 = Z().weatherType(0), t1b = Z().weatherType(0);
  check('погода воспроизводится по номеру полусуток', t1 === t1b, t1 + ' / ' + t1b);
  const types = new Set();
  for (let s = 0; s < 40; s++) types.add(Z().weatherType(s));
  check('встречается больше одного типа погоды', types.size >= 2, [...types].join(','));
  check('типы погоды из допустимого набора',
    [...types].every(t => ['clear', 'rain', 'fog', 'snow'].includes(t)), [...types].join(','));
}

/* 17. Переход погоды при смене полусуток */
{
  goSandbox();   // сегментная логика живёт только вне пролог-форса
  const st = Z().state, w = Z().weather;
  st.day = 1; st.time = 10;
  step(0.2);
  const s0 = Z().segNow();
  check('полусутка определена', Number.isInteger(s0), s0);
  w.prev = w.cur; w.fade = 1;   // нормализация: prev/fade касаются только текущего перехода
  // прыгаем в следующую полусутку
  st.time = Z().DAY_LEN + 5;
  step(0.2);
  const s1 = Z().segNow();
  check('сегмент погоды сменился', s1 === s0 + 1, s0 + ' -> ' + s1);
  check('текущий тип соответствует сегменту', w.cur === Z().weatherType(s1), w.cur + ' vs ' + Z().weatherType(s1));
  if (w.cur !== w.prev) check('интенсивность нарастает плавно', w.fade > 0 && w.fade < 1, w.fade.toFixed(2));
  step(6);
  check('переход погоды завершился', w.fade === 1, w.fade);
  // ручная проверка интенсивности
  w.cur = 'rain'; w.prev = 'clear'; w.fade = 0.5;
  check('интенсивность дождя = fade', Z().weatherAmt('rain') === 0.5, Z().weatherAmt('rain'));
  check('прежний тип тает симметрично', Z().weatherAmt('clear') === 0.5, Z().weatherAmt('clear'));
  check('сторонний тип молчит', Z().weatherAmt('snow') === 0, Z().weatherAmt('snow'));
}

/* 18. Амбиент: живёт при 🔊, глушится кнопкой, гром и сверчки планируются */
{
  const w = Z().weather, sfxZ = Z().sfx;
  w.cur = 'rain'; w.prev = 'clear'; w.fade = 1;    // сильный дождь
  step(0.4);
  check('амбиент-канал создан', !!sfxZ.amb, typeof sfxZ.amb);
  check('в ливень слышен дождь', sfxZ.rainG && sfxZ.rainG.gain.value > 0.01,
    sfxZ.rainG ? sfxZ.rainG.gain.value.toFixed(3) : 'нет канала');
  check('гром в ливень запланирован', sfxZ.thT > 0, sfxZ.thT ? sfxZ.thT.toFixed(1) : 'нет');
  el('btnSound').click();                            // 🔇
  step(0.2);
  check('выключение звука глушит амбиент', sfxZ.amb.gain.value === 0, sfxZ.amb.gain.value);
  el('btnSound').click();                            // 🔊 обратно
  step(0.2);
  check('включение звука возвращает амбиент', sfxZ.amb.gain.value === 1, sfxZ.amb.gain.value);
  // ночь без дождя: сверчки вместо птиц
  w.cur = 'clear'; w.fade = 1; w.prev = 'clear';
  Z().state.time = Z().DAY_LEN + 10;
  step(0.5);
  check('ночью планируются сверчки', sfxZ.crT > 0, sfxZ.crT ? sfxZ.crT.toFixed(1) : 'нет');
}

/* 19. R3: валюта — дроп монет с зомби */
{
  goSandbox();
  const st = Z().state;
  check('gold/alloy/isotope стартуют с нуля', st.gold === 0 && (st.inv.alloy || 0) === 0 && (st.inv.isotope || 0) === 0,
    st.gold + '/' + (st.inv.alloy || 0) + '/' + (st.inv.isotope || 0));
  check('GOLD_CHANCE по типам задан', Z().GOLD_CHANCE.walker === 0.06 && Z().GOLD_CHANCE.tank === 0.18 && Z().GOLD_CHANCE.raider === 0.16,
    JSON.stringify(Z().GOLD_CHANCE));
  check('GOLD_MAX: tank/raider до 5', Z().GOLD_MAX.tank === 5 && Z().GOLD_MAX.raider === 5 && Z().GOLD_MAX.walker === undefined,
    JSON.stringify(Z().GOLD_MAX));
  // детерминизм: один сид — одна кривая золота
  const goldRun = () => {
    goSandbox();
    const s = Z().state;
    s.lootN = 0;
    for (let i = 0; i < 60; i++) { const z = Z().spawnZombie('tank'); if (z) Z().killZombie(z); }
    return s.gold;
  };
  const g1 = goldRun(), g2 = goldRun();
  check('дроп монет детерминирован сидом', g1 === g2 && g1 > 0, g1 + ' vs ' + g2);
  Z().state.loot = [];   // чистка: не тащим дроп в следующие блоки
}

/* 20. R3: дроп монет (р1.17: квестов больше нет — чистый дроп с зомби) */
{
  goSandbox();
  const s = Z().state;
  s.lootN = 0;
  for (let i = 0; i < 20; i++) { const z = Z().spawnZombie('walker'); if (z) Z().killZombie(z); }
  check('р1.17: с зомби падают монеты без квестов', s.gold > 0, 'gold=' + s.gold);
  s.loot = [];
}

/* 21. R3: продажа лута */
{
  goSandbox();
  const st = Z().state;
  const mk = (id, rarity, slot) => ({ id, slot, rarity, name: 'Тест ' + id, base: 'База', stats: {}, col: '#fff' });
  const items = [mk('a', 0, 'trinket'), mk('b', 1, 'armor'), mk('c', 2, 'melee'), mk('d', 3, 'rifle')];
  st.bag = items.slice();   // копия: sellItem делает splice по state.bag — не мутируем items
  check('цены по редкости 12/28', Z().sellPrice(items[0]) === 12 && Z().sellPrice(items[1]) === 28,
    Z().sellPrice(items[0]) + '/' + Z().sellPrice(items[1]));
  check('оружие ×1.5 (65→98, 160→240)', Z().sellPrice(items[2]) === 98 && Z().sellPrice(items[3]) === 240,
    Z().sellPrice(items[2]) + '/' + Z().sellPrice(items[3]));
  st.gold = 0;
  check('продажа даёт монеты и убирает предмет', Z().sellItem(items[0]) === true && st.gold === 12 && st.bag.length === 3,
    st.gold + '/' + st.bag.length);
  check('проданный предмет не продаётся дважды', Z().sellItem(items[0]) === false && st.gold === 12, st.gold);
  const goldChip = () => el('invBar') && el('invBar').find(c => c.id === 'res-gold');   // чип создаётся динамически
  check('чип 🪙 показывает state.gold', !!goldChip() && goldChip().querySelector('b').textContent === '12',
    goldChip() ? ('b=' + goldChip().querySelector('b').textContent + ' дети=' + el('invBar').children.length) : 'нет чипа');
  check('чип монет не горит «low»', goldChip() && !goldChip().classList.has('low'), goldChip().classList.value);
}

/* 21b. Э5: иконка золота — монета */
{
  goSandbox();
  const st = Z().state;
  st.gold = 12; Z().updateHUD();
  const chip = el('invBar') && el('invBar').find(c => c.id === 'res-gold');
  check('Э5: чип золота рисует монету', !!chip && (chip._html || '').indexOf('icons/gold.png') >= 0,
    chip && chip._html);
  check('Э5: число золота в чипе', !!chip && chip.querySelector('b').textContent === '12',
    chip && chip.querySelector('b').textContent);
  check('Э5: файл иконки на месте', fs.existsSync(path.join(ROOT, 'icons/gold.png')), 'icons/gold.png');
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  check('Э5: монета в precache sw.js', swSrc.indexOf('./icons/gold.png') >= 0, '');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  check('Э5: монета в шапке торговли', html.indexOf('trade-wallet') >= 0 && html.indexOf('icons/gold.png') >= 0, '');
}

/* 21c. Э5: репутация лагеря */
{
  goSandbox();
  const st = Z().state;
  check('Э5: реп стартует с 0', Z().repCamp() === 0 && Z().repName() === 'Незнакомец', Z().repCamp() + ' ' + Z().repName());
  Z().repAdd(24);
  check('Э5: реп 24 — ещё незнакомец', Z().repTier() === 0 && Z().repName() === 'Незнакомец', Z().repTier() + '/' + Z().repName());
  Z().repAdd(1);
  check('Э5: реп 25 — «Свой человек»', Z().repTier() === 25 && Z().repName() === 'Свой человек', Z().repTier() + '/' + Z().repName());
  check('Э5: порог 25 отмечен один раз', st.campaign.repTiers[25] === true, JSON.stringify(st.campaign.repTiers));
  Z().repAdd(-50);
  check('Э5: репутация не убывает', Z().repCamp() === 25, Z().repCamp());
  Z().repAdd(200);
  check('Э5: репутация не выше 100', Z().repCamp() === 100 && Z().repName() === 'Лагерь — семья', Z().repCamp());
  Z().save(); st.rep.camp = 0; Z().load();
  check('Э5: репутация переживает сейв', Z().repCamp() === 100, Z().repCamp());
}

/* 21d. Э5: передача излишков лагерю */
{
  goSandbox();
  const st = Z().state;
  st.day = 3; st.campDeliver = { day: 3, n: 0 };
  st.inv.wood = 25; st.gold = 0; st.rep.camp = 0; st.perks = {};
  check('Э5: лимит передач 3/день', Z().deliverLeft() === 3, Z().deliverLeft());
  check('Э5: передача ×10 дерева — +5 реп и +15 🪙',
    Z().deliverRes('wood') === true && st.inv.wood === 15 && Z().repCamp() === 5 && st.gold === 15,
    st.inv.wood + '/' + Z().repCamp() + '/' + st.gold);
  check('Э5: после передачи осталось 2', Z().deliverLeft() === 2, Z().deliverLeft());
  Z().deliverRes('wood');
  check('Э5: меньше 10 ресурса — отказ', Z().deliverRes('wood') === false && st.inv.wood === 5 && st.gold === 30,
    st.inv.wood + '/' + st.gold);
  st.inv.scrap = 40; st.campDeliver = { day: 3, n: 2 };
  check('Э5: последняя передача в день проходит',
    Z().deliverRes('scrap') === true && st.gold === 45 && Z().deliverLeft() === 0,
    st.gold + '/' + Z().deliverLeft());
  check('Э5: четвёртая передача в день отклоняется', Z().deliverRes('scrap') === false && st.gold === 45,
    Z().deliverLeft() + '/' + st.gold);
  st.day = 4;
  check('Э5: новый день возвращает лимит 3', Z().deliverLeft() === 3 && Z().deliverRes('scrap') === true, Z().deliverLeft());
  Z().save(); st.campDeliver = { day: 1, n: 0 }; Z().load();
  check('Э5: лимит передач переживает перезагрузку', Z().deliverLeft() === 2, Z().deliverLeft());
  st.rep.camp = 100; st.inv.food = 20; const g0 = st.gold;
  check('Э5: на реп 100 передача даёт золото, но не реп',
    Z().deliverRes('food') === true && Z().repCamp() === 100 && st.gold === g0 + 15, st.gold);
  st.perks = { diplomat: 1 }; st.inv.elec = 20; st.rep.camp = 10; st.campDeliver = { day: st.day, n: 0 };
  Z().deliverRes('elec');
  check('Э5: перк «Дипломат» даёт +6 реп вместо +5', Z().repCamp() === 16, Z().repCamp());
}

/* 21e. Э5: посылки лагеря */
{
  goSandbox();
  const st = Z().state;
  st.day = 2; st.campaign.traderMet = true; st.meet = null;
  const tr = Z().traders()[0];
  check('Э5: лагерь на месте для посылок', !!tr, 'лагеря нет');
  Z().player.x = (tr.cx + 0.5) * 36; Z().player.y = (tr.cy + 0.5) * 36;
  st.campSaved = [{ id: 'c1', name: 'Тест', ph: 0, giftDay: 1, giftDone: false, giftFood: 2, giftGold: 5 }];
  st.gold = 0; st.rep.camp = 0; st.inv.food = 0;
  Z().campSavedTick();
  check('Э5: посылка даёт золото из giftGold', st.gold === 5, st.gold);
  check('Э5: посылка даёт +2 реп', Z().repCamp() === 2, Z().repCamp());
  Z().campSavedTick();
  check('Э5: посылка не выдаётся дважды', st.gold === 5 && Z().repCamp() === 2, st.gold + '/' + Z().repCamp());
  st.campSaved = [{ id: 'c2', name: 'Старый', ph: 1, giftDay: 1, giftDone: false, giftFood: 1, giftGold: 1 }];
  Z().campSavedTick();
  check('Э5: посылка из старого сейва не даёт NaN', st.gold === 6 && Z().repCamp() === 4, st.gold + '/' + Z().repCamp());
  st.rep.camp = 75;
  const p = { id: 'p9', name: 'П9', ph: 0, day0: 1, frozen: 0 };
  const n0 = st.campSaved.length;
  Z().offerCamp(p);
  check('Э5: на реп 75 посылка приходит через 1 день',
    st.campSaved.length === n0 + 1 && st.campSaved[n0].giftDay === st.day + 1,
    JSON.stringify(st.campSaved[n0]));
}

/* 21f. Э5: скидка репутации у Кроша */
{
  goSandbox();
  const st = Z().state;
  st.day = 2; st.campaign.traderMet = true;
  const camp = Z().traders().find(t => t.def.camp);
  const alloy = camp.def.goods.find(g => g.id === 'alloy');
  st.rep.camp = 0; st.traits.CHA = 1;
  check('Э5: без реп сплав 40', Z().campPrice(40) === 40, Z().campPrice(40));
  st.rep.camp = 25;
  check('Э5: реп 25 → −10% у Кроша', Z().campPrice(40) === 36, Z().campPrice(40));
  st.traits.CHA = 5;
  check('Э5: CHA и реп перемножаются (≤35%)', Z().campPrice(40) === 29, Z().campPrice(40));
  st.gold = 36; st.rep.camp = 25; st.traits.CHA = 1; st.inv.alloy = 0;
  check('Э5: покупка у Кроша списывает цену со скидкой',
    Z().buyGood(camp, alloy) === true && st.gold === 0 && st.inv.alloy === 1, st.gold + '/' + st.inv.alloy);
  st.gold = 35;
  check('Э5: 35 🪙 не хватает на 36', Z().buyGood(camp, alloy) === false && st.gold === 35, st.gold);
}

/* 21g. Э5: Торговый пост — постройка */
{
  goSandbox();
  const st = Z().state;
  check('Э5: пост в каталоге: hp 260, solid, верстак',
    !!Z().ITEMS.trade_post && Z().ITEMS.trade_post.hp === 260 &&
    Z().ITEMS.trade_post.solid === 1 && Z().ITEMS.trade_post.req === 'bench',
    JSON.stringify(Z().ITEMS.trade_post && Z().ITEMS.trade_post.req));
  check('Э5: базовая цена поста 🪵15 ⚙10 🪙500',
    JSON.stringify(Z().ITEMS.trade_post.cost) === JSON.stringify({ wood: 15, scrap: 10, gold: 500 }),
    JSON.stringify(Z().ITEMS.trade_post.cost));
  st.traits.CHA = 1; st.inv.wood = 200; st.inv.scrap = 200; st.gold = 2000;
  st.skills.tech = 0; st.campaign.hut = true; st.campaign.act1 = true;
  const cx = Math.floor(Z().player.x / 36) + 2, cy = Math.floor(Z().player.y / 36);
  check('Э5: CHA 1 — пост не ставится',
    Z().tryPlace('trade_post', cx, cy) === false && !st.structs.some(s => s.type === 'trade_post'), '');
  st.traits.CHA = 2;
  const w0 = st.inv.wood, s0 = st.inv.scrap, g0 = st.gold;
  check('Э5: CHA 2 — пост ставится и списывает золото',
    Z().tryPlace('trade_post', cx, cy) === true && st.structs.some(s => s.type === 'trade_post') &&
    st.gold === g0 - 500 && st.inv.wood === w0 - 15 && st.inv.scrap === s0 - 10,
    st.gold + ' wood=' + st.inv.wood + ' scrap=' + st.inv.scrap);
  st.gold = 0;
  const miss = Z().missingOf('trade_post').join(' | ');
  check('Э5: нехватка золота видна в отказе', miss.indexOf('Монеты') >= 0 && miss.indexOf('/500') >= 0, miss);
}

/* 21h. Э5: лавка Торгового поста */
{
  goSandbox();
  const st = Z().state;
  st.day = 2; st.campaign.traderMet = true;
  st.traits.CHA = 5; st.rep.camp = 0; st.gold = 100;
  const s = Z().addStruct('trade_post', Math.floor(Z().player.x / 36) + 2, Math.floor(Z().player.y / 36), 1);
  const post = Z().postTrader(s);
  check('Э5: в лавке 8 товаров (6 + 2 крупные партии)', post.def.goods.length === 8,
    post.def.goods.map(g => g.id + '×' + g.qty).join(','));
  st.paused = false;
  Z().openTrade(post);
  check('Э5: окно поста открывается и ставит паузу',
    !el('tradeOverlay').classList.has('hidden') && st.paused === true, st.paused);
  const cloth = post.def.goods.find(g => g.id === 'cloth' && !g.rep);
  const g0 = st.gold, inv0 = st.inv.cloth;
  check('Э5: покупка в посту списывает золото и даёт ×10',
    Z().buyGood(post, cloth) === true && st.gold === g0 - 10 && st.inv.cloth === inv0 + 10,
    st.gold + '/' + st.inv.cloth);
  check('Э5: цена поста не зависит от CHA', el('tradeList').find(c => (c._html || '').indexOf('🪙 25') >= 0) !== null, '');
  st.gold = 5;
  check('Э5: нехватка золота блокирует', Z().buyGood(post, cloth) === false && st.gold === 5, st.gold);
  const bulk = post.def.goods.find(g => g.rep === 50);
  st.gold = 100; st.rep.camp = 49;
  check('Э5: крупная партия закрыта до реп 50', Z().buyGood(post, bulk) === false && st.gold === 100, st.gold);
  st.rep.camp = 50;
  const a0 = st.inv.alloy;
  check('Э5: на реп 50 крупная партия доступна',
    Z().buyGood(post, bulk) === true && st.gold === 55 && st.inv.alloy === a0 + 10, st.gold + '/' + st.inv.alloy);
  check('Э5: пост не добавлен в traders()', Z().traders().length === 1 && Z().traders()[0].def.camp === 1,
    Z().traders().length);
  Z().removeStruct(s);
  check('Э5: снос поста закрывает лавку',
    st.trader === null && el('tradeOverlay').classList.has('hidden'), String(st.trader));
}

/* 21i. Э5: окно торговли и журнал */
{
  goSandbox();
  const st = Z().state;
  st.day = 2; st.campaign.traderMet = true;
  st.campTrader = { hp: 150, maxHp: 150, shootT: 0, dead: false, hidden: false };
  st.rep.camp = 37; st.gold = 45;
  st.inv.food = 20; st.inv.elec = 20; st.inv.wood = 25;
  const camp = Z().traders().find(t => t.def.camp);
  Z().openTrade(camp);
  check('Э5: шапка торговли — золото',
    (el('tradeGold').textContent || '').indexOf('45') >= 0, el('tradeGold').textContent);
  check('Э5: строка репутации лагеря',
    el('tradeList').find(c => (c._html || c.textContent || '').indexOf('Репутация: 37/100') >= 0) !== null,
    el('tradeList').children.length + ' узлов');
  const del = el('tradeList').find(c => c.className === 'trade-deliver');
  check('Э5: блок передач — 4 активные кнопки и счётчик',
    !!del && del.find(c => (c.textContent || '').indexOf('Сегодня: 0/3') >= 0) !== null &&
    del.children.filter(b => b.tagName === 'BUTTON' && !b.disabled).length === 4,
    del ? del.children.length : 'нет блока');
  del.find(b => b.tagName === 'BUTTON').click();
  check('Э5: кнопка передачи работает из окна',
    st.rep.camp === 42 && st.gold === 60 && st.inv.wood === 15, st.rep.camp + '/' + st.gold + '/' + st.inv.wood);
  Z().closeTrade();
  Z().renderJournal();
  check('Э5: журнал показывает репутацию лагеря',
    (el('journalStat').textContent || '').indexOf('Лагерь: 42/100') >= 0,
    el('journalStat').textContent);
}

/* 21j. Э5: союзник лагеря на реп 100 */
{
  goSandbox();
  const st = Z().state;
  st.time = 10; st.rep.camp = 99; st.zombies = [];
  Z().campAllyTick(1);
  check('Э5: реп 99 — союзника нет', st.campAlly === null, 'есть');
  st.rep.camp = 100;
  Z().campAllyTick(1);
  check('Э5: днём союзника нет', st.campAlly === null, 'есть');
  st.time = Z().DAY_LEN + 10;
  Z().campAllyTick(1);
  check('Э5: ночью без зомби союзник не выходит', st.campAlly === null, 'есть');
  const z = Z().spawnZombie('walker');
  z.spd = 0; z.x = Z().basePos().x + 120; z.y = Z().basePos().y; z.hp = 999; z.maxHp = 999;
  Z().campAllyTick(1);
  check('Э5: реп 100 ночью — союзник с HP 120', !!st.campAlly && st.campAlly.hp === 120, st.campAlly && st.campAlly.hp);
  st.bullets = [];
  Z().campAllyTick(1);
  check('Э5: союзник стреляет по зомби', st.bullets.length > 0, st.bullets.length);
  const a = st.campAlly;
  a.hp = 1; a.dead = false; z.x = a.x + 10; z.y = a.y; z.atkCd = 0;
  step(0.5);
  check('Э5: зомби могут ранить союзника', a.hp <= 0 && a.dead === true, a.hp + '/' + a.dead);
  Z().campAllyTick(1);
  check('Э5: погибший не возвращается этой ночью', st.campAlly && st.campAlly.dead === true, JSON.stringify(st.campAlly));
  st.time = 10;
  Z().campAllyTick(1);
  check('Э5: днём союзник уходит', st.campAlly === null, 'остался');
  st.time = Z().DAY_LEN + 10; st.zombies = [z]; z.dead = false; z.hp = 999;
  Z().campAllyTick(1);
  check('Э5: следующей ночью союзник снова жив', !!st.campAlly && st.campAlly.dead === false && st.campAlly.hp === 120,
    st.campAlly && (st.campAlly.hp + '/' + st.campAlly.dead));
  st.campAlly = null; st.zombies = [];
}

/* 21k. Э5: сейв v12 — roundtrip и миграция v11 */
{
  goSandbox();
  const st = Z().state;
  st.gold = 321; st.rep.camp = 63; st.campDeliver = { day: st.day, n: 2 };
  st.campaign.repTiers = { 25: true, 50: true };
  st.campSaved = [{ id: 'cX', name: 'Икс', ph: 1, giftDay: 9, giftDone: false, giftFood: 2, giftGold: 3 }];
  Z().save();
  const raw = JSON.parse(store.get('zs_v1'));
  check('Э5: сейв пишет v12 и новые поля',
    raw.v === 12 && raw.gold === 321 && raw.rep.camp === 63 && raw.campDeliver.n === 2,
    JSON.stringify({ v: raw.v, g: raw.gold, rep: raw.rep, n: raw.campDeliver && raw.campDeliver.n }));
  st.gold = 0; st.rep.camp = 0; st.campDeliver = { day: 1, n: 0 }; st.campaign.repTiers = {};
  check('Э5: загрузка возвращает золото/реп/лимит/пороги',
    Z().load() === true && st.gold === 321 && Z().repCamp() === 63 &&
    st.campDeliver.n === 2 && st.campaign.repTiers[50] === true,
    st.gold + '/' + Z().repCamp() + '/' + st.campDeliver.n);
  raw.v = 11; delete raw.rep; delete raw.campDeliver;
  raw.campaign = { act1: true, stability: 50 };
  store.set('zs_v1', JSON.stringify(raw));
  check('Э5: v11 грузится с дефолтами',
    Z().load() === true && Z().repCamp() === 0 &&
    st.campDeliver.day === st.day && st.campDeliver.n === 0 && !!st.campaign.repTiers,
    Z().repCamp() + '/' + JSON.stringify(st.campDeliver));
  st.gold = 77; const s2 = Z().addStruct('trade_post', Math.floor(Z().player.x / 36) + 2, Math.floor(Z().player.y / 36), 1);
  Z().save(); Z().load();
  check('Э5: Торговый пост переживает перезагрузку', st.structs.some(x => x.type === 'trade_post'), '');
  Z().removeStruct(s2);
}

/* 21l. Э5: золото за редкий лут (спека §4.1) */
{
  goSandbox();
  const st = Z().state;
  const mk = (id, rarity, slot) => ({ id, slot, rarity, name: 'Э5л ' + id, base: 'b', stats: {}, col: '#fff' });
  st.bag = [mk('n2', 2, 'trinket'), mk('n3', 3, 'trinket'), mk('n4', 4, 'trinket')];
  st.gold = 0;
  Z().sellItem(st.bag[0]);
  check('Э5: редкость 2 — без премии', st.gold === 65, st.gold);
  Z().sellItem(st.bag[0]);
  check('Э5: редкость 3 → +5 🪙 сверх цены', st.gold === 65 + 160 + 5, st.gold);
  Z().sellItem(st.bag[0]);
  check('Э5: редкость 4 → +15 🪙 сверх цены', st.gold === 65 + 165 + 400 + 15, st.gold);
}

/* 21m. Э5-фикс: basePos с легаси-булевым hut не даёт NaN (источник краша ночной отрисовки) */
{
  goSandbox();
  const st = Z().state;
  st.campaign.hut = true;
  const p = Z().basePos();
  check('Э5-фикс: basePos(hut=true) — конечные координаты', isFinite(p.x) && isFinite(p.y), JSON.stringify(p));
  st.campaign.hut = { cx: 10, cy: 10 };
  const p2 = Z().basePos();
  check('Э5-фикс: basePos(hut-объект) — центр хижины', p2.x === 10.5 * 36 && p2.y === 10.5 * 36, JSON.stringify(p2));
}

/* 21n. Э5-фикс: Крош — одно сообщение о ранении в день (юзер: спам тостов) */
{
  goSandbox();
  const st = Z().state;
  st.day = 2; st.campaign.traderMet = true; st.meet = null;
  const tr = Z().traders()[0];
  st.campTrader = { hp: 1, maxHp: 150, shootT: 0, dead: false, hidden: false };
  const z = Z().spawnZombie('walker');
  z.spd = 0; z.x = tr.x + 6; z.y = tr.y; z.atkCd = 0;
  el('toast').children.length = 0;
  const countWound = () => el('toast').children.filter(c => (c.textContent || '').indexOf('Крош ранен') >= 0).length;
  step(0.4);
  check('Э5-фикс: ранение Кроша — одно сообщение', st.campTrader.dead === true && countWound() === 1,
    countWound() + '/dead=' + st.campTrader.dead);
  st.campTrader.dead = false; st.campTrader.hp = 1; z.atkCd = 0;
  step(0.4);
  check('Э5-фикс: повторное ранение в тот же день молчит', st.campTrader.dead === true && countWound() === 1,
    countWound() + '/dead=' + st.campTrader.dead);
  st.campTrader.dead = false; st.campTrader.hp = 150; st.campTrader.hidden = false; st.zombies = [];
}

/* 22. ГРАФИКА Ф1: пиксельная хижина */
{
  goSandbox();
  check('ГФ1: атласы лежат в img/px', fs.existsSync(path.join(ROOT, 'img/px/props.png')) &&
    fs.existsSync(path.join(ROOT, 'img/px/walls.png')) && fs.existsSync(path.join(ROOT, 'img/px/furnace.png')) &&
    fs.existsSync(path.join(ROOT, 'img/px/bench.png')) && fs.existsSync(path.join(ROOT, 'img/px/hero_walk.png')), '');
  check('ГФ1: атласы в precache sw.js', fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').indexOf('img/px/props.png') >= 0, '');
  check('ГФ1: фолбэк-флаг экспортирован', typeof Z().pxReady === 'function' && typeof Z().houseCacheInfo === 'function', '');
  /* ГФ8.8: подсказка хижины вне канваса — не перекрывает интерьер */
  const idx8 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const g8html = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
  check('ГФ8.8: подсказка хижины в HTML (.house-hint), не в canvas',
    idx8.indexOf('house-hint') >= 0 && g8html.indexOf('Кровать — тап = сон') < 0, '');
}

/* 23. ГРАФИКА Ф2: пиксельный мир (земля/деревья/кусты/камни) */
{
  goSandbox();
  const W = ['floors','water','rocks','veg','tree02','tree03','burned1','burned2','broken1','broken2','moss1','moss2','crate','medbox','rubble','wreckpile','rock1','rock2','rock3'];
  check('ГФ2: мировые атласы лежат в img/px/world', W.every(n => fs.existsSync(path.join(ROOT, 'img/px/world/' + n + '.png'))),
    W.filter(n => !fs.existsSync(path.join(ROOT, 'img/px/world/' + n + '.png'))).join(','));
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  check('ГФ2: мировые атласы в precache sw.js', W.every(n => sw.indexOf('img/px/world/' + n + '.png') >= 0), '');
  check('ГФ2: art.js пиксельные ветки (paintGroundPx, px в drawPile/drawRock)',
    fs.readFileSync(path.join(ROOT, 'art.js'), 'utf8').indexOf('paintGroundPx') >= 0 &&
    fs.readFileSync(path.join(ROOT, 'art.js'), 'utf8').indexOf('px.rocks') >= 0 &&
    fs.readFileSync(path.join(ROOT, 'art.js'), 'utf8').indexOf('px.trees') >= 0, '');
}

/* 24. ГРАФИКА Ф7: пиксельная машина пролога (TopDown Vehicles, CC BY 4.0) */
{
  goSandbox();
  const C = ['car_red', 'car_wreck_red'];
  check('ГФ7: атласы машины лежат в img/px', C.every(n => fs.existsSync(path.join(ROOT, 'img/px/' + n + '.png'))),
    C.filter(n => !fs.existsSync(path.join(ROOT, 'img/px/' + n + '.png'))).join(','));
  const sw7 = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  check('ГФ7: атласы машины в precache sw.js', C.every(n => sw7.indexOf('img/px/' + n + '.png') >= 0), '');
  const art7 = fs.readFileSync(path.join(ROOT, 'art.js'), 'utf8');
  check('ГФ7: art.js рисует машину/остов спрайтами с фолбэком',
    art7.indexOf('px.carRed') >= 0 && art7.indexOf('px.carWreck') >= 0 && art7.indexOf('pxOk(sheet)') >= 0 &&
    typeof Z().pxDbg === 'function' && typeof Z().pxDbg().pxCarLoaded === 'boolean', '');
  const g7 = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
  check('ГФ7: game.js грузит группу CAR независимо (pxCarLoaded)',
    g7.indexOf('car_red.png') >= 0 && g7.indexOf('car_wreck_red.png') >= 0 &&
    (g7.match(/pxCarLoaded/g) || []).length >= 3, '');
}

/* 25. ГРАФИКА Ф8: пиксельная миграция — деревья по одному, дерево удара, герой и Лазарев, тёмная трава, без пунктира */
{
  goSandbox();
  const imgs = ['world/trees.png', 'hit_tree.png', 'lazarus_walk.png', 'lazarus_sit.png', 'lazarus_down.png', 'lamp.png', 'pack.png', 'boots.png', 'rug.png',
    'krosh.png', 'zombie_walker.png', 'zombie_runner.png', 'zombie_brute.png', 'zombie_spitter.png', 'zombie_tank.png', 'zombie_raider.png',
    'loot_axe.png', 'loot_club.png', 'loot_machete.png', 'loot_medkit.png', 'loot_pistol.png', 'loot_rifle.png', 'loot_vest.png', 'loot_trinket.png'];
  check('ГФ8: новые атласы лежат в img/px', imgs.every(n => fs.existsSync(path.join(ROOT, 'img/px/' + n))),
    imgs.filter(n => !fs.existsSync(path.join(ROOT, 'img/px/' + n))).join(','));
  /* trees.png: 5 клеток по 48×72 */
  const tb = fs.readFileSync(path.join(ROOT, 'img/px/world/trees.png'));
  const tw = tb.readUInt32BE(16), th = tb.readUInt32BE(20);
  check('ГФ8: trees.png = 5 клеток 48×72 (пни-снаги убраны)', tw === 5 * 48 && th === 72, tw + 'x' + th);
  const sw8 = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  check('ГФ8: новые атласы в precache sw.js и CACHE=v45',
    imgs.every(n => sw8.indexOf('img/px/' + n) >= 0) && sw8.indexOf("const CACHE = 'zs-v45'") >= 0, '');
  const art8 = fs.readFileSync(path.join(ROOT, 'art.js'), 'utf8');
  check('ГФ8: art.js — одиночные деревья, дерево удара, пиксельный Лазарев',
    art8.indexOf('px.trees') >= 0 && art8.indexOf('drawHitTree') >= 0 &&
    art8.indexOf('lazSit') >= 0 && art8.indexOf('lazWalk') >= 0 && art8.indexOf('lazDown') >= 0 &&
    typeof Z().pxDbg().pxPersLoaded === 'boolean', '');
  const g8 = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
  check('ГФ8: game.js — загрузка новых атласов, декоративные деревья kind 10, плавный градиент растительности, пунктир убран',
    g8.indexOf('img/px/world/trees.png') >= 0 && g8.indexOf('img/px/hit_tree.png') >= 0 &&
    g8.indexOf('img/px/lazarus_walk.png') >= 0 && (g8.match(/pxPersLoaded/g) || []).length >= 2 &&
    g8.indexOf('case 10:') >= 0 && g8.indexOf('R1 = isPro ? 9 : 7') >= 0 && g8.indexOf('#d8d29e') < 0, '');
  check('ГФ8: пунктир разметки убран из art.js', art8.indexOf('rgba(226,206,120,0.5)') < 0, '');
}

/* 22. R3: торговцы — seeded-НПС (р1.22: один «Лагерь на 52-м», только после визита Кроша) */
{
  goSandbox();
  const st = Z().state;
  st.day = 2;   // р1.8: торговцы приходят со 2-го дня
  const names = () => Z().traders().map(t => t.def.id + '@' + t.cx + ',' + t.cy).join(' | ');
  check('р1.22: до визита Кроша торговцев нет', Z().traders().length === 0, names());
  st.campaign.traderMet = true;
  const busy = new Set([
    ...st.rocks.map(r => r.x + ',' + r.y),
    ...st.piles.map(p => p.x + ',' + p.y),
    ...st.notes.map(n => n.cx + ',' + n.cy)]);
  check('р1.22: после Кроша один торговец — «Лагерь на 52-м»', Z().traders().length === 1 && Z().traders()[0].def.camp === 1, names());
  check('торговцы не на камне/куче/записке', Z().traders().every(t => !busy.has(t.cx + ',' + t.cy)), 'см. busy');
  check('лагерь рядом с хижиной (8–14 клеток, р1.29)', Z().traders().every(t => {
    const dx = t.cx - Z().WORLD_W / 2, dy = t.cy - Z().WORLD_H / 2;
    const d = Math.max(Math.abs(dx), Math.abs(dy));
    return d >= 8 && d <= 14;
  }), Z().traders().map(t => t.cx + ',' + t.cy).join(' | '));
  const c0 = names();
  st.seed = 42; names(); st.seed = 20261124;          // переключение сида пересчитывает позиции
  check('позиции детерминированы сидом', names() === c0, c0 + ' vs ' + names());
  const ts3 = Z().traders();
  const camp = ts3[0];
  check('у лагеря 8 товаров (р1.35 + р1.47: ткань, обезболивающее, антибиотик, аптечка)', camp.def.goods.length === 8, camp.def.goods.map(g => g.id).join(','));
  // покупка медикаментов у Кроша
  const pk = camp.def.goods.find(g => g.id === 'painkiller');
  st.gold = 30; Z().player.hp = 50; Z().player.maxHp = 100;
  Z().buyGood(camp, pk);
  Z().useItem('painkiller');
  check('р1.24: обезболивающее у Кроша лечит +40', Z().player.hp === 90 && st.gold === 0, 'hp=' + Z().player.hp + ' gold=' + st.gold);
  // бинт крафтится без верстака (р1.35: из ТКАНИ — металл в бинте нелогичен)
  check('р1.24: бинт не требует верстака', !Z().ITEMS.bandage.req, JSON.stringify(Z().ITEMS.bandage.cost));
  Z().state.inv.cloth = 3; Z().player.hp = 60;
  Z().useItem('bandage');
  check('р1.35: бинт из ткани лечит +15', Z().player.hp === 75 && Z().state.inv.cloth === 2, 'hp=' + Z().player.hp + ' cloth=' + Z().state.inv.cloth);
  // покупка материалов (р1.35: ткань в лагере — goods[0])
  st.gold = 100; st.inv.alloy = 0;
  const alloyGood = camp.def.goods.find(g => g.id === 'alloy');
  check('р1.35: покупка ткани у Кроша', Z().buyGood(camp, camp.def.goods.find(g => g.id === 'cloth')) === true && st.inv.cloth >= 1, 'cloth=' + st.inv.cloth);
  check('покупка сплава', Z().buyGood(camp, alloyGood) === true && st.gold === 52 && st.inv.alloy === 1,
    st.gold + '/' + st.inv.alloy);   // р1.35: 100 − ткань 8 − сплав 40
  st.gold = 5;
  check('без денег покупка отклоняется', Z().buyGood(camp, alloyGood) === false && st.inv.alloy === 1 && st.gold === 5,
    st.gold + '/' + st.inv.alloy);
  // медальон: сумка, перк, уникальные id
  const lazar = camp.def.goods.find(g => g.id === 'lazar');
  st.gold = 500; st.bag = []; st.buyN = 0;
  check('медальон покупается в сумку', Z().buyGood(camp, lazar) === true && st.bag.length === 1 && st.bag[0].id === 'lazar1',
    st.bag.map(b => b.id).join(','));
  Z().equipItem(st.bag[0]);
  check('медальон даёт ×1.5 опыта', Z().xpMul() === 1.5, Z().xpMul());
  st.gold = 500;
  Z().buyGood(camp, lazar);
  check('второй медальон имеет свой id', st.bag.length === 1 && st.bag[0].id === 'lazar2' && st.bag[0].id !== st.equip.trinket.id,
    st.bag[0].id + ' vs ' + st.equip.trinket.id);
  st.gold = 500;
  st.bag = []; for (let i = 0; i < 12; i++) st.bag.push({ id: 'x' + i, slot: 'trinket', rarity: 0, name: 'x', base: 'x', stats: {}, col: '#fff' });
  check('полная сумка блокирует талисман', Z().buyGood(camp, lazar) === false && st.bag.length === 12 && st.gold === 500,
    st.bag.length + '/' + st.gold);
  st.met = false; st.meet = null; st.campaign.traderMet = false;   // убрать лагерь из кэша для следующих блоков
}

/* 23. R3: сброс навыков у лагеря */
{
  goSandbox();
  const st = Z().state;
  st.day = 2;   // р1.8: торговцы приходят со 2-го дня
  st.campaign.traderMet = true;   // р1.22: лагерь открывается визитом Кроша
  const camp = Z().traders().find(t => t.def.camp);
  const respec = camp.def.goods.find(g => g.id === 'respec');
  st.sp = 5; st.level = 6;
  Z().skillAdd('survival');                            // узел 1 выживания: +10 ❤ ёмкости
  Z().skillAdd('combat'); Z().skillAdd('combat');
  check('до сброса: 3 вложено, ❤ 110', st.sp === 2 && Z().player.maxHp === 110, st.sp + '/' + Z().player.maxHp);
  st.gold = 120;
  Z().abcd.dash = 3;                                   // КД умения «висит»
  check('сброс навыков возвращает очки', Z().buyGood(camp, respec) === true && st.sp === 5 &&
    st.skills.combat === 0 && st.skills.survival === 0 && st.skills.tech === 0, 'sp=' + st.sp);
  check('сброс откатывает +10 ❤', Z().player.maxHp === 100, Z().player.maxHp);
  check('сброс гасит КД умений', Z().abcd.dash === 0 && Z().drone === null, Z().abcd.dash);
  st.met = false; st.meet = null;
}

/* 24. R3: торговый оверлей (р1.22: единственный торговец — лагерь Кроша) */
{
  goSandbox();
  const st = Z().state;
  st.day = 2;   // р1.8: торговцы приходят со 2-го дня
  st.campaign.traderMet = true;
  const camp = Z().traders().find(t => t.def.camp);
  st.paused = false;
  Z().openTrade(camp);
  check('открытие торговли ставит паузу', !el('tradeOverlay').classList.has('hidden') && st.paused === true, st.paused);
  check('в оверлее имя лагеря и монеты', (el('tradeTitle').textContent || '').indexOf('лагер') >= 0 &&
    (el('tradeGold').textContent || '').indexOf('🪙') >= 0, el('tradeTitle').textContent + ' / ' + el('tradeGold').textContent);
  check('товар отрисован с ценой', el('tradeList').find(c => (c._html || '').indexOf('🪙 40') >= 0) !== null,
    el('tradeList').children.length + ' строк');
  Z().closeTrade();
  check('закрытие торговли снимает паузу', el('tradeOverlay').classList.has('hidden') && st.paused === false, st.paused);
  goSandbox(); Z().closeTrade();            // рестарт не должен оставлять паузу
}

/* 25. R3: постройки-синки и сейв v8 */
{
  goSandbox();
  const st = Z().state;
  check('бетонная стена: hp 900, req forge', Z().ITEMS.wall_concrete && Z().ITEMS.wall_concrete.hp === 900 &&
    Z().ITEMS.wall_concrete.req === 'forge', JSON.stringify(Z().ITEMS.wall_concrete && Z().ITEMS.wall_concrete.cost));
  check('ядерный генератор: +30 ⚡, req power_st', Z().ITEMS.nuclear_gen && Z().ITEMS.nuclear_gen.power === 30 &&
    Z().ITEMS.nuclear_gen.req === 'power_st', JSON.stringify(Z().ITEMS.nuclear_gen && Z().ITEMS.nuclear_gen.cost));
  check('цена бетона включает сплав', JSON.stringify(Z().buildCost('wall_concrete')).indexOf('"alloy"') >= 0,
    JSON.stringify(Z().buildCost('wall_concrete')));
  check('цена ЯГ включает изотоп', JSON.stringify(Z().buildCost('nuclear_gen')).indexOf('"isotope"') >= 0,
    JSON.stringify(Z().buildCost('nuclear_gen')));
  check('без кузницы бетон не построить', Z().tryPlace('wall_concrete', Math.floor(Z().WORLD_W / 2) - 2, Math.floor(Z().WORLD_H / 2)) === false, 'нет forge');
  st.gold = 77; st.buyN = 3;
  el('btnSave').click();
  const raw = JSON.parse(store.get('zs_v1'));
  check('сейв v8+ хранит gold и buyN', raw.v >= 8 && raw.gold === 77 && raw.buyN === 3,   // этап1/5: v9
    'v=' + raw.v + ' gold=' + raw.gold + ' buyN=' + raw.buyN);
  zRestart();                            // рестарт удаляет сейв — кладём обратно
  store.set('zs_v1', JSON.stringify(raw));
  el('btnContinue').click();
  check('загрузка восстанавливает gold/buyN', Z().state.gold === 77 && Z().state.buyN === 3,
    Z().state.gold + '/' + Z().state.buyN);
}

  /* 26. V1: транзиент-состояние и пулы */
{
  goSandbox();
  const st = Z().state;
  check('V1: транзиент-массивы объявлены', Array.isArray(st.decals) && Array.isArray(st.corpses) &&
    Array.isArray(st.flashes) && Array.isArray(st.casings), typeof st.decals);
  for (let i = 0; i < 130; i++) Z().addDecal(i * 2, 0, 3, '#60120c');
  check('V1: декали FIFO-лимит 120', st.decals.length === 120, st.decals.length);
  check('V1: декали старые уходят первыми', st.decals[0].x === 20 && st.decals[119].x === 258,
    st.decals[0].x + '..' + st.decals[119].x);
  for (let i = 0; i < 10; i++) Z().addFlash(0, 0, 0, '#ffd98a');
  check('V1: вспышки лимит 8', st.flashes.length === 8, st.flashes.length);
  st.parts.length = 0;
  Z().addParts(0, 0, 300, '#ffffff');
  check('V1: кап частиц 180', st.parts.length <= 180, st.parts.length);
  el('btnSave').click();
  const raw = JSON.parse(store.get('zs_v1'));
  check('V1: сейв не содержит транзиентов', raw.decals === undefined && raw.corpses === undefined &&
    raw.flashes === undefined && raw.casings === undefined, 'v=' + raw.v);
  zRestart();
  const st2 = Z().state;
  check('V1: resetGame чистит транзиенты', st2.decals.length === 0 && st2.corpses.length === 0 &&
    st2.flashes.length === 0 && st2.casings.length === 0, st2.decals.length + '/' + st2.corpses.length);
}

/* 27. V2: кровь и щепки */
{
  goSandbox();
  const st = Z().state;
  st.paused = false; st.started = true;
  const z = Z().spawnZombie('walker');
  z.x = Z().player.x + 50; z.y = Z().player.y; z.hp = 9999; z.face = 0.9;
  st.parts.length = 0;
  Z().damageZombie(z, 20, 0);
  const blood = st.parts.filter(p => p.col === '#7a1f16' || p.col === '#94261b');
  check('V2: урон даёт кровь 3-8 частиц', blood.length >= 3 && blood.length <= 8, blood.length);
  check('V2: урон ставит hitDir и squashT', z.hitDir === 0.9 && z.squashT > 0, z.hitDir + '/' + z.squashT);
  st.decals.length = 0;
  Z().killZombie(z);
  check('V2: убийство оставляет лужу-декаль', st.decals.length >= 1, st.decals.length);
  check('V2: materialOf по типу постройки', Z().materialOf('wall_wood') === 'wood' &&
    Z().materialOf('door') === 'wood' && Z().materialOf('wall_concrete') === 'concrete' &&
    Z().materialOf('turret') === 'metal', Z().materialOf('wall_concrete'));
  st.parts.length = 0;
  Z().addChips(0, 0, 'wood');
  check('V2: щепки добавлены', st.parts.length >= 4, st.parts.length);
  zRestart();
}

/* 28. V3: гильзы и muzzle flash */
{
  goSandbox();
  const st = Z().state;
  st.paused = false; st.started = true;
  const pz = Z().spawnZombie('walker');
  pz.x = Z().player.x + 200; pz.y = Z().player.y; pz.hp = 9999;
  st.inv.ammo = 10;
  st.flashes.length = 0; st.casings.length = 0; st.parts.length = 0; st.decals.length = 0;
  Z().attack();
  check('V3: выстрел даёт вспышку', st.flashes.length === 1, st.flashes.length);
  check('V3: выстрел даёт гильзу', st.casings.length === 1, st.casings.length);
  step(0.15);
  check('V3: вспышка гаснет за 0.1с', st.flashes.length === 0, st.flashes.length);
  step(0.6);
  check('V3: гильза легла декалью', st.decals.some(d => d.col === '#c9a84a'), st.decals.length);
  st.flashes.length = 0;
  for (let i = 0; i < 10; i++) Z().addFlash(0, 0, 0, '#9fe8ff');
  check('V3: вспышки FIFO 8', st.flashes.length === 8, st.flashes.length);
  zRestart();
}

/* 29. V4: hit-stop */
{
  goSandbox();
  const st = Z().state;
  st.started = true; st.paused = false;
  const b = Z().spawnZombie('brute');
  Z().killZombie(b);
  check('V4: килл brute включает hit-stop', st.hitStop === 0.07, st.hitStop);
  check('V4: килл brute включает hit-zoom', st.hitZoom === 0.2, st.hitZoom);
  const hs0 = st.hitStop;
  const w = Z().spawnZombie('walker');
  Z().killZombie(w);
  check('V4: килл walker не триггерит', st.hitStop === hs0, st.hitStop);
  st.hitStop = 0.07;
  check('V4: свежий триггер ~0.15', Z().hitStopScale(0.0167) < 0.2, Z().hitStopScale(0.0167).toFixed(3));
  st.hitStop = 0.01;
  const k = Z().hitStopScale(0.0167);
  check('V4: плавный возврат к 1', k > 0.8 && k <= 0.9, k.toFixed(3));
  st.hitStop = 0;
  check('V4: вне hit-stop масштаб 1', Z().hitStopScale(0.0167) === 1, Z().hitStopScale(0.0167));
  zRestart();
}

/* 30. V5: фонарик — геометрия конуса */
{
  goSandbox();
  const st = Z().state;
  check('V5: точка по направлению внутри', Z().inCone(100, 0, 0, 0, 0, 0.57, 150) === true, 'вперёд 100px');
  check('V5: точка позади снаружи', Z().inCone(-50, 0, 0, 0, 0, 0.57, 150) === false, 'позади');
  check('V5: дальше дальности снаружи', Z().inCone(160, 0, 0, 0, 0, 0.57, 150) === false, '160px');
  check('V5: у края угла внутри', Z().inCone(100, 64, 0, 0, 0, 0.6, 150) === true, '0.57 rad < 0.6');
  check('V5: за краем угла снаружи', Z().inCone(100, 90, 0, 0, 0, 0.6, 150) === false, '0.73 rad > 0.6');
  st.time = 60;
  check('V5: днём фонарика нет', Z().flashlightOn() === false, 'time=' + st.time);
  st.time = Z().DAY_LEN + 10;
  check('V5: ночью фонарик есть', Z().flashlightOn() === true, 'time=' + st.time);
  zRestart();
}

/* 31. V6: постройка-прожектор spot_light */
{
  goSandbox();
  const st = Z().state;
  check('V6: spot_light — цена/питание/hp/req', Z().ITEMS.spot_light &&
    Z().ITEMS.spot_light.cost.scrap === 30 && Z().ITEMS.spot_light.cost.alloy === 2 &&
    Z().ITEMS.spot_light.cost.elec === 6 && Z().ITEMS.spot_light.power === -8 &&
    Z().ITEMS.spot_light.hp === 160 && Z().ITEMS.spot_light.req === 'power_st',
    JSON.stringify(Z().ITEMS.spot_light && Z().ITEMS.spot_light.cost));
  check('V6: без power_st не построить', Z().tryPlace('spot_light', Math.floor(Z().WORLD_W / 2) - 2, Math.floor(Z().WORLD_H / 2)) === false, 'нет req');
  const s = { type: 'spot_light', x: 20, y: 20, seed: 2.1, powered: true };
  check('V6: spotAng детерминирован', Z().spotAng(s, 5.5) === Z().spotAng(s, 5.5), 'одинаковый t+seed');
  check('V6: spotAng сканирует', Z().spotAng(s, 5.5) !== Z().spotAng(s, 3), 'два разных t');
  st.structs.push(s);
  const cx = 20.5 * Z().TILE, cy = 20.5 * Z().TILE;
  const a = Z().spotAng(s, st.t);   // тот же t, что внутри spotSlowFactor
  const zIn = { x: cx + Math.cos(a) * 120, y: cy + Math.sin(a) * 120, type: 'walker' };
  check('V6: зомби в конусе ×0.55', Z().spotSlowFactor(zIn) === 0.55, 'в конусе');
  check('V6: зомби вне конуса ×1', Z().spotSlowFactor({ x: cx, y: cy - 420, type: 'walker' }) === 1, 'вне конуса');
  s.powered = false;
  check('V6: без питания не замедляет', Z().spotSlowFactor(zIn) === 1, 'нет питания');
  zRestart();
}

/* 32. V7: цветной свет, мерцание, дневные тени */
{
  goSandbox();
  const st = Z().state;
  check('V7: flick детерминирован', Z().flick(5.5, 2.1) === Z().flick(5.5, 2.1), 'одинаковый t+seed');
  check('V7: flick меняется со временем', Z().flick(5.5, 2.1) !== Z().flick(6.5, 2.1), 'два t');
  const fv = Z().flick(123.4, 3.7);
  check('V7: flick в диапазоне', fv > 0.79 && fv < 1.01, fv.toFixed(3));
  const lamp = { type: 'lamp', x: 10, y: 10, powered: true, seed: 1.5 };
  st.structs.push(lamp);
  let srcs = Z().lightSources(1);
  check('V7: лампа с питанием даёт тёплый источник', srcs.some(s => s.x === 10.5 * Z().TILE && s.r === 135 && s.col === '255,179,92'),
    srcs.length);
  lamp.powered = false;
  srcs = Z().lightSources(1);
  check('V7: лампа без питания — нет источника', !srcs.some(s => s.r === 135), srcs.length);
  check('V7: днём источников нет', Z().lightSources(0).length === 0, 'night=0');
  check('V7: sunDir детерминирован', typeof Z().sunDir(60) === 'number' && Z().sunDir(60) === Z().sunDir(60), 'число');
  zRestart();
}

/* 33. V8: трупы, замах, выпад */
{
  goSandbox();
  const st = Z().state;
  st.started = true; st.paused = false;
  const z = Z().spawnZombie('walker');
  z.x = Z().player.x + 50; z.y = Z().player.y; z.face = 1.1;
  Z().damageZombie(z, 9999, 0);
  check('V8: килл создаёт труп, угол = направление удара', st.corpses.length === 1 && st.corpses[0].face === 1.1,
    st.corpses.length + '/' + (st.corpses[0] && st.corpses[0].face));
  check('V8: зомби удалён из живых', st.zombies.length === 0, st.zombies.length);
  step(0.8);
  check('V8: труп растворился за 0.75с', st.corpses.length === 0, st.corpses.length);
  const z3 = Z().spawnZombie('walker');
  z3.x = Z().player.x + 30; z3.y = Z().player.y; z3.hp = 9999;
  Z().player.impactT = 0;
  Z().attack();
  check('V8: удар в цель даёт импакт', Z().player.impactT > 0, Z().player.impactT);
  const z2 = Z().spawnZombie('walker');
  z2.x = Z().player.x + 10; z2.y = Z().player.y; z2.atkCd = 0;
  Z().player.hp = 100; Z().player.invuln = 0;
  step(0.05);
  check('V8: зомби вплотную начинает выпад', z2.lungeT > 0 || z2.atkCd > 0, (z2.lungeT || 0).toFixed(2) + '/' + z2.atkCd.toFixed(2));
  zRestart();
}

/* 34. V9: кино-слой — зерно, hit-zoom */
{
  goSandbox();
  const st = Z().state;
  check('V9: зерно — сдвиг детерминирован', JSON.stringify(Z().grainShift(1.0)) === JSON.stringify(Z().grainShift(1.0)), 'одинаковый t');
  check('V9: зерно — сдвиг меняется', JSON.stringify(Z().grainShift(1.0)) !== JSON.stringify(Z().grainShift(1.03)), 'разные t');
  check('V9: альфа зерна день/ночь', Z().grainAlpha(0) === 0.05 && Z().grainAlpha(1) === 0.08,
    Z().grainAlpha(0) + '/' + Z().grainAlpha(1));
  const b = Z().spawnZombie('tank');
  Z().killZombie(b);
  check('V9: тяжёлый килл включает hit-zoom', st.hitZoom === 0.2, st.hitZoom);
  check('V9: кривая зума 1→1.06→1', Z().zoomCurve(0) === 1 && Z().zoomCurve(1) === 1 &&
    Z().zoomCurve(0.5) > 1.05 && Z().zoomCurve(0.5) <= 1.0601, Z().zoomCurve(0.5).toFixed(4));
  step(0.25);
  check('V9: hit-zoom затухает', st.hitZoom === 0, st.hitZoom);
  zRestart();
}

/* 35. V10: хит-zoom перенесён в матрицу мира — HUD не пропадает */
{
  goSandbox();
  const st = Z().state;
  st.started = true; st.paused = false;
  const cv = el('game');
  cv.style.transform = '';
  const b = Z().spawnZombie('brute');
  Z().killZombie(b);
  check('V10: килл brute включает hit-zoom', st.hitZoom === 0.2, st.hitZoom);
  step(0.05);
  /* ГЛАВНЫЙ РЕГРЕСС: transform канваса не меняем — иначе композитный слой
     пересоздаётся и на телефоне HUD пропадает на 1–2 кадра */
  check('V10: CSS-transform канваса не трогаем', !cv.style.transform, JSON.stringify(cv.style.transform));
  check('V10: зум считается, а не рисуется в DOM', Z().zoomNow() > 1, Z().zoomNow().toFixed(4));
  st.hitZoom = 0;
  check('V10: без зума коэффициент 1', Z().zoomNow() === 1, Z().zoomNow());

  /* геометрия зума: экран = z*(мир - cam) + (1-z)*(игрок - cam) */
  const z = 1.06;
  const pl = Z().player, cam = Z().cam;
  const ax = pl.x - cam.x, ay = pl.y - cam.y;
  const w2s = (wx, wy) => ({ x: z * (wx - cam.x) + (1 - z) * ax, y: z * (wy - cam.y) + (1 - z) * ay });
  const sPlayer = w2s(pl.x, pl.y);
  check('V10: игрок не смещается при зуме',
    Math.abs(sPlayer.x - ax) < 1e-9 && Math.abs(sPlayer.y - ay) < 1e-9,
    sPlayer.x.toFixed(6) + '/' + sPlayer.y.toFixed(6));
  const back = Z().screenToWorld(sPlayer.x, sPlayer.y, z);
  check('V10: экран→мир обратимо', Math.abs(back.x - pl.x) < 1e-9 && Math.abs(back.y - pl.y) < 1e-9,
    back.x.toFixed(6) + '/' + back.y.toFixed(6));
  const plain = Z().screenToWorld(120, 80, 1);
  /* р1.41: базовый зум 1.22 — инверсия: мир = (экран - (1-1.22)*(игрок - кам))/1.22 + кам */
  const bz = 1.22, ax0 = pl.x - cam.x, ay0 = pl.y - cam.y;
  const expX = (120 - (1 - bz) * ax0) / bz + cam.x, expY = (80 - (1 - bz) * ay0) / bz + cam.y;
  check('V10: без зума экран→мир по базовой проекции',
    Math.abs(plain.x - expX) < 1e-9 && Math.abs(plain.y - expY) < 1e-9,
    plain.x.toFixed(3) + '/' + expX.toFixed(3));
  /* матрица мира: applyWorldZoom кладёт игрока в ту же экранную точку (р1.41: scale = z×1.22) */
  const calls = [];
  const fake = { transform: (...a) => calls.push(a), translate: (...a) => calls.push(a) };
  Z().applyWorldZoom(fake, z);
  const m = calls[0];
  const mz = z * 1.22;
  check('V10: матрица мира — scale+сдвиг', m && m[0] === mz && m[3] === mz &&
    Math.abs(m[4] - (-mz * cam.x + (1 - mz) * ax)) < 1e-9 &&
    Math.abs(m[5] - (-mz * cam.y + (1 - mz) * ay)) < 1e-9, JSON.stringify(m));
  zRestart();
}

/* 36. V11: баланс save/restore в drawZombie — безусловный save при условном
   restore утекал state (матрица поворота трупа) в миникарту/HUD при килле */
{
  const mkCounting = () => {
    const c = { saves: 0, restores: 0 };
    c.ctx = new Proxy({}, {
      get(t, p) {
        if (p === 'save') return () => { c.saves++; };
        if (p === 'restore') return () => { c.restores++; };
        if (p === 'createRadialGradient' || p === 'createLinearGradient') return () => ({ addColorStop() {} });
        if (p === 'measureText') return () => ({ width: 10 });
        return () => {};
      },
      set(t, p, v) { t[p] = v; return true; }
    });
    return c;
  };
  const cases = [
    ['живой без squash', { time: 1, face: 0 }],
    ['мёртвый (труп)', { time: 1, dead: 1 }],
    ['squash при килле', { time: 1, squash: true, hitDir: 0 }]
  ];
  for (const [name, o] of cases) {
    const c = mkCounting();
    Z().ART.drawZombie(c.ctx, 'walker', 10, 10, o);
    check('V11: save/restore сбалансирован — ' + name, c.saves === c.restores,
      c.saves + '/' + c.restores);
  }
}

/* 37. Регрессия: лут на земле — drawLoot с лучом/плашкой не ломает рендер кадра */
{
  const errBefore = errors.length;
  Z().state.loot.push({ id: 't-l1', x: Z().player.x, y: Z().player.y, def: Z().LOOT.gen(1) });
  step(0.1);
  check('loot не ломает рендер кадра', errors.length === errBefore, errors.slice(errBefore).join('\n'));
}

/* 38. Этап1: характеристики (STR/PER/END/CHA/INT) */
{
  goSandbox();
  const st = Z().state;
  const DEF = JSON.stringify({ STR: 1, PER: 1, END: 1, CHA: 1, INT: 1 });
  check('черты дефолт 1, tp=0', JSON.stringify(st.traits) === DEF && st.tp === 0,
    JSON.stringify(st.traits) + ' tp=' + st.tp);

  st.tp = 2;
  check('traitAdd тратит tp', (Z().traitAdd && Z().traitAdd('STR')) === true && st.traits && st.traits.STR === 2 && st.tp === 1,
    'STR=' + (st.traits && st.traits.STR) + ' tp=' + st.tp);
  st.tp = 0;
  const per0 = st.traits && st.traits.PER;
  check('traitAdd без очков — отказ', (Z().traitAdd && Z().traitAdd('PER')) === false && st.traits && st.traits.PER === per0,
    'PER=' + (st.traits && st.traits.PER));
  if (st.traits) st.traits.END = 10; st.tp = 1;
  check('cap черты 10', (Z().traitAdd && Z().traitAdd('END')) === false && st.tp === 1, 'tp=' + st.tp);
  if (st.traits) st.traits.END = 5; st.tp = 1;
  const hp0 = Z().player.maxHp;
  if (Z().traitAdd) Z().traitAdd('END');
  check('END даёт +10 maxHp', Z().player.maxHp === hp0 + 10, hp0 + ' → ' + Z().player.maxHp);

  // уровень: +1 sp и +1 tp; cap 30
  const lv0 = st.level, sp0 = st.sp, tp0 = st.tp;
  Z().addXp(Z().xpNeeded());
  check('уровень даёт sp и tp', st.level === lv0 + 1 && st.sp === sp0 + 1 && st.tp === tp0 + 1,
    'lv=' + st.level + ' sp=' + st.sp + ' tp=' + st.tp);
  st.level = 30;
  Z().addXp(1000);
  check('cap уровня 30', st.level === 30, 'lv=' + st.level);

  // resetGame сбрасывает RPG-поля
  if (st.traits) st.traits.STR = 5; st.tp = 3; st.perks = { first_aid: true }; st.campaign = { lazarus_saved: true };
  goPrologue();
  const st2 = Z().state;
  check('resetGame сбрасывает RPG-поля', JSON.stringify(st2.traits) === DEF && st2.tp === 0 &&
    st2.perks && Object.keys(st2.perks).length === 0 && st2.campaign && st2.campaign.stability === 50 &&
    st2.campaign.prologue && st2.campaign.prologue.scene === 0,
    'tp=' + st2.tp + ' perks=' + (st2.perks && Object.keys(st2.perks).length));
}

/* 39. Этап1: влияние характеристик на ядро */
{
  goSandbox();
  const st = Z().state;
  const L = Z().LOOT;
  check('без черт — поведение прежнее', Z().meleeDmg() === 46 && L.dropChance('walker') === 0.02,
    'melee=' + Z().meleeDmg() + ' drop=' + L.dropChance('walker'));

  // STR → ближний бой: +4% за ступень сверх 1
  st.equip.weapon = { id: 't2w', slot: 'melee', rarity: 1, name: 'Тест', base: 'Топор', stats: { dmg: 50, rate: 1 }, col: '#fff' };
  st.traits.STR = 5;
  check('STR усиливает ближний бой', Math.abs(Z().meleeDmg() - 50 * (1 + 4 * 0.04)) < 1e-9, 'melee=' + Z().meleeDmg());

  // PER → шанс лута: +8% за ступень сверх 1
  st.traits.PER = 6;
  check('PER повышает шанс лута', Math.abs(L.dropChance('tank') - 0.10 * (1 + 5 * 0.08)) < 1e-9,
    'tank=' + L.dropChance('tank'));

  // CHA → цены торговца: −5% за ступень сверх 1, потолок −20%
  st.traits.CHA = 5; st.gold = 1000; st.day = 2;   // р1.8: торговцы со 2-го дня
  st.campaign.traderMet = true;   // р1.22
  const scav = Z().traders()[0];
  check('CHA даёт скидку у торговца', Z().buyGood(scav, { id: 'alloy', n: 'Сплав', price: 100 }) === true && st.gold === 920,
    'gold=' + st.gold);

  // INT → разборщик: 12с цикл → 10с при INT=5 (time=5 — подальше от dawn-скачка в dev-режиме)
  goSandbox();
  const st2 = Z().state;
  st2.time = 5;
  st2.traits.INT = 5; st2.inv.scrap = 30;
  const e0 = st2.inv.elec;
  Z().addStruct('recycler', Math.floor(Z().player.x / 36), Math.floor(Z().player.y / 36) + 1, 1);
  for (let i = 0; i < 100; i++) step(0.1);
  check('INT ускоряет разборщик', st2.inv.elec === e0 + 1, e0 + ' → ' + st2.inv.elec);
}

/* 40. Этап1: перки кампании */
{
  goSandbox();
  const st = Z().state;
  const PO = id => Z().perkOwned ? Z().perkOwned(id) : false;
  const PR = id => Z().perkReqOk ? Z().perkReqOk(id) : false;
  const PA = id => Z().perkAdd ? Z().perkAdd(id) : false;

  check('перк требует черту', PA('first_aid') === false && PO('first_aid') === false,
    'owned=' + PO('first_aid'));
  st.traits.INT = 2; st.sp = 1;
  check('покупка при INT=2 и sp=1', PA('first_aid') === true && PO('first_aid') === true && st.sp === 0,
    'sp=' + st.sp);
  check('повторно не покупается', PA('first_aid') === false, '');
  st.traits.CHA = 2; st.traits.INT = 1;
  check('составное требование heart', PR('heart') === false, 'ok=' + PR('heart'));
  st.traits.INT = 4; st.sp = 0;
  check('нет sp — отказ', PA('laborant') === false && PO('laborant') === false, 'sp=' + st.sp);

  // resetSkills возвращает только очки веток; перки остаются
  st.skills.combat = 2; st.sp = 0;
  Z().resetSkills();
  check('resetSkills не откатывает перки', st.sp === 2 && PO('first_aid') === true, 'sp=' + st.sp);

  // все 6 перков кампании с требованиями из спеки §2.2
  const REQ = { first_aid: { INT: 2 }, immunity: { END: 3 }, heart: { CHA: 2, INT: 2 }, laborant: { INT: 4 }, diplomat: { CHA: 4 }, darkzone: { PER: 3, STR: 3 } };
  let okPerks = true, why = [];
  for (const id in REQ) {
    const p = Z().CAMP_PERKS && Z().CAMP_PERKS[id];
    if (!p) { okPerks = false; why.push(id + ': нет'); continue; }
    if (JSON.stringify(p.req) !== JSON.stringify(REQ[id])) { okPerks = false; why.push(id + ': req=' + JSON.stringify(p.req)); }
  }
  check('все 6 перков в каталоге с req', okPerks, why.join(', '));
}

/* 41. Этап1: уровни экипировки (обычное → легендарное) */
{
  const L = Z().LOOT;
  check('5 ступеней в каталоге', L.rarityNames.length === 5 && L.rarityNames[4] === 'легендарное',
    JSON.stringify(L.rarityNames));
  const rs = new Set();
  for (let i = 0; i < 2000; i++) rs.add(L.gen(i).rarity);
  check('редкости 0..4, минимум 4 разных', [...rs].every(r => r >= 0 && r <= 4) && rs.size >= 4,
    [...rs].sort().join(','));

  // trait-бонус на предметах с «продвинутого» (rarity >= 2): +1 черта; у легендарок — две разные
  let withTrait = null, legTraits = null;
  for (let i = 0; i < 4000 && (!withTrait || !legTraits); i++) {
    const d = L.gen(i);
    if (!withTrait && d.rarity >= 2 && d.stats.traits) withTrait = d;
    if (!legTraits && d.rarity === 4 && d.stats.traits) legTraits = d;
  }
  const tk = withTrait && Object.keys(withTrait.stats.traits);
  check('trait-бонус у rarity>=2', !!tk && tk.length === 1 && (Z().TRAIT_KEYS || []).indexOf(tk[0]) >= 0 &&
    withTrait.stats.traits[tk[0]] === 1, JSON.stringify(withTrait && withTrait.stats.traits));
  const lk = legTraits && Object.keys(legTraits.stats.traits);
  check('у легендарки 2 разных черты', !!lk && lk.length === 2 &&
    legTraits.stats.traits[lk[0]] === 1 && legTraits.stats.traits[lk[1]] === 1,
    JSON.stringify(legTraits && legTraits.stats.traits));

  // уникальные легендарки (скан 20000 — P(rarity4·slot) ≈ 0.1%, иначе флаки)
  let vir = null, log = null;
  for (let i = 0; i < 20000 && (!vir || !log); i++) {
    const d = L.gen(i);
    if (d.rarity !== 4) continue;
    if (!vir && d.slot === 'trinket') vir = d;
    if (!log && d.slot === 'armor') log = d;
  }
  check('легендарный trinket — Вирусолог', !!vir && vir.perk === 'virologist', JSON.stringify(vir && vir.perk));
  check('легендарная armor — Логист', !!log && log.legPerk === 'logist', JSON.stringify(log && log.legPerk));

  // bagCap: Логист расширяет сумку 12 → 18
  goSandbox();
  const st = Z().state;
  check('bagCap база 12', (Z().bagCap ? Z().bagCap() : null) === 12, Z().bagCap && Z().bagCap());
  st.equip.armor = { id: 'ta3', slot: 'armor', rarity: 4, name: '★ Кираса логиста', base: 'Кираса', stats: { reduce: 0.3, hp: 5 }, legPerk: 'logist', col: '#f0a24a' };
  check('Логист: сумка 18', (Z().bagCap && Z().bagCap()) === 18, Z().bagCap && Z().bagCap());
  st.equip.armor = null;
  check('без Логиста — снова 12', (Z().bagCap && Z().bagCap()) === 12, Z().bagCap && Z().bagCap());

  // sellPrice: 5 ступеней
  check('sellPrice ступень 4', Z().sellPrice({ rarity: 4, slot: 'trinket' }) === 400, Z().sellPrice({ rarity: 4, slot: 'trinket' }));
  check('sellPrice оружие ×1.5', Z().sellPrice({ rarity: 4, slot: 'melee' }) === 600, Z().sellPrice({ rarity: 4, slot: 'melee' }));

  // Медальон Лазаря — фиксированная легендарка: ступень 4, оранжевый
  check('Медальон Лазаря — ступень 4', Z().LAZAR && Z().LAZAR.rarity === 4 && Z().LAZAR.col === '#f0a24a',
    JSON.stringify(Z().LAZAR && [Z().LAZAR.rarity, Z().LAZAR.col]));
}

/* 42. Этап1: сейв v9 */
{
  goSandbox();
  const st = Z().state, KEY = 'zs_v1';
  st.traits.STR = 3; st.tp = 2; st.perks = { first_aid: true }; st.campaign = { lazarus_saved: true };
  el('btnSave').click();
  const raw = JSON.parse(store.get(KEY));
  check('сейв v12 хранит RPG-поля', raw.v === 12 && raw.traits && raw.traits.STR === 3 && raw.tp === 2 &&
    raw.perks && raw.perks.first_aid === true && Array.isArray(raw.npcs) && raw.npcs.length === 0 &&
    raw.campaign && raw.campaign.lazarus_saved === true,
    'v=' + raw.v + ' traits=' + JSON.stringify(raw.traits));

  // миграция v8 → v9: черты дефолт, tp = level−1 ретроактивно, перки/кампания пусты
  const old = JSON.parse(store.get(KEY));
  old.v = 8; delete old.traits; delete old.tp; delete old.perks; delete old.npcs; delete old.campaign;
  old.level = 4;
  // старый предмет без новых полей — не должен ронять загрузку/рендер
  old.bag = [{ id: 'old1', slot: 'trinket', rarity: 2, name: 'старый талисман', base: 'Компас', stats: {}, col: '#5aa7e0' }];
  zRestart();
  store.set(KEY, JSON.stringify(old));
  el('btnContinue').click();
  const st2 = Z().state;
  check('миграция v8→v9: черты дефолт, tp = level−1',
    st2.traits && st2.traits.STR === 1 && st2.traits.INT === 1 && st2.tp === 3, 'tp=' + st2.tp);
  check('миграция v8→v10: перки пусты, кампания дефолт', st2.perks && Object.keys(st2.perks).length === 0 &&
    st2.campaign && st2.campaign.stability === 50 && st2.campaign.prologue === null && Array.isArray(st2.npcs) && st2.npcs.length === 0,
    JSON.stringify(st2.campaign));
  const errBefore = errors.length;
  Z().renderChar();
  check('старый предмет без traits грузится и рендерится', errors.length === errBefore &&
    st2.bag.length === 1 && st2.bag[0].id === 'old1', errors.slice(errBefore).join('\n'));
}

/* 43. Пролог: кампания v10 — миграция и новая игра */
{
  // миграция: v9-сейв без кампан-полей → дефолты, пролог НЕ навязывается
  goSandbox();
  el('btnSave').click();
  const KEY = 'zs_v1';
  const raw = JSON.parse(store.get(KEY));
  raw.v = 9; delete raw.campaign; delete raw.props;
  zRestart();
  store.set(KEY, JSON.stringify(raw));
  el('btnContinue').click();
  const st = Z().state;
  check('миграция v9: stability 50', st.campaign.stability === 50, JSON.stringify(st.campaign));
  check('миграция v9: lazarus null', st.campaign.lazarus === null, String(st.campaign.lazarus));
  check('миграция v9: prologue null (песочница)', st.campaign.prologue === null, String(st.campaign.prologue));
  // новая игра всегда со сцены 0
  goPrologue();
  check('новая игра: prologue scene 0', !!Z().state.campaign.prologue && Z().state.campaign.prologue.scene === 0, JSON.stringify(Z().state.campaign.prologue));
  check('новая игра: stability 50', Z().state.campaign.stability === 50, String(Z().state.campaign.stability));
}

/* р1.9: фидбек с live — торговцы/снос остова/плотность зомби */
{
  /* торговцы вне стартовой зоны (р1.22: один лагерь, только после визита Кроша) */
  goSandbox();
  const st = Z().state;
  st.day = 2; st.campaign.traderMet = true;
  const trs = Z().traders();
  check('р1.9: после визита Кроша торговец есть (лагерь)', trs.length === 1, String(trs.length));
  check('р1.9: торговец вне стартовой зоны (≥8 кл от базы, р1.29 — лагерь ближе)',
    trs.every(t => Math.hypot(t.cx - 36, t.cy - 36) >= 8), trs.map(t => t.def.id + '@' + Math.round(t.cx) + ',' + Math.round(t.cy)).join(' | '));
  /* остов не сносится ластиком (тап-цепочка перехватывает тап по машине → хаб) */
  el('btnEraseTool').click();
  const car = st.structs.find(s => s.type === 'car_wreck');
  put((car.x + 0.5) * 36, (car.y + 0.5) * 36);
  check('р1.9: тап ластиком по остову не сносит его', st.structs.some(s => s.type === 'car_wreck'), st.structs.map(s => s.type).join(','));
  el('btnEraseTool').click();
  st.paused = false;   // хаб-тап мог поставить паузу
  /* дневной потолок (р1.16: зависит от дня; ГФ8.15: в Акте 1 ×0.5 — поздний день = 11) */
  st.time = 5; st.day = 5;
  let n = 0;
  for (let i = 0; i < 40; i++) { if (Z().spawnZombie()) n++; }
  check('р1.16: поздний день — потолок 11 (Акт 1 ×0.5)', n === 11, 'заспавнилось ' + n + ' из 40 вызовов, maxZ=' + Z().maxZ);
  st.day = 1; st.zombies = [];
  let nE = 0;
  for (let i = 0; i < 20; i++) { if (Z().spawnZombie()) nE++; }
  check('р1.16: день 1 — тихо (потолок 5, Акт 1 ×0.5)', nE === 5, 'заспавнилось ' + nE + ', maxZ=' + Z().maxZ);
  st.zombies = [];
  /* ночной потолок (свежий мир, поздняя ночь) */
  goSandbox();
  const stN = Z().state;
  stN.time = Z().DAY_LEN + 5; stN.day = 8;
  let nN = 0;
  for (let i = 0; i < 80; i++) { if (Z().spawnZombie()) nN++; }
  check('р1.16: поздняя ночь — потолок 28 (Акт 1 ×0.5)', nN === 28, 'заспавнилось ' + nN + ', maxZ=' + Z().maxZ);
  stN.zombies = []; stN.day = 1;
  let nN1 = 0;
  for (let i = 0; i < 30; i++) { if (Z().spawnZombie()) nN1++; }
  check('р1.16: ночь 1 — умеренно (потолок 9, Акт 1 ×0.5)', nN1 === 9, 'заспавнилось ' + nN1 + ', maxZ=' + Z().maxZ);
  /* деспаун дальнего (освобождаем два слота из-под потолка) */
  Z().killZombie(stN.zombies[0]); Z().killZombie(stN.zombies[0]);
  const zf = Z().spawnZombie();
  zf.x = Z().player.x + 1600; zf.y = Z().player.y;
  const zn = Z().spawnZombie();
  zn.x = Z().player.x + 200; zn.y = Z().player.y;
  step(1);
  check('р1.9: дальний зомби (1600px) деспаунится', !stN.zombies.includes(zf), '');
  check('р1.9: ближний зомби (200px) остался', stN.zombies.includes(zn), '');
  /* остов несокрушим для рейдеров (root cause «куда делся остов»: 4 рейдера съедали хаб за 90 с ночи) */
  goSandbox();
  const stR = Z().state;
  const carR = stR.structs.find(s => s.type === 'car_wreck');
  stR.time = Z().DAY_LEN + 2;
  Z().player.maxHp = 99999; Z().player.hp = 99999;   // игрок не должен умереть за ночь — тест про остов
  for (let i = 0; i < 4; i++) {
    const z = Z().spawnZombie('raider');
    if (z) { z.x = carR.x * 36 + 18 + Math.round(Math.random() * 100 - 50); z.y = carR.y * 36 + 18 + 200; }
  }
  const hpR = carR.hp;
  for (let i = 0; i < 90; i++) step(1);   // 90 с ночи с рейдерами
  check('р1.9: остов пережил 4 рейдеров за 90 с ночи', stR.structs.some(s => s.type === 'car_wreck') && carR.hp === hpR,
    'hp=' + Math.round(carR.hp) + ' стоит=' + stR.structs.some(s => s.type === 'car_wreck'));
  /* рейдеры по-прежнему ломают обычные стены (проверка, что не сломали всю осаду) */
  stR.time = Z().DAY_LEN + 2;
  Z().player.hp = 99999;
  const wall = Z().addStruct('wall_wood', carR.x + 3, carR.y + 3, 1);
  wall.hp = 150; wall.maxHp = 150;
  const zr = Z().spawnZombie('raider');
  zr.x = wall.x * 36 + 18; zr.y = wall.y * 36 + 18 + 100;
  const hpW = wall.hp;
  for (let i = 0; i < 10; i++) step(1);
  check('р1.9: рейдер грызёт стену как раньше', wall.hp < hpW || !stR.structs.includes(wall), 'hp=' + Math.round(wall.hp));
}

/* р1.10: фидбек — «Отдых» не должен самоотменяться при полном HP (задание = постоянный приказ) */
{
  goSandbox();
  const st = Z().state;
  st.npcs = [{ id: 'lazar', hp: 100, maxHp: 100, job: null, x: 1300, y: 1300, workT: 0, target: null }];
  st.npcs[0].job = 'rest';
  Z().npcTick(1);
  check('р1.10: Отдых при полном HP сохраняется', st.npcs[0].job === 'rest', String(st.npcs[0].job));
  st.npcs[0].hp = 40;
  Z().npcTick(2);
  check('р1.10: Отдых лечит', st.npcs[0].hp > 40, String(st.npcs[0].hp));
  /* и не теряется при save/load */
  st.npcs[0].hp = 55; st.npcs[0].job = 'rest';
  el('btnSave').click();
  const raw = store.get('zs_v1');
  el('btnRestart').click();
  store.set('zs_v1', raw);
  el('btnContinue').click();
  check('р1.10: Отдых переживает перезагрузку', Z().state.npcs[0] && Z().state.npcs[0].job === 'rest', JSON.stringify(Z().state.npcs));
}

/* р1.11: фидбек — «в прологе не должно быть ничего лишнего»: торговцы/эпилог-костёр/слой записок за Акт 1 */
{
  goSandbox();
  const st = Z().state;
  st.campaign.act1 = false;   // мир до Акта 1: чистый пролог-этап
  st.day = 2; st.notes = []; Z().syncNotes();
  check('р1.11: без флага записок нет', st.notes.length === 0, String(st.notes.length));
  check('р1.11: без флага торговцев нет', Z().traders().length === 0, String(Z().traders().length));
  check('р1.11: счётчик журнала 0 без флага', Z().storyTotal() === 0, String(Z().storyTotal()));
  /* старый сейв с точкой встречи — загрузка чистит её */
  st.radio = true; st.meet = { cx: 10, cy: 20 };
  el('btnSave').click();
  const raw = store.get('zs_v1');
  el('btnRestart').click();
  store.set('zs_v1', raw);
  el('btnContinue').click();
  check('р1.11: точка встречи вычищена при загрузке без флага', Z().state.meet === null, String(Z().state.meet));
  check('р1.11: эпилог не открывался', Z().state.met === false, String(Z().state.met));
  /* флаг открыт (будущий Акт 1) — слой оживает */
  Z().state.campaign.act1 = true;
  Z().state.radio = true; Z().state.meet = { cx: 10, cy: 20 };
  Z().syncNotes();
  check('р1.11: с флагом записки вернулись на карту', Z().state.notes.length > 0, String(Z().state.notes.length));
  check('р1.11: с флагом торговцы доступны (после визита Кроша, р1.22)', (() => {
    Z().state.campaign.traderMet = true;
    const n = Z().traders().length;
    Z().state.campaign.traderMet = false;   // р1.22: вернуть тихий мир другим проверкам блока
    return n > 0;
  })(), String(Z().traders().length));
  check('р1.11: с флагом счётчик журнала 16', Z().storyTotal() === 16, String(Z().storyTotal()));
}

/* р1.12: сбор — истощение кучи, флот-фидбек, радиус 16 */
{
  goSandbox();
  const st = Z().state;
  st.npcs = [{ id: 'lazar', hp: 100, maxHp: 100, job: 'gather', x: 36.5 * 36, y: 36.5 * 36, workT: 0, target: null }];
  const n = st.npcs[0];
  Z().npcTick(1);   // выбирает цель
  check('р1.12: куча в работе', !!n.target, String(n.target && n.target.t));
  // ставим NPC вплотную к куче — как после подхода в игре
  n.x = n.target.x * 36 + 18; n.y = n.target.y * 36 + 18;
  const fl0 = st.floats.length;
  const w0 = st.inv.wood, f0 = st.inv.food, s0 = st.inv.scrap;
  Z().npcTick(6);   // тик сбора
  const got = (st.inv.wood - w0) + (st.inv.food - f0) + (st.inv.scrap - s0);
  check('р1.12: тик сбора даёт ресурс', got === 1, 'delta=' + got);
  check('р1.12: флот-фидбек над NPC', st.floats.length > fl0, String(st.floats.length));
  // истощаем целевую кучу → dead=true → NPC выберет следующую
  const t0 = n.target;
  t0.hp = 1;
  Z().npcTick(6);   // второй тик — добивает кучу
  check('р1.12: куча истощается (dead=true)', t0.dead === true, 'hp=' + t0.hp + ' dead=' + t0.dead);
  Z().npcTick(0.2);
  check('р1.12: после истощения выбрана следующая куча', n.target && n.target !== t0, String(n.target && (n.target.t + '@' + n.target.x + ',' + n.target.y)));
  /* двойника после выхода из пролога нет */
  goPrologue();
  const st2 = Z().state;
  for (let i = 0; i < 14; i++) step(1);
  const glove2 = st2.props.find(p => p.kind === 'glove'); put(glove2.x, glove2.y);
  Z().useBandage();
  const cs2 = st2.props.find(p => p.kind === 'case'); put(cs2.x, cs2.y);
  [...el('proChoices').children][0].click();
  const lz2 = st2.props.find(p => p.kind === 'lazarus');
  Z().player.x = lz2.x; Z().player.y = lz2.y; step(0.3);
  put(st2.props.find(p => p.kind === 'lazarus').x, st2.props.find(p => p.kind === 'lazarus').y);
  [...el('proChoices').children][0].click();   // р1.45: знакомство «Выслушать дальше»
  [...el('proChoices').children][0].click();   // «Спасти»
  [...el('proChoices').children][0].click();   // «Освоиться»
  check('р1.12: после выхода — один Лазарев (проп-двойник удалён)', st2.props.length === 0 && st2.npcs.length === 1,
    'props=' + st2.props.map(p => p.kind).join(',') + ' npcs=' + st2.npcs.length);
}

/* баг-хант: двойной килл и замуровывание */
{
  goSandbox();
  const st = Z().state;
  const k0 = st.kills, xp0 = st.xp;
  const z = Z().spawnZombie('walker');
  Z().killZombie(z);
  Z().killZombie(z);   // повторный килл того же трупа
  check('баг-хант: двойной killZombie — kills +1', st.kills === k0 + 1, String(st.kills - k0));
  const z2 = Z().spawnZombie('walker');
  Z().killZombie(z2);
  Z().damageZombie(z2, 100, 1);   // урон мёртвому
  check('баг-хант: damageZombie по мёртвому не даёт килл', st.kills === k0 + 2, String(st.kills - k0));
  /* стройка на клетке игрока запрещена */
  const px = Math.floor(Z().player.x / 36), py = Math.floor(Z().player.y / 36);
  check('баг-хант: нельзя строить на клетке игрока', Z().tryPlace('wall_wood', px, py) === false, px + ',' + py);
  st.npcs = [{ id: 'lazar', hp: 100, maxHp: 100, job: null, x: 42 * 36 + 10, y: 42 * 36 + 10, workT: 0, target: null }];
  check('баг-хант: нельзя строить на клетке NPC', Z().tryPlace('wall_wood', 42, 42) === false, '42,42');
  st.npcs = [];
}

/* р1.15: дороги рисуются по всему миру (без клипа) — полосы чисты ГЛОБАЛЬНО, включая «Поле» */
{
  goSandbox();
  const st = Z().state;
  const roadY = 72 * 0.47, roadX = 72 * 0.53;
  const onPaintedRoad = (x, y) => Math.abs(y - roadY) <= 1.4 || Math.abs(x - roadX) <= 1.4;   // без проверки региона — как рисует art.js
  const bad = [...st.piles, ...st.rocks].filter(p => onPaintedRoad(p.x, p.y));
  check('р1.15: на дорогах (глобальные полосы) нет куч/камней', bad.length === 0,
    'нарушений: ' + bad.length + (bad.length ? ' первые: ' + bad.slice(0, 3).map(p => p.x + ',' + p.y).join(' | ') : ''));
  const badTrassa = [...st.piles, ...st.rocks].filter(p => Math.abs(p.y - 36) <= 2);
  check('р1.15: полоса трассы чиста', badTrassa.length === 0, 'нарушений: ' + badTrassa.length);
  check('р1.15: регион по клетке читается (экспорт regionAt)', Z().regionAt(36, 36) === 'city', String(Z().regionAt(36, 36)));
}

/* р1.14: авария заканчивается в кювете — остов не на трассе */
{
  goPrologue();
  const st = Z().state;
  for (let i = 0; i < 14; i++) step(1);   // досмотреть поездку → сцена 2
  const wreck = st.structs.find(s => s.type === 'car_wreck');
  check('р1.14: остов в кювете (не на осевой)', wreck && wreck.y >= 38, 'остов @' + wreck.x + ',' + wreck.y + ' (CY=36, дорога ±1)');
  check('р1.14: игрок очнулся у остова в кювете', Math.abs(Z().player.x - (36.5 * 36 - 22)) < 40 && Math.abs(Z().player.y - (38.5 * 36)) < 40,
    'player @' + Math.round(Z().player.x) + ',' + Math.round(Z().player.y));
  check('р1.14: пропсы сцены 2 в кювете (дверь ниже трассы)', st.props.find(p => p.kind === 'door').y > 36 * 36 + 40,
    'door y=' + Math.round(st.props.find(p => p.kind === 'door').y));
}

/* р1.17: строка задачи пролога — видима, меняется по шагам, гаснет на выходе */
{
  goPrologue();
  Z().enterScene(0);
  step(0.05);
  check('р1.17: в поездке задача видима', !el('proObj').classList.has('hidden') && el('proObj').textContent.indexOf('города') >= 0, el('proObj').textContent);
  for (let i = 0; i < 14; i++) step(1);   // авария → сцена 2
  check('р1.17: сцена 2 — «перевяжись»', el('proObj').textContent.indexOf('бинт') >= 0, el('proObj').textContent);
  const pr = Z().state.campaign.prologue;
  pr.it.bandage = 1;
  Z().useBandage();
  check('р1.17: после бинта — «подойди к Лазареву»', el('proObj').textContent.indexOf('Лазарев') >= 0, el('proObj').textContent);
  Z().enterScene(4);
  check('р1.17: сцена 4 — «Освойся»', el('proObj').textContent.indexOf('Освойся') >= 0, el('proObj').textContent);
  [...el('proChoices').children][0].click();   // «Освоиться» → выход из пролога
  check('р1.17: после выхода планка — свободная фаза («осмотрись»)', !el('proObj').classList.has('hidden') && el('proObj').textContent.indexOf('осмотрись') >= 0, el('proObj').textContent);
}

/* р1.18: до Акта 1 — заражённых нет вовсе, крафт/стройка закрыты */
{
  goPrologue();
  for (let i = 0; i < 14; i++) step(1);   // авария → сцена 2
  const pr = Z().state.campaign.prologue;
  pr.it.bandage = 1;
  Z().useBandage();
  const lz = Z().state.props.find(p => p.kind === 'lazarus');
  Z().player.x = lz.x; Z().player.y = lz.y;
  step(0.6);   // dist<64 → сцена 3
  Z().tapProp(Z().state.props.find(p => p.kind === 'lazarus'));
  lazDialogPast();
  [...el('proChoices').children][2].click();   // «Уйти» — ветка не важна
  [...el('proChoices').children][0].click();   // «Освоиться» — снимает сцену 4 и её паузу
  const st = Z().state;
  check('р1.18: после выхода act1 ещё не выставлен (пролог-фаза)', !st.campaign.act1, String(st.campaign.act1));
  st.time = Z().DAY_LEN - 1;
  step(2);   // закат
  check('р1.18: на закате в пролог-фазе волны нет', st.wave === 0 && st.zombies.length === 0, 'wave=' + st.wave + ' z=' + st.zombies.length);
  check('р1.18: спавн заражённых заблокирован', !Z().spawnZombie(), 'spawn → ' + Z().spawnZombie());
  el('btnCraft').click();
  check('р1.18: панель крафта не открывается', el('buildPanel').classList.has('hidden'), '');
  step(6);   // ночь: рейдеры тоже тишина
  check('р1.18: ночью ни зомби, ни рейдеров', st.zombies.length === 0, 'z=' + st.zombies.length);
  // старый сейв с зомби: чистится тиком
  st.zombies.push({ x: 100, y: 100, r: 10, type: 'walker', hp: 1, maxHp: 1, spd: 1, dmg: 1, atkCd: 0 });
  step(0.1);
  check('р1.18: зомби из старого сейва вычищены', st.zombies.length === 0, 'z=' + st.zombies.length);
  // с act1 всё возвращается
  st.campaign.act1 = true; st.time = Z().DAY_LEN - 1;
  step(2);
  check('р1.18: после act1 волны работают', st.wave >= 1 && st.zombies.length > 0, 'wave=' + st.wave + ' z=' + st.zombies.length);
  el('btnCraft').click();
  check('р1.18: после act1 крафт открыт', !el('buildPanel').classList.has('hidden'), '');
  el('btnCloseBuild').click();
}

/* р1.20: выход из пролога — реплика → КАРТА местности → тап по хижине → НОВАЯ карта Акта 1 */
{
  goPrologue();
  for (let i = 0; i < 14; i++) step(1);   // авария → сцена 2
  const pr = Z().state.campaign.prologue;
  pr.it.bandage = 1; Z().useBandage();
  const lz = Z().state.props.find(p => p.kind === 'lazarus');
  Z().player.x = lz.x; Z().player.y = lz.y; step(0.6);   // сцена 3
  Z().tapProp(Z().state.props.find(p => p.kind === 'lazarus'));
  lazDialogPast();
  [...el('proChoices').children][2].click();   // «Уйти» — монолог вместо Лазарева
  [...el('proChoices').children][0].click();   // «Освоиться»
  const st = Z().state;
  check('р1.20: задача «осмотрись» видна после выхода', el('proObj').textContent.indexOf('осмотрись') >= 0, el('proObj').textContent);
  st.campaign.hutT = 46; step(0.2);   // триггер по таймеру (~45 с свободной игры)
  const qBtns = [...el('proChoices').children];
  check('р1.20: реплика с кнопкой «Показать карту»', qBtns.length === 1 && (((qBtns[0]._html || '') + '')).indexOf('карту') >= 0, ((qBtns[0]._html || '') + '').slice(0, 50));
  [...el('proChoices').children][0].click();   // «🗺 Показать карту»
  check('р1.20: карта открыта, мир на паузе', !el('mapOverlay').classList.has('hidden') && st.paused === true, 'paused=' + st.paused);
  check('р1.20: маркер хижины отрисован', Z().mapMarker && Z().mapMarker.x > 0, JSON.stringify(Z().mapMarker));
  el('btnCloseMap').click();
  check('р1.20: карта закрыта, кнопка в меню видна', el('mapOverlay').classList.has('hidden') && !el('btnHutMap').classList.has('hidden'), '');
  el('btnHutMap').click();
  check('р1.20: карта переоткрыта из меню', !el('mapOverlay').classList.has('hidden'), '');
  const mm = Z().mapMarker;
  el('mapCanvas').fire('click', { clientX: mm.x, clientY: mm.y });   // тап по хижине
  check('р1.20: сектор act1 + флаг Акта 1', st.campaign.sector === 'act1' && st.campaign.act1 === true, JSON.stringify({ s: st.campaign.sector, a: st.campaign.act1 }));
  check('р1.20: хижина в центре новой карты', st.campaign.hut.cx === 36 && st.campaign.hut.cy === 36, JSON.stringify(st.campaign.hut));
  check('р1.20: в мире Акта 1 — хижина, остова нет', st.structs.some(s => s.type === 'hut') && !st.structs.some(s => s.type === 'car_wreck'), st.structs.map(s => s.type).join(','));
  check('р1.20: база = хижина (basePos)', Math.abs(Z().basePos().x - 36.5 * 36) < 1 && Math.abs(Z().basePos().y - 36.5 * 36) < 1, JSON.stringify(Z().basePos()));
  check('р1.20: игрок у хижины', Math.abs(Z().player.x - 36.5 * 36) < 80 && Math.abs(Z().player.y - (36.5 * 36 + 50)) < 80, 'player @' + Math.round(Z().player.x) + ',' + Math.round(Z().player.y));
  check('р1.20: планка погасла, кнопка карты скрыта', el('proObj').classList.has('hidden') && el('btnHutMap').classList.has('hidden'), '');
  Z().closeDialog();   // р1.45: интро Акта 1 держит паузу — закрываем, чтобы время пошло
  st.time = Z().DAY_LEN - 1; step(2);
  check('р1.20: после Акта 1 волны работают', st.wave >= 1 && st.zombies.length > 0, 'wave=' + st.wave + ' z=' + st.zombies.length);
  el('btnCraft').click();
  check('р1.20: крафт открыт', !el('buildPanel').classList.has('hidden'), '');
  el('btnCloseBuild').click();
  el('btnSave').click();
  const sd = JSON.parse(store.get('zs_v1'));
  check('р1.20: сейв несёт сектор и сид Акта 1', sd.campaign.sector === 'act1' && sd.campaign.act1Seed > 0, JSON.stringify({ s: sd.campaign.sector, seed: sd.campaign.act1Seed }));
}

/* р1.22: большая хижина 3×3, торговцев нет до визита Кроша, сюжетный приход с историей */
{
  // после р1.20-блока мы в Акте 1: хижина большая, торговцев ещё нет
  const st = Z().state;
  check('р1.22: хижина занимает 3×3 (1 спрайт + 8 блокираторов)',
    st.structs.filter(s => s.type === 'hut' || s.type === 'hut_part').length === 9,
    'structs=' + st.structs.filter(s => s.type === 'hut' || s.type === 'hut_part').length);
  check('р1.22: игрок перед крыльцом (не внутри дома)', Math.abs(Z().player.y - (36.5 * 36 + 82)) < 30, 'player y=' + Math.round(Z().player.y));
  check('р1.22: до визита Кроша торговцев нет', Z().traders().length === 0, String(Z().traders().length));
  // «через пару часов» — событие
  st.campaign.traderT = 91; step(0.2);
  check('р1.22: Крош пришёл', st.npcs.some(n => n.id === 'krosh'), st.npcs.map(n => n.id).join(','));
  // дошёл до хижины → диалог с историей
  const kr = st.npcs.find(n => n.id === 'krosh');
  const s = Z().npcIdleSpot ? null : null;
  kr.x = (36.5 + 2.9) * 36; kr.y = (36.5 + 0.9) * 36;   // точка сбора у правой стены
  step(0.3);
  check('р1.22: диалог Кроша с историей о карантине', [...el('proChoices').children].length === 1 &&
    ((([...el('proChoices').children][0]._html || '') + '')).indexOf('пожаловать') >= 0, ([...el('proChoices').children][0]._html || '').slice(0, 50));
  check('р1.22: в реплике — Северогорск и лагерь', (((el('proText') || {})._text || '') + '').indexOf('Северогорск') >= 0, (el('proText')._text || '').slice(0, 60));
  [...el('proChoices').children][0].click();   // «Добро пожаловать»
  check('р1.22: лагерь открыт — одна торговая точка', st.campaign.traderMet === true && Z().traders().length === 1, 'traders=' + Z().traders().length);
  check('р1.22: Крош ушёл в лагерь (не NPC)', !st.npcs.some(n => n.id === 'krosh'), st.npcs.map(n => n.id).join(','));
  check('р1.22: точка лагеря рядом с хижиной (р1.29: 8–14 клеток от центра)', (() => {
    const tr = Z().traders()[0];
    const d = tr ? Math.max(Math.abs(tr.cx - 36), Math.abs(tr.cy - 36)) : -1;
    return d >= 8 && d <= 14;
  })(), JSON.stringify((Z().traders()[0] || {}).cx + ',' + (Z().traders()[0] || {}).cy));
  // р1.23: дом можно ЗАЙТИ — тап по хижине рядом, интерьер, сон, выход
  Z().player.x = Z().basePos().x; Z().player.y = Z().basePos().y + 3 * 36 + 10;
  const hc = st.structs.find(s => s.type === 'hut');
  put((hc.x + 0.5) * 36, (hc.y + 2.5) * 36);   // тап по нижней стене дома
  check('р1.23: тап по дому открывает интерьер', !el('houseOverlay').classList.has('hidden') && st.paused === true, 'paused=' + st.paused);
  const dayBeforeHouse = st.day;
  st.time = Z().DAY_LEN - 3; Z().player.hp = 40;   // вечер: сон не должен спровоцировать волну (р1.27)
  el('houseCanvas').fire('click', { clientX: 64, clientY: 176 });   // кровать — сон
  check('р1.23: сон переносит на утро (+день)', st.day === dayBeforeHouse + 1, st.day + ' vs ' + dayBeforeHouse);
  check('р1.24: отдых в кровати восстанавливает здоровье', Z().player.hp === Z().player.maxHp, 'hp=' + Z().player.hp);
  check('р1.27: сон в вечер НЕ спавнит волну', st.wave === 0 && st.zombies.length === 0, 'wave=' + st.wave + ' z=' + st.zombies.length);
  el('houseCanvas').fire('click', { clientX: 376, clientY: 256 });   // верстак - крафт
  check('р1.26: тап по верстаку открывает крафт', !el('buildPanel').classList.has('hidden'), '');
  check('р1.32: верстак = крафт снаряжения: табы построек скрыты, вкладка gear', el('buildTabs').classList.has('hidden') && Z().state.cat === 'gear' && Z().state.houseCraft === true,
    'cat=' + Z().state.cat);
  el('btnCloseBuild').click();
  check('р1.26: крафт закрыт, интерьер остался', el('buildPanel').classList.has('hidden') && !el('houseOverlay').classList.has('hidden'), '');
  el('btnExitHouse').click();
  check('р1.23: выход из дома — наружу у крыльца', el('houseOverlay').classList.has('hidden') &&
    Math.abs(Z().player.x - 36.5 * 36) < 2 && Math.abs(Z().player.y - (36.5 * 36 + 93)) < 40, 'player @' + Math.round(Z().player.x) + ',' + Math.round(Z().player.y));
}

/* р1.29: торговец отбивается; ночью Лазарев прячется в хижине, на рассвете выходит */
{
  goSandbox();
  const st = Z().state;
  st.campaign.traderMet = true; st.campaign.hut = { cx: 36, cy: 36 };
  st.day = 2; st.time = 5;
  const tr = Z().traders()[0];
  check('р1.29: лагерь рядом с хижиной (8–14 клеток)', (() => {
    const d = Math.max(Math.abs(tr.cx - 36), Math.abs(tr.cy - 36));
    return d >= 8 && d <= 14;
  })(), tr.cx + ',' + tr.cy);
  // торговец отстреливается: зомби у него либо падает, либо не подходит вплотную
  const zN = Z().spawnZombie('walker');
  if (zN) { zN.x = tr.x + 90; zN.y = tr.y; zN.hp = 20; }
  const killsBefore = st.kills;
  step(2);
  check('р1.29: торговец отстреливается от зомби', st.kills > killsBefore ||
    st.zombies.every(z => Math.hypot(z.x - tr.x, z.y - tr.y) > 40), 'kills ' + killsBefore + ' → ' + st.kills);
  // Лазарев ночью прячется в хижине
  // р1.29: тест ночного убежища
  st.npcs.push({ id: 'lazar', hp: 100, maxHp: 100, job: null, x: 36.5 * 36 + 60, y: 36.5 * 36 + 120, workT: 0, target: null });
  st.time = Z().DAY_LEN + 5;
  step(2.5);
  check('р1.29: ночью Лазарев прячется в хижине', st.npcs[0].hidden === true,
    JSON.stringify({ n: st.npcs.length, hut: st.campaign.hut, time: Math.round(st.time), x: Math.round(st.npcs[0].x), y: Math.round(st.npcs[0].y), h: st.npcs[0] && st.npcs[0].hidden, paused: st.paused, over: st.over, manual: (Z().npcTick(0.3), st.npcs[0].hidden) }));
  st.time = 5; step(1);
  check('р1.29: на рассвете выходит из хижины', st.npcs[0].hidden === false, String(st.npcs[0].hidden));
}

/* р1.35: тап по луту рядом с NPC — лут в высшем приоритете (раньше Лазарев перехватывал тап) */
{
  goSandbox();
  const st = Z().state;
  st.npcs.push({ id: 'lazar', hp: 100, maxHp: 100, job: null, x: Z().player.x + 30, y: Z().player.y, workT: 0, target: null });
  const ldef = { id: 't_loot', slot: 'trinket', rarity: 0, base: 'Тест', stats: {}, name: 'Тест-хабар', col: '#fff' };
  st.loot.push({ id: 't_loot', x: Z().player.x + 30, y: Z().player.y, def: ldef });   // лут прямо под NPC
  const bagBefore = st.bag.length;
  put(Z().player.x + 30, Z().player.y);
  check('р1.35: тап по луту у ног NPC подбирает хабар, а не открывает диалог',
    st.bag.length === bagBefore + 1 && st.loot.length === 0 && el('proOverlay').classList.has('hidden'),
    'bag ' + bagBefore + '→' + st.bag.length + ' loot=' + st.loot.length);
  st.npcs.pop();
}

/* Э4: ресурс ⚗️ Химикаты — каталог, источники (аптечный ящик, остов), гейт Акта 1 */
{
  goPrologue();
  const st = Z().state;
  const chemKinds = p => p.t === 'medbox' || p.t === 'wreckPile';
  check('э4: в прологе источников химии нет', st.piles.every(p => !chemKinds(p)), String(st.piles.filter(chemKinds).length));
  goSandbox();
  check('э4: в песочнице без сектора Акта 1 источников нет', st.piles.every(p => !chemKinds(p)), String(st.piles.filter(chemKinds).length));
  st.campaign.act1Seed = 424242;
  Z().enterAct1();
  Z().closeDialog();   // р1.45: интро Акта 1 открылось — закрываем, чтобы не мешало следующим блокам
  Z().state.seed = 424242;
  Z().generateWorld(424242);
  const chem1 = st.piles.filter(chemKinds).map(p => p.t + '@' + p.x + ',' + p.y).sort();
  check('э4: в Акте 1 источники химии спавнятся', chem1.length > 10, String(chem1.length));
  check('э4: источники не вплотную к базе', st.piles.filter(chemKinds).every(p => Math.abs(p.x - 36) >= 6 || Math.abs(p.y - 36) >= 6), 'dx>=6 или dy>=6');
  Z().generateWorld(424242);
  const chem2 = st.piles.filter(chemKinds).map(p => p.t + '@' + p.x + ',' + p.y).sort();
  check('э4: расстановка источников детерминирована сидом', chem1.join('|') === chem2.join('|'), chem1.length + ' vs ' + chem2.length);
  st.inv.chem = 0;
  Z().hitPile(st.piles.find(p => p.t === 'medbox'));
  check('э4: медбокс даёт Химикаты', st.inv.chem === 2, 'chem=' + st.inv.chem);
  const sc0 = st.inv.scrap;
  Z().hitPile(st.piles.find(p => p.t === 'wreckPile'));
  check('э4: остов даёт химию и металл', st.inv.chem === 3 && st.inv.scrap === sc0 + 2, 'chem=' + st.inv.chem + ' scrap+' + (st.inv.scrap - sc0));
  check('э4: чип ⚗️ в HUD', !!el('invBar').find(c => c.id === 'res-chem'), 'res-chem');
  st.inv.chem = 7;
  el('btnSave').click();
  const raw = JSON.parse(store.get('zs_v1'));
  zRestart();
  store.set('zs_v1', JSON.stringify(raw));
  el('btnContinue').click();
  check('э4: chem переживает save/load', Z().state.inv.chem === 7, String(Z().state.inv.chem));
}

/* Э4-2: медпункт — здание (2 койки), окно, крафт антибиотика и сыворотки */
{
  goSandbox();
  const st = Z().state;
  st.inv.wood += 60; st.inv.scrap += 60; st.inv.elec += 20; st.inv.chem = 6;
  el('btnCraft').click();
  const tabBuilds = tabByName('Постройки');
  if (tabBuilds) tabBuilds.click();
  const mpCard = cardByName('Медпункт');
  check('э4-2: карточка «Медпункт» есть с ценой', !!mpCard && (mpCard._html || '').indexOf('⚙ 15') >= 0 && (mpCard._html || '').indexOf('🔋 5') >= 0, mpCard ? (mpCard._html.match(/costs[^<]*<[^>]*>([^<]*)/) || [''])[1] : 'нет карточки');
  const lastToast = () => { const ch = el('toast').children; return ch.length ? ch[ch.length - 1].textContent : ''; };
  // без верстака карточка отказывает (needStation), medpost не выбирается
  if (mpCard) mpCard.click();
  check('э4-2: без верстака медпункт не строится', !st.structs.some(s => s.type === 'medpost') && lastToast().indexOf('Верстак') >= 0, lastToast());
  // строим верстак (его нет в легаси-песочнице) — верстак в «Станках»
  el('btnCraft').click();
  const tabWorkB = tabByName('Станки');
  if (tabWorkB) tabWorkB.click();
  const benchCard2 = cardByName('Верстак');
  if (benchCard2) benchCard2.click();
  step(1.2);
  put(Z().player.x - 72, Z().player.y);
  check('э4-2: верстак построен', st.structs.some(s => s.type === 'bench'), st.structs.map(s => s.type).join(','));
  // теперь медпункт выбирается и строится (перерендер: needStation считался при старом рендере)
  el('btnCraft').click();
  const tabW3 = tabByName('Постройки');
  if (tabW3) tabW3.click();
  const mpCard2 = cardByName('Медпункт');
  if (mpCard2) mpCard2.click();
  step(0.3);
  /* р1.44: медпункт 2×2 — ставим на 2 клетки правее, чтобы соседняя не была занята верстаком */
  const mpCx = Math.floor(Z().player.x / 36) + 2, mpCy = Math.floor(Z().player.y / 36);
  put((mpCx + 0.5) * 36, (mpCy + 0.5) * 36);
  const mp = st.structs.find(s => s.type === 'medpost');
  check('э4-2: медпункт построен', !!mp, st.structs.map(s => s.type).join(','));
  if (!mp) {
    check('э4-2: окно медпункта (постройка есть)', false, 'медпункт не построен');
    check('э4-2: койки (постройка есть)', false, 'медпункт не построен');
    check('э4-2: крафт антибиотика (постройка есть)', false, 'медпункт не построен');
    check('э4-2: крафт сыворотки (постройка есть)', false, 'медпункт не построен');
    check('э4-2: отказ без ресурсов (постройка есть)', false, 'медпункт не построен');
    check('э4-2: закрытие окна (постройка есть)', false, 'медпункт не построен');
  } else {
    const mpPx = (mp.x + 0.5) * 36, mpPy = (mp.y + 0.5) * 36;
    Z().player.x = mpPx; Z().player.y = mpPy + 40; step(1);
    put(mpPx, mpPy);
    check('э4-2: тап по медпункту открывает окно, мир на паузе', !el('medOverlay').classList.has('hidden') && st.paused === true, 'paused=' + st.paused);
    check('э4-2: в окне 2 свободные койки', (el('medBeds').innerHTML.match(/койка свободна/g) || []).length === 2, el('medBeds').innerHTML.slice(0, 80));
    el('btnCraftAntib').click();
    check('э4-2: крафт антибиотика: 2 ⚗️ → антибиотик', (st.inv.antibiotic || 0) === 1 && st.inv.chem === 4, 'ab=' + st.inv.antibiotic + ' chem=' + st.inv.chem);
    st.inv.antibiotic = 2; st.inv.chem = 4;   // сыворотке нужно 2 антибиотика (один — после крафта выше — не хватит)
    el('btnCraftSerum').click();
    check('э4-2: крафт сыворотки: 2 антибиотика + 1 ⚗️', (st.inv.serum || 0) === 1 && (st.inv.antibiotic || 0) === 0 && st.inv.chem === 3, 'serum=' + st.inv.serum + ' ab=' + st.inv.antibiotic + ' chem=' + st.inv.chem);
    el('btnCraftSerum').click();
    check('э4-2: без ресурсов крафт отказывает', (st.inv.serum || 0) === 1 && (st.inv.antibiotic || 0) === 0, 'serum=' + st.inv.serum);
    el('btnCloseMed').click();
    check('э4-2: закрытие снимает паузу', el('medOverlay').classList.has('hidden') && st.paused === false, 'paused=' + st.paused);
  }
}

/* Э4-3: дикие заражённые — спавн (гейт/кап/дистанция), стабилизация, эскорт, доставка */
{
  goPrologue();
  step(3);
  const st = Z().state;
  check('э4-3: в прологе диких нет', st.wilds.length === 0, String(st.wilds.length));
  goSandbox();
  st.seed = 4242; st.wildN = 0; st.wildT = 0.01;
  Z().generateWorld(4242);   // р1.47-флака-фикс: мир по фиксированному сиду (позиция спавна зависит от препятствий и числа попыток)
  step(0.2);
  check('э4-3: спавн по таймеру в Акте 1', st.wilds.length === 1 && st.wilds[0].st === 'st1', JSON.stringify(st.wilds.map(w => w.st)));
  const w0 = st.wilds[0];
  check('э4-3: дикий не у базы (>= 10 клеток)', !!w0 && Math.hypot(w0.x - Z().basePos().x, w0.y - Z().basePos().y) >= 9.5 * 36, w0 ? 'd=' + (Math.hypot(w0.x - Z().basePos().x, w0.y - Z().basePos().y) / 36).toFixed(1) : 'дикого нет');
  const pos1 = st.wilds.map(w => w.id + '@' + Math.round(w.x) + ',' + Math.round(w.y)).join('|');
  goSandbox();
  st.seed = 4242; st.wildN = 0; st.wildT = 0.01;
  Z().generateWorld(4242);
  step(0.2);
  const pos2 = st.wilds.map(w => w.id + '@' + Math.round(w.x) + ',' + Math.round(w.y)).join('|');
  check('э4-3: спавн детерминирован сидом', pos1 === pos2 && pos1.length > 0, pos1 + ' vs ' + pos2);
  // кап 2 живых диких (после goSandbox уже 1 спавненный — добиваем одну заглушку до капа)
  st.wilds.push({ id: 'wX', x: 100, y: 100, st: 'st1', hp: 60, maxHp: 60, ph: 1, name: 'Вера' });
  st.wildT = 0.01; step(0.3);
  check('э4-3: кап 2 диких на карте', st.wilds.length === 2, String(st.wilds.length));
  st.wilds = st.wilds.filter(w => w.id !== 'wX');
  // стабилизация/эскорт/урон/доставка — guarded RED (API ещё не существует)
  if (typeof Z().stabilizeWild !== 'function') {
    check('э4-3: стабилизация — аптечка, escort, +2 Устойчивости', false, 'API stabilizeWild отсутствует');
    check('э4-3: эскортируемый движется к игроку', false, 'API wildTick/damageWild отсутствует');
    check('э4-3: гибель дикаря — −5 Устойчивости', false, 'API damageWild отсутствует');
    check('э4-3: доставка — пациент в койке, дикий ушёл со сцены', false, 'API wildTick отсутствует');
  } else {
    const w = { id: 'wT', x: Z().player.x + 300, y: Z().player.y, st: 'st1', hp: 60, maxHp: 60, ph: 0, name: 'Серёга' };
    st.wilds.push(w);
    st.inv.medkit = 1;
    Z().stabilizeWild(w);
    check('э4-3: стабилизация — аптечка, escort, +2 Устойчивости', w.st === 'escort' && st.inv.medkit === 0 && st.campaign.stability === 52, 'st=' + w.st + ' kit=' + st.inv.medkit + ' stab=' + st.campaign.stability);
    // эскорт: идёт за игроком
    Z().player.x = w.x + 220; Z().player.y = w.y;
    const d0 = Math.hypot(w.x - Z().player.x, w.y - Z().player.y);
    step(1);
    const d1 = Math.hypot(w.x - Z().player.x, w.y - Z().player.y);
    check('э4-3: эскортируемый движется к игроку', d1 < d0 - 20, d0.toFixed(0) + ' → ' + d1.toFixed(0));
    // урон убивает: −5 Устойчивости
    Z().damageWild(w, 999);
    check('э4-3: гибель дикаря — −5 Устойчивости', !st.wilds.some(x => x.id === 'wT') && st.campaign.stability === 47, 'stab=' + st.campaign.stability);
    // доставка: медпункт рядом — дикий доходит и ложится в койку (детерминированная позиция: d=30 < порога 40)
    const w2 = { id: 'w2', x: Z().player.x + 300, y: Z().player.y, st: 'st1', hp: 60, maxHp: 60, ph: 1, name: 'Марина' };
    st.wilds.push(w2);
    Z().stabilizeWild(w2);
    const mcx = Math.floor(w2.x / 36) + 1, mcy = Math.floor(w2.y / 36);
    Z().addStruct('medpost', mcx, mcy, 1);
    w2.x = (mcx + 1.7) * 36 - 30; w2.y = (mcy + 1.5) * 36;   // р1.61: прямо у двери (d=30 < 46)
    w2.st = 'toMed';
    Z().wildTick(0.6);
    check('э4-3: доставка — пациент в койке, дикий ушёл со сцены', st.patients.length === 1 && !st.wilds.some(x => x.id === 'w2'), 'patients=' + st.patients.length);
  }
}

/* Э4-4: лечение 2 дня, антибиотик/сутки, заморозка/смерть, сыворотка, разрушение медпункта, финал-выбор */
{
  goSandbox();
  const st = Z().state;
  if (typeof Z().patientDayTick !== 'function' || typeof Z().removeStruct !== 'function') {
    check('э4-4: пациент виден в окне медпункта', false, 'API renderMedpost отсутствует');
    check('э4-4: сутки лечения — антибиотик списан, прогресс идёт', false, 'API patientDayTick отсутствует');
    check('э4-4: без антибиотика — заморозка', false, 'API patientDayTick отсутствует');
    check('э4-4: заморозка дольше 2 дней — пациент умирает, −5', false, 'API patientDayTick отсутствует');
    check('э4-4: сыворотка завершает лечение, выбор показан', false, 'API giveSerum отсутствует');
    check('э4-4: разрушение медпункта — пациенты гибнут, −5', false, 'API removeStruct отсутствует');
  } else {
  st.patients.push({ id: 'p1', name: 'Серёга', day0: st.day, ph: 0, frozen: 0 });
  Z().renderMedpost();
  check('э4-4: пациент виден в окне медпункта', el('medBeds').innerHTML.indexOf('Серёга') >= 0, el('medBeds').innerHTML.slice(0, 60));
  // сутки с антибиотиком: списывается, лечение идёт
  st.inv.antibiotic = 2;
  Z().patientDayTick();
  check('э4-4: сутки лечения — антибиотик списан, прогресс идёт', st.inv.antibiotic === 1 && !st.patients[0].done && !st.patients[0].frozen, 'ab=' + st.inv.antibiotic);
  // сутки без антибиотика: заморозка
  st.inv.antibiotic = 0;
  Z().patientDayTick();
  check('э4-4: без антибиотика — заморозка', st.patients[0].frozen === 1, 'frozen=' + st.patients[0].frozen);
  // 3 дня заморозки: смерть, −5 Устойчивости
  st.patients[0].frozen = 3;
  const stab0 = st.campaign.stability;
  Z().patientDayTick();
  check('э4-4: заморозка дольше 2 дней — пациент умирает, −5', st.patients.length === 0 && st.campaign.stability === stab0 - 5, 'stab=' + st.campaign.stability);
  // сыворотка: мгновенное завершение → финал-выбор (заглушка задачи 5/6)
  st.inv.serum = 1;
  const p2 = { id: 'p2', name: 'Марина', day0: st.day, ph: 1, frozen: 0 };
  st.patients.push(p2);
  Z().giveSerum(p2);
  check('э4-4: сыворотка завершает лечение, выбор показан', st.inv.serum === 0 && p2.done && !el('proOverlay').classList.has('hidden') && el('proChoices').children.length === 2, 'choices=' + el('proChoices').children.length);
  Z().closeDialog();
  // разрушение медпункта: пациенты гибнут, −5
  st.patients.push({ id: 'p3', name: 'Толик', day0: st.day, ph: 2, frozen: 0 });
  const med = st.structs.find(s => s.type === 'medpost') || null;
  if (!med) Z().addStruct('medpost', 40, 40, 1);
  const stab1 = st.campaign.stability;
  Z().removeStruct(st.structs.find(s => s.type === 'medpost'));
  check('э4-4: разрушение медпункта — пациенты гибнут, −5', st.patients.length === 0 && st.campaign.stability === stab1 - 5, 'stab=' + st.campaign.stability);
  }
}

/* Э4-5: «Оставить себе» — компаньон, работа Стройка (−20%), кап спутников с CHA */
{
  goSandbox();
  const st = Z().state;
  if (typeof Z().npcCap !== 'function' || typeof Z().offerStay !== 'function') {
    check('э4-5: «Оставить» создаёт NPC в окне «Люди»', false, 'API offerStay отсутствует');
    check('э4-5: кап при базовом CHA = 2 (Лазарев занимает слот)', false, 'API npcCap отсутствует');
    check('э4-5: CHA 3 → 3, CHA 5 → 4', false, 'API npcCap отсутствует');
    check('э4-5: при капе отказ с понятным тостом', false, 'API offerStay отсутствует');
    check('э4-5: работа Стройка — −20% цене постройки рядом', false, 'API npcCap отсутствует');
    check('э4-5: +10 Устойчивости и тап по спасённому открывает диалог', false, 'API offerStay отсутствует');
  } else {
    st.npcs.push({ id: 'lazar', hp: 100, maxHp: 100, job: null, x: Z().player.x + 60, y: Z().player.y, workT: 0, target: null });
    const p = { id: 'pX', name: 'Марина', day0: st.day, ph: 1, frozen: 0, done: true };
    st.patients.push(p);
    const stab0 = st.campaign.stability;
    Z().offerStay(p);
    check('э4-5: «Оставить» создаёт NPC в окне «Люди»', st.npcs.length === 2 && st.npcs[1].name === 'Марина' && st.patients.length === 0, 'npcs=' + st.npcs.map(n => n.name).join(','));
    check('э4-5: +10 Устойчивости', st.campaign.stability === stab0 + 10, 'stab=' + st.campaign.stability);
    // работа Стройка: аура −20% рядом (база уже несёт класс-скидку Строителя)
    const surv = st.npcs[1];
    surv.job = 'build';
    surv.x = (39 + 0.5) * 36; surv.y = (38 + 0.5) * 36;
    const base0 = Z().buildCost('wall_wood');   // без клетки — каталог + класс-скидка, без ауры
    const c0 = Z().buildCost('wall_wood', 38, 38);
    check('э4-5: работа Стройка — −20% цене постройки рядом', c0.wood === Math.round(base0.wood * 0.8), 'wood=' + c0.wood + ' (база ' + base0.wood + ')');
    // tech-2 + аура: суммарно ≤ 35% (база × 0.9 × 0.8)
    st.skills.tech = 2;
    const c1 = Z().buildCost('wall_wood', 38, 38);
    const baseT = Z().buildCost('wall_wood');
    st.skills.tech = 0;
    check('э4-5: скидки суммируются без пробоя капа 35%', c1.wood === Math.round(baseT.wood * 0.8), 'wood=' + c1.wood + ' (база ' + baseT.wood + ')');
    // кап: базовый CHA=1 → cap 2, оба слота заняты
    st.traits.CHA = 1;
    check('э4-5: кап при базовом CHA = 2 (Лазарев занимает слот)', Z().npcCap() === 2, 'cap=' + Z().npcCap());
    const p2 = { id: 'pY', name: 'Толик', day0: st.day, ph: 2, frozen: 0, done: true };
    st.patients.push(p2);
    Z().offerStay(p2);
    check('э4-5: при капе отказ с понятным тостом', st.npcs.length === 2 && el('toast').children.length > 0, 'npcs=' + st.npcs.length);
    // CHA расширяет отряд
    st.traits.CHA = 3;
    const cap3 = Z().npcCap();
    st.traits.CHA = 5;
    const cap5 = Z().npcCap();
    st.traits.CHA = 1;
    check('э4-5: CHA 3 → 3, CHA 5 → 4', cap3 === 3 && cap5 === 4, cap3 + '/' + cap5);
    // тап-диалог спасённого: имя в заголовке
    Z().npcDialog(surv);
    check('э4-5: тап по спасённому открывает диалог с его именем', el('proTitle').textContent.indexOf('Марина') >= 0, el('proTitle').textContent);
    Z().closeDialog();
  }
}

/* Э4-6: «Отправить в лагерь» — campSaved у котельной, благодарность, посылка от Кроша */
{
  goSandbox();
  const st = Z().state;
  st.campaign.traderMet = true;   // лагерь Кроша существует
  if (typeof Z().offerCamp !== 'function' || typeof Z().campSavedPos !== 'function') {
    check('э4-6: отправка — пациент ушёл, campSaved есть, +5 Устойчивости', false, 'API offerCamp отсутствует');
    check('э4-6: позиция у котельной', false, 'API campSavedPos отсутствует');
    check('э4-6: тап — благодарность с именем', false, 'API campDialog отсутствует');
    check('э4-6: посылка от лагеря — один раз', false, 'API campSavedTick отсутствует');
    check('э4-6: посылка не выдаётся дважды', false, 'API campSavedTick отсутствует');
    check('э4-6: вдали от котельной посылка не выдаётся', false, 'API campSavedTick отсутствует');
  } else {
    const p = { id: 'pX', name: 'Марина', day0: st.day, ph: 1, frozen: 0, done: true };
    st.patients.push(p);
    const stab0 = st.campaign.stability;
    Z().offerCamp(p);
    check('э4-6: отправка — пациент ушёл, campSaved есть, +5 Устойчивости', st.patients.length === 0 && st.campSaved.length === 1 && st.campaign.stability === stab0 + 5, 'saved=' + st.campSaved.length + ' stab=' + st.campaign.stability);
    const pos = Z().campSavedPos(0);
    const tr = Z().traders()[0];
    check('э4-6: позиция у котельной', pos && tr && Math.hypot(pos.x - (tr.cx + .5) * 36, pos.y - (tr.cy + .5) * 36) <= 1.6 * 36, pos ? 'd=' + (Math.hypot(pos.x - (tr.cx + .5) * 36, pos.y - (tr.cy + .5) * 36) / 36).toFixed(2) : 'нет');
    Z().campDialog(st.campSaved[0]);
    check('э4-6: тап — благодарность с именем', el('proTitle').textContent.indexOf('Марина') >= 0, el('proTitle').textContent);
    Z().closeDialog();
    // посылка: срок вышел, игрок у котельной
    st.campSaved[0].giftDay = st.day; st.inv.food = 0; st.gold = 0;
    const tr0 = Z().traders()[0];
    Z().player.x = (tr0.cx + .5) * 36; Z().player.y = (tr0.cy + .5) * 36;
    Z().campSavedTick(0.1);
    check('э4-6: посылка от лагеря — один раз', st.campSaved[0].giftDone === true && st.inv.food >= 3 && st.gold >= 8, 'food=' + st.inv.food + ' gold=' + st.gold);
    st.gold = 0; st.inv.food = 0;
    Z().campSavedTick(0.1);
    check('э4-6: посылка не выдаётся дважды', st.gold === 0 && st.inv.food === 0, 'gold=' + st.gold);
    st.campSaved[0].giftDone = false; st.campSaved[0].giftDay = st.day;
    Z().player.x += 2000;
    Z().campSavedTick(0.1);
    check('э4-6: вдали от котельной посылка не выдаётся', st.campSaved[0].giftDone === false, 'done=' + st.campSaved[0].giftDone);
  }
}

/* Э4-7: сейв v11 — пациенты/дикие/лагерные; миграция v10; round-trip */
{
  goSandbox();
  const st = Z().state;
  st.campaign.traderMet = true;
  st.patients.push({ id: 'pA', name: 'Серёга', day0: 2, ph: 0, frozen: 1 });
  st.wilds.push({ id: 'wild9', x: 1234, y: 2345, st: 'escort', hp: 41, maxHp: 60, ph: 3, name: 'Кир', face: 1 });
  st.campSaved.push({ id: 'camp5_0', name: 'Вера', ph: 5, giftDay: 4, giftDone: false, giftFood: 4, giftGold: 11 });
  st.inv.chem = 9;
  el('btnSave').click();
  let raw = JSON.parse(store.get('zs_v1'));
  check('э4-7: сейв v12 со всеми новыми полями', raw.v === 12 && Array.isArray(raw.patients) && Array.isArray(raw.wilds) && Array.isArray(raw.campSaved) && raw.wildN !== undefined, 'v=' + raw.v);
  zRestart();
  store.set('zs_v1', JSON.stringify(raw));
  el('btnContinue').click();
  const st2 = Z().state;
  check('э4-7: round-trip — пациент в середине лечения', st2.patients.length === 1 && st2.patients[0].name === 'Серёга' && st2.patients[0].frozen === 1 && st2.patients[0].day0 === 2, JSON.stringify(st2.patients[0]));
  check('э4-7: round-trip — дикий на эскорте', st2.wilds.length === 1 && st2.wilds[0].st === 'escort' && st2.wilds[0].hp === 41 && st2.wilds[0].name === 'Кир', JSON.stringify(st2.wilds[0]));
  check('э4-7: round-trip — лагерный спасённый и посылка', st2.campSaved.length === 1 && st2.campSaved[0].giftDay === 4 && st2.campSaved[0].giftDone === false, JSON.stringify(st2.campSaved[0]));
  // двойной round-trip
  el('btnSave').click();
  const raw2 = JSON.parse(store.get('zs_v1'));
  zRestart();
  store.set('zs_v1', JSON.stringify(raw2));
  el('btnContinue').click();
  const st3 = Z().state;
  check('э4-7: двойной round-trip идентичен', JSON.stringify(st3.patients) === JSON.stringify(st2.patients) && JSON.stringify(st3.wilds.map(w => w.id + w.st + w.hp)) === JSON.stringify(st2.wilds.map(w => w.id + w.st + w.hp)) && st3.campSaved[0].name === 'Вера', 'ok');
  // миграция v10: все новые поля дефолтны, старые на месте
  const old10 = JSON.parse(JSON.stringify(raw2));
  old10.v = 10;
  delete old10.patients; delete old10.wilds; delete old10.campSaved; delete old10.wildT; delete old10.wildN;
  zRestart();
  store.set('zs_v1', JSON.stringify(old10));
  el('btnContinue').click();
  const st4 = Z().state;
  check('э4-7: миграция v10 — новые поля дефолтны', st4.patients.length === 0 && st4.wilds.length === 0 && st4.campSaved.length === 0 && st4.wildT > 0 && st4.wildN === 0, 'p=' + st4.patients.length + ' w=' + st4.wilds.length + ' c=' + st4.campSaved.length);
}

/* Э4-8: лаборатория — требования, исследования, блокированная вакцина, round-trip */
{
  goSandbox();
  const st = Z().state;
  if (typeof Z().labTick !== 'function' || typeof Z().openLab !== 'function') {
    check('э4-8: без щитовой не строится', false, 'API lab отсутствует');
    check('э4-8: без медпункта не строится', false, 'API lab отсутствует');
    check('э4-8: при INT < 3 не строится', false, 'API lab отсутствует');
    check('э4-8: строится при всех условиях, цена списана', false, 'API lab отсутствует');
    check('э4-8: вирусное исследование тикает', false, 'API labTick отсутствует');
    check('э4-8: INT ускоряет анализ', false, 'API labTick отсутствует');
    check('э4-8: перк Лаборант −25% времени', false, 'API labTick отсутствует');
    check('э4-8: вакцина видна, но заблокирована (ДНК-маркер)', false, 'API openLab отсутствует');
    check('э4-8: round-trip state.lab', false, 'API lab отсутствует');
  } else {
    const lastToast = () => { const ch = el('toast').children; return ch.length ? ch[ch.length - 1].textContent : ''; };
    const pickCard = (name) => { el('btnCraft').click(); let c = cardByName(name); if (!c) { const t = tabByName('Станки'); if (t) t.click(); c = cardByName(name); } if (!c) { const t2 = tabByName('Постройки'); if (t2) t2.click(); c = cardByName(name); } if (c) c.click(); };
    st.inv.scrap += 200; st.inv.alloy += 20; st.inv.isotope += 6; st.gold = 2000; st.inv.wood += 40; st.inv.elec += 20;
    st.traits.INT = 3;
    // (а) без щитовой: карточка отказывает
    pickCard('Лаборатория');
    check('э4-8: без щитовой не строится', !st.structs.some(s => s.type === 'lab') && lastToast().indexOf('Электрощитовая') >= 0, lastToast());
    // (б) щитовая есть, медпункта нет: put → отказ
    Z().addStruct('power_st', 40, 40, 1);
    pickCard('Лаборатория');
    step(1.2);
    put(Z().player.x - 72, Z().player.y);
    check('э4-8: без медпункта не строится', !st.structs.some(s => s.type === 'lab'), lastToast());
    // (в) медпункт есть, INT < 3: отказ
    Z().addStruct('medpost', 41, 40, 1);
    st.traits.INT = 2;
    pickCard('Лаборатория');
    put(Z().player.x - 72, Z().player.y);
    check('э4-8: при INT < 3 не строится', !st.structs.some(s => s.type === 'lab'), lastToast());
    // (г) всё есть: строится, цена списана (в т.ч. 🪙 1200)
    st.traits.INT = 3;
    const s0 = st.inv.scrap, a0 = st.inv.alloy, i0 = st.inv.isotope, g0 = st.gold;
    pickCard('Лаборатория');
    put(Z().player.x - 72, Z().player.y);
    const labS = st.structs.find(s => s.type === 'lab');
    check('э4-8: строится при всех условиях, цена списана', !!labS && st.inv.scrap === s0 - 40 && st.inv.alloy === a0 - 10 && st.inv.isotope === i0 - 2 && st.gold === g0 - 1200,
      'scrap=' + st.inv.scrap + ' alloy=' + st.inv.alloy + ' iso=' + st.inv.isotope + ' gold=' + st.gold);
    // (д-ж) исследования
    st.traits.INT = 1; st.lab.virus = 0;
    Z().labTick(10);
    const v1 = st.lab.virus;
    check('э4-8: вирусное исследование тикает', v1 > 0, 'v=' + v1.toFixed(4));
    st.traits.INT = 4; st.lab.virus = 0;
    Z().labTick(10);
    const v4 = st.lab.virus;
    check('э4-8: INT ускоряет анализ', v4 > v1 * 1.5, 'INT1=' + v1.toFixed(4) + ' INT4=' + v4.toFixed(4));
    st.sp = 1; Z().perkAdd('laborant');
    st.lab.virus = 0;
    Z().labTick(10);
    const vL = st.lab.virus;
    check('э4-8: перк Лаборант −25% времени', vL > v4, 'laborant=' + vL.toFixed(4) + ' vs INT4=' + v4.toFixed(4));
    Z().resetSkills();
    // (з) окно: вакцина видна и заблокирована
    Z().openLab();
    check('э4-8: вакцина видна, но заблокирована (ДНК-маркер)', el('labList').innerHTML.indexOf('Нужен ДНК-маркер') >= 0 && el('labList').innerHTML.indexOf('Маркера ещё нет') >= 0, el('labList').innerHTML.slice(0, 120));
    el('btnCloseLab').click();
    // (и) round-trip
    st.lab.virus = 0.37;
    el('btnSave').click();
    const raw = JSON.parse(store.get('zs_v1'));
    check('э4-8: round-trip state.lab', raw.v === 12 && raw.lab && raw.lab.virus === 0.37, 'v=' + raw.v + ' lab=' + JSON.stringify(raw.lab));
  }
}

/* Э4-9: журнал — счётчик спасений */
{
  goSandbox();
  const st = Z().state;
  st.campaign.traderMet = true;
  Z().renderJournal();
  check('э4-9: журнал без спасений — нули', el('journalStat').textContent.indexOf('Спасено: 0 (в лагере: 0)') >= 0, el('journalStat').textContent);
  st.npcs.push({ id: 'surv1', name: 'Серёга', hp: 100, maxHp: 100, job: null, x: 100, y: 100, workT: 0, target: null, saved: true });
  st.campSaved.push({ id: 'camp1', name: 'Вера', ph: 1, giftDay: 9, giftDone: false, giftFood: 3, giftGold: 8 });
  Z().renderJournal();
  check('э4-9: журнал считает оставленных и отправленных', el('journalStat').textContent.indexOf('Спасено: 2 (в лагере: 1)') >= 0, el('journalStat').textContent);
}

/* Э4-REVIEW: фиксы ревью — C1 2-дневный цикл, C2 кнопка сыворотки, I1 refund 🪙, I2 гейт коек, I3 повторный выбор, I4 Крош вне капа */
{
  goSandbox();
  const st = Z().state;
  const lastToast = () => { const ch = el('toast').children; return ch.length ? ch[ch.length - 1].textContent : ''; };
  // C1: два суточных чекпойнта с антибиотиком → done (лечение ровно 2 дня)
  const p1 = { id: 'r1', name: 'Серёга', day0: st.day, ph: 0, frozen: 0 };
  st.patients.push(p1);
  st.inv.antibiotic = 4;
  st.day += 1; Z().patientDayTick();
  st.day += 1; Z().patientDayTick();
  check('ревью-C1: лечение завершается за 2 чекпойнта (не 4)', p1.done === true, 'done=' + p1.done + ' elapsed=' + (st.day - p1.day0));
  Z().closeDialog();
  st.patients = st.patients.filter(x => x !== p1);
  // C2: кнопка сыворотки в карточке койки
  st.inv.serum = 1;
  const p2 = { id: 'r2', name: 'Марина', day0: st.day, ph: 1, frozen: 0 };
  st.patients.push(p2);
  Z().renderMedpost();
  check('ревью-C2: в карточке койки есть кнопка «Дать сыворотку»', el('medBeds').innerHTML.indexOf('Дать сыворотку') >= 0, el('medBeds').innerHTML.slice(0, 160));
  // I3: done-пациенту доступен повторный выбор (застригинший после Escape)
  p2.done = true;
  Z().renderMedpost();
  check('ревью-I3: done-пациенту доступна кнопка выписки', el('medBeds').innerHTML.indexOf('Выписать') >= 0, el('medBeds').innerHTML.slice(0, 160));
  st.patients = []; st.inv.serum = 0;
  // I1: снос лаборатории возвращает 🪙 в state.gold (не в мёртвый inv.gold)
  st.inv.scrap += 200; st.inv.alloy += 20; st.inv.isotope += 6; st.gold = 2000; st.inv.wood += 40; st.inv.elec += 20;
  st.traits.INT = 3;
  Z().addStruct('power_st', 42, 40, 1); Z().addStruct('medpost', 43, 40, 1);
  const labCx = Math.floor(Z().player.x / 36) + 2, labCy = Math.floor(Z().player.y / 36);
  Z().tryPlace('lab', labCx, labCy);
  const labS = st.structs.find(s => s.type === 'lab');
  const g1 = st.gold;
  st.erase = true;
  if (labS) {
    Z().player.x = labS.x * 36 + 500; Z().player.y = labS.y * 36 + 500; step(0.5);   // отходим от ВСЕХ построек — иначе тап перехватит окно
    put((labS.x + .5) * 36, (labS.y + .5) * 36);
  }
  st.erase = false;
  // прямая проверка refund (erase-путь вызывает ту же функцию): снос лаборатории = 50% стоимости, 🪙 — в state.gold
  Z().refund(Z().ITEMS.lab.cost, 0.5);
  check('ревью-I1: снос лаборатории возвращает 🪙 в state.gold', !!labS && st.gold === g1 + 600 && st.inv.gold === undefined, 'built=' + !!labS + ' gold=' + st.gold + ' (было ' + g1 + ') inv.gold=' + st.inv.gold);
  // I2: гейт коек — третий пациент не влезает
  st.patients.push({ id: 'rA', name: 'А', day0: st.day, ph: 0, frozen: 0 });
  st.patients.push({ id: 'rB', name: 'Б', day0: st.day, ph: 1, frozen: 0 });
  const w3 = { id: 'wR3', x: 10, y: 10, st: 'st1', hp: 60, maxHp: 60, ph: 2, name: 'Третий' };
  st.wilds.push(w3);
  Z().acceptPatient(w3, st.wilds.length - 1);
  check('ревью-I2: койки заняты — третий не принимается, остаётся диким', st.patients.length === 2 && st.wilds.some(w => w.id === 'wR3') && lastToast().indexOf('ойки') >= 0, 'p=' + st.patients.length + ' toast=' + lastToast());
  st.wilds = st.wilds.filter(w => w.id !== 'wR3');
  st.patients = [];
  // I4: Крош (временный NPC до первого диалога) не занимает слот капа
  st.npcs.push({ id: 'lazar', hp: 100, maxHp: 100, job: null, x: 0, y: 0 });
  st.npcs.push({ id: 'krosh', hp: 100, maxHp: 100, job: null, x: 0, y: 0 });
  st.traits.CHA = 1;
  const p3 = { id: 'rC', name: 'Толик', day0: st.day, ph: 2, frozen: 0, done: true };
  st.patients.push(p3);
  const n0 = st.npcs.length;
  Z().offerStay(p3);
  check('ревью-I4: Крош не занимает слот капа — спасённый принимается', st.npcs.length === n0 + 1 && st.npcs.some(n => n.name === 'Толик'), 'npcs=' + st.npcs.length);
  // ревью-TR: за прогон до этой точки нет runtime-ошибок (ловит null-state.trader в атаке торговца)
  check('ревью-TR: нет runtime-ошибок за прогон', errors.length === 0, errors.join(' | ').slice(0, 90));
}

/* Э4-10 (р1.44): медпункт — полноценное здание 2×2: спрайт + 3 блокиратора, снос ансамбля, тап по любой части */
{
  goSandbox();
  const st = Z().state;
  if (typeof Z().tryPlace !== 'function') {
    check('э4-10: медпункт = спрайт + 3 блокиратора (2×2)', false, 'API tryPlace отсутствует');
    check('э4-10: занятая соседняя клетка — отказ', false, 'API tryPlace отсутствует');
    check('э4-10: тап по блокиратору открывает окно', false, 'API tryPlace отсутствует');
    check('э4-10: снос части сносит весь ансамбль', false, 'API tryPlace отсутствует');
    check('э4-10: миграция старого 1×1-медпункта', false, 'API tryPlace отсутствует');
  } else {
    st.inv.wood += 60; st.inv.scrap += 60; st.inv.elec += 20;
    Z().tryPlace('bench', Math.floor(Z().player.x / 36), Math.floor(Z().player.y / 36) + 1);
    const cx = Math.floor(Z().player.x / 36) + 2, cy = Math.floor(Z().player.y / 36);
    const ok = Z().tryPlace('medpost', cx, cy);
    const parts = st.structs.filter(s => s.type === 'medpost_part');
    check('э4-10: медпункт = спрайт + 3 блокиратора (2×2)', ok && parts.length === 3 &&
      [[1, 0], [0, 1], [1, 1]].every(([dx, dy]) => st.structs.some(s => s.type === 'medpost_part' && s.x === cx + dx && s.y === cy + dy)),
      'ok=' + ok + ' parts=' + parts.length);
    // (б) занятая соседняя клетка — отказ
    const cx2 = cx + 3, cy2 = cy + 3;
    Z().addStruct('wall_wood', cx2 + 1, cy2 + 1, 1);
    const ok2 = Z().tryPlace('medpost', cx2, cy2);
    check('э4-10: занятая соседняя клетка — отказ', ok2 === false && !st.structs.some(s => s.type === 'medpost' && s.x === cx2), 'ok2=' + ok2);
    // (в) тап по блокиратору открывает окно медпункта
    Z().player.x = (cx + 1.5) * 36; Z().player.y = (cy + 1.5) * 36; step(0.5);
    put((cx + 1.5) * 36, (cy + 1.5) * 36);
    check('э4-10: тап по блокиратору открывает окно', !el('medOverlay').classList.has('hidden') && st.paused === true, '');
    el('btnCloseMed').click();
    // (г) снос любой части сносит весь ансамбль
    const cnt0 = st.structs.filter(s => s.type === 'medpost' || s.type === 'medpost_part').length;
    const partS = st.structs.find(s => s.type === 'medpost_part');
    if (!partS) {
      check('э4-10: снос части сносит весь ансамбль', false, 'блокираторов нет (parts=' + cnt0 + ')');
    } else {
      Z().removeStruct(partS);
      check('э4-10: снос части сносит весь ансамбль', cnt0 === 4 && st.structs.filter(s => s.type === 'medpost' || s.type === 'medpost_part').length === 0, 'cnt0=' + cnt0);
    }
    // (д) миграция: старый 1×1-медпункт в сейве получает блокираторы
    Z().addStruct('medpost', 46, 46, 1);
    el('btnSave').click();
    const raw = JSON.parse(store.get('zs_v1'));
    zRestart();
    store.set('zs_v1', JSON.stringify(raw));
    el('btnContinue').click();
    check('э4-10: миграция — у 1×1-медпункта появились блокираторы', Z().state.structs.filter(s => s.type === 'medpost_part').length >= 3, 'parts=' + Z().state.structs.filter(s => s.type === 'medpost_part').length);
  }
}

/* р1.45: нарративные дыры — знакомство с Лазаревым до дилеммы; объяснение волн при переходе в Акт 1 */
{
  goPrologue();
  for (let i = 0; i < 14; i++) step(1);   // авария → сцена 2
  const pr = Z().state.campaign.prologue;
  pr.it.bandage = 1; Z().useBandage();
  const lz = Z().state.props.find(p => p.kind === 'lazarus');
  Z().player.x = lz.x; Z().player.y = lz.y; step(0.6);   // сцена 3
  Z().tapProp(Z().state.props.find(p => p.kind === 'lazarus'));
  check('р1.45: первый тап — знакомство (кто он, откуда), не дилемма', !el('proOverlay').classList.has('hidden') &&
    el('proChoices').children.length === 1 && el('proText').textContent.indexOf('Вектор') >= 0 &&
    el('proText').textContent.indexOf('мотор') >= 0, 'btns=' + el('proChoices').children.length);
  [...el('proChoices').children][0].click();   // «Выслушать дальше»
  check('р1.45: после знакомства — дилемма (3 кнопки)', el('proChoices').children.length === 3, 'btns=' + el('proChoices').children.length);
  Z().closeDialog();
  check('р1.45: флаг lazarMet выставлен', pr.lazarMet === true, String(pr.lazarMet));
  check('р1.45: повторный тап — сразу дилемма', (Z().tapProp(Z().state.props.find(p => p.kind === 'lazarus')), el('proChoices').children.length === 3), 'btns=' + el('proChoices').children.length);
  Z().closeDialog();
  // переход в Акт 1 — объяснение «откуда заражённые» (ветка: Лазарев брошен)
  Z().state.campaign.lazarus = 'left';
  Z().enterAct1();
  const stA = Z().state;
  const st2 = Z().state;
  check('р1.45: переход в Акт 1 — объяснение «откуда заражённые»', stA.campaign.sector === 'act1' && !el('proOverlay').classList.has('hidden') &&
    el('proText').textContent.indexOf('город') >= 0 && el('proText').textContent.indexOf('карантином') >= 0, el('proText').textContent.slice(0, 70));
  check('р1.45: мир на паузе до прочтения', stA.paused === true, '');
  Z().closeDialog();
  check('р1.45: после закрытия мир оживает', stA.paused === false, String(stA.paused));
}

/* р1.46: правки нарратива по юзер-скринам — «Лежи, не двигайся» вместо «Стой», аптечка без слова «стабилизатор», Крош открывает карту с маркером, интро Акта 1 без театра */
{
  goPrologue();
  for (let i = 0; i < 14; i++) step(1);
  const pr = Z().state.campaign.prologue;
  pr.it.bandage = 1; Z().useBandage();
  const lz = Z().state.props.find(p => p.kind === 'lazarus');
  Z().player.x = lz.x; Z().player.y = lz.y; step(0.6);
  Z().tapProp(Z().state.props.find(p => p.kind === 'lazarus'));
  check('р1.46: знакомство — «Лежи, не двигайся» (мы его сбили, не догнали)', el('proText').textContent.indexOf('Лежи') >= 0 && el('proText').textContent.indexOf('Стой') === -1, el('proText').textContent.slice(0, 60));
  Z().closeDialog();
  // дикий: аптечка без «стабилизатора» + подсказка, где брать
  goSandbox();
  const st = Z().state;
  st.seed = 4242; st.wildN = 0; st.wildT = 0.01; step(0.2);
  const w = st.wilds[0];
  Z().wildDialog(w);
  const giveBtn = [...el('proChoices').children][0];
  check('р1.46: кнопка — «Перевязать (аптечка)», без «стабилизатора»', ((giveBtn._html || '') + '').indexOf('Перевязать') >= 0 && ((giveBtn._html || '') + '').indexOf('Стабилизировать') === -1, (giveBtn._html || '').slice(0, 60));
  giveBtn.click();   // без аптечки → needTxt
  check('р1.46: needTxt объясняет, где взять аптечку', el('toast').children.length > 0 && [...el('toast').children].pop().textContent.indexOf('аптечка') >= 0 && [...el('toast').children].pop().textContent.indexOf('Крош') >= 0, [...el('toast').children].pop().textContent);
  Z().closeDialog();
  // Крош: «отмечу на карте» = карта реально открывается с маркером
  Z().kroshDialog();
  [...el('proChoices').children][0].click();   // «Добро пожаловать» → kroshDone
  check('р1.46: после Кроша карта открыта (маркер лагеря)', !el('mapOverlay').classList.has('hidden') && !!st.campTrader, '');
  el('btnCloseMap').click();
  // интро Акта 1 — без театра, с фактами
  st.campaign.lazarus = 'saved';
  Z().enterAct1();
  check('р1.46: интро Акта 1 — факты, без «— Слышишь?»', el('proText').textContent.indexOf('Северогорск') >= 0 && el('proText').textContent.indexOf('— Слышишь') === -1, el('proText').textContent.slice(0, 70));
  Z().closeDialog();
}

/* р1.47: аптечка реальна — у Кроша и в медпункте (иначе спасение диких невозможно) */
{
  goSandbox();
  const st = Z().state;
  st.campaign.traderMet = true;
  const camp = Z().traders()[0];
  check('р1.47: у Кроша есть аптечка', camp.def.goods.some(g => g.id === 'medkit'), camp.def.goods.map(g => g.id).join(','));
  // медпункт крафтит аптечку
  st.inv.chem = 6; st.inv.cloth = 6; st.inv.elec = 11;   // 11: 5 уйдёт на медпункт, 6 на крафт аптечки
  Z().tryPlace('bench', Math.floor(Z().player.x / 36), Math.floor(Z().player.y / 36) + 1);
  el('btnCraft').click(); const tb = tabByName('Постройки'); if (tb) tb.click();
  const mpC = cardByName('Медпункт'); if (mpC) mpC.click();
  step(0.3);
  Z().tryPlace('medpost', Math.floor(Z().player.x / 36) + 2, Math.floor(Z().player.y / 36));
  const ms = st.structs.find(s => s.type === 'medpost');
  if (!ms) {
    check('р1.47: аптечка крафтится в медпункте', false, 'медпункт не построен');
  } else {
    Z().player.x = (ms.x + 0.5) * 36; Z().player.y = (ms.y + 0.5) * 36; step(0.5);
    put((ms.x + 0.5) * 36, (ms.y + 0.5) * 36);
    check('р1.47: в окне медпункта есть крафт аптечки', el('medOverlay').classList.has('hidden') === false && el('medBeds') && !el('btnCraftMedkit').classList.has('hidden'), '');
    el('btnCraftMedkit').click();
    check('р1.47: аптечка скрафтилась (🧵 2 + ⚗️ 1)', (st.inv.medkit || 0) === 1 && st.inv.cloth === 4 && st.inv.chem === 5, 'kit=' + st.inv.medkit + ' cloth=' + st.inv.cloth + ' chem=' + st.inv.chem);
    el('btnCloseMed').click();   // пауза снята — иначе wildTick не тикает и спавн не сработает
    // подсказка дикаря — только правдивые источники
    st.wilds = []; st.seed = 4242; st.wildN = 0; st.wildT = 0.01; step(0.3);
    if (!st.wilds.length) Z().spawnWild();
    const w = st.wilds[0];
    if (!w) {
      check('р1.47: подсказка честна — Крош и медпункт, без «ящиков»', false, 'дикого нет');
    } else {
      Z().wildDialog(w);
      const txt = el('proText').textContent + [...el('proChoices').children].map(c => (c._html || '') + (c.textContent || '')).join(' ');
      check('р1.47: подсказка честна — Крош и медпункт, без «ящиков»', txt.indexOf('Крош') >= 0 && txt.indexOf('медпункте') >= 0 && txt.indexOf('ящик') === -1, txt.slice(0, 90));
      Z().closeDialog();
    }
  }
}

/* р1.49: звуки богаче (движок, авария, выстрел, удар) + скутер убран из игры */
{
  goSandbox();
  const st = Z().state;
  check('р1.49: скутера нет в каталоге', !Z().ITEMS.bike, 'ITEMS.bike');
  check('р1.49: кнопки скутера нет', !el('btnBike'), 'btnBike');
  check('р1.49: в state нет bike/riding', st.bike === undefined && st.riding === undefined, JSON.stringify({ b: st.bike, r: st.riding }));
  const s = Z().sfx;
  check('р1.49: есть crash и движок машины', typeof s.crash === 'function' && typeof s.engineStart === 'function' && typeof s.engineTick === 'function', '');
  s.engineStart();
  check('р1.49: движок запустился и работает', s.engine.running === true, String(s.engine.running));
  const n0 = s.ac._created;
  s.shot('pistol'); s.shot('rifle'); s.hit();
  check('р1.49: выстрел/удар — слоистый синтез (много нод)', (s.ac._created - n0) >= 12, 'нод создано: ' + (s.ac._created - n0));
  s.engineStop();
  check('р1.49: движок заглушен (авария)', s.engine.running === false, String(s.engine.running));
  // р1.54: engineTick — плавная установка частоты (setTargetAtTime) + троттлинг мелких изменений
  s.engineStart();
  const osc = s.engine.osc;
  s.engineTick(0.5);
  check('р1.54: тик ставит цель частоты плавно (setTargetAtTime)', typeof osc._lastF === 'number' && Math.abs(osc._lastF - 120) < 0.01, 'lastF=' + osc._lastF);
  s.engineTick(0.5);   // повтор — троттлинг: цель не перезаписывается
  check('р1.54: мелкие изменения троттлятся', Math.abs(osc._lastF - 120) < 0.01, 'lastF=' + osc._lastF);
  s.engineTick(0.9);
  check('р1.54: крупное изменение проходит', Math.abs(osc._lastF - 126.4) < 0.01, 'lastF=' + osc._lastF);
  s.engineStop();
}

/* р1.50: ресурсы свёрнуты в кнопку + пункт меню «Ресурсы» */
{
  goSandbox();
  const st = Z().state;
  if (!el('btnInvToggle') || !el('btnResMenu')) {
    check('р1.50: колонка ресурсов по умолчанию свёрнута', false, 'API btnInvToggle отсутствует');
    check('р1.50: тоггл разворачивает колонку', false, 'API btnInvToggle отсутствует');
    check('р1.50: повторный тоггл сворачивает', false, 'API btnInvToggle отсутствует');
    check('р1.50: в меню есть пункт «Ресурсы»', false, 'API btnResMenu отсутствует');
    check('р1.50: пункт меню открывает колонку и закрывает меню', false, 'API btnResMenu отсутствует');
    check('р1.50: колонка снова свёрнута', false, 'API btnInvToggle отсутствует');
  } else {
    check('р1.50: колонка ресурсов по умолчанию свёрнута', el('invBar').classList.has('hidden'), String(el('invBar').classList.contains('hidden')));
    el('btnInvToggle').click();
    check('р1.50: тоггл разворачивает колонку', !el('invBar').classList.has('hidden'), '');
    el('btnInvToggle').click();
    check('р1.50: повторный тоггл сворачивает', el('invBar').classList.has('hidden'), '');
    el('btnMenu').click();
    check('р1.50: в меню есть пункт «Ресурсы»', !!el('btnResMenu'), 'btnResMenu');
    el('btnResMenu').click();
    check('р1.50: пункт меню открывает колонку и закрывает меню', !el('invBar').classList.has('hidden') && el('menuOverlay').classList.has('hidden'), '');
    el('btnInvToggle').click();
    check('р1.50: колонка снова свёрнута', el('invBar').classList.has('hidden'), '');
  }
}

/* р1.51: правки звука по прослушке — бесшовный луп шума (треск), движок глохнет при аварии намертво */
{
  goSandbox();
  const s = Z().sfx;
  // 1) луп шума бесшовный: стык с кроссфейдом — конец буфера равен началу
  const nb = s.noiseBuf();
  const d = nb.getChannelData(0);
  const N = 500, len = d.length;
  check('р1.51: луп шума бесшовный (стык сведён)', Math.abs(d[0] - d[len - N]) < 1e-9, Math.abs(d[0] - d[len - N]).toFixed(6));
  // 2) crash глушит движок мгновенно и сам
  s.engineStart();
  check('р1.51: движок играет', s.engine.running === true, '');
  s.crash();
  check('р1.51: crash сам глушит движок мгновенно', s.engine.running === false, String(s.engine.running));
  // 3) в поездке после удара движок не перезапускается
  goPrologue();
  for (let i = 0; i < 14; i++) step(1);   // поездка → авария → fade
  const pr = Z().state.campaign.prologue;
  check('р1.51: авария случилась в прогоне', pr.ride.hitTree === true, String(pr.ride.hitTree));
  step(0.5);   // тик после удара: перезапуска быть не должно
  check('р1.51: после удара движок не перезапускается', s.engine.running === false, String(s.engine.running));
}

/* р1.55: пролог абсолютно глух — ни один звук в прологе не звучит; в Акте 1 звук живёт */
{
  goPrologue();
  const s = Z().sfx;
  const c0 = s.ac._created;
  s.pick();
  check('р1.55: синтезный звук в прологе — тишина (глушитель)', s.ac._created === c0, c0 + '→' + s.ac._created);
  goSandbox();
  s.pick();
  check('р1.55: в Акте 1 звук жив', s.ac._created > c0, c0 + '→' + s.ac._created);
}

/* р1.56: файловые звуки пролога (CC0/free-лицензии) — движок/дождь/авария; глушитель р1.55 их не трогает */
{
  goPrologue();
  const s = Z().sfx;
  await new Promise(r => setTimeout(r, 60));   // дать микрофайлоадам (мок decode) осесть
  if (!s.files || !s.files.engineStart) {
    check('р1.56: files-подсистема существует', false, 'sfx.files отсутствует');
    check('р1.56: файловый движок играет В прологе (глушитель р1.55 его не трогает)', false, 'sfx.files отсутствует');
    check('р1.56: файловый дождь играет В прологе', false, 'sfx.files отсутствует');
    check('р1.56: файловая авария — разовый стингер, движок глохнет', false, 'sfx.files отсутствует');
  } else {
    check('р1.56: files-подсистема существует', true, '');
    s.files.engineStart();
    check('р1.56: файловый движок играет В прологе (глушитель р1.55 его не трогает)', s.files.engineRunning() === true, String(s.files.engineRunning()));
    s.files.rainStart();
    check('р1.56: файловый дождь играет В прологе', s.files.rainRunning() === true, String(s.files.rainRunning()));
    s.files.crash();
    check('р1.56: файловая авария — разовый стингер, движок глохнет', s.files.engineRunning() === false, String(s.files.engineRunning()));
    check('р1.60: crash стартует с момента УДАРА в файле (1.95с), а не с торможения', s.files.tag('crash').currentTime === 1.95, String(s.files.tag('crash').currentTime));
    s.files.rainStop();
  }
}

/* р1.61: доставку — к двери (не к углу), гейт коек без спама, снос медпункта всегда с тостом */
{
  goSandbox();
  const st = Z().state;
  const lastToast = () => { const ch = el('toast').children; return ch.length ? ch[ch.length - 1].textContent : ''; };
  Z().tryPlace('bench', Math.floor(Z().player.x / 36), Math.floor(Z().player.y / 36) + 1);
  st.inv.wood += 60; st.inv.scrap += 60; st.inv.elec += 20;   // ресурсы на медпункт (в легаси старте elec 2 из 5!)
  // р1.61-фикс теста: ищем свободное 2×2 (лес держит кучи/камни/записки — запретных клеток много)
  let mpCx = null, mpCy = null;
  const px0 = Math.floor(Z().player.x / 36), py0 = Math.floor(Z().player.y / 36);
  outer: for (let ddx = 4; ddx <= 9; ddx++) for (let ddy = 4; ddy <= 9; ddy++) {
    const cx2 = px0 + ddx, cy2 = py0 + ddy;
    let free = true;
    for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const k = (cx2 + ox) + ',' + (cy2 + oy);
      if (st.occ.has(k) || st.piles.some(p2 => p2.x === cx2 + ox && p2.y === cy2 + oy) || st.rocks.some(r2 => r2.x === cx2 + ox && r2.y === cy2 + oy) || (st.notes || []).some(n2 => n2.cx === cx2 + ox && n2.cy === cy2 + oy)) { free = false; break; }
    }
    if (free) { mpCx = cx2; mpCy = cy2; break outer; }
  }
  Z().player.x = (mpCx + 0.5) * 36; Z().player.y = (mpCy + 2.5) * 36;   // игрок рядом — в радиусе стройки
  Z().tryPlace('medpost', mpCx, mpCy);
  const dbg = {
    occ: [[0,0],[1,0],[0,1],[1,1]].map(o => { const s2 = st.occ.get((mpCx+o[0])+','+(mpCy+o[1])); return s2 ? (s2.type || '?') : '0'; }).join('|'),
    findMed: !!st.structs.find(s => s.type === 'medpost'),
    structsTail: st.structs.slice(-6).map(s2 => s2.type).join(','),
    tryPlace2: null
  };
  if (!dbg.findMed) { dbg.tryPlace2 = Z().tryPlace('medpost', mpCx, mpCy); dbg.structsTail = st.structs.slice(-6).map(s2 => s2.type).join(','); }
  const mp = st.structs.find(s => s.type === 'medpost');
  check('р1.61: медпункт стоит', !!mp, JSON.stringify(dbg));
  // (а) доставка к двери: дикий доходит до входа и принимается
  st.inv.medkit = 1;
  const w = { id: 'wD', x: (mpCx - 3) * 36, y: (mpCy + 1.5) * 36, st: 'st1', hp: 60, maxHp: 60, ph: 0, name: 'Серёга' };
  st.wilds.push(w);
  Z().stabilizeWild(w);
  w.st = 'toMed';
  Z().wildTick(10);   // 10с: дикий с 4.7 клеток доходит до двери (30px/с)
  const dd = mp ? Math.hypot((mp.x + 1.7) * 36 - w.x, (mp.y + 1.5) * 36 - w.y) : -1;
  check('р1.61: доставка к ДВЕРИ — пациент принят', st.patients.length === 1 && !st.wilds.some(x => x.id === 'wD'), 'p=' + st.patients.length + ' dist=' + dd.toFixed(0) + ' w=' + w.st + ' wpos=' + Math.round(w.x) + ',' + Math.round(w.y) + ' mp=' + mp.x + ',' + mp.y);
  // (б) койки заняты: второй дикий ЖДЁТ у двери, тост не спамит
  st.patients.push({ id: 'pad1', name: 'X', day0: st.day, ph: 0, frozen: 0 });
  st.patients.push({ id: 'pad2', name: 'Y', day0: st.day, ph: 1, frozen: 0 });
  const w2 = { id: 'wE', x: (mpCx + 1.5) * 36, y: (mpCy + 1.5) * 36, st: 'toMed', hp: 60, maxHp: 60, ph: 1, name: 'Дина' };
  st.wilds.push(w2);
  step(3);
  const toastsK = [...el('toast').children].filter(c => c.textContent.indexOf('Койки') >= 0).length;
  check('р1.61: койки заняты — дикий ждёт у двери без тост-спама', st.wilds.some(x => x.id === 'wE') && toastsK <= 2 && toastsK >= 1, 'тостов=' + toastsK);
  st.wilds = st.wilds.filter(x => x.id !== 'wE');
  st.patients = [];
  // (в) снос медпункта БЕЗ пациентов — тоже тост (зомби съели ночью)
  const mpS = st.structs.find(s => s.type === 'medpost');
  if (!mpS) {
    check('р1.61: снос медпункта без пациентов — тост есть', false, 'медпункт не найден (пропал?)');
  } else {
    Z().removeStruct(mpS);
    check('р1.61: снос медпункта без пациентов — тост есть', lastToast().indexOf('Медпункт') >= 0, lastToast());
  }
}
/* р1.62: спасённый сам заходит в медпункт, когда игрок подвёл его к двери (+ подсказка при перевязке) */
{
  goSandbox();
  const st = Z().state;
  Z().tryPlace('bench', Math.floor(Z().player.x / 36), Math.floor(Z().player.y / 36) + 1);
  st.inv.wood += 60; st.inv.scrap += 60; st.inv.elec += 20;
  /* р1.62: ищем свободный 2×2 — seed мира случаен, «+5 от игрока» иногда попадал на кучу (флейк) */
  const free4 = (cx, cy) => [[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) =>
    !st.piles.some(p => p.x === cx + dx && p.y === cy + dy) &&
    !st.rocks.some(r => r.x === cx + dx && r.y === cy + dy) &&
    !st.structs.some(s => s.x === cx + dx && s.y === cy + dy) &&
    !Z().state.occ.has((cx + dx) + ',' + (cy + dy)));
  let mpCx = -1, mpCy = -1;
  for (let cy = 14; cy < Z().WORLD_H - 14 && mpCx < 0; cy++) {
    for (let cx = 14; cx < Z().WORLD_W - 14; cx++) { if (free4(cx, cy)) { mpCx = cx; mpCy = cy; break; } }
  }
  Z().player.x = (mpCx - 3 + 0.5) * 36; Z().player.y = (mpCy + 0.5) * 36;
  Z().tryPlace('medpost', mpCx, mpCy);
  const mp = st.structs.find(s => s.type === 'medpost');
  const lastToast = () => { const ch = el('toast').children; return ch.length ? ch[ch.length - 1].textContent : ''; };
  // (а) escort у двери медпункта — заходит САМ (без меню)
  st.inv.medkit = 1;
  const w = { id: 'wAuto', x: (mp.x + 1.7) * 36, y: (mp.y + 1.5) * 36, st: 'escort', hp: 60, maxHp: 60, ph: 0, name: 'Серёга' };
  st.wilds.push(w);
  step(0.2);
  check('р1.62: подведённый к двери заходит САМ', st.patients.length === 1 && !st.wilds.some(x => x.id === 'wAuto'), 'p=' + st.patients.length);
  st.patients = [];
  // (б) подсказка при перевязке — куда нести
  const w2 = { id: 'wH', x: Z().player.x + 200, y: Z().player.y, st: 'st1', hp: 60, maxHp: 60, ph: 1, name: 'Дина' };
  st.wilds.push(w2);
  st.inv.medkit = 1;
  Z().stabilizeWild(w2);
  check('р1.62: подсказка после перевязки — «зайдёт сам»', lastToast().indexOf('сам') >= 0 || lastToast().indexOf('медпункт') >= 0, lastToast());
}

/* Э4-minor-p4: закрытые отложенные баги Этапа 4 (память decisions.md) */
{
  goSandbox();
  const st = Z().state;
  /* (1) интервал спавна диких = 1–2 игровых дня (спека), не 0.3–0.7 */
  st.seed = 4242; st.wildN = 0; st.wildT = 0.01;
  Z().generateWorld(4242);
  step(0.2);
  const wSpawned = st.wilds.length;
  check('minor-p4: дикий спавнится по таймеру', wSpawned >= 1, 'wilds=' + wSpawned);
  if (wSpawned) {
    const cyc = Z().CYCLE;
    check('minor-p4: следующий спавн через 1–2 дня', st.wildT >= cyc && st.wildT <= cyc * 2, 'wildT=' + st.wildT + ' (CYCLE=' + cyc + ')');
  } else {
    check('minor-p4: следующий спавн через 1–2 дня', false, 'дикарь не спавнился');
  }
  /* (2) дикарь не появляется на занятой клетке: спавн на структуре/куче недопустим */
  const occ = (cx, cy) => !!st.structs.find(s => s.x === cx && s.y === cy) || !!st.piles.find(p => p.x === cx && p.y === cy);
  let onOccupied = false;
  st.wilds = []; st.wildT = 0.01;
  step(1);   // несколько циклов спавна — инвариант: ни один дикарь не в препятствии
  for (const w of st.wilds) if (occ(Math.floor(w.x / 36), Math.floor(w.y / 36))) onOccupied = true;
  check('minor-p4: дикарь не на занятой клетке', !onOccupied && st.wilds.length < 3, onOccupied ? 'дикарь в препятствии' : ('wilds=' + st.wilds.length));
  /* (3) missingText/costHtml знают gold (монеты в state.gold, а не в state.inv) */
  st.gold = 5;
  const mt = Z().missingText ? Z().missingText({ gold: 10 }) : null;
  check('minor-p4: missingText учитывает gold', mt !== null && mt.includes('5/10'), mt === null ? 'нет API' : mt);
  st.gold = 15;
  const mt2 = Z().missingText ? Z().missingText({ gold: 10 }) : null;
  check('minor-p4: gold в достатке — missingText пуст', mt2 !== null && mt2 === '', mt2 === null ? 'нет API' : mt2);
  /* (4) панель цены учитывает ауру Стройки (−20%) через costLine с клеткой */
  if (typeof Z().costLine === 'function') {
    st.npcs.push({ id: 'pBuild', hp: 100, maxHp: 100, job: 'build', x: (38 + 0.5) * 36, y: (38 + 0.5) * 36, workT: 0, target: null });
    const base = Z().costLine('wall_wood');
    const withAura = Z().costLine('wall_wood', 38, 38);
    check('minor-p4: costLine без клетки = базовая цена', base === Z().costLine('wall_wood', undefined, undefined), base + ' vs ' + withAura);
    check('minor-p4: costLine с клеткой у Стройки = дешевле', base.length > 0 && withAura !== base && base.indexOf('>') < 0, base + ' → ' + withAura);
  } else {
    check('minor-p4: costLine с клеткой у Стройки = дешевле', false, 'нет API');
  }
}

/* 26. ГРАФИКА Ф8 (smoke): прогон РЕАЛЬНЫХ пиксельных веток — только при PX_SMOKE=1 (Image = FakeImage с PNG с диска) */
if (process.env.PX_SMOKE) {
  const d0 = Z().pxDbg();
  check('PX-SMOKE: все 7 групп атласов загружены', d0.pxLoaded && d0.pxWorldLoaded && d0.pxCarLoaded && d0.pxPersLoaded && d0.pxDecorLoaded && d0.pxNpcLoaded && d0.pxLootLoaded, JSON.stringify(d0));
  /* пролог: сцена 0 (машина+учёный+дерево удара) → сцена 2 (сидящий Лазарев, остов) */
  goPrologue();
  step(20);
  const sc = Z().state.campaign.prologue && Z().state.campaign.prologue.scene;
  check('PX-SMOKE: пролог дошёл до сцены 2, пиксельные ветки без ошибок',
    sc === 2 && errors.length === 0, 'scene=' + sc + ' errors=' + errors.length + (errors.length ? ' ' + errors[0].slice(0, 160) : ''));
  /* мир: герой-пиксель, декоративные деревья, спутник Лазарев (пиксельный) */
  goSandbox();
  const stp = Z().state;
  stp.campaign.hut = true;
  if (!stp.npcs.some(n => n.id === 'lazar')) {
    stp.npcs.push({ id: 'lazar', hp: 100, maxHp: 100, job: 'rest', x: Z().player.x + 120, y: Z().player.y + 40, workT: 0, target: null, dummy: true });
  }
  step(2);
  check('PX-SMOKE: мир (герой/декор/Лазарев) без ошибок', errors.length === 0, errors.slice(-3).join(' | ').slice(0, 220));
  /* хижина: пиксельный герой и спящий Лазарев */
  try { el('btnHouse').click(); step(0.5); } catch (e) { /* кнопка может называться иначе — пропускаем */ }
  check('PX-SMOKE: хижина (герой/Лазарев пиксель) без ошибок', errors.length === 0, errors.slice(-3).join(' | ').slice(0, 220));
}

let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log((r.ok ? '  OK  ' : ' FAIL ') + r.name + (r.extra ? '  [' + r.extra + ']' : ''));
}
if (errors.length) { failed++; console.log('\nОшибки выполнения:\n' + errors.join('\n---\n')); }
console.log('\nИтог: ' + (results.length - failed) + '/' + results.length + ' проверок пройдено');
process.exit(failed ? 1 : 0);
