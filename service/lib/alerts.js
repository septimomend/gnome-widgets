'use strict';
// Wall-clock notification dispatch. setTimeout runs on a monotonic clock that stops during
// suspend, so instead the service checks the plan against Date.now() on every tick.

const MAX_LATE_MS = 5 * 60000;

// Returns plan items due now that were not fired yet; marks them (and too-late ones) in `fired`.
function dueAlerts(plan, now, fired, maxLateMs = MAX_LATE_MS) {
  const due = [];
  for (const p of plan) {
    if (fired.has(p.id) || p.date > now) continue;
    fired.add(p.id);
    if (now - p.date <= maxLateMs) due.push(p);
  }
  return due;
}

module.exports = { dueAlerts, MAX_LATE_MS };
