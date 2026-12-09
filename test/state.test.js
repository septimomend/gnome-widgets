const test = require('node:test');
const assert = require('node:assert/strict');
const { buildState } = require('../service/lib/state.js');
const F = require('../service/lib/fact.js');

const at = (hm) => { const [h, m] = hm.split(':').map(Number); return new Date(2026, 10, 22, h, m); };
const TODAY = '<p>Графік погодинних відключень на 22.11.2026</p><p>Інформація станом на 14:34 22.11.2026</p><p>Група 3.1. Електроенергії немає з 08:00 до 10:00, з 19:00 до 22:00.</p>';
const data = { today: TODAY, tomorrow: null, fetchedAt: at('14:50').toISOString(), stale: false };
const settings = { group: '3.1', theme: 'navy', notif: {} };
const onFact = { ...F.initialFact(), online: true, since: at('12:00').toISOString() };

test('serialises dates and adds progress start', () => {
  const s = buildState({ now: at('14:52'), data, settings, fact: onFact, ac: { online: true, percent: 92 } });
  assert.equal(s.v, 1);
  assert.equal(s.group, '3.1');
  assert.equal(s.model.kind, 'on');
  assert.equal(s.model.changeAt, at('19:00').toISOString());
  assert.equal(s.model.from, at('10:00').toISOString());
  assert.equal(s.model.refreshAt, undefined);
  assert.equal(s.model.now, undefined); // would change every tick and defeat write dedupe
  assert.equal(s.fact.percent, 92);
  assert.equal(s.generatedAt, at('14:52').toISOString());
});

test('no data still has fact', () => {
  const off = { ...F.initialFact(), online: false, since: at('14:00').toISOString(), inSchedule: false };
  const s = buildState({ now: at('14:52'), data: null, settings, fact: off, ac: { online: false, percent: 70 } });
  assert.equal(s.model.kind, 'unknown');
  assert.equal(s.model.label, 'НЕМАЄ ДАНИХ');
  assert.equal(s.fact.online, false);
  assert.equal(s.mismatch, 'lost-outside');
});

test('mismatch passed through', () => {
  const s = buildState({ now: at('19:30'), data, settings, fact: onFact, ac: { online: true, percent: 92 } });
  assert.equal(s.mismatch, 'off-but-power');
});

test('nogroup', () => {
  const s = buildState({ now: at('14:52'), data, settings: { ...settings, group: null }, fact: onFact, ac: { online: true, percent: null } });
  assert.equal(s.model.kind, 'nogroup');
  assert.equal(s.mismatch, null);
});

test('JSON roundtrip equal', () => {
  const s = buildState({ now: at('20:00'), data, settings, fact: onFact, ac: { online: true, percent: 92 }, recentOutages: [{ durMin: 5 }] });
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.deepEqual(s.recentOutages, [{ durMin: 5 }]);
});
