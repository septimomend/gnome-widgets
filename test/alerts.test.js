const test = require('node:test');
const assert = require('node:assert/strict');
const { dueAlerts } = require('../service/lib/alerts.js');

const at = (hm) => { const [h, m, s = 0] = hm.split(':').map(Number); return new Date(2026, 10, 22, h, m, s); };
const plan = [{ id: 'loe-pre-a', date: at('18:45'), title: 't', body: 'b' }, { id: 'loe-off-a', date: at('19:00'), title: 't2', body: 'b2' }];

test('due once, then never again', () => {
  const fired = new Set();
  assert.deepEqual(dueAlerts(plan, at('18:44:59'), fired).map((p) => p.id), []);
  assert.deepEqual(dueAlerts(plan, at('18:45:01'), fired).map((p) => p.id), ['loe-pre-a']);
  assert.deepEqual(dueAlerts(plan, at('18:45:03'), fired).map((p) => p.id), []);
});

test('after suspend: overdue more than 5 min is skipped, not fired late', () => {
  const fired = new Set();
  assert.deepEqual(dueAlerts(plan, at('22:35'), fired).map((p) => p.id), []);
  assert.ok(fired.has('loe-pre-a') && fired.has('loe-off-a'));
});

test('woke 3 min late: still fired', () => {
  assert.deepEqual(dueAlerts(plan, at('19:03'), new Set()).map((p) => p.id), ['loe-off-a']);
});
