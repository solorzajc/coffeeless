// Available metrics and display formats.
// CAM reports: temperatures in °C, load 0..1, frequency in MHz, power in W, RAM in MiB.

const first = (arr) => (Array.isArray(arr) && arr.length ? arr[0] : undefined);

export const METRICS = [
  { id: 'cpu_temp', label: 'CPU temp', group: 'CPU', kind: 'temp', get: (d) => first(d.cpus)?.temperature },
  { id: 'cpu_load', label: 'CPU load', group: 'CPU', kind: 'percent', get: (d) => ratio(first(d.cpus)?.load) },
  { id: 'cpu_freq', label: 'CPU clock', group: 'CPU', kind: 'freq', get: (d) => first(d.cpus)?.frequency },
  { id: 'cpu_power', label: 'CPU power', group: 'CPU', kind: 'power', get: (d) => first(d.cpus)?.power },
  { id: 'gpu_temp', label: 'GPU temp', group: 'GPU', kind: 'temp', get: (d) => first(d.gpus)?.temperature },
  { id: 'gpu_load', label: 'GPU load', group: 'GPU', kind: 'percent', get: (d) => ratio(first(d.gpus)?.load) },
  { id: 'gpu_freq', label: 'GPU clock', group: 'GPU', kind: 'freq', get: (d) => first(d.gpus)?.frequency },
  { id: 'gpu_power', label: 'GPU power', group: 'GPU', kind: 'power', get: (d) => first(d.gpus)?.power },
  { id: 'liquid_temp', label: 'Liquid temp', group: 'Kraken', kind: 'temp', get: (d) => d.kraken?.liquidTemperature },
  { id: 'ram_used', label: 'Memory used', group: 'RAM', kind: 'ram', get: (d) => ram(d) },
  { id: 'ram_free', label: 'Memory free', group: 'RAM', kind: 'ram', get: (d) => ramFree(d) },
  { id: 'ram_total', label: 'Memory total', group: 'RAM', kind: 'ramsize', get: (d) => d.ram?.totalSize },
];

// "Clock" layer: local time or date, using the FORMATS.time / FORMATS.date formats.
export const CLOCKS = [
  { id: 'time', label: 'Time' },
  { id: 'date', label: 'Date' },
];
export const clockById = (id) => CLOCKS.find((c) => c.id === id) || CLOCKS[0];

function ratio(v) {
  return typeof v === 'number' ? v * 100 : undefined;
}
function ram(d) {
  const used = d.ram?.inUse, total = d.ram?.totalSize;
  if (typeof used !== 'number') return undefined;
  return { mb: used, pct: total ? (used / total) * 100 : undefined };
}
function ramFree(d) {
  const used = d.ram?.inUse, total = d.ram?.totalSize;
  if (typeof used !== 'number' || typeof total !== 'number') return undefined;
  return { mb: total - used, pct: ((total - used) / total) * 100 };
}

export const metricById = (id) => METRICS.find((m) => m.id === id) || METRICS[0];

const fx = (v, d) => v.toFixed(d);
const gb = (mb) => mb / 1024;

