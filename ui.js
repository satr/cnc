// SPDX-License-Identifier: Apache-2.0
'use strict';
const byId = id => document.getElementById(id);
const letters = ['X', 'Y', 'Z'];
const axisRows = letters.map((axis, index) => {
  const row = byId('axes').insertRow();
  row.insertCell().textContent = axis;
  const start = document.createElement('input');
  const gap = document.createElement('input');
  for (const [field, label, value] of [[start, 'preset', 0], [gap, 'gap', index === 1 ? 0.1 : 0]]) {
    field.type = 'text';
    field.inputMode = 'decimal';
    field.required = true;
    field.value = value;
    field.setAttribute('aria-label', axis + ' ' + label);
    row.insertCell().append(field);
  }
  const preload = document.createElement('select');
  preload.setAttribute('aria-label', axis + ' preset approach');
  preload.add(new Option('Positive', '1'));
  preload.add(new Option('Negative', '-1'));
  row.insertCell().append(preload);
  return {start, gap, preload};
});
const viewNames = {front:'Front (XZ)', top:'Top (XY)', right:'Right (YZ)', orbit:'3D orbit'};
const viewModes = Object.keys(viewNames);
const themeButton = byId('theme');
function readPalette() {
  const root = document.documentElement;
  const dark = root.dataset.theme === 'dark';
  themeButton.textContent = dark ? '☀ Light' : '☾ Dark';
  themeButton.setAttribute('aria-pressed', String(dark));
  const style = getComputedStyle(root);
  return Object.fromEntries(['ink', 'blue', 'green', 'orange', 'purple', 'error'].map(name =>
    [name, style.getPropertyValue('--' + name).trim()]));
}
let palette = readPalette();
const axisColor = axis => [palette.error, palette.green, palette.blue][axis];
const toolRotationIds = ['tool-rotation-x', 'tool-rotation-y', 'tool-rotation-z'];
const fields = ['line-numbers', 'line-descriptions', 'command-set', 'save-extension', 'rapid', 'speed', 'mechanics', 'grid-x', 'grid-y', 'grid-z', 'axis-arrows', 'tool', 'show-status', 'machine-enabled', 'machine-mode',
  'grid-step', 'tool-direction', 'show-thread', 'thread-drive', 'show-programmed-path', 'show-calculated-path', 'show-physics-path', ...toolRotationIds];
let storage;
try { storage = globalThis.localStorage; } catch { /* Local storage may be disabled. */ }
const disclaimer = byId('use-disclaimer');
const disclaimerKey = 'cnc-simulator-educational-use';
let acceptedDisclaimer = false;
try {
  acceptedDisclaimer = [disclaimerKey, disclaimerKey + '-v2', disclaimerKey + '-v1']
    .some(key => storage?.getItem(key) === 'accepted');
  if (acceptedDisclaimer) storage.setItem(disclaimerKey, 'accepted');
} catch { /* Storage is optional. */ }
if (!acceptedDisclaimer) {
  const agreement = byId('accept-disclaimer');
  const proceed = byId('continue-to-simulator');
  agreement.checked = false;
  proceed.disabled = true;
  agreement.addEventListener('change', () => { proceed.disabled = !agreement.checked; });
  disclaimer.addEventListener('cancel', event => event.preventDefault());
  disclaimer.querySelector('form').addEventListener('submit', event => {
    if (!agreement.checked) {
      event.preventDefault();
      return;
    }
    try { storage?.setItem(disclaimerKey, 'accepted'); } catch { /* Continue without remembering it. */ }
  });
  disclaimer.showModal();
}
const restored = DdcsSettings.load(storage);
let imperial = restored.units === 'imperial';
const unit = () => imperial ? 'in' : 'mm';
const unitCode = () => imperial ? 'G20' : 'G21';
const unitText = text => imperial ? text.replace(/in mm\b/g, 'in inches').replace(/\bmm\b/g, 'in')
  .replace('(kg)', '(lb)').replace('(N·m)', '(lbf·in)').replace('(N)', '(lbf)') : text;
const distance = n => imperial ? n / CncUnits.inch : n;
const displayNumber = n => CncUnits.format(distance(n), imperial ? 6 : 5);
const controlValues = new WeakMap();

// Preserve the exact canonical value until the user actually edits a rounded display.
function setMeasure(control, raw, kind = 'length') {
  const value = String(raw);
  control.value = CncUnits.display(value.replace(',', '.'), imperial, kind);
  controlValues.set(control, {value, shown: control.value, kind});
}
function readMeasure(control) {
  const record = controlValues.get(control);
  if (!record) return control.value;
  return record.shown === control.value ? record.value : CncUnits.canonical(control.value, imperial, record.kind);
}
function measure(control) {
  return DdcsSettings.decimal(readMeasure(control));
}
const setupControls = [byId('rapid'), byId('grid-step'), ...axisRows.flatMap(row => [row.start, row.gap])];
const dimensionless = new Set(['angle', 'sweep', 'facingAngle', 'count', 'starts', 'rpm']);
byId('units').value = imperial ? 'imperial' : 'metric';
const compact = window.matchMedia('(max-width: 760px)');
const drawerIds = ['program-panel', 'setup-panel', 'configuration-panel'];
const machineProfiles = [];
if (Array.isArray(restored.machineProfiles)) {
  for (const profile of restored.machineProfiles) {
    try { machineProfiles.push(CncMachine.validate(profile)); } catch { /* Skip invalid saved profiles. */ }
  }
}
if (!machineProfiles.length) machineProfiles.push(CncMachine.sampleProfile);
let machineIndex = Number.isInteger(restored.machineIndex) && machineProfiles[restored.machineIndex] ? restored.machineIndex : 0;
const primitiveSettings = restored.primitives && typeof restored.primitives === 'object' ? restored.primitives : {};
let activeView = Number.isInteger(restored.activeView) && viewModes[restored.activeView] ?
  restored.activeView : viewModes.indexOf('top');
let result, worldLow, worldHigh, grid, toolHeight, toolShape, currentTime = 0, frame = null, lastFrame;
let showProgress = false;
let previewRequest = 0;
let fileHandle;
const panels = viewModes.map(createPanel);

function showActiveView() {
  panels.forEach((panel, index) => panel.article.classList.toggle('active-view', index === activeView));
}

function persist() {
  const values = Object.fromEntries(fields.map(id => {
    const control = byId(id);
    return [id, control.type === 'checkbox' ? control.checked : readMeasure(control)];
  }));
  DdcsSettings.store(storage, {
    units: imperial ? 'imperial' : 'metric', values, machineProfiles, machineIndex, configuration, mode: studio.dataset.mode, primitives: primitiveSettings, primitiveType: byId('primitive-type').value, editorWidth: Number(byId('editor-splitter').getAttribute('aria-valuenow')), time: currentTime, activeView, details: byId('reversal-details').open,
    drawers: Object.fromEntries(drawerIds.map(id => [id, byId(id).open])),
    compactDrawers: compact.matches,
    axes: axisRows.map(({start, gap, preload}) => [readMeasure(start), readMeasure(gap), preload.value]),
    views: panels.map(({select, yaw, pitch, metricMode, visibleMetricMode}) =>
      [select.value, yaw, pitch, metricMode.value, visibleMetricMode])
  });
}
function restore() {
  for (const id of fields) {
    const control = byId(id);
    const value = restored.values?.[id];
    if (control.type === 'checkbox' && typeof value === 'boolean') control.checked = value;
    else if (typeof value === 'string' && (!control.options || Array.from(control.options).some(option => option.value === value))) {
      control.value = value;
    }
  }
  axisRows.forEach(({start, gap, preload}, index) => {
    const saved = restored.axes?.[index];
    if (!Array.isArray(saved)) return;
    if (typeof saved[0] === 'string') start.value = saved[0];
    if (typeof saved[1] === 'string') gap.value = saved[1];
    if (saved[2] === '1' || saved[2] === '-1') preload.value = saved[2];
  });
  panels.forEach((panel, index) => {
    const saved = restored.views?.[index];
    if (!Array.isArray(saved)) return;
    if (viewModes.includes(saved[0])) panel.select.value = saved[0];
    if (Number.isFinite(saved[1])) panel.yaw = saved[1];
    if (Number.isFinite(saved[2])) panel.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, saved[2]));
    panel.visibleMetricMode = saved[3] === 'peaks' || (saved[3] === 'hidden' && saved[4] === 'peaks') ?
      'peaks' : 'current';
    panel.metricMode.value = saved[3] === 'hidden' ? 'hidden' : panel.visibleMetricMode;
    panel.projection = panel.select.value;
    panel.canvas.classList.toggle('orbit', panel.projection === 'orbit');
  });
  byId('reversal-details').open = restored.details === true;
  for (const id of drawerIds) {
    const saved = restored.compactDrawers === compact.matches ? restored.drawers?.[id] : undefined;
    byId(id).open = typeof saved === 'boolean' ? saved : false;
  }
  showActiveView();

}

