import test from 'node:test';
import assert from 'node:assert/strict';
import { targetMonitors, cornerPos, resolvePos, monitorAt, toRel, isDoubleClick } from '../extension/desk-widgets@septimomend/layout.js';

// two monitors side by side: 1920x1080 primary on the left, 2560x1440 on the right
const MON = [{ x: 0, y: 0, width: 1920, height: 1080 }, { x: 1920, y: 0, width: 2560, height: 1440 }];
const W = 380, H = 420;

test('targetMonitors', () => {
  assert.deepEqual(targetMonitors(undefined, MON, 0), [0]);
  assert.deepEqual(targetMonitors('primary', MON, 1), [1]);
  assert.deepEqual(targetMonitors('all', MON, 0), [0, 1]);
  assert.deepEqual(targetMonitors(1, MON, 0), [1]);
  assert.deepEqual(targetMonitors(5, MON, 0), [0]); // monitor unplugged -> primary
});

test('cornerPos is relative to the monitor', () => {
  assert.deepEqual(cornerPos(MON[0], W, H, 'tr'), { x: 1920 - 380 - 32, y: 64 });
  assert.deepEqual(cornerPos(MON[0], W, H, 'tl'), { x: 32, y: 64 });
  assert.deepEqual(cornerPos(MON[1], W, H, 'br'), { x: 2560 - 380 - 32, y: 1440 - 420 - 80 });
  assert.deepEqual(cornerPos(MON[1], W, H, 'bl'), { x: 32, y: 1440 - 420 - 80 });
});

test('resolvePos: saved relative pos -> absolute; default top-right', () => {
  assert.deepEqual(resolvePos(undefined, MON[1], W, H), { x: 1920 + 2560 - 380 - 32, y: 64 });
  assert.deepEqual(resolvePos({ x: 100, y: 200 }, MON[1], W, H), { x: 2020, y: 200 });
});

test('resolvePos clamps inside the monitor (pos saved on a bigger screen)', () => {
  assert.deepEqual(resolvePos({ x: 2400, y: 1300 }, MON[0], W, H), { x: 1920 - 380, y: 1080 - 420 });
  assert.deepEqual(resolvePos({ x: -50, y: -10 }, MON[0], W, H), { x: 0, y: 0 });
  assert.deepEqual(resolvePos({ x: 10, y: 10 }, { x: 0, y: 0, width: 300, height: 300 }, W, H), { x: 0, y: 0 });
});

test('resolvePos ignores garbage', () => {
  assert.deepEqual(resolvePos({ x: 'a', y: null }, MON[0], W, H), { x: 1920 - 380 - 32, y: 64 });
});

test('monitorAt: containing monitor, else nearest', () => {
  assert.equal(monitorAt(MON, 500, 500), 0);
  assert.equal(monitorAt(MON, 3000, 1200), 1);
  assert.equal(monitorAt(MON, 1000, 1300), 0); // below the short left monitor -> nearest
  assert.equal(monitorAt(MON, 9000, 100), 1);
});

test('toRel', () => {
  assert.deepEqual(toRel(2020, 200, MON[1]), { x: 100, y: 200 });
});

test('isDoubleClick: Clutter 14 has no click count, so compare two presses', () => {
  const a = { time: 1000, x: 100, y: 100 };
  assert.equal(isDoubleClick(null, a), false);
  assert.equal(isDoubleClick(a, { time: 1300, x: 103, y: 98 }), true);
  assert.equal(isDoubleClick(a, { time: 1500, x: 100, y: 100 }), false); // too slow
  assert.equal(isDoubleClick(a, { time: 1200, x: 140, y: 100 }), false); // moved: a drag, not a double click
});

import { SCALES, scaleOf } from '../extension/desk-widgets@septimomend/layout.js';

test('widget scale: menu steps and sanitising the saved value', () => {
  assert.deepEqual(SCALES, [0.8, 1, 1.25, 1.5, 1.75, 2]);
  assert.equal(scaleOf(undefined), 1);
  assert.equal(scaleOf(1.5), 1.5);
  assert.equal(scaleOf(1.3), 1.3);   // hand-edited values are fine
  assert.equal(scaleOf(9), 2);       // clamped
  assert.equal(scaleOf(0.1), 0.5);
  assert.equal(scaleOf('big'), 1);
});

