// Top-bar button that minimizes all windows of the active workspace and brings them back
// (a clickable Super+D / Ctrl+Super+D).
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import { showDesktopPlan } from './layout.js';

function workspaceWindows() {
    const ws = global.workspace_manager.get_active_workspace();
    return global.get_window_actors().map(a => a.meta_window).filter(w => w && w.located_on_workspace(ws));
}

const eligible = (w) => !w.skip_taskbar && [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG].includes(w.get_window_type());

export const ShowDesktopButton = GObject.registerClass(
class ShowDesktopButton extends PanelMenu.Button {
    _init(title) {
        super._init(0.0, title, true); // no menu: a plain click target
        this.add_child(new St.Icon({ icon_name: 'user-desktop-symbolic', style_class: 'system-status-icon' }));
        this._hidden = []; // window ids we minimized last time
        this.connect('button-release-event', (_a, ev) => {
            if (ev.get_button() !== Clutter.BUTTON_PRIMARY) return Clutter.EVENT_PROPAGATE;
            this.toggle();
            return Clutter.EVENT_STOP;
        });
        this.connect('touch-event', (_a, ev) => {
            if (ev.type() === Clutter.EventType.TOUCH_END) this.toggle();
            return Clutter.EVENT_STOP;
        });
    }

    toggle() {
        const wins = workspaceWindows();
        const byId = new Map(wins.map(w => [w.get_id(), w]));
        const plan = showDesktopPlan(wins.map(w => ({ id: w.get_id(), minimized: w.minimized, eligible: eligible(w) })), this._hidden);
        if (plan.minimize.length) {
            plan.minimize.forEach(id => byId.get(id).minimize());
            this._hidden = plan.minimize;
        } else {
            const t = global.get_current_time();
            plan.restore.forEach(id => byId.get(id).unminimize());
            const top = plan.restore.length && byId.get(plan.restore[plan.restore.length - 1]);
            if (top) top.activate(t);
            this._hidden = [];
        }
    }
});
