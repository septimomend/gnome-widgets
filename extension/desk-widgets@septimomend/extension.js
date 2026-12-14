// Desktop widgets (power schedule LOE, clock, calendar, Firefox) + top-bar buttons ⚡ and «Віджети».
// Renders state.json / firefox.json written by desk-widgets.service; settings in ~/.config/desk-widgets.
// No network here: all fetching/logic lives in the Node service.

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import Cairo from 'cairo';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as Dialog from 'resource:///org/gnome/shell/ui/dialog.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

import { view, parseState, palette, cardCss, THEMES, STYLES, GROUPS, SITE_URL } from './view.js';
import { monthGrid } from './calendar.js';
import { pickTerminal } from './launcher.js';
import { deviceRows } from './peripherals.js';
import { stationView } from './station.js';
import { PanelSync } from './panelsync.js';
import { ShowDesktopButton } from './showdesktop.js';
import { tr, setLang, getLang, LANGS } from './i18n.js';
import { parseCpu, cpuPercent, parseMem, diskInfo, batteryInfo, pickTemp, sysRings, rgba01 } from './sysinfo.js';
import { clockView, worldRows, ZONES, DEFAULT_ZONES } from './clock.js';
import { SCALES, scaleOf, targetMonitors, cornerPos, resolvePos, monitorAt, toRel, CORNERS, isDoubleClick, monitorKey, posFor } from './layout.js';

const WIDTH = 380;
const CLOCK_WIDTH = 380;
const CAL_WIDTH = 300;
const FF_WIDTH = 260;
const SYS_WIDTH = CLOCK_WIDTH; // same width as the clock, so they line up in a column
const RING = 94;
const TERM_WIDTH = 120; // square launcher tile
const DEV_WIDTH = 260;
const ST_WIDTH = 300;
const ST_RING = 116;
const CAL_WEEK_COL = 28;
const CAL_CELL = Math.floor((CAL_WIDTH - 32 - CAL_WEEK_COL) / 7); // 32 = widget side padding
const BAR_SEGS = 20;
const CELLS = 48;

const STATE_DIR = GLib.build_filenamev([GLib.get_user_state_dir(), 'desk-widgets']);
const STATE_FILE = GLib.build_filenamev([STATE_DIR, 'state.json']);
const FIREFOX_FILE = GLib.build_filenamev([STATE_DIR, 'firefox.json']); // written by the service
const DEVICES_FILE = GLib.build_filenamev([STATE_DIR, 'devices.json']); // written by the service
const STATION_FILE = GLib.build_filenamev([STATE_DIR, 'station.json']); // EcoFlow readings, written by the service
const STATION_CMD_FILE = GLib.build_filenamev([STATE_DIR, 'station-cmd.json']); // our switch requests, run by the service
const CONFIG_DIR = GLib.build_filenamev([GLib.get_user_config_dir(), 'desk-widgets']);
const SETTINGS_FILE = GLib.build_filenamev([CONFIG_DIR, 'settings.json']);

const dec = new TextDecoder();

function readText(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        return ok ? dec.decode(bytes) : null;
    } catch (e) {
        return null;
    }
}

function readSettings() {
    try { return JSON.parse(readText(SETTINGS_FILE) || '{}') || {}; } catch (e) { return {}; }
}

function updateSettings(fn) {
    const s = readSettings();
    fn(s);
    GLib.mkdir_with_parents(CONFIG_DIR, 0o755);
    GLib.file_set_contents(SETTINGS_FILE, JSON.stringify(s, null, 2));
}

const pad2 = n => String(n).padStart(2, '0');
const ddmm = d => `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}`;

// Size factor of the widget being built/painted right now. Fonts are laid out at the real size
// (not a scaled bitmap), so a bigger widget keeps crisp text. Set by the extension around each paint.
let K_CUR = 1;

function label(text, size, color, bold) {
    const l = new St.Label({ text: text || '' });
    l.clutter_text.ellipsize = 0;
    setLabel(l, text, size, color, bold);
    return l;
}
function setLabel(l, text, size, color, bold) {
    if (text != null) { const t = tr(text); if (l.text !== t) l.text = t; } // Ukrainian source -> current language
    l.style = `font-size: ${Math.round(size * K_CUR * 10) / 10}px; color: ${color};${bold ? ' font-weight: bold;' : ''}`;
}
// Menus are built from Ukrainian text; translate every item (and submenu items) in one pass.
function translateMenu(menu) {
    if (getLang() === 'uk') return;
    for (const it of menu._getMenuItems()) {
        if (it.label && it.label.text) it.label.text = tr(it.label.text);
        if (it.menu && it.menu !== menu) translateMenu(it.menu);
    }
}

const hbox = (cls) => new St.BoxLayout({ style_class: cls || 'dw-row', x_expand: true });
const vbox = (cls) => new St.BoxLayout({ style_class: cls || '', vertical: true, x_expand: true });
const spacer = () => new St.Widget({ x_expand: true });

// ───────────────────────── desktop widget ─────────────────────────
// Shared by every desktop widget: blueprint card in the background layer, move mode, sizing.
class Movable {
    constructor(width) {
        this.width = width;
        this.actor = new St.BoxLayout({ style_class: 'dw-widget', vertical: true, reactive: false });
        this.actor.set_width(width);
        this.cardStyle = 'blueprint';
        this.k = 1;
    }

    // Resize: width now, fonts/paddings on the next paint (caches dropped so everything is rebuilt).
    setK(k) {
        if (k === this.k) return;
        this.k = k;
        this.actor.set_width(Math.round(this.width * k));
        this._key = this._worldKey = this._sig = this._barKey = null;
    }

    // Card background for the current style; liquid glass also blurs whatever is behind the card.
    paintCard(P, borderHex) {
        const k = this.k;
        this.actor.style = cardCss(P, this.cardStyle, borderHex)
            + ` padding: ${14 * k}px ${16 * k}px ${12 * k}px ${16 * k}px; border-radius: ${18 * k}px;`;
        const glass = this.cardStyle === 'glass';
        if (glass && !this._blur) {
            try {
                this._blur = new Shell.BlurEffect({ mode: Shell.BlurMode.BACKGROUND, brightness: 1.0, radius: 36 });
            } catch (e) {
                this._blur = new Shell.BlurEffect({ mode: Shell.BlurMode.BACKGROUND, brightness: 1.0, sigma: 18 }); // pre-45 name
            }
            this.actor.add_effect_with_name('dw-glass', this._blur);
        } else if (!glass && this._blur) {
            this.actor.remove_effect(this._blur);
            this._blur = null;
        }
    }

    // The background group sizes children by their width-less preferred height, so a label that
    // wraps at 380 px overflowed and the bottom got clipped. Pin the height for our real width.
    fit() {
        const side = Math.round(this.width * this.k);
        const h = this.square ? side : this.actor.get_preferred_height(side)[1]; // square cards: as tall as wide
        if (Math.abs(this.actor.height - h) > 0.5) this.actor.set_height(h);
    }

    // Move mode: lift the actor above windows and the DING icon layer so it can take clicks.
    setMoving(on, onDrop, onDone) {
        if (on === !!this._moving) return;
        this._moving = on;
        const a = this.actor;
        const parent = on ? Main.layoutManager.uiGroup : Main.layoutManager._backgroundGroup;
        a.get_parent()?.remove_child(a);
        parent.add_child(a);
        a.reactive = on;
        a.opacity = on ? 235 : 255;
        if (on) {
            this._dragIds = [
                a.connect('button-press-event', (_a, ev) => {
                    const [px, py] = ev.get_coords();
                    const press = { time: ev.get_time(), x: px, y: py };
                    const dbl = isDoubleClick(this._lastPress, press);
                    this._lastPress = dbl ? null : press;
                    if (dbl) { onDone(); return Clutter.EVENT_STOP; }
                    this._drag = { px, py, x: a.x, y: a.y };
                    this._grab = global.stage.grab(a);
                    return Clutter.EVENT_STOP;
                }),
                a.connect('motion-event', (_a, ev) => {
                    if (!this._drag) return Clutter.EVENT_PROPAGATE;
                    const [px, py] = ev.get_coords();
                    a.set_position(Math.round(this._drag.x + px - this._drag.px), Math.round(this._drag.y + py - this._drag.py));
                    return Clutter.EVENT_STOP;
                }),
                a.connect('button-release-event', () => {
                    if (!this._drag) return Clutter.EVENT_PROPAGATE;
                    this._endDrag();
                    onDrop(this, a.x, a.y);
                    return Clutter.EVENT_STOP;
                }),
            ];
        } else {
            this._endDrag();
            (this._dragIds || []).forEach(id => a.disconnect(id));
            this._dragIds = null;
        }
    }

    _endDrag() {
        this._drag = null;
        if (this._grab) { this._grab.dismiss(); this._grab = null; }
    }

    moveTo(x, y) { this.actor.set_position(x, y); }

    destroy() {
        this._endDrag();
        this.actor.destroy();
    }
}

