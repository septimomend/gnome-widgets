import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCpu, cpuPercent, parseMem, diskInfo, batteryInfo, pickTemp, sysRings, rgba01 } from '../extension/desk-widgets@septimomend/sysinfo.js';

const STAT1 = 'cpu  100 0 50 800 50 0 0 0 0 0\ncpu0 1 2 3 4 5 0 0 0 0 0\n';
const STAT2 = 'cpu  130 0 70 930 70 0 0 0 0 0\ncpu0 1 2 3 4 5 0 0 0 0 0\n';

test('cpu: busy share between two /proc/stat samples (iowait counts as idle)', () => {
  const a = parseCpu(STAT1), b = parseCpu(STAT2);
  assert.deepEqual(a, { total: 1000, idle: 850 });
  assert.equal(cpuPercent(a, b), 25); // 50 busy of 200
  assert.equal(cpuPercent(null, b), null);
  assert.equal(cpuPercent(b, b), null);
  assert.equal(parseCpu('garbage'), null);
});

test('memory: used = total - available', () => {
  const m = parseMem('MemTotal:       32301788 kB\nMemFree: 1 kB\nMemAvailable:   27492288 kB\n');
  assert.equal(m.pct, 15);
  assert.equal(m.usedGb, '4.6');
  assert.equal(m.totalGb, '31');
  assert.equal(parseMem(''), null);
});

test('battery: on mains, charging, discharging with time left', () => {
  assert.deepEqual(batteryInfo({ capacity: '100', status: 'Not charging' }), { pct: 100, state: 'mains', sub: 'від мережі' });
  assert.deepEqual(batteryInfo({ capacity: '100', status: 'Full' }), { pct: 100, state: 'mains', sub: 'від мережі' });
  assert.deepEqual(batteryInfo({ capacity: '64', status: 'Charging' }), { pct: 64, state: 'charging', sub: 'заряджається' });
  // 3.518 Ah left at 1.6 A -> 2 h 11 min
  assert.deepEqual(batteryInfo({ capacity: '100', status: 'Discharging', charge_now: '3518000', current_now: '1600000' }), { pct: 100, state: 'battery', sub: '2:11 лиш.' });
  // energy-based batteries (µWh / µW)
  assert.equal(batteryInfo({ capacity: '50', status: 'Discharging', energy_now: '20000000', power_now: '10000000' }).sub, '2:00 лиш.');
  assert.equal(batteryInfo({ capacity: '50', status: 'Discharging' }).sub, 'від батареї');
  assert.equal(batteryInfo({}), null);
});

test('temperature: package sensor first, then TCPU, in °C', () => {
  assert.equal(pickTemp([{ type: 'INT3400 Thermal', temp: '20000' }, { type: 'TCPU', temp: '49050' }, { type: 'x86_pkg_temp', temp: '78000' }]), 78);
  assert.equal(pickTemp([{ type: 'TCPU', temp: '49050' }]), 49);
  assert.equal(pickTemp([]), null);
});

test('disk: used share of the root filesystem', () => {
  // 466 GiB fs, 175 GiB available to the user
  const d = diskInfo(466 * 2 ** 30, 175 * 2 ** 30);
  assert.deepEqual(d, { pct: 62, usedGb: '291', totalGb: '466' });
  assert.equal(diskInfo(0, 0), null);
});

test('rings: battery, CPU (temperature as subtitle), RAM, disk; warning colours', () => {
  const r = sysRings({ cpu: 12, temp: 52, mem: { pct: 15, usedGb: '4.6', totalGb: '31' }, disk: { pct: 62, usedGb: '291', totalGb: '466' }, bat: { pct: 100, state: 'mains', sub: 'від мережі' } });
  assert.deepEqual(r.map(x => [x.key, x.title, x.value, x.sub, x.frac, x.color]), [
    ['bat', 'БАТАРЕЯ', '100%', 'від мережі', 1, 'green'],
    ['cpu', 'ПРОЦЕСОР', '12%', '52°C', 0.12, 'cyan'],
    ['mem', 'RAM', '15%', '4.6/31 ГБ', 0.15, 'cyan'],
    ['disk', 'ДИСК', '62%', '291/466 ГБ', 0.62, 'cyan'],
  ]);
  const hot = sysRings({ cpu: 91, temp: 70, mem: { pct: 90, usedGb: '28', totalGb: '31' }, disk: { pct: 96, usedGb: '447', totalGb: '466' }, bat: { pct: 15, state: 'battery', sub: '0:20 лиш.' } });
  assert.deepEqual(hot.map(x => x.color), ['red', 'red', 'amber', 'red']);
  assert.equal(sysRings({ cpu: 10, temp: 85 })[1].color, 'amber'); // hot CPU at low load still warns
  assert.equal(sysRings({ cpu: 10, temp: null })[1].sub, '');
  assert.equal(sysRings({ bat: { pct: 35, state: 'battery', sub: '' } })[0].color, 'amber');
  const none = sysRings({});
  assert.deepEqual(none.map(x => [x.value, x.frac, x.color]), [['—', 0, 'dim'], ['—', 0, 'dim'], ['—', 0, 'dim'], ['—', 0, 'dim']]);
});

test('colour strings to cairo rgba', () => {
  assert.deepEqual(rgba01('#FF8000'), [1, 128 / 255, 0, 1]);
  assert.deepEqual(rgba01('rgba(143,176,214,0.18)'), [143 / 255, 176 / 255, 214 / 255, 0.18]);
});
