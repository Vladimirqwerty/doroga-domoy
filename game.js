/* ============================================================
   ЗОМБИ-ПЕСОЧНИЦА — мобильная survival-песочница (вид сверху)
   Ванильный JS, без внешних зависимостей. Работает офлайн (PWA).
   ============================================================ */
(function () {
  'use strict';

  /* ==================== КОНСТАНТЫ ==================== */
  const TILE = 36;
  const WORLD_W = 72, WORLD_H = 72;   // карта расширена с 64×64
  const WORLD_PX = WORLD_W * TILE;
  const CX = WORLD_W / 2, CY = WORLD_H / 2;
  let DAY_LEN = 165, NIGHT_LEN = 85, CYCLE = DAY_LEN + NIGHT_LEN;
  /* р1.9/р1.16: потолок зависит от дня — «это же только пролог»: ранние дни тихие,
     к 4-му дню днём 22, к 8-му ночью 55; далёкие деспаунятся */
  const MAX_Z_DAY = 22, MAX_Z_NIGHT = 55;
  const maxZ = () => {
    const base = isNight()
      ? Math.min(MAX_Z_NIGHT, 12 + state.day * 6)
      : Math.min(MAX_Z_DAY, 6 + state.day * 4);
    /* ГФ8.15: в Акте 1 заражённых вдвое меньше (юзер: перебор) */
    return (state.campaign && state.campaign.act1) ? Math.max(4, Math.round(base * 0.5)) : base;
  };
  const SAVE_KEY = 'zs_v1';
  const CACHE_LABEL = 'v52';   /* ГФ18b: показываем в меню — сверка обновлений (правило: bump при каждом деплое кода) */
  const PLAYER_SPEED = 168, BUILD_RANGE = 195;
  const MELEE_DMG = 46, MELEE_RANGE = 68, MELEE_CD = 0.42;
  const HIT_STOP_T = 0.07, HIT_STOP_SCALE = 0.15;   // V: стоп-кадр на тяжёлых киллах
  const SHOT_DMG = 34, SHOT_CD = 0.30, BULLET_SPEED = 600;
  const TURRET_DMG = 19, TURRET_CD = 0.55, TURRET_RANGE = 280;
  const Z_RADIUS = 12;

  /* ==================== РЕСУРСЫ ==================== */
  const RES = {
    wood:  { n: 'Дерево', i: '🪵', c: '#c08a4e' },
    scrap: { n: 'Металл', i: '⚙', c: '#b9c2c9' },
    cloth: { n: 'Ткань', i: '🧵', c: '#d8cfc0' },   /* р1.35: медикаменты/тряпичная броня — из ткани, не из дерева/металла */
    elec:  { n: 'Электроника', i: '🔋', c: '#7ee0d0' },
    food:  { n: 'Еда', i: '🥫', c: '#c8e06a' },
    ammo:  { n: 'Патроны', i: '📦', c: '#e0b062' },
    /* R3: сплав — торгуется; изотоп УБРАН из игры (юзер, 2026-12-30) — ячейка сейва остаётся пустой */
    alloy: { n: 'Сплав', i: '🔩', c: '#9fb3c8' },
    chem:    { n: 'Химикаты', i: '⚗️', c: '#7fd4f0' },   /* Э4: препараты (антибиотик/сыворотка); ⚗️ — 🧪 занята перком «Лаборант» */
    /* R3: валюта. Лежит не в инвентаре, а в state.gold — но чип рисуется из этого каталога */
    gold:  { n: 'Монеты', i: '🪙', c: '#f0c05a' }
  };

  /* ==================== ПОСТРОЙКИ И ПРЕДМЕТЫ ==================== */
  const ITEMS = {
    wall_wood:  { n: 'Деревянная стена', cat: 'walls', cost: { wood: 10 }, hp: 150, solid: 1,
                  d: 'Дёшево, ставится быстро. Основной материал стен.' },
    /* р1.22: хижина — сюжетная структура, база Акта 1; 3×3 клетки (соседей блокируют hut_part);
       hidden = не крафтится, в панели стройки её нет */
    hut:        { n: 'Хижина', cat: 'story', hp: 600, solid: 1, hidden: 1,
                  d: 'Большой сруб в лесу. Пахнет дымом — кто-то жил здесь недавно.' },
    hut_part:   { n: 'Сруб', cat: 'story', hp: 600, solid: 1, hidden: 1, d: 'Стена хижины.' },
    wall_metal: { n: 'Металл. стена', cat: 'walls', cost: { scrap: 12 }, hp: 430, solid: 1, req: 'bench',
                  d: 'Держит долгие натиски. Прочность в 3 раза выше.' },
    /* R3: топ-оборона. Сплав покупается у торговцев за монеты — обычным сбором не достать */
    wall_concrete: { n: 'Бетонная стена', cat: 'walls', cost: { scrap: 25, alloy: 1 }, hp: 900, solid: 1, req: 'forge',
                  d: 'Прочность 900. Нужен 🔩 Сплав — продаёт Крош в лагере.' },
    door:       { n: 'Дверь', cat: 'walls', cost: { wood: 8, scrap: 5 }, hp: 190, solid: 1, req: 'bench',
                  d: 'Проём в стене. Закрой его — и ночь станет легче.' },
    car_wreck:  { n: 'Остов машины', cat: 'walls', cost: {}, hp: 1200, solid: 1, hidden: 1,
                  d: 'Твой дом теперь. Хаб стадий: Остов → Каркас → На колёсах → Броневик.' },
    trap:       { n: 'Ловушка', cat: 'def', cost: { scrap: 6 }, hp: 80, req: 'forge',
                  d: 'Жжёт зомби, которые на неё наступают. Энергия не нужна.' },
    turret:     { n: 'Турель', cat: 'def', cost: { scrap: 16, elec: 10 }, hp: 170, solid: 1, power: -6, req: 'power_st',
                  d: 'Стреляет сама. Нужно 6 ⚡ — держи её в сети с панелью.' },
    lamp:       { n: 'Лампа', cat: 'def', cost: { elec: 5 }, hp: 70, power: -2, req: 'power_st',
                  d: 'Свет в радиусе и защита от ночных тварей. Нужно 2 ⚡.' },
    solar:      { n: 'Солнечная панель', cat: 'power', cost: { elec: 10, scrap: 8 }, hp: 100, power: 10, req: 'power_st',
                  d: '+10 ⚡ только днём. Ставь на открытом месте.' },
    generator:  { n: 'Генератор', cat: 'power', cost: { scrap: 20 }, hp: 220, power: 14, fuel: 'wood', req: 'power_st',
                  d: '+14 ⚡ в любое время. Ест дерево из инвентаря как топливо.' },
    /* R3: замыкает энергосистему. Изотоп продаёт Крош в лагере */
    nuclear_gen: { n: 'Ядерный генератор', cat: 'power', cost: { scrap: 40, elec: 10, chem: 2 }, hp: 260, power: 30, req: 'power_st',
                  d: '+30 ⚡ всегда, без топлива. Нужен ☢ Изотоп — продаёт Крош в лагере.' },
    /* V: прожектор — сканирующий конус света, зомби в нём теряют скорость */
    spot_light: { n: 'Прожектор', cat: 'power', cost: { scrap: 30, alloy: 2, elec: 6 }, hp: 160, power: -8, req: 'power_st', solid: 1,
                  d: 'Ночью конус света: зомби в нём медленнее на 45%. Нужна электросеть.' },
    battery:    { n: 'Аккумулятор', cat: 'power', cost: { scrap: 12, elec: 6 }, hp: 140, cap: 150, req: 'power_st',
                  d: 'Копит энергию днём и отдаёт ночью.' },
    farm:       { n: 'Ферма', cat: 'food', cost: { wood: 10, scrap: 4 }, hp: 110,
                  d: 'Даёт 1 еду каждые 5 секунд. Зомби её не едят.' },
    /* станки — открывают рецепты */
    bench:      { n: 'Верстак', cat: 'work', cost: { wood: 15, scrap: 5 }, hp: 130,
                  d: 'Открывает: металл. стены, двери, аптечки, патроны.' },
    recycler:   { n: 'Разборщик', cat: 'work', cost: { scrap: 22 }, hp: 160, req: 'bench',
                  d: 'Разбирает хлам: каждые 12 сек превращает 3 металла в 1 🔋.' },
    forge:      { n: 'Кузница', cat: 'work', cost: { scrap: 28 }, hp: 170,
                  d: 'Открывает: ловушки, турели, броню, скутер.' },
    power_st:   { n: 'Электрощитовая', cat: 'work', cost: { scrap: 20, elec: 6 }, hp: 150,
                  d: 'Открывает: панели, генераторы, аккумуляторы, лампы.' },
    radio_st:   { n: 'Рация', cat: 'work', cost: { scrap: 15, elec: 5 }, hp: 120, solid: 1,
                  d: 'Выход на выживших: радио становится подробнее, на карте виден дым костра.' },
    /* Э4: медпункт — полноценное здание 2×2 (спрайт + 3 блокиратора medpost_part); пациент лечится 2 дня */
    medpost:    { n: 'Медпункт', cat: 'builds', cost: { wood: 20, scrap: 15, elec: 5 }, hp: 400, solid: 1, req: 'bench', beds: 2,
                  d: 'Лекарства и койки. Антибиотик из ⚗️, сыворотка «Лазарь». Пациент лечится 2 дня.' },
    medpost_part: { n: 'Стена медпункта', cat: 'story', hp: 400, solid: 1, hidden: 1, d: 'Блокиратор коллизии медпункта (2×2).' },
    /* Э4: лаборатория — наука: анализ вируса, рецепт вакцины (ДНК-маркер — Акт 3) */
    lab:        { n: 'Лаборатория', cat: 'builds', cost: { scrap: 40, alloy: 10, chem: 2, gold: 1200 }, hp: 500, solid: 1, req: 'power_st',
                  d: 'Анализ вируса и вакцины. Нужны: электрощитовая, медпункт, Интеллект ≥ 3. 🪙 продаёт Крош.' },
    /* Э5: Торговый пост — стационарная лавка за золото: то, чего нет в обычном луте */
    trade_post: { n: 'Торговый пост', cat: 'builds', cost: { wood: 15, scrap: 10, gold: 500 }, hp: 260, solid: 1, req: 'bench',
                  d: 'Стационарная лавка: сплав, ткань, патроны, изотоп, химикаты. Нужна Харизма ≥ 2.' },
    /* расходники */
    medkit:     { n: 'Аптечка', cat: 'gear', cost: { cloth: 2, chem: 1 }, use: 1, req: 'bench',   /* р1.48: бинты + антисептик, электроника в аптечке нелогична */
                  d: 'Сразу +45 ❤. Тратится по нажатию.' },
    /* р1.35: медикаменты/броня — из ТКАНИ (🧵 падает с зомби, продаёт Крош), а не из дерева/металла */
    bandage:    { n: 'Бинт', cat: 'gear', cost: { cloth: 1 }, use: 1,
                  d: 'Сразу +15 ❤. Крутится вручную из тряпья — верстак не нужен.' },
    painkiller: { n: 'Обезболивающее', cat: 'gear', use: 1, hidden: 1,
                  d: 'Сразу +40 ❤. Купи у Кроша в лагере.' },
    antibiotic: { n: 'Антибиотик', cat: 'gear', use: 1, hidden: 1,
                  d: '+25 ❤, инфекция отступает. Крафт: медпункт (⚗️ 2). Крош тоже продаёт.' },
    /* Э4: сыворотка «Лазарь» — завершает лечение стадии 1; на игрока — усиленное лечение */
    serum:      { n: 'Сыворотка «Лазарь»', cat: 'gear', use: 1, hidden: 1,
                  d: 'Завершает лечение пациента мгновенно. Крафт: медпункт (💊 2 + ⚗️ 1).' },
    ammo_box:   { n: 'Патроны ×8', cat: 'gear', cost: { scrap: 3 }, use: 1, req: 'bench',
                  d: 'Сразу +8 патронов в инвентарь.' },
    repair:     { n: 'Ремонт', cat: 'gear', cost: { wood: 1, scrap: 1 }, use: 1, req: 'bench',
                  d: 'Чинит ближайшую повреждённую постройку на +80 HP.' },
    cloth_armor:{ n: 'Тряпичная броня', cat: 'gear', cost: { cloth: 6 }, use: 1, req: 'forge', armor: 0.2,
                  d: '−20% входящего урона. Носится всегда.' },
    iron_armor: { n: 'Металл. доспех', cat: 'gear', cost: { scrap: 20, alloy: 2 }, use: 1, req: 'forge', armor: 0.38,
                  d: '−38% входящего урона. Заменяет тряпичную броню.' }
  };   /* 2026-12-15: питомцы убраны из игры (юзер) — двигатель PETS/updatePet удалён */
  const CATS = [
    { id: 'walls', n: 'Стены' },
    { id: 'def', n: 'Оборона' },
    { id: 'power', n: 'Энергия' },
    { id: 'food', n: 'Еда' },
    { id: 'work', n: 'Станки' },
    { id: 'builds', n: 'Постройки' },
    { id: 'gear', n: 'Снаряжение' }
  ];   /* р1.49: скутер убран из игры (юзер) — транспорт Акта 2: броневик; 2026-12-15: питомцы убраны (юзер), медпункт/лаборатория/пост — в «Постройки» */

  /* ==================== КЛАССЫ (Character) ==================== */
  const CLASSES = {
    survivor: { n: 'Выживший', i: '🧑', d: 'Универсал: без слабых и сильных сторон.',
                 bonus: 'Старт: +15 дерева, +15 металла, +10 патронов' },
    engineer: { n: 'Инженер', i: '🔧', d: 'Специалист по энергии и технике.',
                 bonus: 'Панели +50% ⚡, аккумуляторы +50% ёмкости' },
    builder:  { n: 'Строитель', i: '🧱', d: 'Дёшево и крепко строит.',
                 bonus: 'Стены: −25% ресурсов, +25% прочности' },
    hunter:   { n: 'Охотник', i: '🎯', d: 'Максимум урона в ближнем бою.',
                 bonus: 'Урон оружия и турелей +30%' },
    medic:    { n: 'Медик', i: '💊', d: 'Держится в бою дольше всех.',
                 bonus: 'Регенерация +60%, аптечка дешевле на 30%' }
  };

  /* ==================== ХАРАКТЕРИСТИКИ (этап1) ====================
     5 черт поверх классов. За уровень: +1 очко навыка (sp) и +1 очко черты (tp).
     Влияние — множители в точках применения (strMul/perLootMul/chaMul/intMul, этап1/2). */
  const TRAIT_KEYS = ['STR', 'PER', 'END', 'CHA', 'INT'];
  const TRAIT_MAX = 10, MAX_LEVEL = 30;
  const TRAIT_STEP = { STR: 0.04, PER: 0.08, CHA: 0.05, INT: 0.05 };   // этап1/2: доля за ступень сверх 1
  const CHA_CAP = 0.2;   // потолок скидки харизмы
  const TRAITS = {
    STR: { n: 'Сила', i: '💪', d: 'Урон в ближнем бою (+4%/ступень)' },
    PER:  { n: 'Восприятие', i: '👁', d: 'Шанс лута с трупов и куч (+8%/ступень)' },
    END:  { n: 'Выносливость', i: '🫀', d: '+10 макс. HP за ступень' },
    CHA:  { n: 'Харизма', i: '🗣', d: 'Цены у торговцев (−5%/ступень, макс −20%)' },
    INT:  { n: 'Интеллект', i: '🧠', d: 'Скорость разборщика (+5%/ступень), лаборатория' }
  };

  /* ==================== ПИТОМЦЫ — убраны из игры (2026-12-15, юзер) ==================== */

  /* ==================== ЛОКАЦИИ (Locations) ==================== */
  const REGIONS = {
    city:   { n: 'Руины города', d: 'Много металла и электроники.' },
    forest: { n: 'Лес', d: 'Дерево и ягоды.' },
    fields: { n: 'Поля', d: 'Заросли еды.' },
    zone:   { n: 'Промзона', d: 'Хлам и ящики.' },
    swamp:  { n: 'Болото', d: 'Опасные твари, зато добыча богатая.' }
  };
  const REGION_MIX = {
    city:   ['rubble', 'rubble', 'crate', 'crate', 'bush', 'tree'],
    forest: ['tree', 'tree', 'tree', 'bush', 'bush', 'rubble'],
    fields: ['bush', 'bush', 'bush', 'tree', 'rubble', 'crate'],
    zone:   ['rubble', 'rubble', 'crate', 'crate', 'tree', 'bush'],
    swamp:  ['bush', 'tree', 'rubble', 'crate', 'crate', 'bush']
  };
  /* Э4: сектор Акта 1 — лес + источники химии (аптечные ящики, остовы). Химии нет в прологе/песочнице */
  /* ГФ18: medbox реже (юзер: «аптечек слишком много») */
  const ACT1_MIX = ['tree', 'tree', 'tree', 'bush', 'bush', 'rubble', 'wreckPile', 'crate'];
  function regionAt(cx, cy) {
    // неровные границы — локации не выглядят квадратами на карте
    let wob = Math.sin(cx * 0.62) * 1.5 + Math.cos(cy * 0.55) * 1.5 + Math.sin((cx - cy) * 0.33) * 1.1;
    if (wob > 3) wob = 3; else if (wob < -3) wob = -3;
    const dx = cx - CX, dy = cy - CY;
    if (Math.abs(dx) < 10 + wob && Math.abs(dy) < 10 + wob) return 'city';
    const qx = dx + wob * 1.8, qy = dy - wob * 1.8;
    if (qx < 0 && qy < 0) return 'forest';
    if (qx >= 0 && qy < 0) return 'fields';
    if (qx < 0) return 'zone';
    return 'swamp';
  }

  /* ==================== СЮЖЕТ: ЗАПИСКИ ВЫЖИВШИХ ==================== */
  /* Тексты и главы лежат в story.js — их можно править отдельно от кода. */
  const STORY = (typeof window !== 'undefined' && window.STORY) || { chapters: [], notes: [] };

  /* ==================== РЕСУРСНЫЕ ТОЧКИ ==================== */
  /* res — через сколько секунд точка восстанавливается (бесконечный ресурс) */
  const PILES = {
    rubble:  { n: '⚙ Металлолом', hp: 2, res: 10, yield: { scrap: 4 }, r: 17 },
    tree:    { n: '🪵 Дерево', hp: 3, res: 22, yield: { wood: 3 }, r: 16 },
    bush:    { n: '🍎 Ягоды', hp: 2, res: 12, yield: { food: 2 }, r: 14 },
    crate:   { n: '📦 Ящик (электроника)', hp: 2, res: 20, yield: { elec: 2 }, r: 15 },
    medbox:  { n: '🧰 Ящик медикаментов', hp: 2, res: 90, yield: { chem: 2 }, r: 15 },
    wreckPile: { n: '🚗 Хлам машины', hp: 2, res: 90, yield: { chem: 1, scrap: 2 }, r: 17 }
  };
  /* Электроника — редкий ресурс: только из ящиков. Чтобы она не кончилась,
     добавлен «Разборщик»: он перерабатывает хлам в электронику со временем. */
  const RECYCLE = { time: 12, scrap: 3, elec: 1 };

  const Z_TYPES = {
    walker: { hp: 62, spd: 38, dmg: 9,  cd: 0.95, col: '#5d8a55', r: Z_RADIUS },
    runner: { hp: 48, spd: 84, dmg: 7,  cd: 0.75, col: '#9fb04a', r: 11 },
    brute:  { hp: 240, spd: 27, dmg: 24, cd: 1.25, col: '#7b5a8a', r: 16 },
    spitter:{ hp: 74, spd: 33, dmg: 11, cd: 1.6, col: '#a08a3a', r: 13 },
    tank:   { hp: 340, spd: 22, dmg: 26, cd: 1.4, col: '#6b6b8a', r: 17, armor: 0.35 },
    raider: { hp: 150, spd: 48, dmg: 20, cd: 1.0, col: '#c05a4a', r: 13, raider: 1 }
  };

  /* ==================== УТИЛИТЫ ==================== */
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const ri = (a, b) => Math.floor(rnd(a, b + 1));
  const pick = a => a[(Math.random() * a.length) | 0];
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ==================== DOM ==================== */
  const dom = {};
  ['game', 'dayLabel', 'waveLabel', 'killLabel', 'hpFill', 'hpText', 'foodFill', 'foodText',
   'powerText', 'powerFill', 'invBar', 'joy', 'joyKnob', 'btnCraft', 'btnHarvest', 'btnAttack', 'hpMeter',
   'btnCloseBuild', 'btnEraseTool', 'buildPanel', 'buildTabs', 'buildList', 'buildHint', 'toast',
   'startOverlay', 'menuOverlay', 'helpOverlay', 'overOverlay', 'overStats', 'btnStart', 'btnContinue',
   'btnStartHelp', 'btnResume', 'btnSave', 'btnReset', 'btnMenuHelp', 'btnCloseHelp', 'btnRestart', 'btnMenu', 'btnNpcs',
   'btnHelp', 'btnSound', 'buildBar', 'buildBarText', 'btnCancelBuild', 'proTip', 'proObj',
   'mapOverlay', 'mapCanvas', 'btnCloseMap', 'btnHutMap',
   'houseOverlay', 'houseCanvas', 'btnExitHouse',
    'levelLabel', 'classLabel', 'regionLabel', 'armorLabel', 'stabChip',
   'classPick', 'meters',
   'noteChip', 'btnJournal', 'journalOverlay', 'journalList', 'journalStat', 'btnCloseJournal',
   'letterOverlay', 'letterChapter', 'letterDate', 'letterTitle', 'letterText', 'letterAuthor',
   'letterPlace', 'btnCloseLetter', 'finaleOverlay', 'finaleDay', 'finaleText', 'finaleStats',
   'proOverlay', 'proChapter', 'proDate', 'proTitle', 'proText', 'proChoices',
   'btnCloseFinale', 'charOverlay', 'charStats', 'charSlots', 'charBag', 'charBagN', 'charBagCap', 'btnChar',
   'btnCloseChar', 'skillsBar', 'skDash', 'skHeal', 'skDrone', 'skillOverlay', 'skillTree',
   'npcsOverlay', 'npcList', 'btnCloseNpcs',
   'skillPts', 'btnCloseSkills', 'traitList', 'traitPts', 'perkList',
   'tradeOverlay', 'tradeTitle', 'tradeGold', 'tradeList', 'btnCloseTrade',
   'medOverlay', 'medBeds', 'btnCraftAntib', 'btnCraftSerum', 'btnCraftMedkit', 'btnCloseMed',
   'btnInvToggle', 'btnResMenu',
   'labOverlay', 'labList', 'btnCloseLab'].forEach(id => { const e = $(id); if (e) dom[id] = e; });

  const canvas = dom.game;
  const ctx = canvas.getContext('2d', { alpha: false });
  let lightCanvas = document.createElement('canvas');
  let lctx = lightCanvas.getContext('2d');
  let W = 0, H = 0, DPR = 1;

  /* ==================== СОСТОЯНИЕ ==================== */
  let devFast = false;
  const state = {    seed: 20261124,
    t: 0, day: 1, time: 60, wave: 0, kills: 0,
    started: false, paused: false, over: false,
    cat: 'walls',
    build: null,            // { item:'wall_wood' } | null
    erase: false,
    inv: { wood: 30, scrap: 25, elec: 2, food: 8, ammo: 30, alloy: 0, isotope: 0, chem: 0 },
    piles: [], rocks: [], structs: [], zombies: [], bullets: [], parts: [], floats: [],
    npcs: [], patients: [], wilds: [], wildT: 165, wildN: 0,   // Э3/Э4: спутники, пациенты, дикие
    campSaved: [],   // Э4: отправленные в котельную
    lab: { virus: 0, vaccine: 0 },   // Э4: лаборатория — исследования
    decals: [], corpses: [], flashes: [], casings: [],   // V: транзиент-визуал, в сейв не попадает
    leaves: [], dust: [],
    occ: new Map(),
    net: { gen: 0, use: 0, cap: 0, energy: 0, powered: true },
    moveTarget: null,
    spawnT: 2,
    shake: 0,
    hitStop: 0, hitZoom: 0,   // V: таймеры кино-эффектов (транзиент)
    hint: '',
    /* прогрессия */
    cls: 'survivor', xp: 0, level: 1,
    armor: null,            // { type, reduce }
    region: 'city',
    invCollapsed: true,   // р1.50: колонка ресурсов свёрнута по умолчанию (юзер: экран не съедать)
    raidT: 40,
    /* сюжет */
    notes: [],             // записки, которые сейчас лежат на карте
    found: {},             // id записки -> true (найдена)
    radio: false,          // рация построена
    meet: null,            // точка встречи с выжившими { cx, cy }
    met: false,
    equip: { weapon: null, armor: null, trinket: null },  // R1: надетый лут
    bag: [],               // снятый/найденный лут (кап 12)
    loot: [],              // лут, лежащий на земле ({ id, x, y, def })
    lootN: 0,              // счётчик роллов лута — детерминизм для мультиплеера
    sp: 0,                 // R2: очки навыков (+1 за уровень)
    skills: { combat: 0, survival: 0, tech: 0 },  // R2: купленные узлы веток (линейно)
    traits: { STR: 1, PER: 1, END: 1, CHA: 1, INT: 1 },   // этап1: характеристики кампании
    tp: 0,                 // этап1: очки черт (+1 за уровень)
    perks: {},             // этап1: кампанейные перки (id -> true)
    campaign: {},          // этап1: флаги кампании (lazarus_saved и т.п.)
    props: [],             // этап2: тапаемые объекты пролога {id,x,y,kind,used}
    npcs: [],              // этап1: спасённые NPC на базе (наполнение — этап 3 кампании)
    abcd: { dash: 0, heal: 0, drone: 0 },  // R2: КД активных умений
    energyDebt: 0,         // R2: ⚡, потраченное умениями за тик — списывается с батарей в updatePower
    drone: null,           // R2: турель-дрон { a, t, fireT, x, y }
    gold: 0,               // R3: валюта — монеты (не ресурс инвентаря, но чип в RES-каталоге)
    /* Э5: репутация лагеря (0..100, не убывает); объект — чтобы Акт 2 добавил zone/boiler */
    rep: { camp: 0 },
    campDeliver: { day: 1, n: 0 },   // Э5: дневной лимит передач излишков { day, n }
    campAlly: null,        // Э5: союзник лагеря ночью (транзиент, в сейв не идёт)
    buyN: 0,               // R3: счётчик купленных экземпляров талисмана (у каждого свой id)
    trader: null,          // R3: открытый торговец { def, cx, cy, x, y }
    flash: 0               // вспышка от грома, затухает в render()
  };

  /* ==================== ПОГОДА ====================
     Тип погоды — чистая функция от сидя и номера полусуток:
     мир воспроизводим, сейв погоду не хранит, тесты проверяют детерминизм. */
  function weatherType(seg) {
    const r = mulberry32((state.seed ^ Math.imul(seg + 7, 2654435761)) >>> 0);
    const v = r();
    return v < 0.50 ? 'clear' : v < 0.70 ? 'rain' : v < 0.90 ? 'fog' : 'snow';
  }
  const weather = { cur: 'clear', prev: 'clear', fade: 1, seg: -1 };
  function segNow() {
    return Math.floor(((state.day - 1) * CYCLE + state.time) / (CYCLE / 2));
  }
  function updateWeather(dt) {
    const forced = prologueActive() && state.campaign.prologue.scene < 2 ? 'rain' : null;
    state.__weatherForced = forced;
    if (forced) {
      if (weather.cur !== forced) { weather.prev = weather.cur; weather.cur = forced; weather.fade = 0; }
      if (weather.fade < 1) weather.fade = Math.min(1, weather.fade + dt / 5);
      return;
    }
    const seg = segNow();
    if (seg !== weather.seg) {
      weather.seg = seg;
      const t = weatherType(seg);
      if (t !== weather.cur) { weather.prev = weather.cur; weather.cur = t; weather.fade = 0; }
    }
    if (weather.fade < 1) weather.fade = Math.min(1, weather.fade + dt / 5);
  }
  // интенсивность конкретного типа: новый нарастает, прежний тает
  function weatherAmt(type) {
    if (type === weather.cur) return weather.fade;
    if (type === weather.prev) return 1 - weather.fade;
    return 0;
  }
  function weatherLabel() {
    const a = weatherAmt('rain'), f = weatherAmt('fog'), s = weatherAmt('snow');
    if (s > 0.25) return ' ❄'; if (f > 0.25) return ' 🌫'; if (a > 0.25) return ' 🌧';
    return isNight() ? ' 🌙' : ' ☀';
  }

  /* ==================== АКТИВНЫЕ УМЕНИЯ (R2) ====================
     Тик КД и логика дрона. Дрон кружит вокруг игрока, стреляет по ближнему
     зомби (300px), пули пробивают броню (pierce=true). */
  function updateAbilities(dt) {
    for (const k in state.abcd) if (state.abcd[k] > 0) state.abcd[k] = Math.max(0, state.abcd[k] - dt);
    const d = state.drone;
    if (!d) return;
    d.t -= dt;
    if (d.t <= 0) { state.drone = null; return; }
    d.a += dt * 2.2;
    const px = player.x + Math.cos(d.a) * 46, py = player.y + Math.sin(d.a) * 46;
    d.x = px; d.y = py;
    d.fireT -= dt;
    if (d.fireT <= 0) {
      const z = nearestZombie(px, py, 300);
      if (z) {
        d.fireT = 0.8;
        const dx = z.x - px, dy = z.y - py, len = Math.hypot(dx, dy) || 1;
        shoot(px, py, px + dx / len * 100, py + dy / len * 100, 22 * dmgMul(), 'p', undefined, true);
      }
    }
  }

  /* ==================== ЛУТ (R1) ====================
     Детерминированная генерация: сид мира + номер ролла (lootN в сейве).
     Слоты: weapon(melee/pistol/rifle) / armor / trinket. Редкости: 0..3. */
  const RARITY_NAMES = ['обычное', 'улучшенное', 'продвинутое', 'элитное', 'легендарное'];   // этап1/4: 5 ступеней
  const RARITY_COL = ['#b8c2bc', '#7ec96a', '#5aa7e0', '#b07ae0', '#f0a24a'];
  const LOOT_BASES = {
    melee:   [{ n: 'Дубина', g: 'f', dmg: 40 }, { n: 'Топор', g: 'm', dmg: 46 }, { n: 'Мачете', g: 'n', dmg: 52 }],
    pistol:  [{ n: 'Пистолет', g: 'm', dmg: 30 }, { n: 'Обрез', g: 'm', dmg: 38 }],
    rifle:   [{ n: 'Карабин', g: 'm', dmg: 42 }, { n: 'Винтовка', g: 'f', dmg: 50 }],
    armor:   [{ n: 'Бронежилет', g: 'm', reduce: 0.18, hp: 10 }, { n: 'Кираса', g: 'f', reduce: 0.26, hp: 20 }],
    trinket: [{ n: 'Компас', g: 'm', perk: 'speed' }, { n: 'Жетон', g: 'm', perk: 'xp' }, { n: 'Рюкзак', g: 'm', perk: 'gather' }, { n: 'Линза', g: 'f', perk: 'pickup' }]
  };
  const LOOT_QUAL = { m: ['Ржавый', 'Походный', 'Штурмовой', 'Офицерский'], f: ['Ржавая', 'Походная', 'Штурмовая', 'Офицерская'], n: ['Ржавое', 'Походное', 'Штурмовое', 'Офицерское'] };
  const LOOT_SUFF = ['мародёра', 'снайпера', 'сапёра', 'патруля', 'невидимки', 'танка'];
  const BAG_CAP = 12;      // базовая ёмкость сумки лута (pickLoot/takeOff)
  function bagCap() {      // этап1/4: Логист (легендарная броня) расширяет сумку на 6 слотов (+50% «веса»)
    return BAG_CAP + (state.equip.armor && state.equip.armor.legPerk === 'logist' ? 6 : 0);
  }
  const TRINKET_PERKS = {
    speed:  { n: '+10% скорость ходьбы', v: 0.10 },
    xp:     { n: '+25% опыта', v: 0.25 },
    gather: { n: '+1 ресурс с кучи', v: 1 },
    pickup: { n: '+40% радиус подбора', v: 0.4 },
    lazar:  { n: '+50% опыта', v: 0.5 },    // R3: Медальон Лазаря — фиксированный перк
    virologist: { n: 'Вирусолог: шанс спасти заражённого стадии 2', v: 0.25 }   // этап1/4: эффект — этап 3/4
  };
  function lootRng(n, salt = 0) { return mulberry32((state.seed ^ ((n + 1) * 2246822519 ^ salt)) >>> 0); }
  function genLoot(n, salt = 0) {          // salt=0 — обычная генерация; другая соль отделяет поток лута с убийств
    const r = lootRng(n, salt);
    const rv = r();
    const rarity = rv < 0.58 ? 0 : rv < 0.84 ? 1 : rv < 0.96 ? 2 : rv < 0.995 ? 3 : 4;   // этап1/4: 5 ступеней
    const slots = ['melee', 'pistol', 'rifle', 'armor', 'trinket'];
    const slot = slots[Math.floor(r() * slots.length)];
    const bases = LOOT_BASES[slot];
    const base = bases[Math.floor(r() * bases.length)];
    const m = 1 + rarity * 0.14;                        // +14% за ступень
    const def = { id: 'l' + n, slot, rarity, base: base.n };
    if (slot === 'melee' || slot === 'pistol' || slot === 'rifle') {
      def.stats = { dmg: Math.round(base.dmg * m), rate: +(0.9 + r() * 0.3).toFixed(2) };
    } else if (slot === 'armor') {
      def.stats = { reduce: Math.min(0.5, +(base.reduce * m).toFixed(2)), hp: Math.round(base.hp * m) };
    } else {
      def.perk = base.perk; def.stats = {};
    }
    const q = LOOT_QUAL[base.g || 'm'][Math.min(rarity, 3)];
    const suff = LOOT_SUFF[Math.floor(r() * LOOT_SUFF.length)];
    // этап1/4: trait-бонусы предметов — с «продвинутого» +1 черта, у легендарок две разные.
    // Роллы строго ПОСЛЕ существующих (rarity→slot→base→rate→suff), чтобы не переупорядочивать прежние роли.
    if (rarity >= 2) {
      const t1 = TRAIT_KEYS[Math.floor(r() * TRAIT_KEYS.length)];
      def.stats.traits = { [t1]: 1 };
      if (rarity === 4) {
        let t2 = TRAIT_KEYS[Math.floor(r() * TRAIT_KEYS.length)], g2 = 0;
        while (t2 === t1 && g2++ < 10) t2 = TRAIT_KEYS[Math.floor(r() * TRAIT_KEYS.length)];
        def.stats.traits[t2] = 1;
      }
    }
    // этап1/4: уникальные легендарки — Вирусолог (талисман), Логист (броня: сумка +6, вес), пробой (оружие)
    if (rarity === 4) {
      if (slot === 'trinket') def.perk = 'virologist';
      else if (slot === 'armor') def.legPerk = 'logist';
    }
    // уникальный перк легендарного оружия — пробой (игнор брони цели); броня/талисман усиливаются множителем
    if (rarity === 4 && (slot === 'melee' || slot === 'pistol' || slot === 'rifle')) def.leg = true;
    def.name = rarity >= 3 ? '★ ' + base.n + ' ' + suff : q + ' ' + base.n.toLowerCase() + ' ' + suff;
    def.col = RARITY_COL[rarity];
    return def;
  }
  const LOOT = { gen: genLoot, perk: TRINKET_PERKS, col: RARITY_COL, rarityNames: RARITY_NAMES };
  const LOOT_CHANCE = { walker: 0.02, runner: 0.025, brute: 0.06, spitter: 0.02, tank: 0.10, raider: 0.08 };
  /* R3: шанс монет с зомби по типу; сколько максимум падает за одно убийство (остальные — до 3) */
  const GOLD_CHANCE = { walker: 0.06, runner: 0.06, spitter: 0.06, brute: 0.12, tank: 0.18, raider: 0.16 };
  const GOLD_MAX = { tank: 5, raider: 5 };
  const LOOT_KILL_SALT = 0x9E3779B9;   // соль потока лута с убийств: база не привязана к гейту шанса
  const LOOT_PILE_SALT = 0x5F3759DF;   // соль потока лута с истощённых точек

  LOOT.dropChance = t => (LOOT_CHANCE[t] || 0.02) * perLootMul();   // этап1/2: PER повышает шанс лута

  /* ==================== НАВЫКИ (R2) ====================
     Ветка линейная: узел k открыт при skills[ветка] >= k. Узел 4 каждой ветки = умение. */
  const SKILLS = {
    branches: {
      combat: {
        n: 'Боевая', i: '⚔',
        nodes: [
          { n: '+8% урон', d: 'Ближний и дальний урон +8%.' },
          { n: '+6% скорость атаки', d: 'Перезарядка атак быстрее на 6%.' },
          { n: '+12% дальность', d: 'Дальний бой берёт цель с большего расстояния.' },
          { n: 'Умение: Рывок', d: 'Рывок с неуязвимостью. 3⚡ / КД 8с.' }
        ]
      },
      survival: {
        n: 'Выживание', i: '❤',
        nodes: [
          { n: '+10 ❤ ёмкость', d: 'Максимум здоровья +10.' },
          { n: '−8% голод', d: 'Сытость тратится медленнее.' },
          { n: '+5% броня', d: 'Входящий урон меньше на 5%.' },
          { n: 'Умение: Лечпульс', d: 'Волна лечения вокруг. 6⚡ / КД 20с.' }
        ]
      },
      tech: {
        n: 'Инженерная', i: '🔧',
        nodes: [
          { n: '+10% генерация ⚡', d: 'Панели и генераторы дают больше энергии.' },
          { n: '−10% постройки', d: 'Все постройки дешевле на 10%.' },
          { n: '+15% разборщик', d: 'Разборщик работает быстрее.' },
          { n: 'Умение: Турель-дрон', d: 'Дрон-защитник на 15с. 8⚡ / КД 45с.' }
        ]
      }
    }
  };

  /* Вложение очков: +1 узел в ветку, пассивки узлов применяются тут же.
     Узел 1 выживания — ёмкость ❤ (maxHp растёт сразу; в сейве maxHp уже пишется — пере-применять при загрузке не нужно). */
  function skillAdd(branch) {
    if (!SKILLS.branches[branch]) return false;
    if (state.skills[branch] >= 4) return false;
    if (state.sp <= 0) { toast('Нет очков навыка — качай уровень'); return false; }
    state.skills[branch]++;
    state.sp--;
    if (branch === 'survival' && state.skills.survival === 1) {
      player.maxHp += 10; player.hp = Math.min(player.hp, player.maxHp);   // ёмкость, не хил
    }
    toast('✓ Навык: ' + SKILLS.branches[branch].nodes[state.skills[branch] - 1].n, 2600);
    sfx.build(); updateHUD(); renderSkills();
    return true;
  }
  /* Этап1: характеристики — эффективное значение (база + бонус с надетого эквипа) и трата очков */
  function traitEff(tr) {
    let v = (state.traits && state.traits[tr]) || 1;
    const eq = state.equip || {};
    for (const slot in eq) {
      const d = eq[slot];
      if (d && d.stats && d.stats.traits) v += d.stats.traits[tr] || 0;
    }
    return v;
  }
  function traitAdd(tr) {
    if (!TRAITS[tr]) return false;
    if ((state.traits[tr] || 1) >= TRAIT_MAX) return false;
    if (state.tp <= 0) { toast('Нет очков характеристик — качай уровень'); return false; }
    state.traits[tr] = (state.traits[tr] || 1) + 1;   // симметрично чтению
    state.tp--;
    if (tr === 'END') {
      player.maxHp += 10; player.hp = Math.min(player.hp, player.maxHp);   // ёмкость, не хил
    }
    toast('✓ ' + TRAITS[tr].i + ' ' + TRAITS[tr].n + ': ' + state.traits[tr], 2400);
    sfx.build(); updateHUD(); renderSkills();
    return true;
  }
  /* Этап1/2: множители черт в точках применения (чистые, для тестов) */
  function strMul() { return 1 + (traitEff('STR') - 1) * TRAIT_STEP.STR; }
  function perLootMul() { return 1 + (traitEff('PER') - 1) * TRAIT_STEP.PER; }
  function chaMul() { return 1 - Math.min(CHA_CAP, (traitEff('CHA') - 1) * TRAIT_STEP.CHA); }
  function intMul() { return 1 + (traitEff('INT') - 1) * TRAIT_STEP.INT; }
  function chaPrice(p) { return Math.round(p * chaMul()); }   // единая точка цены торговца
  /* Э5: цена Кроша — харизма × репутация лагеря; пост торгует по фиксированной цене */
  function campPrice(p) { return Math.round(p * chaMul() * (repCamp() >= 25 ? 0.9 : 1)); }
  function priceOf(tr, g) { return tr.def.post ? g.price : (tr.def.camp ? campPrice(g.price) : chaPrice(g.price)); }

  /* Этап1/3: кампанейные перки — требования к чертам, общий пул sp с ветками R2.
     Эффекты, зависящие от будущих механик (лечение NPC — этап 3, лаборатория — этап 4,
     репутация — этап 5, тёмная зона — этап 6), проводятся на своих этапах. */
  const CAMP_PERKS = {
    first_aid: { n: 'Первая помощь', i: '💉', cost: 1, req: { INT: 2 }, d: 'Лечение заражённого стадии 1: −30% ресурсов и времени' },
    immunity:  { n: 'Иммунитет', i: '🛡', cost: 1, req: { END: 3 }, d: '15% шанс не заразиться при контакте с заражённым' },
    heart:     { n: 'Сердце врача', i: '🫶', cost: 1, req: { CHA: 2, INT: 2 }, d: 'Спасённый на 50% быстрее начинает собирать ресурсы' },
    laborant:  { n: 'Лаборант', i: '🧪', cost: 1, req: { INT: 4 }, d: 'Исследование вируса в лаборатории +25% скорости' },
    diplomat:  { n: 'Дипломат', i: '🤝', cost: 1, req: { CHA: 4 }, d: 'Передача ресурсов поселениям: +25% репутации' },
    darkzone:  { n: 'Тёмная зона', i: '🌑', cost: 1, req: { PER: 3, STR: 3 }, d: 'Смерть в Мёртвом секторе без потери лута' }
  };
  function perkOwned(id) { return !!state.perks[id]; }
  function perkReqOk(id) {
    const r = CAMP_PERKS[id] && CAMP_PERKS[id].req;
    if (!r) return false;
    for (const t in r) if (traitEff(t) < r[t]) return false;
    return true;
  }
  function perkAdd(id) {
    const p = CAMP_PERKS[id];
    if (!p || state.perks[id]) return false;
    if (!perkReqOk(id)) {
      const need = Object.keys(p.req).map(t => TRAITS[t].n + ' ≥ ' + p.req[t]).join(', ');
      toast('Нужны характеристики: ' + need);
      return false;
    }
    if (state.sp < p.cost) { toast('Нет очков навыка — качай уровень'); return false; }
    state.sp -= p.cost;
    state.perks[id] = true;
    toast('✓ Перк: ' + p.n, 2600);
    sfx.build(); updateHUD(); renderSkills();   // обновляет и счётчик sp, и perkList
    return true;
  }
  /* Панель перков кампании — под характеристиками, над деревом R2 */
  function renderPerks() {
    if (!dom.perkList) return;
    dom.perkList.innerHTML = '';
    const col = document.createElement('div');
    col.className = 'sk-col';
    let h = '';
    for (const id in CAMP_PERKS) {
      const p = CAMP_PERKS[id], owned = !!state.perks[id];
      const reqOk = perkReqOk(id);
      const reqTxt = Object.keys(p.req).map(t => TRAITS[t].i + ' ≥ ' + p.req[t]).join(', ');
      h += '<div class="sk-node' + (owned ? ' open' : reqOk ? '' : ' locked') + '">' +
        '<b>' + p.i + ' ' + p.n + '</b><div class="tiny">' + p.d + '</div>' +
        (!owned ? '<div class="tiny">' + reqTxt + '</div>' : '<div class="tiny">✓ изучен</div>') +
        (!owned && reqOk && state.sp >= p.cost ? '<button class="mini-btn" data-perk="' + id + '">Изучить (' + p.cost + ')</button>' : '') +
        '</div>';
    }
    col.innerHTML = h;
    dom.perkList.appendChild(col);
    dom.perkList.querySelectorAll('button[data-perk]').forEach(b => {
      b.onclick = () => perkAdd(b.dataset.perk);
    });
  }
  /* Узел 4 ветки открывает умение (таблица умений и ability() — R2 Task 3) */
  function abOpen(name) {
    return { dash: state.skills.combat >= 4, heal: state.skills.survival >= 4, drone: state.skills.tech >= 4 }[name];
  }
  /* Этап1: панель характеристик — строки с +1 при наличии очков черт */
  function renderTraits() {
    if (!dom.traitList) return;
    if (dom.traitPts) dom.traitPts.textContent = String(state.tp);
    dom.traitList.innerHTML = '';
    const col = document.createElement('div');
    col.className = 'sk-col';
    let h = '';
    for (const tr of TRAIT_KEYS) {
      const t = TRAITS[tr], base = (state.traits[tr] || 1), bonus = traitEff(tr) - base;
      h += '<div class="sk-node"><b>' + t.i + ' ' + t.n + ': ' + base + '</b>' +
        (bonus > 0 ? '<div class="tiny">+' + bonus + ' от экипировки</div>' : '') +
        '<div class="tiny">' + t.d + '</div>' +
        (state.tp > 0 && base < TRAIT_MAX ? '<button class="mini-btn" data-trait="' + tr + '">Вложить +1</button>' : '') +
        '</div>';
    }
    col.innerHTML = h;
    dom.traitList.appendChild(col);
    dom.traitList.querySelectorAll('button[data-trait]').forEach(b => {
      b.onclick = () => traitAdd(b.dataset.trait);
    });
  }

  /* Панель навыков (R2 Task 4): 3 ветки по 4 узла; узел 4 каждой ветки — умение.
     Куплен (skills >= k) → open; следующий (=== k-1) → кнопка «Вложить»; остальное → locked. */
  function renderSkills() {
    if (!dom.skillTree) return;
    renderTraits();
    renderPerks();
    if (dom.skillPts) dom.skillPts.textContent = String(state.sp);
    dom.skillTree.innerHTML = '';
    for (const id in SKILLS.branches) {
      const br = SKILLS.branches[id];
      const col = document.createElement('div');
      col.className = 'sk-col';
      let h = '<div class="sk-head">' + br.i + ' ' + br.n + '</div>';
      br.nodes.forEach((nd, i) => {
        const k = i + 1;
        const bought = state.skills[id] >= k;
        const next = state.skills[id] === k - 1;
        h += '<div class="sk-node' + (bought ? ' open' : next ? '' : ' locked') + '">' +
          '<b>' + nd.n + '</b><div class="tiny">' + nd.d + '</div>' +
          (next ? '<button class="mini-btn" data-branch="' + id + '">Вложить +1</button>' : '') +
          (k === 4 ? '<div class="tiny">💡 умение</div>' : '') +
          '</div>';
      });
      col.innerHTML = h;
      dom.skillTree.appendChild(col);
    }
    dom.skillTree.querySelectorAll('button[data-branch]').forEach(b => {
      b.onclick = () => skillAdd(b.dataset.branch);
    });
  }

  /* Оверлей навыков — идиома char-экрана: пауза, рендер, чтение в тишине */
  function openSkills() {
    renderSkills();
    if (dom.skillOverlay) dom.skillOverlay.classList.remove('hidden');
    state.paused = true;   // дерево смотрят в тишине: мир ждёт
  }
  function closeSkills() {
    if (dom.skillOverlay) dom.skillOverlay.classList.add('hidden');
    state.paused = readingOpen();
  }

  /* Активные умения (узел 4 ветки): тратят ⚡ из сети, у каждого своё КД. */
  const ABILITY = {
    dash:  { n: 'Рывок',        i: '💨', cost: 3, cd: 8 },
    heal:  { n: 'Лечпульс',     i: '💚', cost: 6, cd: 20 },
    drone: { n: 'Турель-дрон',  i: '🛩', cost: 8, cd: 45 }
  };
  function ability(name) {
    if (state.over) return false;                      // после смерти умения недоступны
    const a = ABILITY[name];
    if (!a || !abOpen(name)) return false;
    if (state.abcd[name] > 0) return false;
    if (state.net.energy < a.cost) { toast('Нет энергии: нужно ' + a.cost + '⚡'); return false; }
    state.net.energy -= a.cost;
    state.energyDebt += a.cost;   // дренаж батарей в ближайший тик updatePower
    state.abcd[name] = a.cd;
    if (name === 'dash') {
      player.dashT = 0.22;                                   // ×3 скорость на 0.22с — применяет updatePlayer
      player.invuln = Math.max(player.invuln, 0.35);
      addParts(player.x, player.y, 8, '#9fd4ff');
    } else if (name === 'heal') {
      player.hp = Math.min(player.maxHp, player.hp + 25);
      addFloat(player.x, player.y, '+25 ❤', '#7ee08a');
      addParts(player.x, player.y, 10, '#7ee08a');
    } else if (name === 'drone') {
      state.drone = { a: player.face, t: 15, fireT: 0, x: player.x, y: player.y };
    }
    sfx.build();
    return true;
  }

  /* ==================== ТОРГОВЦЫ (R3) ====================
     НПС стоят на seeded-позициях (сид + соль): тот же сид — те же торговцы на тех же местах.
     В сейв не пишутся — восстанавливаются от сида. Скан учитывает только статичный мир
     (камни и точки ресурсов), иначе место торговца зависело бы от порядка постройки игрока. */
  const TRADERS = [
    { id: 'scav', n: 'Мародёр города', i: '🎒', region: 'city', salt: 0x5411, jacket: '#7a5a3a',
      goods: [{ id: 'alloy', n: '🔩 Сплав', d: 'Крепкий металл. Из него делают бетонные стены.', price: 40 }] },
    { id: 'mech', n: 'Механик промзоны', i: '🔧', region: 'zone', salt: 0x4D22, jacket: '#4a6f7a',
      goods: [{ id: 'elec', n: '🔋 Электроника', d: 'Платы и батареи для станков.', price: 60 }] },   /* ГФ14: изотоп убран из игры — механик торгует платами */
    { id: 'camp', n: 'Северный лагерь', i: '⛺', camp: 1, jacket: '#6f7a4a',
      goods: [
        { id: 'cloth', n: '🧵 Ткань', d: 'Тряпьё из города: бинты, аптечки, тряпичная броня.', price: 8 },
        { id: 'alloy', n: '🔩 Сплав', d: 'Крепкий металл. Бетонные стены и металлические доспехи.', price: 40 },
        { id: 'chem', n: '⚗️ Химикаты', d: 'Препараты для медпункта. Дефицит в лесу.', price: 90 },   /* ГФ14: изотоп убран */
        { id: 'painkiller', n: '💉 Обезболивающее', d: 'Сразу +40 ❤. Из городских запасов.', price: 30 },
        { id: 'antibiotic', n: '💊 Антибиотик', d: '+25 ❤, инфекция отступает. Дефицит в лесу.', price: 45 },
        { id: 'medkit', n: '🩹 Аптечка', d: 'Сразу +45 ❤. Ключ к спасению заражённых.', price: 50 },   /* р1.47: аптечка — рабочий источник для спасения стадии 1 */
        { id: 'lazar', n: '💠 Медальон Лазаря', d: 'Легендарный талисман: +50% опыта.', price: 250 },
        { id: 'respec', n: '♻️ Сброс навыков', d: 'Возвращает все очки навыков, ветки обнуляются.', price: 120 }
      ] }
  ];
  /* Э5: Торговый пост — стационарная лавка за золото; цены фиксированные,
     крупные партии открываются на репутации 50. В traders() не добавляется:
     это псевдо-торговец для окна (taп по постройке). */
  const POST_SHOP = { id: 'post', n: 'Торговый пост', i: '🎪', post: 1, jacket: '#7a5a3a', goods: [
    { id: 'alloy',   n: '🔩 Сплав',       d: 'Крепкий металл для бетона и брони.', price: 25, qty: 5 },
    { id: 'cloth',   n: '🧵 Ткань',       d: 'Бинты, аптечки, тряпичная броня.',   price: 10, qty: 10 },
    { id: 'ammo',    n: '📦 Патроны',     d: 'Патроны к винтовке.',                price: 15, qty: 30 },
    { id: 'elec',    n: '🔋 Электроника', d: 'Платы и батареи.',                   price: 15, qty: 10 },
    { id: 'chem',    n: '⚗️ Химикаты',     d: 'Препараты для медпункта.',           price: 15, qty: 5 },
    { id: 'alloy',   n: '🔩 Сплав ×10',   d: 'Крупная партия для стройки.',        price: 45, qty: 10, rep: 50 }
    /* ГФ14: изотоп и Изотоп ×5 убраны из поста (ресурс вне игры) */
  ] };
  function postTrader(s) {
    return { def: POST_SHOP, cx: s.x, cy: s.y, x: (s.x + 0.5) * TILE, y: (s.y + 0.5) * TILE };
  }
  /* Легендарный талисман лагеря: перк фиксированный, не роллится. этап1/4: ступень 4 = «легендарное» */
  const LAZAR = { id: 'lazar', slot: 'trinket', rarity: 4, name: '💠 Медальон Лазаря',
                  perk: 'lazar', stats: {}, col: RARITY_COL[4], base: 'Медальон' };
  function traderStaticBlocked(cx, cy) {
    for (const r of state.rocks) if (r.x === cx && r.y === cy) return true;
    for (const p of state.piles) if (p.x === cx && p.y === cy) return true;
    for (const n of state.notes) if (n.cx === cx && n.cy === cy) return true;   // не заслоняем записку
    return false;
  }
  function traderCell(tr) {
    if (tr.camp) return state.meet ? { cx: state.meet.cx, cy: state.meet.cy } : null;
    const r = mulberry32((state.seed ^ tr.salt) >>> 0);
    for (let i = 0; i < 4000; i++) {
      const cx = 4 + Math.floor(r() * (WORLD_W - 8));
      const cy = 4 + Math.floor(r() * (WORLD_H - 8));
      if (regionAt(cx, cy) !== tr.region) continue;
      if (traderStaticBlocked(cx, cy)) continue;
      const dx = cx - CX, dy = cy - CY;
      if (dx * dx + dy * dy < 13 * 13) continue;   // р1.9: торговцы не в стартовой зоне аварии (было 7 — мародёр вставал у остова)
      return { cx, cy };
    }
    return null;
  }
  let traderCache = null, traderKey = '';
  function traders() {
    /* р1.11: торговцы — только после Акта 1. р1.22: и ТОЛЬКО после визита Кроша —
       случайные «Мародёр/Механик» нелогичны (откуда они и почему их не трогают зараженные):
       первым к хижине приходит сюжетный торговец с историей о карантине.
       р1.29: лагерь БЛИЗКО — «неподалёку» (8–14 клеток от хижины, было 20–28). */
    if (prologueActive() || !state.campaign.act1 || !state.campaign.traderMet) return [];
    const key = 'camp|' + state.seed;
    if (traderKey !== key) {
      traderKey = key;
      traderCache = [];
      /* «Лагерь на 52-м» — единственная точка: Крош и его люди, в лесу подальше от хижины */
      const rng = mulberry32((state.seed ^ 0x525032) >>> 0);   // «52»
      let cell = null;
      for (let i = 0; i < 6000 && !cell; i++) {
        const tx = 4 + Math.floor(rng() * (WORLD_W - 8)), ty = 4 + Math.floor(rng() * (WORLD_H - 8));
        const d = Math.max(Math.abs(tx - CX), Math.abs(ty - CY));
        if (d < 8 || d > 14) continue;
        if (structAt(tx, ty) || pileAt(tx, ty)) continue;
        cell = { cx: tx, cy: ty };
      }
      if (cell) {
        traderCache.push({ def: TRADERS.find(t => t.camp), cx: cell.cx, cy: cell.cy,
                           x: (cell.cx + 0.5) * TILE, y: (cell.cy + 0.5) * TILE });
      }
    }
    return traderCache;
  }
  function nearestTrader(wx, wy, maxD) {
    let best = null, bd = maxD * maxD;
    for (const tr of traders()) {
      const dx = tr.x - wx, dy = tr.y - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = tr; }
    }
    return best;
  }
  function traderAtCell(cx, cy) {
    for (const tr of traders()) if (tr.cx === cx && tr.cy === cy) return tr;
    return null;
  }
  /* Сброс навыков (респек за монеты): возвращает только очки, потраченные на 3 ветки R2.
     Узел 1 выживания давал +10 ❤ ёмкости — откатываем её.
     Кампанейные перки (state.perks) не трогает — иначе дюп очков. */
  function resetSkills() {
    let spent = 0;
    for (const b in state.skills) spent += state.skills[b] || 0;
    state.sp += spent;
    if (state.skills.survival >= 1) {
      player.maxHp = Math.max(100, player.maxHp - 10);
      player.hp = Math.min(player.hp, player.maxHp);
    }
    state.skills = { combat: 0, survival: 0, tech: 0 };
    state.abcd = { dash: 0, heal: 0, drone: 0 };
    state.drone = null;
  }
  /* --- торговый оверлей (идиома журнала: пауза, readingOpen, Escape) --- */
  function openTrade(tr) {
    /* р1.29: живой торговец — ночью/раненый торговать не может (только лагерный Крош;
       Э5: Торговый пост — постройка, от campTrader не зависит) */
    if (tr.def.camp && state.campTrader && (state.campTrader.dead || state.campTrader.hidden)) {
      toast(state.campTrader.dead ? '☠ Крош перевязывается в лагере — вернётся утром' : '🌙 Крош укрылся в котельной — вернётся к рассвету', 2800);
      return;
    }
    state.trader = tr;
    renderTrade(tr);
    if (dom.tradeOverlay) dom.tradeOverlay.classList.remove('hidden');
    state.paused = true;
  }
  function closeTrade() {
    if (dom.tradeOverlay) dom.tradeOverlay.classList.add('hidden');
    state.trader = null;
    state.paused = readingOpen();
  }
  function renderTrade(tr) {
    if (!dom.tradeList) return;
    dom.tradeTitle.textContent = tr.def.i + ' ' + tr.def.n;
    dom.tradeGold.textContent = 'Твои монеты: ' + state.gold + ' 🪙';
    dom.tradeList.innerHTML = '';
    /* Э5: лагерная ветка — строка репутации и блок передачи излишков */
    if (tr.def.camp) {
      const rep = document.createElement('div');
      rep.className = 'trade-rep';
      rep.textContent = '🏕 Репутация: ' + repCamp() + '/100 (' + repName() + ')';
      dom.tradeList.appendChild(rep);
      const box = document.createElement('div');
      box.className = 'trade-deliver';
      const cap = document.createElement('div');
      cap.className = 'tiny';
      cap.textContent = 'Сегодня: ' + (DELIVER_MAX - deliverLeft()) + '/' + DELIVER_MAX;
      box.appendChild(cap);
      for (const id of DELIVER_RES) {
        const b = document.createElement('button');
        b.className = 'mini-btn';
        b.textContent = RES[id].i + ' ×10';
        b.disabled = (state.inv[id] || 0) < 10 || deliverLeft() <= 0;
        b.onclick = () => { deliverRes(id); renderTrade(tr); };
        box.appendChild(b);
      }
      dom.tradeList.appendChild(box);
    }
    for (const g of tr.def.goods) {
      const row = document.createElement('div');
      row.className = 'trade-item';
      const info = document.createElement('div');
      info.className = 'trade-info';
      info.innerHTML = '<b>' + g.n + '</b><br><span class="tiny">' + g.d + '</span>';
      row.appendChild(info);
      const price = priceOf(tr, g);
      const locked = g.rep && repCamp() < g.rep;   // Э5: крупные партии — замок до реп 50
      const b = document.createElement('button');
      b.className = 'mini-btn' + (locked ? ' locked' : '');
      b.innerHTML = (locked ? '🔒 ' : '🪙 ') + price;   // этап1/2: скидка харизмы; Э5: + репутация у Кроша
      b.disabled = locked || state.gold < price;
      if (g.rep) b.title = 'Нужна репутация лагеря ' + g.rep;
      b.onclick = () => { buyGood(tr, g); };
      row.appendChild(b);
      dom.tradeList.appendChild(row);
    }
  }
  function buyGood(tr, g) {
    const price = priceOf(tr, g);
    /* Э5: крупные партии Торгового поста — нужна репутация лагеря */
    if (g.rep && repCamp() < g.rep) { toast('🏕 Нужна репутация лагеря ' + g.rep); return false; }
    if (state.gold < price) { toast('🪙 Не хватает монет: нужно ' + price); return false; }
    if (g.id === 'respec') {
      state.gold -= price;
      resetSkills();
      toast('♻️ Навыки сброшены — очки вернулись', 2800);
      sfx.build();
      renderTrade(tr); updateHUD();
      return true;
    }
    if (g.id === 'lazar') {
      if (state.bag.length >= bagCap()) { toast('Сумка полна (' + bagCap() + ') — продай лишнее'); return false; }
      state.gold -= price;
      state.buyN++;   // у каждого экземпляра свой id — иначе надевание уносит оба из сумки
      state.bag.push(Object.assign({}, LAZAR, { id: 'lazar' + state.buyN }));
      toast('💠 Куплена Медальон Лазаря! Надень в персонаже', 3000);
      sfx.pick();
      renderTrade(tr); updateHUD();
      return true;
    }
    state.gold -= price;
    state.inv[g.id] = (state.inv[g.id] || 0) + (g.qty || 1);   // Э5: пачки Торгового поста
    toast('Куплено: ' + g.n, 2200);
    sfx.pick();
    renderTrade(tr); updateHUD();
    return true;
  }

  const player = {
    x: 0, y: 0, r: 13, hp: 100, maxHp: 100, food: 100, face: -Math.PI / 2,
    atkCd: 0, invuln: 0, swing: 0, step: 0, hurtT: 0, moving: false, dashT: 0, impactT: 0   // V: импакт замаха
  };
  const cam = { x: 0, y: 0 };
  const keys = {};
  const input = { joy: { x: 0, y: 0 }, attack: false, harvest: false };

  /* ==================== ЗВУК ==================== */
  const sfx = {
    ac: null, on: true,
    init() {
      if (!this.ac) { try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
      if (this.ac && this.ac.state === 'suspended') this.ac.resume();
    },
    blip(f, d, type, v) {
      if (!this.on || !this.ac) return;
      const c = this.ac, o = c.createOscillator(), g = c.createGain();
      o.type = type || 'square'; o.frequency.value = f;
      g.gain.value = v || 0.04;
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + d);
      o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + d);
    },
    shot(kind) {
      /* р1.49: слоистый выстрел — шумовой импульс + резонансный хлопок + эхо-хвост; kind меняет окраску */
      if (!this.on || !this.ac) return;
      const c = this.ac, t0 = c.currentTime;
      const bp = kind === 'rifle' ? 1100 : 700;
      const src = c.createBufferSource(); src.buffer = this.noiseBuf();
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = bp; f.Q.value = 0.9;
      const g = c.createGain();
      g.gain.setValueAtTime(0.09, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
      src.connect(f); f.connect(g); g.connect(c.destination);
      src.start(t0, Math.random() * 1.5); src.stop(t0 + 0.1);
      const o = c.createOscillator(), og = c.createGain();   // резонансный «хлопок» ствола
      o.type = 'sine'; o.frequency.setValueAtTime(190, t0); o.frequency.exponentialRampToValueAtTime(58, t0 + 0.11);
      og.gain.setValueAtTime(0.06, t0); og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      o.connect(og); og.connect(c.destination); o.start(t0); o.stop(t0 + 0.13);
      const src2 = c.createBufferSource(); src2.buffer = this.noiseBuf();   // эхо-хвост через 110 мс
      const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 900;
      const g2 = c.createGain();
      g2.gain.setValueAtTime(0.0001, t0 + 0.1);
      g2.gain.linearRampToValueAtTime(0.022, t0 + 0.12);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
      src2.connect(f2); f2.connect(g2); g2.connect(c.destination);
      src2.start(t0 + 0.1, Math.random()); src2.stop(t0 + 0.42);
      if (kind === 'rifle') {   // щелчок затвора перед выстрелом
        const o3 = c.createOscillator(), g3 = c.createGain();
        o3.type = 'square'; o3.frequency.value = 1400;
        g3.gain.setValueAtTime(0.014, t0); g3.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.03);
        o3.connect(g3); g3.connect(c.destination); o3.start(t0); o3.stop(t0 + 0.035);
      }
    },
    hit() {
      /* р1.49: «мясистый» удар — глухой шлепок + низкий толчок */
      if (!this.on || !this.ac) return;
      const c = this.ac, t0 = c.currentTime;
      const src = c.createBufferSource(); src.buffer = this.noiseBuf();
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320;
      const g = c.createGain();
      g.gain.setValueAtTime(0.075, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13);
      src.connect(f); f.connect(g); g.connect(c.destination);
      src.start(t0, Math.random()); src.stop(t0 + 0.14);
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(62, t0); o.frequency.exponentialRampToValueAtTime(38, t0 + 0.1);
      og.gain.setValueAtTime(0.05, t0); og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
      o.connect(og); og.connect(c.destination); o.start(t0); o.stop(t0 + 0.12);
    },
    crash() {
      /* р1.49/р1.51: авария — сначала машина ГЛОХНЕТ (мгновенно, без хвоста), потом звук удара */
      this.engineStop();
      if (!this.on || !this.ac) return;
      const c = this.ac, t0 = c.currentTime;
      const src = c.createBufferSource(); src.buffer = this.noiseBuf();
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 140;
      const g = c.createGain();
      g.gain.setValueAtTime(0.12, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2);
      src.connect(f); f.connect(g); g.connect(this.amb || c.destination);
      src.start(t0, Math.random()); src.stop(t0 + 1.25);
      for (const [fr, dv] of [[640, 0.5], [980, 0.8]]) {   // металлический звон двух резонансов
        const o = c.createOscillator(), og = c.createGain();
        o.type = 'triangle'; o.frequency.value = fr * (1 + (Math.random() - 0.5) * 0.02);
        og.gain.setValueAtTime(0.03, t0 + dv * 0.1);
        og.gain.exponentialRampToValueAtTime(0.0001, t0 + dv * 0.1 + 0.7);
        o.connect(og); og.connect(this.amb || c.destination); o.start(t0 + dv * 0.1); o.stop(t0 + dv * 0.1 + 0.75);
      }
      const s2 = c.createBufferSource(); s2.buffer = this.noiseBuf();   // скрежет металла
      const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.setValueAtTime(900, t0);
      f2.frequency.exponentialRampToValueAtTime(280, t0 + 0.7); f2.Q.value = 2.5;
      const g2 = c.createGain();
      g2.gain.setValueAtTime(0.05, t0 + 0.05); g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.8);
      s2.connect(f2); f2.connect(g2); g2.connect(this.amb || c.destination);
      s2.start(t0 + 0.04, Math.random()); s2.stop(t0 + 0.85);
      const o2 = c.createOscillator(), g3 = c.createGain();   // саб-толчок
      o2.type = 'sine'; o2.frequency.setValueAtTime(42, t0); o2.frequency.exponentialRampToValueAtTime(30, t0 + 0.4);
      g3.gain.setValueAtTime(0.09, t0); g3.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
      o2.connect(g3); g3.connect(this.amb || c.destination); o2.start(t0); o2.stop(t0 + 0.5);
    },
    /* ---- двигатель машины (поездка пролога): чистый синтез, без файлов ---- */
    engine: { osc: null, lfo: null, gain: null, running: false },
    engineStart() {
      if (!this.on || !this.ac || this.engine.running) return;
      const c = this.ac;
      const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
      /* р1.53: 42-46 Гц телефонный динамик не играет — хрипел/трещал (интермодуляция).
         Гул перенесён в чистую для динамика зону: 112→128 Гц, triangle, срез 420 */
      o.type = 'triangle'; o.frequency.value = 112;
      f.type = 'lowpass'; f.frequency.value = 420;
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.linearRampToValueAtTime(0.030, c.currentTime + 0.5);
      const lfo = c.createOscillator(), lg = c.createGain();   // медленная дрожь холостого хода
      lfo.type = 'sine'; lfo.frequency.value = 4.2; lg.gain.value = 2.4;
      lfo.connect(lg); lg.connect(o.frequency);
      o.connect(f); f.connect(g); g.connect(this.amb || c.destination);
      o.start(); lfo.start();
      this.engine = { osc: o, lfo, gain: g, filter: f, running: true };
      const src = c.createBufferSource(); src.buffer = this.noiseBuf(); src.loop = true;   // шорох выхлопа
      const nf = c.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 380;
      const ng = c.createGain(); ng.gain.value = 0.012;
      src.connect(nf); nf.connect(ng); ng.connect(this.amb || c.destination); src.start();
      this.engine.noiseSrc = src;
    },
    engineTick(progress) {
      if (!this.engine.running || !this.ac) return;
      /* р1.54: frequency.value из rAF-кадра = разрыв фазы волны каждый кадр → трещотка на частоте кадров (20-30мс).
         Плавный setTargetAtTime + троттлинг мелких изменений */
      const target = 112 + 16 * Math.min(1, progress || 0);
      const osc = this.engine.osc;
      if (osc._lastF !== undefined && Math.abs(osc._lastF - target) < 0.3) return;
      osc._lastF = target;
      osc.frequency.setTargetAtTime(target, this.ac.currentTime, 0.08);
    },
    engineStop() {
      if (!this.engine.running || !this.ac) return;
      const c = this.ac, g = this.engine.gain;
      /* р1.51: мгновенная остановка — удар о дерево не оставляет работающий движок */
      g.gain.setValueAtTime(0.0001, c.currentTime);
      try { this.engine.osc.stop(c.currentTime); this.engine.lfo.stop(c.currentTime); this.engine.noiseSrc.stop(c.currentTime); } catch (e) {}
      this.engine.running = false;
    },
    grind() {
      /* р1.49: короткий скрежет шин в заносе */
      if (!this.on || !this.ac) return;
      const c = this.ac, t0 = c.currentTime;
      const src = c.createBufferSource(); src.buffer = this.noiseBuf();
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 3;
      const g = c.createGain();
      g.gain.setValueAtTime(0.028, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      src.connect(f); f.connect(g); g.connect(this.amb || c.destination);
      src.start(t0, Math.random()); src.stop(t0 + 0.2);
    },
    die() { this.blip(70, 0.22, 'sawtooth', 0.03); },
    build() { this.blip(420, 0.08, 'triangle', 0.03); },
    hurt() { this.blip(90, 0.16, 'square', 0.05); },
    pick() { this.blip(700, 0.05, 'triangle', 0.025); },

    /* ---- амбиент мира: чистый WebAudio-синтез, без файлов ---- */
    amb: null,
    noiseBuf() {
      if (this._nb) return this._nb;
      const c = this.ac, b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      /* р1.51: бесшовный луп — кроссфейд хвоста с началом, иначе каждые 2 сек слышен щелчок-треск */
      const N = 500, L = d.length;
      for (let i = 0; i < N; i++) {
        const k = i / N;
        d[i] = d[i] * k + d[L - N + i] * (1 - k);
      }
      this._nb = b; return b;
    },
    loopNode(filterHz, q) {
      const c = this.ac;
      const src = c.createBufferSource(); src.buffer = this.noiseBuf(); src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterHz; f.Q.value = q || 0.8;
      const g = c.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.amb); src.start();
      return g;
    },
    ambInit() {
      if (this.amb || !this.ac) return;
      this.amb = this.ac.createGain(); this.amb.gain.value = this.on ? 1 : 0;
      this.amb.connect(this.ac.destination);
      this.windG = this.loopNode(360, 0.6);      // ветер: глухой шум
      this.rainG = this.loopNode(2400, 0.4);    // дождь: шипящий шум
    },
    ambTick(dt, rain, fog, wind, night, clear, reg) {
      if (!this.ac) return;
      this.ambInit();
      if (!this.amb) return;
      this.amb.gain.value = this.on ? 1 : 0;
      if (!this.on) return;
      const t = this.ac.currentTime;
      /* р1.54: громкости амбиента — плавно из кадра (setTargetAtTime), иначе ступеньки амплитуды = тот же треск */
      // ветер: дышит по LFO, усиливается в непогоду; в лесу шум листвы громче
      const wBase = 0.010 + rain * 0.012 + fog * 0.006 + (reg === 'forest' ? 0.008 : 0);
      const wTarget = Math.max(0, wBase * (0.6 + 0.4 * Math.sin(t * 0.5) + wind * 0.25));
      if (this._wLast === undefined || Math.abs(this._wLast - wTarget) > 0.0015) {
        this._wLast = wTarget;
        this.windG.gain.setTargetAtTime(wTarget, t, 0.12);
      }
      // дождь: громкость = интенсивность дождя
      if (this._rLast === undefined || Math.abs(this._rLast - rain * 0.05) > 0.0015) {
        this._rLast = rain * 0.05;
        this.rainG.gain.setTargetAtTime(rain * 0.05, t, 0.12);
      }
      // птицы: день, ясно, не в городе гуще всего
      if (clear > 0.5 && !night && rain < 0.2) {
        this.birdT = (this.birdT || 0) - dt;
        if (this.birdT <= 0) { this.birdT = 2.5 + Math.random() * (reg === 'city' ? 9 : 3.5); this.chirp(); }
      }
      // сверчки: ночью и без дождя
      if (night && rain < 0.2) {
        this.crT = (this.crT || 0) - dt;
        if (this.crT <= 0) { this.crT = 1.6 + Math.random() * 2.4; this.cricket(); }
      }
      // гром: только в сильный дождь, редкий раскат
      if (rain > 0.7) {
        this.thT = (this.thT || 12 + Math.random() * 20) - dt;
        if (this.thT <= 0) { this.thT = 20 + Math.random() * 20; this.thunder(); state.flash = 0.9; }
      }
    },
    chirp() {
      const c = this.ac, t0 = c.currentTime;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const o = c.createOscillator(), g = c.createGain();
        const f0 = 2300 + Math.random() * 1400, st = t0 + i * (0.09 + Math.random() * 0.05);
        o.type = 'sine';
        o.frequency.setValueAtTime(f0, st);
        o.frequency.exponentialRampToValueAtTime(f0 * (1.25 + Math.random() * 0.3), st + 0.05);
        g.gain.setValueAtTime(0, st);
        g.gain.linearRampToValueAtTime(0.014, st + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.07);
        o.connect(g); g.connect(this.amb); o.start(st); o.stop(st + 0.09);
      }
    },
    cricket() {
      const c = this.ac, t0 = c.currentTime;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.value = 4200 + Math.random() * 500;
      g.gain.value = 0;
      for (let i = 0; i < 6; i++) {          // стрекот: пачка коротких пульсов
        const st = t0 + i * 0.055;
        g.gain.setValueAtTime(0, st);
        g.gain.linearRampToValueAtTime(0.010, st + 0.015);
        g.gain.linearRampToValueAtTime(0.001, st + 0.045);
      }
      o.connect(g); g.connect(this.amb); o.start(t0); o.stop(t0 + 0.4);
    },
    thunder() {
      const c = this.ac, t0 = c.currentTime;
      const src = c.createBufferSource(); src.buffer = this.noiseBuf();
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 120;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.09, t0 + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.4);
      src.connect(f); f.connect(g); g.connect(this.amb);
      src.start(t0); src.stop(t0 + 2.5);
      const o = c.createOscillator(), g2 = c.createGain();  // подземный гул
      o.type = 'sine'; o.frequency.value = 46;
      g2.gain.setValueAtTime(0.05, t0);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.0);
      o.connect(g2); g2.connect(this.amb); o.start(t0); o.stop(t0 + 2.1);
    }
  };

  /* р1.55: ПРОЛОГ АБСОЛЮТНО ГЛУХ (юзер: «убей, уничтожь, удали все звуки из пролога»).
     Единый заглушитель: любой вызов sfx.* в прологе — пустой; за пределами пролога звук живёт как был.
     р1.57b: sfx.init() ИЗЪЯТ из глушителя — создание AudioContext не звук; глушение init
     ломало и файловые звуки (ac = null навсегда → в прологе тишина даже с файлами). */
  for (const key of Object.keys(sfx)) {
    if (key === 'init') continue;
    if (typeof sfx[key] === 'function') {
      const orig = sfx[key];
      sfx[key] = function (...a) {
        if (prologueActive()) return;
        return orig.apply(this, a);
      };
    }
  }

  /* р1.56/р1.58: ФАЙЛОВЫЕ звуки пролога — теги <audio> из index.html (sfxEngine/sfxRain/sfxCrash).
     Теги играют на ЛЮБОМ протоколе (file:// и http) — fetch/WebAudio на file:// заблокирован браузером.
     Синтезные звуки в прологе остаются замолчены (р1.55). */
  sfx.files = {
    tag(name) { return document.getElementById('sfx' + name.charAt(0).toUpperCase() + name.slice(1)) || null; },
    engineStart() {
      const a = this.tag('engine');
      if (!a) return;
      try { a.volume = 0.5; a.loop = true; a.play().catch(() => {}); } catch (e) {}
    },
    engineRunning() {
      const a = this.tag('engine');
      return !!a && !a.paused;
    },
    engineTick(progress) {
      /* темп файла не крутим — разгон слышен и так */
    },
    engineStop() {
      const a = this.tag('engine');
      if (a && !a.paused) a.pause();
    },
    rainStart() {
      const a = this.tag('rain');
      if (!a) return;
      try { a.volume = 0.4; a.loop = true; a.play().catch(() => {}); } catch (e) {}
    },
    rainRunning() {
      const a = this.tag('rain');
      return !!a && !a.paused;
    },
    rainStop() {
      const a = this.tag('rain');
      if (a && !a.paused) a.pause();
    },
    crash() {
      this.engineStop();   // машина глохнет в момент удара
      const a = this.tag('crash');
      if (!a) return;
      /* р1.60: файл «Торможение, затем удар»: удар внутри файла на 2.05с —
         стартуем с 1.95 (чуть до пика), чтобы УДАР звучал в момент столкновения,
         а не тормоза после аварии. Тормозную часть не слышим — занос озвучен скрежетом шин. */
      try { a.volume = 0.8; a.currentTime = 1.95; a.play().catch(() => {}); } catch (e) {}
    }
  };
  let toastT = 0;
  function toast(msg, ms) {
    const el = document.createElement('div');
    el.className = 'toast'; el.textContent = msg;
    dom.toast.appendChild(el);
    setTimeout(() => el.remove(), ms || 1600);
  }

  /* ==================== ГЕНЕРАЦИЯ МИРА ==================== */
  const ground = document.createElement('canvas');
  const gctx = ground.getContext('2d');
  const miniTerrain = document.createElement('canvas');
  const MINI_COL = { city: '#57535c', forest: '#33502f', fields: '#5b5a37', zone: '#423c34', swamp: '#2c3d31' };

  /* этап2/р1.2: трасса пролога вкопана в фон (печётся один раз в generateWorld) */
  function bakePrologueRoad(g, r) {
    const y0 = CY * TILE - TILE * 1.1, h = TILE * 2.2;
    g.fillStyle = '#3a3d40';                                   // асфальт
    g.fillRect(0, y0, WORLD_PX, h);
    g.fillStyle = '#33373a';                                   // текстура пятна
    for (let i = 0; i < 140; i++) {
      g.globalAlpha = .25; g.fillRect(r() * WORLD_PX, y0 + r() * h, 10 + r() * 26, 4 + r() * 8); g.globalAlpha = 1;
    }
    g.fillStyle = '#c9c39a';                                   // обочина-кромка
    g.fillRect(0, y0 - 3, WORLD_PX, 3); g.fillRect(0, y0 + h, WORLD_PX, 3);
    // сбитая обочина у места удара — потёртости
    g.globalAlpha = .3; g.fillStyle = '#1c1e20';
    g.fillRect(CX * TILE - 200, y0 + h - 10, 340, 10); g.globalAlpha = 1;
  }

  function generateWorld(seed) {
    const r = mulberry32(seed);
    // целое из seeded-генератора: мир должен воспроизводиться по сиду,
    // иначе сохранение не найдёт свои точки после перезагрузки
    const riS = (a, b) => a + Math.floor(r() * (b - a + 1));
    /* р1.20: сектор Акта 1 — своя карта: лесная глушь без города/асфальта, хижина-база в центре */
    const act1Sector = !!(state.campaign && state.campaign.sector === 'act1');
    /* этап2/р1.2: стартовая локация пролога — трасса в лесном массиве:
       зона 15 клеток вокруг центра — лес (фон и мини-карта), по строке CY вкопана трасса */
    const proReg = act1Sector ? () => 'forest'
      : prologueActive()
        ? (rx, ry) => (Math.abs(rx - CX) < 15 && Math.abs(ry - CY) < 15 ? 'forest' : regionAt(rx, ry))
        : regionAt;
    ground.width = WORLD_PX; ground.height = WORLD_PX;
    /* ГФ2: запекание земли. Первый прогон — общим генератором r (сохраняет детерминизм спавна);
       если атласы ещё грузятся, rebakeGround перепечет фон заново, когда они догрузятся. */
    const bakeGround = () => {
      ground.width = WORLD_PX; ground.height = WORLD_PX;
      ART.paintGround(gctx, WORLD_PX, WORLD_PX, TILE, proReg, r, { wild: !!act1Sector, px: PX });
      if (!act1Sector) bakePrologueRoad(gctx, r);   // р1.13: трасса — часть мира кампании (в Акте 1 дорог нет)
    };
    rebakeGround = bakeGround;
    bakeGround();

    // мини-карта местности (1 пиксель = 1 клетка)
    miniTerrain.width = WORLD_W; miniTerrain.height = WORLD_H;
    const mtc = miniTerrain.getContext('2d');
    for (let y = 0; y < WORLD_H; y++) {
      for (let x = 0; x < WORLD_W; x++) {
        mtc.fillStyle = MINI_COL[proReg(x, y)] || '#333';
        mtc.fillRect(x, y, 1, 1);
      }
    }
    if (state.campaign && state.campaign.sector !== 'act1') {   // р1.13/р1.20: трасса на мини-карте — не в Акте 1
      mtc.fillStyle = '#3a3d40';
      mtc.fillRect(0, CY - 1, WORLD_W, 3);
    }

    state.piles = []; state.rocks = []; state.structs = []; state.occ.clear();

    /* р1.22: хижина занимает 3×3 клетки (по референсу — большой сруб): центр рисует спрайт,
       8 соседей — невидимые блокираторы коллизии */
    const cx = CX, cy = CY;
    if (prologueActive()) {
      addStruct('car_wreck', cx, cy + 2, 1);   // р1.14: остов в кювете за обочиной (carPos согласован)
    } else if (act1Sector) {
      addStruct('hut', cx, cy, 1);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        addStruct('hut_part', cx + dx, cy + dy, 1);
      }
    } else {
      const R = 3;
      for (let x = cx - R; x <= cx + R; x++) {
        for (let y = cy - R; y <= cy + R; y++) {
          const edge = (x === cx - R || x === cx + R || y === cy - R || y === cy + R);
          if (!edge) continue;
          if (y === cy - R && x >= cx - 1 && x <= cx + 1) continue; // проём
          addStruct('wall_wood', x, y, 1);
        }
      }
      addStruct('door', cx, cy - R, 1);
    }

    // Ресурсные точки — тип зависит от локации. Плотность держим прежней (≈0.9% клеток)
    const isPro = prologueActive();   // этап2/р1.1: стартовая локация — трасса, у машины чисто
    /* р1.15: городские улицы рисуются БЕЗ клипа — через весь мир (art.js paintCity: roadY = H*0.47,
       roadX = W*0.53, ширина 1.8T + обочина). р1.13 ошибочно требовал regionAt==='city' — камни
       на дороге вне города оставались. Исключение теперь глобальное. */
    const isPaintedRoad = (rx, ry) =>
      Math.abs(ry - WORLD_H * 0.47) <= 1.4 || Math.abs(rx - WORLD_W * 0.53) <= 1.4;
    const pileCount = Math.round(WORLD_W * WORLD_H * 0.056);
    for (let i = 0; i < pileCount; i++) {
      const x = riS(1, WORLD_W - 2), y = riS(1, WORLD_H - 2);
      const ny = isPro ? cy + 2 : cy;   // р1.14: центр чистоты — кювет с остовом
      const near = Math.abs(x - cx) < (isPro ? 10 : 6) && Math.abs(y - ny) < (isPro ? 10 : 6);
      /* р1.4: на проезжей части ничего не растёт — полоса трассы ±2 клетки от CY */
    const onRoad = Math.abs(y - cy) <= 2;   // р1.13: полоса трассы чиста всегда (дорога — часть мира кампании, а не только пролога)
      if (near || onRoad) continue;
      if (isPaintedRoad(x, y)) continue;   // р1.15: не на асфальте глобальных дорог (и вне города тоже)
      if (state.occ.has(x + ',' + y)) continue;
      const nearCenter = Math.abs(x - cx) < 16 && Math.abs(y - cy) < 16;   // этап2/р1.2: зона трассы — лес
      const mix = (isPro && nearCenter) ? REGION_MIX.forest : (act1Sector ? ACT1_MIX : REGION_MIX[proReg(x, y)]);   // р1.20: Акт 1 — лесной микс + химия (Э4)
      const t = mix[(r() * mix.length) | 0];
      state.piles.push({ x, y, t, hp: PILES[t].hp, dead: 0 });
    }
    // Стартовые ресурсы у базы (в прологе трасса — без стартовых куч)
    if (!isPro) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        state.piles.push({ x: cx + Math.round(Math.cos(a) * 5), y: (isPro ? cy + 2 : cy) + Math.round(Math.sin(a) * 5),
          t: i % 2 ? 'rubble' : 'tree', hp: PILES[i % 2 ? 'rubble' : 'tree'].hp, dead: 0 });   // р1.14/р1.20: вокруг базы (кювет в прологе, хижина в Акте 1)
      }
    }
    // Камни-препятствия (р1.4: не на проезжей части трассы)
    for (let i = 0; i < Math.round(WORLD_W * WORLD_H * 0.011); i++) {
      const x = riS(1, WORLD_W - 2), y = riS(1, WORLD_H - 2);
      if (Math.abs(x - cx) < (isPro ? 10 : 7) && Math.abs(y - (isPro ? cy + 2 : cy)) < (isPro ? 10 : 7)) continue;   // р1.14: чисто у кювета
      if (Math.abs(y - cy) <= 2) continue;   // р1.13: полоса трассы чиста по всей ширине (всегда — дорога часть мира)
      if (isPaintedRoad(x, y)) continue;     // р1.15: и городских дорог (глобальные полосы)
      if (state.occ.has(x + ',' + y)) continue;
      state.rocks.push({ x, y, r: 13 + r() * 6 });
    }

    player.x = (cx + 0.5) * TILE; player.y = (cy + 1.5) * TILE;
    player.hp = player.maxHp; player.food = 100;
    // записки, которые уже появились по сюжету, ложатся на карту
    syncNotes();
  }

  /* ==================== СТРУКТУРЫ ==================== */
  function addStruct(type, x, y, built) {
    const it = ITEMS[type];
    const s = { type, x, y, hp: it.hp, maxHp: it.hp, built: built === undefined ? 1 : built, cool: 0, powered: false, seed: Math.random() * 10 };
    state.structs.push(s);
    state.occ.set(x + ',' + y, s);
    return s;
  }
  function structAt(x, y) { return state.occ.get(x + ',' + y); }
  function removeStruct(s) {
    /* р1.44: медпункт — здание 2×2: снос любой части сносит весь ансамбль (refund один раз) */
    if (s.type === 'medpost' || s.type === 'medpost_part') {
      const anchor = s.type === 'medpost' ? s
        : state.structs.find(m => m.type === 'medpost' && Math.abs(m.x - s.x) <= 1 && Math.abs(m.y - s.y) <= 1);
      const group = anchor
        ? [anchor, ...state.structs.filter(m => m.type === 'medpost_part' && Math.abs(m.x - anchor.x) <= 1 && Math.abs(m.y - anchor.y) <= 1)]
        : [s];
      if (anchor) refund(ITEMS.medpost.cost, 0.5);
      for (const m of group) {
        const i = state.structs.indexOf(m);
        if (i >= 0) state.structs.splice(i, 1);
        state.occ.delete(m.x + ',' + m.y);
      }
      /* р1.61: медпункт разрушен — тост ВСЕГДА (зомби съели ночью / ластик): исчезнуть молча — баг юзера */
      if (state.patients.length) {
        const n = state.patients.length;
        state.patients = [];
        state.campaign.stability = Math.max(0, (state.campaign.stability || 50) - 5);
        toast('🏥 Медпункт разрушен — ' + (n === 1 ? 'пациент не выжил' : 'пациентов не выжило: ' + n), 4200);
      } else {
        toast('🏥 Медпункт разрушен! Построй новый, чтобы лечить спасённых', 4200);
      }
      return;
    }
    const i = state.structs.indexOf(s);
    if (i >= 0) state.structs.splice(i, 1);
    state.occ.delete(s.x + ',' + s.y);
    if (s.type === 'radio_st') { state.radio = false; state.meet = null; }
    /* Э5: снос Торгового поста при открытой лавке — закрываем окно, чтобы не висело над пустым местом */
    if (s.type === 'trade_post' && state.trader && state.trader.def && state.trader.def.post) closeTrade();
    // pickMeetCell() детерминирован: перестановка рации вернёт ту же точку встречи
  }
  const isSolidCell = (x, y) => {
    if (x < 0 || y < 0 || x >= WORLD_W || y >= WORLD_H) return true;
    const s = structAt(x, y);
    if (s && ITEMS[s.type].solid) return true;
    for (const r of state.rocks) if (r.x === x && r.y === y) return true;
    return false;
  };
  function pileAt(x, y) {
    for (const p of state.piles) if (p.x === x && p.y === y && !p.dead) return p;
    return null;
  }

  /* ==================== КОЛЛИЗИИ ==================== */
  function collide(e) {
    const cx = Math.floor(e.x / TILE), cy = Math.floor(e.y / TILE);
    e.blockedBy = null;
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (let x = cx - 1; x <= cx + 1; x++) {
        if (!isSolidCell(x, y)) continue;
        const tx = x * TILE, ty = y * TILE;
        const nx = clamp(e.x, tx, tx + TILE), ny = clamp(e.y, ty, ty + TILE);
        let dx = e.x - nx, dy = e.y - ny;
        let d2 = dx * dx + dy * dy;
        if (d2 >= e.r * e.r) continue;
        if (d2 < 0.0001) {
          // центр внутри тайла — выталкиваем по минимальной оси
          const l = e.x - tx, rr = tx + TILE - e.x, t = e.y - ty, b = ty + TILE - e.y;
          const m = Math.min(l, rr, t, b);
          if (m === l) e.x = tx - e.r; else if (m === rr) e.x = tx + TILE + e.r;
          else if (m === t) e.y = ty - e.r; else e.y = ty + TILE + e.r;
        } else {
          const d = Math.sqrt(d2), push = e.r - d;
          e.x += (dx / d) * push; e.y += (dy / d) * push;
        }
        const s = structAt(x, y);
        if (s) e.blockedBy = s;
      }
    }
  }

  /* ==================== ЭЛЕКТРОСЕТЬ ==================== */
  function updatePower(dt) {
    // компоненты связности по соседним клеткам
    const seen = new Set();
    let gen = 0, use = 0, cap = 0, energy = 0, powered = true;
    for (const s of state.structs) {
      if (seen.has(s)) continue;
      const comp = [];
      const stack = [s];
      seen.add(s);
      while (stack.length) {
        const c = stack.pop(); comp.push(c);
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of nb) {
          const n = structAt(c.x + dx, c.y + dy);
          if (n && !seen.has(n)) { seen.add(n); stack.push(n); }
        }
      }
      let cGen = 0, cUse = 0, cCap = 0, cEnergy = 0;
      for (const c of comp) {
        const it = ITEMS[c.type];
        if (it.power > 0) {
          if (c.type === 'solar') cGen += isNight() ? 0 : it.power * powerMul();
          else if (c.type === 'generator') cGen += (state.inv.wood > 0 ? it.power : 0);
          else cGen += it.power;
        }
        if (it.power < 0) cUse += -it.power;
        if (it.cap) { cCap += it.cap * capMul(); cEnergy += c.energy || 0; }
      }
      cGen *= 1 + (state.skills.tech >= 1 ? 0.10 : 0);   // R2: узел 1 теха — множитель ко всем источникам кластера
      // батареи заряжаются из избытка, и разряжаются при дефиците
      const bal = comp.filter(c => ITEMS[c.type].cap);
      if (cGen > cUse) {
        let surplus = (cGen - cUse) * dt;
        for (const b of bal) {
          const room = ITEMS[b.type].cap * capMul() - (b.energy || 0);
          const add = Math.min(room, surplus);
          b.energy = (b.energy || 0) + add; surplus -= add;
        }
      } else if (cGen < cUse) {
        let deficit = (cUse - cGen) * dt;
        for (const b of bal) {
          const take = Math.min(b.energy || 0, deficit);
          b.energy = (b.energy || 0) - take; deficit -= take;
        }
      }
      let e2 = 0; for (const b of bal) e2 += b.energy || 0;
      // умения списывают ⚡ с батарей: накопленный энергодолг дренит заряд кластера
      if (state.energyDebt > 0 && bal.length) {
        let debt = state.energyDebt, drained = 0;
        for (const b of bal) {
          const take = Math.min(b.energy || 0, debt);
          b.energy -= take; debt -= take; drained += take;
          if (debt <= 0) break;
        }
        state.energyDebt = debt;   // недосписанное ждёт зарядки батарей
        e2 -= drained;
      }
      const ok = (cGen + e2) >= cUse;
      for (const c of comp) c.powered = ok;
      gen += cGen; use += cUse; cap += cCap; energy += e2;
      if (!ok) powered = false;
    }
    state.net = { gen, use, cap, energy, powered };
    // генераторы едят дерево
    genFuelT -= dt;
    if (genFuelT <= 0) {
      genFuelT = 15;
      for (const s of state.structs) if (s.type === 'generator' && state.inv.wood > 0) state.inv.wood--;
    }
  }
  let genFuelT = 15;

  const isNight = () => state.time >= DAY_LEN;
  /* ==================== ЭТАП 3: NPC-спутники ====================
     Лоудер персонажей: добавление NPC = запись в NPC_DATA. Спутник живёт у хаба,
     работает по заданию из окна «Люди», может погибнуть (зомби ночью).
     Подход C (гибрид): координаты без коллизий, движение по прямой к цели. */
  const NPC_DATA = {
    lazar: {
      name: 'Лазарев', role: 'Учёный «Вектора» · работал над вакциной',
      colors: { skin: '#c99b72', jacket: '#dfe6df', pants: '#4a5568', hair: '#8a8378' },
      quotes: [
        'Вакцина… «Вектор-4» — это была не поставка «образцов». Мы работали над ней в «Пробуждении».',
        'Если город её не получит… впрочем, ты сам видел дорогу.',
        'Ключ 7-B лежит в «Пробуждении». Я оставил его там — не думал, что вернусь.'
      ]
    },
    /* р1.22: Крош — сюжетный торговец Акта 1, приходит к хижине (текст реплики — юзера) */
    krosh: {
      name: 'Крош', role: 'Барахольщик · сбежал из Северогорска',
      colors: { skin: '#c99b72', jacket: '#8a6a3a', pants: '#4a4a44', hair: '#6a5a48' },
      quotes: [
        'Тихо! Свои… Я Крош. Мне удалось выбраться из Северогорска, пока его не закрыли.',
        'Город перекрыт наглухо — блокпост «Кольцо», ни туда, ни обратно. Нас небольшая группа, устроили лагерь неподалёку — старая трасса на 52-м.',
        'Там есть заброшенная промзона — мы расположились в котельной. Сейчас отмечу тебе это место на карте.'
      ]
    }
  };
  /* Этап 3: поведение спутника — вызывается из loop, только в песочнице */
  function npcTick(dt) {
    for (const n of state.npcs.slice()) {
      if (n.hp <= 0) continue;
      /* р1.29: ночью Лазарев уходит в хижину (Крош-гость по делу не прячется), на рассвете выходит */
      if (n.id !== 'krosh' && state.campaign.hut) {
        const door = { x: basePos().x, y: basePos().y + 3 * TILE };
        if (isNight() && !n.hidden) {
          const dd = dist(n.x, n.y, door.x, door.y);
          if (dd < 44) {
            n.hidden = true;
            /* р1.31: место внутри хижины — Лазарев стоит у ковра, виден в интерьере */
            n.houseSpot = { x: 236 + 76 * state.npcs.filter(q => q.hidden).length, y: 268 };
          }
          else { n.x += (door.x - n.x) / dd * 80 * dt; n.y += (door.y - n.y) / dd * 80 * dt; }
          continue;   // идёт к двери / уже внутри
        }
        if (!isNight() && n.hidden) { n.hidden = false; n.x = door.x + 26; n.y = door.y; n.target = null; }
      }
      if (n.hidden) continue;   // в хижине — неуязвим и не рисуется
      /* р1.22: Крош дошёл до хижины — рассказывает историю о карантине (один раз) */
      if (n.id === 'krosh' && !state.campaign.traderMet) {
        const s = npcIdleSpot();
        if (Math.hypot(n.x - s.x, n.y - s.y) < 40 && !state.paused) { kroshDialog(); continue; }
      }
      if (n.job === 'rest') {
        n.hp = Math.min(n.maxHp, n.hp + 4 * dt);
        /* р1.10: «Отдых» — постоянный приказ: не самоотменяется при полном HP
           (раньше job=null стирался на первом же тике, и окно «Люди» показывало «ждёт») */
        continue;
      }
      if (n.job === 'craft') {
        n.x += (npcIdleSpot().x - n.x) * Math.min(1, dt * 2);
        n.y += (npcIdleSpot().y - n.y) * Math.min(1, dt * 2);
        n.workT += dt;
        if (n.workT >= 18) { n.workT = 0; state.inv.elec = (state.inv.elec || 0) + 1; updateHUD(); }
        continue;
      }
      if (n.job === 'guard' && isNight()) {
        // цель: ближайший зомби в радиусе 6 клеток от базы
        const b = basePos();
        let z = null, bd = 6 * TILE * 6 * TILE;
        for (const zz of state.zombies) {
          const d2 = (zz.x - b.x) ** 2 + (zz.y - b.y) ** 2;
          if (d2 < bd) { bd = d2; z = zz; }
        }
        if (z) {
          const d = dist(n.x, n.y, z.x, z.y) || 1;
          if (d > 36) {
            const step = Math.min(d - 34, 90 * dt);   // не перелетать цель за кадр
            n.x += (z.x - n.x) / d * step; n.y += (z.y - n.y) / d * step;
          } else {
            z.hp -= 22 * dt;
            if (z.hp <= 0) killZombie(z);
          }
        } else {
          n.x += (b.x - n.x) * Math.min(1, dt * 1.5); n.y += (b.y - n.y) * Math.min(1, dt * 1.5);
        }
      }
      if (n.job === 'gather') {
        // цель: ближайшая неистощённая куча в радиусе 16 клеток от базы (р1.12: было 12 — кольцо 10–12 часто пустое)
        const b = basePos();
        if (!n.target || n.target.dead) {
          let best = null, bd = 16 * TILE * 16 * TILE;
          for (const p of state.piles) {
            if (p.dead) continue;
            const d2 = (p.x * TILE + 18 - b.x) ** 2 + (p.y * TILE + 18 - b.y) ** 2;
            if (d2 < bd) { bd = d2; best = p; }
          }
          n.target = best; n.workT = 0;
        }
        if (n.target) {
          const tx = n.target.x * TILE + 18, ty = n.target.y * TILE + 18;
          const d = dist(n.x, n.y, tx, ty);
          if (d > 22) { n.x += (tx - n.x) / d * 70 * dt; n.y += (ty - n.y) / d * 70 * dt; }
          else {
            n.workT += dt;
            if (n.workT >= 6) {
              n.workT = 0;
              const t = n.target.t;
              /* р1.29: ящик даёт ЭЛЕКТРОНИКУ (было — металл, иконка 🔩 путала со Сплавом) */
              const res = t === 'tree' ? 'wood' : t === 'bush' ? 'food' : t === 'crate' ? 'elec' : 'scrap';
              state.inv[res] = (state.inv[res] || 0) + 1;
              /* р1.29: иконка флоата = РЕАЛЬНЫЙ ресурс (🔩 выглядел как Сплав, а растёт Металл ⚙) */
              addFloat(n.x, n.y - 24, '+1 ' + RES[res].i, '#ffe9a8', 1.5);
              n.target.hp--;
              if (n.target.hp <= 0) n.target.dead = true;
              updateHUD();
            }
          }
        }
      }
      if (!n.job) {   // без задания — стоит у хаба
        const s = npcIdleSpot();
        n.x += (s.x - n.x) * Math.min(1, dt * 1.2); n.y += (s.y - n.y) * Math.min(1, dt * 1.2);
      }
      /* ночные зомби бьют спутника (ближайшая цель из игрок/NPC) */
      if (isNight()) {
        for (const z of state.zombies) {
          const dP = dist(z.x, z.y, player.x, player.y), dN = dist(z.x, z.y, n.x, n.y);
          if (dN < dP && dN < 26) { n.hp -= 9 * dt; break; }
        }
      }
      if (n.hp <= 0) {
        state.npcs = state.npcs.filter(x => x !== n);
        state.campaign.lazarLost = true;
        toast('☠ Лазарев погиб. Миссия «спасти» обесценилась…', 3600);
      }
    }
  }
  /* ==================== Э4: ДИКИЕ ЗАРАЖЁННЫЕ ==================== */
  /* Стадия 1 в мире: спавн по сиду (детерминизм для фазы P), стабилизация аптечкой,
     эскорт за игроком, доставка в медпункт. Ядро кампании: «нашёл → вылечил → пригодился». */
  const WILD_NAMES = ['Серёга', 'Марина', 'Толик', 'Вера', 'Кир', 'Дина', 'Пётр', 'Оля'];
  const WILD_SALT = 0x5711D;   // соль цепочки спавна диких
  function wildRng(n) { return mulberry32((state.seed ^ (WILD_SALT + n * 7919)) >>> 0); }
  function spawnWild() {
    const r = wildRng(state.wildN); state.wildN++;
    let x = 0, y = 0, ok = false;
    for (let t = 0; t < 12 && !ok; t++) {
      const a = r() * Math.PI * 2, dst = (10 + r() * 15) * TILE;
      x = clamp(basePos().x + Math.cos(a) * dst, TILE, WORLD_PX - TILE);
      y = clamp(basePos().y + Math.sin(a) * dst, TILE, WORLD_PX - TILE);
      const cxx = Math.floor(x / TILE), cyy = Math.floor(y / TILE);
      ok = !structAt(cxx, cyy) && !pileAt(cxx, cyy);
    }
    if (!ok) { state.wildT = 20; return false; }   // minor-p4: не спавнить на занятой — короткий retry
    const ph = (r() * WILD_NAMES.length) | 0;
    state.wilds.push({ id: 'wild' + state.wildN, x, y, st: 'st1', hp: 60, maxHp: 60, ph, name: WILD_NAMES[ph], face: 0 });
    state.wildT = CYCLE + Math.floor(r() * CYCLE);   // minor-p4: следующий — 1–2 игровых дня (спека)
    toast('🧍 Слышен стон — в лесу кто-то жив', 3400);
    return true;
  }
  function stabilizeWild(w) {
    if (!w || w.st !== 'st1') return;
    if ((state.inv.medkit || 0) < 1) { toast('🩹 Нужна аптечка'); return; }
    state.inv.medkit--;
    w.st = 'escort'; w.hp = w.maxHp;
    state.campaign.stability = (state.campaign.stability || 50) + 2;
    toast('🩹 ' + w.name + ' перевязан. Идёт за тобой — подведи к двери медпункта, он зайдёт сам', 4200);   // р1.62: подсказка куда нести
    buildInv(); updateHUD();
  }
  function acceptPatient(w, i) {
    /* Э4-ревью: койки конечны — третий не принимается невидимым */
    if (state.patients.length >= (ITEMS.medpost.beds || 2)) {
      toast('🏥 Койки заняты — вылечите или выписайте кого-то', 3200);
      return;
    }
    state.wilds.splice(i, 1);
    state.patients.push({ id: w.id, name: w.name, day0: state.day, ph: w.ph, frozen: 0 });
    toast('🏥 ' + w.name + ' улёгся в медпункт. Лечение — 2 дня', 3600);
  }
  function wildDies(w, why) {
    const i = state.wilds.indexOf(w);
    if (i >= 0) state.wilds.splice(i, 1);
    state.campaign.stability = Math.max(0, (state.campaign.stability || 50) - 5);
    toast('☠ ' + (why || 'Спасаемый не выжил…'), 3600);
    addParts(w.x, w.y, 8, '#a33');
  }
  function damageWild(w, dmg) {
    if (!w || w.hp === undefined) return;
    w.hp -= dmg;
    addBlood(w.x, w.y, 3, 0);
    if (w.hp <= 0) wildDies(w, w.name + ' не выжил. «Стал одним из них»…');
  }
  function wildTick(dt) {
    if (state.campaign.act1 && !prologueActive()) {
      state.wildT -= dt;
      if (state.wildT <= 0) {
        if (state.wilds.length < 2) spawnWild();
        else state.wildT = 20;   // кап — короткий retry без расхода rng-цепочки
      }
    }
    const mp = state.structs.find(s => s.type === 'medpost');
    for (let i = state.wilds.length - 1; i >= 0; i--) {
      const w = state.wilds[i];
      if (w.st === 'escort') {
        const dx = player.x - w.x, dy = player.y - w.y, d = Math.hypot(dx, dy) || 1;
        if (d > 46) { w.x += (dx / d) * 34 * dt; w.y += (dy / d) * 34 * dt; w.face = Math.atan2(dy, dx); }
        /* р1.62: подвёл спасённого к двери медпункта — он САМ заходит (гейт коек тот же) */
        if (tryAcceptAtDoor(w, i, dt)) continue;
      } else if (w.st === 'toMed') {
        if (!mp) { wildDies(w, '🏥 Медпункт разрушен — подопечный не выжил'); continue; }
        /* р1.61: цель — ДВЕРЬ (правый-нижний угол здания 2×2), не якорный угол */
        const dx = (mp.x + 1.7) * TILE - w.x, dy = (mp.y + 1.5) * TILE - w.y, d = Math.hypot(dx, dy) || 1;
        /* р1.61: порог с учётом шага (большой dt не перепрыгивает дверь) */
        if (d < 46 + 30 * dt) {
          acceptPatientOrWait(w, dt);
          continue;
        }
        w.x += (dx / d) * 30 * dt; w.y += (dy / d) * 30 * dt; w.face = Math.atan2(dy, dx);
      }
    }
  }
  /* р1.62: приём у двери: койки заняты → ждёт с тостом раз в 5с; свободно → заходит */
  function acceptPatientOrWait(w, dt) {
    if (state.patients.length >= (ITEMS.medpost.beds || 2)) {
      w.waitT = (w.waitT || 0) - dt;
      if ((w.waitT || 0) <= 0) { toast('🏥 Койки заняты — ' + w.name + ' ждёт у входа', 3200); w.waitT = 5; }
      return;
    }
    acceptPatient(w, state.wilds.indexOf(w));
  }
  function tryAcceptAtDoor(w, i, dt) {
    const mp = state.structs.find(s => s.type === 'medpost');
    if (!mp) return false;
    const d = Math.hypot((mp.x + 1.7) * TILE - w.x, (mp.y + 1.5) * TILE - w.y);
    if (d >= 46 + 30 * dt) return false;
    const pBefore = state.patients.length;
    acceptPatientOrWait(w, dt);
    return state.patients.length > pBefore || state.wilds.indexOf(w) >= 0;   // принят или ждёт у двери
  }
  function wildDialog(w) {
    if (w.st === 'st1') {
      showDialog({
        chapter: 'Спасение', title: '🧍 ' + w.name + ' — заражённый',
        text: 'Сидит в стороне, тяжело дышит. 🟢 Стадия 1 — ещё человек. Без аптечки скоро станет «одним из них». Аптечки продаёт Крош (🪙 50) и крафтятся в медпункте (🧵 2 + 🔋 1).',
        choices: [
          { label: '🩹 Перевязать (аптечка ×1)', need: () => (state.inv.medkit || 0) > 0, needTxt: 'Нужна аптечка — продаёт Крош или крафт в медпункте', act: () => stabilizeWild(w) },
          { label: '🚶 Уйти', act: () => {} }
        ]
      });
    } else if (w.st === 'escort') {
      const mp = state.structs.find(s => s.type === 'medpost');
      showDialog({
        chapter: 'Спасение', title: '🧍 ' + w.name,
        text: '«Спасибо, что не бросил. Куда теперь?»',
        choices: [
          { label: '🏥 К медпункту', need: () => !!mp, needTxt: 'Сначала построй медпункт', act: () => { w.st = 'toMed'; toast('🏥 ' + w.name + ' ковыляет к медпункту', 3000); } },
          { label: 'Дальше со мной', act: () => {} }
        ]
      });
    } else {
      showDialog({ chapter: 'Спасение', title: '🧍 ' + w.name, text: 'Ковыляет к медпункту, держась за бок.' });
    }
  }
  function npcDialog(n) {
    /* Э4: спасённые не в NPC_DATA — диалог из имени/роли спасённого */
    const def = NPC_DATA[n.id] || (n.saved ? { name: n.name, role: 'Спасённый · живёт у базы',
      quotes: ['«Спасибо, что не бросил. Скажи, где помочь, — и я там»',
               '«Работать буду — кормить надо не только себя»',
               '«Здесь теперь мой дом»'] } : null);
    if (!def) return;
    const q = state.day >= 2 ? def.quotes[2] : def.quotes[0];
    showDialog({
      chapter: 'Разговор', title: '🧍 ' + def.name + ' — ' + def.role.split(' · ')[0],
      text: '«' + q + '»',
      choices: [{ label: 'Понятно' }]
    });
  }
  /* р1.22: сюжетный приход торговца — «через пару часов» после начала Акта 1 */
  function spawnTraderNpc() {
    const c = state.campaign;
    if (c.traderNpc || c.traderMet) return;
    c.traderNpc = true;
    state.npcs.push({ id: 'krosh', hp: 100, maxHp: 100, job: null, x: basePos().x + 440, y: basePos().y + 320, workT: 0, target: null });
    toast('🚶 Кто-то идёт к хижине…', 3200);
    sfx.pick();
  }
  function kroshDialog() {
    const def = NPC_DATA.krosh;
    showDialog({
      chapter: 'Акт 1 · «Лагерь на 52-м»', title: '🧍 Крош — барахольщик',
      text: '«' + def.quotes[0] + ' ' + def.quotes[1] + ' ' + def.quotes[2] + '»',
      choices: [{ label: '🤝 Добро пожаловать', act: kroshDone }]
    });
  }
  function kroshDone() {
    state.campaign.traderMet = true;
    state.campaign.traderNpc = false;
    state.npcs = state.npcs.filter(n => n.id !== 'krosh');
    state.campTrader = { hp: 150, maxHp: 150, shootT: 0, dead: false };   // р1.29: торговец — живая цель
    toast('🛒 Лагерь на 52-м: торговая точка отмечена на карте', 3600);
    openHutMap();   /* р1.46: «сейчас отмечу тебе это место на карте» — карта РЕАЛЬНО открывается с маркером лагеря */
    updateHUD(); save();
  }
  /* р1.29: торговец отбивается и сам является целью зомби; ночью прячется в лагере */
  function updateTrader(dt) {
    const tr = state.campTrader;
    if (!tr || !state.campaign.traderMet) return;
    const cell = traders()[0];
    if (!cell) return;
    tr.x = cell.x; tr.y = cell.y;
    if (tr.dead) {   // р1.29: погиб — вернётся утром целым (ровно на переходе ночь→день, не каждый кадр)
      tr.hidden = true;
      if (isNight()) tr.deadNight = true;
      else if (tr.deadNight) { tr.deadNight = false; tr.dead = false; tr.hp = tr.maxHp; toast('🛒 Крош вернулся в лагерь', 2600); }
      return;
    }
    tr.hidden = isNight();                                   // ночь — в котельной лагеря
    if (tr.hidden) return;
    tr.shootT -= dt;
    let best = null, bd = 150 * 150;
    for (const z of state.zombies) {
      const d2 = (z.x - tr.x) ** 2 + (z.y - tr.y) ** 2;
      if (d2 < bd) { bd = d2; best = z; }
    }
    if (best && tr.shootT <= 0) {                            // отбивается из обреза
      tr.shootT = 1.15;
      shoot(tr.x, tr.y - 14, best.x, best.y, 30, 'p');
      addFloat(tr.x, tr.y - 30, 'бах!', '#e0b062', 0.6);
      sfx.pick();
    }
  }
  /* Э5: боец лагеря на репутации 100 — ночью у базы, стреляет по зомби.
     Транзиент: в сейв не пишется, восстанавливается из репутации. */
  function campAllyTick(dt) {
    if (repCamp() < 100) { state.campAlly = null; return; }
    if (!isNight() || !state.zombies.length) { state.campAlly = null; return; }
    if (!state.campAlly) {
      const b = basePos();
      state.campAlly = { x: b.x + 46, y: b.y - 24, hp: 120, maxHp: 120, shootT: 0, dead: false };
    }
    const a = state.campAlly;
    if (a.dead) return;                      // до рассвета не возвращается
    a.shootT -= dt;
    let best = null, bd = 300 * 300;
    for (const z of state.zombies) {
      const d2 = (z.x - a.x) ** 2 + (z.y - a.y) ** 2;
      if (d2 < bd) { bd = d2; best = z; }
    }
    if (best && a.shootT <= 0) {
      a.shootT = 0.8;
      shoot(a.x, a.y - 14, best.x, best.y, 24, 'p');
      addFloat(a.x, a.y - 30, 'бах!', '#e0b062', 0.6);
      sfx.pick();
    }
  }
  /* Этап 3: окно «Люди» */
  function renderNpcs() {
    dom.npcList.innerHTML = '';
    for (const n of state.npcs) {
      const def = NPC_DATA[n.id] || (n.saved ? { name: n.name, role: 'Спасённый · живёт у базы',
        quotes: ['«Спасибо, что не бросил. Скажи, где помочь, — и я там»',
                 '«Работать буду — кормить надо не только себя»',
                 '«Здесь теперь мой дом»'],
        colors: { skin: '#d9c3a4', jacket: '#7a8a6a', pants: '#4a4034', hair: '#2a2018' } } : NPC_DATA.lazar);
      const card = document.createElement('div');
      card.className = 'npc-card';
      const cv = document.createElement('canvas');
      cv.width = 64; cv.height = 76;
      drawNpcPortrait(cv.getContext('2d'), n.id, 64, n.saved ? def.colors : null);
      card.appendChild(cv);
      const info = document.createElement('div');
      info.className = 'npc-info';
      const nm = document.createElement('div');
      nm.className = 'npc-nm'; nm.textContent = def.name;
      const role = document.createElement('div');
      role.className = 'npc-role'; role.textContent = def.role;
      const hp = document.createElement('div');
      hp.className = 'npc-hp'; hp.innerHTML = '<i style="width:' + Math.max(0, n.hp / n.maxHp * 100) + '%"></i>';
      const stt = document.createElement('div');
      stt.className = 'tiny'; stt.style.textAlign = 'left';
      stt.textContent = '❤ ' + Math.ceil(n.hp) + '/' + n.maxHp + ' · задание: ' + (NPC_JOB_LBL[n.job] || 'ждёт');
      const jobs = document.createElement('div');
      jobs.className = 'npc-jobs';
      /* Э4: Лазарев умеет Производство; спасённые — Стройку вместо него */
      const jobList = n.saved
        ? [['gather', '🪵 Сбор'], ['build', '🔨 Стройка'], ['guard', '🛡 Охрана'], ['rest', '🛌 Отдых']]
        : [['gather', '🪵 Сбор'], ['craft', '⚙ Производство'], ['guard', '🛡 Охрана'], ['rest', '🛌 Отдых']];
      for (const [j, lbl] of jobList) {
        const b = document.createElement('button');
        b.className = 'npc-job' + (n.job === j ? ' on' : '');
        b.textContent = lbl;
        b.onclick = () => { n.job = n.job === j ? null : j; n.workT = 0; n.target = null; renderNpcs(); updateHUD(); };
        jobs.appendChild(b);
      }
      const quote = document.createElement('div');
      quote.className = 'npc-quote'; quote.textContent = '«' + (state.day >= 2 ? def.quotes[2] : def.quotes[0]) + '»';
      info.appendChild(nm); info.appendChild(role); info.appendChild(hp);
      info.appendChild(stt); info.appendChild(jobs); info.appendChild(quote);
      card.appendChild(info);
      dom.npcList.appendChild(card);
    }
    if (!state.npcs.length) dom.npcList.innerHTML = '<div class="tiny">Спутников нет. Ветку «спасти» упустили…</div>';
  }
  function openNpcs() { renderNpcs(); dom.menuOverlay.classList.add('hidden'); dom.npcsOverlay.classList.remove('hidden'); state.paused = true; }
  function closeNpcs() { dom.npcsOverlay.classList.add('hidden'); state.paused = readingOpen(); }
  function updateProTip() {
    if (!dom.proTip) return;
    /* р1.28: подсказка «Лазарев ждёт задания» — только с Акта 1 (юзер: «убрать это из пролога»).
       р1.31: ночью скрыта — Лазарев ночует в хижине, «останется один у базы» больше не правда */
    const show = !prologueActive() && state.campaign.act1 && !isNight() &&
      state.npcs.length > 0 && state.npcs.every(n => !n.job && !n.hidden);
    dom.proTip.classList.toggle('hidden', !show);
    if (show) dom.proTip.textContent = '👥 Лазарев ждёт задания — окно «Люди» в меню';
  }
  function spawnNpcDummy(id) {   // Этап 3: спрайт-стенд — рисует NPC-данные без игрового влияния
    const def = NPC_DATA[id || 'lazar'];
    state.npcs.push({ id: def === NPC_DATA.lazar ? 'lazar' : id, hp: 100, maxHp: 100, job: null,
      x: player.x + 80, y: player.y, workT: 0, target: null, dummy: true });
  }
  function npcIdleSpot() {
    const c = basePos();
    /* р1.22: у большой хижины (3×3) точка сбора — справа от дома, не внутри него */
    if (state.campaign && state.campaign.hut) return { x: c.x + 2.9 * TILE, y: c.y + 0.9 * TILE };
    return { x: c.x + 1.6 * TILE, y: c.y + 1.2 * TILE };
  }
  function drawNpcSprite(n, x, y) {
    const def = NPC_DATA[n.id] || NPC_DATA.lazar;
    /* ГФ8.14: Крош и Лазарев — пиксельные (krosh.png / lazarus_walk.png), прочие — процедурный фолбэк.
       ГФ12: спасённые survN — пиксельный survivor.png */
    const sheet = n.id === 'krosh' ? PX.krosh : (n.id === 'lazar' ? PX.lazWalk : (String(n.id).startsWith('surv') ? PX.surv : null));
    if (sheet && sheet.ok && (n.id === 'krosh' || n.id === 'lazar' || String(n.id).startsWith('surv'))) {
      const fr = Math.floor(state.t * (n.job ? 1.1 : 0.4)) % 6;
      const S = 2, BX = 24, BY = 20, BW = 16, BH = 26;   // кроп тела — как у героя
      ART.softShadow(ctx, x, y + 2, 13, 4, 0.28);
      ctx.save(); ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sheet, fr * 64 + BX, BY, BW, BH, x - (BW * S) / 2, y - BH * S + 6, BW * S, BH * S);
      ctx.restore();
    } else {
      ART.drawHuman(ctx, x, y, { phase: state.t * (n.job ? 0.9 : 0.35), face: 1, colors: def.colors, scale: 1 });
    }
    if (n.hp < n.maxHp) {   // HP-полоска над головой при ранении
      const w = 34, y0 = y - 42;
      ctx.fillStyle = 'rgba(8,12,10,.75)'; ctx.fillRect(x - w / 2 - 1, y0 - 1, w + 2, 5);
      ctx.fillStyle = '#c14a46'; ctx.fillRect(x - w / 2, y0, w * Math.max(0, n.hp / n.maxHp), 3);
    }
  }
  function drawNpcPortrait(g, id, size, colOv) {   // Этап 3: аватар NPC для окна «Люди» (мини-рендер); Э4: цвета спасённого
    const def = colOv ? { colors: colOv } : (NPC_DATA[id] || NPC_DATA.lazar);
    g.clearRect(0, 0, size, size * 76 / 64);
    const S = size / 64;
    g.scale(S, S);
    const ell = (cx, cy, rx, ry, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, 7); g.fill(); };
    const C = def.colors;
    ell(32, 70, 20, 5, 'rgba(0,0,0,.35)');
    ell(26, 58, 8, 12, C.pants); ell(38, 58, 8, 12, C.pants);
    ell(26, 68, 7, 3, '#2b2f33'); ell(38, 68, 7, 3, '#2b2f33');
    g.fillStyle = C.jacket;
    g.beginPath(); g.moveTo(18, 64); g.quadraticCurveTo(14, 32, 32, 30);
    g.quadraticCurveTo(50, 32, 46, 64); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,.08)';
    g.beginPath(); g.moveTo(26, 60); g.quadraticCurveTo(24, 36, 32, 33);
    g.quadraticCurveTo(38, 40, 36, 60); g.closePath(); g.fill();
    ell(16, 44, 4.5, 10, C.jacket); ell(48, 44, 4.5, 10, C.jacket);
    ell(14, 53, 4, 4, C.skin); ell(50, 53, 4, 4, C.skin);
    ell(32, 22, 11, 12, C.skin);
    ell(32, 13, 10.5, 6, C.hair);
    ell(28, 22, 1.6, 2, '#3a3128'); ell(36, 22, 1.6, 2, '#3a3128');
  }
  function drawNpcHints() {   // имена-плашки над спутниками (экранные координаты)
    ctx.font = 'bold 11.5px system-ui'; ctx.textAlign = 'center';
    for (const n of state.npcs) {
      if (n.hidden) continue;   // р1.29: в хижине — без плашки
      const sx = n.x - cam.x, sy = n.y - cam.y;
      if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;
      const JOB = { gather: '🪵 Сбор', craft: '⚙ Производство', guard: '🛡 Охрана', rest: '🛌 Отдых' };
      /* р1.13: плашка сбора показывает фактический ресурс (юзер не видел, что Лазарев собирает еду, а не дерево) */
      const label = n.job === 'gather' && n.target
        ? (n.target.t === 'tree' ? '🪵 Сбор' : n.target.t === 'bush' ? '🍎 Сбор' : '🔩 Сбор')
        : (JOB[n.job] || '🧍 ' + NPC_DATA[n.id].name);
      ctx.fillStyle = 'rgba(12,18,14,.78)';
      ctx.strokeStyle = 'rgba(232,161,60,.55)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(sx - 46, sy - 38, 92, 18, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e8d9b8';
      ctx.fillText(label, sx, sy - 25);
      /* р1.16: полоска работы — сбор/производство видны постоянно, а не только вспышкой раз в 6–18 с */
      const workDur = n.job === 'gather' ? 6 : n.job === 'craft' ? 18 : 0;
      if (workDur) {
        const p = Math.max(0, Math.min(1, n.workT / workDur));
        ctx.fillStyle = 'rgba(12,18,14,.7)';
        ctx.fillRect(sx - 22, sy - 8, 44, 5);
        ctx.fillStyle = '#8fd07a';
        ctx.fillRect(sx - 21, sy - 7, 42 * p, 3);
      }
    }
    ctx.textAlign = 'left';
  }
  /* ==================== ЭТАП 2: ПРОЛОГ «47-й КИЛОМЕТР» ====================
     Сценарный режим поверх мира: state.campaign.prologue { scene:0..4, found, doorTaps,
     bleed, sceneT, groanT, fade, boom, armBandage, it:{medkit,bandage,vaccine} }.
     Гард мира — в updateWaves/updatePlayer/hurtPlayer; пропсы — state.props. */
  function prologueActive() { return !!(state.campaign && state.campaign.prologue); }
  /* р1.18: «пролог-фаза» = весь период до Акта 1 (флаг campaign.act1 не выставлен):
     заражённых нет вовсе, строительство/крафт закрыты — Артём ещё не умеет строить */
  function preAct1() { return !!(state.campaign && !state.campaign.act1); }
  /* р1.17: видимая строка задачи пролога — игрок всегда знает следующий шаг (без угадывания по тостам) */
  function updateProObj() {
    if (!dom.proObj) return;
    let t = '';
    const pr = state.campaign && state.campaign.prologue;
    if (pr) {
      if (pr.scene === 0) t = '🎯 Довези груз до города…';
      else if (pr.scene === 2) t = pr.bleed ? '🎯 Ты ранен: открой инвентарь и примени бинт' : '🎯 Подойди к Лазареву и тапни по нему';
      else if (pr.scene === 3) t = '🎯 Реши судьбу Лазарева';
      else if (pr.scene === 4) t = '🎯 Освойся: машина — твой дом';
    } else if (preAct1()) {   // р1.19/р1.20: свободная фаза после «Освоиться»
      t = state.campaign.hutQuest ? '🗺 Открой карту Лазарева — в меню' : '🎯 Собери ресурсы и осмотрись';
    }
    if (dom.proObj._t === t) return;   // не дёргаем DOM без смены
    dom.proObj._t = t;
    dom.proObj.textContent = t;
    dom.proObj.classList.toggle('hidden', !t);
  }
  function carPos() { return { x: (CX + 0.5) * TILE, y: (CY + 2.5) * TILE }; }   /* р1.14: остов в кювете, 2 клетки ниже осевой — авария заканчивается на обочине, не на асфальте */
  function basePos() {   /* р1.19: база динамическая — остов до перехода, хижина после прибытия (Акт 1) */
    const h = state.campaign && state.campaign.hut;
    /* Э5-фикс: легаси-сейвы хранят hut как булев флаг — h.cx от true давал NaN в координатах базы */
    return h && typeof h === 'object' ? { x: (h.cx + 0.5) * TILE, y: (h.cy + 0.5) * TILE } : carPos();
  }
  /* тексты кабины — подаются авто-панелями в поездке (PRO_PANELS) */
  const PRO_TXT = {
    hero:  { chapter: '47-й километр', title: '🧍 Соколов', text: 'Ужасная погода… ничего не видно… ещё и радио барахлит…' },
    radio: { chapter: 'Утро. Салон', title: '📻 Радио', text: '…сиг… …Северогорск закрыт на карантин… не подъезжайте к центру… …повторяю… …сиг…' },
    phone: { chapter: 'Утро. Салон', title: '📱 Телефон', text: '«Ты уже выехал?»\n«Катя спрашивает, когда ты приедешь»\n«Дорогу на Северогорск перекрыли — езжай через 47-й километр»' },
    pass:  { chapter: 'Утро. Салон', title: '🪪 Пропуск', text: '«Вектор-4». Соколов А.В.\nДоступ: уровень 3.' },
    case:  { chapter: 'Утро. Салон', title: '🧰 Кейс', text: 'Служебный. Пломба целая — не открывался.\nВнутри — хладо-контейнер с вакциной «Вектор-4».' }
  };
  function newCampaign() {
    return { stability: 50, lazarus: null, repTiers: {},
      prologue: { scene: 0, sceneT: 0, found: {}, doorTaps: 0, bleed: false, groanT: 0, fade: 0, boom: false, armBandage: false,
        ride: { sci: null, sciSpawned: false, hitSci: false, hitTree: false, angle: 0 },
        it: { medkit: 0, bandage: 0, antibiotic: 0, vaccine: 0 } } };
  }
  function addStability(d) {
    state.campaign.stability = Math.max(0, Math.min(100, (state.campaign.stability == null ? 50 : state.campaign.stability) + d));
    updateHUD();
  }
  /* showDialog — единый бумажный диалог пролога: заголовок, текст, кнопки-выборы.
     choice.need() false → кнопка гаснет с подсказкой чего не хватает. */
  function showDialog(o) {
    console.log('DIALOG:', o.title);
    dom.proChapter.textContent = o.chapter || '';
    dom.proDate.textContent = '47-й километр';
    dom.proTitle.textContent = o.title || '';
    dom.proText.textContent = o.text || '';
    dom.proChoices.innerHTML = '';
    for (const c of (o.choices || [{ label: 'Понятно' }])) {
      const b = document.createElement('button');
      const ok = !c.need || c.need();
      b.className = ok ? 'ghost' : 'ghost poor';
      b.innerHTML = c.label + (ok ? '' : '<div class="tiny">' + (c.needTxt || 'Недоступно') + '</div>');
      b.onclick = () => {
        if (!ok) { toast(c.needTxt || 'Не хватает предметов', 2200); return; }
        closeDialog();
        if (c.act) c.act();
      };
      dom.proChoices.appendChild(b);
    }
    dom.proOverlay.classList.remove('hidden');
    state.paused = true;
  }
  function closeDialog() {
    dom.proOverlay.classList.add('hidden');
    /* р1.28: дом держит паузу — закрытие любого диалога (Крош и др.) не отпускает мир,
       пока герой внутри (это и убивало его: мир оживал, а он стоял без защиты) */
    const inHouse = dom.houseOverlay && !dom.houseOverlay.classList.contains('hidden');
    state.paused = inHouse ? true : readingOpen();
    const pr = state.campaign && state.campaign.prologue;
    if (pr && pr.pendingScene) { const n = pr.pendingScene; pr.pendingScene = null; enterScene(n); }
  }
  function openCarHub() {
    showDialog({
      chapter: 'Хаб', title: '🚗 Остов машины',
      text: 'Укрытие на первую ночь.',
      choices: [{ label: 'Понятно' }]
    });
  }
  function showHub() { console.log('SHOWHUB scene=', state.campaign.prologue && state.campaign.prologue.scene, new Error().stack.split(String.fromCharCode(10)).slice(1, 3).join(' << '));
    showDialog({
      chapter: 'День 1', title: '🚗 Машина — твой дом теперь',
      text: 'Остов машины — укрытие на первую ночь.',
      choices: [{ label: 'Освоиться', act: exitPrologue }]
    });
  }
  function exitPrologue() {
    state.campaign.prologue = null;
    document.body.classList.remove('in-prologue');   // р1.33
    state.props = [];   // р1.12: спутник = NPC-сущность; проп-двойник у машины больше не оставляем (выглядел как «второй Лазарев»)
    if (state.campaign.lazarus === 'left') { const c = carPos(); addDecal(c.x, c.y, 26, '#5a2a22'); }
    // Этап 3: спасённый Лазарев становится спутником (state.npcs[0])
    if (state.campaign.lazarus === 'saved') {
      const s = npcIdleSpot();
      state.npcs.push({ id: 'lazar', hp: 100, maxHp: 100, job: null, x: s.x, y: s.y, workT: 0, target: null });
    }
    toast('🏜 Ты выбрался. Пока тихо — заражённых рядом нет', 3200);   // р1.18: волн до Акта 1 нет
    state.campaign.hutT = 0; state.campaign.hutGot = 0;   // р1.19: таймер квеста «Хижина» отсчитывается от выхода
    updateProObj();   // р1.17: пролог снят — планка задачи гаснет
    buildInv(); updateHUD(); save();
  }
  /* р1.20: квест «Хижина» — реплика Лазарева (или монолог) и КАРТА местности.
     Тап по маркеру хижины на карте = переход в Акт 1 на НОВУЮ карту (юзер: «за машиной вернёмся позже»). */
  function startHutQuest() {
    const c = state.campaign;
    c.hutQuest = true;
    const saved = c.lazarus === 'saved';
    showDialog({
      chapter: 'Дорога домой', title: saved ? '🧍 Лазарев' : '🤔 Соколов',
      text: saved
        ? '«Артём… я раньше в этих лесах работал. Недалеко отсюда есть хижина — прочная, заброшенная. Нам нужно до неё добраться. За машиной вернёмся позже». Он разворачивает мятую схему местности.'
        : 'Дым над лесом — тонкий, живой. У машины нам не удержаться. На старой схеме этого участка к северо-западу — лесная хижина. За машиной вернёмся позже.',
      choices: [{ label: '🗺 Показать карту', act: openHutMap }]
    });
    updateProObj(); save();
  }
  /* р1.20: карта-оверлей. Всё рисование — примитивы canvas (переносимо в тесты). */
  let mapMarker = { x: 0, y: 0 };
  function openHutMap() {
    dom.mapOverlay.classList.remove('hidden');
    state.paused = true;
    drawHutMap();
    updateProObj();
  }
  function closeHutMap() {
    dom.mapOverlay.classList.add('hidden');
    state.paused = readingOpen();
    updateProObj();
  }
  function drawHutMap() {
    const cv = dom.mapCanvas; if (!cv || !cv.getContext) return;
    const g = cv.getContext('2d');
    const W = cv.width || 620, H = cv.height || 430;   // р1.20: у заглушек width=0 — фолбэк на канонический размер
    /* пергамент */
    g.fillStyle = '#cdb992'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = i % 2 ? 'rgba(120,98,64,0.10)' : 'rgba(94,74,46,0.08)';
      const x = Math.random() * W, y = Math.random() * H, r2 = 8 + Math.random() * 30;
      g.beginPath(); g.arc(x, y, r2, 0, 6.2832); g.fill();
    }
    g.strokeStyle = '#6b5030'; g.lineWidth = 5;
    g.strokeRect(10, 10, W - 20, H - 20);
    /* лес: ёлки-пиктограммы */
    for (let i = 0; i < 46; i++) {
      const x = 40 + Math.random() * (W - 80), y = 40 + Math.random() * (H - 80);
      g.fillStyle = 'rgba(58,84,52,0.55)';
      g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x - 6, y + 6); g.lineTo(x + 6, y + 6); g.closePath(); g.fill();
      g.fillStyle = 'rgba(70,60,40,0.7)'; g.fillRect(x - 1, y + 6, 2, 4);
    }
    /* трасса с разметкой и кюветом */
    const roadY = H * 0.62;
    g.fillStyle = '#4a4640'; g.fillRect(0, roadY - 14, W, 28);
    g.strokeStyle = 'rgba(226,206,120,0.6)'; g.lineWidth = 2;
    if (g.setLineDash) { g.setLineDash([14, 12]); }
    g.beginPath(); g.moveTo(0, roadY); g.lineTo(W, roadY); g.stroke();
    if (g.setLineDash) { g.setLineDash([]); }
    /* ручей */
    g.strokeStyle = 'rgba(96,124,128,0.7)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(W * 0.12, H * 0.16);
    g.quadraticCurveTo(W * 0.4, H * 0.52, W * 0.3, H * 0.9); g.stroke();
    /* остов машины — «ты здесь» */
    const carX = W * 0.52, carY = roadY + 26;
    g.fillStyle = '#a8443c';
    g.fillRect(carX - 9, carY - 5, 18, 9);
    const tt = state ? state.t : 0;
    g.fillStyle = 'rgba(156,243,160,0.95)';
    g.beginPath(); g.arc(carX, carY - 14, 4, 0, 6.2832); g.fill();
    g.strokeStyle = 'rgba(156,243,160,0.4)'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(carX, carY - 14, 7 + Math.sin(tt * 3) * 1.5, 0, 6.2832); g.stroke();
    /* маркер хижины — цель, пульсирует */
    const hx = W * 0.24, hy = H * 0.30;
    mapMarker = { x: hx, y: hy };
    const p = 6 + Math.sin(tt * 4) * 2;
    g.strokeStyle = 'rgba(240,192,90,0.55)'; g.lineWidth = 2.5;
    g.beginPath(); g.arc(hx, hy, p + 6, 0, 6.2832); g.stroke();
    g.fillStyle = '#f0c05a';
    g.beginPath(); g.arc(hx, hy, p, 0, 6.2832); g.fill();
    g.fillStyle = '#4a3820';
    g.beginPath(); g.moveTo(hx - 6, hy + 4); g.lineTo(hx, hy - 5); g.lineTo(hx + 6, hy + 4); g.closePath(); g.fill();
    /* подписи */
    g.fillStyle = '#4a3820'; g.font = 'bold 15px serif';
    g.fillText('хижина', hx - 22, hy - 16);
    g.font = '12px serif';
    g.fillText('трасса Р-17 · остов — ты здесь', carX + 14, carY + 5);
    /* р1.46: маркер лагеря Кроша — после знакомства с торговцем */
    if (state.campaign && state.campaign.traderMet) {
      const lx = W * 0.86, ly = roadY - 34;
      g.strokeStyle = 'rgba(240,192,90,0.5)'; g.lineWidth = 2;
      g.beginPath(); g.arc(lx, ly, 10 + Math.sin(tt * 3.4) * 1.6, 0, 6.2832); g.stroke();
      g.fillStyle = '#e8a04a';
      g.beginPath(); g.arc(lx, ly, 5.5, 0, 6.2832); g.fill();
      g.fillStyle = '#4a3820'; g.font = 'bold 14px serif';
      g.fillText('лагерь · котельная', lx - 62, ly - 18);
    }
    /* компас (по референсу — в углу) */
    const kx = W - 52, ky = H - 52;
    g.strokeStyle = '#6b5030'; g.lineWidth = 3;
    g.beginPath(); g.arc(kx, ky, 22, 0, 6.2832); g.stroke();
    g.fillStyle = '#6b5030';
    g.beginPath(); g.moveTo(kx, ky - 18); g.lineTo(kx - 5, ky + 4); g.lineTo(kx + 5, ky + 4); g.closePath(); g.fill();
    g.fillStyle = '#8a6a40'; g.font = 'bold 13px serif'; g.fillText('С', kx - 5, ky - 26);
  }
  function mapTap(ev) {
    const cv = dom.mapCanvas; if (!cv) return;
    const rect = cv.getBoundingClientRect ? cv.getBoundingClientRect() : { left: 0, top: 0 };
    /* ГФ8.13: канвас карты масштабируется CSS (width:100%) — координаты тапа переводим в пиксели
       канваса, иначе на телефоне тап по метке «хижина» не попадал в радиус (класс бага из хижины). */
    const kx = rect.width ? cv.width / rect.width : 1, ky = rect.height ? cv.height / rect.height : 1;
    const x = ((ev.clientX || 0) - (rect.left || 0)) * kx, y = ((ev.clientY || 0) - (rect.top || 0)) * ky;
    const R = rect.width ? Math.max(26, 30 * cv.width / rect.width) : 26;   // ~30 CSS px под палец
    if (Math.hypot(x - mapMarker.x, y - mapMarker.y) < R) {
      closeHutMap();
      enterAct1();
    }
  }
  /* р1.20: прибытие = НОВАЯ карта Акта 1: свой сид, хижина в центре, мир просыпается */
  function enterAct1() {
    const c = state.campaign;
    c.sector = 'act1';
    c.act1Seed = (Math.random() * 0x7fffffff) | 0;
    c.act1 = true;
    c.hut = { cx: CX, cy: CY };
    state.seed = c.act1Seed;
    generateWorld(state.seed);
    state.zombies = []; state.bullets = []; state.corpses = [];
    player.x = basePos().x; player.y = basePos().y + TILE * 2.3;   // р1.22: перед крыльцом большой хижины
    cam.x = player.x - 400; cam.y = player.y - 300;
    for (const n of state.npcs) { const s = npcIdleSpot(); n.x = s.x; n.y = s.y; n.target = null; }
    state.flash = 1;
    toast('🌅 Акт 1. Теперь этот лес — твой дом', 4200);
    /* р1.45/р1.46: интро — факты без театра, ветка от судьбы Лазарева */
    const la = state.campaign.lazarus;
    showDialog({
      chapter: 'Акт 1', title: '🌆 Они идут из города',
      text: la === 'saved'
        ? 'Северогорск закрыт карантином — но он прорван. Заражённые выходят из города в лес и идут на звук живых.\n\nХижина — не укрытие надолго: до заката поставь стены. Лазарев с тобой: он подскажет, где искать лекарства, а путь к лагерю Кроша уже отмечен на карте.'
        : la === 'killed'
          ? 'Северогорск закрыт карантином — но он прорван. Заражённые выходят из города в лес и идут на звук живых.\n\nДо заката нужно укрепить базу: стены, охрана, тишина. Аптечки и припасы теперь только у Кроша в лагере.'
          : la === 'left'
            ? 'Северогорск закрыт карантином — но он прорван. Заражённые выходят из города в лес и идут на звук живых.\n\nТот, кого ты оставил на трассе, — уже среди них. До заката поставь стены.'
            : 'Северогорск закрыт карантином — но он прорван. Заражённые выходят из города в лес и идут на звук живых.\n\nДо заката поставь стены и выставь охрану.',
      choices: [{ label: 'Понятно' }]
    });
    sfx.pick();
    syncNotes(); renderJournal(); updateHUD(); updateProObj(); save();
  }
  /* р1.23: интерьер хижины — можно ЗАЙТИ внутрь (референс «Чёрный Стартатель»):
     комната: кровать (сон до утра), ковёр, стол с лампой (будущий верстак), печь, окно */
  const HOUSE = { W: 460, H: 360, px: 230, py: 290, raf: 0, last: 0 };
  function enterHouse() {
    if (!state.campaign.hut) return;
    dom.houseOverlay.classList.remove('hidden');
    document.body.classList.add('in-house');   // р1.26: джойстик и действия поверх интерьера
    state.paused = true;
    HOUSE.stopped = false;
    HOUSE.px = 230; HOUSE.py = 292;   // р1.42: на ковре, перед кроватью (новая компактная сетка 460×360)
    houseLoop(performance.now());
  }
  function exitHouse() {
    HOUSE.stopped = true;
    cancelAnimationFrame(HOUSE.raf);
    dom.houseOverlay.classList.add('hidden');
    document.body.classList.remove('in-house');
    state.paused = readingOpen();
    // выйти на крыльцо
    player.x = basePos().x; player.y = basePos().y + TILE * 2.6;
    cam.x = player.x - 400; cam.y = player.y - 300;
    player.invuln = 3;   // р1.28: 3 с неуязвимости после выхода — дверь не ловушка
    updateHUD(); save();
  }
  function houseLoop(now) {
    if (HOUSE.stopped) return;   // р1.29: честная остановка — cancelAnimationFrame в тестах не работает
    HOUSE.raf = requestAnimationFrame(houseLoop);
    let dt = (now - HOUSE.last) / 1000; HOUSE.last = now;
    if (dt > 0.05) dt = 0.05;
    // ходьба внутри комнаты джойстиком + коллизии с мебелью (р1.27: не ходим ПО интерьеру)
    const nx = HOUSE.px + input.joy.x * 120 * dt, ny = HOUSE.py + input.joy.y * 120 * dt;
    const walls = [[48, 140, 80, 212], [92, 180, 124, 212], [44, 230, 76, 294], [180, 240, 244, 272], [44, 306, 76, 338], [320, 134, 368, 214], [352, 224, 400, 288]];
    let px = Math.max(42, Math.min(HOUSE.W - 42, nx));
    let py = Math.max(128, Math.min(HOUSE.H - 32, ny));
    for (const r of walls) {   // выталкивание из прямоугольника мебели
      if (px > r[0] - 16 && px < r[2] + 16 && py > r[1] - 14 && py < r[3] + 10) {
        const dl = px - (r[0] - 16), dr = (r[2] + 16) - px, dt2 = py - (r[1] - 14), db = (r[3] + 10) - py;
        const m = Math.min(dl, dr, dt2, db);
        if (m === dl) px = r[0] - 16; else if (m === dr) px = r[2] + 16;
        else if (m === dt2) py = r[1] - 14; else py = r[3] + 10;
      }
    }
    HOUSE.px = px; HOUSE.py = py;
    drawHouseRoom();
    function H2() { return HOUSE.H; }
  }
      /* ==================== ГФ1: ПИКСЕЛЬНЫЕ АТЛАСЫ ХИЖИНЫ ==================== */
  /* Anokolisa Pixel Crawler Free (интерьер) + CraftPix free (герой). 1:1, без сглаживания. */
  const PX = {};
  let rebakeGround = null;   // ГФ2: перепечка фона мира после догрузки атласов (объекты не трогает)
  let pxLoaded = false;        // хижина: свои 5 атласов
  let pxWorldLoaded = false;   // мир: свои 13 атласов (независимо от хижины)
  let pxCarLoaded = false;     // ГФ7: машина пролога + остов + дерево удара (независимо)
  let pxPersLoaded = false;    // ГФ8: персонажи — Лазарев и позы (независимо)
  let pxDecorLoaded = false;   // ГФ8.10: декор хижины — лампа/рюкзак/ботинок (независимо)
  let pxNpcLoaded = false;     // ГФ8.14: Крош + заражённые/рейдеры — пиксельные листы (независимо)
  let pxLootLoaded = false;    // ГФ8.17: спрайты лута на земле (независимо)
  (function loadPx() {
    if (typeof Image === 'undefined') return;   // headless-тесты: атласов нет — фолбэк-рендер
    /* ГФ1: хижина (img/px/), ГФ2: мир (img/px/world/), ГФ7: машина (img/px/car_*.png), ГФ8: персонажи.
       Группы НЕЗАВИСИМЫ: каждая не зависит от остальных. */
    const HOUSE = { props: 'img/px/props.png', walls: 'img/px/walls.png', furnace: 'img/px/furnace.png', bench: 'img/px/bench.png', hero: 'img/px/hero_walk.png' };
    const WORLD = { floors: 'img/px/world/floors.png', water: 'img/px/world/water.png', rocks: 'img/px/world/rocks.png', veg: 'img/px/world/veg.png',
      tree02: 'img/px/world/tree02.png', tree03: 'img/px/world/tree03.png',
      burned1: 'img/px/world/burned1.png', burned2: 'img/px/world/burned2.png',
      broken1: 'img/px/world/broken1.png', broken2: 'img/px/world/broken2.png',
      moss1: 'img/px/world/moss1.png', moss2: 'img/px/world/moss2.png', trees: 'img/px/world/trees.png',
      crate: 'img/px/world/crate.png', medbox: 'img/px/world/medbox.png', rubble: 'img/px/world/rubble.png', wreckPile: 'img/px/world/wreckpile.png',
      rock1: 'img/px/world/rock1.png', rock2: 'img/px/world/rock2.png', rock3: 'img/px/world/rock3.png',
      rock4: 'img/px/world/rock4.png', rock5: 'img/px/world/rock5.png',
      hut: 'img/px/world/hut.png', medpost: 'img/px/world/medpost.png', lab: 'img/px/world/lab.png',   /* ГФ9/ГФ10: пиксельные дома и лаборатория */
      mForge: 'img/px/world/machine-forge.png', mRecycler: 'img/px/world/machine-recycler.png', mPowerst: 'img/px/world/machine-power_st.png',
      mBattery: 'img/px/world/machine-battery.png', mTurret: 'img/px/world/machine-turret.png',   /* ГФ11: пиксельные станки */
      surv: 'img/px/survivor.png', trader: 'img/px/trader.png' };   /* ГФ12: пиксельные люди — дикие/спасённые и торговец */
    /* ГФ8.17: спрайты лута на земле (craftpix даунскейл + свои) */
    const LOOTSPR = {
      lootAxe: 'img/px/loot_axe.png', lootClub: 'img/px/loot_club.png', lootMachete: 'img/px/loot_machete.png',
      lootMedkit: 'img/px/loot_medkit.png', lootPistol: 'img/px/loot_pistol.png', lootRifle: 'img/px/loot_rifle.png',
      lootVest: 'img/px/loot_vest.png', lootTrinket: 'img/px/loot_trinket.png'
    };
    const CAR = { carRed: 'img/px/car_red.png', carWreck: 'img/px/car_wreck_red.png', hitTree: 'img/px/hit_tree.png' };
    /* ГФ8: персонажи (CraftPix base, перекраска под Лазарева) — не обязательны для обычной игры */
    const PERS = { lazWalk: 'img/px/lazarus_walk.png', lazSit: 'img/px/lazarus_sit.png', lazDown: 'img/px/lazarus_down.png' };
    /* ГФ8.10: декор хижины — попиксельные спрайты в стиле атласа (наши, без внешнего источника) */
    const DECOR = { lamp: 'img/px/lamp.png', pack: 'img/px/pack.png', boots: 'img/px/boots.png', rug: 'img/px/rug.png' };
    /* ГФ8.14: Крош и заражённые/рейдеры — листы формата героя (CraftPix base, наши палитры/правки) */
    const NPCS = {
      krosh: 'img/px/krosh.png',
      zWalker: 'img/px/zombie_walker.png', zRunner: 'img/px/zombie_runner.png', zBrute: 'img/px/zombie_brute.png',
      zSpitter: 'img/px/zombie_spitter.png', zTank: 'img/px/zombie_tank.png', zRaider: 'img/px/zombie_raider.png',
      zWalker2: 'img/px/zombie_walker2.png', zWalker3: 'img/px/zombie_walker3.png',
      zRunner2: 'img/px/zombie_runner2.png', zRunner3: 'img/px/zombie_runner3.png'   /* ГФ10: варианты облика */
    };
    const queue = [];
    for (const k in HOUSE) queue.push([k, HOUSE[k], 1]);
    for (const k in WORLD) queue.push([k, WORLD[k], 2]);
    for (const k in CAR) queue.push([k, CAR[k], 3]);
    for (const k in PERS) queue.push([k, PERS[k], 4]);
    for (const k in DECOR) queue.push([k, DECOR[k], 5]);
    for (const k in NPCS) queue.push([k, NPCS[k], 6]);
    for (const k in LOOTSPR) queue.push([k, LOOTSPR[k], 7]);
    /* р1.хх: onerror — НЕ успех (broken-картинка валится в drawImage InvalidStateError). Ретрай до 3. */
    const MAX_TRIES = 3;
    let hi = 0, houseOk = 0, worldOk = 0, carOk = 0, persOk = 0, decorOk = 0, npcOk = 0, lootOk = 0;
    function done() {
      pxLoaded = houseOk === Object.keys(HOUSE).length;
      pxWorldLoaded = worldOk === Object.keys(WORLD).length;
      pxCarLoaded = carOk === Object.keys(CAR).length;
      pxPersLoaded = persOk === Object.keys(PERS).length;
      pxDecorLoaded = decorOk === Object.keys(DECOR).length;
      pxNpcLoaded = npcOk === Object.keys(NPCS).length;
      pxLootLoaded = lootOk === Object.keys(LOOTSPR).length;
      if (pxWorldLoaded && rebakeGround) rebakeGround();
    }
    function step() {
      if (hi >= queue.length) { done(); return; }
      const [key, path, group] = queue[hi];
      const im = new Image();
      im.onload = () => {
        PX[key] = im; PX[key].ok = true;
        if (group === 1) houseOk++; else if (group === 2) worldOk++; else if (group === 3) carOk++; else if (group === 4) persOk++; else if (group === 5) decorOk++; else if (group === 6) npcOk++; else lootOk++;
        hi++; step();
      };
      im.onerror = () => {
        PX[key] = im;
        const t = (im.tries = (im.tries || 0) + 1);
        if (t < MAX_TRIES) { queue.push([key, path, group]); hi++; step(); }
        else { if (group === 1) houseOk++; else if (group === 2) worldOk++; else if (group === 3) carOk++; else if (group === 4) persOk++; else if (group === 5) decorOk++; else if (group === 6) npcOk++; else lootOk++; hi++; step(); }
      };
      im.src = path;
    }
    step();
  })();
  function pxReady() { return pxLoaded; }
  let houseCache = null, houseCacheRebuilds = 0;
  function houseCacheInfo() { return { ready: !!houseCache, rebuilds: houseCacheRebuilds }; }
  function drawHouseRoom() {
    if (!pxReady()) return oldDrawHouseRoom();
    if (!houseCache) { houseCache = buildHouseRoomPx(); houseCacheRebuilds++; if (!houseCache) { pxLoaded = false; return oldDrawHouseRoom(); } }
    const cv = dom.houseCanvas; if (!cv) return;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(houseCache, 0, 0);
    /* ===== динамический слой: тёплые пятна ===== */
    g.globalCompositeOperation = 'lighter';
    const flick = 0.75 + Math.sin((state.t || 0) * 8) * 0.25;
    const stoveGlow = g.createRadialGradient(424, 150, 8, 424, 170, 160);
    stoveGlow.addColorStop(0, 'rgba(255,140,70,' + (0.24 * flick) + ')'); stoveGlow.addColorStop(1, 'rgba(255,120,50,0)');
    g.fillStyle = stoveGlow; g.fillRect(0, 0, cv.width, cv.height);
    const lamp = g.createRadialGradient(230, 200, 8, 230, 220, 220);
    lamp.addColorStop(0, 'rgba(255,196,110,0.16)'); lamp.addColorStop(1, 'rgba(255,180,90,0)');
    g.fillStyle = lamp; g.fillRect(0, 0, cv.width, cv.height);
    g.globalCompositeOperation = 'source-over';
    /* виньетка + AO поверх */
    const aoL = g.createLinearGradient(0, 0, 20, 0);
    aoL.addColorStop(0, 'rgba(8,5,2,0.5)'); aoL.addColorStop(1, 'rgba(8,5,2,0)');
    g.fillStyle = aoL; g.fillRect(0, 0, 20, cv.height);
    g.save(); g.translate(cv.width, 0); g.scale(-1, 1); g.fillStyle = aoL; g.fillRect(0, 0, 20, cv.height); g.restore();
    const aoB = g.createLinearGradient(0, cv.height, 0, cv.height - 38);
    aoB.addColorStop(0, 'rgba(10,6,3,0.45)'); aoB.addColorStop(1, 'rgba(10,6,3,0)');
    g.fillStyle = aoB; g.fillRect(0, cv.height - 38, cv.width, 38);
    const vg = g.createRadialGradient(cv.width / 2, cv.height * 0.46, cv.height * 0.4, cv.width / 2, cv.height / 2, cv.height * 0.92);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(6,4,2,0.6)');
    g.fillStyle = vg; g.fillRect(0, 0, cv.width, cv.height);
    /* пылинки убраны (ГФ8.6): юзер принимал их за снег в доме */
    /* ===== NPC в хижине (Лазарев ночует) — ГФ8: пиксельный Лазарев, фолбэк процедурный ===== */
    let ni = 0;
    for (const n of state.npcs) {
      if (!n.hidden || !NPC_DATA[n.id]) continue;
      const spot = n.houseSpot || { x: 250 + 84 * ni, y: 290 };
      const pim = PX.lazWalk;
      if (n.id === 'lazar' && pim && pim.ok) {
        g.save(); g.imageSmoothingEnabled = false;
        const fr = Math.floor(state.t * 0.4) % 6;
        g.drawImage(pim, fr * 64, 0, 64, 64, spot.x - 40, spot.y - 34, 80, 80);
        g.restore();
      } else {
        ART.drawHuman(g, spot.x, spot.y + 20, {
          phase: state.t * 0.7, face: Math.PI / 2,
          colors: NPC_DATA[n.id].colors, scale: 1.8
        });
      }
      g.fillStyle = 'rgba(12,8,4,.7)'; g.fillRect(spot.x - 36, spot.y + 24, 72, 18);
      g.fillStyle = '#e8d9b8'; g.font = 'bold 11px system-ui'; g.textAlign = 'center';
      g.fillText('🧍 ' + NPC_DATA[n.id].name, spot.x, spot.y + 37);
      g.textAlign = 'left';
      ni++;
    }
    /* ===== АВАТАР — пиксельный герой (CraftPix, 6 кадров × 4 направления, кадр 64×64) ===== */
    const moving = Math.abs(input.joy.x) + Math.abs(input.joy.y) > 0.15;
    if (moving) HOUSE.walk = (HOUSE.walk || 0) + 0.24;
    const fr = moving ? Math.floor(HOUSE.walk) % 6 : 0;
    const jx = input.joy.x, jy = input.joy.y;
    let row = 0;
    if (moving) {
      if (Math.abs(jx) >= Math.abs(jy)) row = (jx > 0 ? 2 : 1);   // side-L/side-R
      else row = (jy > 0 ? 0 : 3);                                // front/back
      HOUSE.row = row;
    } else row = HOUSE.row || 0;
    g.drawImage(PX.hero, fr * 64, row * 64, 64, 64, HOUSE.px - 32, HOUSE.py - 34, 64, 64);
    /* подсказки вынесены в HTML (#houseOverlay .house-hint) — ГФ8.8: не рисуем поверх интерьера */
  }
  /* статичный слой пиксельной комнаты (мокап v4) */
  function buildHouseRoomPx() {
    /* р1.хх: страховка — не строить кэш по незагруженным/сломанным атласам */
    const ok = im => im && im.complete && im.naturalWidth > 0;
    if (!ok(PX.walls) || !ok(PX.props) || !ok(PX.furnace) || !ok(PX.bench)) { pxLoaded = false; return null; }
    const cv = document.createElement('canvas'); cv.width = 460; cv.height = 360;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    /* пол: дощатый «ёлочкой» — от y=128 до низа (мебель стоит НА полу, не в стенах) */
    for (let ty = 4; ty < 11; ty++) for (let tx = 0; tx < 15; tx++)
      g.drawImage(PX.walls, 0, 576, 48, 64, tx * 32, ty * 32, 48, 64);
    /* ГФ8.4: все три стены — ОДИНАКОВЫЙ БРУС (деревянные вертикальные доски из атласа), не кирпич.
       Тайл (402,96,24,24): шов досок каждые 8px, 24 кратно 8 — укладка бесшовная. */
    const BRUS = [402, 96, 24, 24];
    for (let ty = 0; ty < 64; ty += 24) {                       // северная стена (y0..64)
      const sh = Math.min(BRUS[3], 64 - ty);
      for (let tx = 0; tx < 460; tx += BRUS[2])
        g.drawImage(PX.walls, BRUS[0], BRUS[1], BRUS[2], sh, tx, ty, BRUS[2], sh);
    }
    for (const sx of [0, 460 - 32]) {                           // боковые стены (y128..360), добор до 32px
      for (let ty = 128; ty < 360; ty += 24) {
        const sh = Math.min(BRUS[3], 360 - ty);
        g.drawImage(PX.walls, BRUS[0], BRUS[1], BRUS[2], sh, sx, ty, BRUS[2], sh);
        g.drawImage(PX.walls, BRUS[0], BRUS[1], 8, sh, sx + BRUS[2], ty, 8, sh);
      }
    }
    /* окна — В северной стене (юзер: окна не лежат на полу). ГФ8.5: окна ОДИНАКОВЫЕ. */
    g.drawImage(PX.props, 64, 176, 28, 30, 104, 17, 28, 30);     // окно (север, слева)
    g.drawImage(PX.props, 64, 176, 28, 30, 334, 17, 28, 30);     // окно (север, справа)
    const sg = g.createLinearGradient(0, 96, 0, 128);
    sg.addColorStop(0, 'rgba(12,8,4,0.45)'); sg.addColorStop(1, 'rgba(12,8,4,0)');
    g.fillStyle = sg; g.fillRect(0, 96, 460, 32);
    const P = (sx, sy, sw, sh, dx, dy) => g.drawImage(PX.props, sx, sy, sw, sh, dx, dy, sw, sh);
    /* мебель — с отступами от стен и друг от друга (ничего не «в стене»).
       ГФ8.3: кропы выверены по атласу (компоненты альфы) — рисуем ЦЕЛИК спрайт, без «половинок».
       ГФ8.4: окна убраны с пола в стену, металлическая клетка (бывшая «тумбочка») удалена. */
    P(0, 292, 32, 56, 48, 140);         // кровать (слева, отступ от сев. и левой стен)
    P(0, 0, 64, 32, 180, 240);          // обеденный стол (свободно от стен)
    P(96, 60, 16, 20, 184, 276); P(96, 60, 16, 20, 224, 276);   // стулья (целиком, со спинкой)
    /* ГФ8.11: настоящий ковёр (попиксельный спрайт) — старые 4 кропа-плитки (трава из атласа) убраны */
    if (ok(PX.rug)) g.drawImage(PX.rug, 252, 286, 64, 48);
    g.drawImage(PX.furnace, 54, 71, 36, 57, 320, 136, 36, 57);      // печь (полный спрайт — раньше кроп резал 4 соседних)
    g.drawImage(PX.bench, 48, 72, 48, 40, 352, 224, 48, 40);        // верстак целиком (старый кроп (48,64,48,64) захватывал верх следующего спрайта — «ряд инструментов» снизу)
    P(81, 62, 14, 18, 404, 266);        // табурет у верстака (как в референсе)
    P(48, 352, 16, 32, 296, 120);       // растение (север, между окнами и печью)
    P(276, 210, 40, 46, 210, 310);      // дверь выхода (низ-центр, панель целиком)
    /* ГФ8.9: самодельные fillRect-детали (рюкзак/ботинки/полка/лампа/шторы/труба/свеча) УДАЛЕНЫ —
       выделялись из стиля и были нечитаемы. Вместо них — настоящая полка из атласа на стене. */
    P(7, 99, 34, 30, 238, 18);          // полка с предметами (стена, между окнами)
    /* ГФ8.10: референс-детали — попиксельные спрайты (lamp/pack/boots), стиль атласа */
    if (ok(PX.lamp)) g.drawImage(PX.lamp, 367, 0, 20, 19);    // лампа над верстаком (шнур от потолка)
    if (ok(PX.pack)) g.drawImage(PX.pack, 86, 204, 16, 13);   // рюкзак у кровати
    if (ok(PX.boots)) { g.drawImage(PX.boots, 88, 224, 8, 9); g.drawImage(PX.boots, 97, 224, 8, 9); }  // пара ботинок
    /* мягкие тени под мебелью */
    const soft = (cx, cy, rx, ry, a) => {
      const t = g.createRadialGradient(cx, cy, 2, cx, cy, rx);
      t.addColorStop(0, 'rgba(10,6,3,' + a + ')'); t.addColorStop(1, 'rgba(10,6,3,0)');
      g.save(); g.translate(cx, cy); g.scale(1, ry / rx); g.translate(-cx, -cy);
      g.fillStyle = t; g.beginPath(); g.arc(cx, cy, rx, 0, 6.2832); g.fill(); g.restore();
    };
    soft(64, 212, 38, 12, 0.5); soft(344, 214, 38, 12, 0.5); soft(376, 288, 34, 11, 0.45);
    soft(200, 272, 50, 13, 0.4); soft(60, 338, 32, 11, 0.45);
    /* AO по периметру + виньетка */
    const aoL = g.createLinearGradient(0, 0, 20, 0);
    aoL.addColorStop(0, 'rgba(8,5,2,0.5)'); aoL.addColorStop(1, 'rgba(8,5,2,0)');
    g.fillStyle = aoL; g.fillRect(0, 0, 20, 360);
    g.save(); g.translate(460, 0); g.scale(-1, 1); g.fillStyle = aoL; g.fillRect(0, 0, 20, 360); g.restore();
    const aoB = g.createLinearGradient(0, 360, 0, 322);
    aoB.addColorStop(0, 'rgba(10,6,3,0.45)'); aoB.addColorStop(1, 'rgba(10,6,3,0)');
    g.fillStyle = aoB; g.fillRect(0, 322, 460, 38);
    const vg = g.createRadialGradient(230, 180, 140, 230, 200, 330);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(6,4,2,0.6)');
    g.fillStyle = vg; g.fillRect(0, 0, 460, 360);
    return cv;
  }
  /* прежний процедурный рендер — фолбэк, пока атласы не загрузились */
  function oldDrawHouseRoom() {
    const cv = dom.houseCanvas; if (!cv) return;
    const g = cv.getContext('2d');
    const W = cv.width || 620, H = cv.height || 460;
    const OUT = '#2a1c10';
    /* р1.42: камера опущена ~40° — вид 3/4: у каждой вещи вертикальная передняя грань,
       северная стена — стена с окном, мебель стоит НА полу, а не лежит «видом сверху» */
    /* ==================== ПОЛ: доски с прожилками ==================== */
    g.fillStyle = '#8a6844'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 9; i++) {
      const ly = 105 + i * (H - 105) / 9;
      g.fillStyle = i % 3 === 0 ? '#95734c' : i % 3 === 1 ? '#876541' : '#7d5c3a';
      g.fillRect(0, ly, W, (H - 105) / 9 - 2);
      g.strokeStyle = 'rgba(96,72,44,0.75)'; g.lineWidth = 1;
      for (let k = 0; k < 2; k++) {
        const gy = ly + 8 + k * ((H - 105) / 9 - 14) / 2;
        g.beginPath(); g.moveTo(8, gy);
        g.quadraticCurveTo(W / 2 + Math.sin(i * 3 + k) * 50, gy + 3, W - 8, gy); g.stroke();
      }
      g.fillStyle = 'rgba(46,32,18,0.6)'; g.fillRect(0, ly + (H - 105) / 9 - 3, W, 3);
      if (i % 4 === 1) { g.fillStyle = 'rgba(70,48,28,0.7)'; g.beginPath(); g.ellipse(W * (0.2 + 0.5 * ((i * 7) % 10) / 10), ly + (H - 105) / 18, 5, 2.2, 0, 0, 6.2832); g.fill(); }
    }
    /* ==================== СЕВЕРНАЯ СТЕНА (вертикальная, высота 105): брёвна + окно ==================== */
    const WH = 105;   // высота стены (камера ~40°)
    g.fillStyle = '#6f5538'; g.fillRect(0, 0, W, WH);
    g.strokeStyle = '#56412b'; g.lineWidth = 2.2;
    for (let i = 0; i < 6; i++) {
      const ly = 8 + i * (WH - 10) / 6;
      g.beginPath(); g.moveTo(0, ly); g.lineTo(W, ly); g.stroke();
    }
    g.strokeStyle = '#46351f'; g.lineWidth = 2.4;
    for (const ex of [10, W - 10]) {   // торцы брёвен на углах
      for (let i = 0; i < 3; i++) {
        const ly = 14 + i * (WH - 24) / 2.4;
        g.fillStyle = '#7d6746'; g.beginPath(); g.ellipse(ex, ly, 10, 13, 0, 0, 6.2832); g.fill();
        g.strokeStyle = '#3e3020'; g.beginPath(); g.ellipse(ex, ly, 10, 13, 0, 0, 6.2832); g.stroke();
        g.fillStyle = '#8f7752'; g.beginPath(); g.ellipse(ex - 2, ly - 3, 6, 7, 0, 0, 6.2832); g.fill();
      }
    }
    /* окно В СТЕНЕ: рама с глубиной, занавески, свет из стекла на стену */
    g.fillStyle = '#241a12'; g.fillRect(W / 2 - 74, 26, 148, 70);
    g.fillStyle = '#39503c'; g.fillRect(W / 2 - 64, 34, 128, 54);
    g.fillStyle = 'rgba(210,225,180,0.3)'; g.fillRect(W / 2 - 64, 34, 46, 20);
    g.strokeStyle = '#5c4426'; g.lineWidth = 7; g.strokeRect(W / 2 - 64, 34, 128, 54);
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(W / 2, 34); g.lineTo(W / 2, 88); g.moveTo(W / 2 - 64, 61); g.lineTo(W / 2 + 64, 61); g.stroke();
    g.fillStyle = '#7a4a30'; g.fillRect(W / 2 - 88, 22, 20, 80); g.fillRect(W / 2 + 68, 22, 20, 80);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(W / 2 - 74, 96, 148, 8);   // тень под окном
    /* боковые стены: узкие вертикальные тёмные полосы */
    g.fillStyle = 'rgba(30,20,10,0.4)'; g.fillRect(0, 0, 16, H); g.fillRect(W - 16, 0, 16, H);
    /* тень козырька стены на пол */
    const sg = g.createLinearGradient(0, WH, 0, WH + 30);
    sg.addColorStop(0, 'rgba(24,16,8,0.45)'); sg.addColorStop(1, 'rgba(24,16,8,0)');
    g.fillStyle = sg; g.fillRect(0, WH, W, 30);
    /* ==================== КРОВАТЬ (лево, стоит У стены): изголовье вертикально ==================== */
    g.fillStyle = 'rgba(16,10,6,0.45)';
    g.beginPath(); g.ellipse(128, 306, 78, 18, 0, 0, 6.2832); g.fill();
    // изголовье — ДОСКА, стоящая у стены (видна фронтальная грань)
    g.fillStyle = '#6f5538'; g.fillRect(58, 112, 124, 34);
    g.fillStyle = '#7d6746'; g.fillRect(58, 112, 124, 8);
    g.strokeStyle = '#3e3020'; g.lineWidth = 2.4; g.strokeRect(58, 112, 124, 34);
    g.strokeStyle = '#56412b'; g.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) { const lx = 66 + i * 29; g.beginPath(); g.moveTo(lx, 114); g.lineTo(lx, 143); g.stroke(); }
    // каркас-ножки
    g.fillStyle = '#4a3822'; g.fillRect(58, 146, 12, 158); g.fillRect(170, 146, 12, 158);
    // матрас (топ-грань, сжатая камерой) + подушка
    g.fillStyle = '#d9d0ba'; g.fillRect(70, 146, 100, 96);
    g.fillStyle = '#e8e2d2';
    g.beginPath(); g.roundRect ? g.roundRect(78, 152, 84, 34, 9) : g.rect(78, 152, 84, 34); g.fill();
    g.fillStyle = 'rgba(120,110,88,.5)'; g.fillRect(78, 180, 84, 6);
    // одеяло в клетку, ПЕРЕКИДЫВАЕТСЯ через передний край (фронтальная грань видна)
    g.fillStyle = '#a84a34'; g.fillRect(70, 182, 100, 60);
    for (let i = 0; i < 2; i++) {
      g.fillStyle = 'rgba(238,224,198,0.85)'; g.fillRect(70, 190 + i * 24, 100, 7);
      g.fillStyle = 'rgba(238,224,198,0.7)'; g.fillRect(80 + i * 40, 182, 7, 60);
    }
    // перекид через передний борт (фронт, темнее — ткань в тени)
    g.fillStyle = '#8a3f2a'; g.fillRect(70, 242, 100, 22);
    g.fillStyle = 'rgba(238,224,198,0.5)'; g.fillRect(70, 246, 100, 6);
    g.fillStyle = 'rgba(30,18,10,0.3)'; g.fillRect(70, 264, 100, 8);
    // ножной бортик
    g.fillStyle = '#6f5538'; g.fillRect(58, 272, 124, 26);
    g.strokeStyle = OUT; g.lineWidth = 2.4; g.strokeRect(58, 112, 124, 186);
    /* ==================== ВЕРСТАК (право, у стены): ножки, столешница, инструмент на стене ==================== */
    // инструментальная доска НА СТЕНЕ (вертикальная, с тенью)
    g.fillStyle = 'rgba(16,10,6,0.35)'; g.fillRect(406, 44, 170, 10);
    g.fillStyle = '#5c4426'; g.fillRect(402, 52, 178, 46);
    g.fillStyle = '#6b5038'; g.fillRect(402, 52, 178, 8);
    g.fillStyle = 'rgba(20,12,6,0.5)';
    for (let py = 66; py < 94; py += 10) for (let px = 412; px < 568; px += 12) g.fillRect(px, py, 3, 3);
    // молоток, ключ, отвёртка — с тенью на доске
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(432, 62, 12, 22); g.fillRect(486, 58, 28, 4); g.fillRect(524, 56, 20, 22);
    g.fillStyle = '#8a8f94'; g.fillRect(428, 56, 8, 26);
    g.fillStyle = '#5a5f64'; g.fillRect(424, 50, 16, 11);
    g.fillStyle = '#8a8f94'; g.fillRect(486, 64, 32, 5);
    g.beginPath(); g.arc(520, 66, 7.5, 0, 6.2832); g.fill();
    g.fillStyle = '#6a6f74'; g.beginPath(); g.arc(520, 66, 4, 0, 6.2832); g.fill();
    g.fillStyle = '#8a8f94'; g.fillRect(526, 58, 5, 20);
    g.fillStyle = '#c98f3a'; g.fillRect(525, 54, 7, 5);
    // верстак: столешница-топ + ПЕРЕДНЯЯ ГРАНЬ + ножки (камера видит фронт)
    g.fillStyle = 'rgba(16,10,6,0.5)';
    g.beginPath(); g.ellipse(488, 282, 96, 20, 0, 0, 6.2832); g.fill();
    g.fillStyle = '#574430'; g.fillRect(408, 232, 168, 26);   // передняя грань (фронт)
    g.fillStyle = '#3a2b19'; g.fillRect(414, 244, 40, 12);    // ящик с ручкой
    g.fillStyle = '#c9a86a'; g.fillRect(430, 248, 12, 3);
    g.fillStyle = '#4a3826'; g.fillRect(412, 258, 12, 22); g.fillRect(556, 258, 12, 22);   // ножки
    g.fillStyle = '#6f5538'; g.fillRect(404, 196, 176, 40);   // столешница (топ-грань толще — ближе к камере)
    g.fillStyle = '#7d6746'; g.fillRect(404, 196, 176, 9);
    g.strokeStyle = OUT; g.lineWidth = 2.4; g.strokeRect(404, 196, 176, 40);
    // зелёный мат, тиски, точило — НА столешнице
    g.fillStyle = '#3f6a44'; g.fillRect(418, 206, 96, 24);
    g.strokeStyle = '#2f5233'; g.lineWidth = 2; g.strokeRect(421, 209, 90, 18);
    g.fillStyle = '#7a7f84'; g.fillRect(524, 202, 18, 22);
    g.fillStyle = '#9aa0a6'; g.fillRect(524, 202, 18, 7);
    g.fillStyle = '#5a5f64'; g.fillRect(530, 224, 6, 14);
    // точильный станок (красный корпус, диск виден с торца)
    g.fillStyle = '#a04030'; g.fillRect(462, 200, 48, 20);
    g.fillStyle = '#c05040'; g.fillRect(462, 200, 48, 6);
    g.fillStyle = '#6a6f74'; g.beginPath(); g.ellipse(474, 220, 8, 11, 0, 0, 6.2832); g.fill();
    g.fillStyle = '#3a3d40'; g.beginPath(); g.ellipse(474, 220, 4, 6, 0, 0, 6.2832); g.fill();
    // кружка: цилиндр — эллипс-верх + фронт
    g.fillStyle = '#c9a86a'; g.fillRect(546, 208, 14, 16);
    g.fillStyle = '#e0c48c'; g.beginPath(); g.ellipse(553, 208, 7, 2.6, 0, 0, 6.2832); g.fill();
    g.strokeStyle = '#c9a86a'; g.lineWidth = 2.4;
    g.beginPath(); g.arc(563, 214, 5, -1.2, 1.2); g.stroke();
    /* лампа над верстаком: абажур + тёплый конус на столешницу */
    g.fillStyle = '#3a2b19'; g.fillRect(486, 148, 5, 14);
    g.fillStyle = '#c98f3a';
    g.beginPath(); g.moveTo(474, 162); g.lineTo(502, 162); g.lineTo(509, 148); g.lineTo(467, 148); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,214,120,0.95)'; g.beginPath(); g.arc(488, 160, 4.4, 0, 6.2832); g.fill();
    g.fillStyle = 'rgba(255,214,120,0.13)';
    g.beginPath(); g.moveTo(488, 163); g.lineTo(430, 236); g.lineTo(548, 236); g.closePath(); g.fill();
    /* ==================== БУРЖУЙКА (право-низ): фронт + крышка + труба к потолку ==================== */
    g.fillStyle = 'rgba(16,10,6,0.5)';
    g.beginPath(); g.ellipse(514, 412, 64, 16, 0, 0, 6.2832); g.fill();
    g.fillStyle = '#26262a'; g.fillRect(472, 316, 92, 96);    // фронт
    g.fillStyle = '#3a3a3e'; g.fillRect(472, 306, 92, 14);    // крышка-топ
    g.fillStyle = '#4a4a4e'; g.fillRect(472, 306, 92, 6);
    g.fillStyle = '#17171b'; g.fillRect(494, 342, 48, 44);    // дверца
    const flick = 0.7 + Math.sin((state.t || 0) * 9) * 0.3;
    g.fillStyle = 'rgba(240,120,60,' + (0.8 * flick) + ')'; g.beginPath(); g.arc(518, 364, 13, 0, 6.2832); g.fill();
    g.fillStyle = 'rgba(255,200,90,' + (0.7 * flick) + ')'; g.beginPath(); g.arc(518, 364, 6.5, 0, 6.2832); g.fill();
    g.strokeStyle = '#55555a'; g.lineWidth = 3; g.strokeRect(494, 342, 48, 44);
    g.fillStyle = '#8a8f94'; g.fillRect(546, 360, 5, 12);
    // труба: уходит ВВЕРХ к потолку (камера видит её стоящей)
    g.fillStyle = '#3a3a3e'; g.fillRect(508, 244, 24, 62);
    g.fillStyle = '#4a4a4e'; g.fillRect(508, 244, 8, 62);
    g.fillStyle = '#2c2c30'; g.fillRect(500, 236, 40, 10);
    g.fillStyle = 'rgba(240,140,70,0.08)';
    g.beginPath(); g.ellipse(518, 414, 84, 26, 0, 0, 6.2832); g.fill();
    /* ==================== СУНДУК (лево-низ): фронт с замком ==================== */
    g.fillStyle = 'rgba(16,10,6,0.45)';
    g.beginPath(); g.ellipse(122, 418, 66, 15, 0, 0, 6.2832); g.fill();
    g.fillStyle = '#54402a'; g.fillRect(64, 352, 118, 60);
    g.fillStyle = '#6f5538'; g.fillRect(64, 352, 118, 12);
    g.fillStyle = '#7d6746'; g.fillRect(64, 352, 118, 6);
    g.strokeStyle = OUT; g.lineWidth = 2.4; g.strokeRect(64, 352, 118, 60);
    g.fillStyle = '#c9a86a'; g.fillRect(112, 380, 22, 14);
    g.strokeStyle = '#3e3020'; g.lineWidth = 2; g.strokeRect(112, 380, 22, 14);
    g.fillStyle = '#2a1c10'; g.fillRect(116, 384, 14, 6);
    /* ==================== КОВЁР (центр) ==================== */
    g.fillStyle = 'rgba(16,10,6,0.35)';
    g.beginPath(); g.ellipse(300, 372, 96, 20, 0, 0, 6.2832); g.fill();
    for (let i = 0; i < 5; i++) {
      g.fillStyle = i % 2 ? '#a85545' : '#7a3a2e';
      g.fillRect(238, 296 + i * 22, 152, 22);
      g.fillStyle = 'rgba(255,220,180,0.12)'; g.fillRect(238, 296 + i * 22 + 3, 152, 5);
    }
    g.strokeStyle = '#d8c49a'; g.lineWidth = 3; g.strokeRect(238, 296, 152, 110);
    /* ==================== СВЕТ: луч из окна + виньетка ==================== */
    g.fillStyle = 'rgba(255,226,150,0.12)';
    g.beginPath(); g.moveTo(W / 2 - 60, 104); g.lineTo(W / 2 + 20, 104); g.lineTo(W / 2 + 96, 330); g.lineTo(W / 2 - 40, 330); g.closePath(); g.fill();
    const vg = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(8,5,2,0.5)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    /* ==================== NPC в хижине (Лазарев ночует) ==================== */
    let ni = 0;
    for (const n of state.npcs) {
      if (!n.hidden || !NPC_DATA[n.id]) continue;
      const spot = n.houseSpot || { x: 250 + 84 * ni, y: 330 };
      ART.drawHuman(g, spot.x, spot.y + 20, {
        phase: state.t * 0.7, face: Math.PI / 2,
        colors: NPC_DATA[n.id].colors, scale: 1.8
      });
      g.fillStyle = 'rgba(12,8,4,.7)'; g.fillRect(spot.x - 36, spot.y + 24, 72, 18);
      g.fillStyle = '#e8d9b8'; g.font = 'bold 11px system-ui'; g.textAlign = 'center';
      g.fillText('🧍 ' + NPC_DATA[n.id].name, spot.x, spot.y + 37);
      g.textAlign = 'left';
      ni++;
    }
    /* ==================== АВАТАР — стоит на полу (камера видит в полный рост) ==================== */
    const moving = Math.abs(input.joy.x) + Math.abs(input.joy.y) > 0.15;
    if (moving) HOUSE.walk = (HOUSE.walk || 0) + 0.24;
    const face = (moving || HOUSE.face === undefined) ? Math.atan2(input.joy.y, input.joy.x) : HOUSE.face;
    if (moving) HOUSE.face = face;
    ART.drawHuman(g, HOUSE.px, HOUSE.py + 20, {
      phase: HOUSE.walk || 0, face: HOUSE.face === undefined ? -Math.PI / 2 : HOUSE.face,
      colors: { skin: '#c99b72', jacket: '#4a6f8a', pants: '#3d4a44', hair: '#6a5a48' },
      scale: 1.9
    });
    /* ==================== ПОДСКАЗКИ вынесены в HTML (#houseOverlay .house-hint) — ГФ8.8 ==================== */
  }
  function houseTap(ev) {
    const cv = dom.houseCanvas; if (!cv) return;
    const rect = cv.getBoundingClientRect ? cv.getBoundingClientRect() : { left: 0, top: 0 };
    /* ГФ8.6: канвас масштабируется CSS (width:100%) — координаты тапа переводим в пиксели канваса,
       иначе тапы «плывут» (тап по верстаку попадал в зону выхода и персонаж выходил из дома). */
    const kx = rect.width ? cv.width / rect.width : 1, ky = rect.height ? cv.height / rect.height : 1;
    const x = ((ev.clientX || 0) - (rect.left || 0)) * kx, y = ((ev.clientY || 0) - (rect.top || 0)) * ky;
    const W = cv.width || 620, H = cv.height || 460;
    if (x > 46 && x < 82 && y > 138 && y < 214) {   // кровать — отдых до утра, здоровье восстановлено
      /* р1.27: сон НЕ должен провоцировать ночную волну — время перепрыгиваем так,
         чтобы не пересечь порог заката (иначе updateWaves спавнит волну «во сне») */
      state.time = Math.max(state.time < DAY_LEN ? DAY_LEN + 0.5 : state.time, CYCLE - 0.4);
      updateWaves(1.5);   // только рассвет: день++
      player.hp = player.maxHp;
      state.zombies = []; state.wave = 0;   // проспал ночь — волна не состоялась
      toast('😴 Ты проспал до утра. Здоровье восстановлено', 3400);
      updateHUD();
    } else if (x > 350 && x < 402 && y > 222 && y < 290) {   // верстак — крафт снаряжения (без стройки)
      openHouseCraft();
    } else if (y > H - 70) {   // дверь/низ — выход
      exitHouse();
    }
  }
  function nearestProp(wx, wy, maxD) {
    let best = null, bd = maxD * maxD;
    for (const p of state.props) {
      const dx = p.x - wx, dy = p.y - wy, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = p; }
    }
    return best;
  }
  function tapProp(p) {
    console.log('TAPPROP', p.kind);
    const pr = state.campaign.prologue;
    if (!pr) return;
    if (p.used && p.kind !== 'lazarus' && p.kind !== 'lazarSaved') return;
    if (p.kind === 'door') {
      if (pr.found.out) return;
      pr.doorTaps++;
      const msg = ['Дверь заклинила…', 'Ещё раз — с разбега!', 'Хвать!.. Открылось.'];
      toast(msg[Math.min(2, pr.doorTaps - 1)], 1800);
      if (pr.doorTaps >= 3) { p.used = true; pr.found.out = true; }
      return;
    }
    if (p.kind === 'glove') {
      if (p.used) return;
      p.used = true; pr.found.glove = true;
      pr.it.medkit++; pr.it.bandage++;
      toast('📦 Аптечка и бинт — в инвентарь. Открой инвентарь и примени бинт', 3200);
      buildInv(); return;
    }
    if (p.kind === 'lazarus') {
      if (pr.scene === 2 && pr.bleed) { toast('🩹 Сначала перевяжи себя — бинт в инвентаре', 2400); return; }
      if (pr.scene === 3) lazarusDialog();
      return;
    }
    if (p.kind === 'lazCase') {   // р1.3: кейс Лазарева ушёл — вакцина в кейсе героя; kind оставлен для старых сейвов
      if (p.used) return;
      p.used = true; pr.found.lazCase = true;
      pr.it.vaccine = (pr.it.vaccine || 0) + 1;
      toast('🧳 Вакцина из кейса Лазарева', 2200);
      buildInv(); return;
    }
    if (p.kind === 'lazSaved') {
      if (state.campaign.hutQuest && !state.campaign.act1) { openHutMap(); return; }   // р1.20: тап по Лазареву — снова карта
      toast('🧍 Лазарев: «Я припомню, Соколов. Долг есть долг»', 2400);
      return;
    }
    /* р1.3/р1.4: предметы кабины — тап → прочтение → игрок нажимает «Забрать» → реликвия в инвентарь (с карты исчезает) */
    if (PRO_TXT[p.kind]) {
      const txt = PRO_TXT[p.kind];
      const take = () => {
        p.used = true; pr.found[p.id] = true;
        state.props = state.props.filter(x => x !== p);   // предмет забрали — с карты он исчез
        buildInv(); updateHUD();
      };
      const choices = p.kind === 'case'
        ? [{ label: 'Вскрыть и забрать', act: () => { take(); pr.it.vaccine = (pr.it.vaccine || 0) + 1; toast('🧰 В кейсе — вакцина. «Вектор-4» везла её в город', 3000); buildInv(); } }]
        : [{ label: 'Забрать', act: () => { take(); toast('📥 ' + txt.title + ' — в инвентарь', 2200); } }];
      showDialog({ chapter: txt.chapter, title: txt.title, text: txt.text, choices });
      return;
    }
  }
  /* р1.7: бинт применяется сразу одним тапом (HUD-чип или окно «Инвентарь») — без двухшаговой схемы */
  function useBandage() {
    const pr = state.campaign.prologue;
    if (!pr || (pr.it.bandage || 0) <= 0 || pr.bleed === false) return;
    pr.it.bandage--;
    pr.bleed = false; pr.found.bandage = true;
    updateProObj();   // р1.17: кровотечение остановлено → задача меняется на «подойди к Лазареву»
    player.hp = Math.min(player.maxHp, player.hp + 20);
    document.getElementById('meters').classList.remove('armed');
    toast('🩹 Кровотечение остановлено. +20 ❤', 2400);
    buildInv(); updateHUD();
  }
  function lazarusDialog() {
    const pr = state.campaign.prologue;
    /* р1.45: нарративная дыра — знакомство ДО дилеммы: кто он, откуда, зачем выбежал на трассу */
    if (!pr.lazarMet) {
      pr.lazarMet = true;
      showDialog({
        chapter: 'Первая встреча', title: '🧍 Лазарев, учёный «Вектора»',
        text: '— Лежи, не двигайся. Сейчас помогу тебе.\n\n' +
          '— Я врач… Лазарев. Игорь Лазарев, вирусолог «Вектора-4». Я бежал оттуда, не выбирая дорогу. Услышал мотор — и вышел на трассу: надежда была одна, проезжий.\n\n' +
          '— Ты заражён. Я вижу.\n\n' +
          '— Шесть часов назад. Мы работали над вакциной… То, что везли в город — не «образцы». Город уже закрыт. Соколов…',   // р1.46: мы СБИЛИ его — он лежит, а не стоит в обороне
        choices: [{ label: 'Выслушать дальше', act: () => lazarusChoice() }]
      });
      return;
    }
    lazarusChoice();
  }
  function lazarusChoice() {
    const pr = state.campaign.prologue;
    showDialog({
      chapter: 'Дилемма', title: '🧍 Лазарев, учёный «Вектора»',
      text: 'Он держится за разбитую ногу: «Соколов… не проходи мимо… у меня же вакцина в твоём кейсе… коли, ради бога…»',
      choices: [
        { label: '💉 Спасти', need: () => pr.it.medkit >= 1 && (pr.it.vaccine || 0) >= 1,
          needTxt: 'Нужны: аптечка (бардачок) + вакцина из служебного кейса', act: lazarusSave },
        { label: '🔫 Добить', act: lazarusKill },
        { label: '🚶 Уйти', act: lazarusLeave }
      ]
    });
  }
  function lazarusSave() {
    const pr = state.campaign.prologue;
    pr.it.medkit--; pr.it.vaccine--;
    state.campaign.lazarus = 'saved'; addStability(15);
    state.props = state.props.filter(p => p.kind !== 'lazarus');
    const c = carPos();
    state.props.push({ id: 'lazSaved', kind: 'lazSaved', x: c.x + 1.6 * TILE, y: c.y + 1.2 * TILE, used: false });
    toast('💉 Лазареву введена вакцина. «Долг верну, Соколов» · 🫀 +15', 3200);
    buildInv(); enterScene(4);
  }
  function lazarusKill() {
    state.campaign.lazarus = 'killed'; addStability(-20);
    const lz = state.props.find(p => p.kind === 'lazarus');
    const x = lz.x, y = lz.y;
    state.props = state.props.filter(p => p !== lz);
    state.loot.push({ id: 'k_pistol', x: x + 12, y, def: { id: 'k_pistol', slot: 'pistol', rarity: 0, base: 'Пистолет', stats: { dmg: 30, rate: 1 }, name: 'Пистолет Лазарева', col: '#c8c8c8' } });
    state.loot.push({ id: 'k_coat', x: x - 12, y: y + 8, def: { id: 'k_coat', slot: 'armor', rarity: 0, base: 'Халат', stats: { reduce: 0.12, hp: 8 }, name: 'Халат Лазарева', col: '#c8c8c8' } });
    toast('🔫 Лазарев мёртв. На дороге — его вещи · 🫀 −20', 3200);
    enterScene(4);
  }
  function lazarusLeave() {
    state.campaign.lazarus = 'left'; addStability(-10);
    state.props = state.props.filter(p => p.kind !== 'lazarus');
    toast('🚶 Ты оставил его. Место аварии помечено · 🫀 −10', 3200);
    enterScene(4);
  }
  function enterScene(n) {
    console.log('ENTERScene ' + n + ' (был ' + (state.campaign.prologue && state.campaign.prologue.scene) + ')');
    const pr = state.campaign.prologue;
    pr.scene = n; pr.sceneT = 0; pr.pendingScene = null;
    document.body.classList.add('in-prologue');   // р1.33: боевые кнопки скрыты на весь пролог
    if (n === 0) {           // поездка: машина уже несётся по трассе (кино-ролик)
      state.time = DAY_LEN + 40;
      state.props = [];
      player.x = RIDE_X0; player.y = CY * TILE + TILE * 0.05;
      pr.ride = { sci: null, hitSci: false, hitTree: false, angle: 0 };
    }
    if (n === 2) {
      state.time = 8;                                     // утро
      player.hp = 45; player.food = 100;
      pr.bleed = true; pr.boom = false;
      pr.blinkT = 2.4; pr.exitT = 0;
      player.x = carPos().x - 22; player.y = carPos().y;   // р1.14: очнулся в кювете у остова (fade скрывает перенос)
      spawnScene2Props();
      toast('🌅 Ты выжил. Выбирайся из машины', 3000);
    }
    if (n === 3) {
      toast('🧍 Лазарев жив. Тапни по нему', 3000);
    }
    if (n === 4) showHub();
    updateProObj();   // р1.17
    save();
  }
  /* этап2/р1.2: таймлайн поездки — авто-панели кабины (тапов нет, всё кино);
     р1.6: реплика героя о погоде → радио → телефон; пропуск/кейс игрок видит только после аварии */
  const RIDE_X0 = (CX - 31) * TILE;
  const PRO_PANELS = [
    { k: 'hero',  t: 0.4, d: 2.6 },
    { k: 'radio', t: 3.4, d: 2.2 },
    { k: 'phone', t: 6.0, d: 2.0 }
  ];
  function prologueTick(dt) {
    const pr = state.campaign.prologue;
    updateProObj();   // р1.17: планка задачи живёт со всеми сменами сцен
    pr.sceneT += dt;
    if (pr.fade > 0 && pr.scene >= 2) pr.fade = Math.max(0, pr.fade - dt * 1.2);
    if (pr.scene === 0) {
      const ride = pr.ride;
      /* р1.49/р1.51: двигатель работает всю поездку ДО удара; после аварии не перезапускается
         р1.56: ФАЙЛОВЫЙ движок/дождь звучат в прологе (глушитель их не трогает), синтезные — молчат */
      if (!ride.hitTree && !sfx.files.engineRunning()) sfx.files.engineStart();
      if (!ride.hitTree) sfx.files.engineTick(pr.sceneT / 8.4);
      sfx.files.rainStart();   // лор поездки: ночь + дождь
      /* --- фазы поездки --- */
      if (!ride.hitSci) {
        // панельки кабины по таймлайну (р1.4: только показ — found ставит тап по предмету в салоне)
        for (const p of PRO_PANELS) {
          if (pr.sceneT >= p.t && !pr.found[p.k]) { pr.panels = pr.panels || {}; pr.panels[p.k] = true; sfx.pick(); }
        }
        // машина едет; с 8.4 жмёт тормоз (не срабатывает — замедляется, но поздно)
        const spd = pr.sceneT > 8.4 ? 60 : 110;
        player.x += spd * dt;
      }
      // 8.4: учёный выбегает из леса внизу, выходит на дорогу и замирает в свете фар (ровно один раз)
      if (pr.sceneT >= 8.4 && !ride.sciSpawned) {
        ride.sciSpawned = true;
        ride.sci = { x: player.x + 170, y: CY * TILE + 3.0 * TILE, still: false };
        toast('‼ Человек на дороге!', 1600);
      }
      if (ride.sci && !ride.hitSci) {
        // бежит к дороге и останавливается посреди полосы — дальше стоит, машина сбивает его
        if (ride.sci.y > CY * TILE + 6) {
          ride.sci.y -= 78 * dt;
          ride.sci.x -= 14 * dt;
          ride.sci.still = false;
        } else {
          ride.sci.y = CY * TILE + 6;
          ride.sci.still = true;
        }
      }
      // удар: машина доехала до застывшего учёного
      if (!ride.hitSci && ride.sciSpawned && ride.sci && dist(player.x, player.y, ride.sci.x, ride.sci.y) < 42) {
        ride.hitSci = true;
        state.shake = 18; state.flash = 1; sfx.hurt();
        ride.sciLand = { x: (CX + 4) * TILE, y: (CY + 6.2) * TILE };   // отлетел в лес — там он в сцене 2
        ride.flyT = 0;
        toast('О нет… я сбил человека…', 2600);
      }
      if (ride.hitSci && ride.sci) {
        ride.flyT += dt;
        const k = Math.min(1, ride.flyT / 0.8);
        ride.sci.x += (ride.sciLand.x - ride.sci.x) * k * 0.5 + 30 * dt;
        ride.sci.y += (ride.sciLand.y - ride.sci.y) * k * 0.55;
        if (k >= 1) ride.sci = null;               // долетел — лежит (сцена 2 найдёт его на месте)
      }
      // занос: машина теряет управление, тянет к дереву
      if (ride.hitSci && !ride.hitTree) {
        pr.ride.angle = Math.min(0.55, pr.ride.angle + dt * 0.5);
        player.x += 88 * dt; player.y += 52 * dt;   // р1.14: занос тянет в кювет (за 1.4 с ≈ 73px — до обочины)
        if (Math.random() < dt * 7) addDecal(player.x - 10, player.y + 8, 5, '#1a1d1f');   // следы шин
        ride.grindT = (ride.grindT || 0) - dt;
        if (ride.grindT <= 0) { ride.grindT = 0.4; sfx.grind(); }   // р1.49: скрежет шин
      }
      // 10.7: дерево — финальный удар (порог — впритык к остову, коллизия не пускает в центр клетки)
      if (ride.hitSci && !ride.hitTree && player.x >= CX * TILE - 56) {
        ride.hitTree = true;
        sfx.engineStop();   // р1.49: синтезный движок (заглушён в прологе — безвредно)
        sfx.files.engineStop();   // р1.56: файловый движок глохнет
        sfx.files.crash();        // р1.56: файловая авария
        state.shake = 30; state.flash = 1;
        if (typeof addParts === 'function') addParts(player.x + 20, player.y - 20, 12, '#46653f');   // листва
      }
      if (ride.hitTree) {
        sfx.files.rainStop();   // р1.56: после удара дождь стихает вместе с кадром
        pr.fade = Math.min(1, pr.fade + dt * 1.4);
        if (pr.fade >= 1) enterScene(2);
      }
      return;
    }
    if (pr.scene === 2) {
      if (pr.blinkT > 0) pr.blinkT -= dt;
      pr.groanT += dt;
      if (pr.groanT > 5) { pr.groanT = 0; toast('🩸 Лазарев: «…помогите…»', 2200); }
      const lz = state.props.find(p => p.kind === 'lazarus');
      if (!pr.bleed && lz && dist(player.x, player.y, lz.x, lz.y) < 64) enterScene(3);
    }
  }
  function spawnScene2Props() {
    const c = carPos();
    state.props.push({ id: 'door', kind: 'door', x: c.x, y: c.y + 1.1 * TILE, used: false });
    state.props.push({ id: 'glove', kind: 'glove', x: c.x + 1.4 * TILE, y: c.y + .6 * TILE, used: false });
    /* р1.3: предметы кабины — физические пропсы в салоне, тапаются после пробуждения */
    state.props.push({ id: 'radio', kind: 'radio', x: c.x - 1.1 * TILE, y: c.y + .3 * TILE, used: false });
    state.props.push({ id: 'phone', kind: 'phone', x: c.x - .7 * TILE, y: c.y + 1.2 * TILE, used: false });
    state.props.push({ id: 'pass', kind: 'pass', x: c.x + .7 * TILE, y: c.y + 1.3 * TILE, used: false });
    state.props.push({ id: 'case', kind: 'case', x: c.x + 1.7 * TILE, y: c.y + 1.1 * TILE, used: false });
    state.props.push({ id: 'lazarus', kind: 'lazarus', x: (CX + 4) * TILE, y: (CY + 6.2) * TILE, used: false });   // там, куда отлетел учёный
  }
  function drawPrologueWorld(ctx) {
    const pr = state.campaign && state.campaign.prologue;
    if (!pr) return;
    const ride = pr.ride;
    if (pr.scene === 0 && ride) {
      /* --- поездка: машина с фарами несётся по трассе --- */
      /* дерево удара: ГФ8 — общий пиксельный спрайт (в сцене 2 его рисует остов), фолбэк процедурный */
      if (ride.sciSpawned || ride.hitSci) {
        /* р1.14: дерево — в кювете, у точки остановки машины (carPos в кювете; остов рисует своё дерево рядом) */
        const tx = CX * TILE - 12, tby = CY * TILE + TILE * 2.78, tty = CY * TILE + TILE * 1.72;
        if (PX.hitTree && PX.hitTree.ok) {
          ART.drawHitTree(ctx, tx, tby, PX.hitTree, TILE);
        } else {
        ctx.fillStyle = '#5d4a33';
        ctx.beginPath();
        ctx.moveTo(tx - TILE * 0.07, tby);
        ctx.quadraticCurveTo(tx - TILE * 0.10, tby - TILE * 0.42, tx - TILE * 0.04, tty);
        ctx.lineTo(tx + TILE * 0.08, tty);
        ctx.quadraticCurveTo(tx + TILE * 0.12, tby - TILE * 0.40, tx + TILE * 0.08, tby);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#3f5b38';
        ART.ell(ctx, tx, tty - TILE * 0.18, TILE * 0.30, TILE * 0.22, '#3f5b38');
        ART.ell(ctx, tx - TILE * 0.18, tty - TILE * 0.04, TILE * 0.19, TILE * 0.15, '#46653f');
        ART.ell(ctx, tx + TILE * 0.16, tty - TILE * 0.06, TILE * 0.17, TILE * 0.14, '#355030');
        ART.ell(ctx, tx - TILE * 0.02, tty - TILE * 0.30, TILE * 0.15, TILE * 0.12, '#46653f');
        }
      }
      ART.drawCarMoving(ctx, player.x, player.y, { angle: ride.angle, time: state.t, px: PX });
      // фары: два конуса света вперёд (вправо)
      ctx.globalAlpha = .22;
      ART.ell(ctx, player.x + 78, player.y - 2, 70, 26, '#ffe9a8');
      ART.ell(ctx, player.x + 58, player.y - 8, 46, 14, '#fff4cf');
      ART.ell(ctx, player.x + 58, player.y + 5, 46, 12, '#fff4cf');
      ctx.globalAlpha = 1;
      // учёный: выбегает / замер на дороге / отлетает / лежит
      if (ride.sci) {
        ART.drawScientistRun(ctx, ride.sci.x, ride.sci.y, { time: state.t, down: ride.hitSci, still: ride.sci.still, px: PX });
      }
      return;
    }
    if (pr.scene === 2) {
      // дым из-под смятого капота машины
      const c = carPos();
      for (let i = 0; i < 3; i++) {
        const ph = ((state.t * 0.5 + i * 0.33) % 1);
        ctx.globalAlpha = (1 - ph) * .35;
        ART.ell(ctx, c.x + 22 + i * 5 - ph * 14, c.y - 10 - ph * 42, 6 + ph * 10, 4 + ph * 7, '#8b9296');
      }
      ctx.globalAlpha = 1;
    }
  }
  function drawPrologueFx(ctx) {
    const pr = state.campaign && state.campaign.prologue;
    if (!pr) return;
    if (pr.scene === 0 && pr.sceneT > 8.4 && !pr.ride.hitSci) {  // полоса торможения — не срабатывает
      const w = Math.min(.82, (pr.sceneT - 8.4) / 1.4 * .82) * (W * .5);
      const x0 = W * .25, y0 = H * .78;
      ctx.fillStyle = 'rgba(10,14,12,.8)'; ctx.fillRect(x0, y0, W * .5, 14);
      ctx.fillStyle = '#c14a46'; ctx.fillRect(x0, y0, w, 14);
      ctx.fillStyle = '#e6eee6'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('ТОРМОЗ', x0 + 6, y0 + 10);
    }
    if (pr.scene === 0) {   // авто-панели кабины по таймлайну
      for (const p of PRO_PANELS) {
        if (pr.sceneT >= p.t && pr.sceneT < p.t + p.d) {
          const txt = PRO_TXT[p.k];
          const pw = Math.min(W * .86, 420), ph2 = 86, x0 = (W - pw) / 2, y0 = H * .68;
          ctx.fillStyle = 'rgba(16,22,18,.92)';
          ctx.strokeStyle = '#4a5a4e'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.roundRect(x0, y0, pw, ph2, 12); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#e6eee6'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
          ctx.fillText(txt.title, x0 + 14, y0 + 24);
          ctx.fillStyle = '#c2d2ca'; ctx.font = '11.5px sans-serif';
          const lines = (txt.text || '').split('\n');
          for (let i = 0; i < lines.length && i < 3; i++) ctx.fillText(lines[i].slice(0, 64), x0 + 14, y0 + 42 + i * 14);
        }
      }
    }
    if (pr.scene === 2 && pr.blinkT > 0) {   // пробуждение: три мигания
      const ph = (pr.blinkT * 1.4) % 1;
      const a = Math.abs(1 - ph * 2) * .78;
      ctx.fillStyle = 'rgba(0,0,0,' + a.toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (pr.fade > 0) {                                 // чёрный fade удара/пробуждения
      ctx.fillStyle = 'rgba(0,0,0,' + pr.fade.toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }
  const nightAmount = () => {
    if (state.time < DAY_LEN - 18) return 0;
    if (state.time < DAY_LEN + 14) return (state.time - (DAY_LEN - 18)) / 32;
    if (state.time < CYCLE - 14) return 1;
    return Math.max(0, 1 - (state.time - (CYCLE - 14)) / 28);
  };

  /* ==================== ФАРМ ==================== */
  function hitPile(p) {
    if (!p || p.dead) return;
    const def = PILES[p.t];
    p.hp -= 1;
    let got = 0;
    for (const k in def.yield) { state.inv[k] = (state.inv[k] || 0) + def.yield[k] + gatherBonus(); got += def.yield[k] + gatherBonus(); }
    /* р1.19: счётчик свободного сбора — триггер квеста «Хижина» */
    if (preAct1() && !state.campaign.hutQuest) state.campaign.hutGot = (state.campaign.hutGot || 0) + got;
    sfx.pick();
    if (p.hp <= 0) {
      p.dead = state.t + def.res; p.hp = 0;
      // редкий лут с истощённой точки — отдельная посоленная цепочка, +1 lootN (контракт как у убийств)
      const pr = lootRng(state.lootN); state.lootN++;
      if (pr() < (p.t === 'crate' ? 0.06 : 0.02)) {
        const ldef = genLoot(state.lootN - 1, LOOT_PILE_SALT);
        const wx = (p.x + 0.5) * TILE, wy = (p.y + 0.5) * TILE;
        state.loot.push({ id: ldef.id, x: wx, y: wy, def: ldef });
        addFloat(wx, wy, '✦ ' + ldef.name, ldef.col);
      }
    }
  }
  /* Истощённые точки вырастают заново — ресурсы бесконечны.
     Точка восстанавливается всегда, даже если на её клетке что-то построили:
     лучше потерять «прятающийся» ресурс, чем сделать его недоступным навсегда. */
  function regrowPiles() {
    for (const p of state.piles) {
      if (!p.dead || state.t < p.dead) continue;
      p.dead = 0;
      p.hp = PILES[p.t].hp;
    }
  }
  function nearestPile(x, y, maxD) {    let best = null, bd = maxD * maxD;
    for (const p of state.piles) {
      if (p.dead) continue;
      const dx = (p.x + 0.5) * TILE - x, dy = (p.y + 0.5) * TILE - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = p; }
    }
    return best;
  }
  /* ==================== ЕДА ==================== */
  function flashRes(key) {
    const el = $('res-' + key);
    if (!el) return;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }
  function eatFood() {
    if ((state.inv.food || 0) <= 0) { toast('Нет еды — построй ферму или собери ягоды'); return false; }
    if (player.food > 92) { toast('Ты пока сыт'); return false; }
    state.inv.food--;
    player.food = Math.min(100, player.food + 30);
    if (player.food > 60 && player.hp < player.maxHp) player.hp = Math.min(player.maxHp, player.hp + 6);
    addFloat(player.x, player.y - 26, '+🍖', '#c8e06a');
    sfx.pick();
    updateHUD();
    return true;
  }

  function harvest() {
    const p = nearestPile(player.x, player.y, 120);
    if (!p) { toast('Рядом нет ресурсов'); return false; }
    hitPile(p);
    return true;
  }

  /* ==================== БОЙ ==================== */
  function nearestZombie(x, y, maxD) {
    let best = null, bd = maxD * maxD;
    for (const z of state.zombies) {
      const dx = z.x - x, dy = z.y - y, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = z; }
    }
    return best;
  }
  function shoot(x, y, tx, ty, dmg, owner, col, pierce) {
    const a = Math.atan2(ty - y, tx - x);
    state.bullets.push({ x, y, vx: Math.cos(a) * BULLET_SPEED, vy: Math.sin(a) * BULLET_SPEED,
      dmg, life: 1.4, owner, r: owner === 'p' ? 4 : 5, col: col || (owner === 'p' ? '#ffe08a' : '#c86adf'),
      pierce: !!pierce });
    if (owner === 'p') {   // V: гильза + вспышка дула
      addCasing(x, y, a);
      addFlash(x + Math.cos(a) * 12, y + Math.sin(a) * 12, a, '#ffd98a');
    }
  }
  function addCasing(x, y, a) {   // V: гильза — перпендикулярно стволу, 2 отскока → декаль
    const side = a + Math.PI / 2;
    const s = rnd(50, 90) * (rnd(0, 1) < 0.5 ? -1 : 1);
    state.casings.push({ x, y, vx: Math.cos(side) * s, vy: Math.sin(side) * s, life: 0.5, max: 0.5, b: 0 });
  }
  function damageZombie(z, dmg, knock, pierce, dir) {
    const red = pierce ? 0 : (Z_TYPES[z.type] && Z_TYPES[z.type].armor ? Z_TYPES[z.type].armor : 0);
    z.hp -= dmg * (1 - red);
    z.flash = 0.12;
    z.squashT = 0.08;                                    // V: сплющивание
    z.hitDir = dir !== undefined ? dir : z.face;         // V: направление удара (кровь/падение)
    if (knock) { z.x += knock * Math.cos(z.face); z.y += knock * Math.sin(z.face); }
    addBlood(z.x, z.y, dmg > 30 ? 6 : 3, z.hitDir);      // V: кровь вместо зелёных частиц
    if (z.hp <= 0) killZombie(z);
  }
  function killZombie(z) {
    const i = state.zombies.indexOf(z);
    if (i < 0) return;   // баг-хант: повторный killZombie того же зомби давал двойные kills/XP/лут/труп
    state.zombies.splice(i, 1);
    state.kills++;
    if (z.type === 'brute' || z.type === 'tank') {   // V: тяжёлый килл — стоп-кадр + зум
      state.hitStop = HIT_STOP_T;
      state.hitZoom = 0.2;
    }
    addCorpse(z.x, z.y, z.hitDir !== undefined ? z.hitDir : z.face, z.type,
      Math.cos(z.hitDir !== undefined ? z.hitDir : z.face) * 55,
      Math.sin(z.hitDir !== undefined ? z.hitDir : z.face) * 55);   // V: труп с подскоком от удара
    addXp(z.raider ? 8 : 4);
    addBlood(z.x, z.y, 7, z.hitDir !== undefined ? z.hitDir : z.face);   // V: кровь + лужа вместо зелёных частиц
    addFloat(z.x, z.y, '+1', '#9fd47a');
    sfx.die();
    // детерминированный дроп: 3 независимых значения из одного ролла (1 потребление lootN на убийство);
    // маргинальные частоты как в legacy: scrap 28%, ammo 45% (x2 — нижняя полоса 13.5%), лут по типу — независимы
    const lroll = lootRng(state.lootN); state.lootN++;
    if (lroll() < 0.28) state.inv.scrap = (state.inv.scrap || 0) + 1;
    const av = lroll();
    if (av < 0.45) state.inv.ammo = (state.inv.ammo || 0) + (av < 0.135 ? 2 : 1);
    if (lroll() >= 1 - (LOOT_CHANCE[z.type] || 0.02)) {
      // поток предмета посолен (LOOT_KILL_SALT): база лута не связана с гейтом шанса, все базы достижимы;
      // счётчик по-прежнему 1 потребление lootN на убийство
      const def = genLoot(state.lootN - 1, LOOT_KILL_SALT);
      state.loot.push({ id: def.id, x: z.x, y: z.y, def });
      addFloat(z.x, z.y, '✦ ' + def.name, def.col);
    }
    // R3: монеты — 4-е независимое значение ТОГО ЖЕ ролла. Гейт золота стоит после гейта лута,
    // поэтому маргиналы scrap/ammo/предмет не сдвигаются; бюджет lootN — по-прежнему 1 на убийство.
    const gv = lroll();
    if (gv < (GOLD_CHANCE[z.type] || 0.06)) {
      const cnt = 1 + Math.floor(lroll() * (GOLD_MAX[z.type] || 3));
      state.gold += cnt;
      addFloat(z.x, z.y, '+' + cnt + ' 🪙', '#f0c05a');
    }
    /* р1.35: ткань — с зомби падает одежда/тряпьё (источник бинтов и тряпичной брони) */
    if (lroll() < (z.type === 'brute' || z.type === 'tank' ? 0.6 : 0.3)) {
      state.inv.cloth = (state.inv.cloth || 0) + 1;
      addFloat(z.x, z.y, '+1 🧵', '#d8cfc0', 1.2);
    }
  }
  function melee() {
    player.swing = 0.22;
    let hit = false;
    const pierce = state.equip.weapon && state.equip.weapon.leg;   // легендарное оружие пробивает броню
    for (const z of state.zombies.slice()) {
      if (dist(player.x, player.y, z.x, z.y) < MELEE_RANGE + z.r) {
        damageZombie(z, meleeDmg() * dmgMul(), 9, pierce);
        hit = true;
      }
    }
    if (hit) { sfx.hit(); state.shake = Math.max(state.shake, 3); player.impactT = 0.08; }   // V: импакт замаха
    else addParts(player.x + Math.cos(player.face) * 40, player.y + Math.sin(player.face) * 40, 2, '#cbd6cf');
  }
  function attack() {
    if (player.atkCd > 0 || state.over) return;
    const skRate = 1 - (state.skills.combat >= 2 ? 0.06 : 0);   // R2: узел 2 боевой — скорость атаки
    const z = nearestZombie(player.x, player.y, 430 * (state.skills.combat >= 3 ? 1.12 : 1));   // R2: узел 3 боевой — дальность
    if (z && dist(player.x, player.y, z.x, z.y) > MELEE_RANGE * 0.85 && state.inv.ammo > 0) {
      const wq = state.equip.weapon;
      player.atkCd = ((wq && (wq.slot === 'pistol' || wq.slot === 'rifle')) ? SHOT_CD / (wq.stats.rate || 1) : SHOT_CD) * skRate;
      state.inv.ammo--;
      player.face = Math.atan2(z.y - player.y, z.x - player.x);
      shoot(player.x, player.y, z.x, z.y, shotDmg() * dmgMul(), 'p', undefined, wq && wq.leg);
      sfx.shot(wq && (wq.slot === 'rifle' || wq.stats && wq.stats.range > 500) ? 'rifle' : 'pistol');   // р1.49: окраска по оружию
    } else if (z) {
      const wm = state.equip.weapon;
      player.atkCd = ((wm && wm.slot === 'melee') ? MELEE_CD / (wm.stats.rate || 1) : MELEE_CD) * skRate;
      player.face = Math.atan2(z.y - player.y, z.x - player.x);
      melee();
    } else {
      const wm2 = state.equip.weapon;
      player.atkCd = ((wm2 && wm2.slot === 'melee') ? MELEE_CD / (wm2.stats.rate || 1) : MELEE_CD) * skRate;
      melee();
    }
  }
  function hurtPlayer(dmg) {
    /* р1.28: дом — убежище: внутри и 3 с после выхода игрок неуязвим (дверь не ловушка) */
    if (document.body && document.body.classList.contains('in-house')) return;
    if (player.invuln > 0) return;
    const red = armorReduce();
    player.hp -= dmg * (1 - red);
    player.invuln = 0.45; player.hurtT = 0.35;
    state.shake = 7; sfx.hurt();
    if (navigator.vibrate) navigator.vibrate(30);
    if (player.hp <= 0) {
      if (prologueActive()) { player.hp = 1; }        // этап2: смерть в прологе невозможна
      else { player.hp = 0; gameOver(); }
    }
  }

  /* ==================== ЗОМБИ ==================== */
  function spawnZombie(forceType) {
    if (preAct1()) return null;   // р1.18: до Акта 1 заражённых нет вовсе
    /* ГФ8.15: рейдеры — сценарный набег, потолок не держит их (иначе рейд «терялся» при полном капе) */
    if (state.zombies.length >= maxZ() && forceType !== 'raider') return;   // р1.9: потолок фоновых заражённых
    let type = forceType;
    if (!type) {
      const day = state.day;
      const pool = ['walker', 'walker'];
      if (day >= 2) pool.push('runner');
      if (day >= 4) pool.push('brute');
      if (day >= 6) pool.push('spitter');
      if (day >= 5) pool.push('tank');
      if (regionAt(Math.floor(player.x / TILE), Math.floor(player.y / TILE)) === 'swamp') pool.push('tank');
      type = pick(pool);
    }
    const def = Z_TYPES[type];
    const ang = rnd(0, Math.PI * 2);
    const rad = rnd(520, 720);
    let x = player.x + Math.cos(ang) * rad, y = player.y + Math.sin(ang) * rad;
    x = clamp(x, TILE, WORLD_PX - TILE); y = clamp(y, TILE, WORLD_PX - TILE);
    let tries = 0;
    while (tries++ < 12 && isSolidCell(Math.floor(x / TILE), Math.floor(y / TILE))) {
      const a2 = rnd(0, Math.PI * 2), r2 = rnd(430, 780);
      x = clamp(player.x + Math.cos(a2) * r2, TILE, WORLD_PX - TILE);
      y = clamp(player.y + Math.sin(a2) * r2, TILE, WORLD_PX - TILE);
    }
    const dayMul = 1 + (state.day - 1) * 0.11;
    const spdMul = Math.min(1.55, 1 + (state.day - 1) * 0.028) * (isNight() ? 1.1 : 1);
    const z = {
      x, y, r: def.r, type, hp: def.hp * dayMul, maxHp: def.hp * dayMul,
      spd: def.spd * spdMul, dmg: def.dmg, atkCd: rnd(0, 1), flash: 0, face: 0,
      squashT: 0, hitDir: 0, lungeT: 0,   // V: реакция на попадание, выпад
      blockedT: 0, bob: rnd(0, 6), wander: rnd(0, 6.28), raider: def.raider ? 1 : 0,
      v: Math.floor(rnd(0, 3))   /* ГФ10: вариант облика walker/runner (0..2) */
    };
    state.zombies.push(z);
    return z;   // отладочным хукам и спавнеру удобнее знать, кого создали
  }
  function nearestStruct(x, y, maxD, excludeType) {
    let best = null, bd = maxD * maxD;
    for (const s of state.structs) {
      if (excludeType && s.type === excludeType) continue;   // р1.9: остов-хаб не цель рейдеров
      const dx = (s.x + 0.5) * TILE - x, dy = (s.y + 0.5) * TILE - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = s; }
    }
    return best;
  }
  function updateZombies(dt) {
    const night = isNight();
    /* р1.29: торговец — живая цель: зомби идут на него, если он ближе игрока */
    const tr = state.campTrader && !state.campTrader.dead && !state.campTrader.hidden && !night ? state.campTrader : null;
    const trCell = tr ? traders()[0] : null;
    for (let i = state.zombies.length - 1; i >= 0; i--) {
      const z = state.zombies[i];
      z.atkCd -= dt; z.flash -= dt; z.bob += dt * 6;
      if (z.squashT > 0) z.squashT -= dt;   // V: сплющивание затухает
      if (z.lungeT > 0) z.lungeT -= dt;
      const dx = player.x - z.x, dy = player.y - z.y;
      const d = Math.hypot(dx, dy) || 1;
      /* р1.29: торговец ближе — цель торговец */
      let tx = dx, ty = dy, td = d, tgtTrader = false;
      if (tr && trCell) {
        const tdx = tr.x - z.x, tdy = tr.y - z.y, tdist = Math.hypot(tdx, tdy) || 1;
        if (tdist < d * 1.25 && tdist < 520) { tx = tdx; ty = tdy; td = tdist; tgtTrader = true; }
      }
      const ddx0 = tx, ddy0 = ty, dd0 = td;
      /* Э4: дикие/эскортируемые — третья цель (образец campTrader) */
      let tgtWild = null;
      for (const w of state.wilds) {
        const wd = Math.hypot(w.x - z.x, w.y - z.y) || 1;
        if (wd < d * 1.25 && wd < 520 && wd < dd0) { tx = w.x - z.x; ty = w.y - z.y; td = wd; tgtWild = w; }
      }
      const wddx0 = tx, wddy0 = ty, wdd0 = td;
      /* Э5: союзник лагеря — ещё одна цель: ближе и живой, зомби идут на него */
      const ally = state.campAlly && !state.campAlly.dead ? state.campAlly : null;
      let tgtAlly = null, adx0 = 0, ady0 = 0, ad0 = 0;
      if (ally) {
        const ad = Math.hypot(ally.x - z.x, ally.y - z.y) || 1;
        const rival = tgtWild || tgtTrader ? td : d;   // приоритет: уже выбранная цель или игрок
        if (ad < d * 1.25 && ad < 520 && ad < rival) {
          tx = ally.x - z.x; ty = ally.y - z.y; td = ad;
          tgtAlly = ally; tgtWild = null; tgtTrader = false;
          adx0 = tx; ady0 = ty; ad0 = ad;
        }
      }
      /* р1.9: дальние зомби деспаунятся — мир не копит пул за спиной; рейдеры идут на базу, их не трогаем */
      if (!z.raider && d > 1500) { state.zombies.splice(i, 1); continue; }
      z.face = Math.atan2(dy, dx);

      // рейдеры идут на базу, а не на игрока
      if (z.raider) {
        const tgt = nearestStruct(z.x, z.y, 1600, 'car_wreck');   // р1.9: база-остов несокрушима — рейдеры ломают стены вокруг неё
        if (tgt) {
          const sx = (tgt.x + 0.5) * TILE, sy = (tgt.y + 0.5) * TILE;
          const ddx = sx - z.x, ddy = sy - z.y;
          const dd = Math.hypot(ddx, ddy) || 1;
          z.face = Math.atan2(ddy, ddx);
          if (dd < TILE * 1.5) {
            if (z.atkCd <= 0) {
              z.atkCd = Z_TYPES.raider.cd;
              tgt.hp -= z.dmg * 1.8;
              addChips(sx, sy, materialOf(tgt.type));   // V: щепки по материалу
              addParts(sx, sy, 4, '#c08a4e');
              if (tgt.hp <= 0) { removeStruct(tgt); addParts(sx, sy, 14, '#9c8259'); }
            }
          } else {
            z.x += (ddx / dd) * z.spd * dt;
            z.y += (ddy / dd) * z.spd * dt;
            collide(z);
          }
          continue;
        }
      }

      // дальний зомби — бродит (р1.29: если цель торговец — не бродим, а идём)
      if (!tgtTrader && !tgtAlly && d > 420) {
        z.wander += dt * 0.6;
        const tx = z.x + Math.cos(z.wander) * 40, ty = z.y + Math.sin(z.wander) * 40;
        z.x += (tx - z.x) * 0.4 * dt; z.y += (ty - z.y) * 0.4 * dt;
        collide(z);
        continue;
      }

      // р1.29: атака торговца — он живой, отбивается и может погибнуть (вернётся утром)
      if (tgtWild) {
        /* Э4: атака дикаря — его могут укусить насмерть */
        if (td < z.r + 18) {
          if (z.atkCd <= 0) {
            z.atkCd = Z_TYPES[z.type].cd; z.lungeT = 0.15;
            damageWild(tgtWild, z.dmg);
          }
          continue;
        }
      }
      else if (tgtTrader) {
        if (td < z.r + 20) {
          if (z.atkCd <= 0) {
            z.atkCd = Z_TYPES[z.type].cd; z.lungeT = 0.15;
            state.campTrader.hp -= z.dmg;
            /* ревью-TR: state.trader — АКТИВНАЯ торговая сессия (openTrade/closeTrade), не позиция торговца.
               Координаты берём из точки лагеря; state.trader может быть null */
            const txy = state.trader || trCell;
            if (txy) { addChips(txy.x, txy.y, 'scrap'); }
            if (state.campTrader.hp <= 0 && !state.campTrader.dead) {
              state.campTrader.dead = true;
              const txy2 = state.trader || trCell;
              if (txy2) addParts(txy2.x, txy2.y, 10, '#8a6a3a');
              /* Э5-фикс: одно сообщение о ранении в день — иначе спам (юзер) */
              if (state.campTrader.woundDay !== state.day) {
                state.campTrader.woundDay = state.day;
                toast('☠ Крош ранен — ушёл в лагерь перевязаться. Вернётся утром', 3600);
              }
            }
          }
          continue;
        }
      }
      /* Э5: атака союзника лагеря — живой NPC, до рассвета не возвращается */
      else if (tgtAlly) {
        if (td < z.r + 18) {
          if (z.atkCd <= 0) {
            z.atkCd = Z_TYPES[z.type].cd; z.lungeT = 0.15;
            ally.hp -= z.dmg;
            if (ally.hp <= 0 && !ally.dead) {
              ally.hp = 0; ally.dead = true;
              addParts(ally.x, ally.y, 10, '#8a6a3a');
              toast('🏕 Союзник лагеря ранен — вернётся следующей ночью', 3600);
            }
          }
          continue;
        }
      }

      // атака игрока
      else if (d < z.r + player.r + 4) {
        if (z.atkCd <= 0) { z.atkCd = Z_TYPES[z.type].cd; z.lungeT = 0.15; hurtPlayer(z.dmg * (night ? 1.15 : 1)); }   // V: выпад
        continue;
      }

      // снайпер-стрелок
      if (z.type === 'spitter' && !tgtTrader && d < 320) {
        if (z.atkCd <= 0) {
          z.atkCd = Z_TYPES.spitter.cd;
          shoot(z.x, z.y, player.x, player.y, z.dmg, 'z');
        }
      }

      // движение с обходом препятствий (р1.29: вектор цели — игрок или торговец)
      const spd = z.spd * (night ? 1.08 : 1) * spotSlowFactor(z);   // V: прожектор замедляет
      const gvx = tgtAlly ? adx0 : tgtWild ? wddx0 : ddx0, gvy = tgtAlly ? ady0 : tgtWild ? wddy0 : ddy0, gvd = tgtAlly ? ad0 : tgtWild ? wdd0 : dd0;   // Э4/Э5: цель — игрок/дикий/союзник
      let nx = z.x + (gvx / (gvd || 1)) * spd * dt, ny = z.y + (gvy / (gvd || 1)) * spd * dt;
      const before = { x: z.x, y: z.y };
      z.x = nx; z.y = ny;
      collide(z);
      const moved = Math.hypot(z.x - before.x, z.y - before.y);
      if (moved < spd * dt * 0.35) {
        z.blockedT += dt;
        // пробуем обойти
        const base = Math.atan2(dy, dx);
        const offs = [0.7, -0.7, 1.4, -1.4];
        let moved2 = false;
        for (const o of offs) {
          const a = base + o;
          const tx = z.x + Math.cos(a) * spd * dt * 2, ty = z.y + Math.sin(a) * spd * dt * 2;
          const ox = z.x, oy = z.y;
          z.x = tx; z.y = ty; collide(z);
          if (Math.hypot(z.x - ox, z.y - oy) > 0.4) { moved2 = true; break; }
          z.x = ox; z.y = oy;
        }
        if (!moved2) {
          /* ГФ12c (юзер): зомби НЕ разрушают строения вообще — стены/машины/остовы/станки вечны.
             Упёрлись — просто топчутся у преграды, урон не наносят. */
        } else z.blockedT = 0;
      } else z.blockedT = 0;
    }
  }

  /* ==================== ПУЛИ / ЧАСТИЦЫ ==================== */
  function updateBullets(dt) {
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      let dead = b.life <= 0;
      if (!dead && b.owner === 'p') {
        for (const z of state.zombies) {
          if (dist(b.x, b.y, z.x, z.y) < z.r + b.r) {
            damageZombie(z, b.dmg, 3, b.pierce); dead = true; break;
          }
        }
      } else if (!dead && b.owner === 'z') {
        if (dist(b.x, b.y, player.x, player.y) < player.r + b.r) { hurtPlayer(b.dmg); dead = true; }
      }
      if (!dead && (b.x < 0 || b.y < 0 || b.x > WORLD_PX || b.y > WORLD_PX)) dead = true;
      if (dead) state.bullets.splice(i, 1);
    }
  }
  function addParts(x, y, n, col) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2), s = rnd(30, 120);
      state.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(0.25, 0.6), max: 0.6, size: rnd(2, 4.5), col });
    }
    if (state.parts.length > 180) state.parts.splice(0, state.parts.length - 180);   // V: бюджет 180
  }
  function addFloat(x, y, txt, col, life) {
    state.floats.push({ x, y, txt, col, life: life || 0.9 });
  }

  /* V: транзиент-визуал боя — живёт только в памяти, в сейв не попадает */
  function addDecal(x, y, r, col) {
    state.decals.push({ x, y, r, col, a: 0.55 });
    if (state.decals.length > 120) state.decals.shift();   // FIFO: старые растворяются первыми
  }
  function addFlash(x, y, ang, col) {
    state.flashes.push({ x, y, ang, col, life: 0.08, max: 0.08 });
    if (state.flashes.length > 8) state.flashes.shift();
  }
  function addCorpse(x, y, face, type, kx, ky) {
    state.corpses.push({ x, y, face, type, t: 0, vx: kx || 0, vy: ky || 0 });
  }
  /* V: кровь — конус по направлению удара + лужа-декаль при сильном событии */
  function addBlood(x, y, n, dir) {
    const d = dir || 0;
    for (let i = 0; i < n; i++) {
      const a = d + rnd(-0.6, 0.6), s = rnd(40, 140);
      state.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: rnd(0.25, 0.5), max: 0.5, size: rnd(1.5, 3), col: i & 1 ? '#7a1f16' : '#94261b' });
    }
    if (n >= 4) addDecal(x + Math.cos(d) * 6, y + Math.sin(d) * 6, rnd(6, 11), 'rgba(96,18,12,0.5)');
    if (state.parts.length > 180) state.parts.splice(0, state.parts.length - 180);
  }
  /* V: щепки по материалу постройки */
  const CHIP_COL = { wood: '#a87b45', concrete: '#9aa0a3', metal: '#ffd76a' };
  function materialOf(type) {
    return type === 'wall_wood' || type === 'door' ? 'wood' : type === 'wall_concrete' ? 'concrete' : 'metal';
  }
  function addChips(x, y, mat) {
    const col = CHIP_COL[mat] || '#9aa0a3';
    for (let i = 0; i < 5; i++) {
      const a = rnd(0, 6.2832), s = rnd(30, 90);
      state.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: rnd(0.2, 0.45), max: 0.45, size: mat === 'wood' ? 3 : 2, col });
    }
    if (state.parts.length > 180) state.parts.splice(0, state.parts.length - 180);
  }
  function updateParts(dt) {
    for (let i = state.parts.length - 1; i >= 0; i--) {
      const p = state.parts[i];
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92;
      if (p.life <= 0) state.parts.splice(i, 1);
    }
    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.life -= dt; f.y -= 26 * dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    /* V: вспышки, гильзы, трупы */
    for (let i = state.flashes.length - 1; i >= 0; i--) {
      state.flashes[i].life -= dt;
      if (state.flashes[i].life <= 0) state.flashes.splice(i, 1);
    }
    for (let i = state.casings.length - 1; i >= 0; i--) {
      const c = state.casings[i];
      c.life -= dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= 0.97; c.vy *= 0.97;
      // «отскоки» гильзы: при затухании скорости направление меняется дважды, потом декаль
      if (c.b < 2 && c.life <= c.max * (1 - 0.3 * (c.b + 1))) { c.b++; c.vx *= -0.45; c.vy *= -0.45; }
      if (c.life <= 0) { addDecal(c.x, c.y, 1.6, '#c9a84a'); state.casings.splice(i, 1); }
    }
    for (let i = state.corpses.length - 1; i >= 0; i--) {
      const c = state.corpses[i];
      c.t += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= 0.85; c.vy *= 0.85;
      if (c.t > 0.75) state.corpses.splice(i, 1);   // 0.3с падение + 0.45с fade
    }
  }

  /* ==================== ЖИВОЙ МИР: листья, пыль ==================== */
  let leafT = 0, dustT = 0;
  function updateAmbient(dt) {
    /* ветер срывает листья с деревьев в кадре */
    leafT -= dt;
    if (leafT <= 0) {
      leafT = 0.22;
      const x0 = cam.x - 60, x1 = cam.x + W + 60, y0 = cam.y - 60, y1 = cam.y + H + 60;
      let tree = null, seen = 0;
      for (const p of state.piles) {
        if (p.dead || p.t !== 'tree') continue;
        const px = (p.x + 0.5) * TILE, py = (p.y + 0.5) * TILE;
        if (px < x0 || px > x1 || py < y0 || py > y1) continue;
        seen++;
        if (Math.random() < 1 / seen) tree = p;
      }
      if (tree && state.leaves.length < 80) {
        state.leaves.push({
          x: (tree.x + 0.5) * TILE + rnd(-13, 13),
          y: (tree.y + 0.5) * TILE - 26 + rnd(-8, 8),
          vx: 5 + Math.random() * 9, vy: 3 + Math.random() * 5,
          rot: Math.random() * 6.28, vr: rnd(-2.4, 2.4),
          life: rnd(3.2, 5.5), max: 5.5,
          sw: Math.random() * 6.28,
          col: pick(['#6fa84a', '#8fbc5a', '#c9a84a', '#5f9440'])
        });
      }
    }
    const wind = ART.windAt(player.x, player.y, state.t);
    for (let i = state.leaves.length - 1; i >= 0; i--) {
      const l = state.leaves[i];
      l.life -= dt; l.sw += dt * 2.1;
      l.x += (l.vx + wind * 14 + Math.sin(l.sw) * 11) * dt;
      l.y += l.vy * dt;
      l.vy = Math.min(l.vy + 9 * dt, 30);
      l.rot += l.vr * dt;
      if (l.life <= 0) state.leaves.splice(i, 1);
    }
    /* пыль из-под ног */
    dustT -= dt;
    if (player.moving && dustT <= 0) {
      dustT = 0.17;
      if (state.dust.length > 36) state.dust.shift();
      state.dust.push({ x: player.x + rnd(-4, 4), y: player.y + 4, r: 2.5,
        rmax: 8 + Math.random() * 6, life: 0.55, max: 0.55 });
    }
    for (let i = state.dust.length - 1; i >= 0; i--) {
      const d = state.dust[i];
      d.life -= dt;
      d.r += (d.rmax - d.r) * dt * 5;
      if (d.life <= 0) state.dust.splice(i, 1);
    }
  }
  function drawDustLayer() {
    for (const d of state.dust) ART.drawDust(ctx, d.x, d.y, d.r, 0.5 * (d.life / d.max));
  }
  function drawLeafLayer() {
    for (const l of state.leaves) ART.drawLeaf(ctx, l.x, l.y, l.rot, l.col, Math.min(1, l.life / 1.2));
  }

  /* ==================== ТУРЕЛИ / ФЕРМЫ ==================== */
  function updateStructures(dt) {
    for (const s of state.structs) {
      s.cool -= dt;
      if (s.type === 'turret') {
        if (!s.powered) continue;
        const z = nearestZombie((s.x + 0.5) * TILE, (s.y + 0.5) * TILE, TURRET_RANGE);
        if (z && s.cool <= 0) {
          s.cool = TURRET_CD;
          const sx = (s.x + 0.5) * TILE, sy = (s.y + 0.5) * TILE;
          const a = Math.atan2(z.y - sy, z.x - sx);
          s.aim = a;
          state.bullets.push({ x: sx, y: sy, vx: Math.cos(a) * 620, vy: Math.sin(a) * 620,
            dmg: TURRET_DMG * dmgMul(), life: 1.2, owner: 'p', r: 3.5, col: '#9fe8ff' });
          addCasing(sx, sy, a);   // V: гильза + синяя вспышка турели
          addFlash(sx + Math.cos(a) * 12, sy + Math.sin(a) * 12, a, '#9fe8ff');
        }
      } else if (s.type === 'trap') {
        for (const z of state.zombies) {
          const tx = (s.x + 0.5) * TILE, ty = (s.y + 0.5) * TILE;
          if (dist(z.x, z.y, tx, ty) < TILE * 0.62) {
            z.hp -= 34 * dt;
            if (Math.random() < dt * 6) addParts(z.x, z.y, 1, '#ff9a4a');
            if (z.hp <= 0) killZombie(z);
          }
        }
      } else if (s.type === 'farm') {
        s.foodT = (s.foodT || 0) + dt;
        while (s.foodT >= 5) {
          s.foodT -= 5;
          state.inv.food = (state.inv.food || 0) + 1;
          addFloat((s.x + 0.5) * TILE, (s.y + 0.5) * TILE - 12, '+1 🥫', '#c8e06a');
          flashRes('food');
        }
      } else if (s.type === 'recycler') {
        // переработка хлама в электронику — главный возобновляемый источник 🔋
        s.recT = (s.recT || 0) + dt * (state.skills.tech >= 3 ? 1.15 : 1) * intMul();   // R2 узел 3 + этап1 INT
        while (s.recT >= RECYCLE.time) {
          s.recT -= RECYCLE.time;
          if ((state.inv.scrap || 0) >= RECYCLE.scrap) {
            state.inv.scrap -= RECYCLE.scrap;
            state.inv.elec = (state.inv.elec || 0) + RECYCLE.elec;
            addFloat((s.x + 0.5) * TILE, (s.y + 0.5) * TILE - 14, '+1 🔋', '#7ee0d0');
            flashRes('elec');
            sfx.build();
          }
        }
      }
    }
  }

  /* ==================== ВОЛНЫ ==================== */
  function updateWaves(dt) {
    if (preAct1() && state.zombies.length) state.zombies.length = 0;   // р1.18: чистка зомби из старых сейвов
    if (prologueActive()) { prologueTick(dt); return; }   // этап2: в прологе время/волны/спавн ведёт сценарий
    /* р1.19: квест «Хижина» — выход из пролога и переход в Акт 1 (юзер: «за машиной вернёмся позже») */
    if (preAct1()) {
      state.campaign.hutT = (state.campaign.hutT || 0) + dt;
      if (!state.campaign.hutQuest &&
          (state.campaign.hutT > 45 || (state.campaign.hutGot || 0) >= 12)) startHutQuest();
      updateProObj();
      /* время мира продолжает идти (небо, рассветы) — волн/спавна/рейдеров нет, они guarded !preAct1() (р1.18) */
    }
    const prev = state.time;
    state.time += dt;
    if (state.campaign && state.campaign.act1 && !state.campaign.traderMet) {
      /* р1.22: «через пару часов» после Акта 1 приходит торговец Крош */
      state.campaign.traderT = (state.campaign.traderT || 0) + dt;
      if (state.campaign.traderT > 90) spawnTraderNpc();
    }
    // закат — начинается ночная волна (р1.18: до Акта 1 ночи тихие — заражённых нет)
    if (prev < DAY_LEN && state.time >= DAY_LEN && !preAct1()) {
      state.wave++;
      const burst = Math.min(20, 5 + state.day * 2);
      for (let i = 0; i < burst; i++) spawnZombie();
      toast('🌙 Ночь ' + state.day + ' — волна ' + state.wave + '!', 2600);
      sfx.hurt();
    }
    // рассвет — новый день
    if (state.time >= CYCLE) {
      state.time -= CYCLE;
      state.day++;
      patientDayTick();   // Э4: суточный чекпойнт лечения пациентов
      toast('☀ День ' + state.day, 2400);
      /* р1.11: передачи «Записок выживших» — за Акт 1 (зовут на костёр, которого до Акта 1 нет) */
      const rd = state.campaign.act1 ? (STORY.radio || []).find(r => r.day === state.day) : null;
      if (rd) { toast(state.radio ? rd.radio : rd.base, 5600); sfx.pick(); }
      // новая глава — новые записки на карте
      const notesBefore = state.notes.length;
      syncNotes();
      const fresh = state.notes.length - notesBefore;
      if (fresh > 0) {
        toast('📜 В мире появилась новая записка' + (fresh > 1 ? ' — ' + fresh + ' штуки' : ''), 3200);
        flashNoteChip();
      }
    }
    state.spawnT -= dt;
    if (state.spawnT <= 0) {
      const night = isNight();
      const base = night ? 2.2 : 5.0;
      state.spawnT = Math.max(0.7, base * (1 + (state.day - 1) * 0.08));
      if (!preAct1() && state.zombies.length < maxZ()) spawnZombie();   // р1.9/р1.18: потолок; до Акта 1 — тишина
    }
    // ночные набеги рейдеров на базу (р1.18: до Акта 1 — нет)
    const raidDelay = Math.max(8, Math.min(22, NIGHT_LEN * 0.35));
    if (isNight() && !preAct1()) {
      state.raidT -= dt;
      if (state.raidT <= 0) {
        state.raidT = raidDelay + Math.max(0, 14 - state.day);
        const n = Math.min(5, 1 + Math.floor(state.day / 2));
        for (let i = 0; i < n; i++) spawnZombie('raider');
        toast('⚠ Рейдеры идут на базу!', 2600);
        sfx.hurt();
      }
    } else state.raidT = raidDelay;
  }

  /* ==================== ИГРОК ==================== */
  function updatePlayer(dt) {
    player.atkCd -= dt; player.invuln -= dt; player.hurtT -= dt; player.swing -= dt;
    if (player.impactT > 0) player.impactT -= dt;   // V: импакт замаха
    /* р1.33: поездка — КИНО: ввод отключён (юзер ездил туда-сюда до машины, ломая пролог) */
    const prR = state.campaign && state.campaign.prologue;
    if (prR && prR.scene === 0) { input.joy.x = 0; input.joy.y = 0; state.moveTarget = null; return; }
    let vx = input.joy.x, vy = input.joy.y;
    if (!vx && !vy) {
      if (keys['a'] || keys['arrowleft']) vx -= 1;
      if (keys['d'] || keys['arrowright']) vx += 1;
      if (keys['w'] || keys['arrowup']) vy -= 1;
      if (keys['s'] || keys['arrowdown']) vy += 1;
    }
    if (vx || vy) {
      state.moveTarget = null;
      const l = Math.hypot(vx, vy) || 1;
      player.face = Math.atan2(vy / l, vx / l);
    } else if (state.moveTarget) {
      const dx = state.moveTarget.x - player.x, dy = state.moveTarget.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d < 10) state.moveTarget = null;
      else { vx = dx / d; vy = dy / d; player.face = Math.atan2(dy, dx); }
    }
    const l = Math.hypot(vx, vy);
    if (l > 1) { vx /= l; vy /= l; }
    player.moving = l > 0.05;
    let spd = PLAYER_SPEED * (state.build ? 0.85 : 1) * speedMul();
    {   // этап2/р1.2: пока не выбрался из машины — еле ползёт (оглушение после удара)
      const prC = state.campaign && state.campaign.prologue;
      if (prC && prC.scene === 2 && !prC.found.out) spd *= 0.35;
    }
    if (player.dashT > 0) { spd *= 3; player.dashT -= dt; }   // R2: рывок ×3 (поверх множителей)
    player.x += vx * spd * dt; player.y += vy * spd * dt;
    player.x = clamp(player.x, TILE, WORLD_PX - TILE);
    player.y = clamp(player.y, TILE, WORLD_PX - TILE);
    player.step += Math.hypot(vx, vy) * spd * dt * 0.06;
    collide(player);

    // голод (этап2: в прологе не тратится и не лечит — сценарий держит HP сам)
    const prP = state.campaign && state.campaign.prologue;
    if (!prP) {
      player.food -= 0.3 * dt * (state.skills.survival >= 2 ? 0.92 : 1) * (devFast ? 8 : 1);   // R2: узел 2 выживания
      const regenMul = state.cls === 'medic' ? 1.6 : 1;
      if (player.food <= 0) { player.food = 0; player.hp -= 2.2 * dt; }
      else if (player.food > 55 && player.hp < player.maxHp) player.hp = Math.min(player.maxHp, player.hp + 1.3 * regenMul * dt);
      // авто-еда, чтобы не умереть с голоду в AFK
      if (player.food < 28 && (state.inv.food || 0) > 0) {
        state.eatT = (state.eatT || 0) - dt;
        if (state.eatT <= 0) { state.eatT = 1.1; eatFood(); }
      }
    } else if (prP.bleed) player.hp = Math.max(1, player.hp - 0.7 * dt);   // кровотечение тиком до 1 HP
    if (player.hp <= 0) gameOver();

    if (input.attack) attack();

    if (input.harvest) {
      state.harvestT = (state.harvestT || 0) - dt;
      if (state.harvestT <= 0) {
        state.harvestT = 0.3;
        if (!harvest()) input.harvest = false;
      }
    }
  }

  /* ==================== КАМЕРА ==================== */
  function updateCamera(dt) {
    const tx = clamp(player.x - W / 2, 0, Math.max(0, WORLD_PX - W));
    const ty = clamp(player.y - H / 2, 0, Math.max(0, WORLD_PX - H));
    const k = 1 - Math.pow(0.0015, dt);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
    if (state.shake > 0) {
      state.shake = Math.max(0, state.shake - dt * 18);
      cam.x += rnd(-state.shake, state.shake);
      cam.y += rnd(-state.shake, state.shake);
    }
  }

  /* ==================== ПРОГРЕССИЯ ==================== */
  function costOf(type) {
    const it = ITEMS[type];
    let mul = 1;
    if (state.cls === 'builder' && it.cat === 'walls') mul = 0.75;
    if (state.cls === 'medic' && type === 'medkit') mul = 0.7;
    const out = {};
    for (const k in it.cost) out[k] = Math.max(1, Math.round(it.cost[k] * mul));
    return out;
  }
  /* Единая цена постройки: costOf (каталог с класс-скидкой) минус скидка узла 2 теха (−10%).
     Один источник для показа и списания; refund при сносе остаётся на каталоге ITEMS. */
  function buildCost(type, cx, cy) {
    const c = costOf(type);                       // свежий объект — каталог не мутируется
    const it = ITEMS[type];
    // скидка узла 2 теха — только постройкам: use-предметы (аптечка, броня, питомцы) по каталогу
    const isStruct = !(it && it.use);
    if (state.skills.tech >= 2 && isStruct) for (const k in c) c[k] = Math.max(1, Math.round(c[k] * 0.9));
    /* Э4: работа «Стройка» — спасённый помогает: постройка в радиусе 5 клеток дешевле на 20%
       (суммарно с техом ≤ 35%: 0.9 × 0.8 = 0.72) */
    if (isStruct && cx !== undefined && state.npcs.some(n => n.job === 'build' &&
        Math.abs(n.x - (cx + 0.5) * TILE) < 5 * TILE && Math.abs(n.y - (cy + 0.5) * TILE) < 5 * TILE)) {
      for (const k in c) c[k] = Math.max(1, Math.round(c[k] * 0.8));
    }
    return c;
  }
  function hpOf(type) {
    const it = ITEMS[type];
    let mul = 1;
    if (state.cls === 'builder' && it.cat === 'walls') mul = 1.25;
    return Math.round(it.hp * mul);
  }
  function hasStation(type) {
    const req = ITEMS[type].req;
    if (!req) return true;
    for (const s of state.structs) if (s.type === req) return true;
    /* р1.26: в хижине есть свой верстак — станок верстака не нужен */
    if (req === 'bench' && state.campaign && state.campaign.hut && state.campaign.act1) return true;
    return false;
  }
  /* чего именно не хватает: список вида «🔋 Электроника 6/8» */
  function missingOf(type) {
    const cost = buildCost(type);
    const miss = [];
    for (const k in cost) {
      const have = Math.floor(k === 'gold' ? state.gold : (state.inv[k] || 0));
      if (have < cost[k]) miss.push(RES[k].i + ' ' + RES[k].n + ' ' + have + '/' + cost[k]);
    }
    return miss;
  }
  function costLine(type, cx, cy) {
    const cost = buildCost(type, cx, cy);
    return Object.keys(cost).map(k => RES[k].i + ' ' + cost[k]).join('  ');
  }
  function dmgMul() {
    let m = 1 + (state.level - 1) * 0.05;
    if (state.cls === 'hunter') m *= 1.3;
    if (state.skills.combat >= 1) m *= 1.08;   // R2: узел 1 боевой
    return m;
  }
  /* ===== Эффекты эквипа (R1) ===== */
  function meleeDmg() { const w = state.equip.weapon; return (w && w.slot === 'melee' ? w.stats.dmg : MELEE_DMG) * strMul(); }
  function shotDmg() { const w = state.equip.weapon; return w && (w.slot === 'pistol' || w.slot === 'rifle') ? w.stats.dmg : SHOT_DMG; }
  function armorReduce() {
    let r = 0;
    if (state.armor) r = Math.max(r, state.armor.reduce);           // крафтовая броня (фолбэк)
    if (state.equip.armor) r = Math.max(r, state.equip.armor.stats.reduce || 0);
    if (state.skills.survival >= 3) r += 0.05;   // R2: узел 3 выживания
    return Math.min(0.6, r);
  }
  function xpMul() {
    const t = state.equip.trinket;
    if (!t) return 1;
    if (t.perk === 'lazar') return 1 + TRINKET_PERKS.lazar.v;   // R3: Медальон Лазаря
    if (t.perk === 'xp') return 1 + TRINKET_PERKS.xp.v;
    return 1;
  }
  function speedMul() { return state.equip.trinket && state.equip.trinket.perk === 'speed' ? 1 + TRINKET_PERKS.speed.v : 1; }
  function gatherBonus() { return state.equip.trinket && state.equip.trinket.perk === 'gather' ? TRINKET_PERKS.gather.v : 0; }
  function pickupRadius() { return 62 * (state.equip.trinket && state.equip.trinket.perk === 'pickup' ? 1 + TRINKET_PERKS.pickup.v : 1); }
  function powerMul() { return state.cls === 'engineer' ? 1.5 : 1; }
  function capMul() { return state.cls === 'engineer' ? 1.5 : 1; }
  function xpNeeded() { return 40 + (state.level - 1) * 25; }
  function addXp(n) {
    state.xp += Math.round(n * xpMul());
    let guard = 0;
    while (state.xp >= xpNeeded() && state.level < MAX_LEVEL && guard++ < 50) {
      state.xp -= xpNeeded();
      state.level++;
      player.maxHp += 8;
      state.sp++;   // R2: очко навыка за уровень
      state.tp++;   // этап1: очко характеристики за уровень
      player.hp = Math.min(player.maxHp, player.hp + 20);
      toast('⭐ Уровень ' + state.level + '! +8 ❤ к максимуму', 2400);
      sfx.pick();
    }
  }
  /* ==================== СЮЖЕТ: ЗАПИСКИ ВЫЖИВШИХ ==================== */
  function noteDef(id) {
    for (const d of STORY.notes) if (d.id === id) return d;
    return null;
  }
  function chapterOf(id) {
    for (const c of STORY.chapters) if (c.id === id) return c;
    return null;
  }
  /* ищем свободную клетку рядом с якорем, чтобы записка не спряталась под забором */
  function noteFreeCell(cx, cy) {
    for (let r = 0; r <= 10; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = cx + dx, y = cy + dy;
          if (x < 2 || y < 2 || x >= WORLD_W - 2 || y >= WORLD_H - 2) continue;
          if (structAt(x, y) || pileAt(x, y)) continue;
          let blocked = false;
          for (const rk of state.rocks) if (rk.x === x && rk.y === y) { blocked = true; break; }
          if (blocked) continue;
          return { x, y };
        }
      }
    }
    return { x: clamp(cx, 2, WORLD_W - 3), y: clamp(cy, 2, WORLD_H - 3) };
  }
  /* На карте лежат ровно те записки, что уже «по сюжету» появились и ещё не найдены.
     Позиция детерминирована: тот же сид — та же карта, та же записка на том же месте. */
  function syncNotes() {
    /* р1.11: слой «Записки выживших» — целиком за Акт 1 (решение юзера): без флага записок
       нет вообще, включая сейвы со старыми находками — мир чистый до квестов Акта 1 */
    if (prologueActive() || !state.campaign.act1) { state.notes = []; return; }
    const want = [];
    for (const d of STORY.notes) {
      if (d.day > state.day) continue;
      if (d.after && !state.met) continue;
      if (state.found[d.id]) continue;
      want.push(d);
    }
    state.notes = state.notes.filter(n => want.some(d => d.id === n.id));
    for (const d of want) {
      if (state.notes.some(n => n.id === d.id)) continue;
      const cell = noteFreeCell(d.x, d.y);
      state.notes.push({
        id: d.id, cx: cell.x, cy: cell.y,
        x: (cell.x + 0.5) * TILE, y: (cell.y + 0.5) * TILE
      });
    }
  }
  function noteAtCell(cx, cy) {
    for (const n of state.notes) if (n.cx === cx && n.cy === cy) return n;
    return null;
  }

  /* точка встречи с выжившими: seeded-подбор поля вдали от базы */
  function pickMeetCell() {
    const r = mulberry32((state.seed ^ 0x4D4554) >>> 0);
    for (let i = 0; i < 4000; i++) {
      const cx = 4 + Math.floor(r() * (WORLD_W - 8));
      const cy = 4 + Math.floor(r() * (WORLD_H - 8));
      if (regionAt(cx, cy) !== 'fields') continue;
      if (isSolidCell(cx, cy) || pileAt(cx, cy) || noteAtCell(cx, cy)) continue;
      const dx = cx - CX, dy = cy - CY;
      if (dx * dx + dy * dy < 18 * 18) continue;
      return { cx, cy };
    }
    return { cx: Math.max(2, CX - 26), cy: Math.min(WORLD_H - 3, CY + 26) };
  }
  function nearestNote(wx, wy, maxD) {
    let best = null, bd = maxD * maxD;
    for (const n of state.notes) {
      const dx = n.x - wx, dy = n.y - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = n; }
    }
    return best;
  }
  function nearestLoot(wx, wy, maxD) {
    let best = null, bd = maxD * maxD;
    for (const l of state.loot) {
      const dx = l.x - wx, dy = l.y - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = l; }
    }
    return best;
  }
  function pickLoot(l) {
    if (state.bag.length >= bagCap()) { toast('Сумка полна (' + bagCap() + ') — надень или выброси'); return; }
    state.loot = state.loot.filter(x => x !== l);
    state.bag.push(l.def);
    toast('✦ Найдено: ' + l.def.name, 2600);
    sfx.pick(); updateHUD();
  }
  /* Надеть предмет из сумки в слот (R1): прежний предмет возвращается в сумку,
     hp-бонус брони увеличивает только maxHp (ёмкость), текущее hp лишь клампится вниз —
     хил при надевании запрещён (анти-эксплойт). */
  function equipItem(def) {
    if (!def || !state.bag.some(x => x.id === def.id)) return;
    /* оружейные слоты лута (melee/pistol/rifle) живут в одном гнезде equip.weapon */
    const eqSlot = (def.slot === 'melee' || def.slot === 'pistol' || def.slot === 'rifle') ? 'weapon' : def.slot;
    const cur = state.equip[eqSlot];
    if (cur && eqSlot === 'armor') {          // F1: старый hp-бонус уходит до добавления нового
      const old = cur.stats.hp || 0;
      player.maxHp = Math.max(100, player.maxHp - old);
      player.hp = Math.min(player.hp, player.maxHp);
    }
    state.equip[eqSlot] = def;
    state.bag = state.bag.filter(x => x.id !== def.id);
    if (cur) state.bag.push(cur);
    if (eqSlot === 'armor') {
      const bonus = def.stats.hp || 0;
      player.maxHp += bonus;
      player.hp = Math.min(player.hp, player.maxHp);   // лечение — только еда/аптечки (анти-эксплойт)
    }
    sfx.build(); updateHUD();
  }
  /* Снять предмет из слота: hp-бонус откатывается симметрично,
     maxHp не опускается ниже базовых 100 (уровни добавляют сверху).
     F2: при полной сумке снятие запрещено — предмет остаётся надетым (как pickLoot). */
  function takeOff(slot) {
    const cur = state.equip[slot];
    if (!cur) return;
    if (state.bag.length >= bagCap()) { toast('Сумка полна (' + bagCap() + ') — не снять'); return; }
    if (slot === 'armor') {
      const bonus = cur.stats.hp || 0;
      player.maxHp = Math.max(100, player.maxHp - bonus);
      player.hp = Math.min(player.hp, player.maxHp);
    }
    state.equip[slot] = null;
    state.bag.push(cur);
    sfx.pick(); updateHUD();
  }
  function foundCount() {
    let n = 0;
    for (const id in state.found) if (state.found[id]) n++;
    return n;
  }
  function storyTotal() {
    if (!state.campaign.act1) return 0;   // р1.11: слой записок — за Акт 1
    return STORY.notes.filter(d => !d.after || state.met).length;
  }
  function isUnlocked(d) { return d.epilogue ? !!state.met : state.day >= d.day; }
  /* открыт ли хоть один «читательный» экран — мир на это время стоит */
  function readingOpen() {
    return !!((dom.letterOverlay && !dom.letterOverlay.classList.contains('hidden')) ||
              (dom.journalOverlay && !dom.journalOverlay.classList.contains('hidden')) ||
              (dom.finaleOverlay && !dom.finaleOverlay.classList.contains('hidden')) ||
              (dom.charOverlay && !dom.charOverlay.classList.contains('hidden')) ||
              (dom.tradeOverlay && !dom.tradeOverlay.classList.contains('hidden')) ||
              (dom.skillOverlay && !dom.skillOverlay.classList.contains('hidden')) ||
              (dom.medOverlay && !dom.medOverlay.classList.contains('hidden')) ||
              (dom.proOverlay && !dom.proOverlay.classList.contains('hidden')));
  }

  /* эпилог: встреча у костра — мир продолжается как sandbox */
  function showEpilogue() {
    state.met = true;
    if (dom.finaleText) dom.finaleText.textContent =
      'Костёр увидели с дороги. Из темноты вышли двое — подняли руки, не стволы. Внутри палатки были люди. Настоящие.\n\n' +
      '— Ты дошёл, — сказал старший. — Протокол из лаборатории 4 у нас. Врач повторил результат дважды: заражённые первой и второй стадии выходят чистыми. Вакцина работает.\n\n' +
      'Он вколол первую дозу прямо там, у огня. Утром ты впервые за много дней уснул, не пересчитывая патроны.';
    if (dom.finaleDay) dom.finaleDay.textContent = 'День ' + state.day;
    if (dom.finaleStats) dom.finaleStats.innerHTML =
      '<span>☀ Дней: ' + state.day + '</span>' +
      '<span>📜 Записки: ' + foundCount() + '/' + storyTotal() + '</span>' +
      '<span>🔨 Постройки: ' + state.structs.length + '</span>' +
      '<span>☠ Зомби: ' + state.kills + '</span>';
    if (dom.finaleOverlay) dom.finaleOverlay.classList.remove('hidden');
    state.paused = true;   // эпилог читают в тишине: мир ждёт
    toast('🏕 Вы встретили выживших. Мир продолжается.', 3800);
    syncNotes(); renderJournal(); updateHUD();
  }
  function closeFinale() {
    if (dom.finaleOverlay) dom.finaleOverlay.classList.add('hidden');
    state.paused = readingOpen();
  }

  /* показать письмо на бумаге */
  function showLetter(d) {
    if (!dom.letterOverlay) return;
    const ch = chapterOf(d.chapter);
    dom.letterChapter.textContent = ch ? ch.title : '';
    dom.letterDate.textContent = d.date || '';
    dom.letterTitle.textContent = d.title || '';
    dom.letterText.textContent = d.text || '';
    dom.letterAuthor.textContent = '— ' + (d.author || 'неизвестный');
    dom.letterPlace.textContent = d.place || '';
    if (dom.journalOverlay) dom.journalOverlay.classList.add('hidden');
    dom.letterOverlay.classList.remove('hidden');
    state.paused = true;   // письмо читают в тишине: мир ждёт
  }
  function closeLetter() {
    if (dom.letterOverlay) dom.letterOverlay.classList.add('hidden');
    state.paused = readingOpen();
  }
  /* подобрали записку: читаем, получаем XP, записка убирается с карты навсегда */
  function openNote(n) {
    const d = noteDef(n.id);
    if (!d) return;
    state.found[d.id] = true;
    state.notes = state.notes.filter(x => x.id !== d.id);
    addXp(d.xp || 20);
    showLetter(d);
    renderJournal();
    updateHUD();
    sfx.pick();
    toast('✉ Найдена записка: «' + d.title + '»  +' + (d.xp || 20) + ' XP', 2800);
  }
  /* журнал: собранные письма и намёки, где искать ненайденные */
  function renderJournal() {
    if (!dom.journalList) return;
    dom.journalList.innerHTML = '';
    for (const ch of STORY.chapters) {
      const box = document.createElement('div');
      const notes = STORY.notes.filter(d => d.chapter === ch.id);
      const foundN = notes.filter(d => state.found[d.id]).length;
      const open = isUnlocked(ch);
      box.className = 'jn-chapter' + (open ? '' : ' locked');
      const head = document.createElement('div');
      head.className = 'jn-chtitle';
      head.innerHTML = '<b>' + (open ? 'Глава ' + ch.id + '. ' + ch.title : 'Глава ' + ch.id + '. ???') +
        '</b><span>' + foundN + ' / ' + notes.length + '</span>';
      box.appendChild(head);
      if (open) {
        const sub = document.createElement('div');
        sub.className = 'jn-sub';
        sub.textContent = ch.sub || '';
        box.appendChild(sub);
        for (const d of notes) {
          if (state.found[d.id]) {
            const b = document.createElement('button');
            b.className = 'jn-item found';
            b.innerHTML = '<div class="jt">✉ ' + d.title + '</div>' +
              '<div class="jm">' + d.author + ' · ' + d.date + '</div>';
            b.onclick = () => showLetter(d);
            box.appendChild(b);
          } else {
            const m = document.createElement('div');
            m.className = 'jn-miss';
            const reg = REGIONS[d.region] ? REGIONS[d.region].n : 'мире';
            m.innerHTML = '🔒 <b>Не найдена</b> — ищи в: ' + reg;
            box.appendChild(m);
          }
        }
      } else {
        const m = document.createElement('div');
        m.className = 'jn-miss';
        m.textContent = ch.epilogue ? '🔒 Откроется после встречи с выжившими' : '🔒 Глава откроется на ' + ch.day + '-й день';
        box.appendChild(m);
      }
      dom.journalList.appendChild(box);
    }
    if (dom.journalStat) dom.journalStat.textContent = 'Найдено ' + foundCount() + ' из ' + storyTotal() +
      ' · 🏥 Спасено: ' + (state.npcs.filter(n => n.saved).length + state.campSaved.length) +
      ' (в лагере: ' + state.campSaved.length + ')' +
      ' · ⛺ Лагерь: ' + repCamp() + '/100 (' + repName() + ')';   // Э4: счётчик спасений; Э5: репутация
  }
  function openJournal() {
    renderJournal();
    if (dom.menuOverlay) dom.menuOverlay.classList.add('hidden');
    if (dom.letterOverlay) dom.letterOverlay.classList.add('hidden');
    if (dom.journalOverlay) dom.journalOverlay.classList.remove('hidden');
    state.paused = true;
  }
  function closeJournal() {
    if (dom.journalOverlay) dom.journalOverlay.classList.add('hidden');
    state.paused = readingOpen();
  }

  /* ==================== ПЕРСОНАЖ (R1) ==================== */
  /* короткая строка статов предмета для слота/сумки */
  function statHint(def) {
    if (def.slot === 'melee' || def.slot === 'pistol' || def.slot === 'rifle')
      return '⚔ ' + (def.stats.dmg || 0) + ' · ×' + (def.stats.rate || 1);
    if (def.slot === 'armor')
      return '🛡 −' + Math.round((def.stats.reduce || 0) * 100) + '% · +' + (def.stats.hp || 0) + ' hp';
    if (def.slot === 'trinket') {
      const p = TRINKET_PERKS[def.perk];
      return p ? p.n : '';
    }
    return '';
  }
  /* ==================== ПРОДАЖА ЛУТА (R3) ====================
     Цена по редкости 12/28/65/160; оружие (melee/pistol/rifle) — ×1.5.
     Продажа доступна всегда: торговцы «скупают по радио» (осознанный трейд-офф UX). */
  const SELL_PRICE = [12, 28, 65, 160, 400];   // этап1/4: 5 ступеней
  function sellPrice(def) {
    const base = SELL_PRICE[clamp(def.rarity || 0, 0, 4)];
    const isWeapon = def.slot === 'melee' || def.slot === 'pistol' || def.slot === 'rifle';
    return Math.round(base * (isWeapon ? 1.5 : 1));
  }
  function sellItem(def) {
    const i = state.bag.indexOf(def);
    if (i < 0) return false;
    const price = sellPrice(def);
    /* Э5: редкий лут — премия к золоту (спека §4.1): редкость 3 → +5, 4 → +15 */
    const bonus = (def.rarity || 0) >= 4 ? 15 : (def.rarity || 0) === 3 ? 5 : 0;
    state.bag.splice(i, 1);
    state.gold += price + bonus;
    toast('💰 Продано: ' + def.name + ' (+' + price + ' 🪙' + (bonus ? ' · +' + bonus + ' 🪙 за редкость' : '') + ')', 2400);
    sfx.pick();
    renderChar();
    updateHUD();
    return true;
  }
  function renderChar() {
    if (!dom.charStats) return;
    dom.charStats.innerHTML =
      '❤ ' + Math.ceil(player.hp) + '/' + Math.ceil(player.maxHp) + ' · ⭐ ур. ' + state.level +
      '<br>Урон: ближний ' + meleeDmg() + ' · дальний ' + shotDmg() +
      ' · Броня: −' + Math.round(armorReduce() * 100) + '%' +
      ' · Опыт: ×' + xpMul().toFixed(2) + ' · Скорость: ×' + speedMul().toFixed(2);
    /* три гнезда экипировки; броню/талисман можно снять (оружие — только заменой) */
    dom.charSlots.innerHTML = '';
    const slots = [['weapon', 'Оружие'], ['armor', 'Броня'], ['trinket', 'Талисман']];
    for (const [key, label] of slots) {
      const d = document.createElement('div');
      d.className = 'eq-slot';
      const it = state.equip[key];
      d.innerHTML = '<b>' + label + '</b>' + (it
        ? '<span style="color:' + it.col + '">' + it.name + '</span><br><span class="tiny">' + statHint(it) + '</span>'
        : '<span class="tiny">— пусто —</span>');
      if (it && key !== 'weapon') {
        const b = document.createElement('button');
        b.textContent = 'Снять';
        b.onclick = () => { takeOff(key); renderChar(); };
        d.appendChild(b);
      }
      dom.charSlots.appendChild(d);
    }
    /* сумка: клик по предмету — надеть (проверки ёмкости внутри equipItem/takeOff); 💰 — продать (R3) */
    dom.charBag.innerHTML = '';
    /* этап2/р1.3: реликвии и предметы пролога — в окне Инвентаря, не чипами сбоку */
    const prC = state.campaign && state.campaign.prologue;
    if (prC) {
      const rel = [['radio', '📻 Радио'], ['phone', '📱 Телефон'], ['pass', '🪪 Пропуск «Вектор-4»'], ['case', '🧰 Служебный кейс']];
      const got = rel.filter(([k]) => prC.found[k]);
      if (got.length || (prC.it.bandage || 0) > 0 || (prC.it.medkit || 0) > 0) {
        const sec = document.createElement('div');
        sec.className = 'pro-inv';
        sec.innerHTML = '<div class="tiny" style="text-align:left">🎒 При себе (реликвии не продаются):</div>';
        for (const [k, nm] of got) {
          const row = document.createElement('div');
          row.className = 'bag-item';
          const extra = (k === 'case' && (prC.it.vaccine || 0) > 0) ? ' <span class="tiny">💉 внутри — вакцина «Вектор-4»</span>' : '';
          row.innerHTML = '<div class="bag-equip">' + nm + extra + '</div>';
          sec.appendChild(row);
        }
        if ((prC.it.bandage || 0) > 0) {
          const row = document.createElement('div');
          row.className = 'bag-item';
          const b = document.createElement('button');
          b.className = 'bag-equip';
          b.innerHTML = '🩹 Бинт ×' + prC.it.bandage + '<br><span class="tiny">' + (prC.bleed ? 'тап — забинтоваться' : 'кровотечение остановлено') + '</span>';
          b.onclick = () => { useBandage(); renderChar(); };
          row.appendChild(b);
          sec.appendChild(row);
        }
        if ((prC.it.medkit || 0) > 0) {
          const row = document.createElement('div');
          row.className = 'bag-item';
          row.innerHTML = '<div class="bag-equip">🧰 Аптечка ×' + prC.it.medkit + '<br><span class="tiny">пригодится раненому</span></div>';
          sec.appendChild(row);
        }
        dom.charBag.appendChild(sec);
      }
    }
    for (const def of state.bag) {
      const row = document.createElement('div');
      row.className = 'bag-item';
      const b = document.createElement('button');
      b.className = 'bag-equip';
      b.innerHTML = '<span style="color:' + def.col + '">' + def.name + '</span>' +
        '<br><span class="tiny">' + statHint(def) + '</span>';
      b.onclick = () => { equipItem(def); renderChar(); };
      row.appendChild(b);
      const sell = document.createElement('button');
      sell.className = 'bag-sell';
      sell.innerHTML = '💰 ' + sellPrice(def);
      sell.title = 'Продать за ' + sellPrice(def) + ' монет';
      sell.onclick = () => { sellItem(def); };
      row.appendChild(sell);
      dom.charBag.appendChild(row);
    }
    if (dom.charBagN) dom.charBagN.textContent = state.bag.length;
    if (dom.charBagCap) dom.charBagCap.textContent = bagCap();   // этап1/4: Логист расширяет сумку
  }
  function openChar() {
    renderChar();
    if (dom.journalOverlay) dom.journalOverlay.classList.add('hidden');
    if (dom.letterOverlay) dom.letterOverlay.classList.add('hidden');
    if (dom.charOverlay) dom.charOverlay.classList.remove('hidden');
    state.paused = true;   // инвентарь смотрят в тишине: мир ждёт
  }
  function closeChar() {
    if (dom.charOverlay) dom.charOverlay.classList.add('hidden');
    state.paused = readingOpen();
  }
  /* ==================== МЕДПУНКТ (Э4) ==================== */
  /* Отдельное здание: крафт препаратов + койки пациентов (заполнение — задача 4) */
  const MED_CRAFT = {
    antibiotic: { n: '💊 Антибиотик', cost: { chem: 2 }, txt: '⚗️ 2' },
    serum:      { n: '💠 Сыворотка «Лазарь»', cost: { antibiotic: 2, chem: 1 }, txt: '💊 2 + ⚗️ 1' },
    /* р1.47: аптечка — ключ к спасению стадии 1; крафт там же, где игрок спасает */
    medkit:     { n: '🩹 Аптечка', cost: { cloth: 2, chem: 1 }, txt: '🧵 2 + ⚗️ 1' }
  };
  function renderMedpost() {
    for (const [btnId, id] of [['btnCraftAntib', 'antibiotic'], ['btnCraftSerum', 'serum'], ['btnCraftMedkit', 'medkit']]) {
      const b = dom[btnId];
      if (!b) continue;
      const ok = canAfford(MED_CRAFT[id].cost);
      b.innerHTML = MED_CRAFT[id].n + ' — ' + MED_CRAFT[id].txt;
      b.disabled = !ok;
      b.classList.toggle('ghost', !ok);
    }
    if (dom.medBeds) {
      const beds = ITEMS.medpost.beds || 2;
      let h = '';
      for (let i = 0; i < beds; i++) h += '<div class="bed">' + (state.patients[i] ? renderPatientCard(state.patients[i]) : '— койка свободна —') + '</div>';
      dom.medBeds.innerHTML = h;
      /* Э4-ревью: кнопки карточек — живые (сыворотка / повторный выбор судьбы) */
      if (dom.medBeds.querySelectorAll) {
        const btns = dom.medBeds.querySelectorAll('[data-give], [data-choice]');
        for (const b of btns) {
          const pid = b.getAttribute('data-give') || b.getAttribute('data-choice');
          const pat = state.patients.find(x => x.id === pid);
          if (!pat) continue;
          b.onclick = () => { b.hasAttribute('data-give') ? giveSerum(pat) : offerChoice(pat); };
        }
      }
    }
  }
  /* карточка пациента: прогресс 2 дней, заморозка, сыворотка; кнопки — через data-атрибуты (бинд в renderMedpost) */
  function renderPatientCard(p) {
    const elapsed = state.day - p.day0 - (p.frozen || 0);
    const pct = Math.max(0, Math.min(100, Math.round(elapsed / 2 * 100)));
    let h = '<b>' + (p.name || 'Пациент') + '</b>' + (p.frozen ? ' <span class="tiny">❄ без антибиотиков</span>' : '') +
      '<div class="tiny">🟢 Лечение: ' + pct + '%' + (p.done ? ' · готов к выписке' : '') + '</div>' +
      '<div style="height:6px;background:#3a3a3a;margin:2px 0"><i style="display:block;height:6px;width:' + pct + '%;background:#7ec96a"></i></div>';
    if ((state.inv.serum || 0) > 0 && !p.done) h += '<button class="cta" data-give="' + p.id + '">💠 Дать сыворотку</button>';
    if (p.done) h += '<button class="cta" data-choice="' + p.id + '">📋 Выписать (выбор судьбы)</button>';
    return h;
  }
  function medCraft(id) {
    const c = MED_CRAFT[id];
    if (!c) return;
    if (!canAfford(c.cost)) { toast('Не хватает: ' + missingText(c.cost)); return; }
    pay(c.cost);
    state.inv[id] = (state.inv[id] || 0) + 1;
    toast(id === 'antibiotic' ? '💊 Антибиотик готов' : '💠 Сыворотка «Лазарь» готова', 2600);
    sfx.pick();
    buildInv(); updateHUD(); renderMedpost();
  }
  function missingText(cost) {
    const miss = [];
    for (const k in cost) {
      const have = k === 'gold' ? state.gold : (state.inv[k] || 0);
      if (have < cost[k]) {
        const label = RES[k] ? RES[k].i + ' ' + RES[k].n : (ITEMS[k] ? '💊 ' + ITEMS[k].n : k);
        miss.push(label + ' ' + have + '/' + cost[k]);
      }
    }
    return miss.join(', ');
  }
  function openMedpost() {
    renderMedpost();
    dom.medOverlay.classList.remove('hidden');
    state.paused = true;
  }
  function closeMedpost() {
    dom.medOverlay.classList.add('hidden');
    state.paused = readingOpen();
  }
  /* Э4: лечение — сутки за сутки; антибиотик ×1 в сутки, иначе заморозка; заморозка >2 дней — смерть */
  const WILD_THANKS = [
    'Спасибо, что спас меня… я думал, стану одним из них',
    'Ты не бросил меня. Этого я не забуду',
    'Думал, всё — а ты пришёл',
    'Теперь снова есть зачем просыпаться',
    'Говорят, ты тот, кто водит людей через лес. Теперь верю',
    'Верну долг делом — руки у меня не для кармана',
    'Скажи, где помочь, — и я там',
    'Стану кем захочешь, только не тем, кем был'
  ];
  function patientProgress(p) { return (state.day - p.day0 - (p.frozen || 0)) / 2; }
  function patientDayTick() {
    for (let i = state.patients.length - 1; i >= 0; i--) {
      const p = state.patients[i];
      if (p.done) continue;
      if ((state.inv.antibiotic || 0) > 0) {
        state.inv.antibiotic--;
        p.frozen = 0;
      } else {
        p.frozen = (p.frozen || 0) + 1;
        if (p.frozen > 2) {
          state.patients.splice(i, 1);
          state.campaign.stability = Math.max(0, (state.campaign.stability || 50) - 5);
          toast('☠ ' + p.name + ' не дождался лекарств… «Стал одним из них»', 3600);
          continue;
        }
        toast('❄ ' + p.name + ': медикаменты кончились — лечение стоит', 3000);
      }
      if (patientProgress(p) >= 1) { p.done = true; offerChoice(p); }   // elapsed/2 → 1 = два дня лечения
    }
    buildInv(); updateHUD(); renderMedpost();
  }
  /* финал лечения: отправить в лагерь (котельная) или оставить себе (ветка — задача 6) */
  const NPC_JOB_LBL = { gather: '🪵 Сбор', build: '🔨 Стройка', craft: '⚙ Производство', guard: '🛡 Охрана', rest: '🛌 Отдых' };
  function npcCap() {
    const cha = (state.traits && state.traits.CHA) || 1;
    return 2 + (cha >= 3 ? 1 : 0) + (cha >= 5 ? 1 : 0);   // ёмкость отряда
  }
  function npcBusy() {
    return state.npcs.filter(n => n.id !== 'krosh').length;   // Э4-ревью: Крош — временный NPC до первого диалога, слот не занимает
  }
  function offerStay(p) {
    if (npcBusy() >= npcCap()) {
      toast('🛖 Людям нужен кров — свободных мест: ' + Math.max(0, npcCap() - npcBusy()), 3400);
      return;
    }
    state.patients = state.patients.filter(x => x !== p);
    const spot = npcIdleSpot();
    state.npcs.push({ id: 'surv' + state.wildN, name: p.name, hp: 100, maxHp: 100, job: null,
      x: spot.x, y: spot.y, workT: 0, target: null, saved: true });
    state.campaign.stability = (state.campaign.stability || 50) + 10;
    toast('🤝 ' + p.name + ': «' + WILD_THANKS[p.ph % WILD_THANKS.length] + '»', 4200);
    renderNpcs(); updateHUD();
  }
  /* ==================== Э5: РЕПУТАЦИЯ ЛАГЕРЯ ====================
     0..100, не убывает. Пороги дают бонусы; объект state.rep — чтобы Акт 2
     добавил поселения (промзона, котельная) без миграции сейва. */
  const REP_TIERS = [[100, 'Лагерь — семья'], [75, 'Кровный друг'], [50, 'Надёжный партнёр'], [25, 'Свой человек'], [0, 'Незнакомец']];
  function repCamp() { return (state.rep && state.rep.camp) || 0; }
  function repTier() { for (const [t] of REP_TIERS) if (repCamp() >= t) return t; return 0; }
  function repName() { for (const [t, n] of REP_TIERS) if (repCamp() >= t) return n; return 'Незнакомец'; }
  function repAdd(n) {
    const before = repTier();
    state.rep.camp = clamp(repCamp() + Math.max(0, n), 0, 100);
    const now = repTier();
    if (now > before) {
      if (!state.campaign.repTiers) state.campaign.repTiers = {};
      for (const [t, name] of REP_TIERS) {
        if (t > before && t <= now && !state.campaign.repTiers[t]) {
          state.campaign.repTiers[t] = true;
          toast('🏕 Лагерь: ' + name + ' (' + t + '/100)', 3200);
        }
      }
    }
    return state.rep.camp;
  }
  /* Э5: передача излишков — 3 партии в день, +15 🪙 и +5 реп (перк «Дипломат» +25%) */
  const DELIVER_RES = ['wood', 'scrap', 'food', 'elec'];
  const DELIVER_MAX = 3;
  function deliverLeft() {
    const d = state.campDeliver || { day: state.day, n: 0 };
    return d.day === state.day ? Math.max(0, DELIVER_MAX - d.n) : DELIVER_MAX;
  }
  function deliverRes(id) {
    if (DELIVER_RES.indexOf(id) < 0) return false;
    if (deliverLeft() <= 0) { toast('🏕 Лагерь принял дневную норму — приходи завтра', 2600); return false; }
    if ((state.inv[id] || 0) < 10) { toast('Нужно 10 ' + RES[id].n + ' для передачи', 2400); return false; }
    const sameDay = state.campDeliver && state.campDeliver.day === state.day;
    state.campDeliver = { day: state.day, n: (sameDay ? state.campDeliver.n : 0) + 1 };
    state.inv[id] -= 10;
    state.gold += 15;
    const gain = perkOwned('diplomat') ? 6 : 5;
    repAdd(gain);
    toast('🏕 Передано: ' + RES[id].i + ' ×10 · +15 🪙 · +' + gain + ' репутации', 2800);
    sfx.pick(); buildInv(); updateHUD();
    return true;
  }
  /* Э4: отправленные в котельную — живые люди у лагеря; посылка через 1–2 дня (seeded) */
  const CAMP_SALT = 0x6C073A;
  function campSavedPos(i) {
    const tr = traders()[0];
    if (!tr) return null;
    const a = i * 2.4 + 0.7;
    return { x: (tr.cx + 0.5) * TILE + Math.cos(a) * 34, y: (tr.cy + 0.5) * TILE + Math.sin(a) * 34 };
  }
  function offerCamp(p) {
    state.patients = state.patients.filter(x => x !== p);
    const i = state.campSaved.length;
    const r = mulberry32((state.seed ^ (CAMP_SALT + i * 131)) >>> 0);
    const gDays0 = 1 + ((r() * 2) | 0);
    const gDays = repCamp() >= 75 ? 1 : gDays0;   // Э5: «Кровный друг» — посылка через 1 день
    state.campSaved.push({ id: 'camp' + state.wildN + '_' + i, name: p.name, ph: p.ph,
      giftDay: state.day + gDays, giftDone: false, giftFood: 3 + ((r() * 3) | 0), giftGold: 8 + ((r() * 8) | 0) });
    state.campaign.stability = (state.campaign.stability || 50) + 5;
    toast('🚶 ' + p.name + ' уходит в промзону, к котельной. Лагерю люди — на вес золота', 4200);
  }
  function campSavedTick() {
    if (!state.campSaved.length) return;
    const tr = traders()[0];
    if (!tr) return;
    if (dist(player.x, player.y, (tr.cx + 0.5) * TILE, (tr.cy + 0.5) * TILE) > 2.5 * TILE) return;
    for (const c of state.campSaved) {
      if (c.giftDone || state.day < c.giftDay) continue;
      c.giftDone = true;
      state.inv.food = (state.inv.food || 0) + c.giftFood;
      state.gold += c.giftGold;
      repAdd(2);   // Э5: посылка — вклад в репутацию
      toast('📦 Посылка от лагеря (' + c.name + '): 🍎 ' + c.giftFood + ' 🪙 ' + c.giftGold + ' · +2 реп', 4200);
      sfx.pick();
      buildInv(); updateHUD();
    }
  }
  function campDialog(c) {
    showDialog({
      chapter: 'Лагерь', title: '🧍 ' + c.name + ' — в лагерь',
      text: '«' + WILD_THANKS[c.ph % WILD_THANKS.length] + '»',
      choices: [{ label: 'Понятно' }]
    });
  }
  /* ==================== Э4: ЛАБОРАТОРИЯ ==================== */
  /* Наука: анализ вируса тикает сам (построена лаборатория, Акт 1);
     вакцина/ДНК-маркер — видны, заблокированы до Акта 3. INT и перк «Лаборант» ускоряют. */
  function virusDuration() {
    const INT = (state.traits && state.traits.INT) || 1;
    return CYCLE / (1 + INT * 0.25) * (perkOwned('laborant') ? 0.75 : 1);
  }
  function labTick(dt) {
    if (!state.structs.some(s => s.type === 'lab')) return;
    if (state.lab.virus < 1) state.lab.virus = Math.min(1, state.lab.virus + dt / virusDuration());
  }
  function renderLab() {
    if (!dom.labList) return;
    const lab = state.lab;
    const pct = Math.round(lab.virus * 100);
    let h = '<div class="tiny">🔬 Анализ вируса: ' + (lab.virus >= 1 ? '✅ завершён' : pct + '% (' + Math.ceil(virusDuration() / CYCLE * 100) / 100 + ' дн. при этом Интеллекте)') + '</div>' +
      '<div style="height:6px;background:#3a3a3a;margin:2px 0"><i style="display:block;height:6px;width:' + pct + '%;background:#7ee0d0"></i></div>' +
      '<button class="cta ghost poor" disabled>🧪 Разработка вакцины — ДНК-маркер ×1, ☢ 3, 🔩 5</button><div class="tiny">Нужен ДНК-маркер (появится в Акте 3)</div>' +
      '<button class="cta ghost poor" disabled>🧬 Анализ ДНК-маркера</button><div class="tiny">Маркера ещё нет — исследований образцов нет</div>';
    dom.labList.innerHTML = h;
  }
  function openLab() {
    renderLab();
    dom.labOverlay.classList.remove('hidden');
    state.paused = true;
  }
  function closeLab() {
    dom.labOverlay.classList.add('hidden');
    state.paused = readingOpen();
  }
  function offerChoice(p) {
    showDialog({
      chapter: 'Спасение', title: '🏥 ' + p.name + ' — здоров',
      text: '«' + WILD_THANKS[p.ph % WILD_THANKS.length] + '»',
      choices: [
        { label: '🚚 Отправить в лагерь (котельная)', need: () => traders().length > 0, needTxt: 'Найди лагерь — Крош покажет дорогу', act: () => offerCamp(p) },
        { label: '🤝 Оставить себе', need: () => npcBusy() < npcCap(), needTxt: 'Свободных мест нет (Лазарев занимает слот) — повысь ХАРИЗМУ (CHA 3 → +1 место)', act: () => offerStay(p) }
      ]
    });
  }
  function giveSerum(p) {
    if ((state.inv.serum || 0) < 1) { toast('💠 Нет сыворотки «Лазарь»'); return; }
    state.inv.serum--;
    p.done = true;
    p.frozen = 0;
    toast('💠 Сыворотка «Лазарь»: ' + p.name + ' выходит из кризиса', 3000);
    offerChoice(p);
    buildInv(); updateHUD(); renderMedpost();
  }
  function flashNoteChip() {
    if (!dom.noteChip) return;
    dom.noteChip.classList.remove('flash');
    void dom.noteChip.offsetWidth;
    dom.noteChip.classList.add('flash');
  }

  /* ==================== СТРОИТЕЛЬСТВО ==================== */
  function canAfford(cost) {
    for (const k in cost) {
      if (k === 'gold') { if (state.gold < cost[k]) return false; continue; }   // R3/Э4: монеты — не ресурс инвентаря
      if ((state.inv[k] || 0) < cost[k]) return false;
    }
    return true;
  }
  function pay(cost) {
    for (const k in cost) {
      if (k === 'gold') { state.gold -= cost[k]; continue; }
      state.inv[k] -= cost[k];
    }
  }
  function refund(cost, frac) {
    for (const k in cost) {
      if (k === 'gold') { state.gold += Math.floor(cost[k] * frac); continue; }   // Э4-ревью: 🪙 — в state.gold, не в мёртвый inv.gold
      state.inv[k] = (state.inv[k] || 0) + Math.floor(cost[k] * frac);
    }
  }

  function cellInRange(cx, cy) {
    const px = (cx + 0.5) * TILE, py = (cy + 0.5) * TILE;
    return dist(px, py, player.x, player.y) <= BUILD_RANGE;
  }
  function canPlace(type, cx, cy) {
    if (cx < 0 || cy < 0 || cx >= WORLD_W || cy >= WORLD_H) return false;
    if (structAt(cx, cy)) return false;
    if (Math.floor(player.x / TILE) === cx && Math.floor(player.y / TILE) === cy) return false;   // баг-хант: не замуровать себя
    for (const nn of state.npcs) if (Math.floor(nn.x / TILE) === cx && Math.floor(nn.y / TILE) === cy) return false;   // и спутника
    if (pileAt(cx, cy)) return false;
    if (noteAtCell(cx, cy)) return false;
    if (traderAtCell(cx, cy)) return false;   // R3: на месте торговца строить нельзя
    for (const r of state.rocks) if (r.x === cx && r.y === cy) return false;
    if (!cellInRange(cx, cy)) return false;
    /* ГФ16b (юзер): постройки не примыкают друг к другу — между любыми двумя всегда проход ≥1 клетка.
       Призрак краснеет сразу (canPlace — единая точка). Хижина 3×3 покрыта hut_part-клетками. */
    if (ITEMS[type] && ITEMS[type].solid) {
      const cells = type === 'medpost' ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]];
      for (const [dx, dy] of cells) {
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const s2 = structAt(cx + dx + ox, cy + dy + oy);
          if (s2 && ITEMS[s2.type] && ITEMS[s2.type].solid) return false;
        }
      }
    }
    if (!hasStation(type)) return false;
    return canAfford(buildCost(type));
  }
  function tryPlace(type, cx, cy) {
    /* Э4: лаборатория — двойное требование + INT */
    if (type === 'lab') {
      if (!state.structs.some(s => s.type === 'medpost')) { toast('🔧 Нужен Медпункт — ставить анализ некому'); return false; }
      if (((state.traits && state.traits.INT) || 1) < 3) { toast('🧠 Нужен Интеллект ≥ 3 — не разберёшься в аппаратуре'); return false; }
    }
    /* р1.44: медпункт — здание 2×2, проверяем все 4 клетки */
    if (type === 'medpost') {
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) {
        const nx = cx + dx, ny = cy + dy;
        let busy = nx >= WORLD_W || ny >= WORLD_H || structAt(nx, ny) || pileAt(nx, ny) ||
          noteAtCell(nx, ny) || state.rocks.some(r => r.x === nx && r.y === ny);
        if (!busy) {
          if (Math.floor(player.x / TILE) === nx && Math.floor(player.y / TILE) === ny) busy = true;
          for (const nn of state.npcs) if (!busy && Math.floor(nn.x / TILE) === nx && Math.floor(nn.y / TILE) === ny) busy = true;
        }
        if (busy) { toast('🏥 Нужны 2×2 свободные клетки — дом больше одной клетки'); return false; }
        if (!cellInRange(nx, ny)) { toast('🏥 Дальняя часть дома слишком далеко — подойди ближе'); return false; }
      }
      /* ГФ16b: правило прохода перенесено в canPlace (призрак краснеет сразу) */
    }
    /* Э5: торговый пост — нужна Харизма ≥ 2: с торговцами надо уметь договариваться */
    if (type === 'trade_post' && ((state.traits && state.traits.CHA) || 1) < 2) {
      toast('🗣 Нужна Харизма ≥ 2 — с торговцами надо уметь договариваться');
      return false;
    }
    if (!canPlace(type, cx, cy)) return false;
    const bc = buildCost(type, cx, cy);   // Э4: аура «Стройки» учитывает клетку; каталог не мутируется
    pay(bc);
    const s = addStruct(type, cx, cy, 1);
    s.hp = hpOf(type); s.maxHp = s.hp;
    /* р1.44: медпункт — 2×2: якорь + 3 блокиратора */
    if (type === 'medpost') {
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) {
        const p2 = addStruct('medpost_part', cx + dx, cy + dy, 1);
        p2.hp = hpOf('medpost_part'); p2.maxHp = p2.hp;
      }
    }
    if (type === 'radio_st') {
      state.radio = true;
      /* р1.11: точка встречи/костёр/эпилог — за Акт 1: рация работает, встречу не открывает */
      if (state.campaign.act1) { state.meet = pickMeetCell(); toast('📻 Рация ловит сигнал! На карте виден дым — к костру.', 4200); }
      else toast('📻 Рация ловит сигнал. Эфир разборчив… но это не голос выживших', 2600);
    }
    sfx.build();
    return true;
  }
  function lineCells(x0, y0, x1, y1) {
    const cells = [];
    let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy, x = x0, y = y0, guard = 0;
    while (guard++ < 400) {
      cells.push([x, y]);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
    return cells;
  }

  /* ==================== ОТРИСОВКА ==================== */
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    lightCanvas.width = canvas.width; lightCanvas.height = canvas.height;
    lctx = lightCanvas.getContext('2d');
    layoutMinimap();
  }

  function drawGround() {
    ctx.drawImage(ground, 0, 0);
  }

  /* ==================== ОТРИСОВКА МИРА (объёмная 2.5D) ==================== */
  /* стабильный ГПСЧ: текстура постройки одинакова каждый кадр */
  function seededRnd(seed) {
    let s = (seed * 7919) | 0;
    if (s <= 0) s = 7919;
    return function () {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  }

  const drawPool = [];
  const drawActive = [];
  function pushDraw(y, kind, ref, px, py) {
    const i = drawActive.length;
    let it = drawPool[i];
    if (!it) it = drawPool[i] = { y: 0, kind: 0, ref: null, px: 0, py: 0 };
    it.y = y; it.kind = kind; it.ref = ref; it.px = px; it.py = py;
    drawActive.push(it);
  }
  function byY(a, b) { return a.y - b.y; }

  /* Собираем объекты, попавшие в кадр, и сортируем по Y:
     игрок корректно перекрывается зомби, постройками и кронами деревьев. */
  function buildDrawList() {
    drawActive.length = 0;
    const m = 110;
    const x0 = cam.x - m, x1 = cam.x + W + m, y0 = cam.y - m, y1 = cam.y + H + m;
    for (const p of state.piles) {
      const px = (p.x + 0.5) * TILE, py = (p.y + 0.5) * TILE;
      if (px < x0 || px > x1 || py < y0 || py > y1) continue;
      pushDraw(py, 0, p, px, py);
    }
    for (const r of state.rocks) {
      const px = (r.x + 0.5) * TILE, py = (r.y + 0.5) * TILE;
      if (px < x0 || px > x1 || py < y0 || py > y1) continue;
      pushDraw(py, 1, r, px, py);
    }
    for (const s of state.structs) {
      /* р1.4: в кине-ролике остов ещё не «случился» — целая машина рисуется в drawPrologueWorld */
      if (s.type === 'car_wreck' && prologueActive() && state.campaign.prologue.scene === 0) continue;
      const px = s.x * TILE, py = s.y * TILE;
      if (px + TILE < x0 || px > x1 || py + TILE < y0 || py > y1) continue;
      pushDraw(py + TILE * 0.75, 2, s, px, py);
    }
    for (const z of state.zombies) {
      if (z.x < x0 || z.x > x1 || z.y < y0 || z.y > y1) continue;
      pushDraw(z.y, 3, z, z.x, z.y);
    }
    for (const n of state.notes) {
      if (n.x < x0 || n.x > x1 || n.y < y0 || n.y > y1) continue;
      pushDraw(n.y, 6, n, n.x, n.y);
    }
    for (const p of state.props) {
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      pushDraw(p.y, 7, p, p.x, p.y);
    }
    for (const n of state.npcs) {   // Этап 3: спутники — рисуются как люди
      if (n.x < x0 || n.x > x1 || n.y < y0 || n.y > y1) continue;
      pushDraw(n.y, 8, n, n.x, n.y);
    }
    for (const w of state.wilds) {   // Э4: дикие — скорченный силуэт
      if (w.x < x0 || w.x > x1 || w.y < y0 || w.y > y1) continue;
      pushDraw(w.y, 9, w, w.x, w.y);
    }
    /* ГФ8: декоративная растительность — деревья/кусты без ресурсов и коллизий.
       Детерминированно от seed по клетке (в state не хранится, сейвы не меняются).
       Рисуются деревья из drawPile (kind 10), проходят тёмную траву и дороги. */
    {
      const isPro = prologueActive();
      const ny = isPro ? CY + 2 : CY;
      const c0 = Math.floor(x0 / TILE), c1 = Math.ceil(x1 / TILE), r0 = Math.floor(y0 / TILE), r1 = Math.ceil(y1 / TILE);
      const blocked = new Set();
      for (const p of state.piles) blocked.add(p.x + ',' + p.y);
      for (const r of state.rocks) blocked.add(r.x + ',' + r.y);
      for (const s of state.structs) blocked.add(s.x + ',' + s.y);
      for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
        const key = cx + ',' + cy;
        if (blocked.has(key) || state.occ.has(key)) continue;
        /* ГФ8.1: плотность растёт ПЛАВНО от базы (иначе лес «резко появляется» за границей чистой зоны) */
        const distC = Math.max(Math.abs(cx - CX), Math.abs(cy - ny));
        const R0 = isPro ? 3 : 2, R1 = isPro ? 9 : 7;   // ноль у самой базы, полная плотность дальше
        const k = Math.max(0, Math.min(1, (distC - R0) / (R1 - R0)));
        if (k <= 0) continue;
        if (Math.abs(cy - CY) <= 2) continue;                      // полоса трассы — чиста
        if (Math.abs(cy - WORLD_H * 0.47) <= 1.4 || Math.abs(cx - WORLD_W * 0.53) <= 1.4) continue;   // глобальные дороги
        const rr = mulberry32((state.seed ^ Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) >>> 0);
        const v = rr();
        const dcy = (cy + 0.5) * TILE, dcx = (cx + 0.5) * TILE;
        /* малые сиды — как у piles (seededRnd переполняется на больших): каждое дерево своё */
        if (v < 0.085 * k) pushDraw(dcy, 10, { t: 'tree', seed: cx * 31 + cy * 17 + 991 }, dcx, dcy);
        else if (v < (0.085 + 0.035) * k) pushDraw(dcy, 10, { t: 'bush', seed: cx * 47 + cy * 29 + 503 }, dcx, dcy);
      }
    }
    if (!(prologueActive() && state.campaign.prologue.scene === 0)) pushDraw(player.y, 5, null, player.x, player.y);   // в поездке игрок = машина (рисуется отдельно)
    drawActive.sort(byY);
  }

  function drawStruct(s, x, y, night) {
    const opt = {
      time: state.t,
      rnd: seededRnd(s.seed * 97 + s.type.length * 13),
      powered: !!s.powered,
      night: night,
      fuel: state.inv.wood > 0,
      aim: s.aim || 0,
      px: PX
    };
    if (s.type === 'battery') {
      const cap = (ITEMS.battery.cap || 150) * capMul();
      opt.energy = cap > 0 ? clamp((s.energy || 0) / cap, 0, 1) : 0;
    }
    ART.drawStruct(ctx, s.type, x, y, TILE, opt);
    if (s.hp < s.maxHp * 0.99) {
      ctx.strokeStyle = 'rgba(255,90,70,' + (0.4 + 0.4 * (1 - s.hp / s.maxHp)) + ')';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, TILE - 4, TILE - 4);
    }
  }

  function drawZombie(z, x, y) {
    const bob = Math.sin(z.bob) * 1.2;
    ART.drawZombie(ctx, z.type, x, y + bob, {
      time: state.t,
      phase: z.bob,
      face: z.face,
      flash: z.flash > 0,
      squash: z.squashT > 0,   // V: сплющивание
      hitDir: z.hitDir,        // V: микросдвиг от удара
      lunge: Math.max(0, z.lungeT) / 0.15,   // V: выпад
      hp: clamp(z.hp / z.maxHp, 0, 1),
      variant: z.v,            // ГФ10: вариант облика walker/runner
      px: PX                   // ГФ8.14: пиксельные листы заражённых
    });
    // орёл подсвечивал врагов — питомцы убраны (2026-12-15)
  }

  function drawPlayer() {
    const x = player.x, y = player.y;
    if (player.invuln > 0 && Math.floor(state.t * 20) % 2 === 0) return;
    const cls = state.cls;
    const jacket = player.hurtT > 0 ? '#ff8a80'
      : cls === 'engineer' ? '#4f8fa8'
      : cls === 'builder' ? '#b07a3c'
      : cls === 'hunter' ? '#8a4f42'
      : cls === 'medic' ? '#d9e2e8'
      : '#4f8fd0';
    const weapon = player.swing > 0 ? 'sword' : (state.inv.ammo > 0 ? 'gun' : 'sword');
    const heroIm = PX.hero && PX.hero.ok ? PX.hero : null;
    if (heroIm) {
      /* ГФ8: пиксельный герой (hero_walk.png, 6 кадров × 4 направления). Фолбэк — drawHuman ниже. */
      const moving = !drawPlayer.last || Math.abs(player.x - drawPlayer.last.x) + Math.abs(player.y - drawPlayer.last.y) > 0.5;
      drawPlayer.last = { x: player.x, y: player.y };
      const fr = moving ? Math.floor(player.step * 1.5) % 6 : 0;
      const cs = Math.cos(player.face), sn = Math.sin(player.face);
      let row;
      if (Math.abs(sn) >= Math.abs(cs)) row = sn > 0 ? 0 : 3;   // вперёд (вниз) / назад
      else row = cs > 0 ? 2 : 1;                                // вправо / влево
      const S = 2, BX = 24, BY = 20, BW = 16, BH = 26;          // кроп тела в кадре 64×64
      ART.softShadow(ctx, x, y + 2, 15, 5, 0.3);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(heroIm, fr * 64 + BX, row * 64 + BY, BW, BH, x - (BW * S) / 2, y - BH * S + 6, BW * S, BH * S);
      ctx.restore();
    } else {
    ART.drawHuman(ctx, x, y, {
      phase: player.step * 1.5,
      face: player.face,
      colors: { skin: '#e8d3b4', jacket: jacket, pants: '#33404f', hair: '#3a2a1e' },
      weapon: weapon,
      armor: (state.equip.armor || state.armor) ? (state.equip.armor ? 'iron' : state.armor.type === 'iron_armor' ? 'iron' : 'cloth') : null,
      cap: cls === 'engineer',
      scale: 1
    });
    }
    // замах мечом: шлейф по дуге + импакт-вспышка при попадании
    if (player.swing > 0) {
      const p = 1 - player.swing / 0.22;
      const rr = MELEE_RANGE * (0.5 + p * 0.5);
      const grad = ctx.createRadialGradient(x, y, rr * 0.35, x, y, rr);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(1, 'rgba(255,255,255,' + (0.32 * (1 - p * 0.5)).toFixed(3) + ')');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, rr, player.face - 0.9 + p * 1.2, player.face + 0.9 + p * 1.2);
      ctx.closePath();
      ctx.fill();
      if (player.impactT > 0) {   // V: импакт — кольцо по направлению удара
        const k = Math.max(0, player.impactT / 0.08);
        ctx.strokeStyle = 'rgba(255,240,200,' + (0.7 * k).toFixed(3) + ')';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x + Math.cos(player.face) * MELEE_RANGE * 0.8, y + Math.sin(player.face) * MELEE_RANGE * 0.8,
          10 * (1.4 - k), 0, 6.2832);
        ctx.stroke();
      }
    }
  }

  function drawWorld(night) {
    for (let i = 0; i < drawActive.length; i++) {
      const it = drawActive[i];
      switch (it.kind) {
        case 0: {
          const p = it.ref, def = PILES[p.t];
          ART.drawPile(ctx, p.t, it.px, it.py, {
            time: state.t,
            rnd: seededRnd(p.x * 31 + p.y * 17 + 5),
            hurt: 1 - p.hp / def.hp,
            depleted: p.dead ? 1 : 0,
            px: PX
          });
          break;
        }
        case 1:
          ART.drawRock(ctx, it.px, it.py, it.ref.r, { rnd: seededRnd(it.ref.x * 13 + it.ref.y * 29), px: PX });
          break;
        case 2: drawStruct(it.ref, it.px, it.py, night); break;
        case 3: drawZombie(it.ref, it.px, it.py); break;
        case 5: drawPlayer(); break;
        case 6: drawNoteSprite(it.ref); break;
        case 7: {
          const p = it.ref;
          ART.drawProp(ctx, it.px, it.py, p.kind, { time: state.t, glow: dist(player.x, player.y, p.x, p.y) < 95, px: PX });
          break;
        }
        case 8: if (!it.ref.hidden) drawNpcSprite(it.ref, it.px, it.py); break;   // р1.29: спрятанный в хижине NPC не рисуется
        case 9: drawWildSprite(it.ref, it.px, it.py); break;   // Э4: дикие
        case 10: {   // ГФ8: декоративная растительность (без ресурсов, вид из drawPile)
          const p = it.ref;
          ART.drawPile(ctx, p.t, it.px, it.py, { time: state.t, rnd: seededRnd(p.seed), px: PX });
          break;
        }
      }
    }
  }

  /* записка на земле: листок с лёгким покачиванием */
  function drawNoteSprite(n) {
    const near = dist(n.x, n.y, player.x, player.y) < 95;
    ART.drawNote(ctx, n.x, n.y, { time: state.t, glow: near });
  }

  /* Э4: дикий — человек, скорчившийся от боли; 🟢 стадия 1, ➕ стабилизирован */
  function drawWildSprite(w, x, y) {
    /* ГФ12: дикие выжившие — пиксельный лист survivor.png (кроп героя, S=2), статус-эмодзи сохранён */
    const sv = PX.surv;
    if (sv && sv.ok) {
      const fr = Math.floor(state.t * 0.9 + w.ph) % 6;
      const sn = Math.sin(w.face || 0), cs = Math.cos(w.face || 0);
      const row = Math.abs(sn) >= Math.abs(cs) ? (sn > 0 ? 0 : 3) : (cs > 0 ? 2 : 1);
      const S = 2, BX = 24, BY = 20, BW = 16, BH = 26;
      ART.softShadow(ctx, x, y + 2, 13, 4, 0.28);
      ctx.save(); ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sv, fr * 64 + BX, row * 64 + BY, BW, BH, x - (BW * S) / 2, y - BH * S + 6, BW * S, BH * S);
      ctx.restore();
    } else {
      ART.drawHuman(ctx, x, y, {
        phase: state.t * 0.25, face: w.face || 0,
        colors: { skin: '#d9c3a4', jacket: '#7a8a6a', pants: '#4a4034', hair: '#2a2018' },
        scale: 0.9
      });
    }
    ctx.font = 'bold 11px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(w.st === 'st1' ? '🟢' : (w.st === 'escort' ? '➕' : '🏥'), x, y - 36);
  }

  /* подсказка «✉ Записка» — рисуется поверх ночной темноты, чтобы её было видно */
  /* ГФ18d: подписи/маркеры ресурсных куч — отдельная функция (не зависит от drawNoteHints,
     rect вместо roundRect — совместимость с мобильным WebView) */
  function drawPileHints() {
    ctx.font = 'bold 11px system-ui';
    for (const p of state.piles) {
      if (p.dead) continue;
      const d = dist(p.x, p.y, player.x, player.y);
      if (d > 200) continue;
      const sx = p.x - cam.x, sy = p.y - cam.y;
      if (sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40) continue;
      const nm = PILES[p.t] && PILES[p.t].n;
      if (!nm) continue;
      const bob = Math.sin(state.t * 2.2 + p.x) * 2;
      const ico = nm.split(' ')[0];
      if (d > 115) {
        ctx.font = '13px system-ui';
        ctx.fillText(ico, sx, sy - 20 + bob);
        ctx.font = 'bold 11px system-ui';
        continue;
      }
      ctx.fillStyle = 'rgba(12,18,14,.78)';
      ctx.strokeStyle = d < 55 ? 'rgba(126,224,129,.7)' : 'rgba(126,224,129,.35)';
      ctx.lineWidth = 1;
      ctx.fillRect(sx - 42, sy - 36 + bob, 84, 16);
      ctx.strokeRect(sx - 42, sy - 36 + bob, 84, 16);
      ctx.fillStyle = d < 55 ? '#b8e6a0' : '#9fb8a4';
      ctx.fillText(nm, sx, sy - 23 + bob);
    }
    ctx.textAlign = 'left';
  }
  /* подписи куч (вызов отдельный — надёжность) */
  function drawNoteHints() {
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    for (const n of state.notes) {
      if (dist(n.x, n.y, player.x, player.y) > 95) continue;
      const bob = Math.sin(state.t * 2.4) * 2;
      // здесь экранные координаты: трансформация камеры уже сброшена
      const sx = n.x - cam.x, sy = n.y - cam.y;
      if (sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40) continue;
      ctx.fillStyle = 'rgba(244,224,158,0.95)';
      ctx.fillText('✉ Записка', sx, sy - 26 + bob);
    }
    /* этап2/р1.3: имена-плашки над пропсами пролога — чтобы предметы были заметны */
    ctx.font = 'bold 11.5px system-ui';
    for (const p of state.props) {
      const d = dist(p.x, p.y, player.x, player.y);
      if (d > 150) continue;
      const sx = p.x - cam.x, sy = p.y - cam.y;
      if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;
      if (p.used && p.kind !== 'lazarus' && p.kind !== 'lazarSaved' && p.kind !== 'door') continue;
      const NAME = { door: '🚪 Дверь', glove: '📦 Бардачок', radio: '📻 Радио', phone: '📱 Телефон',
        pass: '🪪 Пропуск', case: '🧰 Кейс', lazarus: '🧍 Лазарев', lazSaved: '🧍 Лазарев' };
      const bob = Math.sin(state.t * 2.6 + p.x) * 2;
      ctx.fillStyle = 'rgba(12,18,14,.78)';
      ctx.strokeStyle = d < 80 ? 'rgba(126,224,129,.9)' : 'rgba(126,224,129,.45)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(sx - 44, sy - 34 + bob, 88, 18, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = d < 80 ? '#b8e6a0' : '#9fb8a4';
      ctx.fillText(NAME[p.kind] || '❓', sx, sy - 21 + bob);
    }
ctx.textAlign = 'left';
  }

  /* R3: торговцы в мире — человечки с мешком (мировые координаты, вызов внутри translate камеры) */
  function drawTraders() {
    /* р1.29: лагерный торговец — живой: ночью в котельной, если ранен — полоска HP */
    for (const tr of traders()) {
      const T = state.campTrader;
      if (T && (T.hidden || T.dead)) continue;
      const fx = tr.x - cam.x, fy = tr.y - cam.y;
      if (fx < -60 || fx > W + 60 || fy < -60 || fy > H + 60) continue;
      /* ГФ12: лагерный торговец — пиксельный trader.png */
      const tsh = PX.trader;
      if (tsh && tsh.ok) {
        const fr = Math.floor(state.t * 0.8) % 6;
        const S = 2, BX = 24, BY = 20, BW = 16, BH = 26;
        ART.softShadow(ctx, tr.x, tr.y + 2, 13, 4, 0.28);
        ctx.save(); ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tsh, fr * 64 + BX, 20, BW, BH, tr.x - (BW * S) / 2, tr.y - BH * S + 6, BW * S, BH * S);
        ctx.restore();
      } else {
        ART.drawHuman(ctx, tr.x, tr.y, {
          phase: state.t * 0.6,
          face: Math.sin(state.t * 0.7 + tr.cx * 1.7) * 0.6,
          colors: { skin: '#e8d3b4', jacket: tr.def.jacket, pants: '#33404f', hair: '#3a2a1e' },
          scale: 1
        });
      }
      ART.ell(ctx, tr.x + 11, tr.y + 3, 5, 6, '#6b4f34');   // мешок с товаром
      ART.ell(ctx, tr.x + 11, tr.y - 1, 2.4, 2.4, '#f0c05a');
      if (T && T.hp < T.maxHp) {
        ctx.fillStyle = 'rgba(10,10,12,.7)'; ctx.fillRect(tr.x - 16, tr.y - 30, 32, 5);
        ctx.fillStyle = T.hp < T.maxHp * 0.35 ? '#e4635a' : '#8fd07a';
        ctx.fillRect(tr.x - 15, tr.y - 29, 30 * Math.max(0, T.hp / T.maxHp), 3);
      }
    }
    /* Э4: спасённые, отправленные в котельную, — стоят у лагеря */
    for (let i = 0; i < state.campSaved.length; i++) {
      const pos = campSavedPos(i);
      if (!pos) continue;
      const fx = pos.x - cam.x, fy = pos.y - cam.y;
      if (fx < -60 || fx > W + 60 || fy < -60 || fy > H + 60) continue;
      /* ГФ12: спасённые в лагере — пиксельный survivor.png */
      const sv = PX.surv;
      if (sv && sv.ok) {
        const fr = Math.floor(state.t * 0.5 + i) % 6;
        const S = 2, BX = 24, BY = 20, BW = 16, BH = 26;
        ART.softShadow(ctx, pos.x, pos.y + 2, 13, 4, 0.28);
        ctx.save(); ctx.imageSmoothingEnabled = false;
        ctx.drawImage(sv, fr * 64 + BX, 20, BW, BH, pos.x - (BW * S) / 2, pos.y - BH * S + 6, BW * S, BH * S);
        ctx.restore();
      } else {
        ART.drawHuman(ctx, pos.x, pos.y, {
          phase: state.t * 0.4,
          face: Math.sin(state.t * 0.5 + i) * 0.5,
          colors: { skin: '#d9c3a4', jacket: '#7a8a6a', pants: '#4a4034', hair: '#2a2018' },
          scale: 1
        });
      }
    }
    /* Э5: союзник лагеря (реп 100) — камуфляж, лицом к зомби, полоска HP при уроне */
    const Al = state.campAlly;
    if (Al) {
      const fx = Al.x - cam.x, fy = Al.y - cam.y;
      if (fx > -60 && fx < W + 60 && fy > -60 && fy < H + 60) {
        /* ГФ12: союзник — пиксельный survivor.png */
        const svA = PX.surv;
        if (svA && svA.ok) {
          const fr = Math.floor(state.t * 0.7) % 6;
          const S = 2, BX = 24, BY = 20, BW = 16, BH = 26;
          ART.softShadow(ctx, Al.x, Al.y + 2, 13, 4, 0.28);
          ctx.save(); ctx.imageSmoothingEnabled = false;
          ctx.drawImage(svA, fr * 64 + BX, 64 + BY, BW, BH, Al.x - (BW * S) / 2, Al.y - BH * S + 6, BW * S, BH * S);   // row 1 — спина (лицом к зомби на север)
          ctx.restore();
        } else {
          ART.drawHuman(ctx, Al.x, Al.y, {
            phase: state.t * 0.5,
            face: -Math.PI / 2,
            colors: { skin: '#c8b190', jacket: '#5a6b50', pants: '#3a4034', hair: '#241a12' },
            scale: 1
          });
        }
        if (Al.hp < Al.maxHp) {
          ctx.fillStyle = 'rgba(10,10,12,.7)'; ctx.fillRect(Al.x - 16, Al.y - 30, 32, 5);
          ctx.fillStyle = Al.hp < Al.maxHp * 0.35 ? '#e4635a' : '#8fd07a';
          ctx.fillRect(Al.x - 15, Al.y - 29, 30 * Math.max(0, Al.hp / Al.maxHp), 3);
        }
      }
    }
  }

  /* R3: имя торговца вблизи / значок 🪙 вдалеке — экранные координаты поверх темноты */
  function drawTraderHints() {
    ctx.textAlign = 'center';
    /* Э5: подпись Торгового поста при приближении — пост работает и ночью (спека §5.4) */
    for (const s of state.structs) {
      if (s.type !== 'trade_post') continue;
      const sx = (s.x + .5) * TILE - cam.x, sy = (s.y + .5) * TILE - cam.y;
      if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;
      if (dist(player.x, player.y, (s.x + .5) * TILE, (s.y + .5) * TILE) < 150) {
        const bob = Math.sin(state.t * 2.2 + s.x) * 2;
        ctx.font = 'bold 12px system-ui';
        ctx.fillStyle = 'rgba(240,192,90,0.95)';
        ctx.fillText('🎪 Торговый пост', sx, sy - 34 + bob);
      }
    }
    /* р1.31: спрятавшийся/раненый Крош — без подписи (ночь: он в котельной лагеря) */
    const T = state.campTrader;
    if (T && (T.hidden || T.dead)) { ctx.textAlign = 'left'; return; }
    for (const tr of traders()) {
      const sx = tr.x - cam.x, sy = tr.y - cam.y;
      if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;
      const bob = Math.sin(state.t * 2.2 + tr.cx) * 2;
      if (dist(tr.x, tr.y, player.x, player.y) < 150) {
        ctx.font = 'bold 12px system-ui';
        ctx.fillStyle = 'rgba(240,192,90,0.95)';
        ctx.fillText(tr.def.i + ' ' + tr.def.n, sx, sy - 32 + bob);
      } else {
        ctx.font = '10px system-ui';
        ctx.fillStyle = 'rgba(240,192,90,0.75)';
        ctx.fillText('🪙', sx, sy - 28 + bob);
      }
    }
    ctx.textAlign = 'left';
  }

  /* искры лута на земле — экранные координаты, поверх ночной темноты (как подсказки записок) */
  /* ГФ8.17: спрайт лута по имени предмета (покрывает любой генератор лута) */
  const LOOT_SPR_RULES = [
    ['топор', 'lootAxe'], ['дубина', 'lootClub'], ['мачете', 'lootMachete'],
    ['пистолет', 'lootPistol'], ['обрез', 'lootPistol'], ['карабин', 'lootRifle'], ['винтовка', 'lootRifle'],
    ['бронежилет', 'lootVest'], ['кираса', 'lootVest'],
    ['компас', 'lootTrinket'], ['жетон', 'lootTrinket'], ['линза', 'lootTrinket'],
    ['аптеч', 'lootMedkit'], ['бинт', 'lootMedkit'], ['рюкзак', 'pack']
  ];
  function lootSprite(def) {
    const nm = ((def.name || '') + ' ' + (def.base || '')).toLowerCase();
    for (const [sub, key] of LOOT_SPR_RULES) {
      if (nm.indexOf(sub) >= 0) { const im = PX[key]; if (im && im.ok) return im; }
    }
    return null;
  }
  function drawLoot() {
    for (const l of state.loot) {
      const lx = l.x - cam.x, ly = l.y - cam.y;
      if (lx < -20 || lx > W + 20 || ly < -20 || ly > H + 20) continue;
      const pulse = 3 + Math.sin(state.t * 5) * 0.8;
      ART.ell(ctx, lx, ly - 4, pulse, pulse, l.def.col);
      ctx.globalAlpha = 0.35;
      ART.ell(ctx, lx, ly - 4, pulse + 3, pulse + 3, l.def.col);
      ctx.globalAlpha = 1;
      // вертикальный луч цветом редкости (виден с расстояния)
      ctx.fillStyle = l.def.col;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(lx - 1.5, ly - 28, 3, 24);
      ctx.globalAlpha = 1;
      /* ГФ8.17: пиксельный спрайт предмета с покачиванием */
      const bob = Math.sin(state.t * 2.4) * 2;
      const spr = lootSprite(l.def);
      if (spr) {
        ctx.save(); ctx.imageSmoothingEnabled = false;
        ctx.drawImage(spr, lx - 11, ly - 24 + bob, 22, 22);
        ctx.restore();
      }
      // плашка с именем и подсказкой — когда игрок в радиусе подбора
      const pr = pickupRadius();
      if (dist(lx, ly, player.x - cam.x, player.y - cam.y) < pr) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 11px system-ui';
        ctx.fillStyle = l.def.col;
        ctx.fillText(l.def.name, lx, ly - 34 + bob);
        ctx.font = '10px system-ui';
        ctx.fillStyle = '#fff';
        ctx.fillText('подобрать', lx, ly - 22 + bob);
        ctx.textAlign = 'left';
      }
    }
  }

  /* V: декали (кровь, гильзы) — список, рисуется каждый кадр, culling по видимой области */
  function drawDecals() {
    const x0 = cam.x - 60, x1 = cam.x + W + 60, y0 = cam.y - 60, y1 = cam.y + H + 60;
    for (const d of state.decals) {
      if (d.x < x0 || d.x > x1 || d.y < y0 || d.y > y1) continue;
      ctx.globalAlpha = d.a;
      ART.ell(ctx, d.x, d.y, d.r, d.r * 0.62, d.col);
    }
    ctx.globalAlpha = 1;
  }
  /* V: дневные мягкие тени построек — от «солнца», к ночи растворяются */
  function drawDayShadows(night) {
    const alpha = 0.18 * (1 - night);
    if (alpha < 0.015) return;
    const sa = sunDir(state.time);
    const dx = -Math.cos(sa) * 12, dy = 6 + Math.abs(Math.sin(sa)) * 5;
    const m = 110, x0 = cam.x - m, x1 = cam.x + W + m, y0 = cam.y - m, y1 = cam.y + H + m;
    for (const s of state.structs) {
      /* ГФ17: блокираторы и стены не рисуют дневные тени (клетки и так непроходимы, тени «пятна» вводили в заблуждение) */
      if (s.type === 'hut_part' || s.type === 'medpost_part' || s.type === 'wall_wood' || s.type === 'wall_metal' || s.type === 'door') continue;
      let cx0 = s.x * TILE + TILE * 0.5, cy0 = s.y * TILE + TILE * 0.95, rw = TILE * 0.52, rh = TILE * 0.22;
      if (s.type === 'hut') { cx0 = s.x * TILE + TILE * 0.5; cy0 = s.y * TILE + TILE * 1.45; rw = TILE * 1.5; rh = TILE * 0.3; }   /* footprint 3×3 */
      else if (s.type === 'medpost') { cx0 = s.x * TILE + TILE; cy0 = s.y * TILE + TILE * 1.45; rw = TILE * 1.0; rh = TILE * 0.3; }   /* 2×2 */
      if (cx0 + rw < x0 || cx0 - rw > x1 || cy0 + rh < y0 || cy0 - rh > y1) continue;
      ART.softShadow(ctx, cx0 + dx, cy0 + dy, rw, rh, alpha);
    }
  }

  /* V: трупы — падение в сторону удара (0.3с), fade (0.45с); лужа уже под ними */
  function drawCorpses() {
    const x0 = cam.x - 60, x1 = cam.x + W + 60, y0 = cam.y - 60, y1 = cam.y + H + 60;
    for (const c of state.corpses) {
      if (c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) continue;
      const fall = Math.min(1, c.t / 0.3);
      const fade = c.t > 0.3 ? Math.max(0, 1 - (c.t - 0.3) / 0.45) : 1;
      const sign = Math.cos(c.face) >= 0 ? 1 : -1;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(sign * fall * 1.5708);
      ctx.globalAlpha = fade;
      ART.drawZombie(ctx, c.type, 0, 0, { time: state.t, phase: 0, face: 0, dead: fall, px: PX });
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawBulletsParts() {
    for (const b of state.bullets) {
      ctx.fillStyle = b.col;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.2832); ctx.fill();
    }
    for (const p of state.parts) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.col;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    /* V: гильзы и вспышки дула (culling по видимой области) */
    const vx0 = cam.x - 40, vx1 = cam.x + W + 40, vy0 = cam.y - 40, vy1 = cam.y + H + 40;
    for (const c of state.casings) {
      if (c.x < vx0 || c.x > vx1 || c.y < vy0 || c.y > vy1) continue;
      ctx.fillStyle = '#d9b23c';
      ctx.fillRect(c.x - 1.5, c.y - 1, 3, 2);
    }
    for (const f of state.flashes) {
      if (f.x < vx0 || f.x > vx1 || f.y < vy0 || f.y > vy1) continue;
      const k = f.life / f.max;
      const r = 6 + 8 * (1 - k);   // звезда растёт, пока гаснет
      ctx.globalAlpha = k;
      ctx.strokeStyle = f.col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(f.x - r, f.y); ctx.lineTo(f.x + r, f.y);
      ctx.moveTo(f.x, f.y - r); ctx.lineTo(f.x, f.y + r);
      const r2 = r * 0.55;
      ctx.moveTo(f.x - r2, f.y - r2); ctx.lineTo(f.x + r2, f.y + r2);
      ctx.moveTo(f.x - r2, f.y + r2); ctx.lineTo(f.x + r2, f.y - r2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.col;
      ctx.font = 'bold 13px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(f.txt, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawBuildGhost() {
    if (!state.build && !state.erase) return;
    const cell = state.ghostCell;
    if (!cell) return;
    const ok = state.build && ITEMS[state.build.item] ? canPlace(state.build.item, cell.x, cell.y) : false;
    const paint = state.paintCells;
    if (state.build && ITEMS[state.build.item] && ITEMS[state.build.item].cat === 'walls' && paint && paint.length > 1) {
      for (const c of paint) {
        ctx.fillStyle = 'rgba(126,224,129,0.22)';
        ctx.fillRect(c.x * TILE, c.y * TILE, TILE, TILE);
        ctx.strokeStyle = 'rgba(126,224,129,0.8)'; ctx.lineWidth = 2;
        ctx.strokeRect(c.x * TILE + 1, c.y * TILE + 1, TILE - 2, TILE - 2);
      }
      return;
    }
    ctx.fillStyle = ok ? 'rgba(126,224,129,0.28)' : 'rgba(230,99,90,0.28)';
    ctx.fillRect(cell.x * TILE, cell.y * TILE, TILE, TILE);
    ctx.strokeStyle = ok ? 'rgba(126,224,129,0.9)' : 'rgba(230,99,90,0.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(cell.x * TILE + 1, cell.y * TILE + 1, TILE - 2, TILE - 2);
    /* ГФ16: много-клеточные постройки — подсвечиваем ВСЕ занятые клетки (включая невидимые блокираторы) */
    if (state.build && ok) {
      const it = ITEMS[state.build.item];
      const span = it && it.cat === 'builds' && (state.build.item === 'medpost') ? 2 : 0;
      if (span > 1) {
        for (let dy = 0; dy < span; dy++) for (let dx = 0; dx < span; dx++) {
          if (!dx && !dy) continue;
          const gx = (cell.x + dx) * TILE, gy = (cell.y + dy) * TILE;
          ctx.fillStyle = 'rgba(126,224,129,0.18)';
          ctx.fillRect(gx, gy, TILE, TILE);
          ctx.strokeStyle = 'rgba(126,224,129,0.55)'; ctx.lineWidth = 1.5;
          ctx.strokeRect(gx + 1.5, gy + 1.5, TILE - 3, TILE - 3);
        }
      }
    }
  }

  /* V: чистая геометрия конуса — фонарик и прожектор */
  function inCone(px, py, cx, cy, ang, half, maxD) {
    const dx = px - cx, dy = py - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 > maxD * maxD) return false;
    let da = Math.atan2(dy, dx) - ang;
    while (da > Math.PI) da -= 6.2832;
    while (da < -Math.PI) da += 6.2832;
    return Math.abs(da) <= half;
  }
  /* V: прожектор — конус медленно сканирует сектор ±60°, фаза от seed постройки */
  function spotBaseAng(s) {
    return Math.atan2((s.y + 0.5) * TILE - WORLD_PX / 2, (s.x + 0.5) * TILE - WORLD_PX / 2);
  }
  function spotAng(s, t) {
    return spotBaseAng(s) + Math.sin(t * 0.5 + (s.seed || 0) * 6.28) * 1.047;
  }
  function spotSlowFactor(z) {   // зомби в конусе включённого прожектора — ×0.55
    for (const s of state.structs) {
      if (s.type !== 'spot_light' || !s.powered) continue;
      if (inCone(z.x, z.y, (s.x + 0.5) * TILE, (s.y + 0.5) * TILE, spotAng(s, state.t), 0.52, 260)) return 0.55;
    }
    return 1;
  }
  function flashlightOn() {   // V: фонарик героя — только ночью, чистый визуал
    return nightAmount() > 0.25 && !state.over;
  }
  /* V: мерцание огня — детерминированный шум f(t, seed), радиус/альфа источников */
  function flick(t, seed) {
    return 0.9 + 0.1 * Math.sin(t * 7 + seed * 13) * Math.sin(t * 3.7 + seed * 7);
  }
  /* V: «положение солнца» — угол для дневных теней (восток → запад за день) */
  function sunDir(time) {
    const dayT = clamp((time - 20) / (DAY_LEN - 40), 0, 1);
    return Math.PI * (0.12 + 0.76 * dayT);
  }
  /* V: цветные источники света для lighter-слоя (мировые координаты) */
  function lightSources(night) {
    const out = [];
    if (night <= 0.02) return out;
    for (const s of state.structs) {
      if (s.type === 'lamp' && s.powered) {
        const k = flick(state.t, s.seed || 0);
        out.push({ x: (s.x + 0.5) * TILE, y: (s.y + 0.5) * TILE, r: 135, col: '255,179,92', a: 0.25 * night * k });
      } else if (s.type === 'spot_light' && s.powered) {
        out.push({ x: (s.x + 0.5) * TILE, y: (s.y + 0.5) * TILE, r: 260, col: '207,232,255', a: 0.2 * night });
      }
    }
    for (const f of state.flashes) {   // выстрелы ночью вспыхивают светом
      out.push({ x: f.x, y: f.y, r: 90, col: f.col === '#9fe8ff' ? '159,232,255' : '255,217,138',
        a: 0.3 * night * (f.life / f.max) });
    }
    return out;
  }

  function drawNight(z) {
    const n = nightAmount();
    if (n <= 0.02) return;
    /* Э5-фикс: один NaN-кадр (транзиент сцены/легаси-сейв) не должен убивать кадр целиком */
    if (!isFinite(player.x + player.y + cam.x + cam.y)) return;
    const lw = lightCanvas.width, lh = lightCanvas.height;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, lw, lh);
    lctx.fillStyle = 'rgba(5,8,24,' + (0.66 * n).toFixed(3) + ')';
    lctx.fillRect(0, 0, lw, lh);
    lctx.globalCompositeOperation = 'destination-out';
    /* дыры света едут вместе с миром: тот же зум, что и у картинки (+базовый зум р1.41) */
    const zz = z * BASE_Z;
    if (zz > 1.001) {
      const ax = (player.x - cam.x) * DPR, ay = (player.y - cam.y) * DPR;
      lctx.setTransform(zz, 0, 0, zz, (1 - zz) * ax, (1 - zz) * ay);
    }
    const hole = (wx, wy, r) => {
      const sx = (wx - cam.x) * DPR, sy = (wy - cam.y) * DPR, sr = r * DPR;
      const g = lctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.55, 'rgba(0,0,0,0.75)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.beginPath(); lctx.arc(sx, sy, sr, 0, 6.2832); lctx.fill();
    };
    hole(player.x, player.y, 165);
    for (const f of state.flashes) hole(f.x, f.y, 90);   // V: вспышки выстрелов ночью освещают
    for (const s of state.structs) {
      if (s.type === 'lamp' && s.powered) hole((s.x + 0.5) * TILE, (s.y + 0.5) * TILE, 135);
      if (s.type === 'solar' && !isNight()) hole((s.x + 0.5) * TILE, (s.y + 0.5) * TILE, 55);
    }
    if (flashlightOn()) {   // V: конус фонарика 65° / 150px в сторону взгляда
      const ang = player.face, half = 0.57, R = 150 * DPR;
      const sx = (player.x - cam.x) * DPR, sy = (player.y - cam.y) * DPR;
      const g = lctx.createRadialGradient(sx, sy, 0, sx, sy, R);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.5)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.moveTo(sx, sy);
      lctx.arc(sx, sy, R, ang - half, ang + half);
      lctx.closePath();
      lctx.fill();
    }
    for (const s of state.structs) {   // V: сканирующие конусы прожекторов
      if (s.type !== 'spot_light' || !s.powered) continue;
      const cx = (s.x + 0.5) * TILE, cy = (s.y + 0.5) * TILE;
      const sx = (cx - cam.x) * DPR, sy = (cy - cam.y) * DPR;
      if (sx < -300 * DPR || sy < -300 * DPR || sx > lw + 300 * DPR || sy > lh + 300 * DPR) continue;
      const ang = spotAng(s, state.t), half = 0.52, R = 260 * DPR;
      const g = lctx.createRadialGradient(sx, sy, 0, sx, sy, R);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.5)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.moveTo(sx, sy);
      lctx.arc(sx, sy, R, ang - half, ang + half);
      lctx.closePath();
      lctx.fill();
    }
    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(lightCanvas, 0, 0, lw, lh, 0, 0, W, H);
    /* V: цветная подсветка источников (lighter) поверх ночной пелены */
    ctx.save();
    zoomScreen(ctx, z);
    ctx.globalCompositeOperation = 'lighter';
    for (const src of lightSources(n)) {
      const sx = src.x - cam.x, sy = src.y - cam.y;
      if (sx < -src.r || sy < -src.r || sx > W + src.r || sy > H + src.r) continue;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, src.r);
      g.addColorStop(0, 'rgba(' + src.col + ',' + src.a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + src.col + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy, src.r, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }

  /* раскладка миникарты: под панелью показателей и выше джойстика */
  let miniMap = { x: 8, y: 214, size: 108 };
  function layoutMinimap() {
    const maxSize = Math.min(108, W * 0.29);
    const joyTop = H - 158;             // верх джойстика
    let x = 8, y = 214;                 // запасной вариант, если HUD недоступен
    let mRect = null;
    const m = dom.meters;
    if (m && typeof m.getBoundingClientRect === 'function') {
      const r = m.getBoundingClientRect();
      if (r && r.height > 0 && r.bottom > 0 && r.bottom < H) { mRect = r; y = r.bottom + 12; }
    }
    let size = maxSize;
    if (y + size > joyTop - 6) {
      // снизу места нет (альбомная ориентация) — уходим вправо от показателей
      if (mRect && mRect.right + 10 + size <= W - 10) {
        x = Math.round(mRect.right + 10); y = Math.round(mRect.top);
      } else {
        size = Math.max(48, joyTop - 6 - y);
        if (y + size > joyTop - 6) y = Math.max(110, joyTop - 6 - size);
      }
    }
    miniMap = { x: x, y: Math.round(y), size: Math.round(size) };
  }

  function drawMinimap() {
    const size = miniMap.size;
    const x0 = miniMap.x, y0 = miniMap.y;
    const sc = size / WORLD_W;
    ctx.save();
    // рамка (р1.21: дерево/янтарь, единый стиль HUD)
    ctx.fillStyle = 'rgba(18,12,6,0.78)';
    ART.roundRect(ctx, x0 - 4, y0 - 4, size + 8, size + 8, 11);
    ctx.fill();
    ctx.strokeStyle = 'rgba(201,168,106,0.35)'; ctx.lineWidth = 1;
    ctx.stroke();
    // местность
    ART.roundRect(ctx, x0, y0, size, size, 7);
    ctx.save();
    ctx.clip();
    ctx.drawImage(miniTerrain, x0, y0, size, size);
    ctx.fillStyle = 'rgba(6,10,8,0.16)';
    ctx.fillRect(x0, y0, size, size);
    for (const s of state.structs) {
      const it = ITEMS[s.type];
      ctx.fillStyle = it.power > 0 ? '#7ee0d0' : (it.power < 0 ? (s.powered ? '#f0c05a' : '#a35b52') : '#9aa79f');
      ctx.fillRect(x0 + s.x * sc, y0 + s.y * sc, Math.max(1.5, sc), Math.max(1.5, sc));
    }
    for (const z of state.zombies) {
      ctx.fillStyle = z.type === 'raider' ? '#ffb066' : '#e4635a';
      ctx.fillRect(x0 + (z.x / TILE) * sc - 1, y0 + (z.y / TILE) * sc - 1, 2, 2);
    }
    ctx.restore();
    // точка встречи: золотой маркер с пульсирующим кольцом
    if (state.radio && state.meet && !state.met) {
      const mx = x0 + state.meet.cx * sc, my = y0 + state.meet.cy * sc;
      ctx.fillStyle = '#f0c05a';
      ctx.beginPath(); ctx.arc(mx, my, 3.4, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(240,192,90,0.5)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(mx, my, 6 + Math.sin(state.t * 3) * 1.5, 0, 6.2832); ctx.stroke();
    }
    // R3: торговцы — золотые точки с кольцом на миникарте
    for (const tr of traders()) {
      const tx = x0 + (tr.x / TILE) * sc, ty = y0 + (tr.y / TILE) * sc;
      ctx.fillStyle = '#f0c05a';
      ctx.beginPath(); ctx.arc(tx, ty, 2.6, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(240,192,90,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(tx, ty, 4.6 + Math.sin(state.t * 2.5 + tr.cx) * 1.2, 0, 6.2832); ctx.stroke();
    }
    /* ГФ12: база (хижина) — золотой маркер-домик на миникарте, всегда виден */
    if (state.campaign && (state.campaign.act1 || state.campaign.sector === 'act1')) {
      const bp = basePos();
      const bx = x0 + (bp.x / TILE) * sc, by = y0 + (bp.y / TILE) * sc;
      ctx.fillStyle = '#ffd27a';
      ctx.fillRect(bx - 2.6, by - 2.6, 5.2, 5.2);
      ctx.strokeStyle = 'rgba(255,210,122,0.55)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(bx, by, 6.2 + Math.sin(state.t * 2.6) * 1.4, 0, 6.2832); ctx.stroke();
    }
    // игрок — стрелка по направлению взгляда
    const px = x0 + (player.x / TILE) * sc, py = y0 + (player.y / TILE) * sc;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(player.face + Math.PI / 2);
    ctx.fillStyle = 'rgba(6,12,8,0.7)';
    ctx.beginPath(); ctx.arc(0, 0, 5.2, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath(); ctx.moveTo(0, -5.4); ctx.lineTo(3.8, 4.2); ctx.lineTo(0, 2.4); ctx.lineTo(-3.8, 4.2); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  /* тёплый закат/рассвет — для цветокоррекции */
  function sunsetAmount() {
    const t = state.time;
    if (t < DAY_LEN - 28) return 0;
    if (t < DAY_LEN + 8) return Math.min(1, (t - (DAY_LEN - 28)) / 36);
    if (t > CYCLE - 26) return Math.min(1, (t - (CYCLE - 26)) / 26);
    return 0;
  }

  /* ==================== ХИТ-ЗУМ (V9) ====================
     Зум — часть матрицы мира, а НЕ CSS-transform на #game.
     Причина: transform у полноэкранного position:fixed канваса пересоздаёт
     композитный слой — на телефоне в момент килла HUD (панель ресурсов,
     джойстик, кнопки действий) пропадал на 1–2 кадра.
     Формула: экран = z*(мир - cam) + (1-z)*(игрок - cam) — игрок не смещается. */
  function zoomNow() {
    return state.hitZoom > 0 ? zoomCurve(1 - state.hitZoom / 0.2) : 1;
  }
  /* р1.41: базовый зум камеры — мир крупнее (персонажи/детали читаемы) */
  const BASE_Z = 1.22;
  const zEff = () => zoomNow() * BASE_Z;
  /* мировые координаты → экран (для блока мира) */
  function applyWorldZoom(c, z) {
    const zz = z * BASE_Z;
    const ax = player.x - cam.x, ay = player.y - cam.y;
    c.transform(zz, 0, 0, zz, -zz * cam.x + (1 - zz) * ax, -zz * cam.y + (1 - zz) * ay);
  }
  /* экранные координаты вида (мир - cam) → экран с зумом (для оверлеев) */
  function zoomScreen(c, z) {
    const zz = z * BASE_Z;
    const ax = (player.x - cam.x), ay = (player.y - cam.y);
    c.transform(zz, 0, 0, zz, (1 - zz) * ax, (1 - zz) * ay);
  }
  /* экран (CSS px) → мир — обратное преобразование зума */
  function screenToWorld(sx, sy, z) {
    const zz = z * BASE_Z;
    const ax = player.x - cam.x, ay = player.y - cam.y;
    return { x: (sx - (1 - zz) * ax) / zz + cam.x, y: (sy - (1 - zz) * ay) / zz + cam.y };
  }

  function render() {
    const z = zoomNow();   // V: hit-zoom — часть матрицы мира, DOM не трогаем
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#0b0f0d';
    ctx.fillRect(0, 0, W, H);
    const night = nightAmount();
    ctx.save();
    applyWorldZoom(ctx, z);
    drawGround();
    drawDustLayer();
    drawDecals();        // V: лужи и гильзы — под сущностями
    drawDayShadows(night);
    drawCorpses();       // V: трупы — плоско на земле, под живыми
    buildDrawList();
    drawWorld(night > 0.25);
    drawTraders();
    drawLeafLayer();
    drawBulletsParts();
    drawBuildGhost();
    drawPrologueWorld(ctx);
    ctx.restore();
    // облачные тени медленно плывут по земле
    ART.drawCloudShadows(ctx, cam.x, cam.y, W, H, state.t);
    drawNight(z);
    /* экранные подсказки/лут/костёр считают координаты как (мир - cam) —
       применяем ту же формулу зума, что и к миру, иначе они отстанут от картинки */
    ctx.save();
    zoomScreen(ctx, z);
    drawLoot();
    // турель-дрон (R2) — экранные координаты с вычетом камеры
    if (state.drone) {
      const dx = state.drone.x - cam.x, dy = state.drone.y - cam.y;
      ART.ell(ctx, dx, dy, 6, 6, '#9fd4ff');
      ART.ell(ctx, dx, dy - 2, 3, 3, '#e8f6ff');
    }
    drawNoteHints();
    drawPileHints();
    drawNpcHints();
    drawTraderHints();
    // костёр выживших (точка встречи) — экранные координаты с вычетом камеры
    if (state.radio && state.meet && !state.met) {
      const mfx = (state.meet.cx + 0.5) * TILE - cam.x;
      const mfy = (state.meet.cy + 0.5) * TILE - cam.y;
      if (mfx > -160 && mfx < W + 160 && mfy > -160 && mfy < H + 160) {
        ART.drawCampfire(ctx, mfx, mfy, state.t);
      }
    }
    ctx.restore();
    // птицы над миром (в дождь и туман прячутся)
    if (weatherAmt('rain') < 0.3 && weatherAmt('fog') < 0.5) ART.drawBirds(ctx, W, H, state.t, isNight());
    // атмосфера: закатная заливка, ночная дымка, погодные тинты, виньетка
    ART.grade(ctx, W, H, night, sunsetAmount(),
      { rain: weatherAmt('rain'), fog: weatherAmt('fog'), snow: weatherAmt('snow') });
    // погодные слои: дождь/ряби/лужи, туман, снег — поверх цветокоррекции
    ART.drawWeather(ctx, W, H, weather, state.t);
    if (state.flash > 0.01) {
      ctx.fillStyle = 'rgba(255,255,255,' + (0.30 * state.flash).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    // пылинки днём / светлячки ночью
    ART.drawMotes(ctx, W, H, state.t, isNight(), Math.random);
    drawGrain(night);   // V: плёночное зерно
    drawPrologueFx(ctx);   // этап2: полоса торможения / чёрный fade
    /* ГФ12: стрелка к хижине — если база за экраном (Акт 1) */
    if (state.started && !prologueActive() && state.campaign && (state.campaign.act1 || state.campaign.sector === 'act1') && !state.over) {
      const bp = basePos();
      const zz = z * BASE_Z, ax = player.x - cam.x, ay = player.y - cam.y;
      const sx = zz * (bp.x - cam.x) + (1 - zz) * ax, sy = zz * (bp.y - cam.y) + (1 - zz) * ay;
      const M = 52;
      if (sx < M || sx > W - M || sy < M || sy > H - M) {
        const cxp = W / 2, cyp = H / 2;
        const ang = Math.atan2(sy - cyp, sx - cxp);
        const hw = W / 2 - M, hh = H / 2 - M;
        const tt = Math.min(hw / Math.max(1e-6, Math.abs(Math.cos(ang))), hh / Math.max(1e-6, Math.abs(Math.sin(ang))));
        const ex = cxp + Math.cos(ang) * tt, ey = cyp + Math.sin(ang) * tt;
        const distC = Math.round(Math.hypot(bp.x - player.x, bp.y - player.y) / TILE);
        ctx.save();
        ctx.translate(ex, ey); ctx.rotate(ang);
        ctx.fillStyle = 'rgba(18,12,6,0.82)';
        ART.roundRect(ctx, -30, -13, 60, 26, 9); ctx.fill();
        ctx.strokeStyle = 'rgba(201,168,106,0.6)'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#ffd27a';
        ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(9, -7); ctx.lineTo(9, 7); ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#ffd27a';
        ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('🏠 ' + distC, ex, ey);
        ctx.textBaseline = 'alphabetic';
      }
    }
    drawMinimap();
  }

  /* V: плёночное зерно — offscreen 128², паттерн со сдвигом раз в кадр */
  let grainPat = null, grainTried = false;
  function drawGrain(n) {
    if (!grainTried) {
      grainTried = true;
      try {
        const gc = document.createElement('canvas');
        gc.width = 128; gc.height = 128;
        const gx = gc.getContext('2d');
        const img = gx.createImageData(128, 128);
        const rg = seededRnd(4242);
        for (let i = 0; i < img.data.length; i += 4) {
          const v = 110 + Math.floor(rg() * 145);
          img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
        gx.putImageData(img, 0, 0);
        grainPat = ctx.createPattern(gc, 'repeat');
      } catch (e) { grainPat = null; }   // headless/старые браузеры — без зерна
    }
    if (!grainPat) return;
    const off = grainShift(state.t);
    ctx.save();
    ctx.globalAlpha = grainAlpha(n);
    ctx.globalCompositeOperation = 'overlay';
    ctx.translate(-off.x, -off.y);
    ctx.fillStyle = grainPat;
    ctx.fillRect(0, 0, W + 128, H + 128);
    ctx.restore();
  }

  /* ==================== HUD ==================== */
  let invBuilt = false;
  function buildInv() {
    dom.invBar.innerHTML = '';
    for (const k in RES) {
      const el = document.createElement(k === 'food' ? 'button' : 'div');
      el.className = 'res' + (k === 'food' ? ' clickable' : ''); el.id = 'res-' + k;
      /* Э5: золото рисуется монетой (icons/gold.png); ГФ11: остальные — пиксельные иконки icons/res-*.png */
      const icon = '<img class="gi gi-res" src="icons/res-' + k + '.png" alt="' + RES[k].i + '" title="' + RES[k].n + '">';
      el.innerHTML = icon + ' <span>' + RES[k].n + '</span> <b>0</b>';
      if (k === 'food') { el.title = 'Нажми, чтобы съесть'; el.onclick = () => eatFood(); }
      if (k === 'gold') { el.title = 'Монеты — трать у торговцев'; el.classList.add('gold'); }   // R3: не кликабельный
      dom.invBar.appendChild(el);
    }
    /* этап2/р1.3: в HUD только кликабельный бинт (двухшаговая перевязка); реликвии/аптечка — в окне «Инвентарь» */
    const pr = state.campaign && state.campaign.prologue;
    if (pr && (pr.it.bandage || 0) > 0) {
      const el = document.createElement('button');
      el.className = 'res clickable';
      el.innerHTML = '🩹 <span>Бинт</span> <b>×' + pr.it.bandage + '</b>';
      el.onclick = () => useBandage();
      dom.invBar.appendChild(el);
    }
    invBuilt = true;
  }
  function updateHUD() {
    if (!invBuilt) buildInv();
    // миникарта держится под панелью показателей (меряем не чаще раза в 0.5 с)
    if ((hudTick++ & 7) === 0) layoutMinimap();
    dom.dayLabel.textContent = 'День ' + state.day + weatherLabel();
    dom.waveLabel.textContent = 'Волна ' + state.wave;
    dom.killLabel.textContent = '☠ ' + state.kills;
    const pend = state.sp + state.tp;   // этап1: ожидающие очки (навыки + черты)
    if (dom.levelLabel) {
      dom.levelLabel.textContent = '⭐ ' + state.level + ' · Навыки' + (pend > 0 ? ' +' + pend : '');
      if (pend > 0) dom.levelLabel.classList.add('flash');
      else dom.levelLabel.classList.remove('flash');
    }
    if (dom.classLabel) dom.classLabel.textContent = CLASSES[state.cls].i + ' ' + CLASSES[state.cls].n;
    const reg = regionAt(Math.floor(player.x / TILE), Math.floor(player.y / TILE));
    state.region = reg;
    if (dom.regionLabel) dom.regionLabel.textContent = prologueActive() ? '📍 Трасса 47-км' : '📍 ' + REGIONS[reg].n;
    if (dom.armorLabel) {
      dom.armorLabel.textContent = state.armor ? '🛡' : '';
      dom.armorLabel.classList.toggle('hidden', !state.armor);
    }
    if (dom.noteChip) {
      dom.noteChip.textContent = '📜 ' + foundCount() + '/' + storyTotal();
      dom.noteChip.classList.toggle('hidden', !state.campaign.act1);   // р1.11: чип записок — только с Актом 1
    }
    if (dom.stabChip) dom.stabChip.textContent = '🫀 ' + (state.campaign.stability != null ? state.campaign.stability : 50);
    /* р1.20: кнопка «Карта Лазарева» в меню — только до перехода в Акт 1 */
    if (dom.btnHutMap) dom.btnHutMap.classList.toggle('hidden',
      !(state.campaign && state.campaign.hutQuest && !state.campaign.act1));
    /* р1.36/р1.50: в прологе ресурсы скрыты; в игре — по тогглу 📦 (свёрнуты по умолчанию) */
    if (dom.invBar) {
      const hideInv = prologueActive() || state.invCollapsed;
      dom.invBar.style.display = hideInv ? 'none' : '';
      dom.invBar.classList.toggle('hidden', hideInv);
    }
    /* р1.33: пролог = кино — боевые/строительные кнопки скрыты, пока идёт пролог
       (btnStart при автозагрузке сейва из середины пролога пропускает resetGame — класс синхроним каждый кадр) */
    document.body.classList.toggle('in-prologue', prologueActive());
    updateProTip();   // Этап 3: подсказка «ждёт задания» — синхронно с HUD
    dom.hpFill.style.width = clamp(player.hp / player.maxHp * 100, 0, 100) + '%';
    dom.hpText.textContent = Math.max(0, Math.round(player.hp)) + '/' + player.maxHp;
    dom.foodFill.style.width = clamp(player.food, 0, 100) + '%';
    dom.foodText.textContent = Math.max(0, Math.round(player.food));
    const net = state.net;
    const pct = net.cap ? clamp(net.energy / net.cap * 100, 0, 100) : 0;
    dom.powerText.textContent = (net.gen >= 0 ? '+' : '') + net.gen + ' / -' + net.use + (net.cap ? ' • ' + Math.round(pct) + '%' : '');
    dom.powerFill.style.width = (net.cap ? pct : clamp(net.gen, 0, 100)) + '%';
    for (const k in RES) {
      const el = $('res-' + k);
      if (!el) continue;
      const b = el.querySelector('b');
      if (k === 'gold') { b.textContent = state.gold; continue; }   // R3: монеты — не ресурс, «low» не горит
      b.textContent = Math.floor(state.inv[k] || 0);
      el.classList.toggle('low', (state.inv[k] || 0) <= 0);
    }
    // хотбар умений: существующие кнопки обновляем, не пересоздаём
    for (const [id, name] of [['skDash', 'dash'], ['skHeal', 'heal'], ['skDrone', 'drone']]) {
      const b = dom[id], a = ABILITY[name];
      if (!b) continue;
      const open = abOpen(name);
      b.classList.toggle('hidden', !open);
      if (!open) { b.classList.remove('cool'); continue; }
      const cd = state.abcd[name];
      if (!b._cdEl) { b._cdEl = document.createElement('span'); b._cdEl.className = 'cd'; b.appendChild(b._cdEl); }
      b._cdEl.textContent = cd > 0 ? Math.ceil(cd) : '';
      b._cdEl.style.display = cd > 0 ? '' : 'none';
      b.classList.toggle('cool', cd > 0 || state.net.energy < a.cost);
    }
  }

  /* ==================== ВЫБОР КЛАССА ==================== */
  function renderClassPick() {
    if (!dom.classPick) return;
    dom.classPick.innerHTML = '';
    for (const id in CLASSES) {
      const c = CLASSES[id];
      const b = document.createElement('button');
      b.className = 'cls' + (state.cls === id ? ' on' : '');
      b.innerHTML = '<div class="clsi">' + c.i + '</div><div class="clsn">' + c.n + '</div>' +
        '<div class="clsd">' + c.d + '</div><div class="clsb">' + c.bonus + '</div>';
      b.onclick = () => { state.cls = id; renderClassPick(); };
      dom.classPick.appendChild(b);
    }
  }
  function applyClassBonuses() {
    if (state.bonusApplied) return;
    state.bonusApplied = true;
    if (state.cls === 'survivor') { state.inv.wood += 15; state.inv.scrap += 15; state.inv.ammo += 10; }
    if (state.cls === 'engineer') { state.inv.elec += 6; state.inv.scrap += 8; }
    if (state.cls === 'builder') { state.inv.wood += 25; state.inv.scrap += 5; }
    if (state.cls === 'hunter') { state.inv.ammo += 25; state.inv.scrap += 10; }
    if (state.cls === 'medic') { state.inv.food += 8; state.inv.wood += 10; state.inv.scrap += 5; }
  }

  /* ==================== ПАНЕЛЬ КРАФТА ==================== */
  function renderTabs() {
    dom.buildTabs.innerHTML = '';
    for (const c of CATS) {
      const b = document.createElement('button');
      b.className = 'tab' + (state.cat === c.id ? ' on' : '');
      b.textContent = c.n;
      b.onclick = () => { state.cat = c.id; renderTabs(); renderBuildList(); };
      dom.buildTabs.appendChild(b);
    }
  }
  function costHtml(cost) {
    let h = '';
    for (const k in cost) {
      const have = k === 'gold' ? state.gold : (state.inv[k] || 0);
      h += '<span class="' + (have < cost[k] ? 'no' : '') + '">' + RES[k].i + ' ' + cost[k] + '</span>';
    }
    return h;
  }
  function useItem(id) {
    const it = ITEMS[id];
    if (it.req && !hasStation(id)) { toast('🔧 Сначала построй: ' + ITEMS[it.req].n); return; }
    if (!canAfford(costOf(id))) { toast('Не хватает ресурсов'); return; }
    pay(costOf(id));
    if (id === 'medkit') { player.hp = Math.min(player.maxHp, player.hp + 45); toast('+45 ❤'); sfx.pick(); }
    else if (id === 'bandage') { player.hp = Math.min(player.maxHp, player.hp + 15); toast('🩹 Бинт: +15 ❤', 2200); sfx.pick(); }
    else if (id === 'painkiller') { player.hp = Math.min(player.maxHp, player.hp + 40); toast('💉 Обезболивающее: +40 ❤', 2200); sfx.pick(); }
    else if (id === 'antibiotic') { player.hp = Math.min(player.maxHp, player.hp + 25); toast('💊 Антибиотик: +25 ❤. Инфекция отступает…', 2600); sfx.pick(); }
    else if (id === 'serum') { player.hp = Math.min(player.maxHp, player.hp + 40); toast('💠 Сыворотка «Лазарь»: +40 ❤. Пациенту — мгновенное выздоровление', 3000); sfx.pick(); }
    else if (id === 'ammo_box') { state.inv.ammo += 8; toast('+8 патронов'); sfx.pick(); }
    else if (id === 'repair') {
      let best = null, bd = 170 * 170;
      for (const s of state.structs) {
        if (s.hp >= s.maxHp) continue;
        const dx = (s.x + 0.5) * TILE - player.x, dy = (s.y + 0.5) * TILE - player.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; best = s; }
      }
      if (!best) { toast('Рядом нет повреждённых построек'); state.inv.wood += 1; state.inv.scrap += 1; return; }
      best.hp = Math.min(best.maxHp, best.hp + 80);
      toast('🔧 Починено: +80 HP');
      sfx.build();
    }
    else if (id === 'cloth_armor' || id === 'iron_armor') {
      state.armor = { type: id, reduce: it.armor };
      toast('🛡 ' + it.n + ' надета (−' + Math.round(it.armor * 100) + '% урона)');
      sfx.pick();
    }
    renderBuildList(); updateHUD();
  }
  function renderBuildList() {
    dom.buildList.innerHTML = '';
    for (const id in ITEMS) {
      const it = ITEMS[id];
      if (it.hidden) continue;   // этап2: служебные структуры (car_wreck) не крафтятся
      if (it.cat !== state.cat) continue;
      const cost = costOf(id);
      const needStation = it.req && !hasStation(id);
      const b = document.createElement('button');
      b.className = 'card' + (state.build && state.build.item === id ? ' on' : '') +
        (canAfford(cost) && !needStation ? '' : ' poor');
      const reqTxt = it.req
        ? (needStation ? '<div class="req">🔧 Нужна: ' + ITEMS[it.req].n + '</div>' : '<div class="req ok">✓ есть: ' + ITEMS[it.req].n + '</div>')
        : '';
      b.innerHTML = '<div class="cname">' + it.n + '</div><div class="cdesc">' + it.d + '</div>' +
        reqTxt + '<div class="costs">' + costHtml(cost) + '</div>' +
        (it.use ? '<span class="cact">Использовать</span>' : '<span class="cact">Построить →</span>');
      // рисованная иконка предмета
      const ic = document.createElement('canvas');
      ic.className = 'cicon';
      ic.width = 80; ic.height = 80;
      ic.style.width = '40px'; ic.style.height = '40px';
      ART.drawIcon(ic.getContext('2d'), id, 80);
      b.appendChild(ic);
      b.onclick = () => {
        if (it.use) { useItem(id); return; }
        if (needStation) { toast('🔧 Сначала построй: ' + ITEMS[it.req].n); return; }
        const miss = missingOf(id);
        if (miss.length && !(state.build && state.build.item === id)) {
          toast('Не хватает: ' + miss.join(', '));
        }
        state.erase = false;
        state.build = state.build && state.build.item === id ? null : { item: id };
        dom.btnEraseTool.classList.remove('on');
        renderBuildList();
        if (state.build) closeSheet();
        updateHint();
      };
      dom.buildList.appendChild(b);
    }
  }
  function updateHint() {
    if (state.erase) {
      dom.buildHint.textContent = '🧹 Снос: коснись постройки — вернётся половина ресурсов';
      dom.buildBarText.textContent = '🧹 Снос: коснись постройки';
      dom.buildBar.classList.remove('hidden');
      return;
    }
    if (!state.build) {
      dom.buildHint.textContent = 'Выберите предмет';
      dom.buildBar.classList.add('hidden');
      return;
    }
    const it = ITEMS[state.build.item];
    const gc = state.ghostCell;
    const line = costLine(state.build.item, gc && gc.x !== undefined ? gc.x : undefined, gc && gc.y !== undefined ? gc.y : undefined);
    dom.buildHint.textContent = '🛠 ' + it.n + ' — ' + line + ' — коснись карты' + (it.cat === 'walls' ? ' (можно тянуть штрихом)' : '');
    dom.buildBarText.textContent = '🛠 ' + it.n + ' · ' + line;
    dom.buildBar.classList.remove('hidden');
  }
  function openBuild() {
    if (preAct1()) { toast('🛠 Артём пока не умеет строить — это придёт по ходу истории', 2800); return; }   // р1.18
    dom.buildPanel.classList.remove('hidden');
    renderTabs(); renderBuildList(); updateHint();
  }
  /* р1.32: верстак в хижине — крафт СНАРЯЖЕНИЯ, стройка стен из дома нелогична (юзер) */
  function openHouseCraft() {
    state.houseCraft = true;
    state.houseCraftPrevCat = state.cat;
    state.cat = 'gear';
    openBuild();
    dom.buildTabs.classList.add('hidden');   // табы построек не показываем
    if (dom.btnEraseTool) dom.btnEraseTool.classList.add('hidden');   // снос в верстаке неуместен
  }
  function closeBuild() {
    dom.buildPanel.classList.add('hidden');
    state.build = null; state.erase = false; state.paintCells = null;
    /* р1.32: верстак-крафт сброшен — прежняя вкладка возвращается */
    if (state.houseCraft && state.houseCraftPrevCat) state.cat = state.houseCraftPrevCat;
    state.houseCraft = false;
    dom.buildTabs.classList.remove('hidden');
    if (dom.btnEraseTool) dom.btnEraseTool.classList.remove('hidden');
    dom.btnEraseTool.classList.remove('on');
    renderBuildList(); updateHint();
  }
  function closeSheet() { dom.buildPanel.classList.add('hidden'); }

  /* ==================== ВВОД ==================== */
  function setupJoy() {
    const base = dom.joy, knob = dom.joyKnob;
    let id = null, cx = 0, cy = 0;
    const R = 46;
    const start = e => {
      const rect = base.getBoundingClientRect();
      cx = rect.left + rect.width / 2; cy = rect.top + rect.height / 2;
      id = e.pointerId;
      try { base.setPointerCapture(id); } catch (err) { }   // р1.27: синтетические указатели/WebView — без активного pointer бросает
      move(e);
    };
    const move = e => {
      if (id !== e.pointerId) return;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      input.joy.x = dx / R; input.joy.y = dy / R;
      state.moveTarget = null;
    };
    const end = e => {
      if (id !== e.pointerId) return;
      id = null; knob.style.transform = ''; input.joy.x = 0; input.joy.y = 0;
    };
    base.addEventListener('pointerdown', start);
    base.addEventListener('pointermove', move);
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
  }

  function worldCell(e) {
    const rect = canvas.getBoundingClientRect();
    const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, zoomNow());
    return { x: Math.floor(w.x / TILE), y: Math.floor(w.y / TILE), wx: w.x, wy: w.y };
  }

  function setupCanvas() {
    let down = false, startCell = null, lastCell = null, moved = 0, downX = 0, downY = 0;
    canvas.addEventListener('pointerdown', e => {
      down = true; moved = 0; downX = e.clientX; downY = e.clientY;
      const c = worldCell(e);
      startCell = { x: c.x, y: c.y }; lastCell = startCell;
      state.ghostCell = startCell;
      state.paintCells = [startCell];
    });
    canvas.addEventListener('pointermove', e => {
      const c = worldCell(e);
      state.ghostCell = { x: c.x, y: c.y };
      if (state.build) updateHint();   // minor-p4: цена со скидкой ауры Стройки на живой клетке
      if (down) {
        moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY));
        if (state.build && ITEMS[state.build.item] && ITEMS[state.build.item].cat === 'walls') {
          lastCell = { x: c.x, y: c.y };
          state.paintCells = lineCells(startCell.x, startCell.y, lastCell.x, lastCell.y).map(c => ({ x: c[0], y: c[1] }));
        }
      }
    });
    canvas.addEventListener('pointerup', e => {
      down = false;
      const c = worldCell(e);
      // тап по луту/торговцу/записке — подбираем/торгуем/читаем (даже если включён режим постройки);
      // р1.35: ЛУТ — высший приоритет (юзер: тап по хабару открывал Лазарева, стоявшего рядом)
      if (moved < 14) {
        const lt = nearestLoot(c.wx, c.wy, pickupRadius());
        if (lt) { pickLoot(lt); return; }
        const nn = state.npcs.find(n => dist(n.x, n.y, c.wx, c.wy) < 62);
        if (nn) { nn.id === 'krosh' && !state.campaign.traderMet ? kroshDialog() : npcDialog(nn); return; }
        /* Э4: тап по лаборатории вблизи — окно исследований */
        const lb = state.structs.find(s => s.type === 'lab' && Math.abs((s.x + .5) * TILE - c.wx) < TILE * 0.9 && Math.abs((s.y + .5) * TILE - c.wy) < TILE * 0.9);
        if (lb && dist(player.x, player.y, (lb.x + .5) * TILE, (lb.y + .5) * TILE) < 3.4 * TILE) { openLab(); return; }
        /* Э4: тап по дикому — диалог спасения */
        const ww = state.wilds.find(w => dist(w.x, w.y, c.wx, c.wy) < 62);
        if (ww) { wildDialog(ww); return; }
        /* Э4: тап по отправленному в лагерь — благодарность */
        if (state.campSaved.length && traders()[0]) {
          const ci = state.campSaved.findIndex((cc, i) => {
            const cp = campSavedPos(i);
            return cp && dist(cp.x, cp.y, c.wx, c.wy) < 62;
          });
          if (ci >= 0) { campDialog(state.campSaved[ci]); return; }
        }
        const pp = nearestProp(c.wx, c.wy, 80);
        if (pp) { tapProp(pp); return; }
        const cw = state.structs.find(s => s.type === 'car_wreck' &&
          Math.abs((s.x + .5) * TILE - c.wx) < 52 && Math.abs((s.y + .5) * TILE - c.wy) < 52);
        if (cw) { openCarHub(); return; }
        /* р1.23: тап по хижине вблизи — войти внутрь (дверь снизу, не дальше 4 клеток) */
        const hu = state.structs.find(s => s.type === 'hut' && Math.abs((s.x + .5) * TILE - c.wx) < 3.4 * TILE);
        if (hu && Math.hypot(player.x - basePos().x, player.y - (basePos().y + 3 * TILE)) < 4.4 * TILE) { enterHouse(); return; }
        /* Э4: тап по медпункту (любая часть 2×2) вблизи — окно крафта/коек */
        const ms = state.structs.find(s => (s.type === 'medpost' || s.type === 'medpost_part') &&
          Math.abs((s.x + .5) * TILE - c.wx) < TILE * 0.9 && Math.abs((s.y + .5) * TILE - c.wy) < TILE * 0.9);
        if (ms) {
          const mpAnchor = ms.type === 'medpost' ? ms
            : state.structs.find(m2 => m2.type === 'medpost' && Math.abs(m2.x - ms.x) <= 1 && Math.abs(m2.y - ms.y) <= 1) || ms;
          if (dist(player.x, player.y, (mpAnchor.x + .5) * TILE, (mpAnchor.y + .5) * TILE) < 4.4 * TILE) { openMedpost(); return; }
        }
        /* Э5: тап по Торговому посту вблизи — стационарная лавка (радиус как у лаборатории) */
        const po = state.structs.find(s => s.type === 'trade_post' &&
          Math.abs((s.x + .5) * TILE - c.wx) < TILE * 0.9 && Math.abs((s.y + .5) * TILE - c.wy) < TILE * 0.9);
        if (po && dist(player.x, player.y, (po.x + .5) * TILE, (po.y + .5) * TILE) < 3.4 * TILE) { openTrade(postTrader(po)); return; }
        const tr = nearestTrader(c.wx, c.wy, 62);
        if (tr) { openTrade(tr); return; }
        const nt = nearestNote(c.wx, c.wy, 62);
        if (nt) { openNote(nt); return; }
      }
      if (state.build) {
        const it = ITEMS[state.build.item];
        const cells = (it.cat === 'walls' && moved > 12)
          ? lineCells(startCell.x, startCell.y, c.x, c.y)
          : [[c.x, c.y]];
        let done = 0, miss = null, reason = '';
        for (const cc of cells) {
          if (tryPlace(state.build.item, cc[0], cc[1])) { done++; continue; }
          const m = missingOf(state.build.item);
          if (m.length) { miss = m; break; }
          if (structAt(cc[0], cc[1])) { reason = 'Тут уже стоит постройка'; break; }
          if (noteAtCell(cc[0], cc[1])) { reason = 'Здесь лежит записка — сначала прочитай'; break; }
          if (pileAt(cc[0], cc[1])) { reason = 'Тут ресурсы — сначала собери их'; break; }
          if (!cellInRange(cc[0], cc[1])) { reason = 'Слишком далеко — подойди ближе'; break; }
          reason = 'Не получилось поставить';
        }
        if (done) {
          toast('✓ ' + it.n + (done > 1 ? ' ×' + done : ''));
          /* ГФ18: одноразовые постройки (не стены) — призрак гаснет после постановки,
             иначе зелёный каркас «висит» на карте и читается как непонятный квадрат (юзер) */
          if (it.cat !== 'walls') { state.build = null; state.paintCells = null; updateHint(); }
        }
        else if (miss) toast('Не хватает: ' + miss.join(', '));
        else toast(reason || 'Не получилось поставить');
        state.paintCells = null;
        renderBuildList();
        return;
      }
      if (state.erase) {
        const s = structAt(c.x, c.y);
        if (s) {
          /* р1.9: остов — хаб кампании, случайный снос ластиком терял базу навсегда */
          if (s.type === 'car_wreck') { toast('🏠 Это твой дом. Остов не сносится'); return; }
          /* р1.44: медпункт-семейство рефандится целиком в removeStruct (здание 2×2) */
          if (s.type !== 'medpost' && s.type !== 'medpost_part') refund(ITEMS[s.type].cost, 0.5);
          removeStruct(s);
          toast('Снесено');
        }
        return;
      }
      // обычный тап: собрать ресурс или идти
      if (moved < 14) {
        const p = nearestPile(c.wx, c.wy, 60);
        if (p) { hitPile(p); return; }
        state.moveTarget = { x: c.wx, y: c.wy };
      }
    });
    canvas.addEventListener('pointercancel', () => { down = false; state.paintCells = null; });
  }

  function setupButtons() {
    const hold = (el, onDown, onUp) => {
      el.addEventListener('pointerdown', e => { e.preventDefault(); onDown(); });
      el.addEventListener('pointerup', e => { e.preventDefault(); if (onUp) onUp(); });
      el.addEventListener('pointerleave', () => { if (onUp) onUp(); });
    };
    hold(dom.btnAttack, () => { input.attack = true; dom.btnAttack.classList.add('active'); },
      () => { input.attack = false; dom.btnAttack.classList.remove('active'); });
    hold(dom.btnHarvest, () => { input.harvest = true; harvest(); }, () => { input.harvest = false; state.harvestT = 0; });
    /* р1.32: в доме кнопка Крафт = верстак (снаряжение), а не стройка стен */
    dom.btnCraft.onclick = () => {
      const inHouse = dom.houseOverlay && !dom.houseOverlay.classList.contains('hidden');
      if (dom.buildPanel.classList.contains('hidden')) { inHouse ? openHouseCraft() : openBuild(); }
      else closeBuild();
    };
    dom.btnCloseBuild.onclick = closeBuild;
    /* Э4: медпункт — крафт препаратов */
    if (dom.btnCloseMed) dom.btnCloseMed.onclick = closeMedpost;
    /* р1.50: тоггл ресурсов + пункт меню «Ресурсы» */
    if (dom.btnInvToggle) dom.btnInvToggle.onclick = () => { state.invCollapsed = !state.invCollapsed; updateHUD(); };
    if (dom.btnResMenu) dom.btnResMenu.onclick = () => { state.invCollapsed = false; updateHUD(); dom.menuOverlay.classList.add('hidden'); };
    if (dom.btnCraftAntib) dom.btnCraftAntib.onclick = () => medCraft('antibiotic');
    if (dom.btnCraftSerum) dom.btnCraftSerum.onclick = () => medCraft('serum');
    if (dom.btnCraftMedkit) dom.btnCraftMedkit.onclick = () => medCraft('medkit');   // р1.47
    dom.btnEraseTool.onclick = () => {
      state.erase = !state.erase;
      state.build = null;
      dom.btnEraseTool.classList.toggle('on', state.erase);
      if (state.erase) { closeSheet(); toast('🧹 Режим сноса'); }
      updateHint();
    };
    dom.btnCancelBuild.onclick = () => {
      state.build = null; state.erase = false; state.paintCells = null;
      dom.btnEraseTool.classList.remove('on');
      updateHint();
    };
  }
  function closeBuildSilently() {
    dom.buildPanel.classList.add('hidden');
    state.paintCells = null;
  }
  /* Скрытый отладочный канал для автотестов */
  function showSwVersion() {
    const el2 = document.getElementById('swVer');
    if (el2) el2.textContent = CACHE_LABEL;
  }
  function initDebug() {
    const d = document.createElement('div');
    d.id = 'dbg'; d.style.display = 'none';
    document.body.appendChild(d);
  }
  function dumpDebug() { showSwVersion();
    const d = $('dbg');
    if (!d) return;
    d.textContent = JSON.stringify({
      started: state.started, day: state.day, wave: state.wave, kills: state.kills,
      structs: state.structs.length, occ: state.occ.size, zombies: state.zombies.length,
      build: state.build ? state.build.item : null, erase: state.erase,
      wood: state.inv.wood, scrap: state.inv.scrap, elec: state.inv.elec, ammo: state.inv.ammo, food: state.inv.food,
      hp: Math.round(player.hp), hunger: Math.round(player.food),
      px: Math.round(player.x), py: Math.round(player.y),
      gen: state.net.gen, use: state.net.use, energy: Math.round(state.net.energy), cap: state.net.cap,
      notes: state.notes.length, found: foundCount()
    });
  }

  /* ==================== СОХРАНЕНИЕ ==================== */
  function save() {
    try {
      const data = {
        v: 12, w: WORLD_W, seed: state.seed, day: state.day, time: state.time, wave: state.wave, kills: state.kills,
        inv: state.inv, cls: state.cls, xp: state.xp, level: state.level,
        armor: state.armor,
        bonusApplied: state.bonusApplied,
        found: state.found,
        radio: state.radio, met: state.met,
        meet: state.meet,
        equip: state.equip, bag: state.bag, lootN: state.lootN,   // лут на земле не сохраняется (теряется при выходе) — осознанно
        skills: state.skills, sp: state.sp,   // R2: навыки (abcd/energyDebt/drone — транзиент, не сохраняются)
        traits: state.traits, tp: state.tp,   // этап1/5: характеристики и очки черт
        perks: state.perks, npcs: state.npcs, campaign: state.campaign,   // этап1/5: перки, NPC, флаги кампании
        patients: state.patients,   // Э4: пациенты медпункта
        wilds: state.wilds.map(w => ({ id: w.id, x: w.x, y: w.y, st: w.st, hp: w.hp, maxHp: w.maxHp, ph: w.ph, name: w.name, face: w.face || 0 })),
        wildT: state.wildT, wildN: state.wildN,   // Э4: таймер/счётчик спавна диких (детерминизм)
        campSaved: state.campSaved,   // Э4: отправленные в котельную
        lab: state.lab,   // Э4: исследования лаборатории
        props: state.props.map(p => ({ id: p.id, x: p.x, y: p.y, kind: p.kind, used: !!p.used })),   // этап2: пропсы пролога
        gold: state.gold,   // R3: монеты
        rep: state.rep,   // Э5: репутация лагеря { camp }
        campDeliver: state.campDeliver,   // Э5: дневной лимит передач — иначе перезагрузка = ферма репутации
        buyN: state.buyN,   // R3: счётчик покупок талисмана — держит id уникальными между сессиями
        notes: state.notes.map(n => ({ id: n.id, cx: n.cx, cy: n.cy })),
        player: { x: player.x, y: player.y, hp: player.hp, food: player.food, maxHp: player.maxHp },
        structs: state.structs.map(s => ({ t: s.type, x: s.x, y: s.y, hp: s.hp, e: s.energy || 0 })),
        // d — остаток до восстановления точки (в секундах), а не абсолютное время
        piles: state.piles.map(p => ({ x: p.x, y: p.y, t: p.t, hp: p.hp, d: p.dead ? Math.max(0, p.dead - state.t) : 0 }))
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      toast('💾 Сохранено');
    } catch (e) { toast('Не удалось сохранить'); }
  }
  function hasSave() {
    try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
  }
  function load() {
    let data;
    try { data = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return false; }
    /* ЛЕГАСИ-СЕЙВЫ УДАЛЕНЫ (2026-12-29): принимаем только текущий формат v12.
       Старый сейв → новая игра с пролога. Никаких миграций v1..v11 — источник багов (NaN, потерянная хижина). */
    if (!data || data.v !== 12) return false;
    state.seed = data.seed || state.seed;
    /* р1.20: сектор Акта 1 — мир генерируется по своему сиду; campaign нужен generateWorld'у */
    state.campaign = data.campaign || {};
    /* Э5: пороги репутации живут в кампании */
    if (!state.campaign.repTiers) state.campaign.repTiers = {};
    if (state.campaign.sector === 'act1' && state.campaign.act1Seed) state.seed = state.campaign.act1Seed;
    generateWorld(state.seed);
    /* р1.29: живой торговец восстанавливается из флага (позиция детерминирована сидом) */
    if (state.campaign.traderMet && !state.campTrader) state.campTrader = { hp: 150, maxHp: 150, shootT: 0, dead: false, hidden: false };
    state.day = data.day || 1; state.time = data.time || 60; state.wave = data.wave || 0; state.kills = data.kills || 0;
    state.inv = Object.assign({ wood: 0, scrap: 0, elec: 0, food: 0, ammo: 0 }, data.inv || {});
    state.cls = CLASSES[data.cls] ? data.cls : 'survivor';
    state.xp = data.xp || 0; state.level = data.level || 1;
    state.armor = data.armor || null;
    state.bonusApplied = !!data.bonusApplied;
    state.found = data.found || {};
    state.radio = !!data.radio;
    state.met = !!data.met;
    state.meet = data.meet || null;
    state.equip = data.equip || { weapon: null, armor: null, trinket: null };
    state.bag = data.bag || [];
    state.lootN = data.lootN || 0;
    state.skills = data.skills || { combat: 0, survival: 0, tech: 0 };   // R2
    state.sp = data.sp || 0;   // R2
    state.gold = data.gold || 0;   // R3
    /* Э5: репутация и дневной лимит передач; у v11 их нет — дефолты */
    state.rep = { camp: (data.rep && data.rep.camp) || 0 };
    state.campDeliver = data.campDeliver || { day: state.day, n: 0 };
    if (state.campDeliver.day !== state.day) state.campDeliver = { day: state.day, n: 0 };
    state.campAlly = null;   // Э5: союзник — транзиент, старый объект не должен протечь в загруженную сессию
    state.buyN = data.buyN || 0;   // R3: без него повторная покупка даст дубликат id талисмана
    /* этап1/5: RPG-поля кампании */
    state.traits = data.traits || { STR: 1, PER: 1, END: 1, CHA: 1, INT: 1 };
    state.tp = data.tp || 0;
    state.perks = data.perks || {};
    state.npcs = data.npcs || [];
    state.patients = data.patients || [];   // Э4: пациенты медпункта
    state.wilds = data.wilds || []; state.wildT = data.wildT || 45; state.wildN = data.wildN || 0;   // Э4: дикие
    state.campSaved = data.campSaved || [];   // Э4: отправленные в котельную
    state.lab = data.lab || { virus: 0, vaccine: 0 };   // Э4: лаборатория
    /* р1.20: campaign уже присвоен выше (до generateWorld — мир зависит от сектора) */
    if (!state.campaign.act1) state.meet = null;   // р1.11: точка встречи/костёр — только с Актом 1
    state.props = (data.props || []).map(p => ({ id: p.id, x: p.x, y: p.y, kind: p.kind, used: !!p.used }));
    if (prologueActive() && state.campaign.prologue.scene === 1) state.campaign.prologue.scene = 0;   // р1.2: сцена 1 слита с поездкой
    if (prologueActive()) document.body.classList.add('in-prologue');   // р1.33: кнопки скрыты и после загрузки
    if (!prologueActive() && !state.campaign.lazarus) state.props = [];
    if (!prologueActive() && state.campaign.lazarus === 'left') {
      const c = carPos(); addDecal(c.x, c.y, 26, '#5a2a22');   // пятно на месте аварии персистентно по флагу
    }
    state.notes = [];
    if (data.player) {
      player.x = data.player.x; player.y = data.player.y;
      player.hp = data.player.hp; player.food = data.player.food;
      if (data.player.maxHp) player.maxHp = data.player.maxHp;
    }
    state.structs = []; state.occ.clear();
    for (const s of data.structs || []) {
      if (!ITEMS[s.t]) continue;
      const ns = addStruct(s.t, s.x, s.y, 1);
      ns.hp = s.hp; ns.energy = s.e || 0;
    }
    /* ГФ9: гарантия базы — если Акт 1 (сектор или legacy-флаг act1), а хижины нет (снесена зомби/потерялась в сейве) —
       восстанавливаем сруб 3×3 в центре, иначе база пустая навсегда (структуры затираются при load) */
    if (state.campaign && (state.campaign.sector === 'act1' || state.campaign.act1) && !state.structs.some(s => s.type === 'hut')) {
      addStruct('hut', CX, CY, 1);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || structAt(CX + dx, CY + dy)) continue;
        addStruct('hut_part', CX + dx, CY + dy, 1);
      }
      state.campaign.hut = { cx: CX, cy: CY };
      state.campaign.sector = 'act1';
    }
    /* р1.44: у медпункта 2×2 блокираторы пересоздаются при загрузке (в сейве только якорь) */
    for (const mp of state.structs.filter(s => s.type === 'medpost')) {
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) {
        const nx = mp.x + dx, ny = mp.y + dy;
        if (!structAt(nx, ny)) {
          const p2 = addStruct('medpost_part', nx, ny, 1);
          p2.hp = hpOf('medpost_part'); p2.maxHp = p2.hp;
        }
      }
    }
    if (data.piles) {
      for (const p of data.piles) {
        const ex = state.piles.find(q => q.x === p.x && q.y === p.y && q.t === p.t);
        if (ex) {
          ex.hp = p.hp;
          ex.dead = p.d ? state.t + p.d : 0;
        }
      }
    }
    // записки: восстанавливаем их места, добираем новые (например, если сменился день)
    if (data.notes) {
      for (const n of data.notes) {
        if (!noteDef(n.id) || state.found[n.id]) continue;
        if (state.notes.some(q => q.id === n.id)) continue;
        state.notes.push({
          id: n.id, cx: n.cx, cy: n.cy,
          x: (n.cx + 0.5) * TILE, y: (n.cy + 0.5) * TILE
        });
      }
    }
    syncNotes();
    renderJournal();
    return true;
  }
  function resetGame() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    state.day = 1; state.time = 60; state.wave = 0; state.kills = 0; state.t = 0;
    state.inv = { wood: 30, scrap: 25, elec: 2, food: 8, ammo: 30, cloth: 0, alloy: 0, isotope: 0, chem: 0 };
    state.zombies = []; state.bullets = []; state.parts = []; state.floats = [];
    state.decals = []; state.corpses = []; state.flashes = []; state.casings = [];   // V: транзиент
    state.hitStop = 0; state.hitZoom = 0;
    state.leaves = []; state.dust = [];
    state.xp = 0; state.level = 1; state.armor = null;
    state.bonusApplied = false;   // р1.49: строка вернулась (попала в удаление bike-блока)
    state.found = {};
    state.radio = false; state.meet = null; state.met = false;
    state.notes = [];
    state.loot = []; state.lootN = 0;   // новая игра: чистая цепочка роллов лута
    state.equip = { weapon: null, armor: null, trinket: null }; state.bag = [];  // R1: слоты и сумка пусты
    state.sp = 0; state.skills = { combat: 0, survival: 0, tech: 0 };   // R2: навыки сброшены
    state.traits = { STR: 1, PER: 1, END: 1, CHA: 1, INT: 1 }; state.tp = 0;   // этап1: черты сброшены
    state.perks = {}; state.npcs = []; state.patients = [];   // этап1: перки, NPC; Э4: пациенты
    state.wilds = []; state.wildT = 45; state.wildN = 0;   // Э4: дикие заражённые (спавн через ~45 с игровых после Акта 1)
    state.campSaved = [];   // Э4: отправленные в котельную
    state.lab = { virus: 0, vaccine: 0 };   // Э4: лаборатория
    state.campaign = newCampaign(); state.props = [];   // этап2: кампания — новая игра всегда с пролога (сцена 0)
    state.gold = 0;   // R3: монеты сброшены
    state.rep = { camp: 0 }; state.campDeliver = { day: 1, n: 0 }; state.campAlly = null;   // Э5: репутация/лимит/союзник
    state.buyN = 0;   // R3: счётчик покупок сброшен (сумка пуста)
    state.abcd = { dash: 0, heal: 0, drone: 0 }; state.drone = null;    // R2: умения сброшены
    state.energyDebt = 0;   // R2: энергодолг — транзиент, в save() не пишется
    player.maxHp = 100; player.hp = 100; player.food = 100;
    player.dashT = 0;   // R2: рывок не должен переживать рестарт
    generateWorld(state.seed);
    if (state.campaign.prologue) {   // этап2/р1.2: сцена 0 — поездка, машина уже на трассе
      state.time = DAY_LEN + 40;
      player.x = RIDE_X0; player.y = CY * TILE + TILE * 0.05;
      updateProObj();   // р1.17: строка задачи с первого кадра пролога
      document.body.classList.add('in-prologue');   // р1.33: кнопки скрыты с первого кадра
    }
    applyClassBonuses();
    renderJournal();
    updateHUD();
    updateProTip();
    toast('Новая игра');
  }

  function gameOver() {
    if (state.over) return;
    state.over = true;
    dom.overStats.innerHTML = 'Дней прожито: <b>' + state.day + '</b><br>Убито зомби: <b>' + state.kills +
      '</b><br>Волн пережито: <b>' + state.wave + '</b>';
    dom.overOverlay.classList.remove('hidden');
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  }

  /* ==================== ГЛАВНЫЙ ЦИКЛ ==================== */
  let last = performance.now();
  function hitStopScale(rawDt) {   // V: множитель dt при стоп-кадре (0.15 → плавный возврат к 1)
    if (state.hitStop <= 0) return 1;
    const k = Math.min(1, state.hitStop / HIT_STOP_T);
    return HIT_STOP_SCALE + (1 - HIT_STOP_SCALE) * (1 - k);
  }
  /* V: кино-слой — чистые функции (экспортируются для тестов) */
  function grainShift(t) {   // детерминированный сдвиг зерна от времени
    const r = seededRnd(Math.floor(t * 61.8) + 777)();
    return { x: Math.floor(r * 128), y: Math.floor(r * 128) };
  }
  function grainAlpha(n) { return n > 0.5 ? 0.08 : 0.05; }
  function zoomCurve(k) { return 1 + 0.06 * Math.sin(k * Math.PI); }
  function loop(nowMs) {
    requestAnimationFrame(loop);
    let dt = (nowMs - last) / 1000; last = nowMs;
    if (dt > 0.05) dt = 0.05;
    if (state.started && !state.paused && !state.over) {
      state.hitStop = Math.max(0, state.hitStop - dt);   // V: таймеры кино — по реальному времени
      state.hitZoom = Math.max(0, state.hitZoom - dt);
      dt *= hitStopScale(dt);
      state.t += dt;
      updatePlayer(dt);
      updateZombies(dt);
      updateBullets(dt);
      updateStructures(dt);
      updatePower(dt);
      updateWaves(dt);
      if (!prologueActive()) { npcTick(dt); updateTrader(dt); campAllyTick(dt); wildTick(dt); campSavedTick(); labTick(dt); }   // Этап 3/р1.29/Э4: спутник + торговец + дикие + лагерь + лаборатория
      updateParts(dt);
      updateAmbient(dt);
      updateWeather(dt);
      updateAbilities(dt);
      if (state.radio && state.meet && !state.met) {
        const mdx = player.x - (state.meet.cx + 0.5) * TILE;
        const mdy = player.y - (state.meet.cy + 0.5) * TILE;
        if (mdx * mdx + mdy * mdy < (2 * TILE) * (2 * TILE)) showEpilogue();
      }
      state.flash = Math.max(0, state.flash - dt * 1.1);
      const nightNow = isNight();
      const regNow = state.region;
      sfx.ambTick(dt,
        weatherAmt('rain'), weatherAmt('fog'), ART.windAt(player.x, player.y, state.t),
        nightNow, weatherAmt('clear'), regNow);
      regrowPiles();
      updateCamera(dt);
    }
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.1; updateHUD(); dumpDebug(); }
    render();
  }
  let hudT = 0, hudTick = 0;

  /* ==================== СТАРТ ==================== */
  function init() {
    resize();
    initDebug();
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', e => {
      keys[e.key.toLowerCase()] = true;
      if (e.key === ' ') { e.preventDefault(); input.attack = true; }
      if (e.key.toLowerCase() === 'e') harvest();
      if (e.key.toLowerCase() === 'b') dom.buildPanel.classList.contains('hidden') ? openBuild() : closeBuild();
      if (e.key === '1') ability('dash');                      // хотбар умений с клавиатуры
      else if (e.key === '2') ability('heal');
      else if (e.key === '3') ability('drone');
      if (e.key === 'Escape') { closeDialog(); closeNpcs(); closeBuild(); dom.menuOverlay.classList.add('hidden'); dom.helpOverlay.classList.add('hidden'); closeFinale(); closeLetter(); closeJournal(); closeChar(); closeSkills(); closeTrade(); closeMedpost(); closeLab(); }
    });
    window.addEventListener('keyup', e => {
      keys[e.key.toLowerCase()] = false;
      if (e.key === ' ') input.attack = false;
    });
    window.addEventListener('blur', () => { input.attack = false; input.harvest = false; input.joy.x = 0; input.joy.y = 0; });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { state.paused = true; try { localStorage.setItem(SAVE_KEY + '_auto', localStorage.getItem(SAVE_KEY)); } catch (e) {} }
      else state.paused = readingOpen();
    });

    setupJoy(); setupCanvas(); setupButtons();
    renderClassPick();
    renderJournal();

    dom.btnStart.onclick = () => {
      sfx.init();
      if (!prologueActive()) resetGame();   // этап2: «Начать» при активном сейве = новая игра → пролог
      applyClassBonuses();
      dom.startOverlay.classList.add('hidden');
      state.started = true; state.paused = false;
      last = performance.now();
    };
    dom.btnContinue.onclick = () => {
      sfx.init();
      if (!load()) { toast('Сохранение не найдено'); return; }
      dom.startOverlay.classList.add('hidden');
      state.started = true; state.paused = false;
      last = performance.now();
      toast('Загружено сохранение');
    };
    dom.btnContinue.style.display = hasSave() ? '' : 'none';

    dom.btnMenu.onclick = () => dom.menuOverlay.classList.remove('hidden');
    dom.btnHelp.onclick = () => dom.helpOverlay.classList.remove('hidden');
    if (dom.btnStartHelp) dom.btnStartHelp.onclick = () => dom.helpOverlay.classList.remove('hidden');
    dom.btnCloseHelp.onclick = () => dom.helpOverlay.classList.add('hidden');
    dom.btnMenuHelp.onclick = () => { dom.menuOverlay.classList.add('hidden'); dom.helpOverlay.classList.remove('hidden'); };
    if (dom.btnJournal) dom.btnJournal.onclick = () => openJournal();
    /* р1.20: карта Лазарева — переоткрыть из меню до Акта 1 */
    if (dom.btnHutMap) dom.btnHutMap.onclick = () => { dom.menuOverlay.classList.add('hidden'); openHutMap(); };
    if (dom.btnCloseMap) dom.btnCloseMap.onclick = closeHutMap;
    if (dom.mapCanvas) dom.mapCanvas.addEventListener('click', mapTap);
    /* р1.23: интерьер хижины */
    if (dom.btnExitHouse) dom.btnExitHouse.onclick = exitHouse;
    if (dom.houseCanvas) dom.houseCanvas.addEventListener('click', houseTap);
    if (dom.btnCloseJournal) dom.btnCloseJournal.onclick = () => closeJournal();
    if (dom.noteChip) dom.noteChip.onclick = () => openJournal();
    if (dom.btnCloseLetter) dom.btnCloseLetter.onclick = () => closeLetter();
    if (dom.btnChar) dom.btnChar.onclick = () => openChar();
    if (dom.btnCloseChar) dom.btnCloseChar.onclick = () => closeChar();
    if (dom.levelLabel) { dom.levelLabel.classList.add('tappable'); dom.levelLabel.onclick = () => openSkills(); }
    if (dom.btnCloseSkills) dom.btnCloseSkills.onclick = () => closeSkills();
    if (dom.btnCloseTrade) dom.btnCloseTrade.onclick = () => closeTrade();   // R3
    if (dom.skDash) dom.skDash.onclick = () => ability('dash');
    if (dom.skHeal) dom.skHeal.onclick = () => ability('heal');
    if (dom.skDrone) dom.skDrone.onclick = () => ability('drone');
    if (dom.btnCloseFinale) dom.btnCloseFinale.onclick = () => closeFinale();
    if (dom.letterOverlay) dom.letterOverlay.onclick = e => { if (e.target === dom.letterOverlay) closeLetter(); };
    dom.btnResume.onclick = () => dom.menuOverlay.classList.add('hidden');
    if (dom.btnNpcs) dom.btnNpcs.onclick = () => openNpcs();
    if (dom.btnCloseNpcs) dom.btnCloseNpcs.onclick = () => closeNpcs();
    /* р1.7: hpMeter-тап убран — бинт применяется из инвентаря одним тапом */
    dom.btnSave.onclick = () => save();
    dom.btnReset.onclick = () => { dom.menuOverlay.classList.add('hidden'); resetGame(); };
    dom.btnRestart.onclick = () => { dom.overOverlay.classList.add('hidden'); resetGame(); state.over = false; };
    dom.btnSound.onclick = () => {
      sfx.on = !sfx.on;
      dom.btnSound.textContent = sfx.on ? '🔊' : '🔇';
      if (sfx.on) sfx.init();
    };

    if (!hasSave()) state.campaign = newCampaign();   // этап2: свежий запуск без сейва — новая игра всегда с пролога
    generateWorld(state.seed);
    if (state.campaign.prologue) {   // этап2/р1.2: сцена 0 — поездка (boot)
      state.time = DAY_LEN + 40;
      player.x = RIDE_X0; player.y = CY * TILE + TILE * 0.05;
    }
    /* Dev-режим для автотестов: ?dev=1 — много ресурсов и короткий цикл дня/ночи */
    if (/[?&]dev=1/.test(location.search)) {
      state.inv = { wood: 500, scrap: 500, elec: 200, food: 50, ammo: 200 };
      DAY_LEN = 22; NIGHT_LEN = 16; CYCLE = DAY_LEN + NIGHT_LEN;
      state.time = 12;
      devFast = true;
    }
    updateHUD();
    requestAnimationFrame(loop);

    // PWA
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  /* Отладочный доступ (используется автотестами, не влияет на игру) */
  window.__zs = { state, player, ITEMS, Z_TYPES, addStruct, tryPlace, spawnZombie, killZombie, cam, CLASSES, ART, regionAt, basePos,   // р1.19
    hitPile, regrowPiles, STORY, openNote, syncNotes, renderJournal, storyTotal, showEpilogue, closeFinale, weatherType, weatherAmt, segNow, sfx, LOOT,
    showDialog, closeDialog, tapProp, enterScene, prologueTick, useBandage, PRO_PANELS, openChar, closeChar, npcDialog, npcTick, spawnNpcDummy, openNpcs, closeNpcs, renderNpcs, NPC_DATA,   // этап2-3: пролог + NPC
    SKILLS, addXp, xpNeeded, skillAdd, abOpen, ability, ABILITY, dmgMul,
    TRAITS, TRAIT_KEYS, traitAdd, traitEff, strMul, perLootMul, chaMul, intMul, chaPrice, campPrice, priceOf,   // этап1/2; Э5: цена Кроша/поста
    CAMP_PERKS, perkAdd, perkOwned, perkReqOk,   // этап1/3
    renderSkills, openSkills, closeSkills, buildCost,
    get skills() { return state.skills; },
    get drone() { return state.drone; },
    get abcd() { return state.abcd; },
    meleeDmg, shotDmg, armorReduce, xpMul, speedMul, equipItem, takeOff, renderChar,
    sellItem, sellPrice, traders, buyGood, resetSkills, openTrade, closeTrade, GOLD_CHANCE, GOLD_MAX,   // R3
    POST_SHOP, postTrader,   // Э5: торговый пост — псевдо-торговец для лавки
    bagCap, LAZAR,   // этап1/4
    addDecal, addFlash, addCorpse, addParts,   // V: транзиент-визуал
    addBlood, addChips, materialOf, damageZombie,   // V2: кровь и щепки
    attack, addCasing,   // V3: стрельба, гильзы
    hitStopScale,   // V4: hit-stop
    grainShift, grainAlpha, zoomCurve,   // V9: кино-слой
    zoomNow, applyWorldZoom, zoomScreen, screenToWorld,   // V10: хит-zoom в матрице мира (без CSS-transform)
    inCone, flashlightOn,   // V5: фонарик
    spotAng, spotSlowFactor,   // V6: прожектор
    flick, lightSources, sunDir,   // V7: мерцание, цветной свет, тени
    get TILE() { return TILE; },
    get weather() { return weather; },
    get notes() { return state.notes; },
    get bag() { return state.bag; },
    get found() { return state.found; },
    get DAY_LEN() { return DAY_LEN; }, get CYCLE() { return CYCLE; }, get maxZ() { return maxZ(); },   // р1.9
    get miniMap() { return miniMap; },
    get mapMarker() { return mapMarker; },   // р1.20: для тестов карты
    useItem,   // р1.24: медикаменты
    updateHUD, buildInv,   // Э5: HUD/чипы — для проверок иконки монет и золота
    pxReady, houseCacheInfo,   // ГФ1: пиксельная хижина
    pxDbg: () => ({ pxLoaded, pxWorldLoaded, pxCarLoaded, pxPersLoaded, pxDecorLoaded, pxNpcLoaded, pxLootLoaded, houseOkCount: Object.keys(PX).filter(n => PX[n] && PX[n].ok).length, brokenNames: Object.keys(PX).filter(n => !PX[n] || !PX[n].ok) }),   // ГФ2/ГФ8: отладка атласов
    repCamp, repAdd, repTier, repName, REP_TIERS, save, load,   // Э5: репутация лагеря и сейв v12
    deliverLeft, deliverRes, DELIVER_MAX,   // Э5: передача излишков
    campAllyTick,   // Э5: союзник лагеря на реп 100
    exitPrologue, enterAct1, enterHouse, exitHouse, startHutQuest, houseTap,   // р1.27: отладочные хуки (тесты/браузер)
    generateWorld,   // Э4: прямой вызов генерации по фиксированному сиду (тесты)
    spawnWild, stabilizeWild, wildTick, damageWild,   // Э4: дикие заражённые
    renderMedpost, patientDayTick, giveSerum, removeStruct,   // Э4: лечение и разрушение (тесты/отладка)
    npcCap, offerStay, buildCost, renderNpcs, npcDialog,   // Э4/Э3: компаньоны и аура Стройки
    canPlace, missingOf, missingText, costLine, hasStation,   // Э4-отладка отказа постройки; minor-p4: gold/аура
    tryPlace, refund,   // Э4: прямая постройка и рефанд для тестов
    offerCamp, campSavedPos, campSavedTick, campDialog,   // Э4: отправленные в котельную
    wildDialog, kroshDialog,   // Э4/р1.22: диалоги для тестов
    acceptPatient, wildDies,   // Э4: доставка/гибель (тесты/отладка)
    labTick, renderLab, openLab, closeLab, virusDuration,   // Э4: лаборатория
    get house() { return HOUSE; },   // р1.27: позиция аватара в интерьере
    input,   // р1.27: прямой доступ к вводу (тесты/браузер-проверки)
    get WORLD_W() { return WORLD_W; }, get WORLD_H() { return WORLD_H; },
    get W() { return W; }, get H() { return H; } };   // Э5: размер вьюпорта — чтобы отладка камеры не делала NaN

  init();
})();
