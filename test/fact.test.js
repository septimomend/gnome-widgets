const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../service/lib/fact.js');

const at = (hm, day = 22) => { const [h, m] = hm.split(':').map(Number); return new Date(2026, 10, day, h, m); };
const IV = [{ start: at('19:00'), end: at('22:00') }];
const step = (fact, online, hm) => F.factStep(fact, online, at(hm), IV);

test('first sample offline', () => {
  const r = step(F.initialFact(), false, '19:05');
  assert.equal(r.fact.online, false);
  assert.equal(r.fact.since, at('19:05').toISOString());
  assert.equal(r.fact.inSchedule, true);
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].type, 'lost');
});

test('first sample online: no events', () => {
  const r = step(F.initialFact(), true, '12:00');
  assert.equal(r.fact.online, true);
  assert.deepEqual(r.events, []);
});

test('lost inside schedule and 10 min grace', () => {
  const on = step(F.initialFact(), true, '12:00').fact;
  assert.equal(step(on, false, '19:01').events[0].inSchedule, true);
  assert.equal(step(on, false, '18:50').events[0].inSchedule, true);
  assert.equal(step(on, false, '18:49').events[0].inSchedule, false);
});

test('factStep repeated offline sample emits nothing', () => {
  const a = step(F.initialFact(), true, '12:00').fact;
  const b = step(a, false, '19:05').fact;
  const c = step(b, false, '21:00');
  assert.deepEqual(c.events, []);
  assert.equal(c.fact.since, at('19:05').toISOString());
});

test('restored: duration, log line, notification', () => {
  const a = step(F.initialFact(), true, '12:00').fact;
  const b = step(a, false, '19:05').fact;
  const r = step(b, true, '21:15');
  const ev = r.events[0];
  assert.equal(ev.type, 'restored');
  assert.equal(ev.durMs, 130 * 60000);
  assert.equal(ev.inSchedule, true);
  assert.deepEqual(F.factNotification(ev), { title: 'Світло повернулось', body: 'Без світла 2 год 10 хв.' });
  assert.deepEqual(JSON.parse(F.logLine(ev)), { start: at('19:05').toISOString(), end: at('21:15').toISOString(), durMin: 130, inSchedule: true });
  assert.equal(r.fact.since, at('21:15').toISOString());
});

test('lost notification names end of scheduled outage', () => {
  const a = step(F.initialFact(), true, '12:00').fact;
  const ev = step(a, false, '19:05').events[0];
  assert.deepEqual(F.factNotification(ev, IV), { title: 'Світло зникло', body: 'За графіком до 22:00.' });
});

test('dismissed loss: no log, no notification', () => {
  const a = step(F.initialFact(), true, '12:00').fact;
  const b = step(a, false, '15:00');
  assert.equal(F.factNotification(b.events[0], IV), null); // outside schedule
  const d = F.dismiss(b.fact);
  assert.equal(d.dismissed, true);
  const r = step(d, true, '15:20');
  assert.equal(r.events[0].dismissed, true);
  assert.equal(F.logLine(r.events[0]), null);
  assert.equal(F.factNotification(r.events[0]), null);
  assert.equal(r.fact.dismissed, false);
});

test('dismiss ignored while online', () => {
  const a = step(F.initialFact(), true, '12:00').fact;
  assert.equal(F.dismiss(a).dismissed, false);
});

test('mismatch', () => {
  const on = step(F.initialFact(), true, '12:00').fact;
  assert.equal(F.mismatch(on, IV, at('19:06')), 'off-but-power');
  assert.equal(F.mismatch(on, IV, at('19:04')), null);
  const off = step(on, false, '15:00').fact;
  assert.equal(F.mismatch(off, IV, at('15:01')), 'lost-outside');
  const offIn = step(on, false, '19:02').fact;
  assert.equal(F.mismatch(offIn, IV, at('19:30')), null);
  assert.equal(F.mismatch(F.initialFact(), IV, at('19:30')), null);
});

test('seedFact restores an ongoing outage from previous state', () => {
  const prev = { v: 1, fact: { online: false, since: at('19:05').toISOString(), inSchedule: true, dismissed: false, percent: 80 } };
  const seeded = F.seedFact(prev);
  assert.deepEqual(seeded, { online: false, since: at('19:05').toISOString(), inSchedule: true, dismissed: false });
  const r = step(seeded, false, '20:00');
  assert.deepEqual(r.events, []);
  assert.equal(r.fact.since, at('19:05').toISOString());
  const back = step(seeded, true, '21:00');
  assert.equal(back.events[0].type, 'restored');
  assert.equal(back.events[0].durMs, 115 * 60000);
});

test('seedFact ignores missing or malformed state', () => {
  assert.deepEqual(F.seedFact(null), F.initialFact());
  assert.deepEqual(F.seedFact({ v: 1, fact: { online: 'x' } }), F.initialFact());
  assert.deepEqual(F.seedFact({ v: 1, fact: { online: false, since: 'garbage' } }), F.initialFact());
});
