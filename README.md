# GNOME desktop widgets — power outages (LOE), clock, calendar, Firefox, system, terminal

Desktop widgets for Ubuntu 24.04 (GNOME 46, Wayland). The main one shows the hourly
power-outage schedule of Lvivoblenergo ([poweron.loe.lviv.ua](https://poweron.loe.lviv.ua/))
for the selected group, in a "blueprint" style. It is the desktop counterpart of a Scriptable
widget for iPhone.

On top of the schedule it tracks **actual power**: the laptop charges straight from the
wall socket, so losing the charger means the power is out.

- **Power** widget (top right, below all windows): clock, countdown to the next outage /
  until power returns, progress bar, duration `├── 3 h ──┤`;
- **FACT** line: `POWER ON · 92%` or `NO POWER 01:12:40` — how long the power has really been out;
- warnings when fact and schedule disagree
  (`SCHEDULED OFF, BUT POWER IS ON`, `NO POWER OUTSIDE THE SCHEDULE`);
- bars for today and tomorrow (48 half-hour cells, a white tick marks now);
- log of recent actual outages;
- **⚡ button** in the top bar — an icon only:
  green — power on; blue — on, but a scheduled outage is still due today;
  crossed amber/red — no power (scheduled / unscheduled);
  grey outline — stale data, red — service down. The icon follows the fact (charger);
  the schedule is used only when the fact is unknown;
- **Clock** widget (same style and background): `14:49` with seconds, weekday, date,
  ISO week number. Independent of the power data. Below it, **world time**:
  `NEW YORK  07:52  −7 h` (with `+1 d` / `−1 d` when the day differs there), west to east.
  New York and London by default;
- **Calendar** widget: current month, weeks start on Monday, ISO week numbers, today
  highlighted, weekends in amber; top left by default;
- **Firefox** widget: Firefox profiles in their own colours, `● open` next to running ones;
  **a click opens the profile** (`firefox --profile <dir>`; a new window if it is already
  running). The service reads profiles from `Profile Groups/*.sqlite` (or `profiles.ini`)
  every 3 s into `~/.local/state/desk-widgets/firefox.json`. Clicks on widgets work only with
  the desktop icons layer disabled (`gnome-extensions disable ding@rastersoft.com`); the same
  list is in the **Widgets** → **Firefox** menu;
- **System** widget (as wide as the clock): four rings — **battery**
  (`on AC` / `charging` / time left), **CPU** (load, temperature below), **RAM**, **disk**
  (root filesystem). Amber/red when something is near the limit (battery ≤40/20 %,
  CPU ≥75/90 % or ≥80/90 °C, RAM and disk ≥85/95 %). Reads `/proc` and `/sys` directly every
  2 s, no service needed;
- **Terminal** widget (120 × 120 square, `>_`): a click opens a new GNOME Terminal window
  (or another installed one: Ptyxis, Console, Ghostty, kitty, Alacritty, WezTerm, Tilix);
  also in **Widgets → Terminal → Open terminal**;
- **Devices** widget: battery of wireless peripherals — keyboard, mouse, headset — with a bar
  per device (amber ≤20 %, red ≤10 %, cyan while charging). A switched-off device stays greyed
  out with its last level and when it was seen (forgotten after 30 days). Bluetooth devices come
  from UPower (`upower -d`, every minute); devices behind a Logitech Unifying/Bolt receiver are
  not exposed by the kernel, so they come from [Solaar](https://github.com/pwr-Solaar/Solaar)'s
  library (`service/solaar-battery.py`, every 5 min — `solaar show` itself can crash on some
  devices before printing the battery; `sudo apt install solaar`, then re-plug the receiver once so
  its udev rule gives you access). The service writes `~/.local/state/desk-widgets/devices.json`;
- **Station** widget (EcoFlow power station; tested with a DELTA Pro): charge ring with time left
  (or time to full while charging), total in / out power, grid and solar input, the AC and 12 V
  outputs with their power and an on/off switch each. Switching AC **off** always asks first: when
  the station powers the whole flat, that cuts the router too, and the cloud cannot switch it back
  on. Appears once the station is set up (below).
- **Grid power from the station**: when the station is set up, the power fact comes from the
  station's AC input (above 100 V = grid), not from the laptop charger — so it stays correct when
  the laptop, or the whole flat, runs from the station. The percentage next to «POWER ON» is then
  the station's charge. If the station has not been read for 3 min, the laptop charger is used.
- GNOME notifications: 15 min before, outage start, power should be back (schedule) and
  "Power lost / Power is back" (fact).

## Install

```sh
cd desk-widgets
./install.sh          # copies the extension, installs and starts the desk-widgets service
```

Then **log out and back in** — on Wayland a new extension is not picked up otherwise.
Next click ⚡ in the top bar → **Group** → your group.

Until 2026-12-09 the project was called `svitlo-loe` (`loe-gnome`): `install.sh` removes the old
version and copies its settings and outage log; the old `~/.config/svitlo-loe` and
`~/.local/state/svitlo-loe` directories are kept as a backup.

Requirements: Node.js 22.5+ (`node:sqlite`), `notify-send` (`sudo apt install libnotify-bin`).
Uninstall: `./install.sh --uninstall`. For development: `./install.sh --dev` (symlink).

> If the top bar is auto-hidden (Hide Top Bar), the buttons show when the bar appears.
> The desktop widgets are the main interface.

## How it works

Two parts:

1. **Service** `desk-widgets.service` — a plain Node.js script (`service/desk-widgetsd.js`)
   that systemd runs as your user (`systemctl --user`) at login and restarts if it crashes.
   It does the actual work: fetches the LOE schedule, reads the charger every 2 s
   (`/sys/class/power_supply/AC/online`), keeps the outage log, sends notifications, reads
   Firefox profiles every 3 s — and writes the results as JSON files to
   `~/.local/state/desk-widgets/`.
2. **GNOME Shell extension** `desk-widgets@septimomend` — JavaScript running inside GNOME Shell
   itself. It never touches the network: it reads those JSON files (watching for changes) and
   draws the desktop widgets and the two top-bar buttons. Clock, calendar and system metrics
   are computed by the extension, without the service.

Settings (group, theme, positions, time zones, language…) live in
`~/.config/desk-widgets/settings.json`; the extension writes them from its menus and the
service picks up changes.

## Top-bar buttons

**⚡ (power)** — status, schedule, **Group** (1.1 … 6.2), **Notifications** (each one separately),
**I unplugged the charger myself** (shown when the charger disappears outside the schedule:
such an outage is not logged and gives no "power is back" notification),
**Open poweron.loe.lviv.ua ↗**.

**Widgets** (grid icon):

- **Power / Clock / Calendar / Firefox / System / Terminal / Devices** — each has **Show**, a position
  in one of the four corners and **Size** 80–200 % (fonts and padding are re-laid out, text
  stays sharp; `settings.json` accepts any value 0.5–2, e.g. `"calendar": {"scale": 1.3}`);
  Firefox also lists profiles to open.
- **Clock: time zones** — a click toggles a zone; any other IANA zone can be added by hand in
  `settings.json` → `"clock": {"zones": ["Asia/Seoul", …]}` — it then shows up here too, so it
  can be removed.
- **Language**: Ukrainian or English — for all widgets, menus and notifications.
  Ukrainian is the source text; English comes from a phrase table in
  `extension/desk-widgets@septimomend/i18n.js` (shared by the extension and the service).
- **Background colour** (Navy, Graphite, Deep teal, Charcoal, Ink; for all widgets).
- **Style**: **Blueprint** (solid background with a grid), **Liquid glass** — iOS-like: the
  desktop is blurred under the card (`Shell.BlurEffect`), a translucent theme tint with a
  lighter top, a white rim and a highlight along the top edge. On nearly plain wallpapers the
  blur is barely visible — the translucency and rim are.
  Or **Frameless** — no background, no border: text and rings sit right on the wallpaper
  (an outage shows only in the text colours, no frame).
- **Monitors**: primary, a specific one or **all** (a copy on each) — for all widgets.
- **«Show desktop» button** (on by default): an icon at the far right of the top bar — one click
  minimizes every window of the current workspace, the next click brings the same windows back
  (like Super+D). Multi Monitors Bar mirrors it to the other monitors' bars.
- **Transparent top bar** (off by default): every top bar — GNOME's and the ones Multi Monitors
  Bar adds on other monitors — gets a transparent background. Checked every few seconds, so it
  stays transparent when another extension restyles a bar.
- **Opaque top bar over a maximized window** (on by default): the top bar turns dark grey while
  a maximized (or vertically tiled) window is on that monitor, and goes back to transparent
  (or its own style) otherwise.
- **Move mode**: all widgets (even hidden ones) are raised above windows — drag them anywhere,
  including to another monitor. **Double-click** a widget or flip the same switch to finish.
  Positions are stored per monitor, by its identity (vendor, model and serial from EDID), not by its
  number, so widgets stay put when monitors are re-plugged (e.g. after a dock loses power).

## How the fact is determined

- Charger lost **during a scheduled outage** (or ≤10 min before it starts) — a confirmed
  outage: "Power lost" notification and a log entry.
- Charger lost **outside the schedule** — shown in red as "unscheduled", without an alarming
  notification (you may have just pulled the plug). It is logged unless you press
  "I unplugged the charger myself".
- The schedule says no power for >5 min, but the charger is on — warning
  "SCHEDULED OFF, BUT POWER IS ON" (the schedule changed or your address was not cut off).

## Good to know

- The schedule is refreshed every 5 min and at every outage boundary.
- Offline, the cached data is shown with a red `DATA FROM HH:MM` mark.
- If the service is down (state older than 2 min) the widget turns red with "SERVICE DOWN",
  never "power on". Check: `systemctl --user status desk-widgets`,
  log: `journalctl --user -u desk-widgets`.
- While the desktop icons layer (DING) is enabled, clicks on widgets do not work —
  everything is also available from the top-bar menus.

## EcoFlow station setup

Uses the official EcoFlow open API (cloud). Register at
[developer-eu.ecoflow.com](https://developer-eu.ecoflow.com/) with the app account, wait for
the developer access to be approved, create an access key, then store the keys and the station's
serial number (EcoFlow app → device → info) in a file only you can read:

```sh
umask 077
printf '{ "accessKey": "%s", "secretKey": "%s", "sn": "%s" }\n' 'ACCESS_KEY' 'SECRET_KEY' 'SERIAL' \
  > ~/.config/desk-widgets/ecoflow.json
systemctl --user restart desk-widgets
```

The service reads the station every minute (`~/.local/state/desk-widgets/station.json`). The
extension never touches the network: a switch writes `station-cmd.json`, the service sends it.

## Files

| What | Where |
|---|---|
| state for the widgets | `~/.local/state/desk-widgets/state.json` |
| cached LOE response | `~/.local/state/desk-widgets/cache.json` |
| outage log (fact) | `~/.local/state/desk-widgets/outages.jsonl` |
| Firefox profiles | `~/.local/state/desk-widgets/firefox.json` |
| peripherals' battery | `~/.local/state/desk-widgets/devices.json` |
| settings | `~/.config/desk-widgets/settings.json` |

## Development

- `service/lib/schedule.js` — pure schedule logic, shared with the iPhone widget (keep in
  sync); `fact.js` — actual power; `state.js` — state for the widgets; `firefox.js` —
  Firefox profiles; `ecoflow.js` — EcoFlow station (signed API, readings, output switches); `devices.js` — peripherals' battery (UPower, Solaar); `desk-widgetsd.js` — the service.
- `extension/desk-widgets@septimomend/` — `view.js`, `clock.js`, `calendar.js`, `layout.js`,
  `sysinfo.js`, `launcher.js`, `peripherals.js`, `station.js`, `i18n.js` — pure logic (no `gi://`, tested in Node);
  `extension.js`, `panelsync.js`, `showdesktop.js` — GNOME Shell.

```sh
TZ=Europe/Kyiv node --test test/*.test.js test/*.test.mjs
```

Check in a nested shell with a screenshot (does not touch the real session):

```sh
DESK_SCREENSHOT=/tmp/shot.png dbus-run-session -- gnome-shell --nested --wayland
```
