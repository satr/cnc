// SPDX-License-Identifier: Apache-2.0
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {generate, assemble, threadPlan} = require('../primitives');
const {simulate, validateCommands} = require('../model');

const setup = {start: [0, 0, 0], rapid: 200, gap: [0, 0, 0], preload: [1, 1, 1]};
const run = code => simulate(assemble(code, 'G21\nG90\nG54'), setup);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + ' expected ' + b);
const base = {major: 12, minor: 11, pitch: 1, length: 4.5, radialStep: .2};

test('mill helices reach the correct radius and Z for either hand and surface', () => {
  for (const side of ['Internal', 'External']) {
    for (const hand of ['Right', 'Left']) {
      const code = generate('threadMill', {...base, side, hand, x: 2, y: -3, touchX: 'left', surface: 1});
      const arcs = code.split('\n').filter(line => /^G[23] /.test(line));
      assert.equal(arcs.length, 27);
      assert.ok(arcs.every(line => line.startsWith(hand === 'Right' ? 'G2 ' : 'G3 ')));
      const {samples} = run(code);
      const points = samples.filter(s => s.command[2] === -3.5);
      const [x, y] = points.at(-2).command;
      near(Math.hypot(x - 4, y + 3), side === 'Internal' ? 4 : 7.5);
      assert.equal(samples.at(-1).command[2], 5);
    }
  }
});

test('three mill starts are separated by 120 degrees and descend one lead per turn', () => {
  const code = generate('threadMill', {...base, starts: 3, length: 3, radialStep: .5});
  const entries = code.split('\n').filter(line => /^G1 X/.test(line)).filter((_, i) => i % 2 === 0);
  assert.equal(entries.length, 3);
  entries.forEach((line, i) => {
    const [, x, y] = /X(\S+) Y(\S+)/.exec(line);
    near(+x, 4 * Math.cos(i * 2 * Math.PI / 3));
    near(+y, 4 * Math.sin(i * 2 * Math.PI / 3));
  });
  assert.equal(code.match(/^G2 .* Z-3 /gm).length, 3);
});

test('turning indexes each start by a pitch, retracts and keeps the final radius', () => {
  for (const side of ['External', 'Internal']) {
    for (const hand of ['Right', 'Left']) {
      const code = generate('threadTurn', {...base, side, hand, starts: 3, rpm: 120});
      assert.ok(code.includes(hand === 'Right' ? 'M3' : 'M4'));
      assert.doesNotMatch(code, /^G1 /m);
      assert.throws(() => validateCommands(code, true));
      validateCommands(code);
      const lines = code.split('\n');
      const cuts = lines.flatMap((line, i) => line === 'G33 Z-4.5 K3' ? [i] : []);
      assert.equal(cuts.length, 9);
      cuts.forEach((i, j) => {
        assert.equal(lines[i - 2], 'G0 Z' + (3 + Math.floor(j / 3)));
        assert.equal(lines[i + 1], side === 'Internal' ? 'G0 X5' : 'G0 X6.5');
        if (j % 3 === 2) assert.equal(lines[i - 1], side === 'Internal' ? 'G0 X6' : 'G0 X5.5');
      });
      const result = run(code);
      assert.equal(result.synchronized, true);
      const i = result.samples.findIndex(sample => sample.line === cuts[0] + 5);
      near(result.samples[i].time - result.samples[i - 1].time, 7.5 / 6);
    }
  }
});

test('both flank directions converge to the same final V at the chosen angle', () => {
  for (const type of ['threadMill', 'threadTurn']) {
    for (const [flank, sign] of [['Both', 0], ['+Z flank', 1], ['−Z flank', -1]]) {
      const p = threadPlan(type, {...base, flank, angle: 90});
      near(p.paths[0].shift, sign * .3);
      near(p.paths.at(-1).shift, 0);
      assert.ok(run(generate(type, {...base, flank, angle: 90})).samples.length);
    }
  }
});

