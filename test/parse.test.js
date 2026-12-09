const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseSchedule, extractItems } = require('../service/lib/schedule.js');

const fx = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');

test('today fixture: date, asOf, groups', () => {
  const s = parseSchedule(fx('today.html'));
  assert.equal(s.date, '2026-11-22');
  assert.deepEqual(s.asOf, { time: '18:20', date: '2026-11-22' });
  assert.deepEqual(s.groups['3.1'], []);
  assert.deepEqual(s.groups['2.1'], [[1320, 1440]]);
  assert.deepEqual(s.groups['1.1'], []);
  assert.equal(Object.keys(s.groups).length, 12);
});

test('five intervals incl half hours and 24:00', () => {
  const s = parseSchedule(fx('five.html'));
  assert.equal(s.date, '2026-01-18');
  assert.deepEqual(s.groups['6.1'], [[60, 330], [480, 540], [660, 690], [900, 1110], [1320, 1440]]);
});

test('header without <b> parses; zero-length interval dropped', () => {
  const s = parseSchedule(fx('nobold.html'));
  assert.equal(s.date, '2024-08-12');
  assert.equal(s.asOf.time, '00:00');
  assert.deepEqual(s.groups['1.2'], []);
});

test('empty or headerless input -> null', () => {
  assert.equal(parseSchedule(''), null);
  assert.equal(parseSchedule(null), null);
  assert.equal(parseSchedule('<p>щось інше</p>'), null);
});

test('missing group line -> key absent', () => {
  const s = parseSchedule('<p>Графік погодинних відключень на 01.02.2026</p><p>Група 1.1. Електроенергія є.</p>');
  assert.ok(!('3.1' in s.groups));
  assert.equal(s.asOf, null);
});

test('extractItems on saved API json', () => {
  const api = JSON.parse(fx('api.json'));
  const it = extractItems(api);
  assert.match(it.today, /Група 3\.1/);
  assert.equal(it.tomorrow, null);
  assert.deepEqual(extractItems({}), { today: null, tomorrow: null });
});

test('extractItems: API now returns a plain JSON array (Dec 2026)', () => {
  const items = extractItems(JSON.parse(fx('api-array.json')));
  assert.ok(items.today && items.today.includes('Графік погодинних відключень'));
  assert.ok(parseSchedule(items.today));
});
