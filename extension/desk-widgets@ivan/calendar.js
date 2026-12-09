// Pure month-grid logic for the desktop calendar widget. No gi:// imports: tested in Node.
import { isoWeek } from './clock.js';

const MONTHS = ['СІЧЕНЬ', 'ЛЮТИЙ', 'БЕРЕЗЕНЬ', 'КВІТЕНЬ', 'ТРАВЕНЬ', 'ЧЕРВЕНЬ', 'ЛИПЕНЬ', 'СЕРПЕНЬ', 'ВЕРЕСЕНЬ', 'ЖОВТЕНЬ', 'ЛИСТОПАД', 'ГРУДЕНЬ'];
const HEAD = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'НД'];
const MONTHS_EN = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const HEAD_EN = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

// Monday-first weeks covering the month of `now`, each with its ISO week number.
export function monthGrid(now, lang = 'uk') {
  const y = now.getFullYear(), m = now.getMonth();
  const first = new Date(y, m, 1);
  const lead = (first.getDay() + 6) % 7; // days before the 1st in its Monday-first row
  const daysIn = new Date(y, m + 1, 0).getDate();
  const rows = Math.ceil((lead + daysIn) / 7);
  const weeks = [];
  for (let r = 0; r < rows; r++) {
    const days = [];
    for (let c = 0; c < 7; c++) {
      const d = new Date(y, m, 1 - lead + r * 7 + c); // calendar arithmetic, DST-safe
      days.push({
        d: d.getDate(),
        inMonth: d.getMonth() === m,
        today: d.getFullYear() === y && d.getMonth() === m && d.getDate() === now.getDate(),
        weekend: c >= 5,
      });
    }
    const monday = new Date(y, m, 1 - lead + r * 7);
    weeks.push({ week: isoWeek(monday), current: days.some(x => x.today), days });
  }
  const en = lang === 'en';
  return { title: `${(en ? MONTHS_EN : MONTHS)[m]} ${y}`, head: en ? HEAD_EN : HEAD, weekLabel: en ? 'WK' : 'ТИЖ', weeks };
}
