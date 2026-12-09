'use strict';

const FETCH_MS = 5 * 60000;
const RETRY_MS = 30000;
const AFTER_BOUNDARY_MS = 5000;

// Next fetch: soon after a failure, otherwise every 5 min and just after each schedule boundary.
function nextFetchDelay(now, intervals, ok) {
  if (!ok) return RETRY_MS;
  const b = intervals.flatMap((iv) => [iv.start, iv.end]).filter((d) => d > now).sort((a, c) => a - c)[0];
  return Math.max(1000, Math.min(FETCH_MS, b ? b - now + AFTER_BOUNDARY_MS : FETCH_MS));
}

module.exports = { nextFetchDelay, FETCH_MS, RETRY_MS };
