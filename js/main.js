// Entry point. CAM opens the same URL twice:
//  - with ?kraken=1 in a hidden browser that is streamed to the Kraken's screen
//  - without it in the configuration window (the editor runs there)
import { loadState, activePreset, readRev, STORAGE_KEY } from './state.js';
import { createRenderer } from './render.js';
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
  const r = createRenderer(root);
  let state = loadState();
  let rev = state.rev;
  const fit = () => r.setScale(window.nzxt?.v1?.width || Math.min(innerWidth, innerHeight) || 240);
  const apply = () => {
    r.setPreset(activePreset(state));
    fit();
    diag.toggle(params.get('debug') === '1' || !!state.debug);
  };
  const diag = createDiagnostics(document.body, {
    title: 'Diagnostics · Kraken',
    onData, getLastData: () => lastData, isReal: hasRealData, getState: () => state, getMediaStatus: r.mediaStatus,
  });
  apply();
  addEventListener('resize', fit);
  onData((d) => r.setData(d));
  // Changes from the editor: storage event + fallback polling
  const reload = () => {
    const nr = readRev();
    if (nr !== rev) {
      state = loadState();
      rev = state.rev;
      apply();
    }
  };
  addEventListener('storage', (e) => e.key === STORAGE_KEY && reload());
  setInterval(reload, 1000);
}
