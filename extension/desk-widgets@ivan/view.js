// Pure view logic for the Світло LOE widget. No gi:// imports: tested in Node.

const STALE_SERVICE_MS = 120000;

const BASE = { cyan: '#7FD3FF', text: '#E6F1FF', dim: '#8FB0D6', amber: '#FFB547', green: '#5FE3B0', red: '#FF8A8A', grey: '#B8C7DA', barEmptyOff: '#3A2E1A', cellOut: '#FFB547', cellPastOut: '#7A5A2A' };
const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
const tint = (hex, line, border, empty, cell, past) => ({ line: rgba(hex, line), border: rgba(hex, border), barEmpty: rgba(hex, empty), cell: rgba(hex, cell), cellPast: rgba(hex, past) });
// Same five themes as the iPhone widget.
export const THEMES = {
  navy: { name: 'Navy', bg: '#0B1F3A', line: '#2E5A8A', border: '#2A5687', barEmpty: '#1E3D63', cell: '#24497A', cellPast: '#132A4A' },
  graphite: { name: 'Graphite', bg: '#1C1F26', ...tint('#E6F1FF', 0.18, 0.22, 0.12, 0.20, 0.07) },
  teal: { name: 'Deep teal', bg: '#0E2A2F', ...tint('#7FD3FF', 0.22, 0.28, 0.14, 0.26, 0.09) },
  charcoal: { name: 'Charcoal', bg: '#121212', ...tint('#E6F1FF', 0.16, 0.20, 0.10, 0.18, 0.06) },
  ink: { name: 'Ink', bg: '#1A1F3B', ...tint('#8FB0D6', 0.28, 0.34, 0.18, 0.30, 0.10) },
};
export const GROUPS = ['1.1', '1.2', '2.1', '2.2', '3.1', '3.2', '4.1', '4.2', '5.1', '5.2', '6.1', '6.2'];
export const SITE_URL = 'https://poweron.loe.lviv.ua/';

export function palette(theme) {
  const t = Object.prototype.hasOwnProperty.call(THEMES, theme) ? THEMES[theme] : THEMES.navy;
  return { ...BASE, ...t };
}

// Card look shared by all widgets: 'blueprint' (solid + grid), 'glass' (iOS-like liquid glass:
// see-through tint over a blurred desktop, lighter top, white rim and top highlight) or 'bare'
// (no background, no border: text straight on the wallpaper).
export const STYLES = { blueprint: 'Креслення', glass: 'Рідке скло', bare: 'Без рамки' };
const hexRgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const mixWhite = (hex, f) => hexRgb(hex).map(c => Math.round(c + (255 - c) * f));

export function cardCss(P, style, borderHex) {
  if (style === 'bare') {
    // no card at all; only a state colour (outage) keeps a thin frame so it is not missed
    const frame = borderHex === P.border ? 'border-width: 0;' : `border-width: 1px; border-color: ${borderHex};`;
    return `background-color: transparent; background-image: none; ${frame}`;
  }
  if (style !== 'glass') return `background-color: ${P.bg}; border-color: ${borderHex};`;
  const top = mixWhite(P.bg, 0.18).join(',');
  const bottom = hexRgb(P.bg).join(',');
  const rim = borderHex === P.border ? 'rgba(255,255,255,0.26)' : borderHex;
  return `background-image: none; background-gradient-direction: vertical; `
    + `background-gradient-start: rgba(${top},0.52); background-gradient-end: rgba(${bottom},0.34); `
    + `border-color: ${rim}; box-shadow: inset 0 1px 0 0 rgba(255,255,255,0.30);`;
}

export function parseState(text) {
  try { const s = JSON.parse(text); return s && s.v === 1 ? s : null; } catch { return null; }
}

const pad2 = (n) => String(n).padStart(2, '0');
const hms = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)); return `${pad2(Math.floor(t / 3600))}:${pad2(Math.floor(t / 60) % 60)}:${pad2(t % 60)}`; };
const hm = (ms) => { const m = Math.max(0, Math.floor(ms / 60000)); return `${Math.floor(m / 60)}:${pad2(m % 60)}`; };
const clockOf = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;

const WARN = { 'off-but-power': 'ЗА ГРАФІКОМ НЕМАЄ, АЛЕ ЖИВЛЕННЯ Є', 'lost-outside': 'ЖИВЛЕННЯ НЕМАЄ ПОЗА ГРАФІКОМ' };