test('reject bad clearance, unsupported tooling, overlapping grooves and excessive work', () => {
  for (const input of [{starts: 0}, {starts: 1.5}, {hand: 'unknown'}, {minor: 12}, {angle: 180},
    {pitch: .2}, {form: 'Multi-row', starts: 2}, {tool: 11}, {neck: 3}, {reach: 4.5},
    {surface: 5}, {preset: 'M2 × 0.4'}, {radialStep: .0001}, {tool: ''}]) {
    assert.throws(() => generate('threadMill', {...base, ...input}));
  }
  assert.throws(() => generate('threadTurn', {...base, side: 'Internal', radialGap: 6}));
  for (const [preset, pitch] of [['M2 × 0.4', .4], ['M3 × 0.5', .5]]) {
    const code = generate('threadMill', {...base, preset, pitch, minor: 11.6, tool: 2, neck: 1, reach: 6, form: 'Multi-row'});
    assert.ok(run(code).samples.length);
  }
});

test('G33 playback requires a running fixed-speed spindle, radius mode and axial motion', () => {
  const prefix = 'G8\nG97\nS120\nM3\n';
  for (const line of ['G33 Z-1', 'G33 Z-1 K0', 'G33 X1 K1', 'G33 Z-1 K1 F20', 'M5\nG33 Z-1 K1']) {
    assert.throws(() => run(prefix + line));
  }
  for (const word of prefix.trim().split('\n')) {
    assert.throws(() => run(prefix.replace(word + '\n', '') + 'G33 Z-1 K1'));
  }
});

test('indexed flank offsets change Z entry, never the common end or thread lead', () => {
  for (const [flank, expected] of [['+Z flank', 3.8], ['−Z flank', 3.2]]) {
    const nc = generate('threadTurn', {...base, flank, angle: 90});
    const entries = [...nc.matchAll(/^G0 Z(\S+)\nG0 X\S+\nG33 /gm)].map(match => Number(match[1]));
    near(entries[0], expected);
    near(entries.at(-1), 3.5);
    assert.equal(nc.match(/^G33 Z-4.5 K1$/gm).length, 3);
  }
});

test('indexed preview bypasses drive timing and preserves a remapped axial feed', () => {
  const result = simulate(assemble('G8\nG97\nS120\nM3\nG33 Z-6 K1', 'G21\nG90\nG54'), {
    ...setup, programAxes: {map: [0, 2, 1], signs: [1, 1, -1], turning: true},
    motionPlanner: () => assert.fail('Unexpected drive model')
  });
  assert.equal(result.samples.at(-1).time, 3);
  assert.deepEqual(result.samples.at(-1).command, [0, 6, 0]);
});

test('generated M5 thread follows the selected slides while posted NC keeps its axes', () => {
  const {kinematics, previewAxes} = require('../layouts');
  const code = generate('threadTurn', {major: 5, minor: 4.018505, pitch: .8, length: 5, radialStep: .1});
  assert.match(code, /^G33 Z-5 K0\.8$/m);
  const source = assemble(code, 'G21\nG90\nG54');
  const fixed = kinematics('lathe', {mount: 'fixed'});
  const play = programAxes => simulate(source, {...setup, start: [0, 0, 7], programAxes}).samples;
  const samples = play(previewAxes('lathe', fixed, true));
  assert.ok(samples.every(s => s.command[2] === 7));
  assert.equal(Math.min(...samples.map(s => s.command[1])), -5);
  assert.equal(fixed.input, 'controller');
  for (const axes of [previewAxes('lathe', fixed), previewAxes('lathe', fixed, true, 'controller')]) {
    const posted = play(axes);
    assert.ok(posted.every(s => s.command[1] === 0));
    assert.equal(Math.min(...posted.map(s => s.command[2])), -5);
  }
  const moving = play(previewAxes('columnLathe', kinematics('columnLathe'), true));
  assert.ok(moving.every(s => s.command[0] === 0));
  assert.ok(moving.some(s => s.command[1] > 0 && s.command[2] === -5));
  const custom = kinematics('lathe', {axes: ['Y', 'X', 'Z'], signs: [1, 1, -1]});
  assert.ok(play(previewAxes('lathe', custom, true)).some(s => s.command[0] === 5 && s.command[1] > 0));
});

