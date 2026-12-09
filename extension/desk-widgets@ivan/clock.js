// Pure view logic for the desktop clock widget. No gi:// imports: tested in Node.

const DAYS = ['НЕДІЛЯ', 'ПОНЕДІЛОК', 'ВІВТОРОК', 'СЕРЕДА', 'ЧЕТВЕР', 'П’ЯТНИЦЯ', 'СУБОТА'];
const DAYS_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const MONTHS_EN = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const MONTHS = ['СІЧНЯ', 'ЛЮТОГО', 'БЕРЕЗНЯ', 'КВІТНЯ', 'ТРАВНЯ', 'ЧЕРВНЯ', 'ЛИПНЯ', 'СЕРПНЯ', 'ВЕРЕСНЯ', 'ЖОВТНЯ', 'ЛИСТОПАДА', 'ГРУДНЯ'];
const pad2 = n => String(n).padStart(2, '0');

// ISO-8601 week number, computed on the calendar date only (immune to DST).
export function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dow = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dow); // Thursday of this week decides the year
  const y0 = Date.UTC(t.getUTCFullYear(), 0, 1);
  return Math.ceil(((t - y0) / 86400000 + 1) / 7);
}

export function clockView(now, lang = 'uk') {
  const en = lang === 'en';
  return {
    hm: `${pad2(now.getHours())}:${pad2(now.getMinutes())}`,
    sec: pad2(now.getSeconds()),
    weekday: (en ? DAYS_EN : DAYS)[now.getDay()],
    date: en ? `${MONTHS_EN[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}` : `${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`,
    week: `${en ? 'WEEK' : 'ТИЖДЕНЬ'} ${isoWeek(now)}`,
  };
}

// ── world clock ──
// Menu catalog (west to east). Any other IANA id put into settings.json works too; it is shown by its city part.
export const ZONES = [
  { id: 'America/Los_Angeles', name: 'Лос-Анджелес', en: 'Los Angeles' },
  { id: 'America/Denver', name: 'Денвер', en: 'Denver' },
  { id: 'America/Chicago', name: 'Чикаго', en: 'Chicago' },
  { id: 'America/New_York', name: 'Нью-Йорк', en: 'New York' },
  { id: 'America/Sao_Paulo', name: 'Сан-Паулу', en: 'São Paulo' },
  { id: 'UTC', name: 'UTC', en: 'UTC' },
  { id: 'Europe/London', name: 'Лондон', en: 'London' },
  { id: 'Europe/Lisbon', name: 'Лісабон', en: 'Lisbon' },
  { id: 'Europe/Berlin', name: 'Берлін', en: 'Berlin' },
  { id: 'Europe/Warsaw', name: 'Варшава', en: 'Warsaw' },
  { id: 'Europe/Kyiv', name: 'Київ', en: 'Kyiv' },
  { id: 'Asia/Dubai', name: 'Дубай', en: 'Dubai' },
  { id: 'Asia/Kolkata', name: 'Делі', en: 'Delhi' },
  { id: 'Asia/Shanghai', name: 'Шанхай', en: 'Shanghai' },
  { id: 'Asia/Tokyo', name: 'Токіо', en: 'Tokyo' },
  { id: 'Australia/Sydney', name: 'Сідней', en: 'Sydney' },
];
export const DEFAULT_ZONES = ['America/New_York', 'Europe/London'];

export function zoneName(id, lang = 'uk') {
  const z = ZONES.find(x => x.id === id);
  return (z ? (lang === 'en' ? z.en : z.name) : id.split('/').pop().replace(/_/g, ' ')).toUpperCase();
}

const fmtCache = new Map();
function fmt(id) {
  if (!fmtCache.has(id)) {
    fmtCache.set(id, new Intl.DateTimeFormat('en-GB', {
      timeZone: id, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }));
  }
  return fmtCache.get(id);
}

function wallClock(now, id) {
  const p = Object.fromEntries(fmt(id).formatToParts(now).map(x => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute };
}

function diffText(min, lang) {
  if (min === 0) return '±0';
  const sign = min < 0 ? '−' : '+';
  const a = Math.abs(min);
  return a % 60 ? `${sign}${Math.floor(a / 60)}:${pad2(a % 60)}` : `${sign}${a / 60} ${lang === 'en' ? 'h' : 'год'}`;
}

// Rows for the clock widget: local-time difference and a day marker. Bad ids are skipped.
export function worldRows(now, ids, lang = 'uk') {
  const local = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
  const localDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const rows = [];
  for (const id of [...new Set(ids || [])]) {
    let w;
    try { w = wallClock(now, id); } catch { continue; }
    const there = Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi);
    const diff = Math.round((there - local) / 60000);
    const days = Math.round((Date.UTC(w.y, w.mo - 1, w.d) - localDay) / 86400000);
    const d = lang === 'en' ? 'd' : 'д';
    rows.push({ id, name: zoneName(id, lang), hm: `${pad2(w.h)}:${pad2(w.mi)}`, diff: diffText(diff, lang), diffMin: diff, day: days > 0 ? `+1 ${d}` : days < 0 ? `−1 ${d}` : '' });
  }
  return rows.sort((a, b) => a.diffMin - b.diffMin);
}