function factView(f, now) {
  if (!f || f.online == null) return { factLine: 'ФАКТ НЕВІДОМИЙ', factColor: 'dim' };
  if (f.online) return { factLine: f.percent != null ? `СВІТЛО Є · ${f.percent}%` : 'СВІТЛО Є', factColor: 'green' };
  const el = hms(now - new Date(f.since));
  if (f.dismissed) return { factLine: `ВІДКЛЮЧЕНО ВРУЧНУ ${el}`, factColor: 'dim' };
  if (f.inSchedule) return { factLine: `СВІТЛА НЕМАЄ ${el}`, factColor: 'amber' };
  return { factLine: `НЕМАЄ (ПОЗА ГРАФІКОМ) ${el}`, factColor: 'red' };
}

const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function view(state, now) {
  const base = { clock: clockOf(now), nowFrac: (now - midnight(now)) / 86400000, theme: state ? state.theme : 'navy' };
  if (!state || now - new Date(state.generatedAt) > STALE_SERVICE_MS) {
    return {
      ...base, border: 'red', groupTag: state && state.group ? `ГР. ${state.group}` : 'ГР. —.—', tagColor: 'red',
      label: 'СЕРВІС НЕ ПРАЦЮЄ', labelColor: 'red', sub: 'systemctl --user status desk-widgets', countdown: null, progress: 0,
      durLine: null, factLine: 'ФАКТ НЕВІДОМИЙ', factColor: 'dim', warn: null, todayStrip: null, tomorrowStrip: null,
      today: [], tomorrow: null, footer: '', indicator: { icon: 'unknown', color: 'red' }, kind: 'down', fact: null, recentOutages: [],
    };
  }
  const m = state.model;
  const f = state.fact;
  const fv = factView(f, now);
  const live = m.kind === 'on' || m.kind === 'off';
  const changeAt = live ? new Date(m.changeAt) : null;
  const from = m.from ? new Date(m.from) : null;
  const progress = live && from ? Math.max(0, Math.min(1, (now - from) / (changeAt - from))) : (m.progress || 0);
  const factOut = f && f.online === false && !f.dismissed;

  let border = 'normal';
  if (m.stale || m.kind === 'unknown' || state.mismatch === 'lost-outside') border = 'red';
  else if (m.kind === 'off' || factOut) border = 'amber';

  let groupTag = `ГР. ${state.group || '—.—'}`;
  let tagColor = 'cyan';
  if (m.kind === 'off') { groupTag += ' · НЕМАЄ'; tagColor = 'amber'; }

  // Top-bar icon: the AC fact is the truth about power; the schedule only fills in when the fact is
  // unknown or the user said they unplugged the charger themselves.
  let indicator;
  const factKnown = f && f.online != null && !f.dismissed;
  if (factOut) indicator = { icon: 'off', color: f.inSchedule ? 'amber' : 'red' };
  else if (factKnown) indicator = { icon: 'on', color: m.stale ? 'grey' : m.kind === 'on' ? 'cyan' : m.kind === 'clear' ? 'green' : 'grey' };
  else if (m.stale) indicator = { icon: 'unknown', color: 'grey' };
  else if (m.kind === 'off') indicator = { icon: 'off', color: 'amber' };
  else if (m.kind === 'on') indicator = { icon: 'on', color: 'cyan' };
  else if (m.kind === 'clear') indicator = { icon: 'on', color: 'green' };
  else indicator = { icon: 'unknown', color: m.kind === 'nogroup' ? 'cyan' : 'red' };

  const labelColor = live ? 'dim' : m.stale ? 'grey' : m.kind === 'clear' ? 'green' : m.kind === 'nogroup' ? 'cyan' : 'red';
  return {
    ...base, kind: m.kind, border, groupTag, tagColor,
    label: m.label, labelColor, sub: m.kind === 'nogroup' ? 'Клацніть ⚡ у верхній панелі → Група' : (m.sub || ''),
    countdown: live ? hms(changeAt - now) : null,
    countColor: m.stale ? 'grey' : 'amber',
    progress, barColor: m.kind === 'off' ? 'amber' : 'cyan',
    fromHM: m.fromHM || '', toHM: m.toHM || '',
    durLabel: m.kind === 'off' ? 'ЗАЛИШИЛОСЬ ДО' : 'ТРИВАЛІСТЬ',
    durLine: m.kind === 'on' ? `├── ${m.dur} · ${m.range} ──┤` : m.kind === 'off' ? `├── ${m.toHM} · ${m.dur} ──┤` : null,
    next: m.kind === 'off' ? m.next : null,
    ...fv,
    warn: WARN[state.mismatch] || (m.stale ? m.staleText : null),
    todayStrip: m.todayStrip, tomorrowStrip: m.tomorrowStrip,
    today: m.today || [], tomorrow: m.tomorrow,
    footer: m.stale ? 'немає зв’язку · перевірте сайт' : (m.asOf ? `станом на ${m.asOf}` : ''),
    indicator, fact: f, recentOutages: state.recentOutages || [],
  };
}
