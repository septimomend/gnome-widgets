import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { view, parseState, palette } from '../extension/desk-widgets@septimomend/view.js';

const require = createRequire(import.meta.url);
const { buildState } = require('../service/lib/state.js');

const at = (hms) => { const [h, m, s = 0] = hms.split(':').map(Number); return new Date(2026, 10, 22, h, m, s); };
const TODAY = '<p>Графік погодинних відключень на 22.11.2026</p><p>Інформація станом на 14:34 22.11.2026</p><p>Група 3.1. Електроенергії немає з 08:00 до 10:00, з 19:00 до 22:00.</p>';
const data = { today: TODAY, tomorrow: null, fetchedAt: at('14:50').toISOString(), stale: false };
const settings = { group: '3.1', theme: 'navy' };
const fact = (online, since, inSchedule = null) => ({ online, since: at(since).toISOString(), inSchedule, dismissed: false });
const st = (now, f, extra = {}) => JSON.parse(JSON.stringify(buildState({ now: at(now), data, settings, fact: f, ac: { online: f.online, percent: 92 }, ...extra })));

test('before outage', () => {
  const v = view(st('14:52', fact(true, '12:00')), at('14:52:07'));
  assert.equal(v.clock, '14:52:07');
  assert.equal(v.label, 'ДО ВІДКЛЮЧЕННЯ');
  assert.equal(v.countdown, '04:07:53');
  assert.equal(v.durLine, '├── 3 год · 19:00–22:00 ──┤');
  assert.equal(v.factLine, 'СВІТЛО Є · 92%');
  assert.equal(v.groupTag, 'ГР. 3.1');
  assert.equal(v.border, 'normal');
  assert.deepEqual(v.indicator, { icon: 'on', color: 'cyan' });
  assert.ok(v.progress > 0.54 && v.progress < 0.55); // 10:00 -> 19:00, at 14:52
  assert.equal(v.footer, 'станом на 14:34 · 22.11');
});

test('during outage with fact offline', () => {
  const v = view(st('20:12', fact(false, '19:00:07', true)), at('20:12:47'));
  assert.equal(v.label, 'СВІТЛО ПОВЕРНЕТЬСЯ ЧЕРЕЗ');
  assert.equal(v.countdown, '01:47:13');
  assert.equal(v.factLine, 'СВІТЛА НЕМАЄ 01:12:40');
  assert.equal(v.factColor, 'amber');
  assert.equal(v.border, 'amber');
  assert.equal(v.groupTag, 'ГР. 3.1 · НЕМАЄ');
  assert.deepEqual(v.indicator, { icon: 'off', color: 'amber' });
  assert.equal(v.warn, null);
});

test('service down after 120 s', () => {
  const v = view(st('14:52', fact(true, '12:00')), at('14:55:00'));
  assert.equal(v.label, 'СЕРВІС НЕ ПРАЦЮЄ');
  assert.equal(v.border, 'red');
  assert.equal(v.countdown, null);
  assert.deepEqual(v.indicator, { icon: 'unknown', color: 'red' });
  assert.equal(view(null, at('14:55')).label, 'СЕРВІС НЕ ПРАЦЮЄ');
});

test('parseState bad json -> null', () => {
  assert.equal(parseState('{bad'), null);
  assert.equal(parseState('{"v":2}'), null);
  assert.equal(parseState('{"v":1}').v, 1);
});

test('mismatch warnings', () => {
  assert.equal(view(st('19:30', fact(true, '12:00')), at('19:30:01')).warn, 'ЗА ГРАФІКОМ НЕМАЄ, АЛЕ ЖИВЛЕННЯ Є');
  const v = view(st('15:00', fact(false, '14:40', false)), at('15:00:00'));
  assert.equal(v.warn, 'ЖИВЛЕННЯ НЕМАЄ ПОЗА ГРАФІКОМ');
  assert.equal(v.factLine, 'НЕМАЄ (ПОЗА ГРАФІКОМ) 00:20:00');
});

test('stale data never says light is on confidently', () => {
  const s = st('14:52', fact(true, '12:00'), { data: { ...data, stale: true } });
  const v = view(s, at('14:52:01'));
  assert.equal(v.border, 'red');
  assert.equal(v.warn, 'ДАНІ ВІД 14:50');
});

test('palette', () => {
  assert.equal(palette('navy').bg, '#0B1F3A');
  assert.equal(palette('bogus').bg, '#0B1F3A');
  assert.equal(palette('teal').bg, '#0E2A2F');
  assert.equal(palette('navy').amber, '#FFB547');
});

