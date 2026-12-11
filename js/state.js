// Persistent state: presets in localStorage and uploaded files in IndexedDB.
// CAM's Kraken browser and configuration browser share the same storage.

import { EXAMPLES, DEMO_ROTATION } from './examples.js';

const KEY = 'coffeeless.state.v1';
export const BASE = 240; // logical design size (Kraken Plus: 240×240)
export const SCHEMA = 2; // preset schema version (see migratePreset)

export const BLACK = '__black'; // built-in black screen that Routines can show (not a preset)

export const uid = () => Math.random().toString(36).slice(2, 10);

export function newLayer(type, extra = {}) {
  const common = { id: uid(), type, name: '', x: BASE / 2, y: BASE / 2, rotate: 0, opacity: 1, visible: true, locked: false };
  if (type === 'sensor')
    return { ...common, metric: 'cpu_temp', format: 'd0u', unit: 'C', prefix: '', suffix: '', ...textStyle(), ...extra };
  if (type === 'clock') return { ...common, clock: 'time', format: 'HHmm', prefix: '', suffix: '', ...textStyle(), ...extra };
  if (type === 'text') return { ...common, text: 'Text', ...textStyle(), ...extra };
  if (type === 'shape') return { ...common, ...shapeDefaults(), ...extra };
  throw new Error('unknown layer type ' + type);
}

function shapeDefaults() {
  return {
    shape: 'rect', // 'rect' | 'ellipse' | 'line'
    w: 120, h: 40, radius: 8,
    fill: '#000000', fillOpacity: 0.6,
    borderColor: '#ffffff', borderWidth: 0,
    thickness: 3, cap: 'round', // line only (color is fill/fillOpacity, length is w)
  };
}

// Brings a preset from any older version up to the current schema. Idempotent.
// v1 → v2: time/date move from "sensor" to their own "clock" type; shapes get `shape` and the line fields.
export function migratePreset(p) {
  if (!p || (p.schema || 1) >= SCHEMA) return p;
  p.layers = (p.layers || []).map((l) => {
    if (l.type === 'sensor' && (l.metric === 'time' || l.metric === 'date')) {
      const { metric, unit, ...rest } = l;
      return { ...rest, type: 'clock', clock: metric };
    }
    if (l.type === 'shape') return { ...shapeDefaults(), ...l, shape: l.shape || 'rect' };
    return l;
  });
  p.schema = SCHEMA;
  return p;
}

function textStyle() {
  return {
    font: 'Inter',
    size: 36,
    weight: 600,
    color: '#ffffff',
    letterSpacing: 0,
    strokeColor: '#000000',
    strokeWidth: 0,
    shadow: 0,
    shadowColor: '#000000',
  };
}

export function newPreset(name = 'My screen') {
  return {
    id: uid(),
    name,
    schema: SCHEMA,
    size: BASE,
    bg: { source: 'none', color: '#000000', url: '', mediaId: null, mediaName: '', fit: 'cover', scale: 1, rotate: 0, offsetX: 0, offsetY: 0, opacity: 1 },
    layers: [
      newLayer('sensor', { name: 'CPU', metric: 'cpu_temp', format: 'd0u', x: 120, y: 95, size: 44 }),
      newLayer('sensor', { name: 'RAM', metric: 'ram_used', format: 'pct0', x: 120, y: 150, size: 30 }),
    ],
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.presets) && s.presets.length) {
        s.presets.forEach(migratePreset);
        return cleanRoutines(s);
      }
    }
  } catch {}
  // First run: the example presets (the first one active), with Routines rotating a few of them.
  const presets = EXAMPLES.map(fromTemplate);
  const rotate = DEMO_ROTATION.map((name) => presets.find((p) => p.name === name).id);
  return cleanRoutines({ version: 1, rev: 0, activeId: presets[0].id, presets, routines: { on: true, otherwise: 'rotate', rotate, every: 10 } });
}

// Routines (see routines.js) are global, not part of any preset. Fills in the defaults and drops what points to presets
// that no longer exist.
//   rules: [{ id, type: 'sensor', metric, op, a, b, show } | { id, type: 'time', from, to, show }]
//   otherwise: 'selected' | 'rotate' | 'black' · rotate: preset ids, in order · every: seconds
export function cleanRoutines(state) {
  const r = { on: false, rules: [], otherwise: 'selected', rotate: [], every: 30, ...state.routines };
  const exists = (id) => state.presets.some((p) => p.id === id);
  r.rules = r.rules.filter((x) => x.show === BLACK || exists(x.show));
  r.rotate = r.rotate.filter(exists);
  state.routines = r;
  return state;
}

function fromTemplate(t) {
  const p = migratePreset(JSON.parse(JSON.stringify(t)));
  p.id = uid();
  p.layers.forEach((l) => (l.id = uid()));
  return p;
}

export function saveState(state) {
  state.rev = (state.rev || 0) + 1;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Could not save', e);
  }
}

export function readRev() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}').rev || 0;
  } catch {
    return 0;
  }
}

export const STORAGE_KEY = KEY;

export function activePreset(state) {
  return state.presets.find((p) => p.id === state.activeId) || state.presets[0];
}

// ---------- IndexedDB for uploaded files ----------
let dbp;
function db() {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('coffeeless', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('media');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('media', mode);
    const req = fn(t.objectStore('media'));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
}
export const putMedia = async (blob, id = uid()) => (await tx('readwrite', (s) => s.put(blob, id)), id);
export const getMedia = (id) => tx('readonly', (s) => s.get(id));
export const deleteMedia = (id) => tx('readwrite', (s) => s.delete(id));

// ---------- Export / import ----------
const blobToDataURL = (b) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

export async function exportPreset(preset) {
  const out = JSON.parse(JSON.stringify(preset));
  if (out.bg.source === 'local' && out.bg.mediaId) {
    const blob = await getMedia(out.bg.mediaId);
    if (blob) out.bg.embedded = await blobToDataURL(blob);
  }
  return { app: 'coffeeless', version: SCHEMA, preset: out };
}

export async function importPreset(json) {
  const p = json?.preset || json;
  if (!p || !Array.isArray(p.layers) || !p.bg) throw new Error('The file is not a valid preset');
  migratePreset(p);
  p.id = uid();
  p.layers.forEach((l) => (l.id = uid()));
  if (p.bg.embedded) {
    const blob = await (await fetch(p.bg.embedded)).blob();
    p.bg.mediaId = await putMedia(blob);
    delete p.bg.embedded;
  }
  return p;
}