function createPanel(view, index) {
  const panel = document.createElement('article');
  panel.id = 'viewport-' + (index + 1);
  const controls = document.createElement('header');
  const select = document.createElement('select');
  const reset = document.createElement('button');
  const canvas = document.createElement('canvas');
  const label = 'View ' + (index + 1);
  select.setAttribute('aria-label', label + ' projection');
  for (const [mode, title] of Object.entries(viewNames)) select.add(new Option(title, mode));
  select.value = view;
  reset.type = 'button';
  reset.textContent = 'Reset view';
  canvas.width = 600;
  canvas.height = 380;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', label + ' toolpath. Use arrow keys to rotate 3D.');
  controls.append(select, reset);
  const metrics = document.createElement('div');
  metrics.className = 'view-metrics';
  const command = document.createElement('p');
  const description = document.createElement('p');
  const metricMode = document.createElement('select');
  metricMode.setAttribute('aria-label', label + ' metrics');
  metricMode.add(new Option('Current', 'current'));
  metricMode.add(new Option('Peaks', 'peaks'));
  metricMode.add(new Option('Hide status', 'hidden'));
  const table = document.createElement('table');
  const heading = table.createTHead().insertRow();
  for (const text of ['Value', 'X', 'Y', 'Z', 'A', '|XYZ|']) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = text;
    heading.append(cell);
  }
  const body = table.createTBody();
  const values = ['Position (mm)', 'Velocity (mm/s)', 'Accel. (mm/s²)'].map(text => {
    const row = body.insertRow();
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = text;
    row.append(label);
    return Array.from({length: 5}, () => row.insertCell());
  });
  const note = document.createElement('small');
  const status = document.createElement('div');
  const readings = document.createElement('div');
  readings.append(table, note);
  readings.className = 'readings';
  status.append(metricMode, readings);
  metrics.append(command, description, status);
  panel.append(controls, canvas, metrics);
  byId('views').append(panel);
  const state = {article:panel, canvas, select, projection:view, metrics, status, command, description, metricMode, readings, values, note, visibleMetricMode: 'current', yaw: Math.PI / 4, pitch: Math.PI / 6, drag: null};
  metricMode.addEventListener('change', () => {
    if (metricMode.value !== 'hidden') state.visibleMetricMode = metricMode.value;
    draw(state);
    persist();
  });
  function rotate(dx, dy) {
    state.yaw += dx / 150;
    state.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, state.pitch + dy / 150));
    rebuild(state);
    draw(state);
  }
  select.addEventListener('change', () => {
    // In single view, reuse the existing projection and its camera settings.
    const target = panels.findIndex(other => other !== state && other.select.value === select.value);
    if (target >= 0 && (compact.matches || !byId('workspace').classList.contains('multiple'))) {
      select.value = state.projection;
      activeView = target;
      showActiveView();
      draw(panels[target]);
      panels[target].select.focus({preventScroll: true});
    } else {
      state.projection = select.value;
      canvas.classList.toggle('orbit', select.value === 'orbit');
      rebuild(state);
      draw(state);
    }
    persist();
  });
  reset.addEventListener('click', () => {
    Object.assign(state, {yaw:Math.PI / 4, pitch:Math.PI / 6});
    rebuild(state);
    draw(state);
    persist();
  });
  canvas.classList.toggle('orbit', view === 'orbit');
  canvas.addEventListener('pointerdown', event => {
    if (select.value !== 'orbit') return;
    state.drag = [event.clientX, event.clientY];
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!state.drag) return;
    rotate(event.clientX - state.drag[0], event.clientY - state.drag[1]);
    state.drag = [event.clientX, event.clientY];
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, () => {
      if (state.drag) persist();
      state.drag = null;
    });
  }
  canvas.addEventListener('keydown', event => {
    const arrows = {ArrowLeft:[-10,0], ArrowRight:[10,0], ArrowUp:[0,-10], ArrowDown:[0,10]};
    if (select.value !== 'orbit' || !arrows[event.key]) return;
    event.preventDefault();
    rotate(...arrows[event.key]);
    persist();
  });
  return state;
}
function previewPaths() {
  if (!result) return [];
  const paths = [];
  const physicalTrack = result.physics ? result.samples : result.physicsPartial;
  if (physicalTrack?.length > 1 && byId('show-physics-path').checked) {
    paths.push({name: 'physics', samples: physicalTrack, field: 'table', color: palette.orange, dash: [],
      partial: !result.physics});
  }
  if (result.calculated && byId('show-calculated-path').checked) {
    paths.push({name: 'calculated', samples: result.calculated, field: 'table', color: palette.purple, dash: [8, 3]});
  }
  if (byId('show-programmed-path').checked) {
    paths.push({name: 'programmed', samples: result.calculated || result.samples,
      field: 'command', color: palette.blue, dash: paths.length ? [3, 5] : []});
  }
  return paths;
}
function rebuild(panel) {
  if (!result) { panel.fit = null; return; }
  const paths = previewPaths();
  const project = point => DdcsView.project(point, panel.select.value, panel.yaw, panel.pitch);
  const projected = paths.map(({samples, field}) => samples.map(sample => project(sample[field])));
  const envelope = [];
  for (const x of [worldLow[0], worldHigh[0]]) {
    for (const y of [worldLow[1], worldHigh[1]]) {
      for (const z of [worldLow[2], worldHigh[2]]) envelope.push(project([x, y, z]));
    }
  }
  const gridLines = letters.map((letter, axis) => byId('grid-' + letter.toLowerCase()).checked ?
    DdcsView.planeGrid(axis, grid).map(segment => segment.map(project)) : []);
  const worldOrigin = [0, 0, 0];
  const arrows = byId('axis-arrows').checked ? letters.map((_, axis) => {
    const tip = worldOrigin.slice();
    tip[axis] = Math.max(grid.step * 2, worldHigh[axis]);
    return [project(worldOrigin), project(tip)];
  }) : [];
  const low = [Infinity, Infinity], high = [-Infinity, -Infinity];
  for (const path of [...gridLines.flat(), ...arrows, envelope]) {
    for (const point of path) {
      point.forEach((value, i) => {
        low[i] = Math.min(low[i], value);
        high[i] = Math.max(high[i], value);
      });
    }
  }
  const middle = low.map((value, i) => (value + high[i]) / 2);
  const padding = byId('tool').checked ? Math.max(48, toolMarkerRadius(panel) + 8) : 48;
  const scale = Math.min(Math.max(100, 600 - 2 * padding) / Math.max(high[0]-low[0], 0.001),
    Math.max(100, 356 - 2 * padding) / Math.max(high[1]-low[1], 0.001));
  const transform = point => [300 + (point[0] - middle[0]) * scale, 188 - (point[1] - middle[1]) * scale];
  panel.fit = point => transform(project(point));
  panel.grids = gridLines.map(plane => {
    const shape = new Path2D();
    for (const [start, end] of plane) {
      shape.moveTo(...transform(start));
      shape.lineTo(...transform(end));
    }
    return shape;
  });
  panel.arrows = arrows.map(segment => segment.map(transform));
  panel.pathPoints = projected.map(path => path.map(transform));
  panel.paths = panel.pathPoints.map(path => {
    const shape = new Path2D();
    path.forEach((point, index) => {
      if (index === 0) shape.moveTo(...point);
      else shape.lineTo(...point);
    });
    return shape;
  });
  panel.pathsMetadata = paths;
}
function drawArrow(ctx, [start, end], axis) {
  const angle = Math.atan2(end[1] - start[1], end[0] - start[0]);
  if (Math.hypot(end[0] - start[0], end[1] - start[1]) < 4) return;
  ctx.strokeStyle = ctx.fillStyle = axisColor(axis);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(...start);
  ctx.lineTo(...end);
  ctx.moveTo(end[0] - 8 * Math.cos(angle - 0.45), end[1] - 8 * Math.sin(angle - 0.45));
  ctx.lineTo(...end);
  ctx.lineTo(end[0] - 8 * Math.cos(angle + 0.45), end[1] - 8 * Math.sin(angle + 0.45));
  ctx.stroke();
  ctx.fillText(letters[axis], end[0] + 8 * Math.cos(angle), end[1] + 8 * Math.sin(angle));
}
function toolMarkerRadius(panel) {
  return 26 * panel.canvas.width / (panel.canvas.clientWidth || panel.canvas.width);
}
function drawTool(ctx, panel, point) {
  const tip = panel.fit(point);
  const projectedRim = toolShape.map(vertex => panel.fit(vertex.map((offset, axis) => point[axis] + offset)));
  const radius = Math.max(...projectedRim.map(([x, y]) => Math.hypot(x - tip[0], y - tip[1])));
  // Use a fixed display radius in every projection while keeping the tip on the path.
  const markerRadius = toolMarkerRadius(panel);
  const scale = radius > 0 ? markerRadius / radius : 1;
  const rim = projectedRim.map(([x, y]) => [tip[0] + (x - tip[0]) * scale, tip[1] + (y - tip[1]) * scale]);
  const center = rim.reduce(([x, y], vertex) => [x + vertex[0] / rim.length, y + vertex[1] / rim.length], [0, 0]);
  const dx = center[0] - tip[0], dy = center[1] - tip[1];
  ctx.setLineDash([]);
  ctx.lineWidth = 1.5;
  ctx.fillStyle = 'rgba(190, 216, 236, 0.55)';
  ctx.strokeStyle = palette.ink;
  if (Math.hypot(dx, dy) > 0.01) {
    const edges = rim.slice().sort((a, b) => dx * (a[1] - b[1]) - dy * (a[0] - b[0]));
    ctx.beginPath();
    ctx.moveTo(...tip);
    ctx.lineTo(...edges[0]);
    ctx.lineTo(...edges.at(-1));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  rim.forEach((vertex, index) => {
    if (index === 0) ctx.moveTo(...vertex);
    else ctx.lineTo(...vertex);
  });
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.ink;
  ctx.fillRect(tip[0] - 1, tip[1] - 1, 2, 2);
}
const metricFormat = new Intl.NumberFormat('en-US', {useGrouping: false, maximumFractionDigits: 3});
const inchMetricFormat = new Intl.NumberFormat('en-US', {useGrouping: false, maximumFractionDigits: 5});
const fullMetricFormat = new Intl.NumberFormat('en-US', {useGrouping: false, maximumSignificantDigits: 17});

function drawMetrics(panel, readout) {
  const peaks = panel.metricMode.value === 'peaks';
  const measures = peaks ? ['maxPosition', 'maxVelocity', 'maxAcceleration'] :
    ['position', 'velocity', 'acceleration'];
  measures.forEach((measure, row) => {
    const [x, y, z, magnitude, angle] = readout[measure];
    const readings = [distance(x), distance(y), distance(z), angle, distance(magnitude)];
    panel.values[row].forEach((cell, column) => {
      const value = readings[column];
      const angular = column === 3;
      const formatter = imperial && !angular ? inchMetricFormat : metricFormat;
      const suffix = angular ? ['°', ' °/s', ' °/s²'][row] : '';
      if (value === undefined) {
        cell.textContent = '—';
        cell.title = 'No rotary axis data';
        return;
      }
      const decimal = formatter.format(value);
      cell.textContent = decimal === '-0' ? '0' : decimal;
      cell.title = fullMetricFormat.format(value === 0 ? 0 : value) + suffix;
    });
  });
  panel.note.textContent = (result.physics ? 'Physics motion' : result.mechanics ? 'Calculated motion' : 'Programmed path') +
    (peaks ? ' · Largest absolute values since start.' : ' · |XYZ| is the vector magnitude.') +
    (readout.position.length === 5 ? ' A uses °, °/s and °/s².' : '') +
    ' Acceleration estimated over 0.1 s.';
}
function drawPathProgress(ctx, points, index, tip) {
  ctx.strokeStyle = palette.error;
  ctx.beginPath();
  ctx.moveTo(...tip);
  for (let i = index + 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.stroke();

  ctx.strokeStyle = palette.ink;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i = 1; i <= index; i++) ctx.lineTo(...points[i]);
  ctx.lineTo(...tip);
  ctx.stroke();
}
function updateProgressLegend() {
  const paths = previewPaths();
  const progressPath = paths.find(path => !path.partial);
  const shown = name => paths.some(path => path.name === name) && (!showProgress || progressPath?.name !== name);
  byId('model-legend').hidden = !shown('calculated');
  byId('physics-legend').hidden = !shown('physics');
  byId('command-legend').parentElement.hidden = !shown('programmed');
  byId('command-legend').classList.toggle('dashed', paths.length > 1);
  byId('progress-legend').hidden = !showProgress || !progressPath;
}
function setupThreadOverlay() {
  const source = generated?.thread;
  if (!source || result.cam || source.source !== program.value || !result.synchronized) return;
  const plan = DdcsPrimitives.threadPlan('threadTurn', source.input);
  const {map, signs} = result.rotary?.axes ?? threadAxes();
  const [radial, transverse, axial] = map;
  const center = result.samples[0].command[transverse];
  // Complete a right-handed local frame even when controller axes are swapped.
  const normal = ((radial + 1) % 3 === transverse ? 1 : -1) * signs[0] * signs[2];
  const point = (r, t, z) => {
    const xyz = [];
    xyz[radial] = r * signs[0];
    xyz[transverse] = center + normal * t;
    xyz[axial] = plan.face + z * signs[2];
    return xyz;
  };
  const cuts = new Map(), previousCuts = new Map();
  let last;
  if (result.rotary) {
    for (const {line, cut} of result.rotary.blocks) {
      if (cut) cuts.set(line, cut);
    }
  } else result.lines.forEach(({text, line}) => {
    if (/^G33 /.test(text)) {
      last = plan.paths[cuts.size];
      cuts.set(line, last);
    } else if (last) previousCuts.set(line, last);
  });
  const radius = plan.major / 2;
  for (const [index, mid] of [[radial, 0], [transverse, center]]) {
    worldLow[index] = Math.min(worldLow[index], mid - radius);
    worldHigh[index] = Math.max(worldHigh[index], mid + radius);
  }
  result.thread = {plan, cuts, previousCuts, point, axial, sign: signs[2]};
}

function drawThreadOverlay(ctx, panel, readout) {
  const {plan, cuts, point, axial, sign} = result.thread;
  const project = (r, t, z) => panel.fit(point(r, t, z));
  const cut = cuts.get(readout.line);
  const distance = (plan.face - readout.point.command[axial]) * sign;
  // Hold the last synchronized phase during rapids. Index waits are unknown.
  const phase = cut || result.thread.previousCuts.get(readout.line);
  const advance = phase ? (cut ? distance : plan.length) + phase.shift : 0;
  const rotation = result.rotary ?
    (-sign * readout.point.angle - (plan.right ? 1 : -1) * plan.approach * 360 / plan.lead) * Math.PI / 180 : 0;
  const curves = result.rotary ? DdcsView.threadHelix(plan, 0, 0, rotation) :
    DdcsView.threadHelix(plan, advance, phase?.start);
  const radius = plan.major / 2;
  const ring = Array.from({length: 65}, (_, i) =>
    [radius * Math.cos(Math.PI * i / 32), radius * Math.sin(Math.PI * i / 32)]);
  ctx.save();
  ctx.strokeStyle = palette.ink;
  ctx.globalAlpha = .35;
  ctx.lineWidth = 1;
  for (const z of [0, -plan.length]) {
    ctx.beginPath();
    for (const [r, t] of ring) ctx.lineTo(...project(r, t, z));
    ctx.stroke();
  }
  // The two tangent generators bound the cylinder in any orthographic view.
  const [x, y] = project(0, 0, 0);
  const [u, v] = project(0, 0, -plan.length);
  const side = (r, t) => {
    const [a, b] = project(r, t, 0);
    return (a - x) * (v - y) - (b - y) * (u - x);
  };
  const angle = Math.atan2(side(0, 1), side(1, 0));
  const edge = [radius * Math.cos(angle), radius * Math.sin(angle)];
  const corners = [project(...edge, 0), project(...edge, -plan.length),
    project(-edge[0], -edge[1], -plan.length), project(-edge[0], -edge[1], 0)];
  ctx.fillStyle = palette.ink;
  ctx.globalAlpha = .09;
  ctx.beginPath();
  corners.forEach(p => ctx.lineTo(...p));
  ctx.fill();
  ctx.globalAlpha = .4;
  for (const offset of [0, Math.PI]) {
    const r = radius * Math.cos(angle + offset), t = radius * Math.sin(angle + offset);
    ctx.beginPath();
    ctx.moveTo(...project(r, t, 0));
    ctx.lineTo(...project(r, t, -plan.length));
    ctx.stroke();
  }
  ctx.strokeStyle = palette.purple;
  curves.forEach((curve, start) => {
    const near = new Path2D(), far = new Path2D();
    let previous;
    for (const [r, t, z] of curve) {
      const current = project(r, t, z);
      const depth = t * Math.cos(angle) - r * Math.sin(angle);
      if (previous) {
        const path = (plan.internal ? -depth : depth) >= 0 ? near : far;
        path.moveTo(...previous);
        path.lineTo(...current);
      }
      previous = current;
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.3;
    ctx.globalAlpha = .19;
    ctx.stroke(far);
    ctx.lineWidth = cut?.start === start ? 3 : 2;
    ctx.globalAlpha = cut && cut.start !== start ? .48 : .95;
    ctx.stroke(near);
  });
  if (result.rotary) {
    const angle = -sign * readout.point.angle * Math.PI / 180;
    const mark = project(radius * Math.cos(angle), radius * Math.sin(angle), 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.purple;
    ctx.beginPath();
    ctx.arc(...mark, 4, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}

function draw(panel) {
  const ctx = panel.canvas.getContext('2d');
  ctx.clearRect(0, 0, 600, 380);
  panel.metrics.hidden = !panel.fit;
  panel.status.hidden = !byId('show-status').checked;
  panel.readings.hidden = panel.metricMode.value === 'hidden';
  if (!panel.fit) return;
  const readout = result.readout(currentTime);
  const line = readout.line;
  const sourceLine = line ? result.sourceLines[line - 1] : '';
  const lineLabel = result.rotary ? 'Preview line ' : result.cam ? 'CAM line ' : 'Line ';
  panel.command.textContent = line ? lineLabel + line + ' · ' +
    (result.rotary ? sourceLine.replace(/^; /, '') : sourceLine) : 'Ready';
  panel.description.textContent = line ? result.lines[line - 1].description : '';
  panel.command.title = panel.command.textContent;
  panel.description.title = panel.description.textContent;
  if (!panel.status.hidden && !panel.readings.hidden) drawMetrics(panel, readout);
  ctx.font = '15px system-ui';
  ctx.lineWidth = 0.65;
  ctx.setLineDash([]);
  panel.grids.forEach((plane, axis) => {
    ctx.strokeStyle = axisColor(axis) + '55';
    ctx.stroke(plane);
  });
  if (result.thread && byId('show-thread').checked) drawThreadOverlay(ctx, panel, readout);
  panel.arrows.forEach((segment, axis) => drawArrow(ctx, segment, axis));
  let toolTip;
  const progressIndex = panel.pathsMetadata.findIndex(path => !path.partial);
  for (let index = panel.paths.length - 1; index >= 0; index--) {
    const {samples, field, color, dash, partial} = panel.pathsMetadata[index];
    if (partial) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.stroke(panel.paths[index]);
      if (currentTime > samples.at(-1).time) continue;
    }
    const tipPoint = DdcsView.atTime(samples, currentTime)[field];
    const tip = panel.fit(tipPoint);
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = index === 0 ? 2 : 1.5;
    ctx.setLineDash(dash);
    if (showProgress && index === progressIndex) {
      drawPathProgress(ctx, panel.pathPoints[index], DdcsView.indexAtTime(samples, currentTime), tip);
      ctx.fillStyle = palette.ink;
    } else if (!partial) {
      ctx.stroke(panel.paths[index]);
    }
    ctx.beginPath();
    ctx.arc(...tip, index === 0 ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    toolTip = tipPoint;
  }
  if (byId('tool').checked && toolTip) drawTool(ctx, panel, toolTip);
}
const program = byId('program');
const lineDisplay = byId('program-lines');
let activeLine = 0;
let previewedSource;

function syncProgramScroll() {
  lineDisplay.scrollTop = program.scrollTop;
}

function refreshProgramLines() {
  const numbers = byId('line-numbers').checked;
  const descriptions = byId('line-descriptions').checked;
  const showAnnotations = numbers || descriptions;
  program.parentElement.classList.toggle('editor-only', !showAnnotations);
  lineDisplay.hidden = !showAnnotations;
  splitter.hidden = !showAnnotations;
  activeLine = 0;
  if (!showAnnotations) {
    lineDisplay.replaceChildren();
    return;
  }
  renderCommandLines(lineDisplay, program.value, numbers, descriptions);
  syncProgramScroll();
}

const commandReference = 'https://github.com/satr/cnc/blob/main/docs/en/g-code-details.md#';
const referenceGroups = {
  'linear-motion': ['G0', 'G1', 'G4', 'G61', 'G64', 'G94', 'G95'],
  arcs: ['G2', 'G3', 'G17', 'G18', 'G19'],
  coordinates: ['G7', 'G8', 'G10', 'G15', 'G16', 'G20', 'G21', 'G52', 'G53', 'G54', 'G55', 'G56',
    'G57', 'G58', 'G59', 'G68', 'G69', 'G90', 'G91', 'G92'],
  spindle: ['S', 'G96', 'G97', 'M3', 'M4', 'M5', 'M19'],
  'tools-and-auxiliaries': ['T', 'G40', 'G41', 'G42', 'G43', 'G49', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11'],
  'cycles-and-reference-moves': ['G28', 'G30', 'G31', 'G32', 'G33', 'G73', 'G74', 'G76', 'G80', 'G81',
    'G82', 'G83', 'G84', 'G98', 'G99', 'G128', 'M29', 'M105', 'M106', 'M107', 'M108'],
  'program-flow': ['M0', 'M1', 'M2', 'M30', 'M47', 'M98', 'M99']
};
const referenceTopics = new Map(Object.entries(referenceGroups).flatMap(([topic, codes]) => codes.map(code => [code, topic])));

function linkCommandReference(link, topic) {
  link.href = commandReference + topic;
  link.target = '_blank';
  link.rel = 'noopener';
}

function renderCommandLines(display, source, numbers = false, descriptions = true) {
  const rows = document.createDocumentFragment();
  const ddcsOnly = byId('command-set').value === 'ddcs';
  for (const {line, text, description, unsupported} of DdcsModel.programLines(source, ddcsOnly)) {
    const row = document.createElement('div');
    if (numbers) {
      const number = document.createElement('span');
      number.className = 'line-number';
      number.textContent = line;
      row.append(number);
    }
    if (descriptions) {
      const topics = [...text.matchAll(/([A-Z])([+-]?(?:\d+(?:\.\d*)?|\.\d+))/g)]
        .map(([, address, value]) => referenceTopics.get('ST'.includes(address) ? address : address + Number(value)))
        .filter(Boolean);
      const topic = topics[0];
      const label = document.createElement(topic ? 'a' : 'span');
      if (topic) linkCommandReference(label, topic);
      label.className = 'line-description';
      label.textContent = description + (unsupported ? ' (not supported)' : '');
      label.title = label.textContent;
      label.classList.toggle('unsupported', unsupported);
      row.append(label);
    }
    rows.append(row);
  }
  display.replaceChildren(rows);
}

byId('program-panel').addEventListener('toggle', event => {
  if (event.target.open && activeLine) highlightProgramLine(activeLine, true);
});

function highlightProgramLine(line, reveal = false) {
  if (!reveal && line === activeLine) return;
  lineDisplay.children[activeLine - 1]?.classList.remove('active');
  activeLine = line;
  const row = lineDisplay.children[line - 1];
  if (!row) return;
  row.classList.add('active');
  const top = row.offsetTop;
  if (top < program.scrollTop || top + row.offsetHeight > program.scrollTop + program.clientHeight) {
    program.scrollTop = top - (program.clientHeight - row.offsetHeight) / 2;
  }
  syncProgramScroll();
}

const editorMessage = byId('editor-message');
const editorUndo = byId('editor-undo');
const editorRedo = byId('editor-redo');
const undoStack = [];
const redoStack = [];
let generated = null;
let displayedOrigin = null;
const editorSnapshot = () => ({generated, text: program.value, start: program.selectionStart, end: program.selectionEnd});
let editorState = editorSnapshot();

function refreshEditor() {
  previewRequest++;
  pause();
  refreshProgramLines();
  const virtual = Boolean(generated?.thread?.rotary);
  program.readOnly = virtual;
  byId('save').disabled = virtual || !fileHandle;
  byId('save-as').disabled = virtual;
  for (const id of ['editor-paste', 'editor-cut']) byId(id).disabled = virtual;
  if (displayedOrigin !== generated) {
    displayedOrigin = generated;
    showConfiguration();
  }
  byId('program-error').hidden = true;
  if (program.value !== previewedSource) byId('program-label').textContent = 'Editor changed · reload to preview';
  else byId('program-label').textContent = program.value === program.defaultValue ? 'Example' : '';
  byId('play').disabled = program.value !== previewedSource || !(Number(byId('timeline').max) > 0);
  editorUndo.disabled = undoStack.length === 0;
  editorRedo.disabled = redoStack.length === 0;
  editorMessage.textContent = '';
}

function recordEdit() {
  const snapshot = editorSnapshot();
  if (editorState.text !== snapshot.text) {
    undoStack.push(editorState);
    if (undoStack.length > 50) undoStack.shift();
    redoStack.length = 0;
  }
  editorState = snapshot;
  refreshEditor();
}

function replaceEditor(text, caret, origin = generated) {
  editorState = editorSnapshot();
  generated = origin;
  program.value = text;
  program.setSelectionRange(caret, caret);
  recordEdit();
}

function stepHistory(from, to) {
  const snapshot = from.pop();
  if (!snapshot) return;
  to.push(editorSnapshot());
  generated = snapshot.generated;
  program.value = snapshot.text;
  program.setSelectionRange(snapshot.start, snapshot.end);
  editorState = editorSnapshot();
  refreshEditor();
}

const undoEdit = () => stepHistory(undoStack, redoStack);
const redoEdit = () => stepHistory(redoStack, undoStack);
editorUndo.addEventListener('click', undoEdit);
editorRedo.addEventListener('click', redoEdit);
program.addEventListener('scroll', syncProgramScroll);
program.addEventListener('beforeinput', event => {
  if (event.cancelable && ['historyUndo', 'historyRedo'].includes(event.inputType)) {
    event.preventDefault();
    if (event.inputType === 'historyUndo') undoEdit();
    else redoEdit();
  } else {
    editorState = editorSnapshot();
  }
});
program.addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return;
  event.preventDefault();
  if (key === 'y' || event.shiftKey) redoEdit();
  else undoEdit();
});
program.addEventListener('input', () => {
  if (!program.value || (editorState.start === 0 && editorState.end === editorState.text.length)) generated = null;
  recordEdit();
});

async function clipboardEdit(action) {
  if (program.readOnly && action !== 'copy') return;
  const {text, start, end} = editorSnapshot();
  try {
    if (action === 'paste') {
      const pasted = await navigator.clipboard.readText();
      if (pasted && program.value === text) {
        replaceEditor(text.slice(0, start) + pasted + text.slice(end), start + pasted.length, start === 0 && end === text.length ? null : generated);
      }
    } else {
      if (start === end && action === 'cut') {
        editorMessage.textContent = 'Select text to cut.';
        return;
      }
      await navigator.clipboard.writeText(start === end ? text : text.slice(start, end));
      if (action === 'cut' && program.value === text) replaceEditor(text.slice(0, start) + text.slice(end), start, start === 0 && end === text.length ? null : generated);
      editorMessage.textContent = action === 'cut' ? 'Selection cut.' : 'Copied to clipboard.';
    }
  } catch {
    editorMessage.textContent = 'Clipboard access is unavailable. Use the editor’s keyboard or selection menu.';
  }
}
for (const action of ['copy', 'paste', 'cut']) {
  byId('editor-' + action).addEventListener('click', () => clipboardEdit(action));
}
byId('editor-clear').addEventListener('click', () => {
  if (program.value && window.confirm('Clear the NC editor?')) replaceEditor('', 0, null);
});
byId('editor-default').addEventListener('click', () => {
  if (program.value !== program.defaultValue && window.confirm('Replace the NC text with the default example?')) {
    replaceEditor(program.defaultValue, 0, null);
  }
});
function refreshProgramAnnotations() {
  const line = activeLine;
  refreshProgramLines();
  highlightProgramLine(line);
}

for (const id of ['line-numbers', 'line-descriptions']) {
  byId(id).addEventListener('change', refreshProgramAnnotations);
}
const splitter = byId('editor-splitter');
function updateEditorWidth(width) {
  resizeEditor(splitter, width);
  syncProgramScroll();
}
function resizeEditor(divider, width) {
  const percent = Math.max(25, Math.min(85, Math.round(width)));
  divider.setAttribute('aria-valuenow', percent);
  divider.parentElement.style.setProperty('--editor-ratio', percent / 100);
}
function bindEditorSplitter(divider, resize, commit) {
  function move(event) {
    const box = divider.parentElement.getBoundingClientRect();
    const width = box.width - divider.offsetWidth;
    if (width > 0) resize(100 * (event.clientX - box.left - divider.offsetWidth / 2) / width);
  }
  divider.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    divider.setPointerCapture(event.pointerId);
    move(event);
  });
  divider.addEventListener('pointermove', event => {
    if (divider.hasPointerCapture(event.pointerId)) move(event);
  });
  divider.addEventListener('lostpointercapture', commit);
  divider.addEventListener('keydown', event => {
    const width = Number(divider.getAttribute('aria-valuenow'));
    const keys = {ArrowLeft: width - 5, ArrowRight: width + 5, Home: 25, End: 85};
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    resize(keys[event.key]);
    commit();
  });
}
bindEditorSplitter(splitter, updateEditorWidth, persist);

function seek(time) {
  currentTime = time;
  byId('timeline').value = time;
  const total = result?.samples.at(-1).time ?? 0;
  const line = result?.readout(time).line;
  const angle = byId('rotary-angle');
  angle.hidden = !result?.rotary;
  if (result?.rotary) angle.value = 'A ' + CncUnits.format(result.readout(time).point.angle, 2) + '°';
  const legend = byId('thread-legend');
  const toggle = byId('show-thread');
  toggle.parentElement.hidden = !result?.thread;
  legend.hidden = !result?.thread || !toggle.checked;
  if (!legend.hidden) {
    const {plan, cuts} = result.thread;
    const cut = cuts.get(line);
    const label = plan.length / plan.pitch > 320 ? 'Pitch too fine to display' :
      'Ideal thread · ' + diagramNumber(plan.pitch) + ' ' + unit() + ' pitch';
    const caption = label + (cut ?
      ' · Start ' + (cut.start + 1) + '/' + plan.starts + ' · Pass ' + cut.pass + '/' + plan.passes : '');
    if (legend.firstElementChild.textContent !== caption) legend.firstElementChild.textContent = caption;
  }
  highlightProgramLine(program.value === previewedSource ? line || 0 : 0);
  byId('clock').value = time.toFixed(2) + ' / ' + total.toFixed(2) + ' s' + (line ? ' · line ' + line : '');
  if (compact.matches || !byId('workspace').classList.contains('multiple')) draw(panels[activeView]);
  else panels.forEach(draw);
}
function pause() {
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
  lastFrame = undefined;
  byId('play').textContent = 'Play';
}
function updateGrid() {
  if (!result) return;
  const input = byId('grid-step').value.trim();
  const step = measure(byId('grid-step'));
  const valid = Number.isFinite(step) && step > 0;
  grid = DdcsView.gridBounds(worldLow, worldHigh, valid ? step : undefined);
  const spacing = displayNumber(grid.step) + ' ' + unit();
  byId('grid-status').textContent = input && !valid ? 'Enter a positive step. Auto: ' + spacing :
    valid && grid.step !== step ? 'Displayed every ' + spacing : spacing;
}
function updateTool() {
  if (!result) return;
  const angles = toolRotationIds.map(id => DdcsSettings.decimal(byId(id).value));
  const valid = angles.every(Number.isFinite);
  byId('tool-status').textContent = valid ? '' : 'Enter an angle for each axis. Extra rotation reset to 0°.';
  toolShape = DdcsView.toolRim([0,0,0], toolHeight, toolHeight * 0.18,
    byId('tool-direction').value === 'configuration' ?
      CncLayouts.toolDirection(configuration.type, configuration.profiles[configuration.type]) : byId('tool-direction').value, valid ? angles : [0,0,0]);
}
function tick(timestamp) {
  const elapsed = lastFrame === undefined ? 0 : (timestamp - lastFrame) / 1000;
  lastFrame = timestamp;
  const total = result.samples.at(-1).time;
  seek(Math.min(total, currentTime + elapsed * Number(byId('speed').value)));
  if (currentTime < total) frame = requestAnimationFrame(tick);
  else { pause(); persist(); }
}
function refreshErrors() {
  const count = result.reversals.length;
  byId('summary').textContent = count + (count === 1 ? ' axis reversal.' : ' axis reversals.') + (result.mechanics ? ' Peak paired position error ' +
    displayNumber(result.maximumError) + ' ' + unit() + '. Endpoint error (table minus programmed) ' +
    result.endpointError.map((value, i) => letters[i] + ' ' + displayNumber(value)).join(', ') + ' ' + unit() + '.' : '');
}
function presentPreview(preview, machine, mechanics, plannedTime) {
  result = preview;
  result.mechanics = mechanics || Boolean(result.physics);
  result.readout = DdcsView.motionReadout(result.samples, result.mechanics ? 'table' : 'command');
  result.lines = DdcsModel.programLines(program.value);
  for (const {line, cut} of result.rotary?.blocks ?? []) {
    result.lines[line - 1].description = cut ? 'Coordinated Y/A threading' : 'Positioning';
  }
  result.cam = Boolean(previewAxes());
  result.sourceLines = program.value.split(/\r?\n/);
  worldLow = [Infinity, Infinity, Infinity];
  worldHigh = [-Infinity, -Infinity, -Infinity];
  const tracks = result.physics ? [result.samples, result.calculated] : [result.samples];
  for (const track of tracks) {
    for (const sample of track) {
      for (const point of [sample.command, sample.table]) {
        point.forEach((value, i) => {
          worldLow[i] = Math.min(worldLow[i], value);
          worldHigh[i] = Math.max(worldHigh[i], value);
        });
      }
    }
  }
  setupThreadOverlay();
  updateGrid();
  toolHeight = Math.max(0.001, ...worldHigh.map((value, i) => value - worldLow[i])) * 0.12;
  updateTool();
  const estimate = result.samples.at(-1).time.toFixed(2);
  byId('program-label').textContent = program.value === program.defaultValue ? 'Example' : '';
  const rotaryCut = result.rotary?.blocks.find(block => block.cut);
  const limitNote = result.rotary ? axisThreadLimitNote(result.rotary) : '';
  byId('status').textContent = result.rotary ?
    'DDCS A-axis · Nominal ' + displayNumber(result.rotary.feeds.cut / 360) + ' rpm · Y ' +
    displayNumber(rotaryCut.linearFeed) + ' ' + unit() + '/min. Estimated time without acceleration or controller limits.' +
    (limitNote ? ' ' + limitNote : '') : result.thread ? 'G33 · The tool moves straight as the work turns. Ideal motion only.' : result.synchronized ? 'G33 · Ideal axis motion only. Spindle index, acceleration and physics omitted.' :
    result.physicsPending ? 'Running experimental physics simulation…' :
    result.physicsError ? 'Calculated motion available · ' + result.physicsError :
    result.physics ? 'Program loaded · Experimental physics simulation' : machine ? 'Program loaded · Machine timing' : 'Program loaded.';
  if (machine) {
    byId('machine-estimate').textContent = machine.name + (result.physics ? ' · Drive plan: ' + plannedTime.toFixed(2) + ' s · With 1 s hold: ' : ' · Machine estimate: ') + estimate +
      ' s · Ideal programmed time: ' + result.nominalDuration.toFixed(2) + ' s.';
  }
  refreshErrors();
  byId('reversals').textContent = result.reversals.map(event =>
    'Line ' + event.line + ' · ' + event.axis + ' · ' + event.time.toFixed(3) + ' s').join('\n');
}
function displayPreviewAt(time) {
  byId('export').disabled = !result;
  const total = result?.samples.at(-1).time ?? 0;
  updateProgressLegend();
  byId('timeline').max = total;
  for (const id of ['timeline', 'play', 'restart', 'finish']) byId(id).disabled = total === 0;
  panels.forEach(rebuild);
  seek(Number.isFinite(time) ? Math.min(total, Math.max(0, time)) : total);
}
function threadAxes() {
  const {type, profiles} = configuration;
  const axes = CncLayouts.programAxes(type, profiles[type]);
  return axes.turning ? axes : {map: [0, 1, 2], signs: [1, 1, 1]};
}

function threadLabel(text) {
  const {map, signs} = threadAxes();
  return text.replace(/([+−]?)([XZ])\b/g, (_, sign, letter) => {
    const index = letter === 'X' ? 0 : 2;
    const prefix = sign && signs[index] < 0 ? (sign === '+' ? '−' : '+') : sign;
    return prefix + letters[map[index]];
  });
}

function previewAxes(origin = generated) {
  const {type, profiles} = configuration;
  if (origin?.postedAxes || origin?.thread?.rotary || (origin?.type === 'threadTurn' && !origin.inputs[type])) return undefined;
  return CncLayouts.previewAxes(type, profiles[type], origin ? isTurn(origin.type) : undefined, origin?.inputs[type]);
}

function preparePreview(source, origin = generated) {
  if (origin?.thread?.rotary && source === origin.thread.source) {
    const preview = DdcsModel.simulateAxisThread(origin.thread.rotary, {
      start: axisRows.map(row => measure(row.start))
    });
    return {preview, mechanics: false, machine: null};
  }
  const mechanics = byId('mechanics').checked;
  const machine = byId('machine-enabled').checked ? machineProfiles[machineIndex] : null;
  const gap = axisRows.map(row => mechanics ? measure(row.gap) : 0);
  const preload = axisRows.map(row => Number(row.preload.value));
  const preview = DdcsModel.simulate(source, {
    start: axisRows.map(row => measure(row.start)),
    gap,
    preload,
    countInitialReversal: mechanics,
    programAxes: previewAxes(origin),
    motionPlanner: machine ? CncMachine.planner(machine) : undefined,
    rapid: measure(byId('rapid'))
  });
  return {preview, mechanics, machine: preview.synchronized ? null : machine, gap, preload};
}

async function run(event, time, prepared) {
  event?.preventDefault();
  const request = ++previewRequest;
  pause();
  showProgress = false;
  previewedSource = program.value;
  refreshProgramLines();
  const programError = byId('program-error');
  programError.hidden = true;
  byId('machine-estimate').textContent = '';
  try {
    const {preview, mechanics, machine, gap, preload} = prepared ?? preparePreview(program.value);
    if (preview.synchronized && byId('show-physics-path').checked &&
        !byId('show-programmed-path').checked && !byId('show-calculated-path').checked) {
      byId('show-programmed-path').checked = true;
    }
    const physical = machine && byId('machine-mode').value === 'physics';
    const plannedTime = preview.samples.at(-1).time;
    if (machine || mechanics || (preview.synchronized && !byId('show-programmed-path').checked)) {
      preview.calculated = preview.samples;
    }
    if (physical) {
      presentPreview({...preview, physicsPending: true}, machine, mechanics, plannedTime);
      displayPreviewAt(time);
      try {
        const engine = await CncPhysics.loadEngine();
        if (request !== previewRequest) return;
        const limits = CncMachine.names.map(axis => CncMachine.axisLimits(machine.axes[axis]));
        let updatedAt = -Infinity;
        let peakError = 0;
        const samples = await CncPhysics.simulate(engine, preview.samples, machine, limits, DdcsView.atTime, gap, preload, {
          cancelled: () => request !== previewRequest,
          onProgress: (partial, fraction, peak) => {
            peakError = peak;
            const now = performance.now();
            if (request !== previewRequest || fraction === 1 || now - updatedAt < 400) return;
            updatedAt = now;
            result.physicsPartial = partial.slice();
            byId('status').textContent = 'Experimental physics simulation · ' + Math.floor(fraction * 100) + '% calculated';
            updateProgressLegend();
            panels.forEach(rebuild);
            seek(currentTime);
          }
        });
        if (request !== previewRequest || !samples) return;
        preview.physics = true;
        preview.samples = samples;
        preview.maximumError = peakError;
        const final = samples.at(-1);
        preview.endpointError = final.table.map((value, i) => value - final.command[i]);
      } catch (error) {
        if (request !== previewRequest) return;
        preview.physicsError = error.message;
      }
      time = currentTime;
    }
    presentPreview(preview, machine, mechanics, plannedTime);
  } catch (error) {
    if (request !== previewRequest) return;
    result = undefined;
    byId('program-label').textContent = '';
    byId('status').textContent = error.message;
    programError.textContent = error.message;
    programError.hidden = false;
    byId('summary').textContent = '';
    byId('reversals').textContent = '';
  }
  displayPreviewAt(time);
  if (event && result && compact.matches) byId('workspace').scrollIntoView();
  persist();
}
byId('settings').addEventListener('submit', event => {
  event.preventDefault();
  if (studio.dataset.mode === 'simulate') run(event);
});
byId('play').addEventListener('click', () => {
  if (frame !== null) { pause(); persist(); return; }
  showProgress = true;
  updateProgressLegend();
  seek(currentTime === result.samples.at(-1).time ? 0 : currentTime);
  byId('play').textContent = 'Pause';
  frame = requestAnimationFrame(tick);
});
function scrub(time) {
  pause();
  showProgress = true;
  updateProgressLegend();
  seek(time);
  persist();
}
byId('restart').addEventListener('click', () => scrub(0));
byId('finish').addEventListener('click', () => scrub(result.samples.at(-1).time));
byId('timeline').addEventListener('input', event => scrub(event.target.valueAsNumber));
const pathOverlayIds = ['show-programmed-path', 'show-calculated-path', 'show-physics-path'];
function startPhysicsWhenShownAlone() {
  const [programmed, calculated, physics] = pathOverlayIds.map(id => byId(id).checked);
  if (result?.synchronized || !physics || programmed || calculated || result?.physics || result?.physicsPending || !result) return false;
  byId('machine-mode').value = 'physics';
  byId('machine-enabled').checked = true;
  persist();
  run(undefined, currentTime);
  return true;
}

byId('overlays').addEventListener('change', event => {
  if (event.target.id === 'show-thread') seek(currentTime);
  if (pathOverlayIds.includes(event.target.id) && startPhysicsWhenShownAlone()) return;
  if (event.target === byId('show-status') && event.target.checked) {
    for (const panel of panels) panel.metricMode.value = panel.visibleMetricMode;
  }
  updateGrid();
  updateTool();
  updateProgressLegend();
  panels.forEach(rebuild);
  panels.forEach(draw);
  persist();
});
function updateMechanics() {
  for (const row of axisRows) {
    row.gap.disabled = !byId('mechanics').checked;
    row.preload.disabled = !byId('mechanics').checked;
  }
}
byId('mechanics').addEventListener('change', updateMechanics);
byId('settings').addEventListener('input', persist);
byId('settings').addEventListener('change', persist);
byId('speed').addEventListener('change', persist);
byId('reversal-details').addEventListener('toggle', persist);
for (const id of drawerIds) byId(id).addEventListener('toggle', persist);
compact.addEventListener('change', () => {
  seek(currentTime);
  persist();
});
const viewportResize = new ResizeObserver(entries => {
  for (const {target, contentRect} of entries) {
    if (contentRect.width > 0) {
      const panel = panels.find(item => item.canvas === target);
      rebuild(panel);
      draw(panel);
    }
  }
});
for (const panel of panels) viewportResize.observe(panel.canvas);
window.addEventListener('pagehide', persist);
function makeInfo(label, text, topic) {
  const detail = document.createElement('details');
  const button = document.createElement('summary');
  const explanation = document.createElement('span');
  detail.className = 'info';
  button.textContent = 'ⓘ';
  button.setAttribute('aria-label', label ? 'About ' + label : 'Show explanation');
  explanation.textContent = text;
  if (topic) {
    const link = document.createElement('a');
    link.textContent = 'G-code reference';
    linkCommandReference(link, topic);
    explanation.append(' ', link);
  }
  detail.append(button, explanation);
  return detail;
}
for (const anchor of document.querySelectorAll('[data-help]')) {
  anchor.replaceWith(makeInfo(anchor.dataset.helpLabel, anchor.dataset.help, anchor.dataset.helpReference));
}
const ncFileTypes = extensions => [{description: 'NC programs', accept: {'text/plain': extensions}}];
const ncExtensions = [...byId('save-extension').options].map(option => option.value);
function selectFile(handle, name, status) {
  fileHandle = handle;
  byId('program-file-name').value = name;
  byId('save').disabled = !handle;
  byId('file-status').textContent = name + ' · ' + status;
}
async function loadFile(file, handle) {
  program.value = await file.text();
  generated = null;
  undoStack.length = 0;
  redoStack.length = 0;
  editorState = editorSnapshot();
  refreshEditor();
  selectFile(handle, file.name, handle ? 'original available for saving' : 'use Save As for a copy');
  run();
  showWorkspace('simulate');
  if (!result) byId('program-panel').open = true;
}
async function openFile() {
  try {
    if (typeof window.showOpenFilePicker === 'function') {
      const [handle] = await window.showOpenFilePicker({types: ncFileTypes(ncExtensions)});
      await loadFile(await handle.getFile(), handle);
    } else {
      byId('file').click();
    }
  } catch (error) {
    if (error.name === 'SecurityError') byId('file').click();
    else if (error.name !== 'AbortError') byId('file-status').textContent = error.message;
  }
}
byId('open').addEventListener('click', openFile);
byId('quick-open').addEventListener('click', openFile);
byId('file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    await loadFile(file);
  } catch (error) {
    byId('file-status').textContent = error.message;
  }
});
function downloadText(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], {type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const machineSelect = byId('machine-profile');
const machineMessage = byId('machine-message');
const machineControls = {};
for (const axis of CncMachine.names) {
  const panel = document.createElement('details');
  const heading = document.createElement('summary');
  const group = document.createElement('div');
  heading.textContent = axis + ' axis';
  panel.open = axis === 'X';
  panel.append(heading, group);
  machineControls[axis] = {};
  for (const {id, label} of CncMachine.fields) {
    const field = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    field.append(label, input);
    group.append(field);
    machineControls[axis][id] = input;
  }
  byId('machine-axes').append(panel);
}

function showMachineProfile(profile) {
  machineSelect.replaceChildren(...machineProfiles.map((item, index) => new Option(item.name, index)));
  machineSelect.value = String(machineIndex);
  byId('machine-name').value = profile.name;
  for (const axis of CncMachine.names) {
    for (const {id} of CncMachine.fields) setMeasure(machineControls[axis][id], profile.axes[axis][id], CncUnits.machineUnits[id] || null);
  }
  refreshMachineLabels(profile);
}

function refreshMachineLabels(profile) {
  for (const axis of CncMachine.names) {
    for (const {id, label} of CncMachine.fields) machineControls[axis][id].previousSibling.nodeValue = unitText(label);
    const limits = CncMachine.axisLimits(profile.axes[axis]);
    const heading = machineControls[axis].mass.closest('details').querySelector('summary');
    heading.textContent = axis + ' axis · ' + Number(distance(limits.acceleration).toPrecision(4)) + ' ' + unit() + '/s² effective';
  }
}

function readMachineProfile() {
  const axes = Object.fromEntries(CncMachine.names.map(axis => [axis, Object.fromEntries(
    CncMachine.fields.map(({id}) => [id, measure(machineControls[axis][id])])
  )]));
  return CncMachine.validate({version: 1, name: byId('machine-name').value, axes});
}

function addMachineProfile(profile) {
  machineIndex = machineProfiles.push(CncMachine.validate(profile)) - 1;
  showMachineProfile(machineProfiles[machineIndex]);
  persist();
}

machineSelect.addEventListener('change', () => {
  machineIndex = Number(machineSelect.value);
  showMachineProfile(machineProfiles[machineIndex]);
  machineMessage.textContent = '';
  persist();
});
byId('machine-new').addEventListener('click', () => {
  addMachineProfile({...CncMachine.sampleProfile, name: 'Machine ' + (machineProfiles.length + 1)});
  machineMessage.textContent = 'Example values copied into a new profile.';
});
byId('machine-save').addEventListener('click', () => {
  try {
    machineProfiles[machineIndex] = readMachineProfile();
    showMachineProfile(machineProfiles[machineIndex]);
    persist();
    machineMessage.textContent = 'Profile saved on this browser.';
  } catch (error) {
    machineMessage.textContent = error.message;
  }
});
byId('machine-apply').addEventListener('click', async () => {
  try {
    const draft = readMachineProfile();
    if (JSON.stringify(draft) !== JSON.stringify(machineProfiles[machineIndex])) {
      machineMessage.textContent = 'Save profile changes before applying them to playback.';
      return;
    }
    await run();
    machineMessage.textContent = byId('machine-enabled').checked ? '' : 'Machine timing is off.';
  } catch (error) {
    machineMessage.textContent = error.message;
  }
});
byId('machine-import').addEventListener('click', () => byId('machine-file').click());
byId('machine-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 65536) throw new Error('Choose a machine profile under 64 KB.');
    addMachineProfile(JSON.parse(await file.text()));
    machineMessage.textContent = 'Profile imported.';
  } catch (error) {
    machineMessage.textContent = 'Import failed. ' + error.message;
  }
});
byId('machine-export').addEventListener('click', () => {
  const profile = machineProfiles[machineIndex];
  const filename = profile.name.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '') || 'machine-profile';
  downloadText(JSON.stringify(profile, null, 2) + '\n', filename + '.json', 'application/json');
});
showMachineProfile(machineProfiles[machineIndex]);

