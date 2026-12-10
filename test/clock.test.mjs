import test from 'node:test';
import assert from 'node:assert/strict';
import { clockView, isoWeek } from '../extension/desk-widgets@septimomend/clock.js';

test('clock view: time, seconds, Ukrainian date, ISO week', () => {
  const v = clockView(new Date(2026, 11, 9, 14, 37, 5)); // Wed 9 Dec 2026
  assert.equal(v.hm, '14:37');
  assert.equal(v.sec, '05');
  assert.equal(v.weekday, 'СЕРЕДА');
  assert.equal(v.date, '9 ГРУДНЯ 2026');
  assert.equal(v.week, 'ТИЖДЕНЬ 50');
});

test('clock view: midnight and single-digit hour are zero-padded', () => {
  const v = clockView(new Date(2026, 0, 1, 0, 5, 0));
  assert.equal(v.hm, '00:05');
  assert.equal(v.weekday, 'ЧЕТВЕР');
  assert.equal(v.date, '1 СІЧНЯ 2026');
});

test('ISO week edges', () => {
  assert.equal(isoWeek(new Date(2026, 0, 1)), 1);   // Thu
  assert.equal(isoWeek(new Date(2027, 0, 1)), 53);  // Fri, belongs to 2026-W53
  assert.equal(isoWeek(new Date(2024, 11, 30)), 1); // Mon, 2025-W01
  assert.equal(isoWeek(new Date(2026, 2, 29, 12)), 13); // DST Sunday
});

import { worldRows, zoneName, ZONES, DEFAULT_ZONES } from '../extension/desk-widgets@septimomend/clock.js';

// 14:37 in Kyiv (UTC+2 in December)
const KYIV = new Date(Date.UTC(2026, 11, 9, 12, 37, 5));

test('world rows: time, difference to local, sorted west to east', () => {
  const rows = worldRows(KYIV, ['Europe/London', 'Asia/Tokyo', 'America/New_York', 'Asia/Kolkata']);
  assert.deepEqual(rows.map(r => [r.name, r.hm, r.diff, r.day]), [
    ['НЬЮ-ЙОРК', '07:37', '−7 год', ''],
    ['ЛОНДОН', '12:37', '−2 год', ''],
    ['ДЕЛІ', '18:07', '+3:30', ''],
    ['ТОКІО', '21:37', '+7 год', ''],
  ]);
});

test('world rows: other calendar day is marked', () => {
  const late = new Date(Date.UTC(2026, 11, 9, 21, 30)); // 23:30 Kyiv
  const early = new Date(Date.UTC(2026, 11, 9, 0, 30)); // 02:30 Kyiv
  assert.equal(worldRows(late, ['Asia/Tokyo'])[0].day, '+1 д');
  assert.equal(worldRows(early, ['America/Los_Angeles'])[0].day, '−1 д');
});

test('world rows: same offset, unknown names, bad ids, duplicates', () => {
  const rows = worldRows(KYIV, ['Europe/Kyiv', 'America/Argentina/Buenos_Aires', 'Not/AZone', 'Europe/London', 'Europe/London']);
  assert.deepEqual(rows.map(r => [r.name, r.diff]), [
    ['BUENOS AIRES', '−5 год'],
    ['ЛОНДОН', '−2 год'],
    ['КИЇВ', '±0'],
  ]);
});

test('zone catalog', () => {
  assert.deepEqual(DEFAULT_ZONES, ['America/New_York', 'Europe/London']);
  assert.ok(ZONES.length >= 10 && ZONES.every(z => z.id && z.name));
  assert.equal(zoneName('America/Los_Angeles'), 'ЛОС-АНДЖЕЛЕС');
  assert.equal(zoneName('Pacific/Port_Moresby'), 'PORT MORESBY');
});