// Each format: id, example label and a function (value, options) -> text.
export const FORMATS = {
  temp: [
    { id: 'd0u', ex: '50°C', f: (v, o) => `${fx(t(v, o), 0)}°${o.unit}` },
    { id: 'd1u', ex: '50.0°C', f: (v, o) => `${fx(t(v, o), 1)}°${o.unit}` },
    { id: 'd0deg', ex: '50°', f: (v, o) => `${fx(t(v, o), 0)}°` },
    { id: 'd1deg', ex: '50.0°', f: (v, o) => `${fx(t(v, o), 1)}°` },
    { id: 'd0', ex: '50', f: (v, o) => fx(t(v, o), 0) },
    { id: 'd1', ex: '50.0', f: (v, o) => fx(t(v, o), 1) },
  ],
  percent: pctFormats((v) => v),
  ram: [
    { id: 'pct0', ex: '37%', f: (v) => pct(v.pct, 0, true) },
    { id: 'pct1', ex: '37.0%', f: (v) => pct(v.pct, 1, true) },
    { id: 'pfx0', ex: '%37', f: (v) => '%' + pct(v.pct, 0) },
    { id: 'pfx1', ex: '%37.0', f: (v) => '%' + pct(v.pct, 1) },
    { id: 'num0', ex: '37', f: (v) => pct(v.pct, 0) },
    { id: 'num1', ex: '37.0', f: (v) => pct(v.pct, 1) },
    { id: 'mb', ex: '13846', f: (v) => fx(v.mb, 0) },
    { id: 'mbu', ex: '13846 MB', f: (v) => `${fx(v.mb, 0)} MB` },
    { id: 'gb0', ex: '13 GB', f: (v) => `${fx(gb(v.mb), 0)} GB` },
    { id: 'gb1', ex: '13.5 GB', f: (v) => `${fx(gb(v.mb), 1)} GB` },
    { id: 'gb1n', ex: '13.5', f: (v) => fx(gb(v.mb), 1) },
  ],
  ramsize: [
    { id: 'gb0', ex: '16 GB', f: (v) => `${fx(gb(v), 0)} GB` },
    { id: 'gb1', ex: '15.9 GB', f: (v) => `${fx(gb(v), 1)} GB` },
    { id: 'mbu', ex: '16384 MB', f: (v) => `${fx(v, 0)} MB` },
    { id: 'mb', ex: '16384', f: (v) => fx(v, 0) },
  ],
  freq: [
    { id: 'mhzu', ex: '4650 MHz', f: (v) => `${fx(v, 0)} MHz` },
    { id: 'mhz', ex: '4650', f: (v) => fx(v, 0) },
    { id: 'ghz2', ex: '4.65 GHz', f: (v) => `${fx(v / 1000, 2)} GHz` },
    { id: 'ghz1', ex: '4.7 GHz', f: (v) => `${fx(v / 1000, 1)} GHz` },
    { id: 'ghz1n', ex: '4.7', f: (v) => fx(v / 1000, 1) },
  ],
  power: [
    { id: 'wu', ex: '120 W', f: (v) => `${fx(v, 0)} W` },
    { id: 'wu0', ex: '120W', f: (v) => `${fx(v, 0)}W` },
    { id: 'w', ex: '120', f: (v) => fx(v, 0) },
  ],
  time: [
    { id: 'HHmm', ex: '17:05', f: (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}` },
    { id: 'HHmmss', ex: '17:05:09', f: (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}` },
    { id: 'hmma', ex: '5:05 PM', f: (d) => `${d.getHours() % 12 || 12}:${p2(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}` },
    { id: 'hmm', ex: '5:05', f: (d) => `${d.getHours() % 12 || 12}:${p2(d.getMinutes())}` },
  ],
  date: [
    { id: 'ddmm', ex: '19/11', f: (d) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}` },
    { id: 'ddmmyyyy', ex: '19/11/2026', f: (d) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}` },
    { id: 'mmdd', ex: '11/19', f: (d) => `${p2(d.getMonth() + 1)}/${p2(d.getDate())}` },
    { id: 'mmddyyyy', ex: '11/19/2026', f: (d) => `${p2(d.getMonth() + 1)}/${p2(d.getDate())}/${d.getFullYear()}` },
    { id: 'dmon', ex: '19 Nov', f: (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}` },
    { id: 'mond', ex: 'Nov 19', f: (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}` },
    { id: 'wday', ex: 'Thursday', f: (d) => WEEKDAYS[d.getDay()] },
    { id: 'wdaydmon', ex: 'Thu 19 Nov', f: (d) => `${WEEKDAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()]}` },
    { id: 'wdaymond', ex: 'Thu, Nov 19', f: (d) => `${WEEKDAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()]} ${d.getDate()}` },
  ],
};

// Fixed English names (not toLocaleDateString): the result must not depend on the OS language CAM runs under.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function pctFormats(map) {
  return [
    { id: 'pct0', ex: '37%', f: (v) => pct(map(v), 0, true) },
    { id: 'pct1', ex: '37.0%', f: (v) => pct(map(v), 1, true) },
    { id: 'pfx0', ex: '%37', f: (v) => '%' + pct(map(v), 0) },
    { id: 'pfx1', ex: '%37.0', f: (v) => '%' + pct(map(v), 1) },
    { id: 'num0', ex: '37', f: (v) => pct(map(v), 0) },
    { id: 'num1', ex: '37.0', f: (v) => pct(map(v), 1) },
  ];
}
function pct(v, d, sign) {
  if (typeof v !== 'number') return '--';
  return fx(v, d) + (sign ? '%' : '');
}
function t(v, o) {
  return o.unit === 'F' ? (v * 9) / 5 + 32 : v;
}
function p2(n) {
  return String(n).padStart(2, '0');
}

export function formatsFor(kind) {
  return FORMATS[kind] || [];
}

// ---------- alerts ----------
// Alerts compare a metric in its natural unit: °C, %, MHz, W (RAM: percent; total RAM: MB).
const ALERT_UNITS = { temp: '°C', percent: '%', ram: '%', freq: 'MHz', power: 'W', ramsize: 'MB' };
const ALERT_RANGES = { temp: [20, 110], percent: [0, 100], ram: [0, 100], freq: [0, 6000], power: [0, 400], ramsize: [0, 65536] };
export const alertUnit = (metricId) => ALERT_UNITS[metricById(metricId).kind] || '';
export const alertRange = (metricId) => ALERT_RANGES[metricById(metricId).kind] || [0, 100];
// Keeps a typed limit within what makes sense: percentages 0–100, the rest just not negative.
export const clampAlert = (metricId, v) => Math.min(alertUnit(metricId) === '%' ? 100 : Infinity, Math.max(0, v));
// The metric an alert watches: a sensor watches itself unless told otherwise; other layers default to CPU temp.
export const alertMetricOf = (layer) => layer.alertMetric || (layer.type === 'sensor' ? layer.metric : 'cpu_temp');

