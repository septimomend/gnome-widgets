// Pure placement logic for the desktop widget(s). No gi:// imports: tested in Node.
// Monitors are {x, y, width, height}; saved positions are relative to their monitor.

const MARGIN = 32;
const TOP = 64; // room for the (auto-hiding) top bar
const BOTTOM = 80; // room for the dock

export const CORNERS = [['tr', 'Справа зверху'], ['tl', 'Зліва зверху'], ['br', 'Справа знизу'], ['bl', 'Зліва знизу']];

// A monitor's stable identity from its EDID. Layout indices change when monitors are re-plugged
// (e.g. a dock losing power), so settings are stored by this key instead of by index.
export function monitorKey({ connector, vendor, product, serial }) {
  const s = String(serial || '').trim();
  const useless = !s || /^(0x)?0+$/i.test(s);
  return `${vendor} ${product} ${useless ? '@' + connector : s}`;
}

// setting: 'all' | 'primary' | monitor key | index (settings written before monitor keys).
export function targetMonitors(setting, monitors, primaryIndex) {
  if (setting === 'all') return monitors.map((_m, i) => i);
  if (Number.isInteger(setting) && setting >= 0 && setting < monitors.length) return [setting];
  if (typeof setting === 'string' && setting !== 'primary') {
    const i = monitors.findIndex(m => m.key === setting);
    if (i >= 0) return [i];
  }
  return [primaryIndex];
}

// Saved position on a monitor: by key, else the old index entry (kept until the widget is moved).
export function posFor(pos, key, index) {
  if (!pos) return undefined;
  return (key && pos[key]) || pos[String(index)];
}

export function cornerPos(mon, w, h, corner) {
  const right = mon.width - w - MARGIN;
  const bottom = mon.height - h - BOTTOM;
  switch (corner) {
    case 'tl': return { x: MARGIN, y: TOP };
    case 'br': return { x: right, y: bottom };
    case 'bl': return { x: MARGIN, y: bottom };
    default: return { x: right, y: TOP };
  }
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function resolvePos(saved, mon, w, h) {
  const ok = saved && Number.isFinite(saved.x) && Number.isFinite(saved.y);
  const rel = ok ? saved : cornerPos(mon, w, h, 'tr');
  return {
    x: mon.x + clamp(Math.round(rel.x), 0, Math.max(0, mon.width - w)),
    y: mon.y + clamp(Math.round(rel.y), 0, Math.max(0, mon.height - h)),
  };
}

export function monitorAt(monitors, px, py) {
  let best = 0;
  let bestD = Infinity;
  monitors.forEach((m, i) => {
    const dx = px < m.x ? m.x - px : px >= m.x + m.width ? px - (m.x + m.width - 1) : 0;
    const dy = py < m.y ? m.y - py : py >= m.y + m.height ? py - (m.y + m.height - 1) : 0;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

export const toRel = (absX, absY, mon) => ({ x: Math.round(absX - mon.x), y: Math.round(absY - mon.y) });

// Clutter 14 (GNOME 46) dropped Event.get_click_count(): detect a double click from two presses.
export function isDoubleClick(prev, cur, maxMs = 400, maxPx = 8) {
  if (!prev || !cur) return false;
  return cur.time - prev.time <= maxMs && Math.abs(cur.x - prev.x) <= maxPx && Math.abs(cur.y - prev.y) <= maxPx;
}

// Per-widget size factor (whole card scaled). Menu offers SCALES; settings.json may hold any value in range.
export const SCALES = [0.8, 1, 1.25, 1.5, 1.75, 2];
export function scaleOf(v) {
  return Number.isFinite(v) ? Math.min(2, Math.max(0.5, v)) : 1;
}

// Top-bar style. mode: true / 'solid' — opaque grey (a maximized window is under the bar);
// 'clear' — transparent; anything else — the bar's own (base) style. Other parts of the inline
// style are kept; of several backgrounds in the base only the last counts, as in CSS.
export const PANEL_SOLID = '#303030'; // dark grey, like a GNOME dark title bar
export const PANEL_CLEAR = 'rgba(0,0,0,0)';
export function panelStyle(base, mode) {
  const BG = /background-color\s*:[^;]*;?/g;
  const bgs = String(base || '').match(BG) || [];
  const color = mode === true || mode === 'solid' ? PANEL_SOLID : mode === 'clear' ? PANEL_CLEAR : null;
  if (!color && bgs.length < 2) return base;
  const rest = String(base || '').replace(BG, '').replace(/\s+/g, ' ').trim();
  const bg = color ? `background-color: ${color} !important;` : bgs[bgs.length - 1].trim();
  return `${rest ? rest + ' ' : ''}${bg}`;
}

// «Show desktop» button: one click minimizes every open window of the workspace, the next one
// brings back exactly those (when nothing was reopened in between).
export function showDesktopPlan(wins, remembered) {
  const open = wins.filter(w => w.eligible && !w.minimized).map(w => w.id);
  if (open.length) return { minimize: open, restore: [] };
  const hidden = new Set(wins.filter(w => w.eligible && w.minimized).map(w => w.id));
  return { minimize: [], restore: (remembered || []).filter(id => hidden.has(id)) };
}
