'use strict';
// Builds the JSON document the GNOME extension renders.

const S = require('./schedule.js');
const { mismatch } = require('./fact.js');

const ser = (v) => (v instanceof Date ? v.toISOString()
  : Array.isArray(v) ? v.map(ser)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ser(x)])) : v);

function timeline(data, group) {
  if (!data || !group) return { intervals: [], known: [], missingGroup: true };
  return S.buildIntervals([S.parseSchedule(data.today), S.parseSchedule(data.tomorrow)], group);
}

function buildState({ now, data, settings, fact, ac, recentOutages = [] }) {
  const group = settings.group || null;
  const { refreshAt, now: _now, ...model } = S.buildModel({ now, data, group });
  const tl = timeline(data, group);
  const st = S.status(now, tl);
  if (st.from && (model.kind === 'on' || model.kind === 'off')) model.from = st.from;
  return ser({
    v: 1,
    generatedAt: now,
    group,
    theme: S.resolveTheme(settings.theme),
    model,
    fact: { online: fact.online, since: fact.since, inSchedule: fact.inSchedule, dismissed: fact.dismissed, percent: ac ? ac.percent : null },
    mismatch: group ? mismatch(fact, tl.intervals, now) : null,
    recentOutages,
  });
}

module.exports = { buildState, timeline };
