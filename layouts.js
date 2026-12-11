// SPDX-License-Identifier: Apache-2.0
'use strict';

const CncLayouts = (() => {
  const layouts = {
    milling: {label: 'Vertical mill', axial: 2, turning: false},
    lathe: {label: 'Horizontal lathe', axial: 1, turning: true},
    vertical: {label: 'Vertical turning on mill column', axial: 2, turning: true}
  };
  const crossSlide = {tableX: 203.2, tableY: 69.85, tableZ: 21.59};
  const shortBed = {width: 85, depth: 381};
  const maxHolderExtension = 50;
  Object.assign(layouts, {
    sherlineMill: {
      label: 'Sherline 5400 / 5410 mill', mode: 'milling',
      geometry: {depth: 304.8, height: 219.2, reach: 88.9, tableX: 330.2, tableY: 69.85, tableZ: 16}
    },
    sherlineLathe: {
      label: 'Sherline short-bed lathe + 60880', mode: 'lathe',
      geometry: {...shortBed, height: 44.45, ...crossSlide}
    },
    sherlineLatheMill: {
      label: 'Sherline lathe-bed milling + 60880', mode: 'milling',
      geometry: {...shortBed, height: 140, reach: 88.9, ...crossSlide}
    },
    sherlineVertical: {
      label: 'Sherline mill-column turning + 60880', mode: 'vertical',
      geometry: {...shortBed, reach: 88.9, ...crossSlide}
    }
  });
  const modeFor = id => layouts[id].mode ?? id;
  const views = {Front: [0, 2, 1], Top: [0, 1, 2], Right: [1, 2, 0]};
  const viewNames = [...Object.keys(views), '3D'];
  const fields = {
    width: ['Base width (X)', 260],
    depth: ['Base depth (Y)', 360],
    base: ['Base height', 50],
    height: ['Spindle height above base', 220],
    reach: ['Spindle offset from column along Y', 135],
    diameter: ['Workpiece diameter', 50],
    length: ['Workpiece length', 65],
    gap: ['Tool clearance at reference position', 15],
    holderExtension: ['ER holder projection below spindle', 40],
    tableX: ['Table size (X)', 0],
    tableY: ['Table size (Y)', 0],
    tableZ: ['Table thickness', 0]
  };

  function maxDimension(key) {
    return key === 'holderExtension' ? maxHolderExtension : 10000;
  }

  function dimensions(id, values = {}) {
    const geometry = layouts[id].geometry;
    return Object.fromEntries(Object.entries(fields)
      .filter(([key]) => (key !== 'reach' || modeFor(id) !== 'lathe') &&
        (!key.startsWith('table') || geometry) && (key !== 'holderExtension' || modeFor(id) === 'milling') &&
        (key !== 'gap' || modeFor(id) !== 'milling' || !geometry))
      .map(([key, [, fallback]]) => {
        const value = values?.[key];
        return [key, Number.isFinite(value) && value >= 0.1 && value <= maxDimension(key) ? value :
          geometry?.[key] ?? (key === 'height' && modeFor(id) === 'lathe' ? 100 : fallback)];
      }));
  }

  function assembly(id, values, holderType) {
    const {width, depth, base, height, reach, diameter, length, gap, holderExtension, tableX, tableY, tableZ} = dimensions(id, values);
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
      } else {
        const toolLength = 15;
        const holderBottom = spindleZ - holderExtension;
        const top = tableZ ? base + tableZ + length : holderBottom - toolLength - gap;
        if (!tableZ && top - length > base) {
          const supportHeight = top - length - base;
          box('structure', [0, spindleY, base + supportHeight / 2],
            [Math.max(60, diameter + 10), Math.max(60, diameter + 10), supportHeight]);
        }
        box('stock', [0, spindleY, top - length / 2], [diameter, diameter, length], 2);
        const holderDiameter = holderType === 'ER16' ? 28 : 19;
        box('holder', [0, spindleY, spindleZ - holderExtension / 2],
          [holderDiameter, holderDiameter, holderExtension], 2);
        box('tool', [0, spindleY, holderBottom - toolLength / 2], [8, 8, toolLength], 2);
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

  function orbitPoint([x, y, z], azimuth, elevation) {
    const yaw = azimuth * Math.PI / 180;
    const pitch = elevation * Math.PI / 180;
    const alongView = x * Math.sin(yaw) - y * Math.cos(yaw);
    return [
      x * Math.cos(yaw) + y * Math.sin(yaw),
      alongView * Math.sin(pitch) - z * Math.cos(pitch),
      alongView * Math.cos(pitch) + z * Math.sin(pitch)
    ];
  }

  function orbit(parts, azimuth, elevation) {
    const faces = [];
    for (const {kind, center, size, axis} of parts) {
      const along = axis ?? 2;
      const u = (along + 1) % 3, v = (along + 2) % 3;
      const section = axis === undefined ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] :
        Array.from({length: 24}, (_, i) => [Math.cos(i * Math.PI / 12), Math.sin(i * Math.PI / 12)]);
      const ring = sign => section.map(([a, b]) => {
        const point = [...center];
        point[along] += sign * size[along] / 2;
        point[u] += a * size[u] / 2;
        point[v] += b * size[v] / 2;
        return orbitPoint(point, azimuth, elevation);
      });
      const ends = [ring(-1), ring(1)];
      const surfaces = [...ends, ...section.map((_, i) => {
        const next = (i + 1) % section.length;
        return [ends[0][i], ends[0][next], ends[1][next], ends[1][i]];
      })];
      const centerDepth = orbitPoint(center, azimuth, elevation)[2];
      for (const points of surfaces) {
        const order = points.reduce((sum, point) => sum + point[2], 0) / points.length;
        if (order > centerDepth + 1e-8) faces.push({kind, points, order});
      }
    }
    return faces.sort((a, b) => a.order - b.order);
  }

  return {layouts, modeFor, views, viewNames, fields, maxDimension, dimensions, assembly, project, orbit, orbitPoint};
})();

if (typeof module !== 'undefined') module.exports = CncLayouts;
