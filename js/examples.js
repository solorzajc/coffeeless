// Example presets added on first run (when there is nothing saved yet), so a new user sees
// something real instead of an empty screen. Same shape as a shared/imported preset, without ids.

const text = (extra) => ({
  rotate: 0, opacity: 1, visible: true, locked: false, prefix: '', suffix: '',
  weight: 400, color: '#ffffff', letterSpacing: 0,
  strokeColor: '#000000', strokeWidth: 0, shadow: 0, shadowColor: '#000000',
  ...extra,
});

const shape = (extra) => ({
  type: 'shape', name: 'Shape', rotate: 0, opacity: 1, visible: true, locked: false,
  shape: 'rect', radius: 8, fill: '#000000', fillOpacity: 1, borderColor: '#ffffff', borderWidth: 0, thickness: 3, cap: 'round',
  ...extra,
});
const background = (color, url = '') => ({
  source: url ? 'url' : 'none', color, url,
  mediaId: null, mediaName: '', fit: 'cover', scale: 1, rotate: 0, offsetX: 0, offsetY: 0, opacity: 1,
});
// Our own drawings live in assets/; the address is relative, so it works wherever the app is served from.
const plant = (n, name, bg, color) => ({
  name, schema: 2, size: 240,
  bg: background(bg, `assets/plant-${n}.svg`),
  layers: [text({ type: 'clock', name: 'Time', x: 120, y: 38, clock: 'time', format: 'HHmm', font: 'Fredoka', size: 40, weight: 600, color })],
});

// Names of the presets that rotate on first run, in order (a demo of Routines).
export const DEMO_ROTATION = ['Sprout', 'Bud', 'Bloom'];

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
  plant(1, 'Sprout', '#d4f0e4', '#2f7d5b'),
  plant(2, 'Bud', '#8fd0ee', '#ffffff'),
  plant(3, 'Bloom', '#ffcfa8', '#b3432f'),
  {
    name: 'Night', schema: 2, size: 240,
    bg: background('#05060f', 'assets/night.svg'),
    layers: [text({ type: 'clock', name: 'Time', x: 120, y: 152, clock: 'time', format: 'HHmm', font: 'Inter', size: 46, weight: 300, color: '#7d88b8' })],
  },
  {
    name: 'Hot', schema: 2, size: 240,
    bg: background('#3a0a0c', 'assets/flames.svg'),
    layers: [
      shape({ name: 'Ring', shape: 'ellipse', x: 120, y: 120, w: 224, h: 224, fill: '#3a0a0c', fillOpacity: 0, borderColor: '#ff5a4f', borderWidth: 6 }),
      text({ type: 'text', name: 'Label', x: 120, y: 56, text: 'CPU', font: 'Inter', size: 24, weight: 600, color: '#ffb3ad' }),
      text({ type: 'sensor', name: 'CPU', x: 120, y: 110, metric: 'cpu_temp', format: 'd0u', unit: 'C', font: 'Inter', size: 74, weight: 700, shadow: 10, shadowColor: '#3a0a0c' }),
    ],
  },
  {
    name: 'Gaming', schema: 2, size: 240,
    bg: background('#150b30', 'assets/pixels.svg'),
    layers: [
      text({ type: 'text', name: 'Label', x: 120, y: 54, text: 'GPU', font: 'Jersey 10', size: 28, color: '#b79bff' }),
      text({ type: 'sensor', name: 'GPU temp', x: 120, y: 98, metric: 'gpu_temp', format: 'd0u', unit: 'C', font: 'Jersey 10', size: 80 }),
      text({ type: 'sensor', name: 'GPU load', x: 120, y: 145, metric: 'gpu_load', format: 'pct0', font: 'Jersey 10', size: 48, color: '#3fe0b0' }),
      text({ type: 'sensor', name: 'GPU clock', x: 120, y: 178, metric: 'gpu_freq', format: 'mhzu', font: 'Jersey 10', size: 26, color: '#d3c2ff' }),
    ],
  },
];
