/* Проверка опубликованной версии: маркеры новых механик на живом домене */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.argv[2] || 'https://vladimirqwerty.github.io/doroga-domoy';
const HERE = path.dirname(fileURLToPath(import.meta.url));
/* номер кэша берём из ЛОКАЛЬНОГО sw.js — проверка не протухает при смене версий */
const localCache = ((fs.readFileSync(path.join(HERE, '..', 'sw.js'), 'utf8').match(/CACHE\s*=\s*'([^']+)'/) || [])[1]) || '';

const get = async p => {
  const r = await fetch(BASE + p);
  if (!r.ok) throw new Error(p + ' → HTTP ' + r.status);
  return r.text();
};

const main = async () => {
  const [g, h, m, sw, css, art] = await Promise.all([
    get('/game.js'), get('/index.html'), get('/manifest.webmanifest'), get('/sw.js'), get('/styles.css'), get('/art.js')
  ]);
  const markers = {
    'game.js: классы': g.includes('const CLASSES'),
    'game.js: питомцев нет (2026-12-15)': !g.includes('const PETS') && !g.includes("cat: 'pets'"),
    'game.js: постройки (Э5)': g.includes("cat: 'builds'") && g.includes('trade_post:'),
    'game.js: заданий нет (р1.17)': !g.includes('const QUESTS') && !g.includes('questAdd'),
    'game.js: квест хижины (р1.19)': g.includes('function enterAct1') && g.includes('function startHutQuest'),
    'game.js: локации': g.includes('const REGIONS'),
    'game.js: рейдеры': g.includes("'raider'"),
    'game.js: станки': g.includes('power_st:') && g.includes('bench:') && g.includes('forge:'),
    'game.js: скутера нет (р1.53)': !g.includes('bike:'),
    'game.js: броня': g.includes('iron_armor'),
    'game.js: танк-зомби': g.includes('tank:'),
    'game.js: понятная нехватка': g.includes('function missingOf') && g.includes('Не хватает: '),
    'game.js: цена в панели': g.includes('function costLine'),
    'game.js: щитовая дешевле': g.includes("cost: { scrap: 20, elec: 6 }"),
    'game.js: объёмная отрисовка': g.includes('function buildDrawList') && g.includes('function drawWorld'),
    'game.js: мягкие границы локаций': g.includes('неровные границы'),
    'game.js: R2 навыки': g.includes('function ability') && g.includes('resetSkills'),
    'game.js: R3 валюта': g.includes('GOLD_CHANCE') && g.includes('state.gold'),
    'game.js: R3 продажа лута': g.includes('function sellItem') && g.includes('SELL_PRICE'),
    'game.js: R3 торговцы': g.includes('const TRADERS') && g.includes('function traderCell') && g.includes('function openTrade'),
    'game.js: R3 материалы-синки': g.includes('wall_concrete:') && g.includes('nuclear_gen:') && g.includes("'alloy'") && g.includes("'isotope'"),
    'index.html: выбор класса': h.includes('id="classPick"'),
    'index.html: заданий нет (р1.17)': !h.includes('questsOverlay') && !h.includes('btnQuests'),
    'index.html: кнопки скутера нет (р1.53)': !h.includes('id="btnBike"'),
    'index.html: инфо-бар': h.includes('id="infoBar"'),
    'index.html: подключён art.js': h.includes('src="art.js"'),
    'index.html: торговля R3': h.includes('id="tradeOverlay"') && h.includes('id="tradeList"'),
    'art.js: объёмные объекты': art.includes('function drawStruct') && art.includes('function drawHuman'),
    'art.js: текстуры земли': art.includes('function paintGround'),
    'art.js: персонажи': art.includes('function drawZombie') && art.includes('function drawPet'),
    'art.js: свет и атмосфера': art.includes('function grade') && art.includes('function drawMotes'),
    'styles.css: карточки классов': css.includes('.cls-pick'),
    'styles.css: заданий нет (р1.17)': !css.includes('.qrew') && !css.includes('#questList'),
    'styles.css: иконки предметов': css.includes('.cicon'),
    'styles.css: торговля R3': css.includes('.trade-item') && css.includes('.bag-sell'),
    'game.js: V фонарик': g.includes('function inCone') && g.includes('function flashlightOn'),
    'game.js: V прожектор': g.includes("spot_light:") && g.includes('function spotSlowFactor'),
    'game.js: V hit-stop': g.includes('function hitStopScale'),
    'game.js: V кино-слой': g.includes('function grainShift') && g.includes('function zoomCurve'),
    'game.js: V кровь/гильзы': g.includes('function addBlood') && g.includes('function addCasing'),
    'game.js: V10 зум в матрице мира': g.includes('function applyWorldZoom') && g.includes('function screenToWorld') && !g.includes('canvas.style.transform'),
    'game.js: пролог': g.includes('prologueActive') && g.includes('enterScene') && g.includes('lazarusDialog'),
    'index.html: диалог пролога': h.includes('id="proOverlay"') && h.includes('id="proChoices"') && h.includes('id="stabChip"'),
    'styles.css: диалог пролога': css.includes('#proChoices'),
    'art.js: V бетонная стена': art.includes("case 'wall_concrete'"),
    'art.js: V ядерный генератор': art.includes("case 'nuclear_gen'"),
    'art.js: V прожектор': art.includes("case 'spot_light'"),
    'art.js: save только при squash': art.includes('save строго внутри if'),
    'sw.js: свежий кэш': localCache ? sw.includes(localCache) : sw.includes('zs-v'),
    'sw.js: art.js в офлайне': sw.includes("'./art.js'"),
    'manifest: заполнен': m.includes('short_name'),
    /* р1.9: фидбек с live — торговцы/остов/плотность */
    'game.js: р1.9 торговцы вне стартовой зоны': g.includes('dx * dx + dy * dy < 13 * 13'),
    'game.js: р1.9 остов несокрушим (рейдеры/жевание)': g.includes("nearestStruct(z.x, z.y, 1600, 'car_wreck')") && g.includes("s.type !== 'car_wreck'"),
    'game.js: р1.9 потолок день/ночь': g.includes('MAX_Z_DAY') && g.includes('MAX_Z_NIGHT') && g.includes('const maxZ'),
    'game.js: р1.9 деспаун дальнего': g.includes('!z.raider && d > 1500')
  };
  let bad = 0;
  for (const k in markers) { if (!markers[k]) bad++; console.log((markers[k] ? '  OK  ' : ' FAIL ') + k); }
  console.log('\ngame.js: ' + g.length + ' байт, art.js: ' + art.length + ' байт, index.html: ' + h.length + ' байт');
  console.log('Итог: ' + (Object.keys(markers).length - bad) + '/' + Object.keys(markers).length);
  process.exit(bad ? 1 : 0);
};

main().catch(e => { console.error('Ошибка проверки: ' + e.message); process.exit(1); });
