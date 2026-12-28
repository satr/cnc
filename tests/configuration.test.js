// SPDX-License-Identifier: Apache-2.0
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {configurationDrawing, kinematics, presets} = require('../layouts');

// A segment misses a convex face if their projections separate on an edge normal.
function separated(points, a, b) {
  const edges = points.map((point, i) => [point, points[(i + 1) % points.length]]);
  return [...edges, [a, b]].some(([[x1, y1], [x2, y2]]) => {
    const project = ([x, y]) => x * (y2 - y1) - y * (x2 - x1);
    const face = points.map(project);
    return Math.max(...face) < Math.min(project(a), project(b)) ||
      Math.min(...face) > Math.max(project(a), project(b));
  });
}

test('reference views label only moving axes and keep the cutting area visible', () => {
  for (const id of Object.keys(presets)) {
    const axes = ['Y', 'Z', 'X'];
    const {faces, arrows, fixed} = configurationDrawing(id, kinematics(id, {axes}));
    assert.equal(Boolean(fixed), id === 'lathe');
    assert.deepEqual(arrows.map(a => a.axis), fixed ? axes.slice(0, 2) : axes);
    for (const kind of ['stock', 'tool', 'table', 'spindle']) {
      const surfaces = faces.filter(face => face.kind === kind);
      assert.ok(surfaces.length);
      for (const {points} of surfaces) {
        assert.ok(points.flat().every(Number.isFinite));
        for (const {points: [a, b]} of arrows) {
          assert.ok(separated(points, a, b), id + ' ' + kind);
        }
      }
    }
  }
});

test('gang tool orientation changes the inserts while keeping the spindle and stock in place', () => {
  const view = insertDirection => configurationDrawing('columnLathe', kinematics('columnLathe', {insertDirection})).faces;
  const radial = view('radial'), up = view('up');
  const byKind = kind => face => face.kind === kind;
  assert.notDeepEqual(radial.filter(byKind('tool')), up.filter(byKind('tool')));
  for (const kind of ['spindle', 'stock']) assert.deepEqual(radial.filter(byKind(kind)), up.filter(byKind(kind)));
});

test('vertical assemblies hide mating faces and place stock between the vise jaws', () => {
  for (const id of ['verticalMill', 'columnLathe']) {
    const {faces} = configurationDrawing(id, kinematics(id));
    const layers = kind => [...new Set(faces.filter(face => face.kind === kind).map(face => face.layer))];
    const nose = layers('post').find(layer => layer > layers(id === 'verticalMill' ? 'holder' : 'chuck')[0]);
    assert.ok(nose < Math.max(...layers('spindle')));
    if (id === 'verticalMill') {
      const [far, near] = layers('structure').slice(-2);
      const [stock] = layers('stock');
      assert.ok(far < stock && stock < near);
    }
  }
});
