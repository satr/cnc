// SPDX-License-Identifier: Apache-2.0
'use strict';

const CncLayouts = (() => {
  const layouts = {
    milling: {label: 'Vertical mill', axial: 2, turning: false},
    lathe: {label: 'Horizontal lathe', axial: 1, turning: true},
    vertical: {label: 'Vertical turning on mill column', axial: 2, turning: true}
  };
  const crossSlide = {tableX: 203.2, tableY: 69.85, tableZ: 21.59};
  Object.assign(layouts, {
    sherlineMill: {
      label: 'Sherline 5400 / 5410 mill', mode: 'milling',
      geometry: {depth: 304.8, height: 219.2, reach: 88.9, tableX: 330.2, tableY: 69.85, tableZ: 16}
    },
    sherlineLathe: {
      label: 'Sherline short-bed lathe + 60880', mode: 'lathe',
      geometry: {width: 85, depth: 381, height: 44.45, ...crossSlide}
    },
    sherlineVertical: {
      label: 'Sherline mill-column turning + 60880', mode: 'vertical',
      geometry: {depth: 304.8, reach: 88.9, ...crossSlide}
    }
  });
  const modeFor = id => layouts[id].mode ?? id;
  const views = {Front: [0, 2, 1], Top: [0, 1, 2], Right: [1, 2, 0]};
  const fields = {
    width: ['Base width (X)', 260],
    depth: ['Base depth (Y)', 360],
    base: ['Base height', 50],
    height: ['Spindle height above base', 220],
    reach: ['Spindle offset from column along Y', 135],
    diameter: ['Workpiece diameter', 50],
    length: ['Workpiece length', 65],
    gap: ['Tool clearance at reference position', 15],
    tableX: ['Table size (X)', 0],
    tableY: ['Table size (Y)', 0],
    tableZ: ['Table thickness', 0]
  };

  function dimensions(id, values = {}) {
    const geometry = layouts[id].geometry;
    return Object.fromEntries(Object.entries(fields)
      .filter(([key]) => (key !== 'reach' || modeFor(id) !== 'lathe') &&
        (!key.startsWith('table') || geometry))
      .map(([key, [, fallback]]) => {
        const value = values?.[key];
        return [key, Number.isFinite(value) && value >= 0.1 && value <= 10000 ? value :
          geometry?.[key] ?? (key === 'height' && modeFor(id) === 'lathe' ? 100 : fallback)];
      }));
  }

  function assembly(id, values) {
    const {width, depth, base, height, reach, diameter, length, gap, tableX, tableY, tableZ} = dimensions(id, values);
    const parts = [];
    const box = (kind, center, size, axis) => parts.push({kind, center, size, axis});
    box('structure', [0, 0, base / 2], [width, depth, base]);
    const spindleZ = base + height;
    const mode = modeFor(id);
    if (mode === 'lathe') {
      const face = -depth / 4;
      box('structure', [0, -depth * .375, base + height / 2], [width * .5, depth * .25, height]);
      box('spindle', [0, face - 20, spindleZ], [70, 40, 70], 1);
      box('stock', [0, face + length / 2, spindleZ], [diameter, length, diameter], 1);
      if (tableZ) box('table', [0, face + length * .75, base + tableZ / 2], [tableX, tableY, tableZ]);
      box('tool', [diameter / 2 + gap + 20, face + length * .75, spindleZ], [40, 12, 12]);
    } else {
      const columnY = -depth * .4;
      const spindleY = columnY + reach;
      box('structure', [0, columnY, base + (height + 90) / 2], [55, 45, height + 90]);
      box('structure', [0, columnY + reach / 2, spindleZ + 45], [55, reach, 45]);
      box('spindle', [0, spindleY, spindleZ + 40], [65, 65, 80], 2);
      if (tableZ) box('table', [0, spindleY, base + tableZ / 2], [tableX, tableY, tableZ]);
      if (mode === 'vertical') {
        box('stock', [0, spindleY, spindleZ - length / 2], [diameter, diameter, length], 2);
        box('tool', [diameter / 2 + gap + 20, spindleY, spindleZ - length * .75], [40, 12, 12]);
      } else if (tableZ) {
        const toolLength = Math.max(1, height - tableZ - length - gap);
        box('stock', [0, spindleY, base + tableZ + length / 2], [diameter, diameter, length], 2);
        box('tool', [0, spindleY, spindleZ - toolLength / 2], [12, 12, toolLength], 2);
      } else {
        const top = spindleZ - 40 - gap;
        const supportHeight = top - length - base;
        if (supportHeight > 0) {
          box('structure', [0, spindleY, base + supportHeight / 2],
            [Math.max(60, diameter + 10), Math.max(60, diameter + 10), supportHeight]);
        }
        box('stock', [0, spindleY, top - length / 2], [diameter, diameter, length], 2);
        box('tool', [0, spindleY, spindleZ - 20], [12, 12, 40], 2);
      }
    }
    return parts;
  }

  function project(parts, view) {
    const [u, v, depth] = views[view];
    return parts.map(({kind, center, size, axis}) => ({
      kind, x: center[u], y: -center[v], width: size[u], height: size[v],
      round: axis === depth, order: (view === 'Front' ? -center[depth] : center[depth]) + size[depth] / 2
    })).sort((a, b) => a.order - b.order);
  }

  return {layouts, modeFor, views, fields, dimensions, assembly, project};
})();

if (typeof module !== 'undefined') module.exports = CncLayouts;
