'use strict';
// Firefox profiles for the desktop launcher widget. Read-only: never touches Firefox files.
// New Firefox keeps profiles (name, colours) in "Profile Groups/<StoreID>.sqlite"; older ones
// only in profiles.ini. A profile is open when its lock symlink points at a live pid.

const fs = require('node:fs');
const path = require('node:path');

const ROOTS = [
  ['snap', 'firefox', 'common', '.mozilla', 'firefox'],
  ['.mozilla', 'firefox'],
  ['.config', 'mozilla', 'firefox'],
];

function findRoot(home) {
  for (const parts of ROOTS) {
    const dir = path.join(home, ...parts);
    if (fs.existsSync(path.join(dir, 'profiles.ini'))) return dir;
  }
  return null;
}

function parseIni(text) {
  const sections = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const sec = line.match(/^\[(.+)\]$/);
    if (sec) { cur = { name: sec[1], kv: {} }; sections.push(cur); continue; }
    const kv = line.match(/^([^=;#]+)=(.*)$/);
    if (kv && cur) cur.kv[kv[1].trim()] = kv[2].trim();
  }
  let storeId = null;
  const profiles = [];
  for (const s of sections) {
    if (!/^Profile\d+$/.test(s.name)) continue;
    if (s.kv.StoreID) storeId = s.kv.StoreID;
    profiles.push({ name: s.kv.Name || s.kv.Path, path: s.kv.Path, relative: s.kv.IsRelative !== '0', isDefault: s.kv.Default === '1' });
  }
  return { storeId, profiles };
}

function lockPid(target) {
  const m = /:\+(\d+)$/.exec(target || '');
  return m ? Number(m[1]) : null;
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function isRunning(dir, alive) {
  let target;
  try { target = fs.readlinkSync(path.join(dir, 'lock')); } catch { return false; }
  const pid = lockPid(target);
  return pid != null && alive(pid);
}

function fromGroupsDb(root, storeId) {
  if (!storeId) return null;
  const file = path.join(root, 'Profile Groups', `${storeId}.sqlite`);
  if (!fs.existsSync(file)) return null;
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare('SELECT path, name, themeBg, themeFg FROM Profiles ORDER BY id').all()
      .map(r => ({ name: r.name, path: r.path, bg: r.themeBg || null, fg: r.themeFg || null }));
  } finally {
    db.close();
  }
}

function readProfiles(root, alive = pidAlive) {
  let ini;
  try { ini = parseIni(fs.readFileSync(path.join(root, 'profiles.ini'), 'utf8')); } catch { return []; }
  const rows = fromGroupsDb(root, ini.storeId)
    || ini.profiles.map(p => ({ name: p.name, path: p.relative ? p.path : path.resolve(p.path), bg: null, fg: null }));
  return rows.map(r => {
    const dir = path.isAbsolute(r.path) ? r.path : path.join(root, r.path);
    return { name: r.name, dir, bg: r.bg, fg: r.fg, running: isRunning(dir, alive) };
  });
}

module.exports = { findRoot, parseIni, lockPid, pidAlive, readProfiles };