export function alertValue(metricId, data) {
  const m = metricById(metricId);
  let v;
  try {
    v = m.get(data || {});
  } catch {
    return null;
  }
  if (v && typeof v === 'object') v = v.pct;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

// Copy of `data` with one metric forced to `v` (in its alert unit), so a preview can show "what if" values.
const SETTERS = {
  cpu_temp: (d, v) => (cpu(d).temperature = v),
  cpu_load: (d, v) => (cpu(d).load = v / 100),
  cpu_freq: (d, v) => (cpu(d).frequency = v),
  cpu_power: (d, v) => (cpu(d).power = v),
  gpu_temp: (d, v) => (gpu(d).temperature = v),
  gpu_load: (d, v) => (gpu(d).load = v / 100),
  gpu_freq: (d, v) => (gpu(d).frequency = v),
  gpu_power: (d, v) => (gpu(d).power = v),
  liquid_temp: (d, v) => ((d.kraken ||= {}).liquidTemperature = v),
  ram_used: (d, v) => (ramOf(d).inUse = (v / 100) * ramOf(d).totalSize),
  ram_free: (d, v) => (ramOf(d).inUse = (1 - v / 100) * ramOf(d).totalSize),
  ram_total: (d, v) => (ramOf(d).totalSize = v),
};
const cpu = (d) => ((d.cpus ||= [{}])[0] ||= {});
const gpu = (d) => ((d.gpus ||= [{}])[0] ||= {});
const ramOf = (d) => ((d.ram ||= {}).totalSize ||= 16384, d.ram);
export function withMetric(data, metricId, v) {
  const d = JSON.parse(JSON.stringify(data || {}));
  SETTERS[metricId]?.(d, v);
  return d;
}

export function alertMatches(a, v) {
  if (a.op === 'below') return v < a.a;
  if (a.op === 'between') return v >= Math.min(a.a, a.b) && v <= Math.max(a.a, a.b);
  return v > a.a;
}

// First alert that matches, top to bottom (index), or -1.
export function activeAlertIndex(layer, data) {
  if (!layer.alerts?.length) return -1;
  const metric = alertMetricOf(layer);
  const v = alertValue(metric, data);
  if (v === null) return -1;
  return layer.alerts.findIndex((a) => alertMatches(a, v));
}

// Range [lo, hi] an alert covers; used to spot alerts that can never win.
function alertSpan(a) {
  if (a.op === 'below') return [-Infinity, a.a];
  if (a.op === 'between') return [Math.min(a.a, a.b), Math.max(a.a, a.b)];
  return [a.a, Infinity];
}
// For each alert: the index of an earlier alert that already covers its whole range (so it never wins), or -1.
export function shadowedAlerts(alerts) {
  return alerts.map((a, i) => {
    const [lo, hi] = alertSpan(a);
    for (let j = 0; j < i; j++) {
      const [l2, h2] = alertSpan(alerts[j]);
      if (l2 <= lo && h2 >= hi) return j;
    }
    return -1;
  });
}

export function formatMetric(layer, data) {
  const m = metricById(layer.metric);
  const list = formatsFor(m.kind);
  const fmt = list.find((f) => f.id === layer.format) || list[0];
  let v;
  try {
    v = m.get(data || {});
  } catch {
    v = undefined;
  }
  const empty = v === undefined || v === null || (typeof v === 'number' && Number.isNaN(v));
  const body = empty ? '--' : fmt.f(v, { unit: layer.unit || 'C' });
  return `${layer.prefix || ''}${body}${layer.suffix || ''}`;
}

export function formatClock(layer, now = new Date()) {
  const list = formatsFor(clockById(layer.clock).id);
  const fmt = list.find((f) => f.id === layer.format) || list[0];
  return `${layer.prefix || ''}${fmt.f(now)}${layer.suffix || ''}`;
}

// Demo data for when we are not running inside CAM.
export function demoData(tick = 0) {
  const w = (base, amp, speed) => base + Math.sin(tick / speed) * amp;
  return {
    cpus: [{ temperature: w(53, 6, 7), load: w(0.24, 0.12, 5) / 1, frequency: w(4400, 250, 4), power: w(68, 20, 6) }],
    gpus: [{ temperature: w(48, 5, 9), load: w(0.18, 0.1, 6), frequency: w(2100, 200, 5), power: w(95, 30, 8) }],
    ram: { totalSize: 16384, inUse: w(13846, 400, 10), modules: [] },
    kraken: { liquidTemperature: w(31.5, 1, 15) },
  };
}