test('stale clear schedule is never green', () => {
  const clearData = { today: '<p>Графік погодинних відключень на 22.11.2026</p><p>Група 3.1. Електроенергія є.</p>', tomorrow: null, fetchedAt: at('06:10').toISOString(), stale: true };
  const s = JSON.parse(JSON.stringify(buildState({ now: at('14:00'), data: clearData, settings, fact: { online: null, since: null, inSchedule: null, dismissed: false }, ac: { online: null, percent: null } })));
  const v = view(s, at('14:00:05'));
  assert.notEqual(v.indicator.color, 'green');
  assert.deepEqual(v.indicator, { icon: 'unknown', color: 'grey' });
  assert.notEqual(v.labelColor, 'green');
});

test('nogroup tells desktop user where to pick a group', () => {
  const s = JSON.parse(JSON.stringify(buildState({ now: at('14:52'), data, settings: { group: null, theme: 'navy' }, fact: fact(true, '12:00'), ac: { online: true, percent: 92 } })));
  const v = view(s, at('14:52:01'));
  assert.equal(v.label, 'ОБЕРІТЬ ГРУПУ');
  assert.equal(v.sub, 'Клацніть ⚡ у верхній панелі → Група');
});

test('indicator icon follows the AC fact first, then the schedule', () => {
  // power present, nothing left today -> green bolt
  const clear = { ...data, today: '<p>Графік погодинних відключень на 22.11.2026</p><p>Група 3.1. Електроенергія є.</p>' };
  const sc = JSON.parse(JSON.stringify(buildState({ now: at('14:00'), data: clear, settings, fact: fact(true, '12:00'), ac: { online: true, percent: 92 } })));
  assert.deepEqual(view(sc, at('14:00:01')).indicator, { icon: 'on', color: 'green' });
  // outage outside schedule -> red crossed bolt
  assert.deepEqual(view(st('14:52', fact(false, '14:40', false)), at('14:52:01')).indicator, { icon: 'off', color: 'red' });
  // stale schedule but AC says power is there -> still a bolt (fact is real), not green
  const stale = { ...clear, fetchedAt: at('06:10').toISOString(), stale: true };
  const ss = JSON.parse(JSON.stringify(buildState({ now: at('14:00'), data: stale, settings, fact: fact(true, '12:00'), ac: { online: true, percent: 92 } })));
  assert.deepEqual(view(ss, at('14:00:01')).indicator, { icon: 'on', color: 'grey' });
  // I unplugged it myself -> fall back to the schedule
  const dis = { ...fact(false, '14:40', false), dismissed: true };
  assert.deepEqual(view(st('14:52', dis), at('14:52:01')).indicator, { icon: 'on', color: 'cyan' });
  // no group picked -> unknown
  const ng = JSON.parse(JSON.stringify(buildState({ now: at('14:52'), data, settings: { group: null, theme: 'navy' }, fact: { online: null, since: null, inSchedule: null, dismissed: false }, ac: { online: null, percent: null } })));
  assert.deepEqual(view(ng, at('14:52:01')).indicator, { icon: 'unknown', color: 'cyan' });
});

import { cardCss, STYLES } from '../extension/desk-widgets@septimomend/view.js';

test('card style: blueprint keeps the solid theme background', () => {
  const P = palette('ink');
  assert.equal(cardCss(P, 'blueprint', P.border), `background-color: #1A1F3B; border-color: ${P.border};`);
  assert.equal(cardCss(P, undefined, P.border), cardCss(P, 'blueprint', P.border)); // default
  assert.deepEqual(Object.keys(STYLES), ['blueprint', 'glass', 'bare']);
});

test('card style: liquid glass is translucent with a light rim, state borders keep their colour', () => {
  const P = palette('ink');
  const css = cardCss(P, 'glass', P.border);
  assert.match(css, /background-image: none;/);               // no blueprint grid
  assert.match(css, /background-gradient-direction: vertical;/);
  assert.match(css, /background-gradient-start: rgba\(\d+,\d+,\d+,0\.5\d*\);/);
  assert.match(css, /background-gradient-end: rgba\(26,31,59,0\.3\d*\);/); // theme bg, see-through
  assert.match(css, /border-color: rgba\(255,255,255,0\.\d+\);/);   // specular rim
  assert.match(css, /box-shadow: inset 0 1px 0 0 rgba\(255,255,255,0\.\d+\);/); // top highlight
  assert.match(cardCss(P, 'glass', P.amber), /border-color: #FFB547;/); // outage stays visible
});

test('card style: bare has no background and no border — the card melts into the desktop', () => {
  const P = palette('ink');
  const css = cardCss(P, 'bare', P.border);
  assert.match(css, /background-color: transparent;/);
  assert.match(css, /background-image: none;/);
  assert.match(css, /border-width: 0;/);
  assert.doesNotMatch(css, /box-shadow/);
  assert.equal(STYLES.bare, 'Без рамки');
  // an outage still needs to be visible without a frame: keep a thin coloured border
  assert.match(cardCss(P, 'bare', P.amber), /border-width: 1px; border-color: #FFB547;/);
});