const studio = document.querySelector('main');
function showWorkspace(mode) {
  studio.dataset.mode = mode;
  for (const name of ['generate', 'simulate']) {
    byId(name + '-mode').setAttribute('aria-pressed', String(mode === name));
  }
  if (mode === 'simulate') {
    seek(currentTime);
    if (activeLine) highlightProgramLine(activeLine, true);
    syncProgramScroll();
  } else {
    pause();
    schedulePrimitiveDiagram();
  }
  window.scrollTo(0, 0);
}

for (const mode of ['generate', 'simulate']) {
  byId(mode + '-mode').addEventListener('click', () => showWorkspace(mode));
}
byId('all-views').addEventListener('click', event => {
  const multiple = byId('workspace').classList.toggle('multiple');
  event.currentTarget.setAttribute('aria-pressed', String(multiple));
  seek(currentTime);
});

const primitiveType = byId('primitive-type');
const primitiveFields = byId('primitive-fields');
const primitiveMessage = byId('primitive-message');
const primitiveFileStatus = byId('primitive-file-status');
let primitiveRevision = 0;

function clearPrimitiveMessages() {
  primitiveRevision++;
  primitiveMessage.textContent = '';
  primitiveFileStatus.textContent = '';
}
for (const [type, spec] of Object.entries(DdcsPrimitives.types)) {
  primitiveType.add(new Option(spec.label, type));
}
primitiveType.value = Object.hasOwn(DdcsPrimitives.types, restored.primitiveType) ?
  restored.primitiveType : 'rectangle';

function showOperationPreview(preview) {
  byId('primitives-panel').classList.toggle('previewing', preview);
  byId('edit-operation').setAttribute('aria-pressed', String(!preview));
  byId('preview-operation').setAttribute('aria-pressed', String(preview));
  positionDrawing();
  window.scrollTo(0, 0);
}
byId('edit-operation').addEventListener('click', () => showOperationPreview(false));
byId('preview-operation').addEventListener('click', () => showOperationPreview(true));

const processPicker = byId('process');
const shapeButtons = [...byId('shapes').querySelectorAll('button')];
const isPostedTurning = type => type === 'boring' || type === 'turnFace';
const isTurn = type => type === 'turning' || type === 'threadTurn' || isPostedTurning(type);
const isThread = type => type === 'threadMill' || type === 'threadTurn';
const axisThreadSelected = type => type === 'threadTurn' && byId('command-set').value === 'ddcs' &&
  byId('thread-drive').value === 'axis-a';
const rotaryFeedLabels = {
  infeed: ['Radial approach (mm/min)', 'How fast the tool moves toward the part before a cut.'],
  retract: ['Radial retract (mm/min)', 'How fast the tool moves away from the part after a cut.'],
  axial: ['Y positioning (mm/min)', 'Speed when Y moves by itself with the tool clear.'],
  rotary: ['A positioning (rpm)', 'Spindle speed when A moves by itself. The NC converts rpm to degrees per minute.'],
  return: ['Y/A return (nominal rpm)', 'How fast the spindle should turn when Y and A go back to the start together.']
};
const rpmFields = new Set(['rotary', 'return']);
const rotaryFeedInputs = Object.entries(DdcsPrimitives.axisThreadFeeds).map(([key, {defaultFeed}]) => {
  const [label, help] = rotaryFeedLabels[key];
  const field = document.createElement('div');
  field.className = 'primitive-field';
  const wrapper = document.createElement('label');
  const caption = document.createElement('span');
  caption.className = 'primitive-label';
  caption.textContent = label;
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  const rotary = rpmFields.has(key);
  const initial = String(rotary ? defaultFeed / 360 : defaultFeed);
  const saved = primitiveSettings.threadTurn?.ddcsFeeds?.[key];
  const stored = typeof saved === 'string' && saved.trim() ? saved : String(defaultFeed);
  input.value = rotary && Number.isFinite(Number(stored)) ? CncUnits.format(Number(stored) / 360, 12) : stored;
  const shown = input.value;
  wrapper.append(caption, input);
  field.append(wrapper, makeInfo(label, help));
  byId('axis-thread-feeds').append(field);
  input.addEventListener('input', updateRotaryFeedSettings);
  input.addEventListener('blur', () => {
    if (!input.value.trim()) {
      input.value = initial;
      updateRotaryFeedSettings();
    }
  });
  const read = () => {
    const raw = input.value.trim().replace(',', '.');
    if (!rotary || !raw || !/^\d*\.?\d+$/.test(raw)) return raw;
    if (input.value === shown) return stored;
    return CncUnits.format(Number(raw) * 360, 9);
  };
  return [key, input, read, initial];
});

