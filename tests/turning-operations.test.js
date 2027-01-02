// SPDX-License-Identifier: Apache-2.0
const test = require('node:test');
const assert = require('node:assert/strict');
const {generate, assemble} = require('../primitives');
const {simulate, validateCommands} = require('../model');
const {kinematics, programAxes} = require('../layouts');

const machine = {start: [0, 0, 0], rapid: 200, gap: [0, 0, 0], preload: [1, 1, 1]};
const run = (snippet, imperial = false) => simulate(
  assemble(snippet, (imperial ? 'G20' : 'G21') + '\nG90\nG54'), machine);

test('boring reaches the inside diameter and retracts in the hole before each return', () => {
  const nc = generate('boring', {stock: 10, finished: 11.6, radialStep: .3, length: 7});
  const moves = nc.split('\n').slice(1);
  assert.deepEqual(moves.slice(0, 6), ['G0 Z2', 'G0 X4.5', 'G1 X5.3 F100', 'G1 Z-7 F100',
    'G1 X4.5 F100', 'G0 Z2']);
  assert.deepEqual(moves.filter(line => /^G1 X5/.test(line)), ['G1 X5.3 F100', 'G1 X5.6 F100', 'G1 X5.8 F100']);
  assert.deepEqual(run(nc).samples.at(-1).command, [4.5, 0, 2]);
  assert.throws(() => generate('boring', {stock: 10, finished: 10}), /larger/);
  assert.throws(() => generate('boring', {stock: 10, radialGap: 5}), /clearance/);
});

test('facing uses bounded axial steps, cuts inward and lifts off the face before moving out', () => {
  const nc = generate('turnFace', {stock: 24, face: 3, faceDepth: .9, axialStep: .4, stopDiameter: 8});
  const lines = nc.split('\n');
  assert.deepEqual(lines.slice(1, 7), ['G0 Z5', 'G0 X13', 'G1 Z2.6 F100', 'G1 X4 F100', 'G0 Z5', 'G0 X13']);
  assert.deepEqual(lines.filter(line => /^G1 Z/.test(line)), ['G1 Z2.6 F100', 'G1 Z2.2 F100', 'G1 Z2.1 F100']);
  assert.match(generate('turnFace', {}), /G1 X0 F100/);
  assert.deepEqual(run(nc).samples.at(-1).command, [13, 0, 5]);
  assert.throws(() => generate('turnFace', {stopDiameter: -1}), /Stop diameter/);
  assert.throws(() => generate('turnFace', {stopDiameter: 24}), /smaller/);
});

test('new turning primitives preserve signed machine coordinates and convert inch output', () => {
  const axes = programAxes('lathe', kinematics('lathe', {axes: ['Z', 'Y', 'X'], signs: [-1, 1, -1]}));
  const bore = generate('boring', {face: 2, length: 7}, false, axes);
  assert.match(bore, /G0 Y0\nG0 Z-4.5/);
  assert.match(bore, /G1 Y9 F100/);
  assert.doesNotThrow(() => validateCommands(bore, true));
  assert.ok(run(bore).samples.every(({command}) => command[0] === 0));
  const face = generate('turnFace', {stock: 25.4, faceDepth: 2.54, axialStep: 2.54, feed: 25.4}, true, axes);
  assert.match(face, /G1 Y0\.1 F1/);
  const samples = run(face, true).samples;
  assert.ok(samples.some(({command}) => Math.abs(command[1] - 2.54) < 1e-8));
});
