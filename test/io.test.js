const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../service/lib/io.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'desk-'));

test('paths honour XDG vars', () => {
  const p = io.paths({ XDG_STATE_HOME: '/s', XDG_CONFIG_HOME: '/c', HOME: '/h' });
  assert.equal(p.state, '/s/desk-widgets/state.json');
  assert.equal(p.settings, '/c/desk-widgets/settings.json');
  assert.equal(io.paths({ HOME: '/h' }).log, '/h/.local/state/desk-widgets/outages.jsonl');
});

test('writeAtomic leaves no partial file', () => {
  const d = tmp();
  const f = path.join(d, 'state.json');
  io.writeAtomic(f, 'x'.repeat(1 << 20));
  assert.deepEqual(fs.readdirSync(d), ['state.json']);
  assert.equal(fs.statSync(f).size, 1 << 20);
});

test('loadSettings defaults and sanitising', () => {
  const d = tmp();
  assert.deepEqual(io.loadSettings(path.join(d, 'none.json')), { group: null, theme: 'navy', notif: { pre: true, off: true, on: true, fact: true }, dismissSince: null, lang: 'uk' });
  const f = path.join(d, 's.json');
  fs.writeFileSync(f, JSON.stringify({ group: '9.9', theme: 'teal', notif: { pre: false } }));
  const s = io.loadSettings(f);
  assert.equal(s.group, null);
  assert.equal(s.theme, 'teal');
  assert.equal(s.notif.pre, false);
  assert.equal(s.notif.fact, true);
  assert.equal(s.lang, 'uk');
  fs.writeFileSync(f, JSON.stringify({ lang: 'en' }));
  assert.equal(io.loadSettings(f).lang, 'en');
  fs.writeFileSync(f, JSON.stringify({ lang: 'de' }));
  assert.equal(io.loadSettings(f).lang, 'uk');
  fs.writeFileSync(f, '{bad');
  assert.equal(io.loadSettings(f).theme, 'navy');
});

test('readAC', () => {
  const f = path.join(tmp(), 'online');
  fs.writeFileSync(f, '1\n');
  assert.equal(io.readAC(f), true);
  fs.writeFileSync(f, '0\n');
  assert.equal(io.readAC(f), false);
  assert.equal(io.readAC(f + 'x'), null);
});

test('tailLines', () => {
  const f = path.join(tmp(), 'l.jsonl');
  assert.deepEqual(io.tailJSONL(f, 5), []);
  fs.writeFileSync(f, [1, 2, 3, 4, 5, 6].map((n) => JSON.stringify({ n })).join('\n') + '\n');
  assert.deepEqual(io.tailJSONL(f, 2), [{ n: 5 }, { n: 6 }]);
});
