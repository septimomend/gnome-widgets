import test from 'node:test';
import assert from 'node:assert/strict';
import { monthGrid } from '../extension/desk-widgets@septimomend/calendar.js';

test('December 2026: Monday-first grid with ISO weeks, today and weekends', () => {
  const g = monthGrid(new Date(2026, 11, 9, 14, 0));
  assert.equal(g.title, 'ГРУДЕНЬ 2026');
  assert.deepEqual(g.head, ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'НД']);
  assert.equal(g.weeks.length, 5);
  assert.deepEqual(g.weeks.map(w => w.week), [49, 50, 51, 52, 53]);
  // 1 Dec 2026 is a Tuesday: Monday cell is 30 Nov, outside the month
  assert.deepEqual(g.weeks[0].days[0], { d: 30, inMonth: false, today: false, weekend: false });
  assert.deepEqual(g.weeks[0].days[1], { d: 1, inMonth: true, today: false, weekend: false });
  const wed = g.weeks[1].days[2];
  assert.deepEqual(wed, { d: 9, inMonth: true, today: true, weekend: false });
  assert.equal(g.weeks[1].days[5].weekend, true);
  assert.equal(g.weeks[1].days[6].weekend, true);
  assert.equal(g.weeks[1].current, true);
  assert.equal(g.weeks[0].current, false);
  // last row ends on Sunday 3 Jan 2027
  assert.deepEqual(g.weeks[4].days[6], { d: 3, inMonth: false, today: false, weekend: true });
});

test('month starting on Monday and six-row months', () => {
  const jun = monthGrid(new Date(2026, 5, 15)); // 1 Jun 2026 is Monday
  assert.equal(jun.weeks[0].days[0].d, 1);
  assert.equal(jun.weeks[0].days[0].inMonth, true);
  const aug = monthGrid(new Date(2026, 7, 1)); // 1 Aug 2026 is Saturday, 31 days -> 6 rows
  assert.equal(aug.weeks.length, 6);
  assert.equal(aug.title, 'СЕРПЕНЬ 2026');
});
