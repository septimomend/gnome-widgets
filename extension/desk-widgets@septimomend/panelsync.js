// Top-bar background: opaque grey while a maximized window sits under the bar (opts.solid), and
// transparent (opts.clear) or the bar's own style otherwise.
// Covers GNOME's own panel and the extra panels of the Multi Monitors Bar extension.
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { panelStyle } from './layout.js';

// Multi Monitors Bar panels: St.Widget with style class 'multimonitor-panel' and a monitorIndex.
function extraPanels() {
    const out = [];
    const walk = (a, depth) => {
        for (const c of a.get_children()) {
            if (c.has_style_class_name && c.has_style_class_name('multimonitor-panel')) out.push(c);
            else if (depth < 3) walk(c, depth + 1);
        }
    };
    walk(Main.layoutManager.uiGroup, 0);
    return out;
}

// Monitors that have a maximized (fully or vertically, e.g. tiled half) window on the active workspace.
function maximizedMonitors() {
    const ws = global.workspace_manager.get_active_workspace();
    const mons = new Map(); // monitor -> title of a window that makes its bar opaque (for the log)
    for (const a of global.get_window_actors()) {
        const w = a.meta_window;
        if (!w || w.minimized || !w.showing_on_its_workspace() || !w.located_on_workspace(ws)) continue;
        if (w.get_window_type() !== Meta.WindowType.NORMAL) continue;
        if (w.get_maximized() & Meta.MaximizeFlags.VERTICAL) mons.set(w.get_monitor(), `${w.get_wm_class()} «${w.get_title()}»`);
    }
    return mons;
}

export class PanelSync {
    constructor(opts) {
        this._opts = opts; // { solid: bool, clear: bool }
        this._ids = [];
        this._idle = 0;
        this._touched = new Map(); // panel actor -> { base, ours }
        const q = () => this.queue();
        this._ids.push([global.display, global.display.connect('restacked', q)]);
        for (const s of ['size-changed', 'minimize', 'unminimize', 'map', 'destroy', 'switch-workspace'])
            this._ids.push([global.window_manager, global.window_manager.connect(s, q)]);
        this._ids.push([Main.layoutManager, Main.layoutManager.connect('monitors-changed', q)]);
        // Other extensions may restyle a bar without any event we see (Multi Monitors Bar left the main
        // bar unstyled after a login), so check again every few seconds; a no-op when nothing changed.
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 5, () => { this.sync(); return GLib.SOURCE_CONTINUE; });
        this.queue();
    }

    setOpts(opts) {
        this._opts = opts;
        this.queue();
    }

    queue() {
        if (this._idle) return;
        this._idle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => { this._idle = 0; this.sync(); return GLib.SOURCE_REMOVE; });
    }

    sync() {
        const maxed = maximizedMonitors();
        const panels = [[Main.panel, Main.layoutManager.primaryIndex], ...extraPanels().map(p => [p, p.monitorIndex])];
        for (const [p, mon] of panels) this._apply(p, this._opts.solid && maxed.has(mon) ? 'solid' : this._opts.clear ? 'clear' : 'base');
        // one line per change, so a bar that looks wrong can be explained from the journal
        const sig = panels.map(([p, mon]) => `mon ${mon}: ${maxed.get(mon) || '—'} style=${p.get_style()}`).join(' | ');
        if (sig !== this._lastLog) { this._lastLog = sig; console.log(`desk-widgets panels: ${sig}`); }
    }

    _apply(p, mode) {
        let t = this._touched.get(p);
        const cur = p.get_style();
        // someone else (Multi Monitors Bar on a settings change) restyled it: that is the new base
        if (!t) p.connect('destroy', () => this._touched.delete(p));
        if (!t || cur !== t.ours) {
            t = { base: cur, ours: cur };
            this._touched.set(p, t);
        }
        const want = panelStyle(t.base, mode);
        if (want !== cur) { p.set_style(want); t.ours = want; }
    }

    destroy() {
        if (this._idle) { GLib.source_remove(this._idle); this._idle = 0; }
        if (this._timer) { GLib.source_remove(this._timer); this._timer = 0; }
        this._ids.forEach(([o, id]) => o.disconnect(id));
        this._ids = [];
        for (const [p, t] of this._touched) if (p.get_style() === t.ours) p.set_style(t.base);
        this._touched.clear();
    }
}