class LoeWidget extends Movable {
    constructor() {
        super(WIDTH);
        const a = this.actor;

        const head = hbox();
        this.clock = label('', 17, '#fff', true);
        this.tagBox = new St.Bin({ style_class: 'dw-tag', y_align: Clutter.ActorAlign.CENTER });
        this.tag = label('', 11, '#fff');
        this.tagBox.set_child(this.tag);
        head.add_child(this.clock); head.add_child(spacer()); head.add_child(this.tagBox);
        a.add_child(head);
        this.hair1 = new St.Widget({ style_class: 'dw-hair', x_expand: true });
        a.add_child(this.hair1);

        this.label = label('', 10, '#fff');
        a.add_child(this.label);
        const cRow = hbox();
        this.count = label('', 32, '#fff', true);
        this.to = label('', 11, '#fff');
        this.to.y_align = Clutter.ActorAlign.END;
        cRow.add_child(this.count); cRow.add_child(spacer()); cRow.add_child(this.to);
        a.add_child(cRow);
        this.bar = hbox('dw-bar');
        this.segs = Array.from({ length: BAR_SEGS }, () => { const s = new St.Widget({ x_expand: true, y_expand: true }); this.bar.add_child(s); return s; });
        a.add_child(this.bar);
        const dRow = hbox();
        this.durLabel = label('', 10, '#fff');
        this.durLine = label('', 13, '#fff', true);
        dRow.add_child(this.durLabel); dRow.add_child(this.durLine);
        a.add_child(dRow);
        this.next = label('', 11, '#fff');
        a.add_child(this.next);
        this.sub = label('', 11, '#fff');
        this.sub.clutter_text.line_wrap = true;
        a.add_child(this.sub);

        const fRow = hbox();
        fRow.style = 'margin-top: 6px;';
        this.factTitle = label('ФАКТ', 10, '#fff');
        this.factTitle.y_align = Clutter.ActorAlign.CENTER;
        this.fact = label('', 13, '#fff', true);
        fRow.add_child(this.factTitle); fRow.add_child(this.fact);
        a.add_child(fRow);
        this.warn = label('', 11, '#fff', true);
        a.add_child(this.warn);

        this.hair2 = new St.Widget({ style_class: 'dw-hair', x_expand: true });
        a.add_child(this.hair2);

        this.days = [0, 1].map(() => {
            const title = label('', 10, '#fff');
            const mark = hbox('dw-mark');
            const marks = Array.from({ length: CELLS }, () => { const c = new St.Widget({ x_expand: true, y_expand: true }); mark.add_child(c); return c; });
            const strip = hbox('dw-strip');
            const cells = Array.from({ length: CELLS }, () => { const c = new St.Widget({ x_expand: true, y_expand: true }); strip.add_child(c); return c; });
            const ticks = hbox();
            ['00', '06', '12', '18', '24'].forEach((t, i) => { if (i) ticks.add_child(spacer()); ticks.add_child(label(t, 9, '#fff')); });
            const empty = label('графік ще не опубліковано', 11, '#fff');
            [title, mark, strip, ticks, empty].forEach(x => a.add_child(x));
            return { title, mark, marks, strip, cells, ticks, empty };
        });

        const cols = hbox('dw-cols');
        this.lists = [0, 1].map(() => { const c = vbox('dw-col'); cols.add_child(c); return c; });
        a.add_child(cols);
        this.recent = vbox('dw-col');
        this.recent.style = 'margin-top: 6px;';
        a.add_child(this.recent);

        const foot = hbox();
        foot.style = 'margin-top: 8px;';
        this.footer = label('', 10, '#fff');
        this.site = label('poweron.loe.lviv.ua', 10, '#fff');
        foot.add_child(this.footer); foot.add_child(spacer()); foot.add_child(this.site);
        a.add_child(foot);
        this._sig = '';
    }

    update(v) {
        const P = palette(v.theme);
        const c = k => P[k] || k;
        const borderHex = v.border === 'red' ? P.red : v.border === 'amber' ? P.amber : P.border;
        this.paintCard(P, borderHex);
        this.hair1.style = this.hair2.style = `background-color: ${P.line};`;

        setLabel(this.clock, v.clock, 17, P.text, true);
        setLabel(this.tag, v.groupTag, 11, v.tagColor === 'amber' ? P.bg : c(v.tagColor), true);
        this.tagBox.style = `border-color: ${c(v.tagColor)};${v.tagColor === 'amber' ? ` background-color: ${P.amber};` : ''}`;

        const live = v.countdown != null;
        const staleNote = v.warn && v.warn.startsWith('ДАНІ ВІД') && live ? ' (МОЖЕ ЗМІНИТИСЯ)' : '';
        setLabel(this.label, live ? v.label + staleNote : '', 10, P.dim);
        this.label.visible = live;
        setLabel(this.count, live ? v.countdown : v.label, live ? 32 : 24, live ? c(v.countColor) : c(v.labelColor), true);
        setLabel(this.to, live ? `→ ${v.toHM}` : '', 11, P.dim);
        this.bar.visible = live;
        const filled = Math.round(v.progress * BAR_SEGS);
        const empty = v.barColor === 'amber' ? P.barEmptyOff : P.barEmpty;
        this.segs.forEach((s, i) => { s.style = `background-color: ${i < filled ? c(v.barColor) : empty};`; });
        setLabel(this.durLabel, v.durLabel, 10, P.dim);
        setLabel(this.durLine, v.durLine || '', 13, P.amber, true);
        this.durLabel.get_parent().visible = !!v.durLine;
        setLabel(this.next, v.next || '', 11, P.text);
        this.next.visible = !!v.next;
        setLabel(this.sub, v.sub || '', 11, P.dim);
        this.sub.visible = !live && !!v.sub;

        setLabel(this.factTitle, 'ФАКТ', 10, P.dim);
        setLabel(this.fact, v.factLine, 13, c(v.factColor), true);
        setLabel(this.warn, v.warn ? `⚠ ${v.warn}` : '', 11, P.red, true);
        this.warn.visible = !!v.warn;

        // strips, lists: rebuild only when their content changes (each minute at most)
        const now = new Date();
        const sig = JSON.stringify([v.theme, v.todayStrip, v.tomorrowStrip, v.today, v.tomorrow, v.recentOutages, Math.floor(v.nowFrac * CELLS), v.kind]);
        setLabel(this.footer, v.footer, 10, v.footer.startsWith('немає') ? P.red : P.dim);
        setLabel(this.site, null, 10, P.cyan);
        if (sig === this._sig) return;
        this._sig = sig;

        const map = [P.cell, P.cellOut, P.cellPast, P.cellPastOut];
        const titles = [`СЬОГОДНІ · ${ddmm(now)}`, `ЗАВТРА · ${ddmm(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))}`];
        const showDays = v.kind !== 'down' && v.kind !== 'nogroup' && v.kind !== 'unknown';
        [v.todayStrip, v.tomorrowStrip].forEach((cells, d) => {
            const D = this.days[d];
            setLabel(D.title, titles[d], 10, P.dim);
            D.title.visible = showDays;
            const has = showDays && Array.isArray(cells);
            [D.mark, D.strip, D.ticks].forEach(x => { x.visible = has; });
            D.empty.visible = showDays && !has;
            setLabel(D.empty, null, 11, P.dim);
            D.ticks.get_children().forEach(t => { if (t instanceof St.Label) setLabel(t, null, 9, P.dim); });
            if (!has) return;
            const nowCell = d === 0 ? Math.min(CELLS - 1, Math.floor(v.nowFrac * CELLS)) : -1;
            D.cells.forEach((x, i) => { x.style = `background-color: ${map[cells[i]] || P.cell};`; });
            D.marks.forEach((x, i) => { x.style = `background-color: ${i === nowCell ? P.text : 'transparent'};`; });
        });

        const fill = (box, title, items, hex) => {
            box.destroy_all_children();
            box.add_child(label(title, 10, P.dim));
            if (items == null) { box.add_child(label('ще не опубліковано', 11, P.dim)); return; }
            if (!items.length) { box.add_child(label('немає', 12, P.dim)); return; }
            items.slice(0, 4).forEach(r => box.add_child(label(r, 13, hex, true)));
            if (items.length > 4) box.add_child(label(`+${items.length - 4} ще`, 10, P.dim));
        };
        this.lists[0].get_parent().visible = showDays;
        if (showDays) {
            fill(this.lists[0], 'СЬОГОДНІ', v.today, P.amber);
            fill(this.lists[1], 'ЗАВТРА', v.tomorrow, P.text);
        }
        this.recent.destroy_all_children();
        const rec = (v.recentOutages || []).slice(-3).reverse();
        this.recent.visible = rec.length > 0;
        if (rec.length) {
            this.recent.add_child(label('ОСТАННІ ВІДКЛЮЧЕННЯ (ФАКТ)', 10, P.dim));
            rec.forEach(o => {
                const s = new Date(o.start), e = new Date(o.end);
                const t = `${ddmm(s)} ${pad2(s.getHours())}:${pad2(s.getMinutes())}–${pad2(e.getHours())}:${pad2(e.getMinutes())} · ${Math.floor(o.durMin / 60)} год ${o.durMin % 60} хв${o.inSchedule ? '' : ' · поза графіком'}`;
                this.recent.add_child(label(t, 11, o.inSchedule ? P.text : P.red));
            });
        }
    }

}

