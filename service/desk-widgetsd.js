#!/usr/bin/env node
'use strict';
// Desktop widgets — user service: LOE schedule + AC fact -> state.json, Firefox profiles -> firefox.json,
// peripherals' battery -> devices.json.

const fs = require('node:fs');
const { execFile } = require('node:child_process');
const S = require('./lib/schedule.js');
const F = require('./lib/fact.js');
const io = require('./lib/io.js');
const { buildState, timeline } = require('./lib/state.js');
const { dueAlerts } = require('./lib/alerts.js');
const { nextFetchDelay } = require('./lib/timing.js');
const FF = require('./lib/firefox.js');
const DEV = require('./lib/devices.js');

const env = process.env;
const P = io.paths(env);
const AC_PATH = env.DESK_AC_PATH || '/sys/class/power_supply/AC/online';
const ONCE = process.argv.includes('--once');
const AC_MS = 2000;
const HEARTBEAT_MS = 30000;
const MAX_TIMERS = 48;
const FIREFOX_MS = 3000;
const UPOWER_MS = 60 * 1000;      // Bluetooth peripherals: cheap, UPower already has the value
const SOLAAR_MS = 5 * 60 * 1000;  // Logitech receiver devices: solaar wakes them over HID++
const DEVICES_HEARTBEAT_MS = 10 * 60 * 1000;

let settings = io.loadSettings(P.settings);
let data = io.readJSON(P.cache, null);
if (data) data.stale = true;
let fact = F.seedFact(io.readJSON(P.state, null));
let lastStateText = '';
let lastWrite = 0;
let fetchTimer = null;
let plan = [];
const fired = new Set();

const log = (...a) => console.log(new Date().toISOString(), ...a);

// Phrase-table translation shared with the extension (ESM); loaded in main().
let tr = (text) => text;

function notify(title, body) {
  if (env.DESK_NO_NOTIFY === '1') return;
  const t = (x) => tr(x, settings.lang);
  execFile('notify-send', ['-a', t('Світло'), '-i', 'weather-storm', t(title), t(body)], (e) => { if (e) log('notify-send failed:', e.message); });
}

async function fetchData() {
  try {
    const api = env.DESK_API_FILE
      ? JSON.parse(fs.readFileSync(env.DESK_API_FILE, 'utf8'))
      : await (await fetch(S.API_URL, { headers: { Accept: 'application/ld+json' }, signal: AbortSignal.timeout(15000) })).json();
    const items = S.extractItems(api);
    if (!S.parseSchedule(items.today) && !S.parseSchedule(items.tomorrow)) throw new Error('no schedule in response');
    const d = { ...items, fetchedAt: new Date().toISOString() };
    io.writeAtomic(P.cache, JSON.stringify(d));
    data = { ...d, stale: false };
    return true;
  } catch (e) {
    log('fetch failed:', e.message);
    if (data) data.stale = true;
    return false;
  }
}

function intervals(now) { return timeline(data, settings.group).intervals.filter((iv) => iv.end > new Date(now - 86400000)); }

// Plan from cached data too (also when stale): during an outage the router is often down.
function replan() {
  const now = new Date();
  plan = data && settings.group
    ? S.planNotifications(timeline(data, settings.group), now, settings.notif, settings.group).slice(0, MAX_TIMERS)
    : [];
  for (const id of fired) if (!plan.some((p) => p.id === id)) fired.delete(id);
}

function fireDue(now) {
  for (const p of dueAlerts(plan, now, fired)) notify(p.title, p.body);
}

function writeState(now, force) {
  const ac = { online: fact.online, percent: io.readBattery() };
  const st = buildState({ now, data, settings, fact, ac, recentOutages: io.tailJSONL(P.log, 5) });
  const { generatedAt, ...rest } = st;
  const sig = JSON.stringify(rest);
  if (!force && sig === lastStateText && now - lastWrite < HEARTBEAT_MS) return;
  io.writeAtomic(P.state, JSON.stringify(st));
  lastStateText = sig;
  lastWrite = now.getTime();
}

