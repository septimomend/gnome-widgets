// Pure logic for the terminal launcher widget. No gi:// imports: tested in Node.

// Desktop-file ids in order of preference; the first one installed is launched.
export const TERMINALS = [
  'org.gnome.Terminal.desktop',
  'org.gnome.Ptyxis.desktop',
  'org.gnome.Console.desktop',
  'com.mitchellh.ghostty.desktop',
  'kitty.desktop',
  'Alacritty.desktop',
  'org.wezfurlong.wezterm.desktop',
  'com.gexperts.Tilix.desktop',
];

export function pickTerminal(installed) {
  return TERMINALS.find(id => installed(id)) || null;
}
