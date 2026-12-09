# LOE power outages for GNOME — design

> Original notes from 2026-12-08, when the project was `loe-gnome` / `svitlo-loe` with a
> Ukrainian-only UI. Paths and names were later renamed to `desk-widgets`; see README.

## Intent
Desktop version of the iPhone Scriptable widget `loe-widget/svitlo-loe.js`: Lvivoblenergo
hourly outage schedule for one group, on the Ubuntu 24.04 desktop (GNOME 46, Wayland), same
"technical art" blueprint look, UI in Ukrainian (an English mode was added later). New on desktop: the laptop charges straight
from the wall socket, so AC presence is a real signal of grid power — show **fact** next to
**schedule**, and keep a log of real outages.

## Goals
- Desktop widget on the background layer (under windows), top-right (DING icons live top-left).
- Same content as Scriptable large widget: live clock, countdown to next boundary, segmented
  progress bar, duration in dimension notation `├── 3 h ──┤`, today/tomorrow 48-cell strips
  with now marker, lists of remaining outages, «as of HH:MM · DD.MM», stale badge.
- Fact row from AC state: `FACT  NO POWER  01:12:40 (since 14:00:07)` / `FACT  POWER ON`.
- Mismatch flag (red) when fact and schedule disagree.
- Outage log (start, end, duration, in-schedule or not).
- GNOME notifications: schedule (15 min before, start, due back — each toggleable) and fact
  (power lost / restored).
- Top-bar indicator: coloured dot + short text (`No power 1:12` / `Off at 19:00`), menu
  with today/tomorrow, last outages, group picker, toggles, «Open poweron ↗».
  Secondary: user runs Hide Top Bar, so the desktop widget is primary.

## Non-goals
Multiple groups at once, other oblenergos, Conky/X11, packaging for extensions.gnome.org,
history charts.

## Anti-goals
- Showing «Power on» when data is stale/unparseable (inherited rule: unknown looks unknown).
- Self-unplugging treated as a grid outage with alarm notifications.
- Network or parsing code running inside gnome-shell (a hang there freezes the desktop).

## Approaches
1. **Shell extension (display only) + Node user service (logic) — chosen.** Reuses the tested
   pure logic of `svitlo-loe.js` and its fixtures unchanged in Node; log/notifications survive
   shell restarts; least code that GNOME upgrades can break. Cost: two components.
2. Everything in one GJS extension — one package, but logic rewritten as ESM, Node tests
   lost, network code inside the shell, log stops with the extension.
3. Conky under XWayland — rejected: unreliable on GNOME Wayland (Alt-Tab, Super+D, layering).

## Architecture
```
loe-gnome/
  service/svitlo-loed.js     Node 20+, no npm deps; systemd --user unit svitlo-loe.service
  service/lib/schedule.js    pure logic copied from loe-widget (parse, intervals, status, model)
  service/lib/fact.js        pure: AC transitions + schedule -> fact state, mismatch, log entries
  extension/svitlo-loe@ivan/ metadata.json (shell-version ["46"]), extension.js, stylesheet.css
  test/                      node --test, reuse loe-widget fixtures + new fact tests
  install.sh                 copy extension, install unit, enable both
```
- Service loop: fetch API every 5 min (and at each schedule boundary), cache last good response;
  read `/sys/class/power_supply/AC/online` every 2 s (no dbus dependency); on change, record
  transition. Writes `~/.local/state/svitlo-loe/state.json` atomically (tmp + rename).
- Settings `~/.config/svitlo-loe/settings.json`: group, notif toggles, theme (same 5 themes).
  Extension menu edits this file; service watches it.
- Log `~/.local/state/svitlo-loe/outages.jsonl`, one line per outage.
- Notifications via `notify-send` (libnotify-bin), app name «Power».
- Extension: `St` widgets in `Main.layoutManager._backgroundGroup` per primary monitor; reads
  state.json via `Gio.FileMonitor` + 1 s timer for clock/countdowns (computed from timestamps in
  the state, so ticking needs no service round-trip). No network in the extension.

## Fact logic (decided with user: laptop charges from wall directly, user sometimes unplugs)
- AC lost **inside** a scheduled outage (or within 10 min of its start) → confident outage:
  alarm notification, logged `in_schedule: true`.
- AC lost **outside** schedule → «no power (unscheduled)», no alarm notification, logged
  `in_schedule: false`; menu offers «I unplugged it myself» which drops the entry from the log.
- AC restored → notification «Power is back · without power for 2 h 10 min» (only if the loss was
  notified).
- Mismatch flags: schedule says off but AC present (>5 min into outage) → «scheduled off, but power
  is on»; AC absent outside schedule → shown as above.
- Service down / state.json older than 2 min → widget shows red «SERVICE DOWN», never stale
  «Power on».

## Widget layout (≈380×360 px)
```
 14:52:07                              GR. 3.1
 ├──────────────────────────────────────────┤
 OUTAGE IN                              → 19:00
 04:07:53
 [██████████░░░░░░░░░░]
 DURATION     ├── 3 h · 19:00–22:00 ──┤
 FACT         POWER ON · charger 92%
 ├──────────────────────────────────────────┤
 TODAY · 08.12      [48-cell strip, now marker]
 TOMORROW · 09.12   [strip or «not published yet»]
 TODAY 19:00–22:00         TOMORROW 08:00–10:00
 as of 14:34                      [ POWERON ↗ ]
```
Blueprint style: navy `#0B1F3A`, faint grid, cyan hairlines, corner ticks, monospace
(Ubuntu Mono), uppercase labels, amber outages, green power-on, red warning/stale. Border colour
follows state as on iPhone.

## Left to builder
Exact pixel sizes, refresh fine-tuning, multi-monitor (primary only for now), how clicks on the
widget behave (open menu vs site), install script details.

## Delivery
`~/own_project/loe-gnome/`; `./install.sh` then log out/in once (Wayland can't reload the shell).
Tests: `TZ=Europe/Kyiv node --test test/*.test.js`.
