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
      geometry: {depth: 304.8, height: 229.2, reach: 88.9, tableX: 330.2, tableY: 69.85, tableZ: 16}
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
      geometry: {...shortBed, height: 130, reach: 88.9, ...crossSlide}
    }
  });
  layouts.horizontalMill = {
    label: 'Horizontal milling on column', mode: 'milling',
    geometry: {...shortBed, height: 49.09, reach: 88.9, ...crossSlide}
  };
  const presets = {
    verticalMill: {label: 'Vertical milling', drawing: 'sherlineLatheMill', spindle: 'Z', mount: 'head'},
    horizontalMill: {label: 'Horizontal milling on column', drawing: 'horizontalMill', spindle: 'Y', mount: 'head'},
    lathe: {label: 'Turning with fixed headstock', drawing: 'sherlineLathe', spindle: 'Y', mount: 'cross'},
    columnLathe: {label: 'Turning with moving headstock', drawing: 'sherlineVertical', spindle: 'Z', mount: 'cross'}
  };
  const components = {cross: 'Cross slide', bed: 'Saddle on bed', head: 'Moving headstock'};
  const mounts = {
    fixed: 'Fixed-headstock spindle (rotating)',
    head: 'Moving-headstock spindle (rotating)',
    cross: 'Cross slide (fixed tool)'
  };
  const axes = 'XYZ';
  const programOrder = {verticalMill: [0, 1, 2], horizontalMill: [0, 2, 1],
    lathe: [0, 2, 1], columnLathe: [1, 0, 2]};

  function kinematics(id, settings = {}) {
    const preset = presets[id];
    const validAxes = Array.isArray(settings?.axes) && settings.axes.length === 3 && [...axes].every(axis => settings.axes.includes(axis));
    return {
      axes: validAxes ? [...settings.axes] : [...axes],
      spindle: typeof settings?.spindle === 'string' && settings.spindle.length === 1 && axes.includes(settings.spindle) ? settings.spindle : preset.spindle,
      mount: Object.hasOwn(mounts, settings?.mount) ? settings.mount : preset.mount,
      insertDirection: settings?.insertDirection === 'up' ? 'up' : 'radial',
      input: settings?.input === 'cam' ? 'cam' : 'controller',
      signs: Array.from({length: 3}, (_, axis) => settings?.signs?.[axis] === -1 ? -1 : 1)
    };
  }

  function programAxes(id, settings) {
    const {axes: drives, signs} = settings;
    const turning = id === 'columnLathe' || id === 'lathe';
    return {map: programOrder[id].map(index => axes.indexOf(drives[index])), signs, turning};
  }

  function toolDirection(id, settings) {
    if (id === 'columnLathe' && settings.mount === 'cross') {
      return settings.insertDirection === 'up' ? '+Z' : '-' + settings.axes[1];
    }
    return (id === 'horizontalMill' && settings.mount === 'head' ? '+' : '-') + (settings.mount === 'head' || settings.mount === 'fixed' ? settings.spindle : settings.axes[0]);
  }

  const modeFor = id => layouts[id].mode ?? id;
  const views = {Front: [0, 2, 1], Top: [0, 1, 2], Right: [1, 2, 0]};
  const viewNames = [...Object.keys(views), '3D'];
  const fields = {
    width: ['Base width (X)', 260],
    depth: ['Base depth (Y)', 360],
    base: ['Base height', 50],
    height: ['Spindle height above base', 220],
    reach: ['Spindle offset from column along Y', 135],
    diameter: ['Workpiece diameter', 10],
    stockX: ['Workpiece width (X)', 45],
    stockY: ['Workpiece depth (Y)', 35],
    stockZ: ['Workpiece height (Z)', 35],
    length: ['Workpiece length', 13],
    gap: ['Tool clearance at reference position', 15],
    holderExtension: ['ER holder projection below spindle', 40],
    tableX: ['Table size (X)', 203.2],
    tableY: ['Table size (Y)', 69.85],
    tableZ: ['Table thickness', 21.59],
    saddle: ['Cross slide lift above base', 10]
  };

  function maxDimension(key) {
    return key === 'holderExtension' ? maxHolderExtension : 10000;
  }

  function dimensions(id, values = {}) {
    const geometry = layouts[id].geometry;
    return Object.fromEntries(Object.entries(fields)
      .filter(([key]) => {
        const milling = modeFor(id) === 'milling';
        if (key === 'reach') return modeFor(id) !== 'lathe';
        if (['stockX', 'stockY', 'stockZ', 'holderExtension'].includes(key)) return milling;
        if (key === 'diameter' || key === 'length') return !milling;
        if (key === 'gap') return !milling;
        return true;
      })
      .map(([key, [, fallback]]) => {
        const value = values?.[key];
        return [key, Number.isFinite(value) && value >= 0.1 && value <= maxDimension(key) ? value :
          geometry?.[key] ?? (key === 'height' && modeFor(id) === 'lathe' ? 100 : fallback)];
      }));
  }

  function assembly(id, values, holderType) {
    const {width, depth, base, height, reach, diameter, length, gap,
      stockX, stockY, stockZ, holderExtension, tableX, tableY, tableZ, saddle} = dimensions(id, values);
    const parts = [];
    const box = (kind, center, size, axis, layer = 2) => parts.push({kind, center, size, axis, layer});
    box('structure', [0, 0, base / 2], [width, depth, base], undefined, 0);
    const spindleZ = base + height;
    const tableTop = base + saddle + tableZ;
    const mode = modeFor(id);

    function addTable(y, lift = saddle) {
      box('structure', [0, y, base + lift / 2], [Math.min(width, tableX), tableY * .75, lift], undefined, 1);
      box('table', [0, y, base + lift + tableZ / 2], [tableX, tableY, tableZ], undefined, 1);
    }

    if (mode === 'lathe') {
      const face = -depth / 4;
      const tableYCenter = face + length * .75;
      const postX = Math.min(diameter / 2 + gap + 10, tableX * .4);
      const postHeight = Math.max(8, spindleZ - tableTop + 3);
      addTable(tableYCenter);
      box('structure', [0, -depth * .375, base + height / 2], [width * .5, depth * .25, height]);
      box('spindle', [0, face - 32, spindleZ], [66, 36, 66], 1);
      box('chuck', [0, face - 7, spindleZ], [58, 14, 58], 1);
      box('stock', [0, face + length / 2, spindleZ], [diameter, length, diameter], 1);
      box('post', [postX, tableYCenter, tableTop + postHeight / 2], [20, 20, postHeight]);
      box('tool', [postX - 11, tableYCenter, tableTop + postHeight - 3], [16, 6, 6]);
    } else {
      const columnY = -depth * .4;
      const spindleY = columnY + reach;
      box('structure', [0, columnY, base + (height + 90) / 2], [55, 45, height + 90]);
      const horizontal = id === 'horizontalMill';
      if (horizontal) {
        const headLength = Math.max(12, reach - 56);
        box('structure', [0, columnY + headLength / 2, spindleZ], [55, headLength, 50]);
        box('spindle', [0, spindleY - 38, spindleZ], [65, 76, 65], 1);
      } else {
        box('structure', [0, columnY + reach / 2, spindleZ + 45], [55, reach, 45]);
        box('spindle', [0, spindleY, spindleZ + 40], [65, 65, 80], 2);
      }
      if (mode === 'vertical') {
        const chuckLength = 18;
        const stockTop = spindleZ - chuckLength;
        const postY = spindleY + diameter / 2 + gap;
        const postHeight = Math.max(12, stockTop - length * .85 - tableTop);
        const spacing = Math.min(42, tableX / 3);
        const postWidth = Math.min(22, spacing * .65);
        addTable(postY);
        box('chuck', [0, spindleY, spindleZ - chuckLength / 2], [62, 62, chuckLength], 2);
        box('stock', [0, spindleY, stockTop - length / 2], [diameter, diameter, length], 2);
        for (const x of [-spacing, 0, spacing]) {
          box('post', [x, postY, tableTop + postHeight / 2], [postWidth, 20, postHeight]);
          box('tool', [x, postY - 12, tableTop + postHeight - 3], [6, 20, 6]);
        }
      } else {
        const toolLength = 15;
        const holderDiameter = holderType === 'ER16' ? 28 : 19;
        if (horizontal) {
          const stockCenter = spindleY + holderExtension + toolLength + stockY / 2 + 5;
          addTable(stockCenter);
          box('stock', [0, stockCenter, tableTop + stockZ / 2], [stockX, stockY, stockZ]);
          box('holder', [0, spindleY + holderExtension / 2, spindleZ],
            [holderDiameter, holderExtension, holderDiameter], 1);
          box('tool', [0, spindleY + holderExtension + toolLength / 2, spindleZ], [8, toolLength, 8], 1);
          return parts;
        }
        const holderBottom = spindleZ - holderExtension;
        addTable(spindleY);
        box('stock', [0, spindleY, tableTop + stockZ / 2], [stockX, stockY, stockZ]);
        box('holder', [0, spindleY, spindleZ - holderExtension / 2],
          [holderDiameter, holderDiameter, holderExtension], 2);
        box('tool', [0, spindleY, holderBottom - toolLength / 2], [8, 8, toolLength], 2);
      }
    }
    return parts;
  }

  function project(parts, view) {
    const [u, v, depth] = views[view];
    return parts.map(({kind, center, size, axis, layer}) => ({
      kind, layer, x: center[u], y: -center[v], width: size[u], height: size[v],
      round: axis === depth, order: (view === 'Front' ? -center[depth] : center[depth]) + size[depth] / 2
    })).sort((a, b) => view === 'Top' ? a.layer - b.layer || a.order - b.order : a.order - b.order);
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

  function configurationDrawing(id, settings) {
    const preset = presets[id];
    const azimuth = id === 'horizontalMill' ? 135 : 145;
    const elevation = id === 'lathe' ? 23 : 26;
    const projectPoint = point => orbitPoint(point, azimuth, elevation);
    const dimensionsForDrawing = id === 'columnLathe' ? {height: 85} : undefined;
    const assemblyParts = assembly(preset.drawing, dimensionsForDrawing);
    const bed = assemblyParts[0];
    const table = assemblyParts.find(part => part.kind === 'table');
    const spindle = assemblyParts.find(part => part.kind === 'spindle');
    const [tableX, tableY, tableZ] = table.size;
    const [, tableCenterY, tableCenterZ] = table.center;
    const spindleCenterY = spindle.center[1];
    const xReach = tableX * .38;
    const arrows = [
      {axis: settings.axes[0], endpoints: [
        [-xReach, tableCenterY + tableY / 2 + 27, tableCenterZ + tableZ / 2],
        [xReach, tableCenterY + tableY / 2 + 27, tableCenterZ + tableZ / 2]
      ]},
      {axis: settings.axes[1], endpoints: [
        [bed.size[0] / 2 + 20, bed.size[1] * .10, 4],
        [bed.size[0] / 2 + 20, bed.size[1] * .45, 4]
      ]}
    ];
    if (id !== 'lathe') {
      arrows.push({axis: settings.axes[2], endpoints: [
        [-54, spindleCenterY, spindle.center[2] - 33],
        [-54, spindleCenterY, spindle.center[2] + 39]
      ]});
    }
    const fixed = id === 'lathe' ? [
      [-20, spindleCenterY, spindle.center[2] + 32],
      [-36, spindleCenterY - 25, spindle.center[2] + 62]
    ].map(projectPoint) : null;
    return {
      faces: orbit(assemblyParts, azimuth, elevation),
      arrows: arrows.map(({axis, endpoints}) => ({axis, points: endpoints.map(projectPoint)})),
      fixed
    };
  }

  function orbit(parts, azimuth, elevation) {
    const faces = [];
    for (const {kind, center, size, axis, layer} of parts) {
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
        if (order <= centerDepth + 1e-8) continue;
        const [origin, a, b] = points;
        const [ax, ay, az] = a.map((value, i) => value - origin[i]);
        const [bx, by, bz] = b.map((value, i) => value - origin[i]);
        const normal = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
        const shade = Math.min(42, 8 + 34 * Math.abs(normal[0]) / Math.hypot(...normal));
        faces.push({kind, points, order, layer, shade});
      }
    }
    return faces.sort((a, b) => a.layer - b.layer || a.order - b.order);
  }

  return {presets, components, mounts, kinematics, programAxes, toolDirection, layouts, modeFor, views, viewNames, fields, maxDimension, dimensions, assembly, project, orbit, orbitPoint, configurationDrawing};
})();

if (typeof module !== 'undefined') module.exports = CncLayouts;