test('fixed-headstock thread posts X and Y directly, including approach and return', () => {
  const {kinematics, programAxes} = require('../layouts');
  const axes = programAxes('lathe', kinematics('lathe'));
  const nc = generate('threadTurn', {major: 5, minor: 4.018505, pitch: .8, length: 5}, false, axes);
  assert.match(nc, /^G17$/m);
  assert.match(nc, /^G0 Y3\nG0 X3$/m);
  assert.equal(nc.match(/^G33 Y-5 K0\.8$/gm).length, 5);
  assert.doesNotMatch(nc, /Z/);
  const {samples} = simulate(assemble(nc, 'G21\nG90\nG54'), {...setup, start: [0, 0, 7]});
  assert.ok(samples.every(s => s.command[2] === 7));
  assert.deepEqual(samples.at(-1).command, [3, 3, 7]);
});

test('thread output respects the axial sign, face coordinate, units and moving headstock', () => {
  const {kinematics, programAxes} = require('../layouts');
  const axes = programAxes('lathe', kinematics('lathe', {axes: ['Y', 'X', 'Z'], signs: [-1, 1, -1]}));
  const nc = generate('threadTurn', {...base, face: 2.54, pitch: 1.27, length: 5.08, flank: '+Z flank'}, true, axes);
  assert.match(nc, /−X flank/);
  assert.match(nc, /^G33 X0\.3 K0\.05$/m);
  const {samples} = simulate(assemble(nc, 'G20\nG90\nG54'), setup);
  assert.ok(samples.some(s => s.command[1] < 0 && Math.abs(s.command[0] - 7.62) < 1e-6));
  const moving = generate('threadTurn', base, false, programAxes('columnLathe', kinematics('columnLathe')));
  assert.match(moving, /^G19$/m);
  assert.match(moving, /^G0 Y6\.5$/m);
  assert.ok(run(moving).samples.every(s => s.command[0] === 0));
  assert.throws(() => run(moving.replace('G19', 'G17')));
});

test('thread drawing uses lead, handedness and the full fractional turn at the end', () => {
  const {threadHelix} = require('../view');
  const input = {major: 5, minor: 4.018505, pitch: .8, length: 5};
  for (const hand of ['Right', 'Left']) {
    const plan = threadPlan('threadTurn', {...input, hand});
    const [curve] = threadHelix(plan);
    const radius = (input.major + input.minor) / 4;
    near(curve[0][0], radius);
    near(curve[40][0], radius);
    near(curve[40][2], -.8);
    near(curve.at(-1)[0], 0);
    near(curve.at(-1)[1], hand === 'Right' ? -radius : radius);
    near(curve.at(-1)[2], -5);
  }
});

test('each start meets the tool at the synchronized advance and extreme pitch stays bounded', () => {
  const {threadHelix} = require('../view');
  const plan = threadPlan('threadTurn', {...base, starts: 3, length: 6});
  const curves = threadHelix(plan, 1.5, 2);
  assert.equal(curves.length, 3);
  near(curves[2][20][2], -1.5);
  near(curves[2][20][1], 0);
  near(curves[2][20][0], 5.75);
  near(curves[1][20][0], -5.75 / 2);
  assert.deepEqual(threadHelix({...plan, length: 100000}), []);
});

