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
        super._init(0.0, title, true);
        // No menu at all (not even the dummy one): Multi Monitors Bar then forwards a click on its
        // copy of this button to us; with a menu present its copy first "opens" that empty menu.
        this.menu.destroy();
        this.menu = null;
        this.add_child(new St.Icon({ icon_name: 'user-desktop-symbolic', style_class: 'system-status-icon' }));
        this._hidden = []; // window ids we minimized last time
        // Act on press, like other panel buttons. Multi Monitors Bar forwards clicks on its copy of
        // this button by emitting synthetic press/release events at us; a stray one could arrive for
        // a click somewhere else, so only clicks that land on this button or a copy of it count.
        this.connect('button-press-event', (_a, ev) => {
            if (ev.get_button() !== Clutter.BUTTON_PRIMARY || !this._isOnUs(ev)) return Clutter.EVENT_PROPAGATE;
            this.toggle();
            return Clutter.EVENT_STOP;
        });
        this.connect('touch-event', (_a, ev) => {
            if (ev.type() === Clutter.EventType.TOUCH_BEGIN && this._isOnUs(ev)) this.toggle();
            return Clutter.EVENT_STOP;
        });
    }

    _isOnUs(ev) {
        const [x, y] = ev.get_coords();
        for (let a = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y); a; a = a.get_parent())
            if (a === this || a._sourceIndicator === this) return true; // ours, or a Multi Monitors Bar copy
        return false;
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