function readRotaryFeeds() {
  return Object.fromEntries(rotaryFeedInputs.map(([key, , read]) => [key, read()]));
}

function updateRotaryFeedSettings() {
  primitiveSettings.threadTurn = {...primitiveSettings.threadTurn, ddcsFeeds: readRotaryFeeds()};
  updateRotaryFeedCount();
  clearPrimitiveMessages();
  schedulePrimitiveDiagram();
  persist();
}

function updateRotaryFeedCount() {
  const feeds = readRotaryFeeds();
  const custom = Object.entries(DdcsPrimitives.axisThreadFeeds).some(([key, {defaultFeed}]) =>
    feeds[key] && Number(feeds[key]) !== defaultFeed);
  byId('axis-thread-feed-count').textContent = custom ? 'Custom' : 'Defaults';
}

byId('axis-thread-reset-feeds').addEventListener('click', () => {
  for (const [, input, , initial] of rotaryFeedInputs) input.value = initial;
  updateRotaryFeedSettings();
});

function generateAxisThread(input, axes) {
  return DdcsPrimitives.axisThreadProgram(input, axes, imperial, readRotaryFeeds());
}

function axisThreadLimitNote(program) {
  if (!byId('machine-enabled').checked) return '';
  const profile = machineProfiles[machineIndex];
  const limited = Object.entries(profile.axes).filter(([axis, settings]) => {
    const speed = CncMachine.axisLimits(settings).speed * 60;
    return program.blocks.some(block => block.linearAxis === axis && block.linearFeed > speed);
  }).map(([axis]) => axis);
  return limited.length ? 'Nominal feed exceeds the configured linear speed limit for ' +
    limited.join(', ') + '.' : '';
}

let lastMill = 'rectangle', lastTurn = 'turning';
function choosePrimitive(type) {
  primitiveType.value = type;
  primitiveType.dispatchEvent(new Event('change', {bubbles: true}));
}
for (const button of shapeButtons) {
  button.addEventListener('click', () => choosePrimitive(button.dataset.shape));
}
processPicker.addEventListener('change', () => {
  choosePrimitive({mill: lastMill, turn: lastTurn, templates: 'start'}[processPicker.value]);
});

const touchReferences = new Map();
const touchX = byId('touch-x');
const touchY = byId('touch-y');
function operationInput() {
  const input = primitiveInput();
  const type = primitiveType.value;
  if (!DdcsPrimitives.canStayDown(type, input)) delete input.retractBetween;
  return {...input, ...touchReferences.get(type)};
}
for (const selector of [touchX, touchY]) {
  selector.addEventListener('change', () => {
    touchReferences.set(primitiveType.value, {touchX: touchX.value, touchY: touchY.value});
    clearPrimitiveMessages();
    updatePrimitiveFields();
  });
}

function updateTouchReference(type, input) {
  const sketch = byId('touch-sketch');
  sketch.replaceChildren();
  const summary = byId('touch-summary');
  const info = byId('touch-info');
  try {
    const [dx, dy] = DdcsPrimitives.touchOffset(type, input);
    const x = 80 + Math.sign(dx) * 28;
    const y = 60 - Math.sign(dy) * 28;
    svgNode(sketch, 'circle', {cx: 80, cy: 60, r: 28, class: 'touch-tool'});
    svgNode(sketch, 'path', {d: 'M' + x + ' 8 V109 M13 ' + y + ' H145', class: 'touch-lines'});
    svgNode(sketch, 'circle', {cx: x, cy: y, r: 3.5, class: 'touch-mark'});
    svgNode(sketch, 'path', {d: 'M74 60h12M80 54v12', class: 'touch-cross'});
    svgNode(sketch, 'text', {x: 117, y: 121}, '+X →');
    svgNode(sketch, 'text', {x: 5, y: 18}, '+Y ↑');
    const signed = value => (value > 0 ? '+' : '') + displayNumber(value);
    const shift = 'X ' + signed(dx) + '   Y ' + signed(dy) + ' ' + unit();
    summary.textContent = dx || dy ? shift : 'Tool center';
    info.textContent = dx || dy ?
      'Mark intersection at ' + shift + ' for Ø' + displayNumber(DdcsSettings.decimal(input.tool)) +
      ' ' + unit() + '. Enter dimensions from the intersection. The shift applies once to this shape, for this session.' :
      'Use the tool center when the work zero already matches the intersection. Edge touch adds a radius shift to this shape.';
  } catch (error) {
    summary.textContent = 'Check diameter';
    info.textContent = error.message;
  }
}

function templateKey(type) {
  return type + '-' + byId('command-set').value + (imperial ? '-inch' : '');
}
function defaultTemplate(type) {
  return DdcsPrimitives.types[type].template.replace(/^G21/, unitCode());
}
function primitiveKey() {
  const type = primitiveType.value;
  return DdcsPrimitives.types[type].template ? templateKey(type) : type;
}
function primitiveInput() {
  return Object.fromEntries([...primitiveFields.querySelectorAll('[data-primitive]')].map(control =>
    [control.dataset.primitive, control.type === 'checkbox' ? control.checked : readMeasure(control)]));
}
const threadHelp = {
  side: 'Choose External for a bolt or shaft. Choose Internal for a nut or a hole.',
  hand: 'Look from the nut along the bolt. Turn the nut clockwise to tighten a right-hand thread. A left-hand thread tightens counterclockwise.',
  preset: 'Choose the pitch marked on your cutter. Choose Custom to enter a different pitch.',
  form: 'Count rows of cutting teeth along the cutter. With more than one row, use 1 start and a pitch that matches the gap between rows. Set Z at the lowest row.',
  major: 'The larger diameter of the finished thread. On a bolt, measure across the tips of the thread.',
  minor: 'The smaller diameter of the finished thread. On a bolt, this is the diameter at the bottom of the grooves.',
  pitch: 'The distance from one groove to the next along the thread. See the blue Pitch line in the drawing.',
  starts: 'Use 1 for an ordinary bolt with one groove winding around it. With 2, two grooves start on opposite sides of the bolt. The nut moves two pitches per turn.',
  angle: 'The angle between the two sides of the V-shaped groove. A standard metric thread uses 60 degrees.',
  flank: 'Both means the tool moves straight in and cuts both sides of the groove. Choosing one side shifts the tool slightly between passes.',
  radialStep: 'The deepest the tool can cut into the groove in one pass. A smaller value gives more passes.',
  tool: 'Measure the diameter across the cutting tips.',
  neck: 'Measure the widest part of the narrow section that goes into the hole.',
  reach: 'Measure from the lowest cutting row to the point where the cutter gets too wide to go farther.',
  approach: 'Extra space before the first full thread. The tool starts moving here.',
  rpm: 'How many times the spindle turns in one minute.',
  radialGap: 'How far the tool pulls away from the surface before returning.',
  feed: 'How fast the center of the cutter moves, in mm per minute.'
};
const primitiveHelp = {
  stock: 'Diameter of the cylindrical blank in mm.',
  finished: 'Target outside diameter after the last pass, in mm.',
  length: 'Distance along −Z from the front face, in mm.',
  face: 'Z position of the front face in mm.',
  radialStep: 'Maximum reduction in radius per pass. The diameter decreases by twice this amount.',
  approach: 'Axial gap in front of the face for radial approach moves, in mm.',
  radialGap: 'Gap outside the stock radius for the return move, in mm.',
  template: 'NC lines to put at the file boundary. The start typically sets units, coordinate mode and work offset. The end typically stops the program. Load default restores the built-in lines for this command set.',
  w: 'Distance along X from the lower-left corner to the right edge, in mm. For a hole pattern, this is the X spacing between the corner holes.',
  h: 'Distance along Y from the lower-left corner to the top edge, in mm. For a hole pattern, this is the Y spacing between the corner holes.',
  endX: 'Absolute X coordinate of the end of the line or the last hole in a row, in mm. Together with the start, it sets the direction and length.',
  endY: 'Absolute Y coordinate of the end of the line or the last hole in a row, in mm. Together with the start, it sets the direction and length.',
  mode: 'Perimeter follows the outline, pocket clears inside it, and facing sweeps the surface and extends over the edge.',
  tool: 'Cutter diameter in mm. It determines the tool-center offsets for wider perimeters and pockets. It also limits the stepover.',
  overrunAlong: 'Extra distance the tool center travels beyond each end of a facing pass, in mm.',
  overrunAcross: 'Extra distance the tool center travels past both outer edges, measured across the facing passes.',
  lineMode: 'Single pass follows the line. Wide cut sweeps a band centered on the line using parallel passes.',
  contourMethod: 'Climb and Conventional choose the direction around each contour, with uncut material assumed toward the center as the passes move inward. Original keeps the original path direction.',
  facingMethod: 'Zigzag alternates feed direction. Climb and Conventional cut each row in one direction and return at Clearance Z. The spindle rotation sets which direction each uses.',
  facingRotation: 'Assumed cutter rotation viewed from +Z toward the work. It changes the planned feed direction without adding spindle commands.',
  facingAngle: 'Direction of parallel facing passes. At 0° they run along X. Positive angles turn toward +Y.',
  contourSide: 'Outside and Inside put the cut on the chosen side of the drawn contour, with the cutter edge touching it. In middle centers the cut on the contour.',
  width: 'Total width of the band cut along the outline, in mm. Leave blank for one tool diameter. A wider band needs multiple paths.',
  stepOver: 'Maximum sideways spacing between neighboring cuts, in mm. Smaller spacing adds more paths. It must be no greater than the tool diameter.',
  retractBetween: 'Keep checked for flat depth passes with a return to Clearance Z. Turn off to descend along the contour without lifting. Available for a circular or rectangular pocket or a perimeter exactly one tool diameter wide. In a pocket the tool ramps down inside the pocket and links contours at cut feed.',
  surface: 'Work Z coordinate of the top surface, in mm. The cut ends at Surface Z minus Total depth.',
  clearance: 'Work Z height used for rapid travel between cuts, in mm. It must be above Surface Z and should clear the stock and fixtures.',
  depth: 'Positive distance to cut below Surface Z, in mm. Together with the maximum depth per pass, it determines the number of passes.',
  stepDown: 'Most the tool can move deeper per pass or ramp lap, in mm. A smaller value adds passes. The final depth stays the same.',
  feed: 'Programmed speed along the cutting path, in mm/min. Also used for a sloped move along the contour.',
  plunge: 'Programmed speed for a straight downward move in Z, in mm/min. Also used for drilling at each hole location.',
  radius: 'Distance from the center to the curve or hole locations, in mm.',
  holeMethod: 'Drill moves straight down in Z. Helical mills the hole by following a circle while dropping in Z. Both finish each hole before moving to the next.',
  holeDiameter: 'Finished hole diameter in mm. For one helical path, it must be larger than the cutter and no more than twice its diameter.',
  angle: 'Angle of the first point, in degrees. Zero places it on the +X side of the center. Positive angles turn toward +Y.',
  sweep: 'Total angle traveled by the arc. Positive is counterclockwise, negative is clockwise. A full turn is 360 degrees.',
  tolerance: 'Maximum gap in mm between a segmented curve and its straight approximations. Smaller values make the curve smoother and add NC lines.',
  arcOutput: 'Segments uses short G1 moves. Native XY writes G2 or G3 with I/J center offsets. For Circle, each ring is written as two semicircles. Facing and continuous ramps use G1.',
  layout: 'Choose a single hole, a row between two endpoints, evenly spaced holes around a circle, or four holes at the corners of a rectangle.',
  count: 'Number of holes in a row or around the circle. A row includes both endpoints. More holes reduce the spacing.'
};

function coordinateLabel(type, layout, axis) {
  const name = {
    rectangle: diagram.dataset.corner, line: diagram.dataset.start,
    holes: {single: diagram.dataset.holeCenter, row: diagram.dataset.firstHole,
      circle: diagram.dataset.patternCenter, corners: diagram.dataset.cornerHole}[layout]
  }[type] || diagram.dataset.center;
  return name + ' ' + axis.toUpperCase();
}

function coordinateHelp(type, layout, axis) {
  const anchor = {
    rectangle: 'the lower-left corner',
    line: 'the start of the line',
    holes: {single: 'the hole center', row: 'the first hole', circle: 'the center of the hole circle',
      corners: 'the lower-left corner hole'}[layout]
  }[type] || 'the center of the shape';
  return axis.toUpperCase() + ' coordinate of ' + anchor + ', in mm from the selected XY zero reference.';
}

const diagram = byId('primitive-diagram');
const diagramViews = [byId('primitive-plan'), byId('primitive-elevation')];
const svgNamespace = 'http://www.w3.org/2000/svg';
for (const view of diagramViews) {
  view.querySelector('text').textContent = unit();
}

function svgNode(group, tag, attributes, content) {
  const node = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (content !== undefined) node.textContent = content;
  group.append(node);
  return node;
}

const diagramNumber = value => CncUnits.format(distance(value), imperial ? 5 : 3);

function primitiveDimensions(type, inputs, fields, moves) {
  const offset = DdcsPrimitives.touchOffset(type, inputs);
  const n = id => DdcsPrimitives.shiftCoordinate(id, DdcsSettings.decimal(inputs[id]), offset);
  const label = id => unitText(fields.find(field => field.id === id).label);
  const x = n('x'), y = n('y');
  const anchor = [x, y];
  const layout = inputs.layout;
  const isCenter = ['arc', 'circle', 'threadMill'].includes(type) || (type === 'holes' && (layout === 'circle' || layout === 'single'));
  const points = [{at: anchor, text: (isCenter ? diagram.dataset.center : type === 'rectangle' ? 'Corner' : diagram.dataset.start) +
    ' ' + diagramNumber(x) + ', ' + diagramNumber(y)}];
  const facing = inputs.mode === 'facing';
  const spans = [];
  let outline = [];
  const holeOutlines = [];
  if (type === 'threadMill') {
    const {major, minor, length, lead} = DdcsPrimitives.threadPlan(type, inputs);
    const surface = n('surface');
    const levels = [
      {z: n('clearance'), text: 'Clear ' + diagramNumber(n('clearance'))},
      {z: surface, text: 'Face ' + diagramNumber(surface)},
      {z: surface - length, text: 'End ' + diagramNumber(surface - length)}
    ];
    for (const diameter of [major, minor]) holeOutlines.push({at: anchor, radius: diameter / 2});
    spans.push({from: [x - major / 2, y], to: [x + major / 2, y], shift: [0, 12], text: 'Ø' + diagramNumber(major) + ' / Ø' + diagramNumber(minor)});
    return {points, spans, levels, holeOutlines, outline, depth: length, stepDown: lead,
      depthLabel: 'Length', stepLabel: 'Lead'};
  }
  if (type === 'rectangle' || (type === 'holes' && layout === 'corners')) {
    const right = x + n('w'), top = y + n('h');
    if (type === 'rectangle') outline = [anchor, [right, y], [right, top], [x, top], anchor];
    spans.push({from: anchor, to: [right, y], shift: [0, 20], text: label('w') + ' ' + diagramNumber(n('w'))});
    const dimensionX = facing ? x : right;
    spans.push({from: [dimensionX, y], to: [dimensionX, top], shift: [facing ? -14 : 12, 0],
      side: facing ? 'height' : 'right', text: label('h') + ' ' + diagramNumber(n('h'))});
  }
  if (facing) {
    const angle = n('facingAngle') * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const center = type === 'circle' ? anchor : [x + n('w') / 2, y + n('h') / 2];
    const radius = n('radius');
    const support = ([dx, dy]) => type === 'circle' ?
      [x + dx * radius, y + dy * radius] :
      [center[0] + (Math.abs(dx) < 1e-10 ? 0 : Math.sign(dx) * n('w') / 2),
        center[1] + (Math.abs(dy) < 1e-10 ? 0 : Math.sign(dy) * n('h') / 2)];
    for (const [id, axis] of [
      ['overrunAlong', [c, s]], ['overrunAcross', [s, -c]]
    ]) {
      const direction = axis[0] < -1e-10 ? axis.map(value => -value) : axis;
      const distance = n(id);
      const from = support(direction);
      const to = from.map((value, i) => value + distance * direction[i]);
      spans.push({from, to, endpoint: 'end', side: 'overrun', text: diagram.dataset[id] + ' ' + diagramNumber(distance)});
    }
  }
  if (type === 'line' || (type === 'holes' && layout === 'row')) {
    const end = [n('endX'), n('endY')];
    points.push({at: end, text: diagram.dataset.end + ' ' + end.map(diagramNumber).join(', ')});
  }
  if (isCenter && !(type === 'holes' && layout === 'single')) {
    const angle = (Number.isFinite(n('angle')) ? n('angle') : 0) * Math.PI / 180;
    const polar = (r, theta) => [x + r * Math.cos(theta), y + r * Math.sin(theta)];
    const edge = polar(n('radius'), type === 'circle' ? Math.PI / 5 : angle);
    spans.push({from: anchor, to: edge, side: facing ? 'left' : 'right', endpoint: true, text: label('radius') + ' ' + diagramNumber(n('radius'))});
    if (type === 'arc') {
      points[0].side = 'left';
      const sweep = n('sweep') * Math.PI / 180;
      const end = polar(n('radius'), angle + sweep);
      const segments = Math.ceil(Math.abs(sweep) / (Math.PI / 36));
      outline = Array.from({length: segments + 1}, (_, i) => polar(n('radius'), angle + sweep * i / segments));
      points.push({at: edge, text: label('angle') + ' ' + n('angle') + '°'});
      points.push({at: end, text: diagram.dataset.sweep + ' ' + n('sweep') + '°', side: 'right'});
    }
  }
  let cutter;
  if (['circle', 'rectangle', 'arc'].includes(type)) {
    const diameter = n('tool');
    const at = moves.find(move => !move.rapid)?.point.slice(0, 2);
    if (at) cutter = {at, diameter, text: label('tool') + ' ' + diagramNumber(diameter)};
  }
  if (type === 'holes') {
    const helical = inputs.holeMethod === 'helical';
    const radius = helical ? n('holeDiameter') / 2 : 0;
    const offset = helical ? radius - n('tool') / 2 : 0;
    for (const move of moves.filter(item => item.positioning)) {
      const at = [move.point[0] - offset, move.point[1]];
      if (radius) holeOutlines.push({at, radius});
      if (!points.some(point => Math.hypot(point.at[0] - at[0], point.at[1] - at[1]) < 0.00001)) points.push({at});
    }
    if (holeOutlines.length) {
      const {at: [cx, cy]} = holeOutlines[0];
      spans.push({from: [cx - radius, cy], to: [cx + radius, cy], shift: [0, 10], side: layout === 'corners' ? 'left' : 'right', endpoint: true,
        text: diagram.dataset.diameter + ' ' + diagramNumber(2 * radius)});
    }
  }
  const surface = n('surface'), depth = n('depth'), stepDown = n('stepDown');
  const levels = [
    {z: n('clearance'), text: label('clearance') + ' ' + diagramNumber(n('clearance'))},
    {z: surface, text: label('surface') + ' ' + diagramNumber(surface)},
    {z: surface - depth, text: diagram.dataset.floor + ' ' + diagramNumber(surface - depth)}
  ];
  const nominalCircle = type === 'circle' ? {at: anchor, radius: n('radius')} : null;
  return {points, spans, levels, cutter, holeOutlines, outline, nominalCircle, facing, depth, stepDown, depthLabel: label('depth'), stepLabel: diagram.dataset.step};
}

