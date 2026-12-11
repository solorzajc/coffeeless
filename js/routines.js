// Routines: rules (sensor or time of day) that choose which preset the Kraken shows, plus what to show when no rule
// matches. One global configuration in `state.routines`, outside the presets. This file has no editor UI: it holds the
// decisions, the messages between the Kraken and the configuration window, and the screen that fades between presets.
import { createRenderer } from './render.js';
import { alertMatches, alertValue } from './sensors.js';
import { BLACK, activePreset } from './state.js';

const HOLD = 5000; // a sensor must stay past (or back inside) its limit this long, so the screen doesn't flicker
const FADE = 400; // same as the CSS transition of .rt-screen.on
const MEDIA_WAIT = 5000; // longest wait for the next background before switching anyway

export const presetById = (state, id) => state.presets.find((p) => p.id === id);
export const screenName = (state, id) => (id === BLACK ? 'Black screen' : presetById(state, id)?.name || '');

const minutes = (t) => {
  const [a, b] = t.split(':');
  return a * 60 + +b;
};
// Time ranges may cross midnight; the same time on both ends means all day.
export function timeMatches(r, now) {
  const a = minutes(r.from), b = minutes(r.to);
  return a < b ? now >= a && now < b : now >= a || now < b;
}

// Full description of a decision: `rule` is the index of the matching rule (or -1), `turn` the rotation position.
export function describe(state, rule, turn) {
  const R = state.routines;
  const rot = R.otherwise === 'rotate' ? R.rotate : [];
  const k = rot.length ? turn % rot.length : -1;
  let show, why;
  if (rule >= 0) (show = R.rules[rule].show), (why = `rule ${rule + 1} matches`);
  else {
    show = R.otherwise === 'black' ? BLACK : rot.length ? rot[k] : activePreset(state).id;
    const what = rot.length ? `rotating, ${k + 1} of ${rot.length}` : R.otherwise === 'black' ? '' : 'selected preset';
    why = [R.rules.length ? 'no rule matches' : '', what].filter(Boolean).join(': ');
  }
  return { rule, turn: Math.max(0, k), show, next: rule < 0 && rot.length > 1 ? rot[(k + 1) % rot.length] : null, why };
}

// Rotation position. It pauses while a rule (or the editor) takes over and goes on from the same preset afterwards.
export function createRotation() {
  let current = null, since = 0;
  return {
    pause: () => (since = 0),
    step(list, seconds, now = Date.now()) {
      if (!list.length) return 0;
      let k = list.indexOf(current);
      if (k < 0) (k = 0), (since = now);
      const ms = seconds * 1000;
      if (!since) since = now;
      else if (now - since >= ms) {
        k = (k + 1) % list.length;
        since = now - since < ms * 2 ? since + ms : now;
      }
      current = list[k];
      return k;
    },
  };
}

// Decides what to show from real data and the real time.
export function createRunner() {
  const held = new Map(); // condition -> { on, since }
  const rotation = createRotation();
  const keyOf = (r) => [r.metric, r.op, r.a, r.b].join('|');
  function sensorMatches(r, data, now) {
    const v = alertValue(r.metric, data);
    const key = keyOf(r);
    const s = held.get(key);
    if (v === null) return !!s?.on; // no reading: stay as we were
    const raw = alertMatches(r, v);
    if (!s) return held.set(key, { on: raw, since: 0 }), raw; // first reading: no wait
    if (raw === s.on) s.since = 0;
    else if (!s.since) s.since = now;
    else if (now - s.since >= HOLD) (s.on = raw), (s.since = 0);
    return s.on;
  }
  return {
    pause: () => rotation.pause(),
    step(state, data, now = Date.now()) {
      const R = state.routines;
      const d = new Date(now), time = d.getHours() * 60 + d.getMinutes();
      const on = R.rules.map((r) => (r.type === 'time' ? timeMatches(r, time) : sensorMatches(r, data, now)));
      const keys = new Set(R.rules.map(keyOf));
      for (const k of held.keys()) if (!keys.has(k)) held.delete(k);
      const rule = on.indexOf(true);
      if (rule >= 0 || R.otherwise !== 'rotate') return rotation.pause(), describe(state, rule, 0);
      return describe(state, -1, rotation.step(R.rotate, R.every, now));
    },
  };
}

