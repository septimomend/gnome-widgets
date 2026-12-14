const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const E = require('../service/lib/ecoflow.js');

// trimmed real reply of a DELTA Pro on battery (grid down), 2026-12-14
const Q = {
  'inv.acInVol': 0, 'inv.acInFreq': 0, 'inv.inputWatts': 0, 'inv.outputWatts': 209, 'inv.cfgAcEnabled': 1,
  'inv.cfgAcXboost': 1, 'inv.cfgAcOutFreq': 1, 'inv.cfgAcOutVoltage': 230000,
  'mppt.inWatts': 0, 'mppt.carState': 0, 'mppt.carOutWatts': 0,
  'pd.wattsInSum': 0, 'pd.wattsOutSum': 208, 'pd.remainTime': 795, 'pd.dcOutState': 1,
  'pd.usb1Watts': 0, 'pd.usb2Watts': 0, 'pd.qcUsb1Watts': 0, 'pd.qcUsb2Watts': 0, 'pd.typec1Watts': 0, 'pd.typec2Watts': 0, 'pd.carWatts': 0,
  'ems.f32LcdShowSoc': 93.141205, 'ems.chgRemainTime': 801, 'bmsMaster.soc': 93,
};

test('flatten + sign string follow the EcoFlow open API rules', () => {
  assert.equal(E.flatten({ sn: 'X', params: { id: 66, cmdSet: 32, enabled: 1 } }), 'params.cmdSet=32&params.enabled=1&params.id=66&sn=X');
  assert.equal(E.flatten({ a: [1, { b: 2 }] }), 'a[0]=1&a[1].b=2');
  assert.equal(E.flatten({}), '');
  const h = E.headers({ accessKey: 'AK', secretKey: 'SK' }, { sn: 'X' }, '123456', '1700000000000');
  const want = crypto.createHmac('sha256', 'SK').update('sn=X&accessKey=AK&nonce=123456&timestamp=1700000000000').digest('hex');
  assert.deepEqual(h, { accessKey: 'AK', nonce: '123456', timestamp: '1700000000000', sign: want });
});

test('parseQuota: grid from AC input voltage, powers, remaining time, outputs', () => {
  const s = E.parseQuota(Q);
  assert.deepEqual(s, {
    grid: false, gridV: 0, soc: 93, inW: 0, outW: 208, acInW: 0, solarW: 0, acOutW: 209, dcOutW: 0,
    charging: false, remainMin: 795, acOn: true, dcOn: false,
  });
  const g = E.parseQuota({ ...Q, 'inv.acInVol': 229500, 'inv.inputWatts': 450, 'pd.wattsInSum': 450, 'pd.wattsOutSum': 200 });
  assert.equal(g.grid, true);
  assert.equal(g.gridV, 230);
  assert.equal(g.charging, true);
  assert.equal(g.remainMin, 801); // time to full while charging
  // full battery on the grid: almost nothing drawn, still grid
  assert.equal(E.parseQuota({ ...Q, 'inv.acInVol': 231000, 'pd.wattsInSum': 3 }).grid, true);
  assert.equal(E.parseQuota({}).grid, null);
});

test('commands for the AC and 12 V outputs', () => {
  assert.deepEqual(E.command('SN', 'ac', false), { sn: 'SN', params: { cmdSet: 32, id: 66, enabled: 0 } });
  assert.deepEqual(E.command('SN', 'dc', true), { sn: 'SN', params: { cmdSet: 32, id: 81, enabled: 1 } });
  assert.equal(E.command('SN', 'x', true), null);
});