function drawDimensionLabels(group, labels, top, bottom, plotLeft, plotRight) {
  const occupied = [];
  let lastRow = 0;
  for (const {at: [x, y], text, above, side, dimension} of labels) {
    if (side === 'height') {
      const rail = Math.max(12, Math.min(x - 8, plotLeft - 7));
      svgNode(group, 'path', {class: 'diagram-leader', d: `M${x} ${y} H${rail + 3}`});
      svgNode(group, 'text', {class: 'diagram-annotation', x: rail, y, 'text-anchor': 'middle',
        transform: `rotate(-90 ${rail} ${y})`}, text);
      continue;
    }
    const label = svgNode(group, 'text', {class: 'diagram-annotation', 'text-anchor': 'middle'}, text);
    let measured;
    try {
      measured = label.getComputedTextLength?.();
    } catch { /* Use an estimate when the SVG has no layout box. */ }
    const width = Math.min(336, measured || text.length * 6);
    let center = Math.max(12 + width / 2, Math.min(348 - width / 2, x));
    const fitsLeft = side === 'left' && plotLeft >= width + 15;
    const fitsRight = side === 'overrun' || (side === 'right' && 360 - plotRight >= width + 16);
    if (fitsLeft) center = plotLeft - 7 - width / 2;
    if (fitsRight) center = (side === 'overrun' ? 234 : plotRight + 8) + width / 2;
    const left = center - width / 2 - 4, right = center + width / 2 + 4;
    const upperRow = top - 8;
    let row = fitsLeft || fitsRight ? Math.max(38, y + 4) : above && upperRow >= 34 ? upperRow : bottom + 21;
    const collides = () => occupied.some(box => Math.abs(box.row - row) < 14 && left < box.right && right > box.left);
    if (row === upperRow && collides()) row = bottom + 21;
    while (collides()) row += 16;
    occupied.push({left, right, row});
    lastRow = Math.max(lastRow, row);
    const labelEdge = row < y ? row + 4 : row - 12;
    const d = fitsLeft || fitsRight ?
      `M${x} ${y} H${(fitsLeft ? right : left) + (fitsLeft ? 7 : -7)} L${fitsLeft ? right : left} ${row - 4}` :
      `M${x} ${y} V${labelEdge} H${center}`;
    svgNode(group, 'path', {class: 'diagram-leader', d});
    if (!dimension) svgNode(group, 'circle', {cx: x, cy: y, r: 2, class: 'diagram-origin'});
    label.setAttribute('x', center);
    label.setAttribute('y', row);
    group.append(label);
  }
  return lastRow;
}

function drawPlanAnnotations(group, project, {points, spans, cutter, holeOutlines}, top, bottom, left, right) {
  const labels = [];
  for (const {at, radius} of holeOutlines) {
    const [cx, cy] = project(at);
    const [edge] = project([at[0] + radius, at[1]]);
    svgNode(group, 'circle', {cx, cy, r: Math.abs(edge - cx), class: 'diagram-cutter'});
  }
  if (cutter) {
    const [cx, cy] = project(cutter.at);
    const [edge] = project([cutter.at[0] + cutter.diameter / 2, cutter.at[1]]);
    const r = Math.abs(edge - cx);
    svgNode(group, 'circle', {cx, cy, r, class: 'diagram-cutter'});
    labels.push({at: [cx + r, cy], text: cutter.text});
  }
  for (const {from, to, shift = [0, 0], text, side, endpoint} of spans) {
    const [x0, y0] = project(from), [x1, y1] = project(to);
    const [dx, dy] = shift;
    svgNode(group, 'path', {class: 'diagram-dimension',
      d: `M${x0} ${y0} L${x0 + dx} ${y0 + dy} L${x1 + dx} ${y1 + dy} L${x1} ${y1}`});
    const at = endpoint ? (endpoint !== 'end' && side === 'left' ? [x0 + dx, y0 + dy] : [x1 + dx, y1 + dy]) :
      [(x0 + x1) / 2 + dx, (y0 + y1) / 2 + dy];
    if (endpoint && dx === 0 && dy === 0) {
      const length = Math.hypot(x1 - x0, y1 - y0);
      if (length > 0) {
        const tickX = (y1 - y0) * 4 / length, tickY = (x0 - x1) * 4 / length;
        svgNode(group, 'path', {class: 'diagram-dimension',
          d: `M${x1 - tickX} ${y1 - tickY} L${x1 + tickX} ${y1 + tickY}`});
      }
    }
    labels.push({at, text, side, dimension: endpoint});
  }
  for (const [index, {at, text, side}] of points.entries()) {
    const [cx, cy] = project(at);
    svgNode(group, 'circle', {cx, cy, r: 3.5, class: 'diagram-origin'});
    if (text) labels.unshift({at: [cx, cy], text, side, above: index === 0});
  }
  const ordered = labels.filter(label => label.side === 'overrun').sort((a, b) => a.at[1] - b.at[1]);
  ordered.push(...labels.filter(label => label.side !== 'overrun'));
  return drawDimensionLabels(group, ordered, top, bottom + 8, left, right);
}

function drawElevationAnnotations(group, project, {levels, depth, stepDown, depthLabel, stepLabel}) {
  const screenY = z => project([0, z])[1];
  let previousY = 26;
  const levelRows = [];
  for (const {z, text} of levels) {
    const y = screenY(z);
    const labelY = Math.max(y - 4, previousY + 13);
    previousY = labelY;
    levelRows.push(labelY);
    svgNode(group, 'path', {class: z === levels[1].z ? 'diagram-surface' : 'diagram-level', d: `M14 ${y} H226 L236 ${labelY - 4}`});
    svgNode(group, 'text', {x: 240, y: labelY, class: 'diagram-annotation'}, text);
  }
  const surface = levels[1].z, bottom = levels[2].z;
  function bracket(x, from, to, inset) {
    const top = screenY(from), end = screenY(to);
    svgNode(group, 'path', {class: 'diagram-dimension', d: `M${x + inset} ${top} H${x} V${end} H${x + inset}`});
    return (top + end) / 2;
  }
  const depthMid = bracket(16, surface, bottom, 6);
  const step = Math.min(depth, stepDown);
  const firstDepth = surface - step;
  if (firstDepth > bottom) {
    const y = screenY(firstDepth);
    svgNode(group, 'path', {class: 'diagram-step-guide', d: `M42 ${y} H226`});
  }
  const stepMid = bracket(226, surface, firstDepth, -6);
  const depthY = Math.max(previousY + 18, screenY(bottom) + 20);
  svgNode(group, 'path', {class: 'diagram-leader', d: `M16 ${depthMid} V${depthY - 12}`});
  svgNode(group, 'text', {x: 12, y: depthY, class: 'diagram-annotation'}, depthLabel + ' ' + diagramNumber(depth));
  const stepY = Math.max(stepMid + 4, levelRows[1] + 14);
  const stepBelow = stepY > levelRows[2] - 14;
  const stepRow = stepBelow ? Math.max(depthY, levelRows[2] + 17) : stepY;
  svgNode(group, 'path', {class: 'diagram-leader', d: `M226 ${stepMid} H234 V${stepRow - 4}`});
  svgNode(group, 'text', {x: 240, y: stepRow, class: 'diagram-annotation'}, stepLabel + ' ' + diagramNumber(stepDown));
  return Math.max(depthY, stepRow);
}

function drawPrimitiveView(view, axes, moves, dimensions) {
  const group = view.querySelector('g');
  const points = moves.map(move => axes.map(axis => move.point[axis]));
  const starts = points[0];
  const plan = axes[1] === 1;
  const bounds = plan ? [...dimensions.outline, ...dimensions.points.map(({at}) => at),
    ...dimensions.spans.flatMap(({from, to}) => [from, to])] : [];
  if (plan) {
    const circles = dimensions.nominalCircle ? [dimensions.nominalCircle] : dimensions.holeOutlines;
    for (const {at: [x, y], radius} of circles) {
      bounds.push([x - radius, y - radius], [x + radius, y + radius]);
    }
  }
  if (plan && dimensions.cutter) {
    const {at: [x, y], diameter} = dimensions.cutter;
    const radius = diameter / 2;
    bounds.push([x - radius, y - radius], [x + radius, y + radius]);
  }
  const low = starts.slice(), high = starts.slice();
  for (const point of [...points, ...bounds]) {
    point.forEach((value, i) => {
      low[i] = Math.min(low[i], value);
      high[i] = Math.max(high[i], value);
    });
  }
  const scale = Math.min((plan ? 178 : 175) / Math.max(high[0] - low[0], 0.001),
    (plan ? 136 : 128) / Math.max(high[1] - low[1], 0.001));
  const project = ([x, y]) => [(plan ? (dimensions.facing ? 134 : 164) : 130) + (x - (low[0] + high[0]) / 2) * scale,
    (plan ? 110 : 104) - (y - (low[1] + high[1]) / 2) * scale];
  const roundedPoint = point => project(point).map(value => value.toFixed(2)).join(' ');
  const paths = {rapid: [], plunge: [], cut: []};
  moves.forEach(({rapid, plunge}, i) => {
    if (i) paths[rapid ? 'rapid' : plunge ? 'plunge' : 'cut'].push('M' + roundedPoint(points[i - 1]) + 'L' + roundedPoint(points[i]));
  });
  group.replaceChildren();
  if (plan && dimensions.nominalCircle) {
    const {at, radius} = dimensions.nominalCircle;
    const [cx, cy] = project(at);
    const [edge] = project([at[0] + radius, at[1]]);
    svgNode(group, 'circle', {class: 'diagram-outline', cx, cy, r: Math.abs(edge - cx)});
  }
  if (plan && dimensions.outline.length) {
    svgNode(group, 'polyline', {class: 'diagram-outline', points: dimensions.outline.map(roundedPoint).join(' ')});
  }
  for (const [kind, commands] of Object.entries(paths)) {
    const path = document.createElementNS(svgNamespace, 'path');
    path.setAttribute('class', 'diagram-' + kind);
    path.setAttribute('d', commands.join(' '));
    group.append(path);
  }
  if (plan) {
    const top = project([low[0], high[1]])[1];
    const bottom = project([low[0], low[1]])[1];
    const labelRow = drawPlanAnnotations(group, project, dimensions, top, bottom,
      project([low[0], low[1]])[0], project([high[0], low[1]])[0]);
    view.setAttribute('viewBox', '0 0 360 ' + Math.max(bottom + 18, labelRow + 12));
  } else {
    const labelRow = drawElevationAnnotations(group, project, dimensions);
    view.setAttribute('viewBox', '0 0 360 ' + (labelRow + 14));
  }
}

function positionDrawing() {
  const editing = compact.matches && !byId('primitives-panel').classList.contains('previewing');
  if (editing) byId('thread-standard').before(diagram);
  else document.querySelector('.preview-column').prepend(diagram);
  schedulePrimitiveDiagram();
}
compact.addEventListener('change', positionDrawing);

const turningView = byId('turning-view');
let sideView = false;
function showDrawing() {
  const turn = isTurn(primitiveType.value);
  for (const [index, id] of ['top-view', 'side-view'].entries()) {
    const active = sideView === Boolean(index);
    byId(id).setAttribute('aria-pressed', String(active));
    diagramViews[index].toggleAttribute('hidden', turn || !active);
  }
  turningView.toggleAttribute('hidden', !turn);
}
for (const id of ['top-view', 'side-view']) {
  byId(id).addEventListener('click', () => {
    sideView = id === 'side-view';
    schedulePrimitiveDiagram();
  });
}

function drawThreadStock(plan, face, axis, scale) {
  const x = face - plan.length * scale;
  const radius = plan.major * scale / 2;
  const width = face - x;
  const gradient = svgNode(turningView, 'linearGradient', {id: 'stock-shade', x2: 0, y2: 1});
  for (const [offset, opacity] of [[0, .32], [.32, .05], [.65, .15], [1, .34]]) {
    svgNode(gradient, 'stop', {offset, 'stop-color': 'var(--muted)', 'stop-opacity': opacity});
  }
  svgNode(turningView, 'rect', {x, y: axis - radius, width, height: 2 * radius,
    fill: 'url(#stock-shade)', stroke: 'var(--muted)', 'stroke-width': .8});
  const inner = plan.minor * scale / 2;
  for (const y of [axis - inner, axis + inner]) {
    svgNode(turningView, 'path', {class: 'diagram-level', d: 'M' + x + ' ' + y + 'H' + face});
  }
  const grooves = DdcsView.threadHelix(plan);
  const thickness = Math.min(7, plan.pitch * scale * .36);
  // A cutaway shows the far wall of a bore. An outside thread shows the near wall.
  for (const curve of grooves) {
    const rear = curve.map(([r, , z]) => (face + z * scale).toFixed(2) + ' ' + (axis - r * scale).toFixed(2));
    svgNode(turningView, 'path', {class: 'groove', d: 'M' + rear.join('L'), opacity: .25, 'stroke-width': 1});
    let path = '', visible = false;
    for (const [r, t, z] of curve) {
      if ((plan.internal ? -t : t) < -1e-8) { visible = false; continue; }
      path += (visible ? 'L' : 'M') + (face + z * scale).toFixed(2) + ' ' + (axis - r * scale).toFixed(2);
      visible = true;
    }
    for (const [weight, opacity] of [[thickness, .24], [Math.min(1.7, thickness), 1]]) {
      svgNode(turningView, 'path', {class: 'groove', d: path, opacity, 'stroke-width': weight});
    }
  }
  svgNode(turningView, 'text', {x: 180, y: 38, class: 'diagram-annotation', 'text-anchor': 'middle'},
    grooves.length ? plan.passes + (plan.passes === 1 ? ' tool pass' : ' tool passes') +
      (plan.starts > 1 ? ' per start' : '') + ' · ' + diagramNumber(plan.length / plan.lead) + ' turns per start' :
      'Pitch too fine to display');
}

function drawTurning(inputs, moves, thread, rotary) {
  turningView.setAttribute('viewBox', '0 0 360 236');
  const n = id => DdcsSettings.decimal(inputs[id]);
  const stock = thread ? thread.major / 2 : n('stock') / 2;
  const length = n('length');
  const approach = thread && !rotary ? moves[0].point[2] - thread.face : n('approach');
  const scale = Math.min(256 / (length + approach), 146 / (2 * stock + n('radialGap')));
  const axis = 126 + n('radialGap') * scale / 2;
  const face = 176 + (length - approach) * scale / 2;
  const left = face - length * scale;
  turningView.replaceChildren();
  if (thread) drawThreadStock(thread, face, axis, scale);
  else svgNode(turningView, 'rect', {class: 'diagram-outline', x: left, y: axis - stock * scale,
    width: length * scale, height: stock * scale * 2});
  svgNode(turningView, 'path', {class: 'diagram-level', d: 'M22 ' + axis + ' H338'});
  const point = ([x, , z]) => [face + (z - n('face')) * scale, axis - x * scale].join(' ');
  const paths = {rapid: [], cut: []};
  moves.forEach(({rapid, point: target}, i) => {
    if (i) paths[rapid ? 'rapid' : 'cut'].push('M' + point(moves[i - 1].point) + 'L' + point(target));
  });
  for (const [kind, steps] of Object.entries(paths)) {
    svgNode(turningView, 'path', {class: 'diagram-' + kind, d: steps.join(' ')});
  }
  const title = thread ? thread.side + (thread.internal ? ' cutaway · ' : ' · ') + thread.hand + ' hand' : 'Outside turning · X radius';
  const directions = thread ? threadLabel('+Z →  +X ↑') : '+Z →  +X ↑';
  turningView.setAttribute('aria-label', title + ', ' + directions);
  svgNode(turningView, 'text', {x: 12, y: 20, class: 'diagram-label'}, title);
  svgNode(turningView, 'text', {x: 348, y: 20, class: 'diagram-directions', 'text-anchor': 'end'}, directions);
  svgNode(turningView, 'text', {x: 180, y: 221, class: 'diagram-annotation', 'text-anchor': 'middle'},
    thread ? 'Ø' + diagramNumber(thread.major) + ' / Ø' + diagramNumber(thread.minor) + ' · Lead ' + diagramNumber(thread.lead) + ' ' + unit() + '/rev' :
    'Ø' + diagramNumber(n('stock')) + ' → Ø' + diagramNumber(n('finished')) + ' · Length ' + diagramNumber(length) + ' ' + unit());
}

function drawBoreReturnDetail(plan) {
  const view = byId('boring-return-detail');
  view.replaceChildren();
  view.removeAttribute('hidden');
  const length = value => diagramNumber(value) + ' ' + unit();
  const gap = length(plan.stock - plan.clear);
  const retract = length(plan.target - plan.clear);
  const radius = length(plan.clear);
  view.setAttribute('aria-label', 'Boring tip return. Clearance inside the starting hole ' + gap +
    '. Retract after the last pass ' + retract + '. Return tip radius ' + radius + '.');
  const text = (x, y, value, className = 'diagram-annotation') =>
    svgNode(view, 'text', {x, y, class: className}, value);
  text(12, 17, 'Boring tip return · enlarged detail', 'diagram-label');
  const levels = [[34, 'Finished wall'], [69, 'Starting hole wall'], [113, 'Return tip']];
  for (const [y, label] of levels) {
    svgNode(view, 'path', {class: 'diagram-level', d: 'M20 ' + y + 'H338'});
    text(219, y - 4, label, 'diagram-label');
  }
  // Distances are labeled from the two walls to the same return tip.
  svgNode(view, 'path', {class: 'bore-final-retract', d: 'M31 34V113 M27 108L31 113L35 108'});
  text(44, 49, 'Last pass retract', 'diagram-annotation bore-final-retract-label');
  text(44, 63, retract, 'diagram-annotation bore-final-retract-label');
  svgNode(view, 'path', {class: 'bore-inside-clearance', d: 'M122 69V113 M118 108L122 113L126 108'});
  text(135, 85, 'Inside return clearance', 'diagram-annotation bore-inside-clearance-label');
  text(135, 99, gap, 'diagram-annotation bore-inside-clearance-label');
  svgNode(view, 'circle', {cx: 122, cy: 113, r: 3, class: 'bore-return-tip'});
  text(20, 138, 'Return tip radius ' + radius);
}

function drawTurningCut(type, plan, moves) {
  const {boring, stock, target, clear, face, end, entry} = plan;
  // A facing sketch shows only the front portion of the stock.
  const back = boring ? end : end - Math.min(stock * .4, (entry - end) / 2);
  const radius = boring ? target : clear;
  const scale = Math.min(290 / (entry - back), 148 / (2 * radius));
  const axis = 113;
  const x = z => 180 + (z - (entry + back) / 2) * scale;
  const y = r => axis - r * scale;
  const view = turningView;
  view.setAttribute('viewBox', boring ? '0 0 360 270' : '0 0 360 236');
  view.replaceChildren();
  const title = DdcsPrimitives.types[type].label;
  const directions = threadLabel('+Z →  +X ↑');
  view.setAttribute('aria-label', title + ' toolpath, ' + directions);
  svgNode(view, 'text', {x: 12, y: 20, class: 'diagram-label'}, title);
  svgNode(view, 'text', {x: 348, y: 20, class: 'diagram-directions', 'text-anchor': 'end'}, directions);
  svgNode(view, 'rect', {class: 'diagram-outline', x: x(back), y: y(stock),
    width: x(face) - x(back), height: 2 * stock * scale});
  const profile = boring ? [-target, target].map(r => 'M' + x(end) + ' ' + y(r) + 'H' + x(face)).join(' ') :
    'M' + x(end) + ' ' + y(stock) + 'V' + y(target);
  svgNode(view, 'path', {class: 'diagram-level', d: profile});
  svgNode(view, 'path', {class: 'diagram-level', d: 'M22 ' + axis + 'H338'});
  const paths = {rapid: [], cut: []};
  moves.forEach(({rapid, point}, i) => {
    if (!i) return;
    const [r, , z] = point;
    const [priorR, , priorZ] = moves[i - 1].point;
    paths[rapid ? 'rapid' : 'cut'].push('M' + x(priorZ) + ' ' + y(priorR) + 'L' + x(z) + ' ' + y(r));
  });
  for (const [kind, steps] of Object.entries(paths)) {
    svgNode(view, 'path', {class: 'diagram-' + kind, d: steps.join(' ')});
  }
  const caption = boring ? 'Hole Ø' + diagramNumber(2 * stock) + ' → Ø' + diagramNumber(2 * target) + ' ' + unit() :
    'Remove ' + diagramNumber(plan.depth) + ' ' + unit() + (target ? ' · Stop Ø' + diagramNumber(target * 2) + ' ' + unit() : ' · To center');
  svgNode(view, 'text', {x: 180, y: boring ? 254 : 221, class: 'diagram-annotation', 'text-anchor': 'middle'}, caption);
  if (boring) {
    const dimensionLine = (from, to, row, label, textX, anchor) => {
      const left = x(from), right = x(to);
      const tick = pos => 'M' + (pos - 3) + ' ' + (row + 3) + 'l6 -6';
      svgNode(view, 'path', {class: 'bore-dimension', d: 'M' + left + ' ' + row + 'H' + right +
        ' ' + tick(left) + ' ' + tick(right)});
      svgNode(view, 'text', {x: textX, y: row + 13, class: 'diagram-annotation', 'text-anchor': anchor}, label);
    };
    dimensionLine(end, face, 197, 'Bore length ' + diagramNumber(plan.depth) + ' ' + unit(), (x(end) + x(face)) / 2, 'middle');
    dimensionLine(face, entry, 222, 'Entry gap ' + diagramNumber(entry - face) + ' ' + unit(), 348, 'end');
    const faceLabel = threadLabel('Face Z') + ' ' + diagramNumber(face * threadAxes().signs[2]);
    svgNode(view, 'text', {x: Math.max(66, Math.min(315, x(face))), y: 35, class: 'diagram-label', 'text-anchor': 'middle'}, faceLabel);
    drawBoreReturnDetail(plan);
  }
}