test('DDCS A-axis moves preserve signed travel, pitch and unwrapped angles', () => {
  const {axisThreadProgram} = require('../primitives');
  const {kinematics, programAxes} = require('../layouts');
  const {simulateAxisThread} = require('../model');
  const {atTime} = require('../view');
  const make = (sign, pitch, length, hand) => axisThreadProgram(
    {...base, pitch, length, approach: .25, hand, minor: 11.6},
    programAxes('lathe', kinematics('lathe', {signs: [1, 1, sign]}))
  );
  for (const [sign, pitch, length, hand, expected] of [
    [-1, 1.5, 5.75, 'Right', 1440],
    [1, 1.5, 5.75, 'Right', -1440],
    [1, 1.5, 5.75, 'Left', 1440],
    [-1, 25.4 / 20, 1.02, 'Right', 360]
  ]) {
    const program = make(sign, pitch, length, hand);
    const cut = program.blocks.find(block => block.cut);
    near(cut.targets.A, expected);
    assert.deepEqual(Object.keys(cut.targets), ['Y', 'A']);
    assert.ok(program.text.split('\n').every(line => line.startsWith(';')));
    assert.doesNotMatch(program.text, /\b(?:M[345]|G3[23]|G76|S\d+)\b/);
    const {samples} = simulateAxisThread(program, {start: [0, 0, 7], rapid: 200});
    const index = samples.findIndex(sample => sample.line === cut.line);
    const before = samples[index - 1], after = samples[index];
    near(after.time - before.time, Math.abs(expected) / (program.plan.rpm * 6));
    const quarter = atTime(samples, before.time + (after.time - before.time) / 4);
    near(quarter.angle, expected / 4);
    near(quarter.command[1], program.entry + (cut.targets.Y - program.entry) / 4);
    assert.ok(samples.every(sample => sample.command[2] === 7));
    assert.equal(samples.at(-1).angle, 0);
  }
});

test('DDCS A-axis repeats each start pair and retracts clear before every return', () => {
  const {axisThreadProgram} = require('../primitives');
  const axes = {map: [2, 0, 1], signs: [-1, 1, -1], turning: true};
  const input = {...base, starts: 3, length: 5, approach: 1, face: 2};
  const {blocks, plan, entry} = axisThreadProgram(input, axes);
  assert.equal(plan.lead, 3);
  assert.equal(entry, 1);
  assert.deepEqual(blocks.slice(0, 3).map(block => block.targets), [{Z: -6.5}, {Y: 1}, {A: 0}]);
  let position = {};
  for (const [index, block] of blocks.entries()) {
    if (block.cut) {
      const phase = 120 * block.cut.start;
      assert.deepEqual(position, {Z: -block.cut.radius, Y: 1, A: phase});
      assert.deepEqual(block.targets, {Y: 7, A: 720 + phase});
      assert.deepEqual(blocks[index + 1].targets, {Z: -6.5});
    }
    position = {...position, ...block.targets};
  }
  assert.equal(blocks.filter(block => block.cut).length, plan.paths.length);
  assert.deepEqual(blocks.at(-2).targets, {Z: -6.5});
  assert.deepEqual(blocks.at(-1).targets, {Y: 1, A: 0});
  assert.throws(() => axisThreadProgram(input, axes, true), /Metric/);
  assert.throws(() => axisThreadProgram(input, {...axes, map: [1, 0, 2]}), /on Y/);
  assert.throws(() => axisThreadProgram({...input, flank: '+Z flank'}, axes), /Select Both/);
});

test('rotary readings preserve degrees, signed derivatives and linear XYZ magnitude', () => {
  const {motionReadout} = require('../view');
  const samples = [[0, 0, 0], [1, 3, 1440], [2, 0, 0]].map(([time, x, angle]) =>
    ({time, angle, line: time, command: [x, 0, 0], table: [x, 0, 0]}));
  const readout = motionReadout(samples, 'command');
  near(readout(.75).position[4], 1080);
  assert.deepEqual(readout(.75).velocity, [3, 0, 0, 3, 1440]);
  near(readout(1.05).acceleration[4], -28800);
  assert.deepEqual(readout(2).maxPosition, [3, 0, 0, 3, 1440]);
  near(readout(2).maxVelocity[4], 1440);
  near(readout(2).maxAcceleration[4], 28800);
  const linear = motionReadout(samples.map(({angle, ...sample}) => sample), 'command');
  assert.deepEqual(linear(.75).position, [2.25, 0, 0, 2.25]);
});