// Big HH:MM, weekday/date/ISO week in the same blueprint look. Independent of the power data.
class ClockWidget extends Movable {
    constructor() {
        super(CLOCK_WIDTH);
        const a = this.actor;
        const top = hbox();
        this.hm = label('', 64, '#fff', true);
        this.sec = label('', 22, '#fff', true);
        this.sec.y_align = Clutter.ActorAlign.END;
        this.sec.style += ' margin-bottom: 10px;';
        top.add_child(this.hm); top.add_child(this.sec); top.add_child(spacer());
        a.add_child(top);
        this.hair = new St.Widget({ style_class: 'dw-hair', x_expand: true });
        a.add_child(this.hair);
        const dRow = hbox();
        this.weekday = label('', 15, '#fff', true);
        this.week = label('', 10, '#fff');
        this.week.y_align = Clutter.ActorAlign.CENTER;
        dRow.add_child(this.weekday); dRow.add_child(spacer()); dRow.add_child(this.week);
        a.add_child(dRow);
        this.date = label('', 12, '#fff');
        a.add_child(this.date);
        this.worldHair = new St.Widget({ style_class: 'dw-hair', x_expand: true });
        a.add_child(this.worldHair);
        this.world = vbox('dw-col');
        a.add_child(this.world);
    }

    update(theme, now, zones) {
        const P = palette(theme);
        const c = clockView(now, getLang());
        this.paintCard(P, P.border);
        this.hair.style = `background-color: ${P.line};`;
        setLabel(this.hm, c.hm, 64, P.text, true);
        setLabel(this.sec, c.sec, 22, P.dim, true);
        setLabel(this.weekday, c.weekday, 15, P.cyan, true);
        setLabel(this.week, c.week, 10, P.dim);
        setLabel(this.date, c.date, 12, P.text);

        const rows = worldRows(now, zones, getLang());
        const key = JSON.stringify([theme, rows]);
        if (key === this._worldKey) return;
        this._worldKey = key;
        this.worldHair.style = `background-color: ${P.line};`;
        this.worldHair.visible = rows.length > 0;
        this.world.destroy_all_children();
        rows.forEach(r => {
            const row = hbox();
            const name = label(r.name, 11, P.dim);
            name.y_align = Clutter.ActorAlign.CENTER;
            const day = label(r.day, 10, P.amber, true);
            day.y_align = Clutter.ActorAlign.CENTER;
            const hm = label(r.hm, 15, P.text, true);
            const diff = label(r.diff, 10, P.dim);
            diff.y_align = Clutter.ActorAlign.CENTER;
            diff.style += ' min-width: 52px; text-align: right;';
            [name, spacer(), day, hm, diff].forEach(x => row.add_child(x));
            this.world.add_child(row);
        });
    }
}

// Month grid, Monday first, ISO week column; today filled, weekends dimmer. Redrawn once a day.
class CalendarWidget extends Movable {
    constructor() {
        super(CAL_WIDTH);
        this.title = label('', 15, '#fff', true);
        this.actor.add_child(this.title);
        this.hair = new St.Widget({ style_class: 'dw-hair', x_expand: true });
        this.actor.add_child(this.hair);
        this.grid = vbox('dw-col');
        this.actor.add_child(this.grid);
    }

    update(theme, now) {
        const key = `${theme}|${this.cardStyle}|${getLang()}|${now.toDateString()}`;
        if (key === this._key) return;
        this._key = key;
        const P = palette(theme);
        const g = monthGrid(now, getLang());
        this.paintCard(P, P.border);
        this.hair.style = `background-color: ${P.line};`;
        setLabel(this.title, g.title, 15, P.cyan, true);
        this.grid.destroy_all_children();
        const cell = (text, size, color, extra = '') => {
            const l = label(text, size, color);
            l.style += ` padding: ${2 * this.k}px ${5 * this.k}px;${extra}`;
            l.x_align = Clutter.ActorAlign.CENTER;
            const b = new St.Bin({ child: l });
            b.set_width(Math.floor(CAL_CELL * this.k)); // fixed: columns must line up whatever the digits
            return b;
        };
        const row = (weekText, weekColor, cells) => {
            const r = new St.BoxLayout({ x_expand: true });
            const w = label(weekText, 9, weekColor);
            w.style += ` padding-top: ${4 * this.k}px;`;
            w.set_width(Math.round(CAL_WEEK_COL * this.k));
            r.add_child(w);
            cells.forEach(c => r.add_child(c));
            this.grid.add_child(r);
        };
        row(g.weekLabel, P.dim, g.head.map((h, i) => cell(h, 10, i >= 5 ? P.amber : P.dim)));
        g.weeks.forEach(wk => {
            row(String(wk.week), wk.current ? P.cyan : P.dim, wk.days.map(d => {
                if (d.today) return cell(String(d.d), 13, P.bg, ` font-weight: bold; background-color: ${P.cyan}; border-radius: ${4 * this.k}px;`);
                const color = !d.inMonth ? P.border : d.weekend ? P.amber : P.text;
                return cell(String(d.d), 13, color);
            }));
        });
    }
}

function readFirefox() {
    try {
        const f = JSON.parse(readText(FIREFOX_FILE) || 'null');
        return f && f.v === 1 && Array.isArray(f.profiles) ? f.profiles : null;
    } catch (e) {
        return null;
    }
}

// `firefox --profile <dir>`: opens that profile, or a new window in it when it is already open.
function launchFirefox(dir) {
    try {
        const app = Gio.AppInfo.create_from_commandline(`firefox --profile ${GLib.shell_quote(dir)}`, 'Firefox', Gio.AppInfoCreateFlags.NONE);
        app.launch([], global.create_app_launch_context(0, -1));
    } catch (e) {
        Main.notifyError('Firefox', e.message);
    }
}

// Clickable list of Firefox profiles (needs the DING desktop-icons layer off to get clicks;
// the same list is in the top-bar menu either way).
class FirefoxWidget extends Movable {
    constructor() {
        super(FF_WIDTH);
        const head = hbox();
        this.title = label('FIREFOX', 15, '#fff', true);
        this.sub = label('', 10, '#fff');
        this.sub.y_align = Clutter.ActorAlign.CENTER;
        head.add_child(this.title); head.add_child(spacer()); head.add_child(this.sub);
        this.actor.add_child(head);
        this.hair = new St.Widget({ style_class: 'dw-hair', x_expand: true });
        this.actor.add_child(this.hair);
        this.list = vbox('dw-col');
        this.actor.add_child(this.list);
        this._buttons = [];
    }

    setMoving(on, onDrop, onDone) {
        super.setMoving(on, onDrop, onDone);
        this._buttons.forEach(b => { b.reactive = !on; }); // in move mode a press must start the drag
    }

    update(theme, profiles) {
        const key = JSON.stringify([theme, this.cardStyle, profiles]);
        if (key === this._key) return;
        this._key = key;
        const P = palette(theme);
        this.paintCard(P, P.border);
        this.hair.style = `background-color: ${P.line};`;
        setLabel(this.title, null, 15, P.cyan, true);
        const open = (profiles || []).filter(p => p.running).length;
        setLabel(this.sub, profiles && profiles.length ? `ПРОФІЛІ · ВІДКРИТО ${open}` : '', 10, P.dim);
        this.list.destroy_all_children();
        this._buttons = [];
        if (!profiles || !profiles.length) {
            this.list.add_child(label(profiles ? 'профілів не знайдено' : 'немає даних від сервісу', 11, P.dim));
            return;
        }
        profiles.forEach(p => {
            const row = new St.BoxLayout({ x_expand: true, style: 'spacing: 10px;' });
            const sw = new St.Widget({ style_class: 'dw-ff-swatch', y_align: Clutter.ActorAlign.CENTER });
            sw.style = `background-color: ${p.bg || P.cell}; border-color: ${p.fg || P.border};`;
            const name = label(p.name, 13, P.text, true);
            name.y_align = Clutter.ActorAlign.CENTER;
            const st = label(p.running ? '● відкрито' : '', 10, P.green);
            st.y_align = Clutter.ActorAlign.CENTER;
            [sw, name, spacer(), st].forEach(x => row.add_child(x));
            const b = new St.Button({ style_class: 'dw-ff-row', child: row, x_expand: true, can_focus: false, reactive: !this._moving });
            b.connect('clicked', () => launchFirefox(p.dir));
            this._buttons.push(b);
            this.list.add_child(b);
        });
    }
}

// ── «Система»: battery, CPU, RAM, disk as four rings in a 2×2 grid ──
// Read straight from /proc and /sys (tiny files) every 2 s; no service involved.
function findBattery() {
    for (const n of ['BAT0', 'BAT1', 'BAT2', 'CMB0']) {
        const d = `/sys/class/power_supply/${n}`;
        if (GLib.file_test(`${d}/capacity`, GLib.FileTest.EXISTS)) return d;
    }
    return null;
}

function findTempFile() {
    const zones = [];
    for (let i = 0; i < 64; i++) {
        const d = `/sys/class/thermal/thermal_zone${i}`;
        if (!GLib.file_test(d, GLib.FileTest.IS_DIR)) break;
        zones.push({ type: (readText(`${d}/type`) || '').trim(), temp: readText(`${d}/temp`), path: `${d}/temp` });
    }
    if (pickTemp(zones) == null) return null;
    for (const want of ['x86_pkg_temp', 'TCPU', 'cpu-thermal', 'k10temp']) {
        const z = zones.find(x => x.type === want && Number.isFinite(Number(x.temp)));
        if (z) return z.path;
    }
    return null;
}