function drawThreadProfile(plan) {
  const view = byId('thread-profile');
  view.replaceChildren();
  view.removeAttribute('hidden');
  const axisText = text => plan.mill ? text : threadLabel(text);
  const label = plan.angle + '° · ' + axisText(plan.flank) + ' · ' + plan.starts + ' start' + (plan.starts > 1 ? 's' : '');
  const pitchLabel = 'Pitch ' + diagramNumber(plan.pitch) + ' ' + unit();
  view.setAttribute('aria-label', 'Thread profile, ' + label + '. ' + pitchLabel + ' between neighboring grooves.');
  const scale = Math.min(102 / plan.pitch, 48 / plan.depth);
  const spacing = plan.pitch * scale;
  const half = plan.depth * scale * Math.tan(plan.angle * Math.PI / 360);
  const top = plan.internal ? 80 : 32;
  const direction = plan.internal ? -1 : 1;
  const root = top + direction * plan.depth * scale;
  const text = (x, y, value) => svgNode(view, 'text', {x, y, class: 'diagram-annotation'}, value);
  text(12, 17, axisText('Thread profile · +Z →'));
  text(188, 17, label);
  let profile = 'M' + (180 - 1.5 * spacing) + ' ' + top;
  for (const x of [180 - spacing, 180, 180 + spacing]) {
    profile += ' H' + (x - half) + ' L' + x + ' ' + root + ' L' + (x + half) + ' ' + top;
  }
  svgNode(view, 'path', {class: 'thread-root', d: profile + ' H' + (180 + 1.5 * spacing)});
  // Show up to twelve intermediate cuts, using the same offsets as the NC.
  for (let i = 0; i < plan.passes - 1; i += Math.ceil(plan.passes / 12)) {
    const {radius, shift} = plan.paths[i];
    const fraction = Math.abs(radius - plan.stock) / plan.depth;
    const x = 180 + shift * scale;
    const y = top + fraction * (root - top);
    const width = half * fraction;
    svgNode(view, 'path', {class: 'thread-pass', d: 'M' + (x - width) + ' ' + top +
      ' L' + x + ' ' + y + ' L' + (x + width) + ' ' + top});
  }
  const left = 180, right = 180 + spacing, lineY = 106;
  svgNode(view, 'path', {class: 'thread-pitch-guides',
    d: 'M' + left + ' ' + root + 'V110 M' + right + ' ' + root + 'V110'});
  svgNode(view, 'path', {class: 'thread-pitch-line',
    d: 'M' + left + ' ' + lineY + 'H' + right + ' M' + (left - 3) + ' 109l6 -6 M' + (right - 3) + ' 109l6 -6'});
  svgNode(view, 'text', {x: (left + right) / 2, y: 126, class: 'diagram-annotation thread-pitch-label',
    'text-anchor': 'middle'}, pitchLabel);
}

function showCutSummary(type, inputs, turningCut) {
  const n = id => DdcsSettings.decimal(inputs[id]);
  const turn = isTurn(type);
  const drill = type === 'holes' && inputs.holeMethod === 'drill';
  const [dx, dy] = DdcsPrimitives.touchOffset(type, inputs);
  byId('mark-position').textContent = dx || dy ? 'Mark intersection · ' + byId('touch-summary').textContent : '';
  const thread = isThread(type) ? DdcsPrimitives.threadPlan(type, inputs) : null;
  if (thread) drawThreadProfile(thread);
  const layers = turningCut ? turningCut.passes : thread ? thread.passes : turn ? Math.ceil((n('stock') - n('finished')) / (2 * n('radialStep'))) :
    Math.ceil(n('depth') / n('stepDown'));
  const items = turningCut ? [
    turningCut.boring ? ['Final hole diameter', diagramNumber(2 * turningCut.target) + ' ' + unit()] :
      ['Material removed', diagramNumber(turningCut.depth) + ' ' + unit()],
    ['Passes', layers],
    ['Feed', diagramNumber(turningCut.feed) + ' ' + unit() + '/min']
  ] : thread ? [
    ['Lead', diagramNumber(thread.lead) + ' ' + unit() + '/rev'], ['Radial depth', diagramNumber(thread.depth) + ' ' + unit()],
    ['Starts × passes', thread.starts + ' × ' + layers],
    [axisThreadSelected(type) ? 'Nominal axial speed' : turn ? 'Axial feed' : 'Center feed', diagramNumber(turn ? thread.lead * thread.rpm : thread.feed) + ' ' + unit() + '/min']
  ] : [
    [turn ? 'Final radius' : 'Final Z', diagramNumber(turn ? n('finished') / 2 : n('surface') - n('depth')) + ' ' + unit()],
    [turn ? 'Passes' : 'Depth steps', layers],
    [drill ? 'Plunge' : 'Feed', diagramNumber(n(drill ? 'plunge' : 'feed')) + ' ' + unit() + '/min']
  ];
  if (type === 'threadTurn') {
    if (axisThreadSelected(type)) items.push(['Nominal spindle', thread.rpm + ' rpm']);
    else items.push(['Spindle', thread.rpm + ' rpm ' + (thread.right ? 'M3' : 'M4')]);
  } else if (byId('primitive-as-program').checked) {
    const start = primitiveSettings[templateKey('start')]?.template ?? defaultTemplate('start');
    const {speed, spindle} = DdcsPrimitives.readTemplateCommands(start, ['speed', 'spindle']);
    const rotation = {M3: 'CW', M4: 'CCW'}[spindle];
    items.push(['Spindle', rotation && speed ? speed.slice(1) + ' rpm ' + rotation : 'See template']);
  }
  for (const [title, value] of items) {
    const item = document.createElement('div');
    const number = document.createElement('strong');
    number.textContent = value;
    item.append(title, number);
    byId('preview-stats').append(item);
  }
}

let diagramFrame;
function schedulePrimitiveDiagram() {
  if (diagramFrame !== undefined) cancelAnimationFrame(diagramFrame);
  diagramFrame = requestAnimationFrame(() => {
    diagramFrame = undefined;
    const type = primitiveType.value;
    const spec = DdcsPrimitives.types[type];
    diagram.hidden = Boolean(spec.template);
    if (diagram.hidden) return;
    const inputs = operationInput();
    const message = byId('primitive-diagram-message');
    byId('thread-profile').setAttribute('hidden', '');
    byId('boring-return-detail').hidden = true;
    byId('preview-stats').replaceChildren();
    byId('mark-position').textContent = '';
    try {
      const axes = type === 'threadTurn' || isPostedTurning(type) ? threadAxes() : undefined;
      const turningCut = isPostedTurning(type) ? DdcsPrimitives.turningCutPlan(type, inputs, axes) : null;
      const rotary = axisThreadSelected(type) ? generateAxisThread(inputs, axes) : null;
      const limitNote = byId('axis-thread-limit');
      limitNote.textContent = rotary ? axisThreadLimitNote(rotary) : '';
      limitNote.hidden = !limitNote.textContent;
      const source = rotary?.text ?? assembleOperation(type, DdcsPrimitives.generate(type, inputs, imperial, axes));
      const sourceLines = source.split('\n');
      const setup = {start: [0, 0, 0], rapid: 200, gap: [0, 0, 0], preload: [1, 1, 1]};
      const {samples} = rotary ? DdcsModel.simulateAxisThread(rotary, setup) : DdcsModel.simulate(source, setup);
      // Discard the assumed approach from the simulator origin to the first XY point.
      const firstXY = isTurn(type) ? 1 : samples.findIndex(({line}) => /^G0 X/.test(sourceLines[line - 1] || ''));
      const firstPoint = rotary ? samples.findIndex(({line}) => line >= rotary.blocks[1].line) : firstXY;
      const positioningLines = new Set(rotary?.blocks.filter(block => block.rapid).map(block => block.line));
      const moves = samples.slice(Math.max(firstPoint, 0)).map(({command, line}) =>
        ({point: axes ? axes.map.map((axis, i) => command[axis] * axes.signs[i]) : command, rapid: rotary ? positioningLines.has(line) : /^G0 /.test(sourceLines[line - 1] || ''),
          positioning: /^G0 X/.test(sourceLines[line - 1] || ''),
          plunge: /^G1 Z/.test(sourceLines[line - 1] || '')}));
      showDrawing();
      if (turningCut) {
        drawTurningCut(type, turningCut, moves);
      } else if (isTurn(type)) {
        // Draw in the local axial/radial frame, with signed controller directions.
        if (axes) inputs.face = String(DdcsSettings.decimal(inputs.face) * axes.signs[2]);
        drawTurning(inputs, moves, type === 'threadTurn' ? DdcsPrimitives.threadPlan(type, inputs) : null, rotary);
      } else {
        const dimensions = primitiveDimensions(type, inputs, spec.fields, moves);
        const index = sideView ? 1 : 0;
        drawPrimitiveView(diagramViews[index], [0, index + 1], moves, dimensions);
      }
      showCutSummary(type, inputs, turningCut);
      message.textContent = '';
    } catch (error) {
      for (const view of [...diagramViews, turningView]) view.setAttribute('hidden', '');
      message.textContent = error.message;
    }
  });
}

function updatePrimitiveFields() {
  if (DdcsPrimitives.types[primitiveType.value].template) return;
  const values = primitiveInput();
  const type = primitiveType.value;
  if (isThread(type)) {
    const left = values.hand === 'Left';
    byId('thread-tightening-label').textContent = left ? 'Tighten counterclockwise' : 'Tighten clockwise';
    byId('thread-tightening-arrow').setAttribute('transform', left ? 'translate(28 0) scale(-1 1)' : '');
  }
  const canLink = DdcsPrimitives.canStayDown(type, values);
  const stayDown = values.retractBetween === false && canLink;
  for (const control of primitiveFields.querySelectorAll('[data-primitive]')) {
    const id = control.dataset.primitive;
    const layoutFields = {count: ['row', 'circle'], endX: ['row'], endY: ['row'],
      radius: ['circle'], angle: ['circle'], w: ['corners'], h: ['corners']};
    const eligible = DdcsPrimitives.canRampContour(type, values);
    if (id === 'retractBetween') {
      control.disabled = !canLink;
      if (!canLink) control.checked = true;
    }
    const field = control.closest('.primitive-field');
    if (id === 'x' || id === 'y') {
      const label = coordinateLabel(type, values.layout, id);
      field.querySelector('.primitive-label').textContent = label;
      field.querySelector('.info summary').setAttribute('aria-label', 'About ' + label);
      field.querySelector('.info > span').textContent = unitText(coordinateHelp(type, values.layout, id));
    }
    const drilling = type === 'holes' && values.holeMethod !== 'helical';
    const facingOnly = ['overrunAlong', 'overrunAcross', 'facingAngle'].includes(id);
    const wideLine = type === 'line' && values.lineMode === 'Wide cut';
    const parallel = values.mode === 'facing' || wideLine;
    const contour = !eligible && (values.mode === 'pocket' || values.mode === 'perimeter') &&
      (type === 'circle' || type === 'rectangle');
    const showRotation = parallel ? values.facingMethod !== 'Zigzag' :
      contour && values.contourMethod !== 'Original';
    field.hidden = (type === 'threadMill' && id === 'radialGap' && values.side === 'Internal') ||
      (id === 'retractBetween' && !canLink) || (id === 'contourSide' && type !== 'arc' && values.mode !== 'perimeter') ||
      (id === 'facingRotation' && !showRotation) ||
      (id === 'facingMethod' && !parallel) || (id === 'contourMethod' && !contour) ||
      (type === 'line' && !wideLine && ['stepOver', 'width'].includes(id)) || (facingOnly && values.mode !== 'facing') || (id === 'tolerance' && values.mode === 'facing') || (drilling && ['holeDiameter', 'tolerance', 'feed'].includes(id)) || (id === 'stepOver' && eligible) || (id === 'width' && values.mode !== 'perimeter' && !wideLine) ||
      (type === 'holes' && Object.hasOwn(layoutFields, id) && !layoutFields[id].includes(values.layout)) ||
      (type === 'circle' && id === 'arcOutput' && (values.mode === 'facing' || stayDown)) ||
      (id === 'tolerance' && values.arcOutput === 'native XY' &&
        (type === 'arc' || (type === 'circle' && !stayDown)));
  }
  if (!byId('touch-panel').hidden) updateTouchReference(primitiveType.value, operationInput());
  schedulePrimitiveDiagram();
}
const threadGroups = [
  {title: 'Shape', ids: ['side', 'hand']},
  {title: 'Thread · mm', ids: ['preset', 'form', 'pitch', 'starts', 'major', 'minor', 'length', 'angle']},
  {title: 'Cut · mm', ids: ['radialStep', 'flank', 'tool', 'neck', 'reach', 'rpm']},
  {title: 'Position and clearance · mm', fold: true, ids: ['x', 'y', 'surface', 'clearance', 'face', 'approach', 'radialGap']},
  {title: 'Feeds', fold: true, ids: ['feed', 'plunge']}
];
const newTurningGroups = [
  {title: 'Dimensions · mm', ids: ['stock', 'finished', 'stopDiameter', 'length', 'faceDepth']},
  {title: 'Cut · mm', ids: ['radialStep', 'axialStep', 'feed']},
  {title: 'Position and clearance · mm', fold: true, ids: ['face', 'approach', 'radialGap']}
];
const newTurningHelp = {
  boring: {
    approach: 'Space outside the front face where the tool moves out toward the hole wall before cutting.',
    stock: 'The diameter of the hole already in the part. Drill or bore it deep enough for the tool and leave room past the end of the cut.',
    finished: 'The diameter you want inside the hole.',
    length: 'The distance to bore from the face into the hole.',
    radialStep: 'How much farther the tool moves outward on each pass. The diameter grows by twice this amount.',
    radialGap: 'Extra space between the tool tip and the original hole wall on the way out. After the last pass, the tool moves inward by this gap plus half the increase in diameter. Check room for the whole boring bar.'
  },
  turnFace: {
    stopDiameter: 'Leave at 0 to face to the center. Set a larger diameter to stop short, for example when facing around a hole.',
    faceDepth: 'How much material to remove from the front of the part.',
    axialStep: 'How much material to remove along the spindle axis on each pass.',
    radialGap: 'How far the tip starts outside the stock before each pass.'
  }
};
const primitiveGroups = [
  {title: 'Shape', ids: ['mode', 'lineMode', 'holeMethod', 'layout', 'contourSide']},
  {title: 'Dimensions · mm', ids: ['x', 'y', 'endX', 'endY', 'w', 'h', 'radius', 'angle', 'sweep', 'count', 'holeDiameter', 'stock', 'finished', 'length', 'face']},
  {title: 'Cut · mm', ids: ['tool', 'depth', 'stepDown', 'radialStep', 'approach', 'radialGap']},
  {title: 'Feeds and heights', fold: true, ids: ['feed', 'plunge', 'surface', 'clearance']},
  {title: 'Toolpath options', fold: true, ids: ['width', 'stepOver', 'retractBetween', 'facingAngle', 'facingMethod', 'contourMethod', 'facingRotation', 'overrunAlong', 'overrunAcross', 'arcOutput', 'tolerance']}
];

const templateOptions = {
  units: ['Units', 'G21', ['Inches', 'Millimeters']],
  positioning: ['Positioning', 'G90', ['Absolute coordinates', 'Relative coordinates']],
  plane: ['Plane', 'G17', ['XY plane', 'XZ plane', 'YZ plane']],
  offset: ['Work offset', 'G54', ['Work offset 1', 'Work offset 2', 'Work offset 3', 'Work offset 4', 'Work offset 5', 'Work offset 6']],
  spindle: ['Spindle', 'M3', ['Start clockwise', 'Start counterclockwise', 'Stop spindle']],
  coolant: ['Coolant', 'M9', ['Mist on', 'Flood on', 'Coolant off']],
  end: ['Program end', 'M30', ['End program (M2)', 'End program (M30)']]
};

const templateHelp = {
  units: 'G20 interprets dimensions in inches. G21 interprets them in millimeters. Choose the same units as the generator. Templates are saved separately for each system.',
  positioning: 'G90 measures each target from the work origin. G91 measures each move from the current position. The generated shapes use absolute coordinates.',
  plane: 'G17 selects XY, G18 selects XZ, and G19 selects YZ for circular interpolation.',
  offset: 'G54–G59 select a stored work coordinate system. Each one can have a different origin on the machine.',
  speed: 'S sets the requested spindle speed in revolutions per minute. Set it before M3 or M4 to start at that speed.',
  spindle: 'M3 starts the spindle clockwise, M4 starts it counterclockwise, and M5 stops it.',
  coolant: 'M7 turns on mist, M8 turns on flood coolant, and M9 turns coolant off. The effect depends on the machine setup.',
  end: 'M2 and M30 mark the end of the program. Any reset or rewind behavior depends on the controller.'
};

function renderTemplateEditor(template, saved, type, key) {
  const editor = document.createElement('div');
  editor.className = 'program-editor';
  const source = document.createElement('textarea');
  source.id = 'template-commands';
  source.dataset.primitive = 'template';
  source.setAttribute('aria-label', 'Template commands');
  source.wrap = 'off';
  source.spellcheck = false;
  source.value = saved.template ?? template;
  const display = document.createElement('div');
  display.className = 'command-lines';
  display.setAttribute('aria-label', 'Template command descriptions');
  const divider = document.createElement('div');
  divider.className = 'editor-divider';
  divider.tabIndex = 0;
  divider.setAttribute('role', 'separator');
  divider.setAttribute('aria-label', 'Template editor width');
  divider.setAttribute('aria-orientation', 'vertical');
  divider.setAttribute('aria-controls', source.id);
  divider.setAttribute('aria-valuemin', '25');
  divider.setAttribute('aria-valuemax', '85');
  editor.append(source, divider, display);
  const syncScroll = () => { display.scrollTop = source.scrollTop; };
  source.addEventListener('scroll', syncScroll);
  bindEditorSplitter(divider, width => { resizeEditor(divider, width); syncScroll(); }, () => {
    primitiveSettings[key] = {...primitiveSettings[key], editorWidth: Number(divider.getAttribute('aria-valuenow'))};
    persist();
  });
  resizeEditor(divider, saved.editorWidth ?? 55);

  const controls = document.createElement('fieldset');
  controls.className = 'primitive-group template-options';
  const legend = document.createElement('legend');
  legend.textContent = 'Common commands';
  controls.append(legend);
  const ids = type === 'start' ? ['units', 'positioning', 'plane', 'offset', 'speed', 'spindle', 'coolant'] :
    ['spindle', 'coolant', 'end'];
  const rows = ids.map(id => {
    const row = document.createElement('div');
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    const value = document.createElement(id === 'speed' ? 'input' : 'select');
    const [label, fallback, labels] = templateOptions[id] ?? ['Set spindle speed', 'S3000'];
    const setting = document.createElement('div');
    setting.className = 'template-setting';
    toggle.setAttribute('aria-label', 'Include ' + label.toLowerCase());
    value.setAttribute('aria-label', label);
    if (id === 'speed') {
      value.type = 'text';
      value.inputMode = 'decimal';
      setting.classList.add('template-speed');
      setting.append('S', value, 'rpm');
    } else {
      DdcsPrimitives.templateCommands[id].forEach((code, index) => value.add(new Option(code + ' · ' + labels[index], code)));
      setting.append(value);
    }
    const topic = referenceTopics.get(id === 'speed' ? 'S' : fallback);
    row.append(toggle, setting, makeInfo(label, templateHelp[id], topic));
    controls.append(row);
    function apply() {
      const rpm = id === 'speed' ? DdcsSettings.decimal(value.value) : undefined;
      if (toggle.checked && id === 'speed' && !(Number.isFinite(rpm) && rpm >= 0)) {
        value.setCustomValidity('Enter a nonnegative spindle speed.');
        value.reportValidity();
        return;
      }
      value.setCustomValidity('');
      const next = toggle.checked ? (id === 'speed' ? 'S' + rpm : value.value) : '';
      source.value = DdcsPrimitives.editTemplateCommand(source.value, id, next);
      source.dispatchEvent(new Event('input', {bubbles: true}));
    }
    toggle.addEventListener('change', apply);
    value.addEventListener('change', apply);
    return {id, toggle, value, fallback: type === 'end' && id === 'spindle' ? 'M5' : fallback};
  });

  function refresh() {
    renderCommandLines(display, source.value);
    syncScroll();
    const commands = DdcsPrimitives.readTemplateCommands(source.value, ids);
    for (const {id, toggle, value, fallback} of rows) {
      const command = commands[id];
      toggle.checked = Boolean(command);
      value.disabled = !command;
      value.value = id === 'speed' ? (command ?? fallback).slice(1) : command ?? fallback;
      value.setCustomValidity('');
    }
  }
  source.addEventListener('input', refresh);
  primitiveFields.append(controls, editor);
  refresh();
}

