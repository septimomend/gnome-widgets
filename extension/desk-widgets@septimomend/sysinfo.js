// Pure logic for the «Система» widget: battery, CPU (+temperature), RAM, disk. No gi:// imports:
// the extension reads /proc and /sys files and hands their text here; tested in Node.

// Aggregate "cpu" line of /proc/stat -> jiffies total and idle (idle + iowait).
export function parseCpu(text) {
  const m = /^cpu\s+(.+)$/m.exec(text || '');
  if (!m) return null;
  const v = m[1].trim().split(/\s+/).map(Number);
  if (v.length < 4 || v.some(x => !Number.isFinite(x))) return null;
  const total = v.slice(0, 8).reduce((a, b) => a + b, 0); // guest time is already inside user/nice
  return { total, idle: v[3] + (v[4] || 0) };
}

export function cpuPercent(prev, cur) {
  if (!prev || !cur) return null;
  const dt = cur.total - prev.total;
  if (dt <= 0) return null;
  return Math.round(100 * (1 - (cur.idle - prev.idle) / dt));
}

const GiB = 1024 * 1024; // kB per GiB
const gb = (kb) => { const g = kb / GiB; return g >= 10 ? String(Math.round(g)) : g.toFixed(1); };

export function parseMem(text) {
  const get = (k) => { const m = new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(text || ''); return m ? Number(m[1]) : null; };
  const total = get('MemTotal'), avail = get('MemAvailable');
  if (!total || avail == null) return null;
  const used = total - avail;
  return { pct: Math.round(100 * used / total), usedGb: gb(used), totalGb: gb(total) };
}

const hm = (hours) => { const m = Math.floor(hours * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

// f = raw text of /sys/class/power_supply/BAT*/{capacity,status,charge_now,current_now,energy_now,power_now}
export function batteryInfo(f) {
  const pct = parseInt(f && f.capacity, 10);
  if (!Number.isFinite(pct)) return null;
  const status = String(f.status || '').trim();
  if (status === 'Charging') return { pct, state: 'charging', sub: 'заряджається' };
  if (status !== 'Discharging') return { pct, state: 'mains', sub: 'від мережі' }; // Full / Not charging
  const num = (k) => { const n = Number(f[k]); return Number.isFinite(n) && n > 0 ? n : null; };
  const left = num('charge_now') && num('current_now') ? num('charge_now') / num('current_now')
    : num('energy_now') && num('power_now') ? num('energy_now') / num('power_now') : null;
  return { pct, state: 'battery', sub: left != null && left < 48 ? `${hm(left)} лиш.` : 'від батареї' };
}

// zones = [{type, temp}] from /sys/class/thermal/thermal_zone*/{type,temp} (millidegrees)
export function pickTemp(zones) {
  for (const want of ['x86_pkg_temp', 'TCPU', 'cpu-thermal', 'k10temp']) {
    const z = (zones || []).find(x => String(x.type).trim() === want);
    const t = z ? Number(z.temp) : NaN;
    if (Number.isFinite(t)) return Math.round(t / 1000);
  }
  return null;
}

// Root filesystem: total bytes and bytes available to the user (what df calls Avail).
export function diskInfo(sizeBytes, freeBytes) {
  if (!(sizeBytes > 0)) return null;
  const used = sizeBytes - freeBytes;
  return { pct: Math.round(100 * used / sizeBytes), usedGb: gb(used / 1024), totalGb: gb(sizeBytes / 1024) };
}

const SEV = ['cyan', 'amber', 'red'];
const level = (v, amber, red) => (v == null ? 'cyan' : v >= red ? 'red' : v >= amber ? 'amber' : 'cyan');
const worst = (...cs) => SEV[Math.max(...cs.map(c => SEV.indexOf(c)))];

// Four rings: battery, CPU (temperature as subtitle), RAM, disk. color is a palette key.
export function sysRings({ cpu = null, temp = null, mem = null, disk = null, bat = null }) {
  const ring = (key, title, v, value, sub, color) => (v == null
    ? { key, title, value: '—', sub: '', frac: 0, color: 'dim' }
    : { key, title, value, sub, frac: Math.max(0, Math.min(1, v / 100)), color });
  const batColor = !bat ? 'dim' : bat.state !== 'battery' ? 'green' : bat.pct <= 20 ? 'red' : bat.pct <= 40 ? 'amber' : 'green';
  return [
    ring('bat', 'БАТАРЕЯ', bat ? bat.pct : null, bat ? `${bat.pct}%` : '', bat ? bat.sub : '', batColor),
    ring('cpu', 'ПРОЦЕСОР', cpu, `${cpu}%`, temp != null ? `${temp}°C` : '', worst(level(cpu, 75, 90), level(temp, 80, 90))),
    ring('mem', 'RAM', mem ? mem.pct : null, mem ? `${mem.pct}%` : '', mem ? `${mem.usedGb}/${mem.totalGb} ГБ` : '', mem ? level(mem.pct, 85, 95) : 'dim'),
    ring('disk', 'ДИСК', disk ? disk.pct : null, disk ? `${disk.pct}%` : '', disk ? `${disk.usedGb}/${disk.totalGb} ГБ` : '', disk ? level(disk.pct, 85, 95) : 'dim'),
  ];
}

// '#RRGGBB' or 'rgba(r,g,b,a)' -> [r, g, b, a] in 0..1 for cairo
export function rgba01(s) {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(s);
  if (m) return [m[1] / 255, m[2] / 255, m[3] / 255, m[4] != null ? Number(m[4]) : 1];
  return [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255).concat(1);
}
