import test from 'node:test';
import assert from 'node:assert/strict';
import { stationView } from '../extension/desk-widgets@septimomend/station.js';

const now = Date.parse('2026-12-14T13:56:00Z');
const base = { v: 1, name: 'DELTA Pro-0293', at: '2026-12-14T13:55:22Z', error: null, cmd: null, grid: false, gridV: 0, soc: 93, inW: 0, outW: 208, acInW: 0, solarW: 0, acOutW: 208, dcOutW: 0, charging: false, remainMin: 795, acOn: true, dcOn: false };

test('on battery: amber status, time left, outputs with their state', () => {
  const v = stationView(base, now);
  assert.equal(v.title, 'DELTA PRO-0293');
  assert.deepEqual([v.status, v.statusColor], ['ВІД БАТАРЕЇ', 'amber']);
  assert.deepEqual([v.soc, v.ringColor, v.ringFrac], ['93%', 'green', 0.93]);
  assert.deepEqual([v.remainLabel, v.remain], ['залишилось', '13 год 15 хв']);
  assert.deepEqual([v.inW, v.outW], ['0 Вт', '208 Вт']);
  assert.deepEqual(v.sources.map(r => [r.name, r.w]), [['Мережа', '0 Вт'], ['Сонце', '0 Вт']]);
  assert.deepEqual(v.outputs.map(o => [o.what, o.name, o.w, o.on, o.pending]), [['ac', 'AC', '208 Вт', true, false], ['dc', '12 В', '0 Вт', false, false]]);
  assert.equal(v.stale, false);
});

test('on grid and charging; low battery colours; pending and failed commands; stale data', () => {
  const g = stationView({ ...base, grid: true, gridV: 230, charging: true, inW: 450, remainMin: 50 }, now);
  assert.deepEqual([g.status, g.statusColor, g.remainLabel, g.remain], ['МЕРЕЖА · 230 В', 'green', 'до повного', '50 хв']);
  assert.equal(stationView({ ...base, soc: 35 }, now).ringColor, 'amber');
  assert.equal(stationView({ ...base, soc: 15 }, now).ringColor, 'red');
  const p = stationView({ ...base, cmd: { id: 1, what: 'ac', on: false, status: 'pending' } }, now);
  assert.deepEqual([p.outputs[0].on, p.outputs[0].pending], [false, true]); // shows the requested state
  const e = stationView({ ...base, cmd: { id: 1, what: 'dc', on: true, status: 'error', error: 'EcoFlow 1006: x' } }, now);
  assert.equal(e.error, 'не вдалося перемкнути 12 В');
  const s = stationView({ ...base, at: '2026-12-14T13:40:00Z' }, now);
  assert.deepEqual([s.stale, s.status, s.statusColor], [true, 'НЕМАЄ ЗВ’ЯЗКУ · ДАНІ ВІД 15:40', 'red']);
  assert.equal(stationView(null, now).status, 'НЕМАЄ ДАНИХ ВІД СЕРВІСУ');
});

test('an accepted command stays pending until the station reports it (cloud lag), at most 40 s', () => {
  const at = new Date(now - 10000).toISOString();
  const v = stationView({ ...base, dcOn: false, cmd: { id: 2, what: 'dc', on: true, status: 'ok', at } }, now);
  assert.deepEqual([v.outputs[1].on, v.outputs[1].pending], [true, true]);
  const done = stationView({ ...base, dcOn: true, cmd: { id: 2, what: 'dc', on: true, status: 'ok', at } }, now);
  assert.deepEqual([done.outputs[1].on, done.outputs[1].pending], [true, false]);
  const old = stationView({ ...base, dcOn: false, cmd: { id: 2, what: 'dc', on: true, status: 'ok', at: new Date(now - 60000).toISOString() } }, now);
  assert.deepEqual([old.outputs[1].on, old.outputs[1].pending], [false, false]); // trust the station again
});
