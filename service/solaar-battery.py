#!/usr/bin/env python3
"""Battery of devices behind Logitech Unifying/Bolt receivers, via Solaar's library.

`solaar show` prints the same data but can crash on a device setting before it reaches the
battery line (seen with Solaar 1.1.11 and an MX Keys S), so only the battery is read here.
Output uses the `solaar show` format that service/lib/devices.js parses:
  1: MX Keys S
     Kind         : keyboard
     Battery: 20%, discharging.
"""
import sys

sys.path.insert(0, '/usr/share/solaar/lib')
try:
    from solaar.cli import _receivers_and_devices
    from logitech_receiver import receiver as _receiver
except Exception:  # Solaar not installed
    sys.exit(0)


def level_text(level):
    if hasattr(level, 'name') or not isinstance(level, int):
        return str(level)  # named level: full / good / okay / low / critical
    return '%d%%' % level


for found in _receivers_and_devices():
    devices = list(found) if isinstance(found, _receiver.Receiver) else [found]
    for dev in devices:
        if dev is None:
            continue
        try:
            print('  %d: %s' % (dev.number, dev.name))
            print('     Kind         : %s' % dev.kind)
            battery = dev.battery() if dev.ping() else None
        except Exception:
            battery = None
        if battery and battery[0] is not None:
            print('     Battery: %s, %s.' % (level_text(battery[0]), battery[2]))
        else:
            print('     Battery: unknown (device is offline).')
        sys.stdout.flush()
