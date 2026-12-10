// Rows for the «Пристрої» widget from devices.json (written by the service). No gi:// imports.

const ICONS = {
  keyboard: 'input-keyboard-symbolic',
  mouse: 'input-mouse-symbolic',
  touchpad: 'input-touchpad-symbolic',
  headset: 'audio-headset-symbolic',
  headphones: 'audio-headphones-symbolic',
  speakers: 'audio-speakers-symbolic',
  'gaming-input': 'input-gaming-symbolic',
  tablet: 'input-tablet-symbolic',
  phone: 'phone-symbolic',
};

function ago(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return `${min} хв тому`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} год тому` : `${Math.round(h / 24)} д тому`;
}

export function deviceRows(devices, nowMs) {
  return (devices || []).map(d => {
    const has = Number.isFinite(d.pct);
    let color = 'green';
    if (!d.connected) color = 'dim';
    else if (d.charging) color = 'cyan';
    else if (has && d.pct <= 10) color = 'red';
    else if (has && d.pct <= 20) color = 'amber';
    return {
      name: d.name,
      icon: ICONS[d.kind] || 'battery-symbolic',
      value: has ? `${d.pct}%` : '—',
      frac: has ? d.pct / 100 : 0,
      color,
      sub: !d.connected ? `відключено · ${ago(nowMs - d.seenAt)}` : d.charging ? 'заряджається' : '',
    };
  });
}
