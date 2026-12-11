// Editor: runs in CAM's configuration window (or in any browser, for designing).
import { loadState, saveState, activePreset, newPreset, newLayer, putMedia, deleteMedia, exportPreset, importPreset, cleanRoutines, uid } from './state.js';
import { h, btn } from './dom.js';
import { createRenderer, ensureFont, resolveMediaUrl, availableWeights } from './render.js';
import { icon as svgIcon } from './icons.js';
import { createDiagnostics } from './diag.js';
import { createFontPicker } from './fontpicker.js';
import { presetToLink, shareCodeFrom, presetFromCode } from './share.js';
import { METRICS, metricById, formatsFor, CLOCKS, clockById, alertMetricOf, alertUnit, alertRange, alertValue, activeAlertIndex, shadowedAlerts, withMetric, clampAlert } from './sensors.js';
import { createRoutinesUI } from './routines-ui.js';


const PREVIEW = 360; // on-screen px for the preview
const BG = '__bg'; // selection id of the background
const MAX_RECENT = 8; // recent colors
// Editor preferences (per browser, not part of the preset). localStorage may fail: ignored.
const PREF_KEY = 'coffeeless.editor.v1';
function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; }
}
function savePref(k, v) {
  try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...loadPrefs(), [k]: v })); } catch {}
}
const LIVE_TEXT = '● Live data from CAM', DEMO_TEXT = '○ Demo data';
const WEIGHT_NAMES ={ 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' };

export function startEditor({ onData, hasRealData, getLastData }) {
  let state = loadState();
  // Diagnostics turn off every time the editor opens (turned on by hand when needed).
  if (state.debug) (state.debug = false), saveState(state);
  let preset = activePreset(state);
  let selectedId = null;
  let advancedOpen = false;
  let propsLayerId = null;
  const prefs = loadPrefs();
  let recentColors = Array.isArray(prefs.recentColors) ? prefs.recentColors : [];
  let magnet = prefs.magnet !== false;

  let saveT;

  const app = document.getElementById('app');
  app.innerHTML = '';
  app.className = 'editor';

  // ---------- layout ----------
  // CAM does not show prompt()/confirm()/alert(), so everything happens inside the bar.
  const presetSelect = h('select', { class: 'preset-select', onchange: (e) => switchPreset(e.target.value) });
  const nameInput = h('input', { type: 'text', class: 'preset-name', hidden: true, maxlength: 60, 'aria-label': 'Preset name' });
  const presetActions = h('div', { class: 'preset-actions' });
  // Notifications ("Link copied", errors…) appear as a toast at the bottom of the window.
  const toastHost = h('div', { class: 'toast-host', role: 'status', 'aria-live': 'polite' });
  const liveBadge = h('span', { class: 'badge' });
  const header = h('header', {},
    h('div', { class: 'brand' }, h('b', {}, 'coffeeless')),
    h('div', { class: 'preset-bar' }, presetSelect, nameInput, presetActions),
    liveBadge,
  );
  const importInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: doImportFile });

  const stage = h('div', { class: 'stage' });
  const frame = h('div', { class: 'frame', style: `width:${PREVIEW}px;height:${PREVIEW}px` });
  const guide = h('div', { class: 'guide', hidden: prefs.guide === false });
  // Handles: corners = scale (shapes: free width and height, Shift keeps proportions); sides = one axis (shapes only).
  const HANDLES = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
  const handleEls = Object.entries(HANDLES).map(([k, [hx, hy]]) =>
    h('div', { class: 'hdl hdl-' + k, 'data-h': k, onpointerdown: (e) => startResize(e, hx, hy) }));
  const selBox = h('div', { class: 'selbox' }, h('span', { class: 'selbox-lock' }, svgIcon('lock')), ...handleEls);
  const rotHandle = h('div', { class: 'rot-handle', title: 'Drag to rotate the background', hidden: true });
  const snapV = h('div', { class: 'snap-guide v', hidden: true });
  const snapH = h('div', { class: 'snap-guide h', hidden: true });
  frame.append(guide, selBox, rotHandle, snapV, snapH);
  // margin around the canvas: the selection and handles may stick out a bit, but never cover the panels
  const viewport = h('div', { class: 'viewport' }, frame);
  const mediaMsg = h('div', { class: 'media-msg' });
  // Toolbar above the preview: icon toggles with help on hover.
  // Custom tooltip (title + description) instead of `title`: it is not confirmed that CAM shows native ones.
  const tip = (title, ...lines) => h('span', { class: 'tip', role: 'tooltip' }, h('b', {}, title), ...lines.map((t) => h('span', {}, t)));
  function toolToggle(iconName, title, desc, on, set) {
    const b = h('button', { type: 'button', class: 'tool', 'aria-label': title }, svgIcon(iconName), tip(title, desc));
    const paint = (v) => (b.classList.toggle('on', v), b.setAttribute('aria-pressed', String(v)));
    paint(on);
    b.addEventListener('click', () => { on = !on; paint(on); set(on); });
    return b;
  }
  const toolbar = h('div', { class: 'toolbar', role: 'toolbar' },
    toolToggle('magnet', 'Snapping', 'Snap to the canvas and other layers. Hold Alt while dragging to skip it (or to use it while it is off)', magnet, (v) => { magnet = v; savePref('magnet', v); }),
    toolToggle('guide', 'Round guide', 'Edge of the round screen (editor only)', !guide.hidden, (v) => { guide.hidden = !v; savePref('guide', v); }),
    toolToggle('diag', 'Diagnostics', 'Shown on the Kraken and in this preview', !!state.debug, (v) => { state.debug = v; commit({ edit: false }); }),
    h('span', { class: 'tool-sep' }),
    // Editor-only views (they don't change the preset or the Kraken); reset when the editor opens.
    toolToggle('image', 'Show background', 'Hide it to see only the layers (editor only)', true, (v) => { frame.classList.toggle('no-bg', !v); routines.edit(); }),
    toolToggle('layers', 'Show layers', 'Hide them to see only the background (editor only)', true, (v) => { frame.classList.toggle('no-layers', !v); drawSelection(); routines.edit(); }),
    h('span', { class: 'tool help', tabindex: 0, 'aria-label': 'Shortcuts' }, svgIcon('help'),
      tip('Shortcuts',
        'Drag: move · Handles: resize (Shift: keep proportions)',
        'Arrows: 1 px · Shift+arrows: 10 px · Delete: remove',
        'Background: drag, wheel = scale, Shift or handle = rotate',
        'Locked layers don\'t move and clicks pass through them')),
  );
  stage.append(toolbar, viewport, mediaMsg);

  const bgPanel = h('section', { class: 'card' });
  const layerList = h('div', { class: 'layer-list' });
  const propsPanel = h('section', { class: 'card props' });
  const side = h('aside', { class: 'side' },
    bgPanel,
    h('section', { class: 'card' },
      h('div', { class: 'card-title' }, 'Layers'),
      h('div', { class: 'add-row' },
        btn('+ Sensor', () => addLayer('sensor')),
        btn('+ Clock', () => addLayer('clock')),
        btn('+ Text', () => addLayer('text')),
        btn('+ Shape', () => addLayer('shape')),
      ),
      layerList,
    ),
    propsPanel,
  );

  // Routines: strip under the header and the Editing / Live switch above the preview. Touching the preset goes to Editing.
  const routines = createRoutinesUI({ getState: () => state, save: saveSoon, onData, frame, guide, size: PREVIEW });
  toolbar.after(routines.liveBar);
  side.addEventListener('pointerdown', routines.edit, true);
  side.addEventListener('focusin', routines.edit);

  app.append(header, routines.strip, h('main', {}, stage, side), importInput, toastHost);

  const renderer = createRenderer(frame, { onMediaStatus: showMediaStatus });
  frame.prepend(renderer.canvas); // under the Live view and the guide
  const diag = createDiagnostics(frame, {
    title: 'Diagnostics · editor',
    onData, getLastData, isReal: hasRealData, getState: () => state, getMediaStatus: renderer.mediaStatus,
  });

  // ---------- data ----------
  let lastD = {};
  onData((d, real) => {
    lastD = d || {};
    renderer.setData(d);
    alertsWin?.draw();
    liveBadge.textContent = real ? LIVE_TEXT : DEMO_TEXT;
    liveBadge.classList.toggle('live', real);
    requestAnimationFrame(drawSelection);
  });

  // ---------- save ----------
  function saveSoon() {
    clearTimeout(saveT);
    saveT = setTimeout(() => saveState(state), 120);
  }
  function commit({ list = false, props = false, edit = true } = {}) {
    if (edit) routines.edit();
    renderer.setPreset(preset);
    renderer.setScale(PREVIEW);
    saveSoon();
    if (list) renderLayerList();
    if (props) renderProps();
    diag.toggle(!!state.debug);
    requestAnimationFrame(drawSelection);
  }

  // ---------- presets ----------
  function renderPresetSelect() {
    presetSelect.innerHTML = '';
    state.presets.forEach((p) => presetSelect.append(h('option', { value: p.id, selected: p.id === preset.id }, p.name)));
    routines.refresh();
  }
  function switchPreset(id) {
    if (barMode !== 'normal') (barMode = 'normal'), renderPresetBar();
    state.activeId = id;
    preset = activePreset(state);
    selectedId = null;
    mediaMsg.textContent = '';
    refreshAll();
  }
  function addPreset(p) {
    state.presets.push(p);
    switchPreset(p.id);
  }
  // Bar modes: normal, rename, delete (confirm), share (copy a link or download the file), import (paste a link or
  // JSON, or pick a file) and incoming (a share link was opened: offer to add it).
  let barMode = 'normal';
  let shareUrl = ''; // shown only when copying to the clipboard failed, so it can be copied by hand
  let incoming = null; // { preset, error } from a share link in the address
  const linkInput = h('input', { type: 'text', class: 'link-input', spellcheck: false, autocomplete: 'off' });
  linkInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && barMode === 'import') importText();
    else if (e.key === 'Escape') setBarMode('normal');
  });
  let msgT;
  // kind: 'ok' (green), 'err' (red) or '' (neutral). One toast at a time; click to dismiss.
  function say(text, kind = '', ms = 5000) {
    clearTimeout(msgT);
    const old = toastHost.firstChild;
    if (old) old.remove();
    if (!text) return;
    const t = h('div', { class: 'toast ' + kind, onclick: () => t.remove() },
      h('span', { class: 'toast-ico' }, kind === 'ok' ? '✓' : kind === 'err' ? '!' : 'i'), h('span', {}, text));
    toastHost.append(t);
    msgT = setTimeout(() => (t.classList.add('out'), setTimeout(() => t.remove(), 200)), ms);
  }
  function renderPresetBar() {
    presetActions.innerHTML = '';
    presetSelect.hidden = !['normal', 'delete'].includes(barMode);
    nameInput.hidden = barMode !== 'rename';
    if (barMode === 'share') {
      Object.assign(linkInput, { value: shareUrl, readOnly: true, placeholder: '' });
      put(presetActions, shareUrl ? linkInput : null, btn('Copy link', copyLink, 'primary'), btn('Download file', doExport),
        btn('Close', () => setBarMode('normal')));
    } else if (barMode === 'import') {
      Object.assign(linkInput, { value: '', readOnly: false, placeholder: 'Paste a link or JSON' });
      put(presetActions, linkInput, btn('Import', importText, 'primary'), btn('From file…', () => importInput.click()),
        btn('Cancel', () => setBarMode('normal')));
    } else if (barMode === 'incoming')
      put(presetActions,
        h('span', { class: 'incoming-q' }, `Shared preset “${incoming.preset.name}”`),
        btn('Add to my presets', acceptIncoming, 'primary'),
        btn('Ignore', () => ((incoming = null), setBarMode('normal'))));
    else if (barMode === 'rename')
      put(presetActions, btn('Save', finishRename, 'primary'), btn('Cancel', () => endRename(false)));
    else if (barMode === 'delete')
      put(presetActions,
        h('span', { class: 'confirm-q' }, deleteQuestion()),
        btn('Yes, delete', removePreset, 'danger solid'),
        btn('Cancel', () => setBarMode('normal')));
    else
      put(presetActions,
        btn('New', () => (addPreset(newPreset('Screen ' + (state.presets.length + 1))), startRename())),
        btn('Duplicate', () => (addPreset({ ...clone(preset), id: uid(), name: preset.name + ' (copy)' }), startRename())),
        btn('Rename', startRename),
        btn('Delete', () => (state.presets.length === 1 ? say('You need at least one preset.', 'err') : setBarMode('delete')), 'danger'),
        btn('Share', () => ((shareUrl = ''), setBarMode('share'))),
        btn('Import', startImport));
  }
  function deleteQuestion() {
    const n = state.routines.rules.filter((r) => r.show === preset.id).length;
    return `Delete “${preset.name}”${!n ? '' : n === 1 ? ' and the routine rule that shows it' : ` and the ${n} routine rules that show it`}?`;
  }
  function setBarMode(m) {
    barMode = m;
    renderPresetBar();
  }
  function startRename() {
    setBarMode('rename');
    nameInput.value = preset.name;
    nameInput.focus();
    nameInput.select();
  }
  function endRename(save) {
    if (barMode !== 'rename') return;
    const n = nameInput.value.trim();
    if (save && n) preset.name = n;
    setBarMode('normal');
    renderPresetSelect();
    commit();
  }
  const finishRename = () => endRename(true);
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finishRename();
    else if (e.key === 'Escape') endRename(false);
  });
  // clicking outside saves (unless the click is on Save/Cancel)
  nameInput.addEventListener('blur', (e) => { if (!presetActions.contains(e.relatedTarget)) finishRename(); });
  function removePreset() {
    if (preset.bg.mediaId) deleteMedia(preset.bg.mediaId).catch(() => {});
    const name = preset.name;
    state.presets = state.presets.filter((p) => p.id !== preset.id);
    cleanRoutines(state);
    barMode = 'normal';
    switchPreset(state.presets[0].id);
    say(`Deleted “${name}”.`, 'ok');
  }
  async function doExport() {
    const data = await exportPreset(preset);
    download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `${slug(preset.name)}.coffeeless.json`);
    if (barMode === 'share') setBarMode('normal');
  }
  function download(blob, name) {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  async function doImportFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const p = await importPreset(JSON.parse(await file.text()));
      setBarMode('normal');
      addPreset(p);
      say(`Imported “${p.name}”.`, 'ok');
    } catch (err) {
      say('Could not import: ' + err.message, 'err');
    }
  }
  function startImport() {
    setBarMode('import');
    linkInput.focus();
  }
  // Import from what was pasted: a share link (or its code) or the JSON of an exported preset.
  async function importText() {
    const t = linkInput.value.trim();
    if (!t) return linkInput.focus();
    try {
      const code = shareCodeFrom(t);
      let json;
      if (code) json = await presetFromCode(code);
      else if (t.startsWith('{')) json = JSON.parse(t);
      else throw new Error('paste a coffeeless share link or the contents of a .coffeeless.json file');
      const p = await importPreset(json);
      setBarMode('normal');
      addPreset(p);
      say(`Imported “${p.name}”.`, 'ok');
    } catch (err) {
      say('Could not import: ' + err.message, 'err', 8000);
    }
  }
  // The link holds the whole preset (nothing is uploaded anywhere) and points at this same page.
  async function copyLink() {
    let link;
    try {
      link = await presetToLink(preset, location.origin + location.pathname);
    } catch (err) {
      return say('Could not create the link: ' + err.message, 'err');
    }
    let ok = false;
    try {
      await navigator.clipboard.writeText(link.url);
      ok = true;
    } catch {}
    const note = link.droppedFile ? ' It doesn\'t include the uploaded background file; use Download file for that.' : '';
    if (ok) {
      setBarMode('normal');
      return say('Link copied.' + note, 'ok', note ? 10000 : 4000);
    }
    // no clipboard access (it may be blocked inside CAM): show the link so it can be copied by hand
    shareUrl = link.url;
    renderPresetBar();
    linkInput.focus();
    linkInput.select();
    say('Press Ctrl+C to copy the link.' + note, '', 15000);
  }
  async function acceptIncoming() {
    const p = incoming.preset;
    incoming = null;
    setBarMode('normal');
    addPreset(p);
    say(`Added “${p.name}”.`, 'ok');
  }
  // A share link opened in the browser: decode it, then ask before adding it (opening it twice must not duplicate).
  async function checkIncoming() {
    const code = shareCodeFrom(location.hash);
    if (!code) return;
    history.replaceState(null, '', location.pathname + location.search);
    try {
      incoming = { preset: await importPreset(await presetFromCode(code)) };
      setBarMode('incoming');
    } catch (err) {
      say('Could not open the shared preset: ' + err.message, 'err', 10000);
    }
  }
  // ---------- background ----------
  function renderBg() {
    const bg = preset.bg;
    const file = h('input', {
      type: 'file', accept: 'image/*,video/mp4,video/webm',
      onchange: async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const old = bg.mediaId;
        bg.mediaId = await putMedia(f);
        bg.mediaName = f.name;
        bg.source = 'local';
        if (old) deleteMedia(old).catch(() => {});
        commit();
        renderBg();
      },
    });
    const urlInput = h('input', { type: 'url', placeholder: 'https://…gif / .png / .mp4', value: bg.url || '' });
    const applyUrl = () => {
      bg.url = urlInput.value.trim();
      bg.source = 'url';
      const r = resolveMediaUrl(bg.url);
      showMediaStatus(r.error ? { error: r.error } : { ok: true });
      commit();
      renderBg();
    };
    urlInput.addEventListener('change', applyUrl);

    bgPanel.innerHTML = '';
    put(bgPanel, 
      h('div', { class: 'card-title' }, 'Background'),
      field('Source', select(bg, 'source', [['none', 'Color only'], ['url', 'URL (GIF, image or video)'], ['local', 'File from my PC']], () => (commit(), renderBg()))),
      bg.source === 'url' ? field('URL', h('div', { class: 'row' }, urlInput, btn('Load', applyUrl))) : null,
      bg.source === 'local' ? field('File', h('div', { class: 'col' }, file, bg.mediaName ? h('small', { class: 'muted' }, 'Current: ' + bg.mediaName) : null)) : null,
      h('div', { class: 'grid2' },
        field('Background color', color(bg, 'color')),
        bg.source !== 'none' ? field('Fit', select(bg, 'fit', [['cover', 'Cover'], ['contain', 'Contain'], ['fill', 'Stretch']])) : null,
      ),
      bg.source !== 'none'
        ? h('div', { class: 'row' },
            btn(selectedId === BG ? 'Background selected ✓' : 'Move / scale / rotate', () => selectLayer(BG)),
            h('small', { class: 'muted' }, 'or pick “Background” in Layers'))
        : null,
    );
  }

  function showMediaStatus(s) {
    mediaMsg.className = 'media-msg ' + (s.error ? 'err' : s.note ? 'note' : 'ok');
    mediaMsg.textContent = s.error || s.note || '';
  }

  // ---------- layers ----------
  const SHAPES = [['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['line', 'Line']];
  const shapeLabel = (l) => SHAPES.find(([k]) => k === (l.shape || 'rect'))[1];
  const labelOf = (l) =>
    l.name ||
    (l.type === 'sensor' ? metricById(l.metric).label : l.type === 'clock' ? clockById(l.clock).label : l.type === 'text' ? l.text : shapeLabel(l));
  const iconOf = (l) => (l.type === 'shape' ? l.shape || 'rect' : l.type);

  function renderLayerList() {
    layerList.innerHTML = '';
    if (!preset.layers.length) layerList.append(h('p', { class: 'muted' }, 'No layers. Add a sensor, clock, text or shape.'));
    [...preset.layers].reverse().forEach((l) => {
      const idx = preset.layers.indexOf(l);
      layerList.append(
        h('div', { class: 'layer' + (l.id === selectedId ? ' sel' : '') + (l.visible === false ? ' hidden-layer' : ''), onclick: () => selectLayer(l.id) },
          h('span', { class: 'ico' }, svgIcon(iconOf(l))),
          h('span', { class: 'lname' }, labelOf(l), l.alerts?.length ? h('span', { class: 'has-alerts', title: 'Has alerts' }, svgIcon('bell')) : null),
          ibtn(l.visible === false ? 'eyeOff' : 'eye', l.visible === false ? 'Show' : 'Hide', () => ((l.visible = l.visible === false), commit({ list: true }))),
          ibtn(l.locked ? 'lock' : 'unlock', l.locked ? 'Unlock' : 'Lock', () => ((l.locked = !l.locked), commit({ list: true, props: l.id === selectedId }))),
          ibtn('up', 'Move up', () => move(idx, 1)),
          ibtn('down', 'Move down', () => move(idx, -1)),
          ibtn('copy', 'Duplicate', () => {
            const c = { ...clone(l), id: uid(), x: l.x + 8, y: l.y + 8 };
            preset.layers.splice(idx + 1, 0, c);
            selectedId = c.id;
            commit({ list: true, props: true });
          }),
          ibtn('trash', 'Delete', () => removeLayer(l.id)),
        ),
      );
    });
    // the background always goes last (below everything)
    layerList.append(
      h('div', { class: 'layer bg-layer' + (selectedId === BG ? ' sel' : ''), onclick: () => selectLayer(BG) },
        h('span', { class: 'ico' }, svgIcon('image')),
        h('span', { class: 'lname' }, 'Background', preset.bg.source === 'none' ? h('span', { class: 'muted' }, ' · color only') : null),
      ),
    );
  }
  function move(idx, dir) {
    const j = idx + dir;
    if (j < 0 || j >= preset.layers.length) return;
    const arr = preset.layers;
    [arr[idx], arr[j]] = [arr[j], arr[idx]];
    commit({ list: true });
  }
  function addLayer(type) {
    const l = newLayer(type, type === 'shape' ? { x: 120, y: 120 } : {});
    preset.layers.push(l);
    selectedId = l.id;
    commit({ list: true, props: true });
  }
  function removeLayer(id) {
    if (id === BG) return;
    preset.layers = preset.layers.filter((l) => l.id !== id);
    if (selectedId === id) selectedId = null;
    commit({ list: true, props: true });
  }
  function selectLayer(id) {
    if (selectedId === id) return;
    const bgChanged = (selectedId === BG) !== (id === BG);
    selectedId = id;
    renderLayerList();
    renderProps();
    if (bgChanged) renderBg();
    drawSelection();
  }
  const selected = () => preset.layers.find((l) => l.id === selectedId);

  // ---------- properties ----------
  function renderProps() {
    if (selectedId === BG) return renderBgProps();
    const l = selected();
    if (l?.id !== propsLayerId) (propsLayerId = l?.id), (advancedOpen = false);
    propsPanel.innerHTML = '';
    if (!l) {
      put(propsPanel, h('div', { class: 'card-title' }, 'Properties'), h('p', { class: 'muted' }, 'Select a layer to edit it.'));
      return;
    }
    const up = () => commit({ list: true });
    put(propsPanel, h('div', { class: 'card-title with-ico' }, svgIcon(iconOf(l)), labelOf(l)));
    if (l.locked)
      put(propsPanel, h('div', { class: 'lock-note' }, svgIcon('lock'),
        h('span', {}, 'Locked: it doesn\'t move in the preview and clicks pass through it. You can still edit it here.'),
        btn('Unlock', () => ((l.locked = false), commit({ list: true, props: true })))));
    put(propsPanel, field('Name (optional)', text(l, 'name', up)));

    if (l.type === 'sensor') {
      const groups = [...new Set(METRICS.map((m) => m.group))];
      const metricSel = h('select', {
        onchange: (e) => {
          const prevKind = metricById(l.metric).kind;
          l.metric = e.target.value;
          const kind = metricById(l.metric).kind;
          if (kind !== prevKind) l.format = formatsFor(kind)[0].id;
          commit({ list: true, props: true });
        },
      }, ...groups.map((g) => h('optgroup', { label: g }, ...METRICS.filter((m) => m.group === g).map((m) => h('option', { value: m.id, selected: m.id === l.metric }, m.label)))));
      const kind = metricById(l.metric).kind;
      put(propsPanel, 
        h('div', { class: 'grid2' },
          field('Sensor', metricSel),
          field('Format', select(l, 'format', formatsFor(kind).map((f) => [f.id, f.ex]))),
          kind === 'temp' ? field('Unit', select(l, 'unit', [['C', 'Celsius (°C)'], ['F', 'Fahrenheit (°F)']])) : null,
        ),
      );
    }
    if (l.type === 'clock') {
      const clockSel = h('select', {
        onchange: (e) => {
          l.clock = e.target.value;
          l.format = formatsFor(l.clock)[0].id;
          commit({ list: true, props: true });
        },
      }, ...CLOCKS.map((c) => h('option', { value: c.id, selected: c.id === l.clock }, c.label)));
      put(propsPanel,
        h('div', { class: 'grid2' },
          field('Show', clockSel),
          field('Format', select(l, 'format', formatsFor(clockById(l.clock).id).map((f) => [f.id, f.ex]))),
        ),
      );
    }
    if (l.type === 'text') put(propsPanel, field('Text', text(l, 'text', up)));
    if (l.type !== 'shape') put(propsPanel, ...textControls(l));
    if (l.type === 'shape') put(propsPanel, ...shapeControls(l));
    put(propsPanel, 
      h('div', { class: 'grid2' },
        field('Position X', slider(l, 'x', -120, 360, 1, 'px')),
        field('Position Y', slider(l, 'y', -120, 360, 1, 'px')),
        field('Rotation', slider(l, 'rotate', -180, 180, 1, '°')),
        field('Opacity', slider(l, 'opacity', 0, 1, 0.01)),
      ),
      h('div', { class: 'row' },
        btn('Center horizontally', () => ((l.x = preset.size / 2), commit({ props: true }))),
        btn('Center vertically', () => ((l.y = preset.size / 2), commit({ props: true }))),
      ),
    );
    put(propsPanel, alertsEntry(l));
    // "Advanced" always last, collapsed when the selected layer changes
    if (l.type === 'sensor' || l.type === 'clock')
      put(propsPanel,
        h('details', { class: 'advanced', open: advancedOpen, ontoggle: (e) => (advancedOpen = e.target.open) },
          h('summary', {}, 'Advanced'),
          h('p', { class: 'muted' }, 'For labels like “CPU”, a separate text layer works better.'),
          h('div', { class: 'grid2' },
            field('Text before the value', text(l, 'prefix')),
            field('Text after the value', text(l, 'suffix')),
          ),
        ),
      );
  }

  // ---------- alerts ----------
  // Edited in a window of their own; the properties panel only shows a one-line entry. The window has its own preview
  // fed with a simulated reading ("Try a value"), so the design can be seen at any value, sensor text included.
  // The first alert that matches (top to bottom) wins; rows are reordered by dragging the grip.
  const ALERT_COLORS = { above: '#e5484d', below: '#3b82f6', between: '#f5a524' };
  const ALERT_PREVIEW = 200;
  let alertsWin = null; // { draw, close } while the window is open

  function alertsEntry(l) {
    const n = l.alerts?.length || 0;
    return h('div', { class: 'alerts-entry' },
      svgIcon('bell'),
      h('span', {}, 'Alerts'),
      h('span', { class: 'muted' }, n ? `· ${n} ${n === 1 ? 'rule' : 'rules'}` : '· none'),
      h('span', { class: 'grow' }),
      btn(n ? 'Edit alerts' : 'Add alerts', () => openAlerts(l)));
  }

  function openAlerts(l) {
    alertsWin?.close();
    l.alerts ||= [];
    let value = null; // simulated reading, in the watched metric's unit
    let rows = [];

    const previewBox = h('div', { class: 'alerts-preview' });
    const mini = createRenderer(previewBox);
    const range = h('input', { type: 'range', step: 1, 'aria-label': 'Try a value' });
    const valLabel = h('span', { class: 'sim-val' });
    range.addEventListener('input', () => ((value = +range.value), draw()));
    const watchSlot = h('div');
    const list = h('div', { class: 'alert-list' });
    const hint = h('p', { class: 'muted small' }, 'First match wins, top to bottom · drag ', svgIcon('grip'), ' to reorder');
    const only = h('input', { type: 'checkbox', checked: !!l.alertOnly, onchange: (e) => { l.alertOnly = e.target.checked; commit(); } });
    const closeBtn = h('button', { type: 'button', class: 'aicon close', 'aria-label': 'Close', title: 'Close', onclick: () => close() }, svgIcon('x'));
    const back = h('div', { class: 'modal-back' });
    back.addEventListener('pointerdown', (e) => e.target === back && close());
    const dialog = h('div', { class: 'modal', role: 'dialog', 'aria-label': 'Alerts for ' + labelOf(l) },
      h('div', { class: 'modal-head' }, svgIcon('bell'), h('b', {}, 'Alerts'), h('span', { class: 'muted' }, `· ${labelOf(l)} · Change how this layer looks`),
        h('span', { class: 'grow' }), closeBtn),
      h('div', { class: 'modal-body' },
        h('div', { class: 'alerts-left' },
          previewBox,
          h('div', { class: 'flabel' }, 'Try a value'),
          h('div', { class: 'sim-row' }, range, valLabel),
          h('small', { class: 'muted' }, 'Only in this preview. Your Kraken keeps showing real data.')),
        h('div', { class: 'alerts-right' },
          watchSlot, hint, list,
          btn('+ Add alert', () => addAlert(l)),
          h('label', { class: 'check' }, only, 'Only show this layer during an alert'))));
    back.append(dialog);
    document.body.append(back);
    alertsWin = { draw, close, rebuild };
    rebuild();
    closeBtn.focus();

    function close() {
      mini.destroy();
      back.remove();
      alertsWin = null;
      commit({ props: true });
    }

    // Structure changed (metric, alert added/removed/reordered, condition type): rebuild the controls.
    function rebuild() {
      const metric = alertMetricOf(l);
      const unit = alertUnit(metric);
      const [min, max] = alertRange(metric);
      const groups = [...new Set(METRICS.map((m) => m.group))];
      watchSlot.replaceChildren(field('Watch', h('select', {
        onchange: (e) => { l.alertMetric = e.target.value || null; value = null; commit(); rebuild(); },
      },
        l.type === 'sensor' ? h('option', { value: '', selected: !l.alertMetric }, `This sensor (${metricById(l.metric).label})`) : null,
        ...groups.map((g) => h('optgroup', { label: g }, ...METRICS.filter((m) => m.group === g)
          .map((m) => h('option', { value: m.id, selected: l.alertMetric === m.id || (!l.alertMetric && l.type !== 'sensor' && m.id === metric) }, m.label)))))));
      if (value === null) value = Math.round(Math.min(max, Math.max(min, alertValue(metric, lastD) ?? (min + max) / 2)));
      Object.assign(range, { min, max, value });
      rows = l.alerts.map((a) => alertRow(a, unit));
      list.replaceChildren(...rows.map((r) => r.el));
      hint.hidden = l.alerts.length < 2;
      draw();
    }

    // Values changed or new data arrived: redraw the preview with the simulated reading and mark the rows.
    function draw() {
      const metric = alertMetricOf(l);
      valLabel.textContent = `${value} ${alertUnit(metric)}`;
      const data = withMetric(lastD, metric, value);
      mini.setPreset(preset);
      mini.setScale(ALERT_PREVIEW);
      mini.setData(data);
      const order = rows.map((r) => r.el._alert);
      const win = activeAlertIndex({ ...l, alerts: order }, data);
      const shadow = shadowedAlerts(order);
      const sorting = list.classList.contains('sorting'); // row heights must not change mid-drag
      rows.forEach((r, i) => {
        r.el.classList.toggle('on', i === win);
        r.el.classList.toggle('dead', shadow[i] >= 0);
        if (sorting) return;
        r.warn.hidden = shadow[i] < 0;
        if (shadow[i] >= 0) r.warn.textContent = `Never wins: alert ${shadow[i] + 1} above it already covers this range`;
      });
    }

    function alertRow(a, unit) {
      const changed = () => (commit(), draw());
      const num = (key) => h('input', {
        type: 'number', class: 'anum', value: a[key], step: 'any',
        onchange: (e) => { const v = parseFloat(e.target.value); if (!Number.isNaN(v)) (a[key] = clampAlert(alertMetricOf(l), v)), changed(); e.target.value = a[key]; },
      });
      const op = h('select', {
        class: 'aop',
        onchange: (e) => { a.op = e.target.value; if (a.op === 'between' && a.b == null) a.b = a.a + 10; commit(); rebuild(); },
      }, ...[['above', 'Above'], ['below', 'Below'], ['between', 'Between']].map(([v, t]) => h('option', { value: v, selected: a.op === v }, t)));
      const colorIn = h('input', {
        type: 'color', class: 'acolor', value: a.color, 'aria-label': 'Alert color', title: 'Color',
        oninput: (e) => ((a.color = e.target.value), changed()),
        onchange: (e) => pushRecentColor(e.target.value),
      });
      const blink = h('button', {
        type: 'button', class: 'aicon blink' + (a.blink ? ' on' : ''), 'aria-label': 'Blink', 'aria-pressed': String(!!a.blink), title: 'Blink',
        onclick: () => { a.blink = !a.blink; blink.classList.toggle('on', a.blink); blink.setAttribute('aria-pressed', String(a.blink)); changed(); },
      }, svgIcon('bolt'));
      const del = h('button', {
        type: 'button', class: 'aicon del', 'aria-label': 'Delete alert', title: 'Delete',
        onclick: () => { l.alerts.splice(l.alerts.indexOf(a), 1); commit(); rebuild(); },
      }, svgIcon('trash'));
      const line = h('div', { class: 'alert-line' },
        h('span', { class: 'adot', title: 'Active now' }),
        h('span', { class: 'grip', title: 'Drag to reorder' }, svgIcon('grip')),
        op, num('a'), a.op === 'between' ? h('span', { class: 'unit' }, '–') : null, a.op === 'between' ? num('b') : null,
        h('span', { class: 'unit' }, unit), colorIn, blink, del);
      const warn = h('div', { class: 'alert-warn', hidden: true });
      const el = h('div', { class: 'alert' }, line, warn);
      el._alert = a;
      return { el, warn };
    }

    // Drag by the grip: the row lifts and follows the pointer while the others slide out of its way (transforms
    // only, the DOM stays put). The badges and the preview follow the new order live; it is saved on release.
    let drag = null;
    list.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest('.grip');
      if (!grip) return;
      const items = rows.map((r) => r.el);
      const el = grip.closest('.alert');
      const from = items.indexOf(el);
      const rects = items.map((r) => r.getBoundingClientRect());
      const step = rects[from].height + (items.length > 1 ? rects[1].top - rects[0].bottom : 0);
      drag = { el, items, from, to: from, rects, step, y0: e.clientY, rows0: rows };
      el.classList.add('lifted');
      list.classList.add('sorting');
      list.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    list.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const { el, items, from, rects, step } = drag;
      // The row stays inside the list, but the target slot follows the pointer itself, so going past either end
      // always reaches the first or last slot (even when rows have different heights).
      const raw = e.clientY - drag.y0;
      const dy = clamp(raw, rects[0].top - rects[from].top, rects.at(-1).bottom - rects[from].bottom);
      el.style.transform = `translateY(${dy}px)`;
      const mid = rects[from].top + rects[from].height / 2 + raw;
      const to = items.filter((r, i) => i !== from && rects[i].top + rects[i].height / 2 < mid).length;
      items.forEach((r, i) => {
        if (i === from) return;
        const shift = from < to && i > from && i <= to ? -step : to < from && i >= to && i < from ? step : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
      if (to === drag.to) return;
      drag.to = to;
      const order = drag.rows0.filter((r, i) => i !== from);
      order.splice(to, 0, drag.rows0[from]);
      rows = order;
      l.alerts = rows.map((r) => r.el._alert);
      draw();
    });
    const endDragRow = () => {
      if (!drag) return;
      drag = null;
      list.classList.remove('sorting');
      l.alerts = rows.map((r) => r.el._alert);
      commit();
      rebuild();
    };
    list.addEventListener('pointerup', endDragRow);
    list.addEventListener('pointercancel', endDragRow);
  }

  // New alerts land where they make sense: an "above" goes before every "above" with a lower threshold.
  function addAlert(l) {
    const [min, max] = alertRange(alertMetricOf(l));
    const aboves = l.alerts.filter((a) => a.op === 'above').map((a) => a.a);
    // round numbers: a 1-2-5 step near a tenth of the range, first threshold at about 60 %
    const raw = (max - min) / 10, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= raw * 0.75);
    const value = aboves.length ? Math.min(max, Math.max(...aboves) + step) : Math.round((min + (max - min) * 0.6) / step) * step;
    const a = { op: 'above', a: value, b: value + step, color: ALERT_COLORS.above, blink: false };
    const i = l.alerts.findIndex((x) => x.op === 'above' && x.a < value);
    l.alerts.splice(i < 0 ? l.alerts.length : i, 0, a);
    commit();
    alertsWin?.rebuild();
  }

  function renderBgProps() {
    const bg = preset.bg;
    propsPanel.innerHTML = '';
    put(propsPanel, h('div', { class: 'card-title with-ico' }, svgIcon('image'), 'Background'));
    if (bg.source === 'none') {
      put(propsPanel, h('p', { class: 'muted' }, 'The background is a plain color. Pick a URL or a file in the “Background” panel to move, scale and rotate it.'));
      return;
    }
    put(propsPanel,
      h('p', { class: 'muted' }, 'Drag in the preview to move it, use the wheel to scale, Shift+drag or the handle to rotate. The controls are for fine-tuning.'),
      h('div', { class: 'grid2' },
        field('Scale', slider(bg, 'scale', 0.1, 4, 0.01)),
        field('Rotation', slider(bg, 'rotate', -180, 180, 1, '°')),
        field('Offset X', slider(bg, 'offsetX', -1, 1, 0.01)),
        field('Offset Y', slider(bg, 'offsetY', -1, 1, 0.01)),
        field('Opacity', slider(bg, 'opacity', 0, 1, 0.01)),
      ),
      h('div', { class: 'row' },
        btn('Reset position', () => (Object.assign(bg, { scale: 1, rotate: 0, offsetX: 0, offsetY: 0 }), commit({ props: true }))),
      ),
    );
  }

  function shapeControls(l) {
    const kind = l.shape || 'rect';
    const picker = h('div', { class: 'seg', role: 'radiogroup' },
      ...SHAPES.map(([k, label]) =>
        h('button', {
          type: 'button', class: 'seg-btn' + (k === kind ? ' on' : ''), 'aria-pressed': String(k === kind),
          onclick: () => { if (k !== kind) (l.shape = k), commit({ list: true, props: true }); },
        }, svgIcon(k), label)));
    if (kind === 'line')
      return [
        field('Shape', picker),
        h('div', { class: 'grid2' },
          field('Length', slider(l, 'w', 1, 480, 1, 'px')),
          field('Thickness', slider(l, 'thickness', 1, 40, 1, 'px')),
          field('Color', color(l, 'fill')),
          field('Ends', select(l, 'cap', [['round', 'Round'], ['square', 'Square']])),
        ),
      ];
    return [
      field('Shape', picker),
      h('div', { class: 'grid2' },
        field('Width', slider(l, 'w', 1, 480, 1, 'px')),
        field('Height', slider(l, 'h', 1, 480, 1, 'px')),
        field('Fill', color(l, 'fill')),
        field('Fill opacity', slider(l, 'fillOpacity', 0, 1, 0.01)),
        field('Border', color(l, 'borderColor')),
        field('Border width', slider(l, 'borderWidth', 0, 30, 1, 'px')),
        kind === 'rect' ? field('Corner radius', slider(l, 'radius', 0, 240, 1, 'px')) : null,
      ),
    ];
  }

  function textControls(l) {
    const weightSel = h('select', { onchange: (e) => { l.weight = Number(e.target.value); commit(); } });
    const fillWeights = () => weightSel.replaceChildren(...weightOptions(l.font, l.weight).map(([v, label]) => h('option', { value: v, selected: v === l.weight }, label)));
    fillWeights();
    const fontPicker = createFontPicker({
      value: l.font,
      onChange: (v) => {
        l.font = v;
        ensureFont(v);
        // if the new font lacks that weight, use the closest one it has
        const avail = availableWeights(v);
        if (avail && !avail.includes(l.weight) && !(l.weight === 700 && Math.max(...avail) < 600))
          l.weight = avail.reduce((a, b) => (Math.abs(b - l.weight) < Math.abs(a - l.weight) ? b : a));
        fillWeights();
        commit();
      },
    });
    return [
      h('div', { class: 'grid2' },
        field(h('span', {}, 'Font ', h('a', { href: 'https://fonts.google.com/', target: '_blank', rel: 'noopener' }, '(Google Fonts)')), fontPicker, 'div'),
        field('Weight', weightSel),
        field('Size', slider(l, 'size', 6, 200, 1, 'px')),
        field('Color', color(l, 'color')),
        field('Letter spacing', slider(l, 'letterSpacing', -10, 30, 0.5, 'px')),
        field('Outline', slider(l, 'strokeWidth', 0, 12, 0.5, 'px')),
        field('Outline color', color(l, 'strokeColor')),
        field('Shadow', slider(l, 'shadow', 0, 40, 1, 'px')),
        field('Shadow color', color(l, 'shadowColor')),
      ),
    ];
  }

  // Weights the font really has. If it only has light ones, a faux bold is offered (the browser thickens it).
  function weightOptions(font, cur) {
    const avail = availableWeights(font) || [100, 200, 300, 400, 500, 600, 700, 800, 900];
    const opts = avail.map((w) => [w, `${w} · ${WEIGHT_NAMES[w] || ''}`.trim()]);
    if (Math.max(...avail) < 600) opts.push([700, '700 · Faux bold']);
    if (!opts.some(([w]) => w === cur)) opts.push([cur, `${cur} · not available in this font`]);
    return opts.sort((a, b) => a[0] - b[0]);
  }

  // ---------- generic controls ----------
  // tag 'div' for compound controls (a <label> would forward clicks to the first input)
  function field(label, control, tag = 'label') {
    if (!control) return null;
    if (control.classList?.contains('color-field')) tag = 'div';
    return h(tag, { class: 'field' }, h('span', { class: 'flabel' }, label), control);
  }
  function text(obj, key, after) {
    return h('input', { type: 'text', value: obj[key] ?? '', oninput: (e) => { obj[key] = e.target.value; commit(); after?.(); } });
  }
  // Color picker + row of recent colors (shared by all pickers).
  function color(obj, key) {
    const input = h('input', {
      type: 'color', value: obj[key] || '#000000',
      oninput: (e) => { obj[key] = e.target.value; commit(); },
      onchange: (e) => pushRecentColor(e.target.value), // when the picker closes
    });
    const row = h('div', { class: 'swatches' });
    row._fill = () => row.replaceChildren(...recentColors.map((c) =>
      h('button', {
        type: 'button', class: 'swatch' + (c === (obj[key] || '').toLowerCase() ? ' on' : ''), style: `background:${c}`, title: c, 'aria-label': c,
        onmousedown: (e) => e.preventDefault(),
        onclick: () => { obj[key] = c; input.value = c; commit(); pushRecentColor(c); },
      })));
    row._fill();
    return h('div', { class: 'color-field' }, input, row);
  }
  function pushRecentColor(c) {
    c = c.toLowerCase();
    recentColors = [c, ...recentColors.filter((x) => x !== c)].slice(0, MAX_RECENT);
    savePref('recentColors', recentColors);
    document.querySelectorAll('.swatches').forEach((r) => r._fill?.());
  }
  function select(obj, key, options, after, cast = (v) => v) {
    return h('select', { onchange: (e) => { obj[key] = cast(e.target.value); commit(); after?.(); } },
      ...options.map(([v, label]) => h('option', { value: v, selected: String(v) === String(obj[key]) }, label)));
  }
  function slider(obj, key, min, max, step, unit = '') {
    const num = h('input', { type: 'number', min, max, step, value: round(obj[key] ?? 0, step), class: 'num' });
    const rng = h('input', { type: 'range', min, max, step, value: obj[key] ?? 0 });
    const set = (v) => { if (Number.isNaN(v)) return; obj[key] = v; commit(); };
    rng.addEventListener('input', () => { num.value = rng.value; set(parseFloat(rng.value)); });
    num.addEventListener('input', () => { rng.value = num.value; set(parseFloat(num.value)); });
    return h('div', { class: 'slider', 'data-key': key }, rng, num, unit ? h('span', { class: 'unit' }, unit) : null);
  }

  // ---------- preview: selection and dragging ----------
  // Layer under the pointer, top to bottom, skipping locked and hidden ones (Figma-style).
  function layerAt(x, y) {
    for (const el of document.elementsFromPoint(x, y)) {
      if (!el.classList.contains('cl-layer')) continue;
      const l = preset.layers.find((q) => q.id === el.dataset.id);
      if (l && !l.locked && l.visible !== false) return l;
    }
    return null;
  }
  const PX = () => preset.size / PREVIEW; // design px per screen px
  function bgCenter() {
    const fr = frame.getBoundingClientRect();
    const bg = preset.bg;
    return { x: fr.left + fr.width * (0.5 + (bg.offsetX || 0)), y: fr.top + fr.height * (0.5 + (bg.offsetY || 0)) };
  }
  const angleTo = (c, e) => (Math.atan2(e.clientY - c.y, e.clientX - c.x) * 180) / Math.PI;
  const wrap180 = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
  const startRotate = (e) => {
    const c = bgCenter();
    return { mode: 'rotate', c, a0: angleTo(c, e), r0: preset.bg.rotate || 0, sx: e.clientX, sy: e.clientY };
  };

  let drag = null;
  rotHandle.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    drag = { ...startRotate(e), moved: true };
    rotHandle.setPointerCapture(e.pointerId);
  });
  rotHandle.addEventListener('pointermove', (e) => onDragMove(e));
  rotHandle.addEventListener('pointerup', () => endDrag());

  frame.addEventListener('pointerdown', (e) => {
    if (routines.isLive()) return; // view only
    const bg = preset.bg;
    // With the background selected, dragging anywhere moves it (or rotates it with Shift);
    // a click without dragging selects whatever is underneath.
    if (selectedId === BG && bg.source !== 'none') {
      drag = e.shiftKey ? startRotate(e) : { mode: 'bg', sx: e.clientX, sy: e.clientY, x: bg.offsetX || 0, y: bg.offsetY || 0 };
      drag.click = { x: e.clientX, y: e.clientY };
    } else {
      const l = layerAt(e.clientX, e.clientY);
      selectLayer(l ? l.id : null);
      if (!l) return;
      drag = { mode: 'layer', l, sx: e.clientX, sy: e.clientY, x: l.x, y: l.y, snap: snapContext(l) };
    }
    frame.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  frame.addEventListener('pointermove', (e) => onDragMove(e));
  frame.addEventListener('pointerup', () => endDrag());

  function onDragMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    if (!drag.moved) return;
    const bg = preset.bg;
    if (drag.mode === 'layer') {
      let nx = drag.x + dx * PX(), ny = drag.y + dy * PX();
      let sx = null, sy = null;
      if (magnet !== e.altKey) ({ sx, sy } = snap(drag.snap, nx, ny));
      else hideGuides();
      // snapped: exact position (may land on a half pixel); free: integer
      drag.l.x = sx ? +sx.pos.toFixed(2) : Math.round(nx);
      drag.l.y = sy ? +sy.pos.toFixed(2) : Math.round(ny);
    } else if (drag.mode === 'resize') {
      resizeMove(drag, e, dx * PX(), dy * PX());
    } else if (drag.mode === 'bg') {
      bg.offsetX = clamp(+(drag.x + dx / PREVIEW).toFixed(3), -1, 1);
      bg.offsetY = clamp(+(drag.y + dy / PREVIEW).toFixed(3), -1, 1);
    } else if (drag.mode === 'rotate') {
      bg.rotate = Math.round(wrap180(drag.r0 + angleTo(drag.c, e) - drag.a0));
    }
    commit();
  }
  // ---------- layer geometry ----------
  const measureCtx = document.createElement('canvas').getContext('2d');
  // Box of an unrotated layer, relative to its center, in design px. The same box is used for selection,
  // handles and snapping. For text it is the ink box (what you see), not the line box, which depending on
  // the font has extra space above and below.
  function localBox(l) {
    const el = renderer.nodeFor(l.id);
    if (!el) return null;
    let W = el.offsetWidth, H = el.offsetHeight;
    const box = { x0: -W / 2, y0: -H / 2, x1: W / 2, y1: H / 2 };
    if (l.type === 'shape') return box;
    const txt = el.textContent;
    if (!txt || txt.includes('\n')) return box;
    measureCtx.font = `${l.weight} ${l.size}px "${l.font}", system-ui, sans-serif`;
    measureCtx.letterSpacing = (l.letterSpacing || 0) + 'px';
    const m = measureCtx.measureText(txt);
    const fa = m.fontBoundingBoxAscent, fd = m.fontBoundingBoxDescent;
    if (!(fa + fd) || !(m.actualBoundingBoxLeft + m.actualBoundingBoxRight)) return box;
    // unrounded measurements, without waiting for the DOM (while resizing with handles the DOM is not updated yet)
    (W = m.width), (H = l.size);
    const base = -H / 2 + (H - (fa + fd)) / 2 + fa; // baseline (line-height: 1)
    const pad = (l.strokeWidth || 0) / 2; // the outline makes the ink wider
    return {
      x0: -W / 2 - m.actualBoundingBoxLeft - pad, x1: -W / 2 + m.actualBoundingBoxRight + pad,
      y0: base - m.actualBoundingBoxAscent - pad, y1: base + m.actualBoundingBoxDescent + pad,
    };
  }
  const rad = (d) => ((d || 0) * Math.PI) / 180;
  // Canvas-axis-aligned box of a rotated layer.
  function worldBox(l, b = localBox(l)) {
    if (!b) return null;
    const a = rad(l.rotate), c = Math.cos(a), s = Math.sin(a);
    const xs = [], ys = [];
    for (const [px, py] of [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]) {
      xs.push(l.x + px * c - py * s);
      ys.push(l.y + px * s + py * c);
    }
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }

  // ---------- snapping ----------
  // Targets: canvas edges and center, plus edges/centers of the other visible layers that fall inside the canvas.
  // Each target has a weight: the higher it is, the closer you must get. That way the canvas (and its center) wins
  // when competing with other layers, and layers only attract when you are really close.
  const SNAP_PX = 6; // tolerance in screen px for the canvas
  const W_CANVAS = 1, W_CENTER = 0.8, W_LAYER = 1.6;
  function snapContext(l) {
    const size = preset.size;
    const inside = (v) => v >= -0.5 && v <= size + 0.5;
    const full = [0, size];
    const canvasT = () => [{ v: 0, w: W_CANVAS, span: full }, { v: size / 2, w: W_CENTER, span: full }, { v: size, w: W_CANVAS, span: full }];
    const tx = canvasT(), ty = canvasT();
    for (const o of preset.layers) {
      if (o.id === l.id || o.visible === false || renderer.nodeFor(o.id)?.style.display === 'none') continue;
      const b = worldBox(o);
      if (!b) continue;
      for (const v of [b.x0, (b.x0 + b.x1) / 2, b.x1]) if (inside(v)) tx.push({ v, w: W_LAYER, span: [b.y0, b.y1] });
      for (const v of [b.y0, (b.y0 + b.y1) / 2, b.y1]) if (inside(v)) ty.push({ v, w: W_LAYER, span: [b.x0, b.x1] });
    }
    const b = worldBox(l) || { x0: l.x, x1: l.x, y0: l.y, y1: l.y };
    // left/center/right edge (and top/center/bottom) relative to the layer position
    return {
      tx, ty,
      ox: [b.x0 - l.x, (b.x0 + b.x1) / 2 - l.x, b.x1 - l.x],
      oy: [b.y0 - l.y, (b.y0 + b.y1) / 2 - l.y, b.y1 - l.y],
    };
  }
  function snapAxis(pos, offs, targets) {
    const thr = SNAP_PX * PX();
    let best = null;
    for (const off of offs)
      for (const t of targets) {
        const d = Math.abs(pos + off - t.v) * t.w;
        if (d <= thr && (!best || d < best.d)) best = { d, pos: t.v - off, line: t.v, span: t.span };
      }
    return best;
  }
  function snap(ctx, nx, ny) {
    const sx = snapAxis(nx, ctx.ox, ctx.tx);
    const sy = snapAxis(ny, ctx.oy, ctx.ty);
    const px = sx ? sx.pos : nx, py = sy ? sy.pos : ny;
    showSnapLine(snapV, sx, [py + ctx.oy[0], py + ctx.oy[2]]);
    showSnapLine(snapH, sy, [px + ctx.ox[0], px + ctx.ox[2]]);
    return { sx, sy };
  }
  // Pink guide: only the segment joining the layer and what it snapped to (the whole canvas if it is the canvas).
  function showSnapLine(el, hit, selfSpan) {
    el.hidden = !hit;
    if (!hit) return;
    const k = PX();
    const a = Math.min(hit.span[0], selfSpan[0]), b = Math.max(hit.span[1], selfSpan[1]);
    Object.assign(el.style, el === snapV
      ? { left: hit.line / k + 'px', top: a / k + 'px', height: (b - a) / k + 'px' }
      : { top: hit.line / k + 'px', left: a / k + 'px', width: (b - a) / k + 'px' });
  }
  const hideGuides = () => ((snapV.hidden = true), (snapH.hidden = true));

  // ---------- resizing with handles ----------
  function startResize(e, hx, hy) {
    const l = selected();
    const b = l && !l.locked && localBox(l);
    if (!b) return;
    e.stopPropagation();
    e.preventDefault();
    drag = {
      mode: 'resize', l, hx, hy, sx: e.clientX, sy: e.clientY, moved: true,
      x: l.x, y: l.y, b, w0: b.x1 - b.x0 || 1, h0: b.y1 - b.y0 || 1,
      s0: { size: l.size, letterSpacing: l.letterSpacing || 0, strokeWidth: l.strokeWidth || 0, shadow: l.shadow || 0, w: l.w, h: l.h },
      snap: snapContext(l),
    };
    frame.setPointerCapture(e.pointerId);
  }
  function resizeMove(d, e, ddx, ddy) {
    const { l, hx, hy, w0, h0, b, s0 } = d;
    const a = rad(l.rotate), c = Math.cos(a), s = Math.sin(a);
    const lx = ddx * c + ddy * s, ly = -ddx * s + ddy * c; // pointer in the layer's axes
    let fx = hx ? (w0 + hx * lx) / w0 : 1;
    let fy = hy ? (h0 + hy * ly) / h0 : 1;
    // text always scales uniformly; shapes only with Shift on a corner
    const uniform = l.type !== 'shape' || (hx && hy && e.shiftKey);
    // fixed point: the opposite corner or side
    const fixX = hx > 0 ? b.x0 : hx < 0 ? b.x1 : 0;
    const fixY = hy > 0 ? b.y0 : hy < 0 ? b.y1 : 0;
    // snapping (unrotated only): the moving edge sticks to targets
    let gx = null, gy = null;
    if (magnet !== e.altKey && !((l.rotate || 0) % 360)) {
      const wfx = d.x + fixX, wfy = d.y + fixY;
      if (hx) gx = snapAxis(wfx + hx * w0 * fx, [0], d.snap.tx);
      if (hy) gy = snapAxis(wfy + hy * h0 * fy, [0], d.snap.ty);
      if (uniform && gx && gy) gx.d <= gy.d ? (gy = null) : (gx = null);
      if (gx) fx = ((gx.line - wfx) * hx) / w0;
      if (gy) fy = ((gy.line - wfy) * hy) / h0;
    }
    if (uniform) {
      const f = gx ? fx : gy ? fy : hx && hy ? (fx * w0 * w0 + fy * h0 * h0) / (w0 * w0 + h0 * h0) : hx ? fx : fy;
      fx = fy = f;
    }
    fx = Math.max(fx, 0.02);
    fy = Math.max(fy, 0.02);
    const exact = !!(gx || gy); // snapped: keep decimals so the edge lands exactly on the guide
    const num = (v) => (exact ? +v.toFixed(2) : Math.round(v));
    if (l.type === 'shape') {
      if (hx) l.w = Math.max(1, num(s0.w * fx));
      if (hy && (l.shape || 'rect') !== 'line') l.h = Math.max(1, num(s0.h * fy));
      fx = l.w / s0.w;
      fy = (l.shape || 'rect') === 'line' ? 1 : l.h / s0.h;
    } else {
      l.size = clamp(num(s0.size * fx), 4, 400);
      const k = l.size / s0.size;
      if (s0.letterSpacing) l.letterSpacing = +(s0.letterSpacing * k).toFixed(2);
      if (s0.strokeWidth) l.strokeWidth = +(s0.strokeWidth * k).toFixed(2);
      if (s0.shadow) l.shadow = +(s0.shadow * k).toFixed(2);
      fx = fy = k;
    }
    // new box (text is measured again: ink does not scale exactly linearly) and a corrected position
    // so the fixed point stays put
    const nb = (l.type !== 'shape' && localBox(l)) || { x0: b.x0 * fx, x1: b.x1 * fx, y0: b.y0 * fy, y1: b.y1 * fy };
    const nfx = hx > 0 ? nb.x0 : hx < 0 ? nb.x1 : 0;
    const nfy = hy > 0 ? nb.y0 : hy < 0 ? nb.y1 : 0;
    const shx = fixX - nfx, shy = fixY - nfy;
    l.x = +(d.x + shx * c - shy * s).toFixed(2);
    l.y = +(d.y + shx * s + shy * c).toFixed(2);
    showSnapLine(snapV, gx, [l.y + nb.y0, l.y + nb.y1]);
    showSnapLine(snapH, gy, [l.x + nb.x0, l.x + nb.x1]);
  }

  function endDrag() {
    if (!drag) return;
    hideGuides();
    const d = drag;
    drag = null;
    if (d.moved) return renderProps();
    // click without drag while the background is selected: select what is underneath
    if (d.click) {
      const l = layerAt(d.click.x, d.click.y);
      selectLayer(l ? l.id : null);
    }
  }

  // Wheel = background scale (only with the background selected)
  let wheelT;
  frame.addEventListener('wheel', (e) => {
    if (routines.isLive() || selectedId !== BG || preset.bg.source === 'none') return;
    e.preventDefault();
    const bg = preset.bg;
    bg.scale = clamp(+((bg.scale || 1) * Math.exp(-e.deltaY * 0.0015)).toFixed(3), 0.1, 4);
    commit();
    clearTimeout(wheelT);
    wheelT = setTimeout(() => renderProps(), 150);
  }, { passive: false });

  addEventListener('keydown', (e) => {
    if (alertsWin) {
      if (e.key === 'Escape') alertsWin.close();
      return; // the alerts window is open: no canvas shortcuts (Delete must not remove the layer behind it)
    }
    if (routines.isOpen()) {
      if (e.key === 'Escape') routines.close();
      return;
    }
    if (routines.isLive()) return;
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    const d = e.shiftKey ? 10 : 1;
    const moves = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
    if (selectedId === BG) {
      if (moves[e.key] && preset.bg.source !== 'none') {
        const bg = preset.bg;
        bg.offsetX = clamp(+((bg.offsetX || 0) + moves[e.key][0] / preset.size).toFixed(3), -1, 1);
        bg.offsetY = clamp(+((bg.offsetY || 0) + moves[e.key][1] / preset.size).toFixed(3), -1, 1);
        commit({ props: true });
        e.preventDefault();
      }
      return;
    }
    const l = selected();
    if (!l) return;
    if (moves[e.key] && !l.locked) {
      l.x += moves[e.key][0];
      l.y += moves[e.key][1];
      commit({ props: true });
      e.preventDefault();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      removeLayer(l.id);
      e.preventDefault();
    }
  });

  function drawSelection() {
    const isBg = selectedId === BG && preset.bg.source !== 'none';
    rotHandle.hidden = !isBg;
    selBox.classList.toggle('bg', isBg);
    if (isBg) {
      // the background can extend past the canvas: mark the whole canvas, with the rotate handle on top
      selBox.hidden = false;
      selBox.classList.remove('locked');
      selBox.dataset.handles = '';
      Object.assign(selBox.style, { left: '0px', top: '0px', width: PREVIEW + 'px', height: PREVIEW + 'px', transform: '' });
      return;
    }
    const l = selected();
    const b = l && l.visible !== false && renderer.nodeFor(l.id)?.style.display !== 'none' && localBox(l);
    if (!b) return (selBox.hidden = true);
    // the box is drawn rotated with the layer, right over its local box (the same one snapping uses)
    const k = PX(), a = rad(l.rotate);
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const wx = l.x + cx * Math.cos(a) - cy * Math.sin(a), wy = l.y + cx * Math.sin(a) + cy * Math.cos(a);
    const w = (b.x1 - b.x0) / k, hh = (b.y1 - b.y0) / k;
    selBox.hidden = false;
    selBox.classList.toggle('locked', !!l.locked);
    selBox.dataset.handles = l.locked ? '' : l.type !== 'shape' ? 'corners' : (l.shape || 'rect') === 'line' ? 'ends' : 'all';
    Object.assign(selBox.style, {
      left: wx / k - w / 2 + 'px', top: wy / k - hh / 2 + 'px', width: w + 'px', height: hh + 'px',
      transform: l.rotate ? `rotate(${l.rotate}deg)` : '',
    });
  }
  // ---------- startup ----------

  function refreshAll({ edit = true } = {}) {
    renderPresetSelect();
    renderPresetBar();
    renderBg();
    renderLayerList();
    renderProps();
    commit({ edit });
  }
  refreshAll({ edit: false });
  checkIncoming();
  addEventListener('hashchange', checkIncoming);
  liveBadge.textContent = hasRealData() ? LIVE_TEXT : DEMO_TEXT;
}

// ---------- DOM helpers ----------
function ibtn(name, title, fn) {
  return h('button', { type: 'button', class: 'ibtn', title, 'aria-label': title, onclick: (e) => { e.stopPropagation(); fn(); } }, svgIcon(name));
}
const put = (el, ...c) => el.append(...c.flat().filter((x) => x !== null && x !== undefined && x !== false));
const clone = (o) => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'preset';
const round = (v, step) => {
  const d = String(step).split('.')[1]?.length || 0;
  return Number(v).toFixed(d);
};
