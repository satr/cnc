// SPDX-License-Identifier: Apache-2.0
(function () {
  'use strict';
  // All lengths in application state, simulator samples and machine files use mm.
  const inch = 25.4;
  const scales = {length: inch, mass: 0.45359237, resistance: 4.4482216152605, torque: 0.1129848290276167};
  const machineUnits = {lead: 'length', speed: 'length', acceleration: 'length',
    mass: 'mass', resistance: 'resistance', torque: 'torque'};
  function format(value, digits = 9) {
    const text = value.toFixed(digits).replace(/\.?0+$/, '');
    return text === '-0' ? '0' : text;
  }
  function display(value, imperial, kind = 'length') {
    if (!imperial || !kind || !Number.isFinite(Number(value)) || String(value).trim() === '') return String(value);
    return format(Number(value) / scales[kind], 7);
  }
  function canonical(value, imperial, kind = 'length') {
    const raw = String(value).trim().replace(',', '.');
    if (!imperial || !kind || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) return String(value);
    return format(Number(raw) * scales[kind], 12);
  }
  // Common ISO metric and Unified coarse/fine series. #5 is exactly 1/8 inch.
  const metric = [
    [1,.25,.2], [1.2,.25,.2], [1.4,.3,.2], [1.6,.35,.2], [1.8,.35,.2],
    [2,.4,.25], [2.2,.45,.25], [2.5,.45,.35], [3,.5,.35], [3.5,.6,.35],
    [4,.7,.5], [5,.8,.5], [6,1,.75,.5], [7,1,.75,.5], [8,1.25,1,.75,.5],
    [10,1.5,1.25,1,.75,.5], [12,1.75,1.5,1.25,1], [14,2,1.5,1.25,1],
    [16,2,1.5,1], [18,2.5,2,1.5,1], [20,2.5,2,1.5,1], [22,2.5,2,1.5,1],
    [24,3,2,1.5,1], [27,3,2,1.5], [30,3.5,3,2,1.5], [33,3.5,3,2,1.5],
    [36,4,3,2,1.5], [39,4,3,2,1.5], [42,4.5,4,3,2,1.5], [48,5,4,3,2,1.5]
  ].map(([major, ...pitches]) => ({name: 'M' + major, major, pitches}));
  const imperial = [
    ['#1',.073,64,72], ['#2',.086,56,64], ['#3',.099,48,56], ['#4',.112,40,48],
    ['1/8″ (#5)',.125,40,44], ['#6',.138,32,40], ['#8',.164,32,36],
    ['#10',.19,24,32], ['#12',.216,24,28], ['1/4″',.25,20,28], ['5/16″',5/16,18,24],
    ['3/8″',3/8,16,24], ['7/16″',7/16,14,20], ['1/2″',.5,13,20], ['9/16″',9/16,12,18],
    ['5/8″',5/8,11,18], ['3/4″',.75,10,16], ['7/8″',.875,9,14], ['1″',1,8,12]
  ].map(([name, diameter, ...tpi]) => ({name, major: diameter * inch, tpi, pitches: tpi.map(n => inch / n)}));
  const series = {Metric: metric, Imperial: imperial, Custom: []};

  // ISO 724 design depths. For UN use the basic 60° profile (D1 = d1).
  // Custom angles retain the same proportions of the fundamental triangle.
  function diameterDifference(family, side, pitch, angle) {
    if (!(pitch > 0 && angle >= 1 && angle < 180)) return NaN;
    const height = pitch / (2 * Math.tan(angle * Math.PI / 360));
    return height * (side === 'External' && family !== 'Imperial' ? 17 / 12 : 5 / 4);
  }
  const api = {inch, machineUnits, format, display, canonical, series, diameterDifference};
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.CncUnits = api;
}());
