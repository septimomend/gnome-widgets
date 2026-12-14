// «Станція» widget: view model from station.json (EcoFlow readings written by the service).
// No gi:// imports, tested in Node.

const STALE_MS = 3 * 60 * 1000;
const CMD_LAG_MS = 40 * 1000;
const pad2 = (n) => String(n).padStart(2, '0');
const watts = (w) => `${Math.round(w || 0)} Вт`;

function dur(min) {
  if (!Number.isFinite(min) || min <= 0) return '—';
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? (m ? `${h} год ${m} хв` : `${h} год`) : `${m} хв`;
}

const NAMES = { ac: 'AC', dc: '12 В' };

export function stationView(st, nowMs) {
  if (!st || st.v !== 1) return { title: 'СТАНЦІЯ', status: 'НЕМАЄ ДАНИХ ВІД СЕРВІСУ', statusColor: 'dim', stale: true, outputs: [], sources: [] };
  const atMs = st.at ? Date.parse(st.at) : NaN;
  const stale = !Number.isFinite(atMs) || nowMs - atMs > STALE_MS;
  const at = new Date(atMs);
  const cmd = st.cmd || null;
  const out = (what, w, on) => {
    const mine = !!cmd && cmd.what === what;
    // sent, or accepted while the station still reports the old state (it lags ~5–20 s)
    const lagging = mine && cmd.status === 'ok' && on !== cmd.on && cmd.at && nowMs - Date.parse(cmd.at) < CMD_LAG_MS;
    const pending = mine && (cmd.status === 'pending' || lagging);
    return { what, name: NAMES[what], w: watts(w), on: pending ? cmd.on : on, pending };
  };
  let status, statusColor;
  if (stale) { status = Number.isFinite(atMs) ? `НЕМАЄ ЗВ’ЯЗКУ · ДАНІ ВІД ${pad2(at.getHours())}:${pad2(at.getMinutes())}` : 'НЕМАЄ ЗВ’ЯЗКУ'; statusColor = 'red'; }
  else if (st.grid) { status = `МЕРЕЖА · ${st.gridV} В`; statusColor = 'green'; }
  else { status = 'ВІД БАТАРЕЇ'; statusColor = 'amber'; }
  const soc = Number.isFinite(st.soc) ? st.soc : null;
  return {
    title: String(st.name || 'EcoFlow').toUpperCase(),
    status, statusColor, stale,
    soc: soc == null ? '—' : `${soc}%`,
    ringFrac: soc == null ? 0 : soc / 100,
    ringColor: soc == null ? 'dim' : soc <= 20 ? 'red' : soc <= 40 ? 'amber' : 'green',
    remainLabel: st.charging ? 'до повного' : 'залишилось',
    remain: dur(st.remainMin),
    inW: watts(st.inW), outW: watts(st.outW),
    sources: [{ name: 'Мережа', w: watts(st.acInW) }, { name: 'Сонце', w: watts(st.solarW) }],
    outputs: [out('ac', st.acOutW, st.acOn), out('dc', st.dcOutW, st.dcOn)],
    error: cmd && cmd.status === 'error' ? `не вдалося перемкнути ${NAMES[cmd.what] || cmd.what}` : null,
  };
}
