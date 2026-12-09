const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../service/lib/schedule.js');

const at = (iso, hm) => { const [h, m] = hm.split(':').map(Number); const [y, mo, d] = iso.split('-').map(Number); return new Date(y, mo - 1, d, h, m); };
const day = (date, groups) => ({ date, asOf: null, groups });

const today = day('2026-11-22', { '3.1': [[1140, 1320]], '2.1': [[1320, 1440]], '1.1': [] });
const tomorrow = day('2026-11-23', { '3.1': [[480, 600], [1020, 1200]], '2.1': [[0, 120]], '1.1': [] });

test('before outage: on, countdown to 19:00, 3 hours', () => {
  const tl = L.buildIntervals([today, tomorrow], '3.1');
  const s = L.status(at('2026-11-22', '14:52'), tl);
  assert.equal(s.state, 'on');
  assert.deepEqual(s.changeAt, at('2026-11-22', '19:00'));
  assert.equal(L.fmtDur(s.next.end - s.next.start), '3 год');
  assert.equal(L.fmtRange(s.next.start, s.next.end), '19:00–22:00');
  assert.ok(Math.abs(s.progress - 892 / 1140) < 1e-9); // window 00:00 -> 19:00
});

test('during outage: off, power back 22:00, progress, next is tomorrow 08:00', () => {
  const tl = L.buildIntervals([today, tomorrow], '3.1');
  const s = L.status(at('2026-11-22', '20:47'), tl);
  assert.equal(s.state, 'off');
  assert.deepEqual(s.changeAt, at('2026-11-22', '22:00'));
  assert.ok(Math.abs(s.progress - 107 / 180) < 1e-9);
  assert.deepEqual(s.next.start, at('2026-11-23', '08:00'));
});

test('22:00-24:00 + 00:00-02:00 next day merge into one interval', () => {
  const tl = L.buildIntervals([today, tomorrow], '2.1');
  assert.equal(tl.intervals.length, 1);
  assert.deepEqual(tl.intervals[0].start, at('2026-11-22', '22:00'));
  assert.deepEqual(tl.intervals[0].end, at('2026-11-23', '02:00'));
  assert.equal(L.fmtDur(tl.intervals[0].end - tl.intervals[0].start), '4 год');
});

test('Today item still dated yesterday after midnight: placed by header date', () => {
  // at 00:30 on 23rd, both items describe 22nd and 23rd; duplicate dates deduped
  const tl = L.buildIntervals([today, today, tomorrow], '3.1');
  assert.deepEqual(tl.known, ['2026-11-22', '2026-11-23']);
  const s = L.status(at('2026-11-23', '00:30'), tl);
  assert.equal(s.state, 'on');
  assert.deepEqual(s.changeAt, at('2026-11-23', '08:00'));
  // only yesterday known -> unknown today
  const s2 = L.status(at('2026-11-23', '00:30'), L.buildIntervals([today, null], '3.1'));
  assert.equal(s2.state, 'unknown');
});

test('missing group -> unknown, never on', () => {
  const tl = L.buildIntervals([today, tomorrow], '5.2');
  assert.equal(tl.missingGroup, true);
  assert.equal(L.status(at('2026-11-22', '12:00'), tl).state, 'unknown');
});

test('tomorrow unpublished: after last outage on with no next', () => {
  const tl = L.buildIntervals([today, null], '3.1');
  assert.deepEqual(tl.known, ['2026-11-22']);
  const s = L.status(at('2026-11-22', '22:30'), tl);
  assert.equal(s.state, 'on');
  assert.equal(s.next, undefined);
  assert.equal(s.changeAt, undefined);
});

test('no outages at all: on, no next', () => {
  const s = L.status(at('2026-11-22', '10:00'), L.buildIntervals([today, tomorrow], '1.1'));
  assert.equal(s.state, 'on');
  assert.equal(s.next, undefined);
});

test('dayIntervals clips to day and flags past', () => {
  const tl = L.buildIntervals([today, tomorrow], '2.1');
  const d1 = L.dayIntervals(tl, '2026-11-22', at('2026-11-22', '12:00'));
  assert.equal(d1.length, 1);
  assert.equal(L.fmtRange(d1[0].start, d1[0].end), '22:00–24:00');
  const d2 = L.dayIntervals(tl, '2026-11-23', at('2026-11-23', '03:00'));
  assert.equal(L.fmtRange(d2[0].start, d2[0].end), '00:00–02:00');
  assert.equal(d2[0].past, true);
});

test('fmtDur forms', () => {
  const M = 60000;
  assert.equal(L.fmtDur(72 * M), '1 год 12 хв');
  assert.equal(L.fmtDur(45 * M), '45 хв');
  assert.equal(L.fmtDur(20 * 1000), '<1 хв');
  assert.equal(L.fmtDur(180 * M), '3 год');
});