test('DDCS NC separates setup, cutting, infeed, retract and return feeds', () => {
  const {axisThreadProgram, axisThreadTestNc} = require('../primitives');
  const {simulateAxisThread} = require('../model');
  const axes = {map: [0, 2, 1], signs: [1, 1, -1], turning: true};
  const input = {major: 5, minor: 4.018505, pitch: .8, approach: 3, length: 5, rpm: 60000 / 360};
  const settings = {infeed: '17,5', retract: '43', axial: '71', rotary: '431', return: '1800'};
  const defaultNc = axisThreadTestNc(axisThreadProgram(input, axes));
  assert.match(defaultNc, /G1 X3 F60\nG1 Y-3 F60\nG1 A0 F360\nG1 X2.4 F30\nG1 Y5 A3600 F60000/);
  const partlyConfigured = axisThreadTestNc(axisThreadProgram(input, axes, false, {infeed: '17.5', return: ''}));
  assert.match(partlyConfigured, /G1 X2.4 F17\.5/);
  assert.match(partlyConfigured, /G1 Y-3 A0 F360/);
  for (const feed of ['0', '-1', 'Infinity', '12e2', '12\nM3']) {
    assert.throws(() => axisThreadProgram(input, axes, false, {...settings, infeed: feed}), /positive decimal/);
  }
  const program = axisThreadProgram(input, axes, false, settings);
  const nc = axisThreadTestNc(program);
  assert.match(nc, /#101 = 0/);
  const lines = nc.split('\n').filter(line => !line.startsWith(';'));
  assert.deepEqual(lines.slice(0, 9), ['G21', 'G90', 'G54', 'G1 X3 F43', 'G1 Y-3 F71', 'G1 A0 F431',
    'G1 X2.4 F17.5', 'G1 Y5 A3600 F60000', 'G1 X3 F43']);
  assert.deepEqual(lines.slice(9, 12), ['G1 Y-3 A0 F1800', 'G1 X2.3 F17.5', 'G1 Y5 A3600 F60000']);
  assert.equal(lines.at(-1), 'M30');
  assert.doesNotMatch(nc, /\b(?:M[345]|S\d+|G0|G33|G93|G95)\b/);
  const {samples} = simulateAxisThread(program, {start: [3, -3, 0], startAngle: 0});
  assert.equal(samples[1].line, program.blocks[3].line);
  const cut = samples.findIndex(sample => program.blocks.find(block => block.line === sample.line)?.cut);
  near(samples[cut].time - samples[cut - 1].time, 3.6);
  near(samples[cut + 2].time - samples[cut + 1].time, 120);
  near(program.blocks.find(block => block.cut).linearFeed, 400 / 3);
  assert.match(axisThreadTestNc(axisThreadProgram(input, {...axes, signs: [1, 1, 1]}, false, settings)),
    /G1 Y-5 A-3600 F60000/);
});

test('DDCS feeds follow changed axes after output rounding', () => {
  const {axisThreadMove} = require('../primitives');
  const feeds = {cut: 60000, return: 1800, axial: 71, rotary: 431};
  const position = {Y: 5, A: 3600};
  const onlyA = axisThreadMove({Y: 5 + 1e-10, A: 0}, position, feeds, 'return');
  assert.deepEqual(onlyA.targets, {A: 0});
  assert.equal(onlyA.feed, 431);
  const onlyY = axisThreadMove({Y: -3, A: 3600}, position, feeds, 'cut');
  assert.deepEqual(onlyY.targets, {Y: -3});
  assert.equal(onlyY.feed, 71);
  assert.equal(axisThreadMove({Y: 5, A: 3600 + 1e-10}, position, feeds, 'return'), null);
});