class SystemSampler {
    constructor() {
        this._bat = findBattery();
        this._tempFile = findTempFile();
        this._prevCpu = null;
        this.rings = sysRings({});
    }

    sample() {
        const cur = parseCpu(readText('/proc/stat'));
        const cpu = cpuPercent(this._prevCpu, cur);
        this._prevCpu = cur;
        let bat = null;
        if (this._bat) {
            const f = {};
            for (const k of ['capacity', 'status', 'charge_now', 'current_now', 'energy_now', 'power_now']) f[k] = (readText(`${this._bat}/${k}`) || '').trim();
            bat = batteryInfo(f);
        }
        let disk = null;
        try {
            const info = Gio.File.new_for_path('/').query_filesystem_info('filesystem::size,filesystem::free', null);
            disk = diskInfo(info.get_attribute_uint64('filesystem::size'), info.get_attribute_uint64('filesystem::free'));
        } catch (e) { /* keep null */ }
        const t = this._tempFile ? Number(readText(this._tempFile)) : NaN;
        this.rings = sysRings({ cpu, temp: Number.isFinite(t) ? Math.round(t / 1000) : null, mem: parseMem(readText('/proc/meminfo')), disk, bat });
    }
}

class SystemWidget extends Movable {
    constructor() {
        super(SYS_WIDTH);
        const head = hbox();
        this.title = label('СИСТЕМА', 11, '#fff', true);
        this.sub = label(`${GLib.get_num_processors()} ПОТОКІВ`, 9, '#fff');
        this.sub.y_align = Clutter.ActorAlign.CENTER;
        head.add_child(this.title); head.add_child(spacer()); head.add_child(this.sub);
        this.actor.add_child(head);
        this.grid = new St.Widget({ layout_manager: new Clutter.GridLayout({ column_homogeneous: true, row_homogeneous: true }), x_expand: true, y_expand: true });
        this.actor.add_child(this.grid);
        this.cells = [0, 1, 2, 3].map(i => {
            const cell = new St.Widget({ layout_manager: new Clutter.BinLayout(), x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER });
            const area = new St.DrawingArea();
            area.connect('repaint', a => this._drawRing(a, i));
            const box = new St.BoxLayout({ vertical: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER });
            const t = label('', 9, '#fff'), v = label('', 18, '#fff', true), u = label('', 9, '#fff');
            [t, v, u].forEach(l => { l.x_align = Clutter.ActorAlign.CENTER; box.add_child(l); });
            cell.add_child(area); cell.add_child(box);
            this.grid.layout_manager.attach(cell, i % 2, Math.floor(i / 2), 1, 1);
            return { cell, area, t, v, u };
        });
    }

    update(theme, rings) {
        const key = JSON.stringify([theme, this.cardStyle, this.k, rings]);
        if (key === this._key) return;
        this._key = key;
        const P = palette(theme);
        this._P = P;
        this._rings = rings;
        this.paintCard(P, P.border);
        setLabel(this.title, null, 11, P.cyan, true);
        setLabel(this.sub, null, 9, P.dim);
        this.grid.layout_manager.row_spacing = Math.round(10 * this.k);
        const d = Math.round(RING * this.k);
        this.cells.forEach((c, i) => {
            const r = rings[i];
            c.area.set_size(d, d);
            setLabel(c.t, r.title, 9, P.dim);
            setLabel(c.v, r.value, 18, r.color === 'dim' ? P.dim : P.text, true);
            setLabel(c.u, r.sub, 9, P.dim);
            c.u.visible = !!r.sub;
            c.area.queue_repaint();
        });
    }

    _drawRing(area, i) {
        const r = this._rings && this._rings[i];
        const P = this._P;
        if (!r || !P) return;
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        const lw = 7 * this.k;
        const rad = Math.min(w, h) / 2 - lw / 2 - 1;
        cr.setLineWidth(lw);
        cr.setLineCap(Cairo.LineCap.ROUND);
        cr.setSourceRGBA(...rgba01(P.barEmpty));
        cr.arc(w / 2, h / 2, rad, 0, 2 * Math.PI);
        cr.stroke();
        if (r.frac > 0) {
            cr.setSourceRGBA(...rgba01(P[r.color] || P.cyan));
            cr.arc(w / 2, h / 2, rad, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * Math.min(r.frac, 0.9999));
            cr.stroke();
        }
        cr.$dispose();
    }
}

// ── «Пристрої»: battery of the wireless keyboard, mouse, headset… ──
function readDevices() {
    try {
        const f = JSON.parse(readText(DEVICES_FILE) || 'null');
        return f && f.v === 1 && Array.isArray(f.devices) ? f.devices : null;
    } catch (e) {
        return null;
    }
}

class DevicesWidget extends Movable {
    constructor() {
        super(DEV_WIDTH);
        const head = hbox();
        this.title = label('ПРИСТРОЇ', 11, '#fff', true);
        head.add_child(this.title);
        this.actor.add_child(head);
        this.hair = new St.Widget({ style_class: 'dw-hair', x_expand: true });
        this.actor.add_child(this.hair);
        this.list = vbox('dw-col');
        this.actor.add_child(this.list);
    }

    update(theme, devices, now) {
        const rows = deviceRows(devices, now.getTime());
        // minutes are enough for «відключено · N хв тому»
        const key = JSON.stringify([theme, this.cardStyle, this.k, Math.floor(now.getTime() / 60000), rows]);
        if (key === this._key) return;
        this._key = key;
        const P = palette(theme);
        const k = this.k;
        this.paintCard(P, P.border);
        this.hair.style = `background-color: ${P.line};`;
        setLabel(this.title, null, 11, P.cyan, true);
        this.list.destroy_all_children();
        if (!rows.length) {
            this.list.add_child(label(devices ? 'пристроїв не знайдено' : 'немає даних від сервісу', 11, P.dim));
            return;
        }
        const barW = Math.round((DEV_WIDTH - 32) * k);
        rows.forEach((r, i) => {
            const c = P[r.color] || P.text;
            const box = new St.BoxLayout({ vertical: true, x_expand: true, style: `margin-top: ${i ? 8 * k : 2 * k}px;` });
            const line = new St.BoxLayout({ x_expand: true, style: `spacing: ${8 * k}px;` });
            const icon = new St.Icon({ icon_name: r.icon, icon_size: Math.round(16 * k), y_align: Clutter.ActorAlign.CENTER, style: `color: ${r.color === 'dim' ? P.dim : P.text};` });
            const name = label(r.name, 13, r.color === 'dim' ? P.dim : P.text, true);
            name.y_align = Clutter.ActorAlign.CENTER;
            const val = label(r.value, 13, r.color === 'dim' ? P.dim : c, true);
            val.y_align = Clutter.ActorAlign.CENTER;
            [icon, name, spacer(), val].forEach(x => line.add_child(x));
            box.add_child(line);
            const track = new St.Widget({ style: `background-color: ${P.barEmpty}; border-radius: ${2 * k}px; margin-top: ${4 * k}px;` });
            track.set_size(barW, Math.max(2, Math.round(4 * k)));
            const fill = new St.Widget({ style: `background-color: ${c}; border-radius: ${2 * k}px;` });
            fill.set_size(Math.round(barW * Math.min(1, r.frac)), Math.max(2, Math.round(4 * k)));
            track.add_child(fill);
            box.add_child(track);
            if (r.sub) box.add_child(label(r.sub, 9, P.dim));
            this.list.add_child(box);
        });
    }
}

// ── «Станція»: EcoFlow power station — charge, in/out power, AC and 12 V outputs ──
function readStation() {
    try {
        const f = JSON.parse(readText(STATION_FILE) || 'null');
        return f && f.v === 1 ? f : null;
    } catch (e) {
        return null;
    }
}

// The shell never talks to the network: hand the request to the service through a file.
function requestStationOutput(what, on) {
    const cmd = { id: `${Date.now()}-${Math.floor(Math.random() * 1e6)}`, what, on };
    GLib.file_set_contents(STATION_CMD_FILE, JSON.stringify(cmd));
}

// Switching AC off cuts the whole flat when the station powers it, router included — and then
// the cloud cannot switch it back on. Always ask first.
function confirmAcOff(onYes) {
    const d = new ModalDialog.ModalDialog({ destroyOnClose: true });
    d.contentLayout.add_child(new Dialog.MessageDialogContent({
        title: tr('Вимкнути вихід AC станції?'),
        description: tr('Усе, що живиться від станції, знеструмиться, разом із роутером. Без інтернету ввімкнути AC назад звідси не вийде — лише кнопкою на самій станції.'),
    }));
    d.setButtons([
        { label: tr('Скасувати'), action: () => d.close(), key: Clutter.KEY_Escape, isDefault: true },
        { label: tr('Вимкнути AC'), action: () => { d.close(); onYes(); }, destructive_action: true },
    ]);
    d.open();
}

