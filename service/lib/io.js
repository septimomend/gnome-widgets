'use strict';
// Small file helpers for the service. No network here.

const fs = require('node:fs');
const path = require('node:path');
const { GROUPS, resolveTheme } = require('./schedule.js');

function paths(env = process.env) {
  const home = env.HOME || '';
  const stateDir = path.join(env.XDG_STATE_HOME || path.join(home, '.local', 'state'), 'desk-widgets');
  const configDir = path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'desk-widgets');
  return {
    stateDir, configDir,
    state: path.join(stateDir, 'state.json'),
    cache: path.join(stateDir, 'cache.json'),
    log: path.join(stateDir, 'outages.jsonl'),
    firefox: path.join(stateDir, 'firefox.json'),
    devices: path.join(stateDir, 'devices.json'),
    settings: path.join(configDir, 'settings.json'),
    ecoflow: path.join(configDir, 'ecoflow.json'),        // API keys + station serial (user-created)
    station: path.join(stateDir, 'station.json'),          // station readings for the widget
    stationCmd: path.join(stateDir, 'station-cmd.json'),   // output switch requests from the widget
  };
}

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function readJSON(file, dflt) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return dflt; }
}

const DEFAULT_NOTIF = { pre: true, off: true, on: true, fact: true };

function loadSettings(file) {
  const s = readJSON(file, {}) || {};
  return {
    group: GROUPS.includes(s.group) ? s.group : null,
    theme: resolveTheme(s.theme),
    notif: { ...DEFAULT_NOTIF, ...(s.notif && typeof s.notif === 'object' ? s.notif : {}) },
    dismissSince: typeof s.dismissSince === 'string' ? s.dismissSince : null,
    lang: s.lang === 'en' ? 'en' : 'uk',
  };
}

function readAC(file) {
  try {
    const v = fs.readFileSync(file, 'utf8').trim();
    return v === '1' ? true : v === '0' ? false : null;
  } catch { return null; }
}

function readBattery(file = '/sys/class/power_supply/BAT0/capacity') {
  try { const n = Number(fs.readFileSync(file, 'utf8').trim()); return Number.isFinite(n) ? n : null; } catch { return null; }
}

function tailJSONL(file, n) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  return text.split('\n').filter(Boolean).slice(-n).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}

module.exports = { paths, writeAtomic, readJSON, loadSettings, readAC, readBattery, tailJSONL };
