// Editor side of Routines: the strip under the preset bar, the window where they are edited, and the Editing / Live
// switch of the main preview.
import { BLACK, activePreset, uid } from './state.js';
import { h, btn } from './dom.js';
import { icon } from './icons.js';
import { METRICS, metricById, alertUnit, alertRange, alertValue, alertMatches, clampAlert, withMetric } from './sensors.js';
import {
  createRotation, createRunner, createStack, closeWindow, describe, presetById, readShowing, screenName, SHOWING_KEY, tellWindow, timeMatches,
} from './routines.js';

const SIZE = 200; // preview inside the window
const MIN_EVERY = 5; // seconds
const IDLE = 5 * 60 * 1000; // without touching the editor for this long, it goes back to Live
const BLACK_NOTE = 'Shows a black image. The screen\'s backlight may stay on.';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Same 12/24 h style as the browser's time inputs.
const clockText = (m) => new Date(2026, 0, 1, Math.floor(m / 60), m % 60).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// frame, guide: the main preview and its round guide; size: px of that preview
export function createRoutinesUI({ getState, save, onData, frame, guide, size }) {
  const R = () => getState().routines;
  let lastD = {};
  let win = null; // { draw, close } while the window is open

  // ---------- strip ----------
  const sw = h('button', {
    type: 'button', class: 'switch', role: 'switch', 'aria-label': 'Routines',
    onclick: () => { R().on = !R().on; save(); setLive(R().on); refresh(); },
  });
  const sentence = h('span', { class: 'muted' });
  const strip = h('div', { class: 'rt-strip' },
    icon('route'), h('b', {}, 'Routines'), sw, sentence, h('span', { class: 'grow' }), btn('Edit routines', openWindow));
  function refresh() {
    const r = R(), n = r.rules.length;
    const selected = `“${activePreset(getState()).name}”`;
    const other = r.otherwise === 'black' ? 'shows a black screen'
      : r.otherwise === 'rotate' && r.rotate.length ? `rotates ${plural(r.rotate.length, 'preset')}` : `shows ${selected}`;
    sw.setAttribute('aria-checked', String(r.on));
    sentence.textContent = !r.on ? `Off: your Kraken always shows ${selected}` : `On: ${n ? `${plural(n, 'rule')}, otherwise` : 'no rules,'} ${other}`;
    drawLive();
  }

  // ---------- main preview: Editing (the canvas, as always) or Live (what the Kraken is showing, view only) ----------
  let live = R().on;
  let liveSince = Date.now(), touched = Date.now();
  let shownRev = null;
  const segEdit = h('button', { type: 'button', class: 'seg-btn', onclick: () => setLive(false) });
  const segLive = h('button', { type: 'button', class: 'seg-btn', onclick: () => setLive(true) }, h('span', { class: 'rt-dot' }), 'Live');
  const liveMsg = h('div', { class: 'muted rt-msg' });
  const liveBar = h('div', { class: 'rt-livebar' }, h('div', { class: 'seg' }, segEdit, segLive), liveMsg);
  const liveBox = h('div', { class: 'rt-live' });
  const liveStack = createStack(liveBox);
  liveStack.setScale(size);
  const runner = createRunner(); // used when there is no Kraken to ask (regular browser)
  frame.insertBefore(liveBox, guide);

  const isLive = () => R().on && live;
  function setLive(v) {
    touched = Date.now();
    if (v === live) return;
    live = v;
    liveSince = Date.now();
    shownRev = null;
    beat();
    drawLive();
  }
  function drawLive() {
    const state = getState(), on = isLive();
    liveBar.hidden = !R().on;
    liveBox.hidden = !on;
    frame.classList.toggle('rt-islive', on);
    segEdit.textContent = `Editing “${activePreset(state).name}”`;
    segEdit.classList.toggle('on', !live);
    segLive.classList.toggle('on', live);
    segEdit.setAttribute('aria-pressed', String(!live));
    segLive.setAttribute('aria-pressed', String(live));
    if (!on) {
      runner.pause();
      liveMsg.textContent = 'Your Kraken shows the preset you are editing.';
      return;
    }
    const kraken = readShowing();
    let d;
    if (kraken) {
      if (kraken.rev !== state.rev || kraken.rule >= R().rules.length) return; // it has not seen the last change yet
      d = describe(state, kraken.rule, kraken.turn);
    } else if (Date.now() - liveSince < 600) return; // give it a moment to answer
    else d = runner.step(state, lastD);
    if (shownRev !== state.rev) (shownRev = state.rev), liveStack.update(state.presets);
    liveStack.show(d.show, d.next);
    liveMsg.replaceChildren('Same as your Kraken: ', h('b', {}, screenName(state, d.show)), ` · ${d.why}`);
  }
  // Tells the Kraken that this window is open (and whether a preset is being edited). Not while hidden, in case CAM
  // hides the window instead of closing it: then the Kraken goes back to the routines by itself.
  function beat() {
    if (R().on && document.visibilityState === 'visible') tellWindow(!live);
    else closeWindow();
  }
  setInterval(() => {
    if (R().on && !live && Date.now() - touched > IDLE) setLive(true);
    beat();
    drawLive();
  }, 1000);
  setTimeout(drawLive, 650);
  beat();
  document.addEventListener('visibilitychange', beat);
  addEventListener('pagehide', closeWindow);
  addEventListener('storage', (e) => e.key === SHOWING_KEY && drawLive());
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel'])
    addEventListener(ev, () => (touched = Date.now()), { capture: true, passive: true });
  onData((d) => {
    lastD = d || {};
    liveStack.setData(lastD);
    win?.draw();
  });

  // ---------- window ----------
  function openWindow() {
    if (win) return;
    const sim = { time: 15 * 60 }; // simulated readings: 'time' (minutes) or a metric id
    const rotation = createRotation();
    const preview = h('div', { class: 'alerts-preview rt-preview' });
    const shots = createStack(preview, {
      // clocks follow "Try a time"
      now: () => {
        const d = new Date();
        if (R().rules.some((r) => r.type === 'time')) d.setHours(Math.floor(sim.time / 60), sim.time % 60);
        return d;
      },
    });
    shots.setScale(SIZE);
    shots.update(getState().presets);
    const why = h('div', { class: 'rt-why' });
    const sims = h('div', { class: 'rt-sims' });
    const list = h('div', { class: 'alert-list' });
    const hint = h('p', { class: 'muted small' }, 'First match wins, top to bottom · drag ', icon('grip'), ' to reorder');
    const other = h('div', { class: 'rt-other' });
    const closeBtn = h('button', { type: 'button', class: 'aicon close', 'aria-label': 'Close', title: 'Close', onclick: () => close() }, icon('x'));
    const back = h('div', { class: 'modal-back' },
      h('div', { class: 'modal', role: 'dialog', 'aria-label': 'Routines' },
        h('div', { class: 'modal-head' }, icon('route'), h('b', {}, 'Routines'),
          h('span', { class: 'muted' }, '· Choose which preset your Kraken shows'), h('span', { class: 'grow' }), closeBtn),
        h('div', { class: 'modal-body' },
          h('div', { class: 'alerts-left' }, preview, why, sims),
          h('div', { class: 'alerts-right' }, hint, list,
            h('div', { class: 'row' },
              btn('+ Sensor rule', () => add({ type: 'sensor', metric: 'cpu_temp', op: 'above', a: 80, b: 90 })),
              btn('+ Time rule', () => add({ type: 'time', from: '22:00', to: '07:00' }))),
            other))));
    back.addEventListener('pointerdown', (e) => e.target === back && close());
    document.body.append(back);
    const timer = setInterval(() => draw(), 500);
    win = { draw, close };
    rebuild();
    closeBtn.focus();

    function close() {
      clearInterval(timer);
      shots.destroy();
      back.remove();
      win = null;
    }
    function changed() {
      save();
      refresh();
      draw();
    }
    // Structure changed (rule added, removed, reordered or of another kind): rebuild the controls.
    function rebuild() {
      list.replaceChildren(...R().rules.map(ruleRow));
      hint.hidden = R().rules.length < 2;
      buildSims();
      buildOther();
      draw();
    }
    function restructure() {
      save();
      refresh();
      rebuild();
    }
    function add(rule) {
      const { presets } = getState(), active = activePreset(getState());
      R().rules.push({ id: uid(), ...rule, show: (presets.find((p) => p !== active) || active).id });
      restructure();
    }

    // One slider per thing the rules look at: a single one for the time and one per distinct sensor.
    function buildSims() {
      const keys = [...new Set(R().rules.map((r) => (r.type === 'time' ? 'time' : r.metric)))];
      sims.replaceChildren(...keys.flatMap((k) => {
        const time = k === 'time';
        const [min, max] = time ? [0, 1435] : alertRange(k);
        sim[k] ??= Math.round(Math.min(max, Math.max(min, alertValue(k, lastD) ?? (min + max) / 2)));
        const val = h('span', { class: 'sim-val' });
        const show = () => (val.textContent = time ? clockText(sim.time) : `${sim[k]} ${alertUnit(k)}`);
        const label = `Try a ${time ? 'time' : metricById(k).label}`;
        const range = h('input', {
          type: 'range', min: String(min), max: String(max), step: time ? '5' : '1', value: String(sim[k]), 'aria-label': label,
          oninput: (e) => { sim[k] = +e.target.value; show(); draw(); },
        });
        show();
        return [h('div', { class: 'flabel' }, label), h('div', { class: 'sim-row' }, range, val)];
      }), ...(keys.length ? [h('small', { class: 'muted' }, 'Only in this preview.')] : []));
    }

    // The black screen is built in, not a preset: own group, in parentheses and muted italics.
    function showSelect(r) {
      return h('select', {
        class: 'rt-show' + (r.show === BLACK ? ' builtin' : ''), 'aria-label': 'What to show',
        onchange: (e) => { r.show = e.target.value; restructure(); },
      },
        h('optgroup', { label: 'Your presets' }, ...getState().presets.map((p) => h('option', { value: p.id, selected: p.id === r.show }, p.name))),
        h('optgroup', { label: 'Built in' }, h('option', { value: BLACK, selected: r.show === BLACK }, '(Black screen)')));
    }

    function sensorCondition(r) {
      const num = (key) => h('input', {
        type: 'number', class: 'anum', step: 'any', value: String(r[key]), 'aria-label': 'Value',
        onchange: (e) => {
          const v = parseFloat(e.target.value);
          if (!Number.isNaN(v)) r[key] = clampAlert(r.metric, v);
          e.target.value = r[key];
          changed();
        },
      });
      const groups = [...new Set(METRICS.map((m) => m.group))];
      const metric = h('select', {
        class: 'rt-metric', 'aria-label': 'Sensor',
        onchange: (e) => {
          const unit = alertUnit(r.metric);
          r.metric = e.target.value;
          if (alertUnit(r.metric) !== unit) { // the old limit means nothing in another unit: start from a sensible one
            const [min, max] = alertRange(r.metric);
            r.a = Math.round(min + (max - min) * 0.7);
            r.b = Math.round(min + (max - min) * 0.85);
          }
          restructure();
        },
      }, ...groups.map((g) => h('optgroup', { label: g },
        ...METRICS.filter((m) => m.group === g).map((m) => h('option', { value: m.id, selected: m.id === r.metric }, m.label)))));
      const op = h('select', { class: 'aop', 'aria-label': 'Condition', onchange: (e) => { r.op = e.target.value; restructure(); } },
        ...[['above', 'Above'], ['below', 'Below'], ['between', 'Between']].map(([v, t]) => h('option', { value: v, selected: v === r.op }, t)));
      const between = r.op === 'between';
      return [metric, op, num('a'), between ? h('span', { class: 'unit' }, '–') : null, between ? num('b') : null,
        h('span', { class: 'unit' }, alertUnit(r.metric))];
    }
    function timeCondition(r) {
      const time = (key, label) => h('input', {
        type: 'time', class: 'rt-time', value: r[key], 'aria-label': label,
        onchange: (e) => { if (e.target.value) (r[key] = e.target.value), changed(); },
      });
      return [h('span', { class: 'rt-clock' }, icon('clock')), time('from', 'From'), h('span', { class: 'unit' }, 'to'), time('to', 'To')];
    }
    function ruleRow(r) {
      const el = h('div', { class: 'alert' },
        h('div', { class: 'alert-line' },
          h('span', { class: 'adot' }), h('span', { class: 'grip', title: 'Drag to reorder' }, icon('grip')),
          ...(r.type === 'time' ? timeCondition(r) : sensorCondition(r)),
          h('span', { class: 'rt-then' }, h('span', { class: 'unit' }, 'show'), showSelect(r),
            h('button', {
              type: 'button', class: 'aicon del', 'aria-label': 'Delete rule', title: 'Delete',
              onclick: () => { R().rules.splice(R().rules.indexOf(r), 1); restructure(); },
            }, icon('trash')))),
        r.show === BLACK ? h('div', { class: 'rt-note' }, BLACK_NOTE) : null);
      el._rule = r;
      return el;
    }

    // Rules: drag by the grip. The order is applied live and saved on release.
    let dragged = null;
    list.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest('.grip');
      if (!grip) return;
      dragged = grip.closest('.alert');
      dragged.classList.add('lifted');
      list.classList.add('sorting');
      list.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    list.addEventListener('pointermove', (e) => {
      if (!dragged) return;
      const before = [...list.children].find((c) => {
        const b = c.getBoundingClientRect();
        return c !== dragged && e.clientY < b.top + b.height / 2;
      });
      if (before ? dragged.nextSibling === before : list.lastChild === dragged) return;
      if (before) before.before(dragged);
      else list.append(dragged);
      R().rules = [...list.children].map((c) => c._rule);
      draw();
    });
    const dropRule = () => {
      if (!dragged) return;
      dragged = null;
      list.classList.remove('sorting');
      restructure();
    };
    list.addEventListener('pointerup', dropRule);
    list.addEventListener('pointercancel', dropRule);

    function buildOther() {
      const r = R(), rotate = r.otherwise === 'rotate';
      const redo = () => (save(), refresh(), buildOther(), draw());
      const mode = h('select', { class: 'rt-mode', 'aria-label': 'When no rule matches', onchange: (e) => { r.otherwise = e.target.value; redo(); } },
        ...[['selected', 'Show the selected preset'], ['rotate', 'Rotate presets'], ['black', 'Show a black screen']]
          .map(([v, t]) => h('option', { value: v, selected: v === r.otherwise }, t)));
      const every = h('input', {
        type: 'number', class: 'anum', min: String(MIN_EVERY), value: String(r.every), 'aria-label': 'Seconds',
        onchange: (e) => { r.every = Math.max(MIN_EVERY, Math.round(+e.target.value) || MIN_EVERY); e.target.value = r.every; changed(); },
      });
      const head = h('div', { class: 'row' }, h('span', { class: 'adot' }), h('span', {}, r.rules.length ? 'When no rule matches' : 'With no rules'), mode,
        rotate ? h('span', { class: 'unit' }, 'every') : null, rotate ? every : null, rotate ? h('span', { class: 'unit' }, 's') : null);
      if (!rotate) {
        const note = r.otherwise === 'black' ? BLACK_NOTE : `Current preset: “${activePreset(getState()).name}”`;
        return other.replaceChildren(head, h('p', { class: 'muted small' }, note));
      }
      const chips = h('div', { class: 'row rt-chips' }, ...r.rotate.map((id, i) => {
        const { name } = presetById(getState(), id);
        return h('button', { type: 'button', class: 'rt-chip', 'data-id': id, 'aria-label': `${i + 1}: ${name}. Remove from the rotation` },
          h('span', { class: 'rt-n' }, String(i + 1)), h('span', { class: 'rt-name' }, name));
      }));
      sortableChips(chips, (ids) => { r.rotate = ids; redo(); });
      const rest = getState().presets.filter((p) => !r.rotate.includes(p.id)).map((p) =>
        h('button', { type: 'button', class: 'rt-chip add', onclick: () => { r.rotate.push(p.id); redo(); } }, h('span', { class: 'rt-name' }, '+ ' + p.name)));
      other.replaceChildren(head, ...(r.rotate.length ? [chips] : []), ...(rest.length ? [h('div', { class: 'row' }, ...rest)] : []),
        h('p', { class: 'muted small' }, 'Click to add or remove · drag to reorder'));
    }

    // Draws the preview with the simulated readings and marks what is active.
    function draw() {
      const state = getState(), r = R();
      const rule = r.rules.findIndex((x) => (x.type === 'time' ? timeMatches(x, sim.time) : alertMatches(x, sim[x.metric])));
      let turn = 0;
      if (rule < 0 && r.otherwise === 'rotate') turn = rotation.step(r.rotate, r.every);
      else rotation.pause();
      const d = describe(state, rule, turn);
      let data = lastD;
      for (const m of new Set(r.rules.filter((x) => x.type === 'sensor').map((x) => x.metric))) data = withMetric(data, m, sim[m]);
      shots.setData(data);
      shots.show(d.show, d.next);
      why.replaceChildren(h('b', {}, screenName(state, d.show)), h('span', { class: 'muted' }, capital(d.why)));
      [...list.children].forEach((el, i) => el.classList.toggle('on', i === rule));
      other.classList.toggle('on', rule < 0);
      other.querySelectorAll('.rt-chip[data-id]').forEach((c) => c.classList.toggle('now', rule < 0 && c.dataset.id === d.show));
    }
  }

  return { strip, liveBar, refresh, isLive, edit: () => setLive(false), isOpen: () => !!win, close: () => win?.close() };
}

