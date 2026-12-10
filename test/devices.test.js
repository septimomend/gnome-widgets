const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../service/lib/devices.js');

const UPOWER = `Device: /org/freedesktop/UPower/devices/battery_BAT0
  native-path:          BAT0
  vendor:               DELL
  power supply:         yes
  battery
    present:             yes
    percentage:          100%

Device: /org/freedesktop/UPower/devices/mouse_dev_D3_49_05_AD_79_EB
  native-path:          /org/bluez/hci0/dev_D3_49_05_AD_79_EB
  model:                MX Anywhere 3S
  serial:               D3:49:05:AD:79:EB
  power supply:         no
  updated:              Thu 10 Dec 2026 11:37:05 EET (1228 seconds ago)
  has history:          yes
  has statistics:       no
  mouse
    present:             yes
    rechargeable:        no
    state:               unknown
    warning-level:       none
    percentage:          55%
    icon-name:          'battery-missing-symbolic'

Device: /org/freedesktop/UPower/devices/headset_dev_44_73_D6_F9_9E_89
  native-path:          /org/bluez/hci0/dev_44_73_D6_F9_9E_89
  model:                Zone 300
  serial:               44:73:D6:F9:9E:89
  power supply:         no
  headset
    warning-level:       none
    state:               charging
    percentage:          100%
    icon-name:          'battery-missing-symbolic'
  History (charge):
    1796896575	0.000	unknown

Device: /org/freedesktop/UPower/devices/line_power_AC
  power supply:         yes
  line-power
    online:              yes

Device: /org/freedesktop/UPower/devices/DisplayDevice
  power supply:         yes
  battery
    percentage:          100%
`;

const SOLAAR = `solaar version 1.1.11

Logi Bolt Receiver
  Device path  : /dev/hidraw2
  USB id       : 046d:c548
  Serial       : 9A3B
    Firmware   : MPR05.01_B0009
  Has 1 paired device(s) out of a maximum of 6.

  1: MX Keys S
     Device path  : /dev/hidraw5
     WPID         : B378
     Codename     : MX Keys S
     Kind         : keyboard
     Protocol     : HID++ 4.5
     Serial number: 0A1B2C3D
        Firmware  : RBK 72.00.B0012
     Supports 32 HID++ 2.0 features:
         0: ROOT                   {0000}
        12: UNIFIED BATTERY        {1004}
     Battery: 70%, discharging.

  2: M720 Triathlon
     Device path  : None
     Kind         : mouse
     Protocol     : unknown (device is offline)
     Battery: unknown (device is offline).

MX Anywhere 3S
     Device path  : /dev/hidraw9
     Kind         : mouse
     Battery: 50% 3900mV , recharging, next level 20%.
`;

test('parseUpower keeps peripherals with a percentage, not the laptop battery or AC', () => {
  assert.deepEqual(D.parseUpower(UPOWER), [
    { key: 'mx anywhere 3s', name: 'MX Anywhere 3S', kind: 'mouse', pct: 55, charging: false },
    { key: 'zone 300', name: 'Zone 300', kind: 'headset', pct: 100, charging: true },
  ]);
  assert.deepEqual(D.parseUpower(''), []);
});

test('parseSolaar: receiver devices and direct ones, offline and named levels', () => {
  assert.deepEqual(D.parseSolaar(SOLAAR), [
    { key: 'mx keys s', name: 'MX Keys S', kind: 'keyboard', pct: 70, charging: false },
    { key: 'mx anywhere 3s', name: 'MX Anywhere 3S', kind: 'mouse', pct: 50, charging: true },
  ]);
  assert.deepEqual(D.parseSolaar('  1: K400\n     Kind         : keyboard\n     Battery: good, discharging.\n'),
    [{ key: 'k400', name: 'K400', kind: 'keyboard', pct: 50, charging: false }]);
  assert.deepEqual(D.parseSolaar('solaar: error: No supported device found.'), []);
});

test('mergeDevices: upower wins on the same name, missing devices stay as disconnected', () => {
  const t0 = Date.UTC(2026, 11, 10, 10, 0);
  let list = D.mergeDevices([], D.parseUpower(UPOWER), D.parseSolaar(SOLAAR), t0);
  assert.deepEqual(list.map(d => [d.name, d.pct, d.connected]), [
    ['MX Keys S', 70, true], ['MX Anywhere 3S', 55, true], ['Zone 300', 100, true],
  ]);
  // headset switched off, keyboard not re-read (solaar null = not polled this time)
  list = D.mergeDevices(list, D.parseUpower(UPOWER).slice(0, 1), null, t0 + 60e3);
  assert.deepEqual(list.map(d => [d.name, d.pct, d.connected, d.seenAt]), [
    ['MX Keys S', 70, true, t0], ['MX Anywhere 3S', 55, true, t0 + 60e3], ['Zone 300', 100, false, t0],
  ]);
  assert.equal(list[2].charging, false); // not charging when away
  // forgotten after 30 days
  list = D.mergeDevices(list, [], [], t0 + 31 * 864e5);
  assert.deepEqual(list, []);
});