const threadFamily = byId('thread-family');
const threadSize = byId('thread-size');
const threadPitch = byId('thread-pitch');
const diameterMode = byId('thread-diameters');
const threadField = id => primitiveFields.querySelector('[data-primitive="' + id + '"]');
const nominalSize = () => CncUnits.series[threadFamily.value].find(row => row.name === threadSize.value);
function standardState() {
  return {family: threadFamily.value, size: threadSize.value, choice: threadPitch.value, diameters: diameterMode.value};
}
function fillSizes(selected) {
  const rows = CncUnits.series[threadFamily.value];
  threadSize.replaceChildren(...rows.map(row => new Option(row.name)), new Option('Custom'));
  threadSize.value = rows.some(row => row.name === selected) ? selected : 'Custom';
  threadSize.disabled = !rows.length;
}
function fillPitches(choice) {
  const row = nominalSize();
  const options = (row?.pitches ?? []).map((pitch, i) => {
    const label = row.tpi ? (i ? 'UNF ' : 'UNC ') + row.tpi[i] + ' TPI' : pitch + ' mm';
    return new Option(label, String(pitch));
  });
  threadPitch.replaceChildren(...options, new Option('Custom'));
  if ([...threadPitch.options].some(option => option.value === choice)) threadPitch.value = choice;
  threadPitch.disabled = !row;
}
function updateDiameters() {
  const row = nominalSize();
  const pitch = measure(threadField('pitch'));
  const angle = measure(threadField('angle'));
  const delta = CncUnits.diameterDifference(threadFamily.value, threadField('side').value, pitch, angle);
  const major = threadField('major'), minor = threadField('minor');
  const automatic = row && diameterMode.value === 'Standard';
  const nominal = row?.major;
  const suggestedMinor = (automatic ? nominal : measure(major)) - delta;
  const suggestedMajor = nominal ?? (measure(minor) + delta);
  if (automatic) {
    setMeasure(major, CncUnits.format(nominal));
    setMeasure(minor, suggestedMinor > 0 ? CncUnits.format(suggestedMinor, 6) : '');
  }
  for (const [control, suggestion] of [[major, suggestedMajor], [minor, suggestedMinor]]) {
    const note = control.parentElement.querySelector('small');
    note.hidden = Boolean(automatic && threadPitch.value !== 'Custom');
    const isBasic = row && angle === 60 && threadPitch.value !== 'Custom' &&
      (control === major || Math.abs(measure(major) - nominal) < 1e-8);
    const prefix = isBasic ? 'Basic' : 'Estimate';
    note.textContent = Number.isFinite(suggestion) && suggestion > 0 ?
      prefix + ' Ø ' + displayNumber(suggestion) + ' ' + unit() : 'Check pitch and diameters';
  }
  threadField('pitch').readOnly = threadPitch.value !== 'Custom';
  const tpi = byId('custom-tpi');
  tpi.parentElement.hidden = threadPitch.value !== 'Custom' || (threadFamily.value !== 'Imperial' && !imperial);
  if (document.activeElement !== tpi) tpi.value = pitch > 0 ? CncUnits.format(25.4 / pitch, 6) : '';
  diameterMode.disabled = !row;
}
function restoreStandard(saved) {
  // Earlier versions stored free-form diameters. Keep them intact.
  const legacy = saved.major !== undefined && !saved.standard;
  const state = saved.standard ?? (legacy ? {family: 'Custom', diameters: 'Custom'} :
    {family: 'Metric', size: 'M10', choice: '1', diameters: 'Standard'});
  threadFamily.value = Object.hasOwn(CncUnits.series, state.family) ? state.family : 'Custom';
  fillSizes(state.size);
  fillPitches(state.choice);
  diameterMode.value = nominalSize() && state.diameters === 'Standard' ? 'Standard' : 'Custom';
  if (threadPitch.value !== 'Custom') setMeasure(threadField('pitch'), CncUnits.format(+threadPitch.value, 12));
  updateDiameters();
}
byId('custom-tpi').addEventListener('input', ({target}) => {
  const count = DdcsSettings.decimal(target.value);
  setMeasure(threadField('pitch'), count > 0 ? CncUnits.format(25.4 / count, 12) : '');
  rememberPrimitive();
});
byId('thread-standard').addEventListener('change', ({target}) => {
  if (target === byId('custom-tpi')) return;
  if (target === threadFamily) fillSizes(threadFamily.value === 'Metric' ? 'M10' : '1/4″');
  if (target === threadFamily || target === threadSize) {
    fillPitches();
    diameterMode.value = nominalSize() ? 'Standard' : 'Custom';
    if (nominalSize()) threadField('angle').value = '60';
  }
  if (threadPitch.value !== 'Custom') setMeasure(threadField('pitch'), CncUnits.format(+threadPitch.value, 12));
  if (target === diameterMode && diameterMode.value === 'Standard') threadField('angle').value = '60';
  rememberPrimitive();
});

function renderPrimitive() {
  const {template, fields} = DdcsPrimitives.types[primitiveType.value];
  const saved = primitiveSettings[primitiveKey()] || {};
  primitiveFields.replaceChildren();
  const type = primitiveType.value;
  const turn = isTurn(type);
  const milling = !template && !turn;
  if (milling) lastMill = type;
  if (turn) lastTurn = type;
  const latheThread = type === 'threadTurn';
  byId('thread-tightening').hidden = !isThread(type);
  const rotary = axisThreadSelected(type);
  byId('thread-drive-label').hidden = !latheThread || byId('command-set').value !== 'ddcs';
  byId('output-options').hidden = rotary;
  byId('axis-thread-test-options').hidden = !rotary;
  byId('primitive-save-as').textContent = rotary ? 'Save NC…' : 'Save As';
  if (rotary) updateRotaryFeedCount();
  byId('primitive-insert').textContent = rotary ? 'Simulate A-axis thread' :
    byId('primitive-as-program').checked ? 'Simulate path' : 'Insert into editor';
  byId('groove-key').hidden = !latheThread;
  byId('positioning-key').textContent = rotary ? 'Positioning' : 'Rapid travel';
  byId('cut-key').textContent = latheThread ? 'Tool passes' : 'Cut';
  const postedTurning = isPostedTurning(type);
  const axisText = text => latheThread || postedTurning ? threadLabel(text) : text;
  byId('thread-standard').hidden = !isThread(type);
  byId('axis-thread-feed-selection').hidden = !rotary;
  byId('thread-note').hidden = !isThread(type) || rotary;
  byId('thread-note').textContent = latheThread ?
    axisText('LinuxCNC G33 · +X radius, −Z travel. ') + 'Requires an indexed spindle, clear entry and end relief. Right uses M3, left uses M4. Verify tool orientation. Ideal motion only.' :
    'Start with a prepared bore or boss. Measure the cutter and neck. Check reach and end relief. Presets set pitch and remember tool dimensions locally.';
  byId('template-note').textContent = latheThread ?
    'Uses a dedicated ' + unitCode() + ' G90 G54 program with G8, G97 and the selected spindle RPM. A snippet includes spindle start and changes modes.' :
    'Include the start and end templates. Simulate replaces the editor text and supports Undo. Clear this option to insert a snippet at the editor cursor.';
  processPicker.value = template ? 'templates' : turn ? 'turn' : 'mill';
  primitiveType.hidden = !template;
  for (const option of primitiveType.options) option.hidden = !DdcsPrimitives.types[option.value].template;
  const turningNote = byId('turning-note');
  turningNote.hidden = type !== 'turning' && !postedTurning;
  turningNote.textContent = type === 'boring' ?
    axisText('Bore a prepared hole. X is radius and cutting goes toward −Z. Check the starting path and clearance for the boring bar.') :
    type === 'turnFace' ? axisText('Skim the front face. X is radius and depth goes toward −Z. Start from a clear position.') :
    'Outside turning · X is the radius in mm. The cut runs from the face toward −Z. Assumes a clear approach from outside the stock.';
  byId('plunge-key').hidden = turn;
  byId('preview-operation').textContent = template ? 'Program options' : 'Preview & save';
  byId('shapes').hidden = Boolean(template);
  byId('shapes').classList.toggle('turning', turn);
  for (const button of shapeButtons) {
    button.hidden = isTurn(button.dataset.shape) !== turn;
    button.setAttribute('aria-pressed', String(type === button.dataset.shape));
  }
  byId('touch-panel').hidden = !milling;
  byId('sequence').hidden = !milling || isThread(type);
  if (editingStep?.type !== type) editingStep = undefined;
  renderSequence();
  touchX.value = touchReferences.get(type)?.touchX ?? 'center';
  touchY.value = touchReferences.get(type)?.touchY ?? 'center';
  byId('drawing-switch').hidden = !milling;
  diagram.hidden = Boolean(template);
  byId('preview-stats').replaceChildren();
  byId('mark-position').textContent = '';
  byId('primitive-default').hidden = !template;
  clearPrimitiveMessages();
  byId('primitive-file-name').placeholder = primitiveBaseName();
  if (template) {
    renderTemplateEditor(defaultTemplate(type), saved, primitiveType.value, primitiveKey());
    schedulePrimitiveDiagram();
    return;
  }
  const controls = new Map();
  for (const {id, label, value, options} of fields) {
    const control = document.createElement(options ? 'select' : 'input');
    const field = document.createElement('div');
    field.className = 'primitive-field';
    const wrapper = document.createElement('label');
    if (typeof value === 'boolean') {
      control.type = 'checkbox';
      control.checked = typeof saved[id] === 'boolean' ? saved[id] : value;
      wrapper.className = 'primitive-check';
      wrapper.append(control, label);
    } else {
      const caption = document.createElement('span');
      caption.className = 'primitive-label';
      caption.textContent = id === 'stepDown' ? 'Max depth per pass' : rotary && id === 'rpm' ? 'Spindle speed (rpm)' :
        rotary && id === 'radialStep' ? 'Radial depth per pass' :
        rotary && id === 'flank' ? 'Thread flank' : axisText(unitText(label));
      wrapper.append(caption, control);
      if (!options) control.inputMode = 'decimal';
    }
    control.dataset.primitive = id;
    if (options) {
      for (const option of options) {
        const name = option.charAt(0).toUpperCase() + option.slice(1);
        control.add(new Option(axisText(name), option));
      }
    }
    if (!options && control.type !== 'checkbox' && !dimensionless.has(id)) setMeasure(control, saved[id] ?? value);
    else if (control.type !== 'checkbox') control.value = saved[id] ?? value;
    if (id === 'major' || id === 'minor') {
      const note = document.createElement('small');
      note.setAttribute('aria-live', 'polite');
      wrapper.append(note);
    }
    field.append(wrapper);
    const help = newTurningHelp[type]?.[id] || (isThread(type) && threadHelp[id]) || primitiveHelp[id];
    if (help || id === 'x' || id === 'y') {
      field.append(makeInfo(axisText(unitText(label)), rotary && id === 'rpm' ?
        'Set the spindle speed in turns per minute. A full turn is 360 degrees, so DDCS uses this number times 360 for F.' : axisText(unitText(help || '')), id === 'arcOutput' ? 'arcs' : undefined));
    }
    controls.set(id, field);
  }
  const groups = rotary ? threadGroups.flatMap(group => group.ids.includes('rpm') ?
    [{...group, ids: group.ids.filter(id => id !== 'rpm')}, {title: 'Nominal spindle RPM', ids: ['rpm'], spindle: true}] : [group]) :
    isThread(type) ? threadGroups : postedTurning ? newTurningGroups : primitiveGroups;
  for (const {title, ids, fold, spindle} of groups) {
    const members = ids.filter(id => controls.has(id));
    if (!members.length) continue;
    const group = document.createElement(fold ? 'details' : 'fieldset');
    group.className = fold ? 'primitive-group fold' : 'primitive-group';
    const legend = document.createElement(fold ? 'summary' : 'legend');
    legend.textContent = turn && title === 'Feeds and heights' ? 'Feed rate' : unitText(title);
    const grid = document.createElement('div');
    grid.className = 'primitive-group-grid';
    for (const id of members) grid.append(controls.get(id));
    group.append(legend, grid);
    if (spindle) {
      const limits = document.createElement('div');
      limits.id = 'axis-thread-controller-limits';
      const requested = document.createElement('p');
      requested.setAttribute('aria-live', 'polite');
      const heading = document.createElement('p');
      heading.textContent = 'Check these DDCS limits to reach the requested speed';
      const list = document.createElement('ul');
      const maximum = document.createElement('li');
      const rotaryLimit = document.createElement('li');
      list.append(maximum, rotaryLimit);
      const cap = document.createElement('p');
      cap.textContent = 'If either limit is below the request, the lower applicable limit (#113 or #117) caps the speed. Actual speed can be lower.';
      limits.append(requested, heading, list, cap);
      group.append(limits);
      const rpm = controls.get('rpm').querySelector('input');
      const update = () => {
        const value = DdcsSettings.decimal(rpm.value);
        const valid = Number.isFinite(value) && value >= 0.0001 && value <= 100000;
        heading.hidden = list.hidden = cap.hidden = !valid;
        if (!valid) {
          requested.textContent = 'Enter a valid spindle speed to calculate the requested thread feed.';
          return;
        }
        const feed = CncUnits.format(value * 360);
        requested.textContent = 'Requested thread feed F' + feed;
        maximum.textContent = 'Maximum speed (#113) should be at least ' + feed + '.';
        rotaryLimit.textContent = 'A axis protection speed (#117) should be at least ' + feed + ' degree/min.';
      };
      rpm.addEventListener('input', update);
      rpm.addEventListener('change', update);
      update();
    }
    if (title === 'Shape') group.classList.add('shape-settings');
    primitiveFields.append(group);
  }
  if (isThread(type)) restoreStandard(saved);
  updatePrimitiveFields();
}

function rememberPrimitive() {
  clearPrimitiveMessages();
  const retract = primitiveFields.querySelector('[data-primitive="retractBetween"]');
  if (retract && !DdcsPrimitives.canStayDown(primitiveType.value, primitiveInput())) retract.checked = true;
  const thread = isThread(primitiveType.value);
  if (thread) updateDiameters();
  primitiveSettings[primitiveKey()] = {...primitiveSettings[primitiveKey()], ...primitiveInput(),
    ...(thread ? {standard: standardState()} : {})};
  updatePrimitiveFields();
  persist();
}

function updateCommandSet() {
  refreshProgramAnnotations();
  renderPrimitive();
  showConfiguration();
}
byId('command-set').addEventListener('change', updateCommandSet);
byId('thread-drive').addEventListener('change', () => { renderPrimitive(); showConfiguration(); persist(); });
primitiveType.addEventListener('change', () => { renderPrimitive(); showConfiguration(); persist(); });
for (const event of ['input', 'change']) {
  primitiveFields.addEventListener(event, ({target}) => {
    if (['major', 'minor', 'angle'].includes(target.dataset.primitive) && isThread(primitiveType.value)) {
      diameterMode.value = 'Custom';
    }
    if (target.dataset.primitive === 'preset') {
      if (event !== 'change') return;
      const previous = primitiveSettings.threadMill ?? {};
      const cutters = previous.cutters ?? {};
      const field = threadField;
      const dimensions = ['tool', 'neck', 'reach', 'form'];
      cutters[previous.preset ?? 'Custom'] = Object.fromEntries(dimensions.map(id => [id, readMeasure(field(id))]));
      primitiveSettings.threadMill = {...previous, cutters};
      const next = cutters[target.value];
      for (const id of ['tool', 'neck', 'reach']) setMeasure(field(id), next?.[id] ?? '');
      field('form').value = next?.form ?? 'Single-row';
      const fixed = DdcsPrimitives.cutterPitches[target.value];
      if (fixed) {
        fillPitches(nominalSize()?.pitches.includes(fixed) ? String(fixed) : 'Custom');
        setMeasure(field('pitch'), fixed);
      }
    }
    if (target.dataset.primitive) rememberPrimitive();
  });
}
byId('primitive-as-program').addEventListener('change', event => {
  clearPrimitiveMessages();
  const full = event.target.checked;
  byId('output-kind').textContent = full ? 'Full program' : 'Snippet only';
  byId('primitive-insert').textContent = full ? 'Simulate path' : 'Insert into editor';
  schedulePrimitiveDiagram();
});
byId('primitive-file-name').addEventListener('input', clearPrimitiveMessages);
byId('primitive-default').addEventListener('click', () => {
  const source = primitiveFields.querySelector('textarea');
  source.value = defaultTemplate(primitiveType.value);
  source.dispatchEvent(new Event('input', {bubbles: true}));
});
function primitiveBaseName() {
  return DdcsPrimitives.types[primitiveType.value].label.toLowerCase().replaceAll(' ', '-');
}

function assembleOperation(type, snippet, start, end) {
  if (type === 'threadTurn') return DdcsPrimitives.assemble(snippet, unitCode() + '\nG90\nG54');
  start ??= defaultTemplate('start');
  if (snippet && DdcsPrimitives.readTemplateCommands(start, ['units']).units !== unitCode()) {
    throw new Error('Generated moves require ' + unitCode() + ' in the start template.');
  }
  if (isPostedTurning(type) && DdcsPrimitives.readTemplateCommands(start, ['positioning']).positioning !== 'G90') {
    throw new Error('Turning operations require G90 in the start template.');
  }
  return DdcsPrimitives.assemble(snippet, start, end);
}

function generatedPrimitive() {
  const type = primitiveType.value;
  const profile = byId('command-set').value;
  const input = operationInput();
  if (axisThreadSelected(type)) {
    const rotary = generateAxisThread(input, threadAxes());
    return {type, text: rotary.text, asProgram: true, input, rotary};
  }
  const asProgram = byId('primitive-as-program').checked;
  const isTemplate = Boolean(DdcsPrimitives.types[type].template);
  const snippet = asProgram && isTemplate ? '' : DdcsPrimitives.generate(type, input, imperial,
    type === 'threadTurn' || isPostedTurning(type) ? threadAxes() : undefined);
  const start = type === 'start' ? input.template : primitiveSettings[templateKey('start')]?.template;
  const end = type === 'end' ? input.template : primitiveSettings[templateKey('end')]?.template;
  if (type === 'threadTurn' && profile === 'ddcs') {
    throw new Error('LinuxCNC threading requires Generic controller. Select Spindle as A axis for DDCS preview.');
  }
  if (imperial && profile === 'ddcs') throw new Error('The DDCS post vocabulary requires Metric. Choose Generic controller for G20.');
  const text = asProgram ? assembleOperation(type, snippet, start, end) : snippet;
  DdcsModel.validateCommands(text, profile === 'ddcs');
  return {type, text, asProgram, input};
}

function chooseCutView(type) {
  if (DdcsPrimitives.types[type].template) return;
  const map = generated?.postedAxes?.map ?? generated?.thread?.rotary?.axes.map ?? previewAxes()?.map ??
    (type === 'threadTurn' || isPostedTurning(type) ? threadAxes().map : [0, 1, 2]);
  const hiddenAxis = map[isTurn(type) ? 1 : 2];
  const view = ['right', 'front', 'top'][hiddenAxis];
  const index = panels.findIndex(panel => panel.select.value === view);
  if (index >= 0) activeView = index;
  else {
    panels[activeView].select.value = view;
    panels[activeView].select.dispatchEvent(new Event('change'));
  }
  showActiveView();
}

function loadGeneratedProgram(type, text, input, rotary) {
  const source = text + '\n\n';
  const origin = DdcsPrimitives.types[type].template ? null : {type, inputs: {}};
  if (type === 'threadTurn') origin.thread = {input, imperial, source, rotary};
  if (isPostedTurning(type)) origin.postedAxes = threadAxes();
  const prepared = preparePreview(source, origin);
  replaceEditor(source, text.length + 1, origin);
  chooseCutView(type);
  run(undefined, 0, prepared);
  showWorkspace('simulate');
}

const steps = [];
const sequenceMessage = byId('sequence-message');
let editingStep;

function sequenceText(entries) {
  const profile = byId('command-set').value;
  const text = assembleOperation('sequence', DdcsPrimitives.millingSequence(entries, imperial),
    primitiveSettings[templateKey('start')]?.template, primitiveSettings[templateKey('end')]?.template);
  DdcsModel.validateCommands(text, profile === 'ddcs');
  return text;
}

function loadStep(step, setupOnly) {
  const {input, type} = step;
  const destination = setupOnly ? primitiveType.value : type;
  const values = setupOnly ? primitiveInput() : {...input};
  for (const key of ['tool', 'surface', 'clearance']) values[key] = input[key];
  delete values.touchX;
  delete values.touchY;
  touchReferences.set(destination, {touchX: input.touchX ?? 'center', touchY: input.touchY ?? 'center'});
  primitiveSettings[destination] = values;
  if (!setupOnly) editingStep = step;
  choosePrimitive(destination);
  if (compact.matches) showOperationPreview(false);
  else byId('process').scrollIntoView({block: 'nearest'});
}

