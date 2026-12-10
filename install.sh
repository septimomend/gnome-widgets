#!/usr/bin/env bash
# Віджети робочого столу для GNOME (світло LOE, годинник, календар, Firefox) — встановлення / видалення.
#   ./install.sh            копіює розширення, ставить і запускає сервіс
#   ./install.sh --dev      розширення як symlink на цю теку (для розробки)
#   ./install.sh --uninstall
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="desk-widgets@septimomend"
SERVICE="desk-widgets.service"
EXT_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions"
EXT_DST="$EXT_DIR/$UUID"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT="$UNIT_DIR/$SERVICE"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/desk-widgets"
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/desk-widgets"

# Before 2026-12-09 this project was "svitlo-loe" (extension svitlo-loe@ivan, svitlo-loe.service).
OLD_UUID="svitlo-loe@ivan"
OLD_SERVICE="svitlo-loe.service"
OLD_CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/svitlo-loe"
OLD_STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/svitlo-loe"
# Until 2026-12-10 the extension UUID was desk-widgets@ivan.
PREV_UUID="desk-widgets@ivan"

enable_ext() {
  # A new extension is unknown to the running Wayland shell, so gnome-extensions enable
  # fails until re-login; write the gsettings key directly instead.
  local uuid="$1" cur
  cur="$(gsettings get org.gnome.shell enabled-extensions)"
  if [[ "$cur" != *"'$uuid'"* ]]; then
    if [[ "$cur" == "@as []" || "$cur" == "[]" ]]; then cur="['$uuid']"; else cur="${cur%]}, '$uuid']"; fi
    gsettings set org.gnome.shell enabled-extensions "$cur"
  fi
  gnome-extensions enable "$uuid" 2>/dev/null || true
}

disable_ext() {
  local uuid="$1" cur
  gnome-extensions disable "$uuid" 2>/dev/null || true
  cur="$(gsettings get org.gnome.shell enabled-extensions)"
  cur="${cur//, \'$uuid\'/}"; cur="${cur//\'$uuid\', /}"; cur="${cur//\'$uuid\'/}"
  gsettings set org.gnome.shell enabled-extensions "$cur"
}

remove_install() { # <uuid> <service>
  systemctl --user disable --now "$2" 2>/dev/null || true
  rm -f "$UNIT_DIR/$2"
  disable_ext "$1"
  rm -rf "${EXT_DIR:?}/$1"
}

# One-time move from svitlo-loe: copy settings (key "widget" -> "power") and state; the old
# folders are left in place as a backup.
migrate_old() {
  if [[ -e "$EXT_DIR/$PREV_UUID" || -L "$EXT_DIR/$PREV_UUID" ]]; then
    echo "Прибираю розширення зі старою назвою ($PREV_UUID)…"
    disable_ext "$PREV_UUID"
    rm -rf "${EXT_DIR:?}/$PREV_UUID" # a symlink (--dev) is removed, not followed
  fi
  if [[ -f "$UNIT_DIR/$OLD_SERVICE" || -e "$EXT_DIR/$OLD_UUID" ]]; then
    echo "Прибираю стару версію (svitlo-loe)…"
    remove_install "$OLD_UUID" "$OLD_SERVICE"
  fi
  if [[ -f "$OLD_CONFIG_DIR/settings.json" && ! -f "$CONFIG_DIR/settings.json" ]]; then
    mkdir -p "$CONFIG_DIR"
    "$NODE" -e '
      const fs = require("fs");
      const s = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      if (s.widget && !s.power) { s.power = s.widget; delete s.widget; }
      fs.writeFileSync(process.argv[2], JSON.stringify(s, null, 2));
    ' "$OLD_CONFIG_DIR/settings.json" "$CONFIG_DIR/settings.json"
    echo "Налаштування перенесено з $OLD_CONFIG_DIR"
  fi
  if [[ -d "$OLD_STATE_DIR" && ! -d "$STATE_DIR" ]]; then
    mkdir -p "$STATE_DIR"
    cp -a "$OLD_STATE_DIR"/. "$STATE_DIR"/
    echo "Журнал і кеш перенесено з $OLD_STATE_DIR"
  fi
}

if [[ "${1:-}" == "--uninstall" ]]; then
  remove_install "$UUID" "$SERVICE"
  systemctl --user daemon-reload
  echo "Видалено. Налаштування і журнал лишились у $CONFIG_DIR та $STATE_DIR."
  exit 0
fi

NODE="$(command -v node || true)"
[[ -n "$NODE" ]] || { echo "Потрібен Node.js 22.5+ (node не знайдено)" >&2; exit 1; }
"$NODE" -e 'require("node:sqlite")' 2>/dev/null || { echo "Потрібен Node.js 22.5+ (node:sqlite), знайдено $("$NODE" --version)" >&2; exit 1; }
command -v notify-send >/dev/null || echo "Увага: немає notify-send (sudo apt install libnotify-bin) — сповіщень не буде." >&2

migrate_old

mkdir -p "$EXT_DIR"
rm -rf "$EXT_DST"
if [[ "${1:-}" == "--dev" ]]; then
  ln -s "$REPO/extension/$UUID" "$EXT_DST"
else
  cp -r "$REPO/extension/$UUID" "$EXT_DST"
fi

mkdir -p "$UNIT_DIR"
sed -e "s#@NODE@#$NODE#" -e "s#@REPO@#$REPO#" "$REPO/service/$SERVICE" > "$UNIT"
systemctl --user daemon-reload
systemctl --user enable "$SERVICE" >/dev/null
systemctl --user restart "$SERVICE"
enable_ext "$UUID"

echo "Сервіс: $(systemctl --user is-active "$SERVICE")"
echo "Розширення встановлено в $EXT_DST"
echo "Вийдіть із сесії та увійдіть знову (Wayland не перезапускає оболонку на льоту)."
echo "Налаштування віджетів — кнопка «Віджети» у верхній панелі; світло — кнопка ⚡."
