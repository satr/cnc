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

  // Generated programs use CAM coordinates. Keep the saved input mode for external NC.
  function previewAxes(id, settings, generatedTurning, override) {
    const axes = programAxes(id, settings);
    const cam = generatedTurning === undefined ? settings.input === 'cam' :
      override ? override === 'cam' : axes.turning === generatedTurning;
    return cam ? axes : undefined;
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

  // Illustrative proportions, independent of the simulator's machine dimensions.
  // Build from back to front so overlapping assemblies hide the parts behind them.
  function configurationDrawing(id, settings) {
    const fixedHead = id === 'lathe';
    const horizontal = fixedHead || id === 'horizontalMill';
    const gang = id === 'columnLathe';
    const upright = gang && settings.insertDirection === 'up';
    const azimuth = horizontal ? 117 : 139;
    const elevation = horizontal ? 21 : 24;
    const projectPoint = point => orbitPoint(point, azimuth, elevation);
    const parts = [];
    function part(kind, center, size, axis) {
      parts.push({kind, center, size, axis, layer: parts.length});
    }
    function round(kind, y, z, diameter, length) {
      part(kind, [0, y, z], horizontal ? [diameter, length, diameter] : [diameter, diameter, length],
        horizontal ? 1 : 2);
    }

    const bedLength = horizontal ? 284 : 210;
    const rear = -bedLength / 2;
    const tableY = fixedHead ? 49 : horizontal ? 59 : gang && !upright ? 36 : 0;
    const tableWidth = horizontal ? 144 : 198;
    for (const y of [rear + 22, -rear - 22]) part('structure', [0, y, 4], [100, 34, 8]);
    part('structure', [0, 0, 18], [88, bedLength, 20]);
    for (const x of [-27, 27]) part('post', [x, 0, 31], [14, bedLength, 6]);

    if (fixedHead) {
      part('structure', [0, -104, 64], [78, 76, 60]);
      round('spindle', -105, 99, 72, 74);
      round('post', -63, 99, 46, 10);
      round('chuck', -46, 99, 68, 24);
      round('stock', 14, 99, 30, 96);
      for (const angle of [0, 120, 240]) {
        const a = angle * Math.PI / 180;
        part('post', [22 * Math.sin(a), -30, 99 + 22 * Math.cos(a)], [12, 8, 14]);
      }
    } else {
      const column = rear + 24;
      const top = horizontal ? 160 : 216;
      part('structure', [0, column, (34 + top) / 2], [62, 48, top - 34]);
      for (const x of [-20, 20]) part('post', [x, column + 27, (56 + top) / 2], [9, 6, top - 56]);
      const head = horizontal ? 94 : 173;
      part('spindle', [0, column + 36, head], [68, 12, 68]);
      if (horizontal) {
        round('spindle', -41, head, 62, 70);
        round('post', -2, head, 44, 8);
        round('holder', 10, head, 26, 16);
        round('tool', 27, head, 12, 18);
      } else {
        part('spindle', [0, -22, head], [54, 44, 50]);
        // Stack coaxial parts from bottom to top to hide their mating faces.
        if (gang) {
          round('stock', 0, 97, 26, 28);
          round('chuck', 0, 120, 58, 18);
        } else {
          round('tool', 0, 100, 12, 18);
          round('holder', 0, 119, 26, 20);
        }
        round('post', 0, 134, gang ? 58 : 44, 10);
        round('spindle', 0, head, 62, 68);
        round('post', 0, 211, 50, 8);
      }
    }

    part('structure', [0, tableY, 40], [98, 68, 12]);
    part('table', [0, tableY, 53], [tableWidth, 58, 14]);
    for (const offset of [-18, 0, 18]) part('post', [0, tableY + offset, 60], [tableWidth, 3, 1]);
    if (fixedHead) {
      part('post', [52, tableY, 76], [34, 32, 32]);
      part('tool', [40, tableY, 99], [46, 10, 14]);
      part('structure', [52, tableY, 110], [28, 26, 8]);
      part('post', [52, tableY, 117], [10, 10, 6], 2);
    } else if (gang) {
      for (const x of [-52, 0, 52]) {
        part('post', [x, tableY, 68], [28, 26, 16]);
        if (upright) part('tool', [x, tableY, 78], [9, 9, 4]);
        else part('tool', [x, tableY - 5, 81], [9, 30, 10]);
      }
    } else {
      const height = horizontal ? 46 : 18;
      part('structure', [-34, tableY, 67], [14, 40, 14]);
      part('stock', [0, tableY, 60 + height / 2], [54, 36, height]);
      part('structure', [34, tableY, 67], [14, 40, 14]);
    }

    const arrow = (index, start, end) => ({axis: settings.axes[index], points: [start, end].map(projectPoint)});
    const reach = tableWidth * .4;
    const arrows = [
      arrow(0, [-reach, tableY + 64, 62], [reach, tableY + 64, 62]),
      arrow(1, [76, -40, 0], [76, 54, 0])
    ];
    if (!fixedHead) {
      const y = horizontal ? -47 : 34;
      const z = horizontal ? 156 : 173;
      arrows.push(arrow(2, [-60, y, z - 30], [-60, y, z + 30]));
    }
    return {
      faces: orbit(parts, azimuth, elevation),
      arrows,
      fixed: fixedHead ? [[0, -93, 140], [0, -75, 168]].map(projectPoint) : null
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
        faces.push({kind, points, order, layer, shade, curved: axis !== undefined && points.length === 4});
      }
    }
    return faces.sort((a, b) => a.layer - b.layer || a.order - b.order);
  }

  return {presets, components, mounts, kinematics, programAxes, previewAxes, toolDirection, layouts, modeFor, views, viewNames, fields, maxDimension, dimensions, assembly, project, orbit, orbitPoint, configurationDrawing};
})();

if (typeof module !== 'undefined') module.exports = CncLayouts;