function renderSequence() {
  const list = byId('step-list');
  list.replaceChildren();
  sequenceMessage.textContent = '';
  byId('step-count').textContent = steps.length ? steps.length + (steps.length === 1 ? ' step' : ' steps') : 'Add steps';
  byId('step-setup').hidden = byId('sequence-actions').hidden = !steps.length;
  const update = byId('step-update');
  update.hidden = !editingStep;
  if (editingStep) update.textContent = 'Update step ' + (steps.indexOf(editingStep) + 1);
  for (const [index, step] of steps.entries()) {
    const row = document.createElement('li');
    const {type, input} = step;
    const name = DdcsPrimitives.types[type].label;
    const label = [name, input.mode || input.layout, 'X' + displayNumber(DdcsSettings.decimal(input.x)) + ' Y' + displayNumber(DdcsSettings.decimal(input.y)), 'Depth ' + displayNumber(DdcsSettings.decimal(input.depth)) + ' ' + unit()].filter(Boolean).join(' · ');
    row.textContent = label;
    const buttons = document.createElement('div');
    buttons.className = 'step-actions';
    function action(text, handler, disabled = false) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text;
      button.setAttribute('aria-label', text + ' step ' + (index + 1));
      button.disabled = disabled;
      button.addEventListener('click', handler);
      buttons.append(button);
    }
    function move(to) {
      steps.splice(index, 1);
      steps.splice(to, 0, step);
      renderSequence();
    }
    action('Edit', () => loadStep(step, false));
    action('Up', () => move(index - 1), index === 0);
    action('Down', () => move(index + 1), index === steps.length - 1);
    action('Remove', () => {
      if (editingStep === step) editingStep = undefined;
      steps.splice(index, 1);
      renderSequence();
    });
    row.append(buttons);
    list.append(row);
  }
}

function storeStep(index) {
  try {
    const next = steps.slice();
    next[index] = {type: primitiveType.value, input: operationInput()};
    sequenceText(next);
    steps[index] = next[index];
    editingStep = undefined;
    renderSequence();
  } catch (error) {
    sequenceMessage.textContent = error.message;
  }
}
byId('step-add').addEventListener('click', () => storeStep(steps.length));
byId('step-update').addEventListener('click', () => storeStep(steps.indexOf(editingStep)));
byId('step-setup').addEventListener('click', () => loadStep(steps[0], true));
byId('sequence-run').addEventListener('click', () => {
  try {
    loadGeneratedProgram(steps[0].type, sequenceText(steps));
  } catch (error) {
    sequenceMessage.textContent = error.message;
  }
});
byId('sequence-save').addEventListener('click', async () => {
  try {
    const text = sequenceText(steps);
    preparePreview(text, {type: steps[0].type, inputs: {}});
    await writeNcFile(text + '\n', undefined, saveName('', 'milling-sequence'),
      message => { sequenceMessage.textContent = message; });
  } catch (error) {
    if (error.name !== 'AbortError') sequenceMessage.textContent = error.message;
  }
});

byId('primitive-insert').addEventListener('click', () => {
  try {
    const {type, text, asProgram, input, rotary} = generatedPrimitive();
    if (asProgram) {
      loadGeneratedProgram(type, text, input, rotary);
      return;
    }
    const insertion = DdcsPrimitives.insert(program.value, text, program.selectionStart, type);
    if (!DdcsPrimitives.types[type].template) {
      const prefix = insertion.text.slice(0, insertion.caret - text.length - 1);
      if (DdcsPrimitives.readTemplateCommands(prefix, ['units']).units !== unitCode()) {
        throw new Error('Set ' + unitCode() + ' before inserting a ' + unit() + ' snippet.');
      }
      if (isPostedTurning(type) && DdcsPrimitives.readTemplateCommands(prefix, ['positioning']).positioning !== 'G90') {
        throw new Error('Set G90 before inserting this turning snippet.');
      }
    }
    if ((type === 'threadTurn' || isPostedTurning(type)) && previewAxes()) {
      throw new Error('This turning snippet uses controller axes. Select Posted controller axes before inserting.');
    }
    replaceEditor(insertion.text, insertion.caret);
    byId('program-panel').open = true;
    editorMessage.textContent = 'Inserted ' + DdcsPrimitives.types[type].label.toLowerCase() + '. Load to update the preview.';
    showWorkspace('simulate');
    if (compact.matches) byId('program-panel').scrollIntoView();
  } catch (error) {
    primitiveMessage.textContent = error.message;
  }
});

function saveName(value, fallback, extension) {
  const name = value.trim() || fallback;
  if (/[\\/<>:"|?*\x00-\x1f]/.test(name)) throw new Error('Enter a file name without path separators or reserved characters.');
  const suffix = name.match(/\.[^.]+$/)?.[0];
  const knownExtension = ncExtensions.find(item => item === suffix?.toLowerCase());
  return {
    suggestedName: (knownExtension ? name.slice(0, -knownExtension.length) || fallback : name) +
      (extension || knownExtension || '.nc'),
    extension: extension || knownExtension || '.nc'
  };
}

async function writeNcFile(content, target, name, report) {
  if (!target) {
    const {suggestedName, extension} = name;
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        target = await window.showSaveFilePicker({suggestedName, types: ncFileTypes([extension])});
      } catch (error) {
        if (error.name !== 'SecurityError') throw error;
      }
    }
    if (!target) {
      downloadText(content, suggestedName, 'text/plain');
      report('Download requested · ' + suggestedName);
      return;
    }
  }
  const stream = await target.createWritable();
  try {
    await stream.write(content);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
  report(target.name + ' · saved');
  return target;
}

async function saveFile(asNew) {
  const content = program.value;
  const status = byId('file-status');
  const programError = byId('program-error');
  try {
    if (generated?.thread?.rotary || content.includes(DdcsPrimitives.axisThreadMarker)) {
      throw new Error(DdcsPrimitives.axisThreadExportReason);
    }
    DdcsModel.validateCommands(content, byId('command-set').value === 'ddcs');
  } catch (error) {
    programError.textContent = error.message;
    programError.hidden = false;
    return;
  }
  programError.hidden = true;
  try {
    const name = asNew ? saveName(byId('program-file-name').value, 'program', byId('save-extension').value) : undefined;
    if (!asNew && !fileHandle) return;
    const target = await writeNcFile(content, asNew ? undefined : fileHandle, name, message => { status.textContent = message; });
    if (target) selectFile(target, target.name, 'saved');
    persist();
  } catch (error) {
    if (error.name !== 'AbortError') status.textContent = error.message;
  }
}
for (const id of ['program-file-name', 'primitive-file-name']) {
  byId(id).addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) event.preventDefault();
  });
}
byId('save').addEventListener('click', () => saveFile(false));
byId('save-as').addEventListener('click', () => saveFile(true));

const primitiveSaveTargets = new Map();
async function savePrimitive(asNew) {
  const revision = primitiveRevision;
  const report = message => {
    if (revision === primitiveRevision) primitiveFileStatus.textContent = message;
  };
  try {
    const {text, rotary} = generatedPrimitive();
    if (rotary) {
      const trial = DdcsPrimitives.axisThreadTestNc(rotary);
      await writeNcFile(trial + '\n', undefined, saveName('', 'ddcs-ya-dry-run', '.nc'), report);
      return;
    }
    const key = primitiveKey();
    const field = byId('primitive-file-name');
    const name = saveName(field.value, primitiveBaseName());
    const previous = primitiveSaveTargets.get(key);
    const target = await writeNcFile(text + '\n',
      !asNew && previous?.suggestedName === name.suggestedName ? previous.handle : undefined, name, report);
    if (target) {
      primitiveSaveTargets.set(key, {handle: target, suggestedName: name.suggestedName});
    }
    persist();
  } catch (error) {
    if (error.name !== 'AbortError') report(error.message);
  }
}
byId('primitive-save').addEventListener('click', () => savePrimitive(false));
byId('primitive-save-as').addEventListener('click', () => savePrimitive(true));
byId('export').addEventListener('click', () => {
  const rows = result.samples.map(({time, line, command, table, angle}) =>
    [time, line, ...command.map(distance), ...table.map(distance), ...(result.rotary ? [angle] : [])].join(','));
  rows.unshift(['time_s', 'line', ...['command', 'table'].flatMap(name => ['x', 'y', 'z'].map(axis => name + '_' + axis + '_' + unit())), ...(result.rotary ? ['command_a_deg'] : [])].join(','));
  downloadText(rows.join('\n') + '\n', 'ddcs-simulation.csv', 'text/csv');
});
const configurationType = byId('configuration-type');
const configurationInput = byId('configuration-input');
const configurationSpindle = byId('configuration-spindle');
const configurationMount = byId('configuration-mount');
const configurationInsert = byId('configuration-insert');
const configurationSigns = byId('configuration-signs');
const layoutPreview = byId('layout-preview');
const legacyTypes = {lathe: 'lathe', sherlineLathe: 'lathe', vertical: 'columnLathe', sherlineVertical: 'columnLathe'};
const savedType = restored.configuration?.type ?? legacyTypes[restored.layoutSettings?.type];
const configuration = {
  type: Object.hasOwn(CncLayouts.presets, savedType) ? savedType : 'verticalMill',
  profiles: Object.fromEntries(Object.keys(CncLayouts.presets).map(id =>
    [id, CncLayouts.kinematics(id, restored.configuration?.profiles?.[id])]))
};
if (configuration.profiles.lathe.mount === 'head') configuration.profiles.lathe.mount = 'cross';
for (const [id, {label}] of Object.entries(CncLayouts.presets)) configurationType.add(new Option(label, id));
for (const axis of letters) configurationSpindle.add(new Option(axis, axis));
for (const [id, label] of Object.entries(CncLayouts.mounts)) configurationMount.add(new Option(label, id));

function axisSelector(labelText, parent, options) {
  const label = document.createElement('label');
  label.textContent = labelText;
  const select = document.createElement('select');
  for (const [text, value] of options) select.add(new Option(text, value));
  label.append(select);
  parent.append(label);
  return select;
}
const componentAxes = Object.values(CncLayouts.components).map(label =>
  axisSelector(label, byId('configuration-axes'), letters.map(axis => [axis, axis])));
const camSigns = ['X', 'Y', 'Z'].map(axis => axisSelector('CAM ' + axis + ' direction',
  configurationSigns, [['Positive', '1'], ['Negative', '-1']]));

function drawConfiguration() {
  const {type, profiles} = configuration;
  const {faces, arrows, fixed} = CncLayouts.configurationDrawing(type, profiles[type]);
  const corners = [...faces.flatMap(face => face.points), ...arrows.flatMap(arrow => arrow.points), ...(fixed ?? [])];
  const left = Math.min(...corners.map(([x]) => x)), right = Math.max(...corners.map(([x]) => x));
  const top = Math.min(...corners.map(([, y]) => y)), bottom = Math.max(...corners.map(([, y]) => y));
  const scale = Math.min(324 / (right - left), 202 / (bottom - top));
  const screen = ([x, y]) => [180 + (x - (left + right) / 2) * scale, 119 + (y - (top + bottom) / 2) * scale];
  layoutPreview.replaceChildren();
  layoutPreview.setAttribute('viewBox', '0 0 360 238');
  layoutPreview.setAttribute('aria-label', CncLayouts.presets[type].label + ' reference arrangement');
  for (const face of faces) {
    const points = face.points.map(point => screen(point).join(',')).join(' ');
    svgNode(layoutPreview, 'polygon', {points, class: face.kind + (face.curved ? ' curved' : ''), style: '--face-shade:' + face.shade + '%'});
  }
  for (const {axis, points} of arrows) {
    const [[x1, y1], [x2, y2]] = points.map(screen);
    const length = Math.hypot(x2 - x1, y2 - y1);
    const dx = (x2 - x1) / length, dy = (y2 - y1) / length;
    const group = svgNode(layoutPreview, 'g', {class: 'configuration-arrow', style: 'color:' + axisColor(letters.indexOf(axis))});
    const head = (x, y, direction) => {
      const px = x - dx * 6 * direction, py = y - dy * 6 * direction;
      return 'M ' + (px - dy * 3) + ' ' + (py + dx * 3) + ' L ' + x + ' ' + y +
        ' L ' + (px + dy * 3) + ' ' + (py - dx * 3);
    };
    svgNode(group, 'path', {d: 'M ' + x1 + ' ' + y1 + ' L ' + x2 + ' ' + y2 +
      ' ' + head(x1, y1, -1) + ' ' + head(x2, y2, 1)});
    const side = Math.abs(dx) < .15 ? 1 : Math.sign(dx);
    svgNode(group, 'text', {x: (x1 + x2) / 2 - dy * 13 * side, y: (y1 + y2) / 2 + dx * 13 * side}, axis);
  }
  if (fixed) {
    const [[x1, y1], [x2, y2]] = fixed.map(screen);
    svgNode(layoutPreview, 'path', {class: 'configuration-leader', d: 'M ' + x1 + ' ' + y1 + ' L ' + x2 + ' ' + y2});
    svgNode(layoutPreview, 'text', {class: 'configuration-fixed', x: x2, y: y2 - 7}, 'Fixed headstock');
  }

}

function showConfiguration() {
  const {type, profiles} = configuration;
  const profile = profiles[type];
  const {map, signs, turning} = CncLayouts.programAxes(type, profile);
  configurationType.value = type;
  const cam = Boolean(previewAxes());
  configurationInput.value = cam ? 'cam' : 'controller';
  configurationInput.disabled = Boolean(generated?.thread?.rotary || generated?.postedAxes);
  configurationSpindle.value = profile.spindle;
  const fixed = type === 'lathe';
  const movingMount = configurationMount.querySelector('[value="head"]');
  movingMount.hidden = movingMount.disabled = fixed;
  configurationMount.value = profile.mount;
  componentAxes[2].parentElement.hidden = fixed;
  configurationInsert.value = profile.insertDirection;
  byId('configuration-insert-label').hidden = type !== 'columnLathe' || profile.mount !== 'cross';
  componentAxes.forEach((select, index) => { select.value = profile.axes[index]; });
  camSigns.forEach((select, index) => {
    select.value = signs[index];
    select.parentElement.hidden = turning && index === 1;
  });
  const posting = turning && generated?.thread?.source === program.value && !cam && !generated.thread.rotary;
  const turningSetup = turning && (axisThreadSelected(primitiveType.value) || isPostedTurning(primitiveType.value));
  configurationSigns.hidden = !cam && !posting && !turningSetup;
  for (const index of [0, 2]) {
    const label = posting || turningSetup ? (index === 0 ? 'Radial ' : 'Axial ') + letters[map[index]] : 'CAM ' + letters[index];
    camSigns[index].parentElement.firstChild.data = label + ' direction';
  }
  byId('configuration-name').textContent = ' · ' + CncLayouts.presets[type].label;
  const mapping = map.flatMap((axis, index) => turning && index === 1 ? [] :
    [letters[index] + ' → ' + (signs[index] < 0 ? '−' : '+') + letters[axis]]).join(', ');
  const note = byId('preview-axes');
  const postedThread = generated?.thread && !cam;
  note.hidden = !cam && !postedThread && !generated?.postedAxes;
  note.textContent = cam ? 'CAM ' + mapping : generated?.thread?.rotary ?
    'Thread · absolute Y/A' : postedThread ? 'Thread · posted axes' : generated?.postedAxes ? 'Turning · posted axes' : '';
  const spindleNote = (cam || posting) && letters[map[2]] !== profile.spindle ?
    ' The axial slide uses ' + letters[map[2]] + ', while the spindle points along ' + profile.spindle + '.' : '';
  const stock = turning ? (type === 'lathe' ? 'Workpiece rotates on the fixed headstock.' :
    'Workpiece rotates on the moving headstock.') : 'Workpiece is mounted on the cross slide.';
  const gang = type === 'columnLathe' ?
    ' Radial feed: ' + profile.axes[1] + '. Axial feed: ' + profile.axes[2] +
    '. Gang tool selection: ' + profile.axes[0] + ' in posted NC.' : '';
  byId('configuration-map').textContent = (cam ?
    'CAM ' + mapping + (turning ? ' (X is radius).' : '.') : 'Program uses controller XYZ directly.') + ' ' + stock + gang + spindleNote;
  drawConfiguration();
}
function applyConfiguration(updateView = false, changeAxes = updateView) {
  if (changeAxes && (primitiveType.value === 'threadTurn' || isPostedTurning(primitiveType.value))) renderPrimitive();
  const thread = generated?.thread;
  // Only rebuild pristine generator output. Never rewrite an opened file or edits.
  if (changeAxes && thread && !thread.rotary && program.value === thread.source) {
    const snippet = DdcsPrimitives.generate('threadTurn', thread.input, thread.imperial, threadAxes());
    const source = DdcsPrimitives.assemble(snippet, (thread.imperial ? 'G20' : 'G21') + '\nG90\nG54') + '\n\n';
    generated = {...generated, inputs: {}, thread: {...thread, source}};
    program.value = source;
    editorState = editorSnapshot();
  }
  showConfiguration();
  if (generated && updateView && (!thread || generated.thread.source === program.value)) chooseCutView(generated.type);
  persist();
  run(undefined, currentTime);
}
configurationType.addEventListener('change', () => {
  configuration.type = configurationType.value;
  byId('tool-direction').value = 'configuration';
  applyConfiguration(true);
});
configurationInput.addEventListener('change', () => {
  if (generated) generated.inputs[configuration.type] = configurationInput.value;
  else configuration.profiles[configuration.type].input = configurationInput.value;
  applyConfiguration(true, false);
});
configurationSpindle.addEventListener('change', () => {
  configuration.profiles[configuration.type].spindle = configurationSpindle.value;
  byId('tool-direction').value = 'configuration';
  applyConfiguration();
});
configurationMount.addEventListener('change', () => {
  configuration.profiles[configuration.type].mount = configurationMount.value;
  byId('tool-direction').value = 'configuration';
  applyConfiguration();
});
configurationInsert.addEventListener('change', () => {
  configuration.profiles[configuration.type].insertDirection = configurationInsert.value;
  byId('tool-direction').value = 'configuration';
  applyConfiguration();
});
componentAxes.forEach((select, index) => select.addEventListener('change', () => {
  const {axes} = configuration.profiles[configuration.type];
  const other = axes.indexOf(select.value);
  [axes[index], axes[other]] = [axes[other], axes[index]];
  applyConfiguration(true);
}));
camSigns.forEach((select, index) => select.addEventListener('change', () => {
  configuration.profiles[configuration.type].signs[index] = Number(select.value);
  applyConfiguration(false, true);
}));
themeButton.addEventListener('click', () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try { storage?.setItem('cnc-theme', root.dataset.theme); } catch { /* Session only. */ }
  palette = readPalette();
  drawConfiguration();
  panels.forEach(rebuild);
  panels.forEach(draw);
});
showConfiguration();
positionDrawing();

restore();
// Bind only application labels. Never rewrite NC text, uploaded names or user templates.
const unitLabels = [];
for (const element of document.querySelectorAll('#turning-note, #setup-panel th, #setup-panel label, #setup-panel .info span, #overlays label, .view-metrics th')) {
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && /\bmm\b/.test(node.data)) unitLabels.push([node, node.data]);
  }
}
function refreshUnits() {
  for (const [node, original] of unitLabels) node.data = unitText(original);
  for (const view of diagramViews) view.querySelector('text').textContent = unit();
  refreshMachineLabels(machineProfiles[machineIndex]);
}
byId('units').addEventListener('change', event => {
  const inputs = [...setupControls, ...Object.values(machineControls).flatMap(axis => Object.values(axis))];
  const before = inputs.map(control => [control, readMeasure(control), controlValues.get(control).kind]);
  const open = [...primitiveFields.querySelectorAll('details.primitive-group')].map(group => group.open);
  imperial = event.target.value === 'imperial';
  for (const args of before) setMeasure(...args);
  refreshUnits();
  renderPrimitive();
  primitiveFields.querySelectorAll('details.primitive-group').forEach((group, i) => { group.open = open[i]; });
  if (result) {
    refreshErrors();
    updateGrid();
    panels.forEach(rebuild);
    seek(currentTime);
  }
  persist();
});
for (const control of setupControls) setMeasure(control, control.value);
refreshUnits();
if (!restored.configuration && configuration.type !== 'verticalMill') byId('tool-direction').value = 'configuration';
showWorkspace(restored.mode === 'simulate' ? 'simulate' : 'generate');
updateEditorWidth(restored.editorWidth ?? Number(restored.values?.['editor-width'] ?? 55));
updateCommandSet();
updateMechanics();
run(undefined, restored.time);
