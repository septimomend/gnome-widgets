// Copied from loe-widget/svitlo-loe.js 2026-12-08 — keep in sync.
'use strict';

const API_URL = 'https://api.loe.lviv.ua/api/menus?page=1&type=photo-grafic';
const SITE_URL = 'https://poweron.loe.lviv.ua/';
const GROUPS = ['1.1', '1.2', '2.1', '2.2', '3.1', '3.2', '4.1', '4.2', '5.1', '5.2', '6.1', '6.2'];

// ───────────────────────── pure logic (tested in Node) ─────────────────────────

const toMin = (hh, mm) => Number(hh) * 60 + Number(mm);
const isoDate = (dd, mm, yyyy) => `${yyyy}-${mm}-${dd}`;

function htmlToLines(html) {
  return String(html)
    .replace(/<\/(p|div)>|<br\s*\/?>|<\/br>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

function parseSchedule(rawHtml) {
  if (!rawHtml) return null;
  const lines = htmlToLines(rawHtml);
  let date = null;
  let asOf = null;
  const groups = {};
  for (const line of lines) {
    let m = line.match(/Графік погодинних відключень на (\d{2})\.(\d{2})\.(\d{4})/);
    if (m) { date = isoDate(m[1], m[2], m[3]); continue; }
    m = line.match(/станом на (\d{2}):(\d{2}) (\d{2})\.(\d{2})\.(\d{4})/);
    if (m) { asOf = { time: `${m[1]}:${m[2]}`, date: isoDate(m[3], m[4], m[5]) }; continue; }
    m = line.match(/^Група (\d\.\d)\.\s*(.*)$/);
    if (!m) continue;
    const id = m[1];
    const rest = m[2];
    const pairs = [];
    let matched = false;
    for (const p of rest.matchAll(/з (\d{2}):(\d{2}) до (\d{2}):(\d{2})/g)) {
      const a = toMin(p[1], p[2]);
      const b = toMin(p[3], p[4]);
      matched = true;
      if (b > a) pairs.push([a, b]);
    }
    if (matched || /Електроенергія є/.test(rest)) groups[id] = pairs;
    // a group line we cannot read stays absent -> "unknown", never "світло є"
  }
  if (!date) return null;
  return { date, asOf, groups };
}

function extractItems(api) {
  const out = { today: null, tomorrow: null };
  // LOE returns either a hydra collection or (since Dec 2026) a plain JSON array
  const menus = Array.isArray(api) ? api : (api && (api['hydra:member'] || api.member)) || [];
  for (const menu of menus) {
    for (const it of menu.menuItems || []) {
      if (it.name === 'Today' && it.rawHtml) out.today = it.rawHtml;
      if (it.name === 'Tomorrow' && it.rawHtml) out.tomorrow = it.rawHtml;
    }
  }
  return out;
}

const pad2 = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
function dayStart(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
const atMin = (iso, min) => { const d = dayStart(iso); d.setMinutes(min); return d; };
const nextDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

// days: parsed schedules (or null) in any order; duplicates of a date are ignored.
function buildIntervals(days, group) {
  const known = [];
  let missingGroup = false;
  const raw = [];
  for (const s of days) {
    if (!s || known.includes(s.date)) continue;
    if (!(group in s.groups)) { missingGroup = true; continue; }
    known.push(s.date);
    for (const [a, b] of s.groups[group]) raw.push({ start: atMin(s.date, a), end: atMin(s.date, b) });
  }
  known.sort();
  raw.sort((x, y) => x.start - y.start);
  const intervals = [];
  for (const iv of raw) {
    const last = intervals[intervals.length - 1];
    if (last && iv.start <= last.end) { if (iv.end > last.end) last.end = iv.end; }
    else intervals.push({ start: iv.start, end: iv.end });
  }
  return { intervals, known, missingGroup };
}

function status(now, tl) {
  if (tl.missingGroup || !tl.known.includes(isoOf(now))) return { state: 'unknown', progress: 0 };
  const ivs = tl.intervals;
  const i = ivs.findIndex((iv) => iv.start <= now && now < iv.end);
  if (i >= 0) {
    const cur = ivs[i];
    return {
      state: 'off', current: cur, next: ivs[i + 1], from: cur.start, changeAt: cur.end,
      progress: (now - cur.start) / (cur.end - cur.start),
    };
  }
  const next = ivs.find((iv) => iv.start > now);
  if (!next) return { state: 'on', progress: 0 };
  const prev = [...ivs].reverse().find((iv) => iv.end <= now);
  const windowStart = dayStart(tl.known[0]);
  const from = prev && prev.end > windowStart ? prev.end : windowStart;
  return { state: 'on', next, from, changeAt: next.start, progress: (now - from) / (next.start - from) };
}

function dayIntervals(tl, iso, now) {
  const a = dayStart(iso);
  const b = nextDay(a);
  return tl.intervals
    .filter((iv) => iv.end > a && iv.start < b)
    .map((iv) => {
      const start = iv.start < a ? a : iv.start;
      const end = iv.end > b ? b : iv.end;
      return { start, end, past: end <= now };
    });
}

function fmtDur(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return '<1 хв';
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} хв`;
  return r ? `${h} год ${r} хв` : `${h} год`;
}

function fmtHM(d, asEnd) {
  if (asEnd && d.getHours() === 0 && d.getMinutes() === 0) return '24:00';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
const fmtRange = (a, b) => `${fmtHM(a)}–${fmtHM(b, true)}`;

const PRE_MIN = 15;

function whenLabel(target, ref) {
  const t = isoOf(target);
  if (t === isoOf(ref)) return fmtHM(target);
  if (t === isoOf(nextDay(ref))) return `завтра ${fmtHM(target)}`;
  return `${pad2(target.getDate())}.${pad2(target.getMonth() + 1)} ${fmtHM(target)}`;
}

function planNotifications(tl, now, prefs, group) {
  if (tl.missingGroup) return [];
  const out = [];
  const g = `Гр. ${group}`;
  tl.intervals.forEach((iv, i) => {
    const dur = fmtDur(iv.end - iv.start);
    const endHM = fmtHM(iv.end, true);
    const key = iv.start.toISOString();
    if (prefs.pre) out.push({
      id: `loe-pre-${key}`, date: new Date(iv.start - PRE_MIN * 60000),
      title: `${g} — відключення о ${fmtHM(iv.start)}`,
      body: `Через ${PRE_MIN} хв. За графіком без світла ${dur}, до ${endHM}.`,
    });
    if (prefs.off) out.push({
      id: `loe-off-${key}`, date: iv.start,
      title: `${g} — відключення за графіком`,
      body: `Без світла до ${endHM} (${dur}).`,
    });
    if (prefs.on) {
      const nx = tl.intervals[i + 1];
      out.push({
        id: `loe-on-${key}`, date: iv.end,
        title: `${g} — світло має з’явитися`,
        body: nx ? `За графіком. Наступне відключення: ${whenLabel(nx.start, iv.end)}.`
          : 'За графіком. Наступних відключень у графіку немає.',
      });
    }
  });
  return out.filter((n) => n.date > now).sort((a, b) => a.date - b.date);
}

function resolveGroup(param, saved) {
  const p = param == null ? '' : String(param).trim();
  if (GROUPS.includes(p)) return p;
  return GROUPS.includes(saved) ? saved : null;
}

// 48 half-hour cells: 0 free, 1 outage, 2 past free, 3 past outage
function dayStrip(tl, iso, now) {
  const base = dayStart(iso);
  return Array.from({ length: 48 }, (_, i) => {
    const a = new Date(base); a.setMinutes(i * 30);
    const b = new Date(base); b.setMinutes(i * 30 + 30);
    const out = tl.intervals.some((iv) => iv.start < b && iv.end > a);
    return (out ? 1 : 0) + (b <= now ? 2 : 0);
  });
}

const REFRESH_MAX_MS = 15 * 60000;

function buildModel({ now, data, group }) {
  const todayIso = isoOf(now);
  const tomorrowIso = isoOf(nextDay(now));
  const m = {
    group, now, kind: 'unknown', label: 'НЕМАЄ ДАНИХ', sub: '',
    stale: !!(data && data.stale), staleText: '', asOf: '',
    today: [], tomorrow: null, todayStrip: null, tomorrowStrip: null,
    refreshAt: new Date(Math.min(now.getTime() + REFRESH_MAX_MS, nextDay(now).getTime())),
  };
  if (data && data.fetchedAt) m.staleText = `ДАНІ ВІД ${fmtHM(new Date(data.fetchedAt))}`;
  if (!group) {
    return { ...m, kind: 'nogroup', label: 'ОБЕРІТЬ ГРУПУ', sub: 'Відкрийте скрипт у Scriptable або вкажіть параметр віджета' };
  }
  if (!data) return { ...m, sub: 'немає зв’язку — перевірте сайт' };

  const days = [parseSchedule(data.today), parseSchedule(data.tomorrow)];
  const withAsOf = days.find((d) => d && d.asOf);
  if (withAsOf) {
    const [, mo, d] = withAsOf.asOf.date.split('-');
    m.asOf = `${withAsOf.asOf.time} · ${d}.${mo}`;
  }
  const tl = buildIntervals(days, group);
  const s = status(now, tl);
  if (s.state === 'unknown') return { ...m, sub: `для гр. ${group} — перевірте сайт` };

  m.today = dayIntervals(tl, todayIso, now).filter((iv) => !iv.past).map((iv) => fmtRange(iv.start, iv.end));
  m.todayStrip = dayStrip(tl, todayIso, now);
  if (tl.known.includes(tomorrowIso)) {
    m.tomorrow = dayIntervals(tl, tomorrowIso, now).map((iv) => fmtRange(iv.start, iv.end));
    m.tomorrowStrip = dayStrip(tl, tomorrowIso, now);
  }
  if (s.changeAt && s.changeAt < m.refreshAt) m.refreshAt = s.changeAt;

  if (s.state === 'off') {
    const cur = s.current;
    return {
      ...m, kind: 'off', label: 'СВІТЛО ПОВЕРНЕТЬСЯ ЧЕРЕЗ', changeAt: s.changeAt, progress: s.progress,
      fromHM: fmtHM(cur.start), toHM: fmtHM(cur.end, true), dur: fmtDur(cur.end - cur.start),
      range: fmtRange(cur.start, cur.end),
      next: s.next ? `ДАЛІ: ${whenLabel(s.next.start, now)}–${fmtHM(s.next.end, true)}` : 'ДАЛІ: відключень у графіку немає',
    };
  }
  if (s.next) {
    return {
      ...m, kind: 'on', label: 'ДО ВІДКЛЮЧЕННЯ', changeAt: s.changeAt, progress: s.progress,
      fromHM: fmtHM(s.from), toHM: fmtHM(s.next.start), dur: fmtDur(s.next.end - s.next.start),
      range: fmtRange(s.next.start, s.next.end),
      when: whenLabel(s.next.start, now),
    };
  }
  return {
    ...m, kind: 'clear', label: 'СВІТЛО Є', progress: 0,
    sub: tl.intervals.length ? 'до кінця графіка відключень немає' : 'відключень не заплановано',
  };
}

// Background themes. Colours are '#hex' or [hex, alpha].
const tint = (hex, line, border, empty, cell, past) => ({ line: [hex, line], border: [hex, border], barEmpty: [hex, empty], cell: [hex, cell], cellPast: [hex, past] });
const THEMES = {
  navy: { name: 'Navy', bg: '#0B1F3A', line: '#2E5A8A', border: '#2A5687', barEmpty: '#1E3D63', cell: '#24497A', cellPast: '#132A4A' },
  graphite: { name: 'Graphite', bg: '#1C1F26', ...tint('#E6F1FF', 0.18, 0.22, 0.12, 0.20, 0.07) },
  teal: { name: 'Deep teal', bg: '#0E2A2F', ...tint('#7FD3FF', 0.22, 0.28, 0.14, 0.26, 0.09) },
  charcoal: { name: 'Charcoal', bg: '#121212', ...tint('#E6F1FF', 0.16, 0.20, 0.10, 0.18, 0.06) },
  ink: { name: 'Ink', bg: '#1A1F3B', ...tint('#8FB0D6', 0.28, 0.34, 0.18, 0.30, 0.10) },
};
const resolveTheme = (id) => (Object.prototype.hasOwnProperty.call(THEMES, id) ? id : 'navy');

module.exports = { parseSchedule, extractItems, buildIntervals, status, dayIntervals, fmtDur, fmtHM, fmtRange, isoOf, planNotifications, buildModel, resolveGroup, THEMES, resolveTheme, GROUPS, SITE_URL, API_URL, nextDay, pad2 };
