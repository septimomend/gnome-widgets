import test from 'node:test';
import assert from 'node:assert/strict';
import { tr, setLang, getLang, LANGS } from '../extension/desk-widgets@septimomend/i18n.js';
import { clockView, worldRows, zoneName } from '../extension/desk-widgets@septimomend/clock.js';
import { monthGrid } from '../extension/desk-widgets@septimomend/calendar.js';

const CYR = /[Ѐ-ӿ]/;

test('uk is the identity; unknown language falls back to uk', () => {
  assert.deepEqual(Object.keys(LANGS), ['uk', 'en']);
  assert.equal(tr('СВІТЛО Є', 'uk'), 'СВІТЛО Є');
  setLang('xx'); assert.equal(getLang(), 'uk');
  assert.equal(tr('СВІТЛО Є'), 'СВІТЛО Є');
  assert.equal(tr(null, 'en'), null);
  assert.equal(tr('14:52:07', 'en'), '14:52:07');
});

test('widget phrases, longest match first, units and composites', () => {
  const en = (s) => tr(s, 'en');
  assert.equal(en('СВІТЛО Є'), 'POWER ON');
  assert.equal(en('СВІТЛО Є · 92%'), 'POWER ON · 92%');
  assert.equal(en('СВІТЛА НЕМАЄ 01:12:40'), 'NO POWER 01:12:40');
  assert.equal(en('НЕМАЄ (ПОЗА ГРАФІКОМ) 00:10:00'), 'OFF (UNSCHEDULED) 00:10:00');
  assert.equal(en('СВІТЛО ПОВЕРНЕТЬСЯ ЧЕРЕЗ'), 'POWER BACK IN');
  assert.equal(en('ДО ВІДКЛЮЧЕННЯ (МОЖЕ ЗМІНИТИСЯ)'), 'OUTAGE IN (MAY CHANGE)');
  assert.equal(en('├── 3 год 30 хв · 19:00–22:30 ──┤'), '├── 3 h 30 min · 19:00–22:30 ──┤');
  assert.equal(en('ДАЛІ: завтра 08:00–10:00'), 'NEXT: tomorrow 08:00–10:00');
  assert.equal(en('ДАЛІ: відключень у графіку немає'), 'NEXT: no more outages scheduled');
  assert.equal(en('ГР. 3.1 · НЕМАЄ'), 'GR. 3.1 · OFF');
  assert.equal(en('СЬОГОДНІ · 09.12'), 'TODAY · 09.12');
  assert.equal(en('09.12 13:08–13:08 · 0 год 0 хв · поза графіком'), '09.12 13:08–13:08 · 0 h 0 min · unscheduled');
  assert.equal(en('немає'), 'none');
  assert.equal(en('+2 ще'), '+2 more');
  assert.equal(en('2:11 лиш.'), '2:11 left');
  assert.equal(en('4.6/31 ГБ'), '4.6/31 GB');
  assert.equal(en('+1 д'), '+1 d');
  assert.equal(en('відключено · 3 год тому'), 'disconnected · 3 h ago');
  assert.equal(en('Монітор 2 (основний)'), 'Monitor 2 (primary)');
  assert.equal(en('Позиція: справа зверху'), 'Position: top right');
});

test('service notifications translate too', () => {
  const en = (s) => tr(s, 'en');
  assert.equal(en('Гр. 3.1 — відключення о 19:00'), 'Gr. 3.1 — outage at 19:00');
  assert.equal(en('Через 15 хв. За графіком без світла 3 год, до 22:00.'), 'In 15 min. Scheduled outage 3 h, until 22:00.');
  assert.equal(en('Без світла до 22:00 (3 год).'), 'No power until 22:00 (3 h).');
  assert.equal(en('За графіком. Наступне відключення: завтра 08:00.'), 'Per schedule. Next outage: tomorrow 08:00.');
  assert.equal(en('Світло повернулось'), 'Power is back');
  assert.equal(en('Без світла 1 год 12 хв.'), 'Without power for 1 h 12 min.');
});