class StationWidget extends Movable {
    constructor() {
        super(ST_WIDTH);
        const head = hbox();
        this.title = label('', 11, '#fff', true);
        this.status = label('', 9, '#fff', true);
        this.status.y_align = Clutter.ActorAlign.CENTER;
        head.add_child(this.title); head.add_child(spacer()); head.add_child(this.status);
        this.actor.add_child(head);
        this.hair = new St.Widget({ style_class: 'dw-hair', x_expand: true });
        this.actor.add_child(this.hair);

        // in | ring with charge and time | out
        const mid = hbox();
        const side = (t) => {
            const b = new St.BoxLayout({ vertical: true, y_align: Clutter.ActorAlign.CENTER, x_expand: true });
            const a = label(t, 9, '#fff', true), w = label('', 15, '#fff', true);
            b.add_child(a); b.add_child(w);
            return { b, a, w };
        };
        this.inS = side('ВХІД');
        this.outS = side('ВИХІД');
        [this.outS.a, this.outS.w].forEach(l => { l.x_align = Clutter.ActorAlign.END; });
        this.ringBox = new St.Widget({ layout_manager: new Clutter.BinLayout() });
        this.area = new St.DrawingArea();
        this.area.connect('repaint', a => this._drawRing(a));
        const cb = new St.BoxLayout({ vertical: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER });
        this.socL = label('', 24, '#fff', true);
        this.remLabel = label('', 8, '#fff');
        this.remL = label('', 9, '#fff', true);
        [this.socL, this.remLabel, this.remL].forEach(l => { l.x_align = Clutter.ActorAlign.CENTER; cb.add_child(l); });
        this.ringBox.add_child(this.area); this.ringBox.add_child(cb);
        mid.add_child(this.inS.b); mid.add_child(this.ringBox); mid.add_child(this.outS.b);
        this.actor.add_child(mid);
        this.src = label('', 9, '#fff');
        this.src.x_align = Clutter.ActorAlign.CENTER;
        this.actor.add_child(this.src);
        this.hair2 = new St.Widget({ style_class: 'dw-hair', x_expand: true });
        this.actor.add_child(this.hair2);

        this.rows = ['ac', 'dc'].map(what => {
            const row = hbox();
            const name = label('', 13, '#fff', true), w = label('', 11, '#fff');
            [name, w].forEach(l => { l.y_align = Clutter.ActorAlign.CENTER; });
            const sw = new St.Button({ child: label('', 10, '#fff', true), can_focus: false, y_align: Clutter.ActorAlign.CENTER });
            sw.connect('clicked', () => this._toggle(what));
            row.add_child(name); row.add_child(w); row.add_child(spacer()); row.add_child(sw);
            this.actor.add_child(row);
            return { what, row, name, w, sw };
        });
        this.err = label('', 9, '#fff');
        this.actor.add_child(this.err);
    }

    setMoving(on, onDrop, onDone) {
        super.setMoving(on, onDrop, onDone);
        this.rows.forEach(r => { r.sw.reactive = !on; }); // in move mode a press must start the drag
    }

    _toggle(what) {
        const o = this._v && this._v.outputs.find(x => x.what === what);
        if (!o || o.pending || this._v.stale) return;
        const go = () => requestStationOutput(what, !o.on);
        if (what === 'ac' && o.on) confirmAcOff(go);
        else go();
    }

    update(theme, st, now) {
        const v = stationView(st, now.getTime());
        const key = JSON.stringify([theme, this.cardStyle, this.k, v]);
        if (key === this._key) return;
        this._key = key;
        this._v = v;
        const P = palette(theme);
        this._P = P;
        const k = this.k;
        const col = (c) => P[c] || P.dim;
        this.paintCard(P, P.border);
        [this.hair, this.hair2].forEach(h => { h.style = `background-color: ${P.line}; margin: ${4 * k}px 0;`; });
        setLabel(this.title, v.title, 11, P.cyan, true);
        setLabel(this.status, v.status, 9, col(v.statusColor), true);
        const has = !!v.outputs.length;
        [this.ringBox, this.inS.b, this.outS.b, this.src, this.hair2].forEach(x => { x.visible = has; });
        this.rows.forEach(r => { r.row.visible = has; });
        if (!has) { this.err.visible = false; return; }
        setLabel(this.inS.a, null, 9, P.green, true);
        setLabel(this.inS.w, v.inW, 15, P.text, true);
        setLabel(this.outS.a, null, 9, P.amber, true);
        setLabel(this.outS.w, v.outW, 15, P.text, true);
        const d = Math.round(ST_RING * k);
        this.area.set_size(d, d);
        this.ringBox.set_size(d, d);
        setLabel(this.socL, v.soc, 24, v.stale ? P.dim : P.text, true);
        setLabel(this.remLabel, v.remainLabel, 8, P.dim);
        setLabel(this.remL, v.remain, 9, P.text, true);
        setLabel(this.src, v.sources.map(s => `${s.name} ${s.w}`).join('   ·   '), 9, P.dim);
        v.outputs.forEach((o, i) => {
            const r = this.rows[i];
            r.row.style = `margin-top: ${6 * k}px;`;
            setLabel(r.name, o.name, 13, P.text, true);
            setLabel(r.w, `  ${o.w}`, 11, P.dim);
            const on = o.on;
            const c = o.pending ? P.dim : on ? P.green : P.dim;
            setLabel(r.sw.child, o.pending ? '…' : on ? 'УВІМК' : 'ВИМК', 10, on && !o.pending ? P.bg : c, true);
            r.sw.style = `padding: ${3 * k}px ${10 * k}px; border-radius: ${10 * k}px; border: 1px solid ${c};`
                + (on && !o.pending ? ` background-color: ${P.green};` : ' background-color: transparent;');
            r.sw.reactive = !this._moving && !v.stale;
        });
        this.err.visible = !!v.error;
        if (v.error) setLabel(this.err, v.error, 9, P.red);
        this.area.queue_repaint();
    }

    _drawRing(area) {
        const v = this._v, P = this._P;
        if (!v || !P) return;
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        const lw = 9 * this.k;
        const rad = Math.min(w, h) / 2 - lw / 2 - 1;
        cr.setLineWidth(lw);
        cr.setLineCap(Cairo.LineCap.ROUND);
        cr.setSourceRGBA(...rgba01(P.barEmpty));
        cr.arc(w / 2, h / 2, rad, 0, 2 * Math.PI);
        cr.stroke();
        if (v.ringFrac > 0) {
            cr.setSourceRGBA(...rgba01(v.stale ? P.dim : P[v.ringColor] || P.green));
            cr.arc(w / 2, h / 2, rad, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * Math.min(v.ringFrac, 0.9999));
            cr.stroke();
        }
        cr.$dispose();
    }
}

// ── «Термінал»: one click opens a new terminal window ──
function launchTerminal() {
    const appSys = Shell.AppSystem.get_default();
    const id = pickTerminal(x => !!appSys.lookup_app(x));
    if (!id) { Main.notifyError(tr('Термінал'), tr('Не знайдено жодного термінала')); return; }
    appSys.lookup_app(id).open_new_window(-1); // a new window even when one is already open
}

class TerminalWidget extends Movable {
    constructor() {
        super(TERM_WIDTH);
        this.square = true;
        const box = new St.BoxLayout({ vertical: true, x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER });
        this.glyph = label('>_', 40, '#fff', true);
        this.name = label('ТЕРМІНАЛ', 10, '#fff');
        [this.glyph, this.name].forEach(l => { l.x_align = Clutter.ActorAlign.CENTER; box.add_child(l); });
        this.button = new St.Button({ style_class: 'dw-ff-row', child: box, x_expand: true, y_expand: true, can_focus: false });
        this.button.connect('clicked', () => launchTerminal());
        this.actor.add_child(this.button);
    }

    setMoving(on, onDrop, onDone) {
        super.setMoving(on, onDrop, onDone);
        this.button.reactive = !on; // in move mode a press must start the drag
    }

    update(theme) {
        const key = `${theme}|${this.cardStyle}|${this.k}`;
        if (key === this._key) return;
        this._key = key;
        const P = palette(theme);
        this.paintCard(P, P.border);
        setLabel(this.glyph, null, 40, P.cyan, true);
        setLabel(this.name, null, 10, P.dim);
    }
}