// ---------- messages between CAM's two browsers (localStorage, apart from the state so `rev` is untouched) ----------
// The configuration window says it is open and whether a preset is being edited (then the Kraken shows that preset).
// The Kraken answers with its current decision, only while the window is open, so "Live" shows exactly the same.
export const WINDOW_KEY = 'coffeeless.window.v1';
export const SHOWING_KEY = 'coffeeless.showing.v1';
const FRESH = 4000;
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify({ ...value, t: Date.now() }));
  } catch {}
}
function read(key) {
  try {
    const m = JSON.parse(localStorage.getItem(key));
    return m && Math.abs(Date.now() - m.t) < FRESH ? m : null;
  } catch {
    return null;
  }
}
export const tellWindow = (editing) => write(WINDOW_KEY, { editing });
export const readWindow = () => read(WINDOW_KEY);
export const closeWindow = () => {
  try {
    localStorage.removeItem(WINDOW_KEY);
  } catch {}
};
export const tellShowing = (d, rev) => write(SHOWING_KEY, { rule: d.rule, turn: d.turn, rev });
export const readShowing = () => read(SHOWING_KEY);

// ---------- screen ----------
// One renderer per preset, stacked. The new one fades in over the old one once its background is loaded, and the next
// one in the rotation is prepared in advance. Presets no longer needed are destroyed.
export function createStack(box, { now } = {}) {
  const screens = new Map(); // id -> { el, r, preset }
  let presets = [], data = {}, px = 240;
  let want = null, next = null, shown = null, wantAt = 0, z = 0, waitT, trimT;

  function sync(s) {
    if (!s.r || !s.preset) return;
    s.r.setPreset(s.preset);
    s.r.setScale(px);
  }
  function ensure(id) {
    if (!id || screens.has(id)) return;
    const preset = presets.find((p) => p.id === id);
    if (!preset && id !== BLACK) return;
    const el = document.createElement('div');
    el.className = 'rt-screen';
    box.append(el);
    const s = { el, r: null, preset };
    screens.set(id, s);
    if (id === BLACK) return;
    s.r = createRenderer(el, { now, onMediaStatus: () => queueMicrotask(settle) });
    sync(s);
    s.r.setData(data);
  }
  function ready(s) {
    const bg = s?.preset?.bg;
    if (!bg || bg.source === 'none' || !(bg.source === 'url' ? bg.url : bg.mediaId)) return true;
    const m = s.r.mediaStatus();
    return !!(m.ok || m.error);
  }
  function settle() {
    if (shown === want) return;
    const s = screens.get(want);
    if (!s) return;
    // the very first screen appears right away; the others wait for their background (up to a limit)
    if (shown !== null && !ready(s) && Date.now() - wantAt < MEDIA_WAIT) return;
    clearTimeout(waitT);
    s.el.style.zIndex = ++z;
    if (shown !== null) s.el.offsetWidth; // start the transition from the hidden state
    s.el.classList.add('on');
    shown = want;
    clearTimeout(trimT);
    trimT = setTimeout(trim, FADE + 50);
  }
  function drop(id) {
    const s = screens.get(id);
    s.r?.destroy();
    s.el.remove();
    screens.delete(id);
  }
  function trim() {
    for (const [id, s] of [...screens]) {
      if (id === shown) continue;
      if (id !== want && id !== next) drop(id);
      else s.el.classList.remove('on');
    }
  }
  return {
    // Presets changed (edited, added or deleted).
    update(list) {
      presets = list;
      for (const [id, s] of [...screens]) {
        if (id === BLACK) continue;
        s.preset = list.find((p) => p.id === id) || s.preset;
        sync(s);
      }
    },
    show(id, nextId = null) {
      if (id === want && nextId === next && screens.has(id)) return;
      if (id !== want) (want = id), (wantAt = Date.now()), clearTimeout(waitT), (waitT = setTimeout(settle, MEDIA_WAIT + 20));
      next = nextId;
      ensure(id);
      ensure(nextId);
      settle();
      if (shown === want) clearTimeout(trimT), (trimT = setTimeout(trim, FADE + 50));
    },
    setData(d) {
      data = d || {};
      screens.forEach((s) => s.r?.setData(data));
    },
    setScale(v) {
      px = v;
      screens.forEach(sync);
    },
    mediaStatus: () => screens.get(want)?.r?.mediaStatus() || {},
    destroy() {
      clearTimeout(waitT);
      clearTimeout(trimT);
      for (const id of [...screens.keys()]) drop(id);
      want = next = shown = null;
    },
  };
}