import { panelStyle } from '../extension/desk-widgets@septimomend/layout.js';
test('panelStyle: opaque background over a maximized window, base style otherwise', () => {
  const base = ' background-color: rgba(0,0,0,0) !important;';
  assert.equal(panelStyle(base, false), base);
  assert.equal(panelStyle(base, true), 'background-color: #303030 !important;');
  assert.equal(panelStyle('color: red; background-color: blue;', true), 'color: red; background-color: #303030 !important;');
  assert.equal(panelStyle(null, true), 'background-color: #303030 !important;');
  assert.equal(panelStyle(null, false), null);
  // our own transparent mode: no matter what the base says
  assert.equal(panelStyle(null, 'clear'), 'background-color: rgba(0,0,0,0) !important;');
  assert.equal(panelStyle('color: red; background-color: #000;', 'clear'), 'color: red; background-color: rgba(0,0,0,0) !important;');
  assert.equal(panelStyle(null, 'solid'), 'background-color: #303030 !important;');
  // Multi Monitors Bar prepends whatever style it found (ours, if a window was maximized then):
  // keep only the last background, as CSS would, so the stale one cannot win.
  assert.equal(panelStyle('background-color: #000000 !important; background-color: rgba(0,0,0,0) !important;', false),
    'background-color: rgba(0,0,0,0) !important;');
  assert.equal(panelStyle('color: red; background-color: #000000 !important; background-color: rgba(0,0,0,0) !important;', false),
    'color: red; background-color: rgba(0,0,0,0) !important;');
});

import { showDesktopPlan } from '../extension/desk-widgets@septimomend/layout.js';
test('showDesktopPlan: minimize what is open, otherwise bring back what we minimized', () => {
  const w = (id, minimized, eligible = true) => ({ id, minimized, eligible });
  assert.deepEqual(showDesktopPlan([w(1, false), w(2, true), w(3, false, false)], []), { minimize: [1], restore: [] });
  // nothing open: restore the ones we hid that still exist and are still minimized
  assert.deepEqual(showDesktopPlan([w(1, true), w(2, true)], [1, 5]), { minimize: [], restore: [1] });
  // user reopened one window meanwhile: next click hides it again instead of restoring
  assert.deepEqual(showDesktopPlan([w(1, false), w(2, true)], [1, 2]), { minimize: [1], restore: [] });
  assert.deepEqual(showDesktopPlan([], []), { minimize: [], restore: [] });
});

import { monitorKey, posFor } from '../extension/desk-widgets@septimomend/layout.js';
test('monitors are told apart by EDID, not by their index', () => {
  assert.equal(monitorKey({ connector: 'DP-6', vendor: 'DEL', product: 'DELL P2417H', serial: 'CW6Y769R1CPS' }), 'DEL DELL P2417H CW6Y769R1CPS');
  // no usable serial: the connector keeps two identical panels apart
  assert.equal(monitorKey({ connector: 'eDP-1', vendor: 'LGD', product: '0x0753', serial: '0x00000000' }), 'LGD 0x0753 @eDP-1');
  assert.equal(monitorKey({ connector: 'HDMI-1', vendor: 'GSM', product: 'LG', serial: '' }), 'GSM LG @HDMI-1');
  const MONS = [{ key: 'B' }, { key: 'A' }]; // after re-plugging, A is now index 1
  assert.deepEqual(targetMonitors('A', MONS, 0), [1]);
  assert.deepEqual(targetMonitors('Z', MONS, 0), [0]); // that monitor is not connected -> primary
  assert.deepEqual(targetMonitors('all', MONS, 0), [0, 1]);
  assert.deepEqual(targetMonitors(1, MONS, 0), [1]); // settings from before keys: index
  assert.deepEqual(posFor({ A: { x: 1, y: 2 }, 0: { x: 9, y: 9 } }, 'A', 0), { x: 1, y: 2 });
  assert.deepEqual(posFor({ 0: { x: 9, y: 9 } }, 'A', 0), { x: 9, y: 9 }); // old index entry until moved
  assert.equal(posFor({ 0: { x: 9, y: 9 } }, 'A', 1), undefined);
  assert.equal(posFor(undefined, 'A', 0), undefined);
});
