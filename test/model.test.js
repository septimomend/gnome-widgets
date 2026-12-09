const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../service/lib/schedule.js');

const at = (iso, hm) => { const [h, m] = hm.split(':').map(Number); const [y, mo, d] = iso.split('-').map(Number); return new Date(y, mo - 1, d, h, m); };
const TODAY = '<p>Графік погодинних відключень на 22.11.2026</p><p>Інформація станом на 14:34 22.11.2026</p>'
  + '<p>Група 3.1. Електроенергії немає з 08:00 до 10:00, з 19:00 до 22:00.</p><p>Група 4.1. Електроенергія є.</p>';
const TOMORROW = '<p>Графік погодинних відключень на 23.11.2026</p><p>Група 3.1. Електроенергії немає з 08:00 до 10:00, з 17:00 до 20:00.</p><p>Група 4.1. Електроенергія є.</p>';
const data = (t, tm, extra) => ({ today: t, tomorrow: tm, fetchedAt: at('2026-11-22', '14:50').toISOString(), stale: false, ...extra });

test('before outage: texts match mockup', () => {
  const m = L.buildModel({ now: at('2026-11-22', '14:52'), data: data(TODAY, TOMORROW), group: '3.1' });
  assert.equal(m.kind, 'on');
  assert.equal(m.label, 'ДО ВІДКЛЮЧЕННЯ');
  assert.deepEqual(m.changeAt, at('2026-11-22', '19:00'));
  assert.equal(m.fromHM, '10:00');
  assert.equal(m.toHM, '19:00');
  assert.equal(m.dur, '3 год');
  assert.equal(m.range, '19:00–22:00');
  assert.deepEqual(m.today, ['19:00–22:00']);
  assert.deepEqual(m.tomorrow, ['08:00–10:00', '17:00–20:00']);
  assert.equal(m.asOf, '14:34 · 22.11');
  assert.equal(m.todayStrip.length, 48);
  assert.equal(m.todayStrip[16], 3); // 08:00 past outage
  assert.equal(m.todayStrip[38], 1); // 19:00 future outage
  assert.equal(m.todayStrip[30], 0); // 15:00 future free
  assert.equal(m.todayStrip[0], 2);  // 00:00 past free
});

test('during outage: back-in label, next text', () => {
  const m = L.buildModel({ now: at('2026-11-22', '20:47'), data: data(TODAY, TOMORROW), group: '3.1' });
  assert.equal(m.kind, 'off');
  assert.equal(m.label, 'СВІТЛО ПОВЕРНЕТЬСЯ ЧЕРЕЗ');
  assert.deepEqual(m.changeAt, at('2026-11-22', '22:00'));
  assert.equal(m.next, 'ДАЛІ: завтра 08:00–10:00');
});

test('tomorrow unpublished -> null list, not "no outages"', () => {
  const m = L.buildModel({ now: at('2026-11-22', '22:30'), data: data(TODAY, null), group: '3.1' });
  assert.equal(m.tomorrow, null);
  assert.equal(m.kind, 'clear');
  assert.equal(m.label, 'СВІТЛО Є');
  assert.equal(m.sub, 'до кінця графіка відключень немає');
  assert.equal(m.tomorrowStrip, null);
});

test('no outages today and tomorrow -> clear with "не заплановано"', () => {
  const m = L.buildModel({ now: at('2026-11-22', '12:00'), data: data(TODAY, TOMORROW), group: '4.1' });
  assert.equal(m.kind, 'clear');
  assert.equal(m.sub, 'відключень не заплановано');
  assert.deepEqual(m.today, []);
});

test('group missing from data -> unknown; no data -> unknown; no group -> nogroup', () => {
  assert.equal(L.buildModel({ now: at('2026-11-22', '12:00'), data: data(TODAY, TOMORROW), group: '5.2' }).kind, 'unknown');
  assert.equal(L.buildModel({ now: at('2026-11-22', '12:00'), data: null, group: '3.1' }).kind, 'unknown');
  assert.equal(L.buildModel({ now: at('2026-11-22', '12:00'), data: data(TODAY, TOMORROW), group: null }).kind, 'nogroup');
});

test('stale data flagged with fetch time', () => {
  const m = L.buildModel({ now: at('2026-11-22', '14:52'), data: data(TODAY, TOMORROW, { stale: true, fetchedAt: at('2026-11-22', '09:12').toISOString() }), group: '3.1' });
  assert.equal(m.stale, true);
  assert.equal(m.staleText, 'ДАНІ ВІД 09:12');
});

test('real API fixture round trip', () => {
  const api = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'api.json'), 'utf8'));
  const it = L.extractItems(api);
  const m = L.buildModel({ now: at('2026-11-22', '18:30'), data: { ...it, fetchedAt: new Date().toISOString(), stale: false }, group: '2.1' });
  assert.equal(m.kind, 'on');
  assert.equal(m.range, '22:00–24:00');
  assert.equal(m.tomorrow, null);
});

test('resolveGroup: widget parameter wins if valid', () => {
  assert.equal(L.resolveGroup(' 2.1 ', '3.1'), '2.1');
  assert.equal(L.resolveGroup('abc', '3.1'), '3.1');
  assert.equal(L.resolveGroup(null, null), null);
});

test('themes: five options, navy default, unknown falls back', () => {
  assert.deepEqual(Object.keys(L.THEMES), ['navy', 'graphite', 'teal', 'charcoal', 'ink']);
  assert.deepEqual(Object.values(L.THEMES).map((t) => t.bg), ['#0B1F3A', '#1C1F26', '#0E2A2F', '#121212', '#1A1F3B']);
  assert.equal(L.resolveTheme('teal'), 'teal');
  assert.equal(L.resolveTheme('bogus'), 'navy');
  assert.equal(L.resolveTheme(undefined), 'navy');
});
