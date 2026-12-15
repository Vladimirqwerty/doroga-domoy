/* Проверка структуры index.html: баланс div и вложенность #controls/#startOverlay вне #hud */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(HERE, '..', 'index.html'), 'utf8');

let fails = 0;
const check = (name, ok, extra = '') => {
  console.log((ok ? '  OK  ' : ' FAIL ') + name + (extra ? '  [' + extra + ']' : ''));
  if (!ok) fails++;
};

const open = (html.match(/<div\b/g) || []).length;
const close = (html.match(/<\/div>/g) || []).length;
check('div-теги сбалансированы', open === close, open + '/' + close);

const stack = [];
const re = /<(\/?)div\b[^>]*>/g;
let m;
while ((m = re.exec(html))) {
  if (!m[1]) stack.push(m.index);
  else stack.pop();
}
check('нет незакрытых div', stack.length === 0, stack.length ? String(stack.length) : '');

/* блоки с pointer-events:none не должны поглощать интерактивные блоки */
const isOutside = (marker) => {
  const a = html.indexOf('<div id="' + marker + '"');
  if (a < 0) return null;
  const hud = html.indexOf('<div id="hud"');
  if (hud < 0 || a < hud) return true;
  const seg = html.slice(hud, a);
  const o = (seg.match(/<div\b/g) || []).length;
  const c = (seg.match(/<\/div>/g) || []).length;
  return o === c; // все div между закрыты => маркер вне #hud
};
for (const id of ['controls', 'startOverlay', 'menuOverlay', 'buildPanel', 'toast']) {
  const r = isOutside(id);
  check('#' + id + ' вне #hud', r === true, r === null ? 'нет в разметке' : '');
}

console.log('Итог: ' + (fails === 0 ? 'структура чистая' : fails + ' проблем'));
process.exit(fails === 0 ? 0 : 1);