// Numbered chips: a click removes one, dragging more than 4 px reorders them. `done` gets the new list of ids.
function sortableChips(box, done) {
  let d = null;
  const ids = () => [...box.children].map((c) => c.dataset.id);
  box.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.rt-chip');
    if (!el || e.button) return;
    d = { el, x: e.clientX, y: e.clientY, moved: false };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener('pointermove', (e) => {
    if (!d || (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4)) return;
    d.moved = true;
    d.el.classList.add('lifted');
    const over = [...box.children].find((c) => {
      const r = c.getBoundingClientRect();
      return c !== d.el && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom;
    });
    if (!over) return;
    const r = over.getBoundingClientRect(), all = [...box.children];
    const forward = all.indexOf(over) > all.indexOf(d.el);
    // swap only past the middle of the other chip, so chips of different widths don't jump back and forth
    if (forward !== e.clientX > r.left + r.width / 2) return;
    if (forward) over.after(d.el);
    else over.before(d.el);
    [...box.children].forEach((c, i) => (c.querySelector('.rt-n').textContent = i + 1));
  });
  const end = (e) => {
    if (!d) return;
    const { el, moved } = d;
    d = null;
    el.classList.remove('lifted');
    if (moved) done(ids());
    else if (e.type === 'pointerup') done(ids().filter((id) => id !== el.dataset.id));
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  // keyboard (Enter or Space); pointer clicks were handled above
  box.addEventListener('click', (e) => {
    const el = e.detail === 0 && e.target.closest('.rt-chip');
    if (el) done(ids().filter((id) => id !== el.dataset.id));
  });
}