// ───────────────────────── top-bar: ⚡ power ─────────────────────────
const PowerIndicator = GObject.registerClass(
class PowerIndicator extends PanelMenu.Button {
    _init(ext) {
        super._init(0.0, 'Світло');
        this._ext = ext;
        // Icon only: bolt = power, crossed bolt = no power, outline bolt = unknown. Colour = state.
        this._gicons = Object.fromEntries(['on', 'off', 'unknown'].map(k =>
            [k, Gio.icon_new_for_string(`${ext.path}/icons/power-${k}-symbolic.svg`)]));
        this._icon = new St.Icon({ gicon: this._gicons.unknown, style_class: 'system-status-icon' });
        this.add_child(this._icon);
        // PopupMenu refuses to open while empty, so the menu must have items before the first click.
        this.menu.addMenuItem(new PopupMenu.PopupMenuItem('Світло', { reactive: false }));
        this.menu.connect('open-state-changed', (_m, open) => { if (open) this._rebuild(); });
    }

    update(v) {
        const P = palette('navy');
        const { icon, color } = v.indicator;
        if (this._iconKey !== icon) { this._iconKey = icon; this._icon.gicon = this._gicons[icon] || this._gicons.unknown; }
        this._icon.style = `color: ${P[color] || P.cyan};`;
        this._v = v;
        if (!this._built) { this._built = true; this._rebuild(); }
    }

    _rebuild() {
        const v = this._v;
        const menu = this.menu;
        menu.removeAll();
        if (!v) return;
        const info = (t) => { const it = new PopupMenu.PopupMenuItem(t, { reactive: false }); menu.addMenuItem(it); return it; };

        info(v.countdown ? `${v.label}: ${v.countdown}` : v.label);
        if (v.durLine) info(`${v.durLabel}  ${v.durLine}`);
        info(`Факт: ${v.factLine}`);
        if (v.warn) info(`⚠ ${v.warn}`);
        if (v.kind !== 'down' && v.kind !== 'nogroup') {
            info(`Сьогодні: ${v.today.length ? v.today.join(' · ') : 'немає'}`);
            info(`Завтра: ${v.tomorrow == null ? 'ще не опубліковано' : v.tomorrow.length ? v.tomorrow.join(' · ') : 'немає'}`);
        }
        if (v.footer) info(v.footer);

        const f = v.fact;
        if (f && f.online === false && !f.inSchedule && !f.dismissed) {
            menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            const it = new PopupMenu.PopupMenuItem('Це я відключив зарядку');
            it.connect('activate', () => updateSettings(s => { s.dismissSince = f.since; }));
            menu.addMenuItem(it);
        }

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const s = readSettings();
        const grp = new PopupMenu.PopupSubMenuMenuItem(`Група: ${s.group || 'не обрано'}`);
        GROUPS.forEach(g => {
            const it = new PopupMenu.PopupMenuItem(g);
            it.setOrnament(g === s.group ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            it.connect('activate', () => updateSettings(x => { x.group = g; }));
            grp.menu.addMenuItem(it);
        });
        menu.addMenuItem(grp);

        const notif = new PopupMenu.PopupSubMenuMenuItem('Сповіщення');
        const n = { pre: true, off: true, on: true, fact: true, ...(s.notif || {}) };
        [['pre', 'За 15 хв до відключення'], ['off', 'Початок відключення'], ['on', 'Світло має з’явитися'], ['fact', 'Факт: зникло / повернулось']].forEach(([k, t]) => {
            const it = new PopupMenu.PopupSwitchMenuItem(t, n[k]);
            it.connect('toggled', (_i, on) => updateSettings(x => { x.notif = { ...n, ...(x.notif || {}), [k]: on }; }));
            notif.menu.addMenuItem(it);
        });
        menu.addMenuItem(notif);

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const site = new PopupMenu.PopupMenuItem('Відкрити poweron.loe.lviv.ua ↗');
        site.connect('activate', () => Gio.AppInfo.launch_default_for_uri(SITE_URL, null));
        menu.addMenuItem(site);
        translateMenu(menu);
    }
});

// ───────────────────────── top-bar: «Віджети» ─────────────────────────
const WIDGET_TITLES = { power: 'Світло', clock: 'Годинник', calendar: 'Календар', firefox: 'Firefox', system: 'Система', terminal: 'Термінал', devices: 'Пристрої', station: 'Станція' };

const WidgetsIndicator = GObject.registerClass(
class WidgetsIndicator extends PanelMenu.Button {
    _init(ext) {
        super._init(0.0, 'Віджети');
        this._ext = ext;
        this.add_child(new St.Icon({ gicon: new Gio.ThemedIcon({ names: ['view-grid-symbolic', 'view-app-grid-symbolic'] }), style_class: 'system-status-icon' }));
        this._rebuild();
        this.menu.connect('open-state-changed', (_m, open) => { if (open) this._rebuild(); });
    }

    _rebuild() {
        const menu = this.menu;
        menu.removeAll();
        const s = readSettings();
        const ext = this._ext;

        // one submenu per widget: show/hide, corner, and what is specific to it
        Object.entries(WIDGET_TITLES).forEach(([kind, title]) => {
            const shown = ext.widgetVisible(kind);
            const sub = new PopupMenu.PopupSubMenuMenuItem(shown ? title : `${title} · сховано`);
            const sw = new PopupMenu.PopupSwitchMenuItem('Показувати', shown);
            sw.connect('toggled', (_i, on) => ext.setWidgetVisible(kind, on));
            sub.menu.addMenuItem(sw);
            CORNERS.forEach(([c, t]) => {
                const it = new PopupMenu.PopupMenuItem(`Позиція: ${t.toLowerCase()}`);
                it.connect('activate', () => ext.setCorner(kind, c));
                sub.menu.addMenuItem(it);
            });
            sub.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            const curK = ext.widgetScale(kind);
            SCALES.forEach(k => {
                const it = new PopupMenu.PopupMenuItem(`Розмір: ${Math.round(k * 100)}%`);
                it.setOrnament(Math.abs(k - curK) < 0.001 ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
                it.connect('activate', () => ext.setScale(kind, k));
                sub.menu.addMenuItem(it);
            });
            if (kind === 'terminal') {
                sub.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
                const it = new PopupMenu.PopupMenuItem('Відкрити термінал');
                it.connect('activate', () => launchTerminal());
                sub.menu.addMenuItem(it);
            }
            if (kind === 'firefox') {
                const ff = ext.firefoxProfiles() || [];
                if (ff.length) sub.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
                ff.forEach(p => {
                    const it = new PopupMenu.PopupMenuItem(p.running ? `Відкрити ${p.name}  ● відкрито` : `Відкрити ${p.name}`);
                    it.connect('activate', () => launchFirefox(p.dir));
                    sub.menu.addMenuItem(it);
                });
            }
            menu.addMenuItem(sub);
        });

        const zones = ext.zones();
        const tz = new PopupMenu.PopupSubMenuMenuItem(`Годинник: часові пояси (${zones.length})`);
        ZONES.forEach(z => {
            const it = new PopupMenu.PopupMenuItem(z.name);
            it.setOrnament(zones.includes(z.id) ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            it.connect('activate', () => ext.toggleZone(z.id));
            tz.menu.addMenuItem(it);
        });
        // ids typed into settings.json by hand: listed so they can be removed here too
        zones.filter(id => !ZONES.some(z => z.id === id)).forEach(id => {
            const it = new PopupMenu.PopupMenuItem(id);
            it.setOrnament(PopupMenu.Ornament.CHECK);
            it.connect('activate', () => ext.toggleZone(id));
            tz.menu.addMenuItem(it);
        });
        menu.addMenuItem(tz);

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const theme = new PopupMenu.PopupSubMenuMenuItem('Колір фону');
        Object.entries(THEMES).forEach(([id, t]) => {
            const it = new PopupMenu.PopupMenuItem(`${t.name} · ${t.bg}`);
            it.setOrnament(id === (s.theme || 'navy') ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            it.connect('activate', () => ext.setTheme(id));
            theme.menu.addMenuItem(it);
        });
        menu.addMenuItem(theme);

        const style = new PopupMenu.PopupSubMenuMenuItem(`Стиль: ${STYLES[s.style] || STYLES.blueprint}`);
        Object.entries(STYLES).forEach(([id, name]) => {
            const it = new PopupMenu.PopupMenuItem(name);
            it.setOrnament(id === (s.style || 'blueprint') ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            it.connect('activate', () => ext.setStyle(id));
            style.menu.addMenuItem(it);
        });
        menu.addMenuItem(style);

        const ws = s.power || {};
        const nMon = Main.layoutManager.monitors.length;
        const keys = ext.monitorKeys();
        const names = ext.monitorNames();
        const curMon = Number.isInteger(ws.monitors) ? keys[ws.monitors] ?? ws.monitors : ws.monitors ?? 'primary';
        const monName = (i) => names[i] || `монітор ${i + 1}`;
        const keyIdx = keys.indexOf(curMon);
        const monLabel = curMon === 'all' ? 'усі' : curMon === 'primary' ? 'основний' : keyIdx >= 0 ? monName(keyIdx) : Number.isInteger(curMon) ? monName(curMon) : 'відключений монітор';
        const mons = new PopupMenu.PopupSubMenuMenuItem(`Монітори: ${monLabel}`);
        const monOpts = [['primary', 'Основний'], ...Array.from({ length: nMon }, (_x, i) => [keys[i] ?? i, `${names[i] || `Монітор ${i + 1}`}${i === Main.layoutManager.primaryIndex ? ' (основний)' : ''}`]), ['all', 'Усі']];
        monOpts.forEach(([val, t]) => {
            const it = new PopupMenu.PopupMenuItem(t);
            it.setOrnament(curMon === val ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            it.connect('activate', () => ext.setMonitors(val));
            mons.menu.addMenuItem(it);
        });
        menu.addMenuItem(mons);

        const sd = new PopupMenu.PopupSwitchMenuItem('Кнопка «Згорнути всі вікна»', s.showDesktop !== false);
        sd.connect('toggled', (_i, on) => ext.setShowDesktop(on));
        menu.addMenuItem(sd);

        const clear = new PopupMenu.PopupSwitchMenuItem('Прозора верхня панель', s.panelClear === true);
        clear.connect('toggled', (_i, on) => ext.setPanelClear(on));
        menu.addMenuItem(clear);

        const solid = new PopupMenu.PopupSwitchMenuItem('Непрозора панель над розгорнутим вікном', s.panelSolid !== false);
        solid.connect('toggled', (_i, on) => ext.setPanelSolid(on));
        menu.addMenuItem(solid);

        const move = new PopupMenu.PopupSwitchMenuItem('Режим переміщення', ext.movingNow());
        move.connect('toggled', (_i, on) => ext.setMoving(on));
        menu.addMenuItem(move);

        // language names are shown in their own language, untranslated
        const langSub = new PopupMenu.PopupSubMenuMenuItem(`${tr('Мова')}: ${LANGS[getLang()]}`);
        Object.entries(LANGS).forEach(([id, name]) => {
            const it = new PopupMenu.PopupMenuItem(name);
            it.setOrnament(id === getLang() ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            it.connect('activate', () => ext.setLanguage(id));
            langSub.menu.addMenuItem(it);
        });
        translateMenu(menu);
        menu.addMenuItem(langSub);
    }
});

// ───────────────────────── extension ─────────────────────────
// Each kind keeps its own block in settings.json: {monitors, pos: {"<monitor>": {x, y}}, visible}.
const KINDS = {
    power: { key: 'power', width: WIDTH, corner: 'tr', make: () => new LoeWidget() },
    clock: { key: 'clock', width: CLOCK_WIDTH, corner: 'tr', make: () => new ClockWidget() },
    calendar: { key: 'calendar', width: CAL_WIDTH, corner: 'tl', make: () => new CalendarWidget() },
    firefox: { key: 'firefox', width: FF_WIDTH, corner: 'bl', make: () => new FirefoxWidget() },
    system: { key: 'system', width: SYS_WIDTH, corner: 'br', make: () => new SystemWidget() },
    terminal: { key: 'terminal', width: TERM_WIDTH, corner: 'bl', make: () => new TerminalWidget() },
    devices: { key: 'devices', width: DEV_WIDTH, corner: 'br', make: () => new DevicesWidget() },
    station: { key: 'station', width: ST_WIDTH, corner: 'tr', make: () => new StationWidget() },
};

export default class DeskWidgetsExtension extends Extension {
    enable() {
        this._state = parseState(readText(STATE_FILE) || '');
        this._readClockSettings();
        this._firefox = readFirefox();
        this._devices = readDevices();
        this._station = readStation();
        this._sys = new SystemSampler();
        this._sys.sample(); // first CPU reading; the percentage needs a second one
        this._sysAt = Date.now();
        this._widgets = Object.fromEntries(Object.keys(KINDS).map(k => [k, []]));
        this._moving = false;
        this._monKeys = [];
        this._monNames = [];
        this._layoutWidgets();
        this._refreshMonitorKeys();
        // indices may now point at other monitors: re-identify them before laying out again
        this._monId = Main.layoutManager.connect('monitors-changed', () => this._refreshMonitorKeys());

        this._widgetsButton = new WidgetsIndicator(this);
        Main.panel.addToStatusArea(`${this.uuid}-widgets`, this._widgetsButton);
        this._indicator = new PowerIndicator(this);
        Main.panel.addToStatusArea(`${this.uuid}-power`, this._indicator);
        this._syncShowDesktop();

        GLib.mkdir_with_parents(STATE_DIR, 0o755);
        this._monitor = Gio.File.new_for_path(STATE_DIR).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
        this._monitor.connect('changed', (_m, file, other) => {
            const names = [file && file.get_basename(), other && other.get_basename()];
            if (names.includes('state.json') || names.includes('firefox.json') || names.includes('devices.json') || names.includes('station.json')) this._reload();
        });
        this._reloadAt = 0;
        this._tick();
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => { this._tick(); return GLib.SOURCE_CONTINUE; });
        // Debug only: DESK_SCREENSHOT=/path.png makes a full-stage screenshot 8 s after enable.
        const shot = GLib.getenv('DESK_SCREENSHOT');
        if (shot) this._shotId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 6, () => { Main.overview.hide(); const m = GLib.getenv('DESK_SCREENSHOT_MENU'); if (m) (m === 'widgets' ? this._widgetsButton : this._indicator).menu.open(); if (GLib.getenv('DESK_SCREENSHOT_MOVE')) this.setMoving(true); this._shotId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 3, () => { this._shotId = 0; this._screenshot(shot); return GLib.SOURCE_REMOVE; }); return GLib.SOURCE_REMOVE; });
        console.log(`desk-widgets: enabled, state ${this._state ? 'ok' : 'missing'}`);
    }

    async _screenshot(path) {
        try {
            const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.NONE, null);
            await new Shell.Screenshot().screenshot(false, stream);
            stream.close(null);
            console.log(`desk-widgets: screenshot ${path}`);
        } catch (e) {
            console.error(`desk-widgets: screenshot failed: ${e.message}`);
        }
    }

    _monitors() {
        return Main.layoutManager.monitors.map((m, i) => ({ x: m.x, y: m.y, width: m.width, height: m.height, key: this._monKeys[i] }));
    }

    // Map layout indices to EDID-based keys (vendor, model, serial) via Mutter's DisplayConfig, then
    // lay out again. Settings are keyed by these so re-plugged monitors keep their widgets.
    _refreshMonitorKeys() {
        this._monCancel?.cancel();
        const cancel = this._monCancel = new Gio.Cancellable();
        Gio.DBus.session.call('org.gnome.Mutter.DisplayConfig', '/org/gnome/Mutter/DisplayConfig', 'org.gnome.Mutter.DisplayConfig',
            'GetCurrentState', null, null, Gio.DBusCallFlags.NONE, -1, cancel, (conn, res) => {
                if (this._monCancel === cancel) this._monCancel = null;
                const keys = [], names = [];
                try {
                    const [, monitors] = conn.call_finish(res).deep_unpack();
                    const mm = global.backend.get_monitor_manager();
                    for (const [[connector, vendor, product, serial], , props] of monitors) {
                        const i = mm.get_monitor_for_connector(connector);
                        if (i < 0) continue;
                        keys[i] = monitorKey({ connector, vendor, product, serial });
                        const dn = props && props['display-name'];
                        names[i] = dn ? dn.deep_unpack() : product;
                    }
                } catch (e) {
                    if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) return;
                    console.warn(`desk-widgets: monitor ids unavailable: ${e.message}`); // fall back to indices
                }
                this._monKeys = keys;
                this._monNames = names;
                this._migrateIndexKeys();
                this._layoutWidgets();
            });
    }

    // Settings written before monitor keys used indices: move them to the keys of the monitors
    // that currently have those indices (once; a misplaced widget is then fixed by moving it).
    _migrateIndexKeys() {
        const keys = this._monKeys;
        if (!keys.length) return;
        const s = readSettings();
        const needs = Object.values(KINDS).some(K => {
            const ws = s[K.key] || {};
            return Number.isInteger(ws.monitors) || Object.keys(ws.pos || {}).some(k => /^\d+$/.test(k));
        });
        if (!needs) return;
        updateSettings(st => {
            Object.values(KINDS).forEach(K => {
                const ws = st[K.key];
                if (!ws) return;
                if (Number.isInteger(ws.monitors) && keys[ws.monitors]) ws.monitors = keys[ws.monitors];
                for (const k of Object.keys(ws.pos || {})) {
                    if (!/^\d+$/.test(k)) continue;
                    const key = keys[Number(k)];
                    if (key && !ws.pos[key]) ws.pos[key] = ws.pos[k];
                    if (key) delete ws.pos[k];
                }
            });
        });
    }

    _posKey(mons, idx) { return mons[idx].key || String(idx); }

    _all() { return Object.values(this._widgets).flat(); }

    // (Re)create one widget per kind and target monitor and put each at its saved position.
    _layoutWidgets() {
        const mons = this._monitors();
        if (!mons.length) return;
        const settings = readSettings();
        const now = new Date();
        const v = view(this._state, now);
        for (const [kind, K] of Object.entries(KINDS)) {
            const ws = settings[K.key] || {};
            const list = this._widgets[kind];
            const monitors = ws.monitors ?? (settings.power || {}).monitors; // a new widget follows «Світло»
            // the station widget only appears once the service has station data (EcoFlow keys set up)
            const hidden = ws.visible === false || (kind === 'station' && ws.visible !== true && !this._station);
            const targets = hidden && !this._moving ? [] : targetMonitors(monitors, mons, Main.layoutManager.primaryIndex);
            while (list.length > targets.length) list.pop().destroy();
            while (list.length < targets.length) {
                const w = K.make();
                w.kind = kind;
                Main.layoutManager._backgroundGroup.add_child(w.actor);
                list.push(w);
            }
            list.forEach((w, i) => {
                w.monIndex = targets[i];
                w.setMoving(this._moving, (wd, x, y) => this._onDrop(wd, x, y), () => this.setMoving(false));
                w.setK(scaleOf(ws.scale));
                this._paint(w, v, now);
                const mon = mons[w.monIndex];
                const [sw, sh] = this._onScreen(w);
                const saved = posFor(ws.pos, mon.key, w.monIndex) || cornerPos(mon, sw, sh, K.corner);
                const p = resolvePos(saved, mon, sw, sh);
                w.moveTo(p.x, p.y);
            });
        }
    }

    // Size of the card on screen (after its scale).
    _onScreen(w) {
        return [Math.round(KINDS[w.kind].width * w.k), w.actor.height];
    }

    setScale(kind, k) {
        updateSettings(s => { const K = KINDS[kind]; s[K.key] = { ...(s[K.key] || {}), scale: k }; });
        this._layoutWidgets();
    }

    widgetScale(kind) { return scaleOf((readSettings()[KINDS[kind].key] || {}).scale); }

    _paint(w, v, now) {
        w.cardStyle = this._style;
        K_CUR = w.k;
        if (w.kind === 'clock') w.update(this._theme, now, this._zones);
        else if (w.kind === 'calendar') w.update(this._theme, now);
        else if (w.kind === 'firefox') w.update(this._theme, this._firefox);
        else if (w.kind === 'system') w.update(this._theme, this._sys.rings);
        else if (w.kind === 'terminal') w.update(this._theme);
        else if (w.kind === 'devices') w.update(this._theme, this._devices, now);
        else if (w.kind === 'station') w.update(this._theme, this._station, now);
        else w.update(v);
        w.fit();
    }

    _onDrop(w, x, y) {
        const mons = this._monitors();
        const K = KINDS[w.kind];
        const [sw, sh] = this._onScreen(w);
        const cx = x + sw / 2;
        const cy = y + sh / 2;
        updateSettings(s => {
            const ws = s[K.key] = s[K.key] || {};
            ws.pos = ws.pos || {};
            let idx = w.monIndex;
            // a single widget may move to another monitor; with 'all' each stays on its own
            const cur = ws.monitors ?? (s.power || {}).monitors ?? 'primary';
            if (cur !== 'all') {
                idx = monitorAt(mons, cx, cy);
                const onPrimary = idx === Main.layoutManager.primaryIndex;
                // keep 'primary' (follows a changed primary monitor) when dropped back on it
                if (!(onPrimary && cur === 'primary')) ws.monitors = mons[idx].key || idx;
            }
            const p = resolvePos(toRel(x, y, mons[idx]), mons[idx], sw, sh);
            ws.pos[this._posKey(mons, idx)] = toRel(p.x, p.y, mons[idx]);
        });
        this._layoutWidgets();
    }

    // The monitor choice in the menu applies to every widget.
    setMonitors(value) {
        updateSettings(s => { Object.values(KINDS).forEach(K => { s[K.key] = { ...(s[K.key] || {}), monitors: value }; }); });
        this._layoutWidgets();
    }

    setCorner(kind, corner) {
        const mons = this._monitors();
        const K = KINDS[kind];
        updateSettings(s => {
            const ws = s[K.key] = s[K.key] || {};
            ws.pos = ws.pos || {};
            this._widgets[kind].forEach(w => { const [sw, sh] = this._onScreen(w); ws.pos[this._posKey(mons, w.monIndex)] = cornerPos(mons[w.monIndex], sw, sh, corner); });
        });
        this._layoutWidgets();
    }

    _readClockSettings() {
        const ps = readSettings();
        const opts = { solid: ps.panelSolid !== false, clear: ps.panelClear === true };
        if ((opts.solid || opts.clear) && !this._panelSync) this._panelSync = new PanelSync(opts);
        else if (this._panelSync && !opts.solid && !opts.clear) { this._panelSync.destroy(); this._panelSync = null; }
        else if (this._panelSync) this._panelSync.setOpts(opts);
        const s = readSettings();
        this._theme = s.theme || 'navy';
        this._style = Object.prototype.hasOwnProperty.call(STYLES, s.style) ? s.style : 'blueprint';
        if (s.lang !== this._lang) {
            this._lang = s.lang;
            setLang(s.lang);
            if (this._widgets) this._rebuildWidgets(); // static labels were translated when built
        }
        const z = (s.clock || {}).zones;
        this._zones = Array.isArray(z) ? z : DEFAULT_ZONES;
    }

    setTheme(id) {
        updateSettings(s => { s.theme = id; }); // the service picks it up for the power widget too
        this._readClockSettings();
        this._tick();
    }

    // «Згорнути все» at the far right of the top bar (Multi Monitors Bar mirrors it to other panels).
    _syncShowDesktop() {
        const want = readSettings().showDesktop !== false;
        if (want && !this._desktopButton) {
            this._desktopButton = new ShowDesktopButton(tr('Згорнути всі вікна'));
            Main.panel.addToStatusArea(`${this.uuid}-desktop`, this._desktopButton, -1, 'right');
        } else if (!want && this._desktopButton) {
            this._desktopButton.destroy();
            this._desktopButton = null;
        }
    }

    setShowDesktop(on) {
        updateSettings(s => { s.showDesktop = on; });
        this._syncShowDesktop();
    }

    setPanelClear(on) {
        updateSettings(s => { s.panelClear = on; });
        this._readClockSettings();
    }

    setPanelSolid(on) {
        updateSettings(s => { s.panelSolid = on; });
        this._readClockSettings();
    }

    setStyle(id) {
        updateSettings(s => { s.style = id; });
        this._readClockSettings();
        this._tick();
        this._layoutWidgets(); // glass has no grid but the same size; re-clamp anyway
    }

    setLanguage(id) {
        updateSettings(s => { s.lang = id; }); // the service picks it up for notifications
        this._readClockSettings();
        this._tick();
    }

    // Drop and recreate every widget (labels built once, like titles, take the new language).
    _rebuildWidgets() {
        this._all().forEach(w => w.destroy());
        Object.keys(this._widgets).forEach(k => { this._widgets[k] = []; });
        this._layoutWidgets();
    }

    zones() { return this._zones; }
    toggleZone(id) {
        const on = !this._zones.includes(id);
        updateSettings(s => {
            const c = s.clock = s.clock || {};
            const cur = Array.isArray(c.zones) ? c.zones : DEFAULT_ZONES;
            c.zones = on ? [...cur, id] : cur.filter(x => x !== id);
        });
        this._readClockSettings();
        this._tick();
        this._layoutWidgets(); // height changed: re-clamp to the screen
    }

    movingNow() { return this._moving; }
    setMoving(on) {
        this._moving = on; // move mode shows hidden widgets too, so they can be placed
        this._showMoveBanner(on);
        this._layoutWidgets();
    }

    // One hint per monitor, outside the cards: a hint inside a card made it taller while moving,
    // and the card jumped when it shrank back after the move.
    _showMoveBanner(on) {
        (this._banners || []).forEach(b => b.destroy());
        this._banners = [];
        if (!on) return;
        Main.layoutManager.monitors.forEach(m => {
            const b = new St.Label({ text: tr('ТЯГНІТЬ МИШЕЮ · ПОДВІЙНИЙ КЛІК — ГОТОВО'), reactive: false,
                style: 'font-family: "Ubuntu Mono", monospace; font-size: 13px; font-weight: bold; color: #7FD3FF; background-color: rgba(11,31,58,0.85); border: 1px solid #7FD3FF; border-radius: 8px; padding: 6px 14px;' });
            Main.layoutManager.uiGroup.add_child(b);
            const [, w] = b.get_preferred_width(-1);
            b.set_position(Math.round(m.x + (m.width - w) / 2), m.y + Main.panel.height + 12);
            this._banners.push(b);
        });
    }

    firefoxProfiles() { return this._firefox; }
    monitorKeys() { return this._monKeys || []; }
    monitorNames() { return this._monNames || []; }

    _reload() {
        this._readClockSettings();
        this._firefox = readFirefox();
        this._devices = readDevices();
        this._station = readStation();
        const s = parseState(readText(STATE_FILE) || '');
        if (s) this._state = s; // keep last good state on a partial/bad read
    }

    _tick() {
        const now = new Date();
        if (now - this._reloadAt > 10000) { this._reloadAt = now.getTime(); this._reload(); } // fallback if monitor misses
        const v = view(this._state, now);
        if (this._widgets.system.length && now - this._sysAt >= 2000) { this._sysAt = now.getTime(); this._sys.sample(); }
        try {
            this._all().forEach(w => this._paint(w, v, now));
            this._indicator.update(v);
        } catch (e) {
            console.error(`desk-widgets: ${e.message}`);
        }
    }

    widgetVisible(kind) { return (readSettings()[KINDS[kind].key] || {}).visible !== false; }
    setWidgetVisible(kind, on) {
        updateSettings(s => { const K = KINDS[kind]; s[K.key] = { ...(s[K.key] || {}), visible: on }; });
        this._layoutWidgets();
    }

    disable() {
        if (this._panelSync) { this._panelSync.destroy(); this._panelSync = null; }
        this._showMoveBanner(false);
        if (this._timer) { GLib.source_remove(this._timer); this._timer = 0; }
        if (this._shotId) { GLib.source_remove(this._shotId); this._shotId = 0; }
        if (this._monitor) { this._monitor.cancel(); this._monitor = null; }
        if (this._monId) { Main.layoutManager.disconnect(this._monId); this._monId = 0; }
        this._monCancel?.cancel();
        this._monCancel = null;
        if (this._indicator) { this._indicator.destroy(); this._indicator = null; }
        if (this._widgetsButton) { this._widgetsButton.destroy(); this._widgetsButton = null; }
        if (this._desktopButton) { this._desktopButton.destroy(); this._desktopButton = null; }
        if (this._widgets) this._all().forEach(w => w.destroy());
        this._widgets = null;
        this._state = null;
    }
}