function sampleAC(now, first) {
  const online = io.readAC(AC_PATH);
  if (online === null) return;
  const r = F.factStep(fact, online, now, intervals(now));
  fact = r.fact;
  for (const ev of r.events) {
    log('fact', ev.type, 'inSchedule=' + ev.inSchedule);
    const line = F.logLine(ev);
    if (line) fs.appendFileSync(P.log, line + '\n');
    // no alarm for the very first sample: the loss time is unknown (service just started)
    const n = settings.notif.fact && !first ? F.factNotification(ev, intervals(now)) : null;
    if (n) notify(n.title, n.body);
  }
  if (settings.dismissSince && settings.dismissSince === fact.since) fact = F.dismiss(fact);
}

async function fetchLoop() {
  const ok = await fetchData();
  replan();
  writeState(new Date(), true);
  const now = new Date();
  fetchTimer = setTimeout(fetchLoop, nextFetchDelay(now, intervals(now), ok));
}

function onSettings() {
  const prev = JSON.stringify(settings);
  settings = io.loadSettings(P.settings);
  if (JSON.stringify(settings) === prev) return;
  log('settings changed, group', settings.group);
  if (settings.dismissSince && settings.dismissSince === fact.since) fact = F.dismiss(fact);
  replan();
  writeState(new Date(), true);
}

// Firefox profiles for the launcher widget: written only when the list or open/closed state changes.
let lastFirefox = '';
let firefoxErr = '';
function writeFirefox() {
  let profiles = [];
  try {
    const root = FF.findRoot(env.HOME || '');
    if (root) profiles = FF.readProfiles(root);
    firefoxErr = '';
  } catch (e) {
    if (e.message !== firefoxErr) log('firefox profiles:', e.message); // e.g. database busy: keep last list
    firefoxErr = e.message;
    return;
  }
  const text = JSON.stringify({ v: 1, profiles });
  if (text === lastFirefox) return;
  lastFirefox = text;
  io.writeAtomic(P.firefox, text);
}

// Wireless peripherals' battery -> devices.json (kept between runs so switched-off devices show
// their last level). Failing tools (no solaar, no receiver access) just give no devices.
const run = (cmd, args) => new Promise(res => execFile(cmd, args, { timeout: 30000 }, (e, out) => res(e && !out ? '' : String(out || ''))));
let devices = [];
let devicesText = '';
let devicesAt = 0;
let solaarAt = 0;
async function pollDevices(force) {
  const now = Date.now();
  const upower = DEV.parseUpower(await run('upower', ['-d']));
  let solaar = null;
  if (force || now - solaarAt >= SOLAAR_MS) { solaarAt = now; solaar = DEV.parseSolaar(await run('python3', ['-I', require('node:path').join(__dirname, 'solaar-battery.py')])); }
  devices = DEV.mergeDevices(devices, upower, solaar, now);
  const text = JSON.stringify(devices.map(({ seenAt, ...d }) => (d.connected ? d : { ...d, seenAt })));
  if (text === devicesText && now - devicesAt < DEVICES_HEARTBEAT_MS) return;
  devicesText = text;
  devicesAt = now;
  io.writeAtomic(P.devices, JSON.stringify({ v: 1, devices }));
}

async function main() {
  ({ tr } = await import(require('node:url').pathToFileURL(require('node:path').join(__dirname, '..', 'extension', 'desk-widgets@septimomend', 'i18n.js')).href));
  fs.mkdirSync(P.stateDir, { recursive: true });
  fs.mkdirSync(P.configDir, { recursive: true });
  sampleAC(new Date(), true);
  if (ONCE) {
    await fetchData();
    writeState(new Date(), true);
    writeFirefox();
    await pollDevices(true);
    return;
  }
  log('started; group', settings.group, 'ac', fact.online, 'since', fact.since);
  replan();
  for (const p of plan) if (p.date <= new Date()) fired.add(p.id); // don't replay alerts missed while stopped
  await fetchLoop();
  setInterval(() => { const now = new Date(); sampleAC(now, false); fireDue(now); writeState(now, false); }, AC_MS);
  writeFirefox();
  setInterval(writeFirefox, FIREFOX_MS);
  try { const f = JSON.parse(fs.readFileSync(P.devices, 'utf8')); if (f && f.v === 1 && Array.isArray(f.devices)) devices = f.devices; } catch (e) { /* first run */ }
  pollDevices(true);
  setInterval(() => pollDevices(false), UPOWER_MS);
  fs.watchFile(P.settings, { interval: 2000 }, onSettings);
  const stop = () => { clearTimeout(fetchTimer); fs.unwatchFile(P.settings); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch((e) => { console.error(e); process.exit(1); });
