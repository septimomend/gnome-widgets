'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const FF = require('../service/lib/firefox.js');

function tmpRoot() { return fs.mkdtempSync(path.join(os.tmpdir(), 'ff-')); }

function groupsDb(root, id, rows) {
  fs.mkdirSync(path.join(root, 'Profile Groups'), { recursive: true });
  const db = new DatabaseSync(path.join(root, 'Profile Groups', `${id}.sqlite`));
  db.exec('CREATE TABLE Profiles (id INTEGER PRIMARY KEY, path TEXT, name TEXT, avatar TEXT, themeId TEXT, themeFg TEXT, themeBg TEXT)');
  const ins = db.prepare('INSERT INTO Profiles (id, path, name, avatar, themeFg, themeBg) VALUES (?, ?, ?, ?, ?, ?)');
  rows.forEach(r => ins.run(...r));
  db.close();
}

test('parseIni reads profiles and StoreID', () => {
  const ini = '[General]\nStartWithLastProfile=1\n\n[Profile1]\nName=work\nIsRelative=0\nPath=/abs/work\n\n[Profile0]\nName=default\nIsRelative=1\nPath=ab.default\nDefault=1\nStoreID=0653ea8a\n\n[Install4F96]\nDefault=ab.default\n';
  assert.deepEqual(FF.parseIni(ini), {
    storeId: '0653ea8a',
    profiles: [
      { name: 'work', path: '/abs/work', relative: false, isDefault: false },
      { name: 'default', path: 'ab.default', relative: true, isDefault: true },
    ],
  });
});

test('lockPid parses the symlink target', () => {
  assert.equal(FF.lockPid('127.0.1.1:+643606'), 643606);
  assert.equal(FF.lockPid('garbage'), null);
});

test('profile groups database wins; running = lock pid alive', () => {
  const root = tmpRoot();
  fs.writeFileSync(path.join(root, 'profiles.ini'), '[Profile0]\nName=default\nIsRelative=1\nPath=b.P3\nDefault=1\nStoreID=s1\n');
  groupsDb(root, 's1', [
    [1, 'a.default', 'Work', 'briefcase', 'rgb(240,230,255)', 'rgb(56,17,71)'],
    [2, 'b.P3', 'Client', 'briefcase', 'rgb(199,178,255)', 'rgb(22,17,43)'],
  ]);
  groupsDb(root, 'other', [[1, 'x', 'Wrong store', null, null, null]]);
  for (const d of ['a.default', 'b.P3']) fs.mkdirSync(path.join(root, d));
  fs.symlinkSync('127.0.1.1:+111', path.join(root, 'a.default', 'lock')); // stale
  fs.symlinkSync('127.0.1.1:+222', path.join(root, 'b.P3', 'lock'));
  const alive = pid => pid === 222;
  assert.deepEqual(FF.readProfiles(root, alive), [
    { name: 'Work', dir: path.join(root, 'a.default'), bg: 'rgb(56,17,71)', fg: 'rgb(240,230,255)', running: false },
    { name: 'Client', dir: path.join(root, 'b.P3'), bg: 'rgb(22,17,43)', fg: 'rgb(199,178,255)', running: true },
  ]);
});

test('falls back to profiles.ini without a groups database', () => {
  const root = tmpRoot();
  fs.writeFileSync(path.join(root, 'profiles.ini'), '[Profile0]\nName=default\nIsRelative=1\nPath=a.default\nDefault=1\n\n[Profile1]\nName=work\nIsRelative=0\nPath=/abs/work\n');
  assert.deepEqual(FF.readProfiles(root, () => false), [
    { name: 'default', dir: path.join(root, 'a.default'), bg: null, fg: null, running: false },
    { name: 'work', dir: '/abs/work', bg: null, fg: null, running: false },
  ]);
});

test('findRoot prefers the snap location and returns null when nothing exists', () => {
  const home = tmpRoot();
  assert.equal(FF.findRoot(home), null);
  const classic = path.join(home, '.mozilla', 'firefox');
  fs.mkdirSync(classic, { recursive: true });
  fs.writeFileSync(path.join(classic, 'profiles.ini'), '');
  assert.equal(FF.findRoot(home), classic);
  const snap = path.join(home, 'snap', 'firefox', 'common', '.mozilla', 'firefox');
  fs.mkdirSync(snap, { recursive: true });
  fs.writeFileSync(path.join(snap, 'profiles.ini'), '');
  assert.equal(FF.findRoot(home), snap);
});
