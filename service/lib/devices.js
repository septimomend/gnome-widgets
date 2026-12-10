'use strict';
// Battery of wireless peripherals (keyboard, mouse, headset).
// Bluetooth devices come from UPower (`upower -d`); devices behind a Logitech Unifying/Bolt
// receiver are not exposed by the kernel, so they come from Solaar (`solaar show`).

const FORGET_MS = 30 * 864e5; // a device not seen for 30 days disappears from the widget

const keyOf = (name) => name.trim().toLowerCase();

function parseUpower(text) {
  const out = [];
  for (const block of String(text || '').split(/\n(?=Device: )/)) {
    if (!/^\s*power supply:\s+no\s*$/m.test(block)) continue; // laptop battery, AC, DisplayDevice
    const model = /^\s*model:\s+(.+)$/m.exec(block);
    const pct = /^\s*percentage:\s+([\d.]+)%/m.exec(block);
    if (!model || !pct) continue;
    const kind = /^  ([a-z][a-z-]*)\s*$/m.exec(block);
    const state = /^\s*state:\s+(\S+)/m.exec(block);
    const name = model[1].trim();
    out.push({ key: keyOf(name), name, kind: kind ? kind[1] : 'unknown', pct: Math.round(Number(pct[1])), charging: !!state && state[1] === 'charging' });
  }
  return out;
}

// Solaar reports some devices only as a level, not a percentage.
const LEVELS = { full: 100, good: 50, okay: 20, low: 10, critical: 5, empty: 0 };

function parseSolaar(text) {
  const out = [];
  let cur = null;
  for (const line of String(text || '').split('\n')) {
    let m;
    if ((m = /^ {2}\d+: (.+)$/.exec(line)) || (m = /^([^\s].*)$/.exec(line))) {
      cur = { name: m[1].trim(), kind: 'unknown' };
    } else if (cur && (m = /^\s+Kind\s*:\s*(\S+)/.exec(line))) {
      cur.kind = m[1];
    } else if (cur && (m = /^\s+Battery: ([^,]+), ([^,.]+)/.exec(line))) {
      const lv = m[1].trim();
      const pct = /^(\d+)%/.exec(lv) ? Number(/^(\d+)%/.exec(lv)[1]) : LEVELS[lv.toLowerCase()];
      if (pct == null) continue;
      out.push({ key: keyOf(cur.name), name: cur.name, kind: cur.kind, pct, charging: /recharg|almost full/i.test(m[2]) });
      cur = null;
    }
  }
  return out;
}

// prev: last list; upower/solaar: fresh readings (solaar null = not polled this round).
function mergeDevices(prev, upower, solaar, nowMs) {
  const fresh = new Map();
  for (const d of solaar || []) fresh.set(d.key, { ...d, source: 'solaar' });
  for (const d of upower || []) fresh.set(d.key, { ...d, source: 'upower' }); // UPower is live, prefer it
  const out = [];
  const seen = new Set();
  for (const p of prev || []) {
    seen.add(p.key);
    const f = fresh.get(p.key);
    if (f) out.push({ ...f, connected: true, seenAt: nowMs });
    else if (p.source === 'solaar' && solaar == null) out.push(p);
    else out.push({ ...p, connected: false, charging: false });
  }
  for (const [k, f] of fresh) if (!seen.has(k)) out.push({ ...f, connected: true, seenAt: nowMs });
  return out.filter(d => d.connected || nowMs - d.seenAt <= FORGET_MS);
}

module.exports = { parseUpower, parseSolaar, mergeDevices };
