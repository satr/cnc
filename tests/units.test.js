// SPDX-License-Identifier: Apache-2.0
const assert = require('node:assert/strict');
const {test} = require('node:test');
const units = require('../units');
const {generate, assemble, millingSequence} = require('../primitives');
const {simulate, validateCommands} = require('../model');

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' expected ' + b);
const run = (text, inch) => simulate(assemble(text, (inch ? 'G20' : 'G21') + '\nG90\nG54'), {
  start: [0, 0, 0], rapid: 254, gap: [0, .1, 0], preload: [1, 1, 1]
});

test('common ISO sizes have coarse and fine options and distinct internal and external roots', () => {
  const {major, pitches} = units.series.Metric.find(row => row.name === 'M2');
  assert.deepEqual(pitches, [.4, .25]);
  near(major - units.diameterDifference('Metric', 'Internal', .4, 60), 1.567, .0005);
  near(major - units.diameterDifference('Metric', 'External', .4, 60), 1.509, .0005);
  near(10 - units.diameterDifference('Metric', 'External', 1.5, 60), 8.16, .0005);
  assert.ok(Number.isNaN(units.diameterDifference('Custom', 'Internal', 0, 60)));
});

test('Unified threads use TPI independent of the displayed units', () => {
  const eighth = units.series.Imperial.find(row => row.name.startsWith('1/8'));
  near(eighth.major, 3.175);
  near(eighth.pitches[0], .635);
  near(eighth.pitches[1], 25.4 / 44);
  const quarter = units.series.Imperial.find(row => row.name.startsWith('1/4'));
  assert.deepEqual(quarter.tpi, [20, 28]);
  near((quarter.major - units.diameterDifference('Imperial', 'Internal', quarter.pitches[0], 60)) / 25.4, .195873);
  for (const [family, entries] of Object.entries(units.series)) {
    for (const {major, pitches} of entries) {
      for (const pitch of pitches) {
        for (const side of ['Internal', 'External']) {
          const minor = major - units.diameterDifference(family, side, pitch, 60);
          assert.ok(minor > 0 && minor < major);
          assert.match(generate('threadTurn', {minor, major, pitch, side, radialGap: .05}), /G33/);
        }
      }
    }
  }
});

test('unit conversion preserves signs, blank values, ratios and physical machine parameters', () => {
  assert.equal(units.canonical('1,25', true), '31.75');
  assert.equal(units.display(-50.8, true), '-2');
  assert.equal(units.display('', true), '');
  assert.equal(units.display(95, true, null), '95');
  near(+units.canonical('1', true, 'mass'), .45359237);
  near(+units.canonical('1', true, 'resistance'), 4.448221615);
  near(+units.canonical('1', true, 'torque'), .112984829);
});

test('G20 and G21 programs preserve axis geometry, angular values, G33 timing and feed', () => {
  for (const [type, input] of [
    ['line', {endX: 25.4, endY: -12.7, feed: 254, tool: 2.54, touchX: 'left'}],
    ['rectangle', {}], ['circle', {arcOutput: 'native XY'}], ['arc', {arcOutput: 'native XY', sweep: -90}],
    ['holes', {holeMethod: 'helical'}], ['turning', {}], ['threadMill', {starts: 2, pitch: .75}],
    ['threadTurn', {pitch: 1.27, starts: 3, rpm: 150}]
  ]) {
    const metric = run(generate(type, input), false);
    const code = generate(type, input, true);
    if (type === 'threadTurn') assert.match(code, /S150[\s\S]*G33 Z-\S+ K0.15\n/);
    const inch = run(code, true);
    near(metric.nominalDuration, inch.nominalDuration, .002);
    const endpoint = inch.samples.at(-1).command;
    metric.samples.at(-1).command.forEach((v, i) => near(v, endpoint[i], .00002));
  }
});

test('inch sequence scales center offsets and feeds, keeps DDCS strict and rejects mid-program unit changes', () => {
  const input = {x: 25.4, y: 0, tool: 2.54, surface: 0, clearance: 12.7, feed: 254, endX: 50.8, endY: 0};
  const nc = millingSequence([{type: 'line', input}, {type: 'line', input}], true);
  assert.match(nc, /G0 X1 Y0/);
  assert.match(nc, /X2 Y0 F10/);
  assert.throws(() => validateCommands('G20', true));
  assert.throws(() => run('G21\nG1 X1 F2', true));
  assert.throws(() => run('G20\nG1 X1 F2', false));
  const arc = run('G17\nG0 X1\nG3 X0 Y1 I-1 J0 F10', true);
  near(arc.samples.at(-1).command[1], 25.4);
  near(arc.nominalDuration, 6 + 3 * Math.PI, .004);
});
