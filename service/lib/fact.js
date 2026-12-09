'use strict';
// Fact of grid power from the laptop's AC adapter, compared with the LOE schedule.

const { fmtDur, fmtHM } = require('./schedule.js');

const GRACE_MS = 10 * 60000; // AC lost this long before a scheduled start still counts as scheduled
const MISMATCH_MS = 5 * 60000; // schedule says off, AC still present after this long -> flag

const initialFact = () => ({ online: null, since: null, inSchedule: null, dismissed: false });

function currentInterval(now, intervals) {
  return intervals.find((iv) => iv.start - GRACE_MS <= now && now < iv.end) || null;
}

const inScheduleAt = (now, intervals) => currentInterval(now, intervals) !== null;

function factStep(fact, acOnline, now, intervals) {
  if (fact.online === acOnline) return { fact, events: [] };
  const iso = now.toISOString();
  if (!acOnline) {
    const inSchedule = inScheduleAt(now, intervals);
    return {
      fact: { online: false, since: iso, inSchedule, dismissed: false },
      events: [{ type: 'lost', at: now, inSchedule }],
    };
  }
  const events = [];
  if (fact.online === false) {
    const start = new Date(fact.since);
    events.push({ type: 'restored', at: now, start, durMs: now - start, inSchedule: !!fact.inSchedule, dismissed: !!fact.dismissed });
  }
  return { fact: { online: true, since: iso, inSchedule: null, dismissed: false }, events };
}

// Fact from the previous state.json, so a service restart mid-outage keeps `since`
// and does not raise a second «Світло зникло».
function seedFact(prev) {
  const f = prev && prev.v === 1 && prev.fact;
  if (!f || typeof f.online !== 'boolean' || !f.since || Number.isNaN(Date.parse(f.since))) return initialFact();
  return { online: f.online, since: f.since, inSchedule: f.online ? null : !!f.inSchedule, dismissed: !f.online && !!f.dismissed };
}

const dismiss =(fact) => (fact.online === false ? { ...fact, dismissed: true } : fact);

function mismatch(fact, intervals, now) {
  if (fact.online === false) return fact.inSchedule || fact.dismissed ? null : 'lost-outside';
  if (fact.online === true) {
    const iv = intervals.find((x) => x.start <= now && now < x.end);
    if (iv && now - iv.start > MISMATCH_MS) return 'off-but-power';
  }
  return null;
}

function logLine(ev) {
  if (ev.type !== 'restored' || ev.dismissed) return null;
  return JSON.stringify({ start: ev.start.toISOString(), end: ev.at.toISOString(), durMin: Math.round(ev.durMs / 60000), inSchedule: ev.inSchedule });
}

function factNotification(ev, intervals = []) {
  if (!ev.inSchedule) return null;
  if (ev.type === 'lost') {
    const iv = currentInterval(ev.at, intervals);
    return { title: 'Світло зникло', body: iv ? `За графіком до ${fmtHM(iv.end, true)}.` : 'За графіком.' };
  }
  if (ev.type === 'restored' && !ev.dismissed) return { title: 'Світло повернулось', body: `Без світла ${fmtDur(ev.durMs)}.` };
  return null;
}

module.exports = { initialFact, seedFact, factStep, inScheduleAt, mismatch, dismiss, logLine, factNotification, GRACE_MS, MISMATCH_MS };
