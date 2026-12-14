'use strict';
// EcoFlow open API (developer-eu.ecoflow.com): read a power station, switch its outputs.
// Requests are signed: HMAC-SHA256 over the sorted, flattened parameters followed by
// accessKey, nonce and timestamp. Keys live in ~/.config/desk-widgets/ecoflow.json (never in git).

const crypto = require('node:crypto');

const HOST = 'https://api-e.ecoflow.com';
const GRID_MIN_MV = 100000; // AC input above 100 V = grid present (watts can be ~0 when full)

// {a: {b: 1}, c: [2]} -> "a.b=1&c[0]=2", keys sorted at every level
function flatten(obj, prefix = '') {
  const parts = [];
  const add = (k, v) => {
    if (v !== null && typeof v === 'object') { const f = flatten(v, k); if (f) parts.push(f); } else parts.push(`${k}=${v}`);
  };
  if (Array.isArray(obj)) obj.forEach((v, i) => add(`${prefix}[${i}]`, v));
  else Object.keys(obj).sort().forEach(k => add(prefix ? `${prefix}.${k}` : k, obj[k]));
  return parts.join('&');
}

function headers(cfg, params, nonce, timestamp) {
  const q = flatten(params || {});
  const str = `${q ? q + '&' : ''}accessKey=${cfg.accessKey}&nonce=${nonce}&timestamp=${timestamp}`;
  return { accessKey: cfg.accessKey, nonce, timestamp, sign: crypto.createHmac('sha256', cfg.secretKey).update(str).digest('hex') };
}

async function request(cfg, method, path, params) {
  const nonce = String(crypto.randomInt(100000, 1000000));
  const h = headers(cfg, params, nonce, String(Date.now()));
  let url = HOST + path;
  const init = { method, headers: h, signal: AbortSignal.timeout(15000) };
  if (method === 'GET') { const q = flatten(params || {}); if (q) url += '?' + q; } else {
    init.headers = { ...h, 'Content-Type': 'application/json;charset=UTF-8' };
    init.body = JSON.stringify(params);
  }
  const r = await fetch(url, init);
  const j = await r.json();
  if (j.code !== '0') throw new Error(`EcoFlow ${j.code}: ${j.message}`);
  return j.data;
}

const getQuota = (cfg) => request(cfg, 'GET', '/iot-open/sign/device/quota/all', { sn: cfg.sn });

// DELTA Pro set commands: AC inverter output (id 66), 12 V car port (id 81).
const IDS = { ac: 66, dc: 81 };
function command(sn, what, on) {
  return IDS[what] ? { sn, params: { cmdSet: 32, id: IDS[what], enabled: on ? 1 : 0 } } : null;
}
const setOutput = (cfg, what, on) => request(cfg, 'PUT', '/iot-open/sign/device/quota', command(cfg.sn, what, on));

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

// Quota (DELTA Pro field names) -> what the widgets need.
function parseQuota(d) {
  const mv = num(d['inv.acInVol']);
  const inW = num(d['pd.wattsInSum']) ?? 0;
  const outW = num(d['pd.wattsOutSum']) ?? 0;
  const dcOutW = ['mppt.carOutWatts', 'pd.usb1Watts', 'pd.usb2Watts', 'pd.qcUsb1Watts', 'pd.qcUsb2Watts', 'pd.typec1Watts', 'pd.typec2Watts']
    .reduce((a, k) => a + (num(d[k]) ?? 0), 0);
  const charging = inW > outW + 5;
  const soc = num(d['ems.f32LcdShowSoc']) ?? num(d['bmsMaster.soc']);
  return {
    grid: mv == null ? null : mv >= GRID_MIN_MV,
    gridV: mv == null ? null : Math.round(mv / 1000),
    soc: soc == null ? null : Math.round(soc),
    inW, outW,
    acInW: num(d['inv.inputWatts']) ?? 0,
    solarW: num(d['mppt.inWatts']) ?? 0,
    acOutW: num(d['inv.outputWatts']) ?? 0,
    dcOutW,
    charging,
    remainMin: num(charging ? d['ems.chgRemainTime'] : d['pd.remainTime']),
    acOn: d['inv.cfgAcEnabled'] == null ? null : Number(d['inv.cfgAcEnabled']) === 1,
    dcOn: d['mppt.carState'] == null ? null : Number(d['mppt.carState']) === 1,
  };
}

module.exports = { flatten, headers, request, getQuota, command, setOutput, parseQuota, GRID_MIN_MV };
