import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceRows } from '../extension/desk-widgets@septimomend/peripherals.js';

const now = Date.UTC(2026, 11, 10, 12, 0);
test('deviceRows: colours, icons, disconnected and charging', () => {
  const rows = deviceRows([
    { name: 'MX Keys S', kind: 'keyboard', pct: 70, charging: false, connected: true, seenAt: now },
    { name: 'MX Anywhere 3S', kind: 'mouse', pct: 15, charging: false, connected: true, seenAt: now },
    { name: 'Zone 300', kind: 'headset', pct: 8, charging: true, connected: true, seenAt: now },
    { name: 'Pebble', kind: 'mouse', pct: 5, charging: false, connected: true, seenAt: now },
    { name: 'Old', kind: 'gaming-input', pct: 40, charging: false, connected: false, seenAt: now - 3 * 3600e3 },
  ], now);
  assert.deepEqual(rows.map(r => [r.icon, r.value, r.color, r.frac, r.sub]), [
    ['input-keyboard-symbolic', '70%', 'green', 0.7, ''],
    ['input-mouse-symbolic', '15%', 'amber', 0.15, ''],
    ['audio-headset-symbolic', '8%', 'cyan', 0.08, 'заряджається'],
    ['input-mouse-symbolic', '5%', 'red', 0.05, ''],
    ['input-gaming-symbolic', '40%', 'dim', 0.4, 'відключено · 3 год тому'],
  ]);
  assert.equal(deviceRows([{ name: 'X', kind: 'keyboard', pct: 50, connected: false, seenAt: now - 5 * 60e3 }], now)[0].sub, 'відключено · 5 хв тому');
  assert.equal(deviceRows([{ name: 'X', kind: 'x', pct: null, connected: true, seenAt: now }], now)[0].value, '—');
  assert.deepEqual(deviceRows(null, now), []);
});
