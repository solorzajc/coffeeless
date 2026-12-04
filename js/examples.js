// Example presets added on first run (when there is nothing saved yet), so a new user sees
// something real instead of an empty screen. Same shape as a shared/imported preset, without ids.

const text = (extra) => ({
  rotate: 0, opacity: 1, visible: true, locked: false, prefix: '', suffix: '',
  weight: 400, color: '#ffffff', letterSpacing: 0,
  strokeColor: '#000000', strokeWidth: 0, shadow: 0, shadowColor: '#000000',
  ...extra,
});

export const EXAMPLES = [
  {
    name: 'Example',
    schema: 2,
    size: 240,
    bg: {
      source: 'url', color: '#000000',
      url: 'https://cdn.pixabay.com/animation/2023/03/02/15/49/15-49-31-467_512.gif',
      mediaId: null, mediaName: '', fit: 'cover', scale: 1, rotate: 0, offsetX: 0, offsetY: 0, opacity: 1,
    },
    layers: [
      text({ type: 'sensor', name: 'CPU', x: 200.39, y: 208, metric: 'cpu_temp', format: 'd0u', unit: 'C', font: 'Qahiri', size: 58 }),
      text({ type: 'sensor', name: 'GPU', x: 45, y: 208, metric: 'gpu_power', format: 'wu', unit: 'C', font: 'Qahiri', size: 58 }),
      text({ type: 'clock', name: 'Time', x: 121.5, y: 42, clock: 'time', format: 'hmma', font: 'Press Start 2P', size: 26, weight: 700, color: '#0137a2' }),
      text({ type: 'clock', name: 'Date', x: 118.5, y: 71, clock: 'date', format: 'wdaymond', font: 'Sixtyfour', size: 21, color: '#058aff', letterSpacing: -3, shadow: 1 }),
      text({
        type: 'text', name: 'Alert', x: 116.5, y: 129, text: 'alert!', font: 'Bangers', size: 68.47, color: '#f04800',
        // Watches CPU temperature; the first matching rule wins, so the highest threshold goes first.
        alerts: [
          { op: 'above', a: 90, b: 100, color: '#e5484d', blink: true },
          { op: 'above', a: 80, b: 90, color: '#e5484d', blink: false },
          { op: 'above', a: 70, b: 80, color: '#e5484d', blink: true },
        ],
        alertOnly: true,
      }),
    ],
  },
  {
    name: 'Example 2',
    schema: 2,
    size: 240,
    bg: {
      source: 'url', color: '#000000',
      url: 'https://giffiles.alphacoders.com/220/220240.gif',
      mediaId: null, mediaName: '', fit: 'cover', scale: 1, rotate: 0, offsetX: 0, offsetY: 0, opacity: 1,
    },
    layers: [
      text({ type: 'sensor', name: 'CPU', x: 120, y: 116, metric: 'cpu_temp', format: 'd0u', unit: 'C', font: 'Iceberg', size: 58, shadow: 11 }),
      text({ type: 'clock', name: 'Time', x: 120, y: 38, clock: 'time', format: 'hmma', font: 'Libre Barcode 39 Text', size: 44, weight: 700, color: '#00ffaa', letterSpacing: 4, shadow: 6 }),
      text({ type: 'clock', name: 'Weekday', x: 117.6, y: 211, clock: 'date', format: 'wday', font: 'Bungee Outline', size: 26, color: '#000000', strokeColor: '#e1ff00', strokeWidth: 1.5, shadow: 40 }),
      text({ type: 'clock', name: 'Date', x: 119.42, y: 181, clock: 'date', format: 'mond', font: 'Bungee Outline', size: 39, strokeColor: '#f8c2ff', strokeWidth: 1.5, shadow: 40 }),
      text({
        type: 'text', name: 'Alert', x: 116.5, y: 129, text: 'alert!', font: 'Bangers', size: 68.47, color: '#f04800',
        alerts: [
          { op: 'above', a: 90, b: 100, color: '#e5484d', blink: true },
          { op: 'above', a: 80, b: 90, color: '#e5484d', blink: false },
          { op: 'above', a: 70, b: 80, color: '#e5484d', blink: true },
        ],
        alertOnly: true,
      }),
    ],
  },
];
