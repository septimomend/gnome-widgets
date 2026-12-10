import test from 'node:test';
import assert from 'node:assert/strict';
import { TERMINALS, pickTerminal } from '../extension/desk-widgets@septimomend/launcher.js';

test('terminal: GNOME Terminal first, then other known ones, null when none', () => {
  assert.equal(TERMINALS[0], 'org.gnome.Terminal.desktop');
  assert.equal(pickTerminal(id => id === 'org.gnome.Terminal.desktop' || id === 'kitty.desktop'), 'org.gnome.Terminal.desktop');
  assert.equal(pickTerminal(id => id === 'org.gnome.Ptyxis.desktop'), 'org.gnome.Ptyxis.desktop');
  assert.equal(pickTerminal(() => false), null);
});