test('every UI phrase the widgets and menus use has an English form', () => {
  const all = [
    'ЗА ГРАФІКОМ НЕМАЄ, АЛЕ ЖИВЛЕННЯ Є', 'ЖИВЛЕННЯ НЕМАЄ ПОЗА ГРАФІКОМ', 'ВІДКЛЮЧЕНО ВРУЧНУ 00:01:00', 'ФАКТ НЕВІДОМИЙ',
    'СЕРВІС НЕ ПРАЦЮЄ', 'НЕМАЄ ДАНИХ', 'ДАНІ ВІД 06:10', 'ОБЕРІТЬ ГРУПУ', 'ЗАЛИШИЛОСЬ ДО', 'ТРИВАЛІСТЬ', 'ФАКТ',
    'ОСТАННІ ВІДКЛЮЧЕННЯ (ФАКТ)', 'графік ще не опубліковано', 'ще не опубліковано', 'до кінця графіка відключень немає',
    'відключень не заплановано', 'немає зв’язку · перевірте сайт', 'немає зв’язку — перевірте сайт', 'для гр. 3.1 — перевірте сайт',
    'Клацніть ⚡ у верхній панелі → Група', 'Відкрийте скрипт у Scriptable або вкажіть параметр віджета', 'станом на 14:34 · 22.11',
    'ЗАВТРА · 10.12', 'ТЯГНІТЬ МИШЕЮ · ПОДВІЙНИЙ КЛІК — ГОТОВО', '<1 хв',
    'БАТАРЕЯ', 'ПРОЦЕСОР', 'ДИСК', 'від мережі', 'заряджається', 'від батареї', 'СИСТЕМА', '14 ПОТОКІВ',
    'ПРОФІЛІ · ВІДКРИТО 1', '● відкрито', 'профілів не знайдено', 'немає даних від сервісу', 'Відкрити Work', 'Відкрити Work  ● відкрито',
    'ТЕРМІНАЛ', 'Термінал', 'Відкрити термінал', 'Не знайдено жодного термінала',
    'Світло', 'Годинник', 'Календар', 'Firefox · сховано', 'Система', 'Віджети', 'Показувати', 'Розмір: 125%',
    'Годинник: часові пояси (2)', 'Колір фону', 'Стиль: Рідке скло', 'Креслення', 'Без рамки', 'Монітори: усі', 'Усі', 'Основний',
    'монітор 1', 'Режим переміщення', 'Група: не обрано', 'Група: 5.1', 'Сповіщення', 'За 15 хв до відключення', 'Початок відключення',
    'Світло має з’явитися', 'Факт: зникло / повернулось', 'Факт: СВІТЛО Є · 100%', 'Сьогодні: немає', 'Завтра: ще не опубліковано',
    'Це я відключив зарядку', 'Відкрити poweron.loe.lviv.ua ↗', 'Мова', 'Позиція: зліва знизу', 'Позиція: справа знизу', 'Позиція: зліва зверху',
    'Світло зникло', 'За графіком до 22:00.', 'За графіком.', 'Гр. 3.1 — відключення за графіком', 'Гр. 3.1 — світло має з’явитися',
    'За графіком. Наступних відключень у графіку немає.',
    'ВІД БАТАРЕЇ', 'МЕРЕЖА · 230 В', 'НЕМАЄ ЗВ’ЯЗКУ · ДАНІ ВІД 15:40', 'Мережа 0 Вт   ·   Сонце 0 Вт', '12 В', '208 Вт', 'УВІМК', 'ВИМК', 'до повного', 'залишилось', '13 год 15 хв', 'не вдалося перемкнути 12 В', 'Станція', 'Скасувати', 'Вимкнути AC', 'Вимкнути вихід AC станції?',
    'ПРИСТРОЇ', 'Пристрої', 'пристроїв не знайдено', 'відключено · 5 хв тому', 'відключено · 3 год тому', 'відключено · 2 д тому',
  ];
  for (const s of all) assert.doesNotMatch(tr(s, 'en'), CYR, `untranslated: ${s} -> ${tr(s, 'en')}`);
});

test('clock, world clock and calendar in English', () => {
  const now = new Date(2026, 11, 9, 14, 37, 5);
  const c = clockView(now, 'en');
  assert.deepEqual([c.weekday, c.date, c.week], ['WEDNESDAY', 'DECEMBER 9, 2026', 'WEEK 50']);
  assert.equal(clockView(now).weekday, 'СЕРЕДА'); // default stays Ukrainian
  assert.equal(zoneName('America/New_York', 'en'), 'NEW YORK');
  assert.equal(zoneName('Europe/Kyiv', 'en'), 'KYIV');
  assert.deepEqual(worldRows(new Date(Date.UTC(2026, 11, 9, 12, 37)), ['Europe/London'], 'en').map(r => [r.name, r.diff]), [['LONDON', '−2 h']]);
  const g = monthGrid(now, 'en');
  assert.equal(g.title, 'DECEMBER 2026');
  assert.deepEqual(g.head, ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']);
  assert.equal(g.weekLabel, 'WK');
  assert.equal(monthGrid(now).weekLabel, 'ТИЖ');
});
