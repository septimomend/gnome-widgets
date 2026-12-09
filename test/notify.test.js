const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../service/lib/schedule.js');

const at = (iso, hm) => { const [h, m] = hm.split(':').map(Number); const [y, mo, d] = iso.split('-').map(Number); return new Date(y, mo - 1, d, h, m); };
const day = (date, groups) => ({ date, asOf: null, groups });
const today = day('2026-11-22', { '3.1': [[1140, 1320]] });
const tomorrow = day('2026-11-23', { '3.1': [[480, 600]] });
const ALL = { pre: true, off: true, on: true };

test('all kinds for two outages, sorted by date', () => {
  const tl = L.buildIntervals([today, tomorrow], '3.1');
  const n = L.planNotifications(tl, at('2026-11-22', '14:52'), ALL, '3.1');
  assert.equal(n.length, 6);
  assert.deepEqual(n.map((x) => x.date), [
    at('2026-11-22', '18:45'), at('2026-11-22', '19:00'), at('2026-11-22', '22:00'),
    at('2026-11-23', '07:45'), at('2026-11-23', '08:00'), at('2026-11-23', '10:00'),
  ]);
  assert.equal(n[0].title, 'Гр. 3.1 — відключення о 19:00');
  assert.equal(n[0].body, 'Через 15 хв. За графіком без світла 3 год, до 22:00.');
  assert.equal(n[1].title, 'Гр. 3.1 — відключення за графіком');
  assert.equal(n[1].body, 'Без світла до 22:00 (3 год).');
  assert.equal(n[2].title, 'Гр. 3.1 — світло має з’явитися');
  assert.equal(n[2].body, 'За графіком. Наступне відключення: завтра 08:00.');
  assert.equal(n[5].body, 'За графіком. Наступних відключень у графіку немає.');
  assert.match(n[0].id, /^loe-pre-/);
  assert.equal(new Set(n.map((x) => x.id)).size, 6);
});

test('pref off removes that kind; past events dropped', () => {
  const tl = L.buildIntervals([today, tomorrow], '3.1');
  const n = L.planNotifications(tl, at('2026-11-22', '18:50'), { pre: false, off: true, on: true }, '3.1');
  assert.ok(n.every((x) => !x.id.startsWith('loe-pre-')));
  assert.equal(n[0].date.getTime(), at('2026-11-22', '19:00').getTime());
  const late = L.planNotifications(tl, at('2026-11-22', '20:00'), ALL, '3.1');
  assert.equal(late[0].date.getTime(), at('2026-11-22', '22:00').getTime());
});

test('same-day next outage has no "завтра"; unknown group plans nothing', () => {
  const tl = L.buildIntervals([day('2026-11-22', { '3.1': [[480, 600], [1140, 1320]] })], '3.1');
  const n = L.planNotifications(tl, at('2026-11-22', '07:00'), { pre: false, off: false, on: true }, '3.1');
  assert.equal(n[0].body, 'За графіком. Наступне відключення: 19:00.');
  const none = L.planNotifications(L.buildIntervals([today], '6.1'), at('2026-11-22', '07:00'), ALL, '6.1');
  assert.deepEqual(none, []);
});
