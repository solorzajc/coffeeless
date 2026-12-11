// Entry point. CAM opens the same URL twice:
//  - with ?kraken=1 in a hidden browser that is streamed to the Kraken's screen
//  - without it in the configuration window (the editor runs there)
import { loadState, activePreset, readRev, STORAGE_KEY, BLACK } from './state.js';
import { createRunner, createStack, presetById, readWindow, tellShowing, WINDOW_KEY } from './routines.js';
import { createDiagnostics } from './diag.js';
import { demoData } from './sensors.js';

const params = new URLSearchParams(location.search);
const isKraken = params.get('kraken') === '1';

// Receive CAM data without overwriting whatever CAM already put in window.nzxt.v1
const listeners = new Set();
let lastData = null;
let realData = false;
window.nzxt = window.nzxt || {};
window.nzxt.v1 = window.nzxt.v1 || {};
window.nzxt.v1.onMonitoringDataUpdate = (d) => {
  lastData = d;
  realData = true;
  listeners.forEach((fn) => fn(d, true));
};
export const onData = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export const hasRealData = () => realData;

// If CAM sends no data (regular browser), use demo data.
let tick = 0;
setInterval(() => {
  tick++;
  if (!realData) listeners.forEach((fn) => fn(demoData(tick), false));
}, 1000);

if (isKraken) startDisplay();
else import('./editor.js').then((m) => m.startEditor({ onData, hasRealData, getLastData: () => lastData }));

function startDisplay() {
  document.body.classList.add('kraken');
  const root = document.getElementById('app');
  const screen = createStack(root);
  const runner = createRunner();
  let state = loadState();
  let rev = state.rev;
  let data = {};
  let showing = state.activeId;
  const fit = () => screen.setScale(window.nzxt?.v1?.width || Math.min(innerWidth, innerHeight) || 240);
  const diag = createDiagnostics(document.body, {
    title: 'Diagnostics · Kraken',
    onData, getLastData: () => lastData, isReal: hasRealData, getState: () => state, getMediaStatus: screen.mediaStatus,
    getPreset: () => (showing === BLACK ? { name: 'Black screen', layers: [], bg: { source: 'none' } } : presetById(state, showing)),
  });
  // Routines choose the preset, unless they are off or a preset is being edited in the configuration window.
  function decide() {
    const win = readWindow();
    let next = null;
    showing = activePreset(state).id;
    if (state.routines.on && !win?.editing) {
      const d = runner.step(state, data);
      ({ show: showing, next } = d);
      if (win) tellShowing(d, rev);
    } else runner.pause();
    screen.show(showing, next);
  }
  const apply = () => {
    screen.update(state.presets);
    fit();
    decide();
    diag.toggle(params.get('debug') === '1' || !!state.debug);
  };
  apply();
  addEventListener('resize', fit);
  onData((d) => ((data = d || {}), screen.setData(data)));
  // Changes from the editor: storage event + fallback polling
  const reload = () => {
    const nr = readRev();
    if (nr !== rev) {
      state = loadState();
      rev = state.rev;
      apply();
    }
  };
  addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) reload();
    else if (e.key === WINDOW_KEY) decide();
  });
  setInterval(() => (reload(), decide()), 1000);
}
