const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('--once writes state from fixture', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-d-'));
  const ac = path.join(d, 'online');
  fs.writeFileSync(ac, '0\n');
  fs.mkdirSync(path.join(d, 'cfg', 'desk-widgets'), { recursive: true });
  fs.writeFileSync(path.join(d, 'cfg', 'desk-widgets', 'settings.json'), JSON.stringify({ group: '2.1' }));
  fs.mkdirSync(path.join(d, '.mozilla', 'firefox'), { recursive: true });
  fs.writeFileSync(path.join(d, '.mozilla', 'firefox', 'profiles.ini'), '[Profile0]\nName=work\nIsRelative=1\nPath=w.work\n');
  execFileSync(process.execPath, [path.join(__dirname, '..', 'service', 'desk-widgetsd.js'), '--once'], {
    env: { ...process.env, HOME: d, XDG_STATE_HOME: path.join(d, 'st'), XDG_CONFIG_HOME: path.join(d, 'cfg'), DESK_API_FILE: path.join(__dirname, 'fixtures', 'api.json'), DESK_AC_PATH: ac, DESK_NO_NOTIFY: '1' },
    timeout: 10000,
  });
  const s = JSON.parse(fs.readFileSync(path.join(d, 'st', 'desk-widgets', 'state.json'), 'utf8'));
  assert.equal(s.v, 1);
  assert.equal(s.group, '2.1');
  assert.equal(s.fact.online, false);
  assert.ok(fs.existsSync(path.join(d, 'st', 'desk-widgets', 'cache.json')));
  const ff = JSON.parse(fs.readFileSync(path.join(d, 'st', 'desk-widgets', 'firefox.json'), 'utf8'));
  assert.equal(ff.v, 1);
  assert.deepEqual(ff.profiles.map(p => [p.name, p.dir, p.running]), [['work', path.join(d, '.mozilla', 'firefox', 'w.work'), false]]);
});

test('retryDelay: 30 s after a failed fetch, up to 5 min after success', () => {
  const { nextFetchDelay } = require('../service/lib/timing.js');
  const now = new Date(2026, 11, 8, 20, 0);
  assert.equal(nextFetchDelay(now, [], false), 30000);
  assert.equal(nextFetchDelay(now, [], true), 300000);
  const soon = [{ start: new Date(2026, 11, 8, 20, 1), end: new Date(2026, 11, 8, 22, 0) }];
  assert.equal(nextFetchDelay(now, soon, true), 65000);
});
