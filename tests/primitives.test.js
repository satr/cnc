// SPDX-License-Identifier: Apache-2.0
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {assemble, generate} = require('../primitives');
const {simulate} = require('../model');

const settings = {start: [0, 0, 0], rapid: 200, gap: [0, 0, 0], preload: [1, 1, 1]};
const nativeArc = options => generate('arc', {
  arcOutput: 'native XY', tool: '2', contourSide: 'In middle', depth: '1', stepDown: '1', ...options
});

test('native arc generation rejects rounded endpoints that would program a full circle', () => {
  for (const sweep of ['0.000001', '-0.000001', '359.999999', '-359.999999']) {
    assert.throws(() => nativeArc({sweep}), /endpoints round to the same coordinates/);
  }
  assert.throws(() => nativeArc({
    radius: '1.000001', contourSide: 'Inside', sweep: '360'
  }), /center offsets round to zero/);
});

test('native arcs retain their programmed direction and endpoint in playback', () => {
  for (const sign of [1, -1]) {
    const code = sign === 1 ? 'G3' : 'G2';
    for (const sweep of [90, 360]) {
      const snippet = nativeArc({sweep: String(sign * sweep)});
      const source = assemble(snippet);
      const arcLine = source.split('\n').findIndex(line => line.startsWith(code + ' ')) + 1;
      assert.ok(arcLine > 0);
      const {samples} = simulate(source, settings);
      const arc = samples.filter(sample => sample.line === arcLine);
      assert.ok(sign * arc[0].command[1] > 0);
      assert.deepEqual(arc.at(-1).command, sweep === 360 ? [10, 0, -1] : [0, sign * 10, -1]);
      if (sweep === 360) assert.ok(arc.some(({command}) => command[0] < -9.9));
    }
  }
});

test('edge touch shifts the marked origin by one signed tool radius on each selected axis', () => {
  const {touchOffset} = require('../primitives');
  for (const [touchX, x] of [['left', 3.25], ['right', -3.25], ['center', 0]]) {
    for (const [touchY, y] of [['below', 3.25], ['above', -3.25], ['center', 0]]) {
      const input = {touchX, touchY, tool: '6,5', x: '1', y: '2', endX: '8', endY: '6'};
      assert.deepEqual(touchOffset('line', input), [x, y]);
      const {samples} = simulate(assemble(generate('line', input)), settings);
      assert.deepEqual(samples[2].command, [1 + x, 2 + y, 5]);
      assert.deepEqual(samples.at(-1).command, [8 + x, 6 + y, 5]);
    }
  }
});

test('edge touch translates complete toolpaths without changing depth, feed or arc offsets', () => {
  const operations = [
    ['rectangle', {mode: 'pocket', retractBetween: false}],
    ['rectangle', {mode: 'facing', facingAngle: '30'}],
    ['circle', {arcOutput: 'native XY'}],
    ['arc', {arcOutput: 'native XY', angle: '35', sweep: '-120'}],
    ['line', {lineMode: 'Wide cut', width: '10'}],
    ['holes', {layout: 'row', count: '3', endY: '10'}],
    ['holes', {layout: 'circle', holeMethod: 'helical', holeDiameter: '9'}],
    ['holes', {layout: 'corners'}]
  ];
  for (const [type, options] of operations) {
    const input = {...options, tool: '6'};
    const original = generate(type, input);
    const shifted = generate(type, {...input, touchX: 'right', touchY: 'below'});
    const commands = text => text.split('\n').filter(line => !line.startsWith(';'));
    const expected = commands(original).map(line => line.replace(/([XY])(-?[\d.]+)/g, (_, axis, value) =>
      axis + Number((Number(value) + (axis === 'X' ? -3 : 3)).toFixed(5))));
    assert.deepEqual(commands(shifted), expected, type);
    assert.doesNotThrow(() => simulate(assemble(shifted), settings));
  }
});

test('invalid touch references and missing diameters fail before generation', () => {
  for (const tool of ['0', 'NaN', '-3', '']) {
    assert.throws(() => generate('holes', {tool, touchY: 'above'}), /diameter/);
  }
  assert.throws(() => generate('circle', {touchX: 'above'}), /milling reference/);
  assert.throws(() => generate('turning', {touchY: 'below'}), /milling reference/);
});

test('outside turning uses radius targets, a partial last step and clearance before returns', () => {
  const source = assemble(generate('turning', {
    stock: '25', finished: '20', radialStep: '1', face: '4', length: '15',
    approach: '3', radialGap: '2', feed: '80'
  }));
  const {samples} = simulate(source, {...settings, start: [16, 2, 8]});
  const positions = samples.slice(1).map(sample => sample.command);
  assert.deepEqual(positions.slice(0, 2), [[14.5, 2, 8], [14.5, 2, 7]]);
  assert.deepEqual(positions.slice(2), [11.5, 10.5, 10].flatMap(radius => [
    [radius, 2, 7], [radius, 2, -11], [14.5, 2, -11], [14.5, 2, 7]
  ]));
  assert.doesNotMatch(source, /[XY]25|G[23] /);
  assert.throws(() => generate('turning', {finished: '24'}), /Final diameter/);
  assert.throws(() => generate('turning', {radialStep: '0.0001'}), /Too many/);
});

test('milling steps retain their order, work zero and separate clearance moves', () => {
  const {millingSequence} = require('../primitives');
  const input = {tool: '4', clearance: '6', surface: '1', touchX: 'left', touchY: 'above'};
  const line = {type: 'line', input: {...input, endX: '8'}};
  const hole = {type: 'holes', input: {...input, x: '20', y: '3'}};
  const program = assemble(millingSequence([line, hole]));
  assert.equal(program.match(/M30/g).length, 1);
  assert.equal(program.match(/G54/g).length, 1);
  assert.match(program, /G0 Z6\n\n; Step 2\n; Holes/);
  assert.deepEqual(simulate(program, settings).samples.at(-1).command, [22, 1, 6]);
  const reversed = assemble(millingSequence([hole, line]));
  assert.deepEqual(simulate(reversed, settings).samples.at(-1).command, [10, -2, 6]);
  for (const change of [{tool: '5'}, {clearance: '7'}, {surface: '2'}, {touchX: 'right'}]) {
    assert.throws(() => millingSequence([line, {type: 'holes', input: {...input, ...change}}]), /same tool/);
  }
  assert.throws(() => millingSequence([line, {type: 'turning', input: {}}]), /Only milling/);
  assert.throws(() => millingSequence([]), /Add a milling/);
});
