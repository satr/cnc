// SPDX-License-Identifier: Apache-2.0
(function () {
  'use strict';
  const field = (id, label, value, options) => ({id, label, value, options});
  const xy = [field('x', 'Start or center X', '0'), field('y', 'Start or center Y', '0')];
  const cut = [
    field('surface', 'Surface Z', '0'), field('clearance', 'Clearance Z', '5'),
    field('depth', 'Total depth', '1'), field('stepDown', 'Maximum depth per pass', '0.5'),
    field('feed', 'Cut feed (mm/min)', '100'), field('plunge', 'Plunge feed (mm/min)', '40')
  ];
  const parallelDirection = field('facingMethod', 'Cut direction', 'Zigzag', ['Zigzag', 'Climb', 'Conventional']);
  const spindleRotation = field('facingRotation', 'Spindle rotation from +Z', 'Clockwise', ['Clockwise', 'Counterclockwise']);
  const toolDiameter = field('tool', 'Tool diameter', '3');
  const contourSide = field('contourSide', 'Tool position', 'Outside', ['Outside', 'In middle', 'Inside']);
  const fill = [
    field('mode', 'Operation', 'perimeter', ['perimeter', 'pocket', 'facing']),
    toolDiameter, contourSide, field('width', 'Perimeter cut width', ''),
    field('stepOver', 'Maximum stepover', '1'),
    field('retractBetween', 'Retract between passes', true),
    field('overrunAlong', 'Along-pass overrun (mm)', '1.5'),
    field('overrunAcross', 'Across-pass overrun (mm)', '0'),
    field('facingAngle', 'Pass direction (°)', '0'),
    parallelDirection, spindleRotation,
    field('contourMethod', 'Cut direction', 'Original', ['Original', 'Climb', 'Conventional'])
  ];
  const curve = [
    field('radius', 'Radius', '10'), field('angle', 'Start angle (°)', '0'),
    field('sweep', 'Signed sweep (°)', '90'), field('tolerance', 'Maximum chord error', '0.05')
  ];
  const arcOutput = field('arcOutput', 'Arc output', 'segments', ['segments', 'native XY']);
  const cutterPitches = {'Custom': null, 'M2 × 0.4': .4, 'M3 × 0.5': .5};
  const thread = [
    field('side', 'Thread', 'Internal', ['Internal', 'External']),
    field('hand', 'Thread direction', 'Right', ['Right', 'Left']),
    field('major', 'Major Ø', '10'), field('minor', 'Minor Ø', '8.9'),
    field('pitch', 'Pitch', '1'), field('starts', 'Starts', '1'),
    field('length', 'Thread length', '5'), field('angle', 'Included angle (°)', '60'),
    field('radialStep', 'Max radial infeed', '0.1'),
    field('flank', 'Infeed', 'Both', ['Both', '+Z flank', '−Z flank'])
  ];
  const types = {
    threadMill: {label: 'Thread milling', fields: [
      field('preset', 'Cutter pitch', 'Custom', Object.keys(cutterPitches)),
      field('form', 'Cutting rows', 'Single-row', ['Single-row', 'Multi-row']),
      ...thread, ...xy, field('tool', 'Cutting Ø', '4'), field('neck', 'Neck Ø', '2.5'),
      field('reach', 'Usable reach', '10'), field('radialGap', 'Outside gap', '1'),
      ...cut.filter(item => !['depth', 'stepDown'].includes(item.id))
    ]},
    threadTurn: {label: 'Thread turning', fields: [
      ...thread.map(item => item.id === 'side' ? {...item, value: 'External'} : item),
      field('face', 'Face Z', '0'), field('rpm', 'Spindle RPM', '100'),
      field('approach', 'Entry gap', '3'), field('radialGap', 'Radial clearance', '0.5')
    ]},
    start: {label: 'Program start', template: 'G21\nG90\nG54\nS3000\nM3'},
    end: {label: 'Program end', template: 'M5\nM30'},
    turning: {label: 'Outside turning', fields: [
      field('stock', 'Stock diameter', '24'), field('finished', 'Final diameter', '20'),
      field('length', 'Cut length', '30'), field('face', 'Face Z', '0'),
      field('radialStep', 'Radial step', '0.5'), field('approach', 'Approach Z gap', '2'),
      field('radialGap', 'Radial clearance', '2'), field('feed', 'Cut feed (mm/min)', '100')
    ]},
    boring: {label: 'Inside turning', fields: [
      field('stock', 'Starting hole diameter', '10'), field('finished', 'Final hole diameter', '12'),
      field('length', 'Bore length', '8'), field('face', 'Face Z', '0'),
      field('radialStep', 'Radial depth per pass', '0.25'), field('approach', 'Entry gap', '2'),
      field('radialGap', 'Inside return clearance', '0.5'), field('feed', 'Cut feed (mm/min)', '100')
    ]},
    turnFace: {label: 'Facing', fields: [
      field('stock', 'Stock diameter', '24'), field('stopDiameter', 'Stop diameter', '0'),
      field('faceDepth', 'Material to remove', '1'), field('face', 'Face Z', '0'),
      field('axialStep', 'Depth per pass', '0.25'), field('approach', 'Entry gap', '2'),
      field('radialGap', 'Radial clearance', '1'), field('feed', 'Cut feed (mm/min)', '100')
    ]},
    rectangle: {label: 'Rectangle', fields: [...xy, field('w', 'Width (X)', '30'), field('h', 'Height (Y)', '20'), ...fill, ...cut]},
    circle: {label: 'Circle', fields: [...xy, curve[0], curve[3], arcOutput, ...fill, ...cut]},
    arc: {label: 'Arc', fields: [...xy, ...curve, toolDiameter, contourSide, arcOutput, ...cut]},
    line: {label: 'Line', fields: [
      ...xy, field('endX', 'End X', '20'), field('endY', 'End Y', '0'),
      field('lineMode', 'Operation', 'Single pass', ['Single pass', 'Wide cut']),
      field('tool', 'Tool diameter', '3'), field('width', 'Cut width', '6'),
      field('stepOver', 'Maximum stepover', '1'), parallelDirection, spindleRotation, ...cut
    ]},
    holes: {label: 'Holes', fields: [
      field('holeMethod', 'Method', 'drill', ['drill', 'helical']),
      field('layout', 'Layout', 'single', ['single', 'row', 'circle', 'corners']), ...xy,
      field('count', 'Hole count', '4'), field('endX', 'Last hole X (row)', '20'),
      field('endY', 'Last hole Y (row)', '0'), curve[0], curve[1],
      field('w', 'Width (X)', '30'), field('h', 'Height (Y)', '20'),
      field('holeDiameter', 'Hole diameter', '6'), field('tool', 'Tool diameter', '4'), curve[3], ...cut
    ]}
  };

  function decimal(value) {
    const text = String(value).trim();
    return /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text) ? Number(text.replace(',', '.')) : NaN;
  }

  function canRampContour(type, input) {
    const diameter = decimal(input.tool ?? '3');
    const width = decimal(String(input.width ?? '').trim() || input.tool || '3');
    return (type === 'rectangle' || type === 'circle') && (input.mode || 'perimeter') === 'perimeter' &&
      diameter > 0 && width === diameter;
  }

  function canStayDown(type, input) {
    return canRampContour(type, input) || ((type === 'rectangle' || type === 'circle') && input.mode === 'pocket');
  }

  // The controller reads zero at the cutter center when the edge touches the mark.
  function touchOffset(type, input) {
    const {touchX = 'center', touchY = 'center'} = input;
    if (touchX === 'center' && touchY === 'center') return [0, 0];
    const tool = types[type].fields?.find(field => field.id === 'tool');
    if (!tool || !['left', 'center', 'right'].includes(touchX) ||
        !['below', 'center', 'above'].includes(touchY)) {
      throw new Error('Choose a valid XY milling reference.');
    }
    const diameter = decimal(input.tool ?? tool.value);
    if (!Number.isFinite(diameter) || diameter < 0.0001 || diameter > 1e6) {
      throw new Error('Check the tool diameter for edge touch.');
    }
    const radius = diameter / 2;
    return [{left: radius, center: 0, right: -radius}[touchX],
      {below: radius, center: 0, above: -radius}[touchY]];
  }

  function shiftCoordinate(id, value, [dx, dy]) {
    if (id === 'x' || id === 'endX') return value + dx;
    if (id === 'y' || id === 'endY') return value + dy;
    return value;
  }

  // Positive axial offsets move the tool toward +Z. Both hands travel toward -Z.
  function threadPlan(type, input) {
    if (type !== 'threadMill' && type !== 'threadTurn') throw new Error('Choose a threading operation.');
    const mill = type === 'threadMill';
    const values = {};
    for (const {id, label, value, options} of types[type].fields) {
      const measured = mill && values.preset !== 'Custom' && ['tool', 'neck', 'reach'].includes(id);
      const raw = input[id] ?? (measured ? '' : value);
      if (mill && id === 'radialGap' && values.side === 'Internal') continue;
      const n = options ? raw : decimal(raw);
      if (options ? !options.includes(n) : !Number.isFinite(n) || Math.abs(n) > 1e5 ||
          (!['x', 'y', 'surface', 'face', 'clearance'].includes(id) && n < 0.0001)) {
        throw new Error('Check ' + label + '.');
      }
      values[id] = n;
    }
    const {major, minor, pitch, starts, angle, flank, radialStep, hand, side, length} = values;
    if (!Number.isInteger(starts) || starts > 128) throw new Error('Choose 1 to 128 whole starts.');
    if (angle >= 180 || angle < 1) throw new Error('Use an included angle of at least 1° and less than 180°.');
    const depth = (major - minor) / 2;
    if (depth < .0001) throw new Error('Major diameter must exceed minor diameter.');
    const slope = Math.tan(angle * Math.PI / 360);
    if (2 * depth * slope > pitch + 1e-9) throw new Error('V grooves overlap. Check pitch, angle and diameters.');
    const internal = side === 'Internal';
    const sign = internal ? 1 : -1;
    const stock = (internal ? minor : major) / 2;
    const lead = starts * pitch;
    const passes = Math.max(1, Math.ceil(depth / radialStep - 1e-9));
    const turns = length / lead;
    const count = starts * passes;
    if (count * (mill ? 6 + Math.ceil(turns * 2) : 5) > 9900 ||
        (mill && count * turns * Math.max(72, 24 * Math.sqrt(major + values.tool)) > 150000)) {
      throw new Error('Too many thread moves. Reduce length, starts or passes.');
    }
    if (mill) {
      const {tool, neck, reach, clearance, surface, form, preset} = values;
      const fixedPitch = cutterPitches[preset];
      if (fixedPitch && pitch !== fixedPitch) throw new Error('Choose Custom to change the cutter pitch.');
      if (form === 'Multi-row' && starts !== 1) throw new Error('Use a single-row cutter for multiple starts.');
      if (internal && minor - tool < .00001) throw new Error('Cutting diameter must fit inside the prepared bore.');
      if (tool - neck - 2 * depth < .00001) throw new Error('Neck clearance is insufficient for this radial depth.');
      if (reach <= length || clearance - surface < .000001) throw new Error('Check usable reach and clearance above the face.');
    } else if (internal && stock - values.radialGap < .000001) {
      throw new Error('Internal clearance must leave a positive radius.');
    }
    const paths = [];
    for (let start = 0; start < starts; start++) {
      for (let pass = 1; pass <= passes; pass++) {
        const cut = pass === passes ? depth : Math.min(depth, pass * radialStep);
        const shift = (depth - cut) * slope * {'Both': 0, '+Z flank': 1, '−Z flank': -1}[flank];
        paths.push({start, pass, radius: stock + sign * cut, shift});
      }
    }
    return {...values, mill, internal, sign, stock, depth, lead, passes, paths, right: hand === 'Right'};
  }

  const axisThreadExportReason = 'Save the executable test NC from Generate.';
  const axisThreadMarker = 'DDCS A-axis thread preview only';
  const axisThreadFeeds = {
    infeed: {label: 'Radial infeed (mm/min)', defaultFeed: 30},
    retract: {label: 'Radial retract (mm/min)', defaultFeed: 60},
    axial: {label: 'Y positioning (mm/min)', defaultFeed: 60},
    rotary: {label: 'A positioning (°/min)', defaultFeed: 360},
    return: {label: 'Coordinated Y/A return F', defaultFeed: 360}
  };

  function axisThreadWords(targets) {
    return Object.entries(targets).map(([axis, value]) => axis + dimension(value, false, 9)).join(' ');
  }

  function axisThreadMove(targets, position, feeds, kind) {
    const changed = Object.entries(targets)
      .map(([axis, value]) => [axis, Number(dimension(value, false, 9))])
      .filter(([axis, value]) => position[axis] !== value);
    if (!changed.length) return null;
    const angular = changed.find(([axis]) => axis === 'A');
    const linear = changed.find(([axis]) => axis !== 'A');
    const feed = angular && linear ? feeds[kind] :
      angular ? feeds.rotary : feeds[linear[0] === 'Y' ? 'axial' : kind];
    const axis = linear?.[0];
    const linearFeed = !axis ? 0 : angular ?
      feed * Math.abs(linear[1] - position[axis]) / Math.abs(angular[1] - position.A) : feed;
    return {targets: Object.fromEntries(changed), feed, linearAxis: axis, linearFeed};
  }

  function axisThreadProgram(input, axes, imperial = false, settings = {}) {
    if (imperial) throw new Error('DDCS threading with axis A requires Metric.');
    if (!axes?.turning || axes.map[2] !== 1 || ![0, 2].includes(axes.map[0])) {
      throw new Error('Select a turning configuration with axial travel on Y for this DDCS mode.');
    }
    const plan = threadPlan('threadTurn', input);
    if (plan.flank !== 'Both') {
      throw new Error('Select Both for A-axis threading. Flank infeed shifts the pass start.');
    }
    const feeds = {cut: Number(dimension(360 * plan.rpm, false, 9))};
    for (const [key, {label, defaultFeed}] of Object.entries(axisThreadFeeds)) {
      const raw = String(settings[key] ?? '').trim().replace(',', '.');
      if (!raw) {
        feeds[key] = defaultFeed;
        continue;
      }
      if (!/^(?:\d{1,9}(?:\.\d{0,9})?|\.\d{1,9})$/.test(raw) || Number(raw) <= 0) {
        throw new Error('Enter a positive decimal for ' + label + '.');
      }
      feeds[key] = Number(raw);
    }
    const {map, signs} = axes;
    const radial = 'XYZ'[map[0]];
    const clear = signs[0] * (plan.stock - plan.sign * plan.radialGap);
    const entry = Number(dimension(plan.face + signs[2] * plan.approach, false, 9));
    const end = Number(dimension(plan.face - signs[2] * plan.length, false, 9));
    const degreesPerMm = (plan.right ? 1 : -1) * 360 / plan.lead;
    const angleDelta = (end - entry) * degreesPerMm;
    if (![entry, end, angleDelta].every(Number.isFinite) || Math.abs(angleDelta) >= 1e12 || entry === end) {
      throw new Error('The absolute Y/A path is outside the simulator range.');
    }
    const rows = ['; ' + axisThreadMarker, '; G21 G90 G54 | mm, absolute positions, A in degrees',
      '; ' + axisThreadExportReason];
    const blocks = [];
    // The exported first move starts at an unknown controller position on each axis.
    const position = {};
    function move(targets, kind, cut) {
      const block = axisThreadMove(targets, position, feeds, kind);
      if (!block) return;
      rows.push('; G1 ' + axisThreadWords(block.targets) + ' F' + dimension(block.feed, false, 9));
      blocks.push({...block, cut, line: rows.length, rapid: !cut});
      Object.assign(position, block.targets);
    }
    move({[radial]: clear}, 'retract');
    move({Y: entry}, 'axial');
    move({A: 0}, 'rotary');
    for (const cut of plan.paths) {
      const phase = Number(dimension(-(plan.right ? 1 : -1) * signs[2] * cut.start * 360 / plan.starts, false, 9));
      move({Y: entry, A: phase}, 'return');
      move({[radial]: signs[0] * cut.radius}, 'infeed');
      move({Y: end, A: phase + angleDelta}, 'cut', cut);
      move({[radial]: clear}, 'retract');
    }
    move({Y: entry, A: 0}, 'return');
    return {text: rows.join('\n'), plan, blocks, axes, entry, feeds};
  }

  function axisThreadTestNc(program) {
    return ['; DDCS V4.1 Y/A unloaded test', '; Use program feed on DDCS (#101 = 0)',
      'G21', 'G90', 'G54', ...program.blocks.map(({targets, feed}) =>
        'G1 ' + axisThreadWords(targets) + ' F' + dimension(feed, false, 9)), 'M30'].join('\n');
  }

  function threadCode(type, input, imperial, axes) {
    const p = threadPlan(type, input);
    const fmt = n => dimension(n, imperial, 9);
    const lines = ['; ' + types[type].label + ' / ' + p.side + ' / ' + p.hand + ' hand',
      '; Pitch ' + fmt(p.pitch) + ' / lead ' + fmt(p.lead) + (imperial ? ' in' : ' mm') +
      ' / starts ' + p.starts + ' / included angle ' + p.angle + ' / infeed ' + p.flank];
    const mark = ({start, pass}) => lines.push('; Start ' + (start + 1) + ' / pass ' + pass);
    if (!p.mill) {
      const {map, signs} = axes ?? {map: [0, 1, 2], signs: [1, 1, 1]};
      const radial = 'XYZ'[map[0]], axial = 'XYZ'[map[2]];
      const plane = ['G19', 'G18', 'G17'][map[1]];
      const radius = value => radial + fmt(signs[0] * value);
      const distance = value => axial + fmt(signs[2] * value);
      lines[1] = lines[1].replace(/([+−])Z flank/, (_, sign) =>
        ((sign === '+') === (signs[2] > 0) ? '+' : '−') + axial + ' flank');
      const clear = p.stock - p.sign * p.radialGap;
      const face = p.face * signs[2];
      const end = face - p.length;
      // The spindle index is common to all passes. Stagger entry by one pitch per start.
      const allowance = p.flank === 'Both' ? 0 : p.depth * Math.tan(p.angle * Math.PI / 360);
      lines.push('; LinuxCNC G33 / indexed spindle / ' + radial + ' radius / clear runout required',
        plane, 'G8', 'G97', 'S' + p.rpm, p.right ? 'M3' : 'M4');
      const front = face + p.approach + (p.starts - 1) * p.pitch + 2 * allowance;
      lines.push('G0 ' + distance(front), 'G0 ' + radius(clear));
      for (const path of p.paths) {
        mark(path);
        const entry = face + p.approach + path.start * p.pitch + allowance + path.shift;
        lines.push('G0 ' + distance(entry), 'G0 ' + radius(path.radius),
          'G33 ' + distance(end) + ' K' + fmt(p.lead), 'G0 ' + radius(clear));
      }
      lines.push('G0 ' + distance(front));
    } else {
      const [dx, dy] = touchOffset(type, input);
      const cx = p.x + dx, cy = p.y + dy;
      const xy = ([x, y]) => ' X' + fmt(x) + ' Y' + fmt(y);
      const dir = p.right ? -1 : 1;
      const clear = p.internal ? 0 : p.stock + p.tool / 2 + p.radialGap;
      const feed = ' F' + fmt(p.feed);
      lines.push('; XY helix / incremental I J / bottom cutting row at tool Z', 'G17', 'G0 Z' + fmt(p.clearance));
      for (const path of p.paths) {
        mark(path);
        const radius = path.radius - p.sign * p.tool / 2;
        // Convert the signed axial infeed to helix phase without extending the cut below its end.
        const phase = 2 * Math.PI * (path.start / p.starts + dir * path.shift / p.lead);
        const at = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
        let last = at(radius, phase);
        lines.push('G0' + xy(at(clear, phase)), 'G1 Z' + fmt(p.surface) + ' F' + fmt(p.plunge),
          'G1' + xy(last) + feed);
        // Equal arcs of at most 180 degrees avoid a tiny final arc rounding into a full turn.
        const arcs = Math.ceil(2 * p.length / p.lead);
        let angle;
        for (let i = 1; i <= arcs; i++) {
          const down = p.length * i / arcs;
          angle = phase + dir * 2 * Math.PI * down / p.lead;
          const next = at(radius, angle);
          if (xy(last) === xy(next)) throw new Error('Thread arc is below output resolution.');
          lines.push((p.right ? 'G2' : 'G3') + xy(next) + ' Z' + fmt(p.surface - down) +
            ' I' + fmt(cx - last[0]) + ' J' + fmt(cy - last[1]) + feed);
          last = next;
        }
        lines.push('G1' + xy(at(clear, angle)) + feed, 'G0 Z' + fmt(p.clearance));
      }
    }
    return lines.join('\n');
  }

  function dimension(value, imperial, digits) {
    const text = (value / (imperial ? 25.4 : 1)).toFixed(imperial ? 10 : digits).replace(/\.?0+$/, '');
    return text === '-0' ? '0' : text;
  }

  function turningCutPlan(type, input, axes) {
    const boring = type === 'boring';
    const number = id => {
      const field = types[type].fields.find(candidate => candidate.id === id);
      const value = decimal(input[id] ?? field.value);
      const minimum = id === 'face' ? -1e6 : id === 'stopDiameter' ? 0 : .0001;
      if (!Number.isFinite(value) || value < minimum || value > 1e6) {
        throw new Error('Check ' + field.label + '.');
      }
      return value;
    };
    const stock = number('stock') / 2;
    const target = number(boring ? 'finished' : 'stopDiameter') / 2;
    const face = number('face') * (axes?.signs[2] ?? 1);
    const depth = number(boring ? 'length' : 'faceDepth');
    const gap = number('radialGap');
    const clear = boring ? stock - gap : stock + gap;
    if (boring && target <= stock) throw new Error('Final hole diameter must be larger than the starting hole.');
    if (boring && clear <= 0) throw new Error('Radial clearance must be smaller than the starting hole radius.');
    if (!boring && target >= stock) throw new Error('Stop diameter must be smaller than the stock diameter.');
    const step = number(boring ? 'radialStep' : 'axialStep');
    const removal = boring ? target - stock : depth;
    const passes = Math.max(1, Math.ceil(removal / step - 1e-10));
    if (passes > 2000) throw new Error('Too many passes. Increase the depth per pass.');
    return {boring, stock, target, clear, face, depth, entry: face + number('approach'),
      end: face - depth, step, passes, feed: number('feed')};
  }

  function turningCutCode(type, input, imperial, axes) {
    const p = turningCutPlan(type, input, axes);
    const {map, signs} = axes ?? {map: [0, 1, 2], signs: [1, 1, 1]};
    const radial = 'XYZ'[map[0]], axial = 'XYZ'[map[2]];
    const fmt = value => dimension(value, imperial, 5);
    const lines = ['; ' + types[type].label + ' / radius ' + radial + ' / axial ' + axial];
    const move = (code, axis, sign, value) => lines.push(code + ' ' + axis + fmt(sign * value) +
      (code === 'G1' ? ' F' + fmt(p.feed) : ''));
    const r = (code, value) => move(code, radial, signs[0], value);
    const z = (code, value) => move(code, axial, signs[2], value);
    if (fmt(p.entry) === fmt(p.face) || fmt(p.end) === fmt(p.face) ||
        fmt(p.target) === fmt(p.stock) || fmt(p.clear) === fmt(p.stock) ||
        (p.target > 0 && fmt(p.target) === '0') || fmt(p.clear) === '0') {
      throw new Error('The cut or clearance is below program resolution.');
    }
    z('G0', p.entry);
    r('G0', p.clear);
    let previous = fmt(p.boring ? p.stock : p.face);
    for (let pass = 1; pass <= p.passes; pass++) {
      const cut = p.boring ?
        (pass === p.passes ? p.target : p.stock + pass * p.step) :
        (pass === p.passes ? p.end : p.face - pass * p.step);
      if (fmt(cut) === previous) continue;
      previous = fmt(cut);
      if (p.boring) {
        r('G1', cut);
        z('G1', p.end);
        r('G1', p.clear);
        z('G0', p.entry);
      } else {
        z('G1', cut);
        r('G1', p.target);
        z('G0', p.entry);
        r('G0', p.clear);
      }
    }
    return lines.join('\n');
  }

  function generate(type, input, imperial = false, axes) {
    if (type === 'boring' || type === 'turnFace') return turningCutCode(type, input, imperial, axes);
    if (type === 'threadMill' || type === 'threadTurn') return threadCode(type, input, imperial, axes);
    const spec = types[type];
    const comment = '; ' + spec.label;
    if (spec.template) {
      if (!input.template.trim()) throw new Error('Enter commands for the template.');
      return comment + '\n' + input.template.trim();
    }
    const offset = touchOffset(type, input);
    const [dx, dy] = offset;
    function number(id, positive = false) {
      const field = spec.fields.find(item => item.id === id);
      const value = decimal(String(input[id] ?? field.value).trim());
      if (!Number.isFinite(value) || Math.abs(value) > 1e6 || (positive && value < 0.0001)) {
        throw new Error('Check ' + field.label + '.');
      }
      return shiftCoordinate(id, value, offset);
    }
    function contourOffset(width) {
      switch (input.contourSide ?? contourSide.value) {
        case 'Outside': return width / 2;
        case 'In middle': return 0;
        case 'Inside': return -width / 2;
        default: throw new Error('Choose a tool position.');
      }
    }
    const lines = [];
    function limit(count) {
      if (!Number.isFinite(count) || count > 10000) throw new Error('Too many moves. Increase the step or chord tolerance.');
    }
    const fmt = value => dimension(value, imperial, 5);
    const unit = imperial ? 'in' : 'mm';
    function block(code, words) {
      limit(lines.length + 1);
      lines.push(code + ' ' + Object.entries(words).map(([axis, value]) => axis + fmt(value)).join(' '));
    }
    if (type === 'turning') {
      const blank = number('stock', true) / 2;
      const target = number('finished', true) / 2;
      const step = number('radialStep', true);
      const face = number('face');
      const end = face - number('length', true);
      const approach = face + number('approach', true);
      const clearance = blank + number('radialGap', true);
      const feed = number('feed', true);
      if (target >= blank || fmt(target) === fmt(blank)) {
        throw new Error('Final diameter must be smaller than the stock diameter.');
      }
      const passes = Math.ceil((blank - target) / step);
      limit(3 + 4 * passes);
      lines.push('; Outside turning · X radius, Z toward negative, ' + unit);
      block('G0', {X: clearance});
      block('G0', {Z: approach});
      for (let pass = 1; pass <= passes; pass++) {
        const radius = Math.max(target, blank - pass * step);
        block('G1', {X: radius, F: feed});
        block('G1', {Z: end, F: feed});
        block('G1', {X: clearance, F: feed});
        block('G0', {Z: approach});
      }
      return lines.join('\n');
    }
    const surface = number('surface'), clearance = number('clearance');
    const depth = number('depth', true), stepDown = number('stepDown', true);
    const drilling = type === 'holes' && input.holeMethod !== 'helical';
    const feed = drilling ? 0 : number('feed', true);
    const plunge = number('plunge', true);
    if (clearance <= surface) throw new Error('Clearance Z must be above the surface.');
    const x = number('x'), y = number('y');
    const passes = Math.ceil(depth / stepDown);
    const stayDown = input.retractBetween === false;
    const rampContour = stayDown && canRampContour(type, input);
    if (stayDown && !canStayDown(type, input)) {
      throw new Error('Continuous descent requires a perimeter cut one tool diameter wide or a pocket.');
    }
    const detail = type === 'circle' || type === 'rectangle' ? input.mode || 'perimeter' :
      type === 'holes' ? (input.layout || 'single') + ', ' + (input.holeMethod || 'drill') : '';
    limit(passes);
    lines.push(comment + (detail ? ' (' + detail + ')' : '') + (rampContour ? ' · continuous contour ramp' : stayDown ? ' · linked depth passes' : '') + ' · absolute XY, ' + unit);
    if (dx || dy) lines.push('; Mark intersection at X' + fmt(dx) + ' Y' + fmt(dy) + ' ' + unit);
    function polar(radius, angle) {
      return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
    }
    const rad = degrees => degrees * Math.PI / 180;
    function curved(radius, start, sweep) {
      const tolerance = number('tolerance', true);
      // Bound the deviation using the maximum second derivative of the arc.
      const count = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 8)),
        Math.ceil(Math.abs(sweep) * Math.sqrt(radius / (8 * tolerance))));
      limit(count);
      return Array.from({length: count + 1}, (_, i) => polar(radius, start + sweep * i / count));
    }
    const nativeCircle = type === 'circle' && input.arcOutput === 'native XY' &&
      input.mode !== 'facing' && !stayDown;
    let arc;
    function path(points, z, arc) {
      const [[firstX, firstY], ...rest] = points;
      block('G0', {Z: clearance});
      block('G0', {X: firstX, Y: firstY});
      block('G1', {Z: z, F: plunge});
      if (arc) {
        let previousX = firstX, previousY = firstY;
        for (const [X, Y] of rest) {
          block(arc, {X, Y, I: x - previousX, J: y - previousY, F: feed});
          previousX = X;
          previousY = Y;
        }
      } else {
        rest.forEach(([X, Y]) => block('G1', {X, Y, F: feed}));
      }
      block('G0', {Z: clearance});
    }
    function rectangle(left, bottom, right, top) {
      return [[left, bottom], [right, bottom], [right, top], [left, top], [left, bottom]];
    }
    function reverseForStockOnLeft(method) {
      // For clockwise rotation, climb feed keeps the uncut stock on the right.
      return (method === 'Climb') === (input.facingRotation !== 'Counterclockwise');
    }

    function parallelPaths(rows) {
      const method = input.facingMethod || 'Zigzag';
      const zigzag = method === 'Zigzag';
      const reverse = reverseForStockOnLeft(method);
      const directed = rows.map((row, i) => (zigzag ? i % 2 !== 0 : reverse) ? row.reverse() : row);
      return zigzag ? [directed.flat()] : directed;
    }

    function linePaths() {
      const end = [number('endX'), number('endY')];
      if (input.lineMode !== 'Wide cut') return [[[x, y], end]];
      const tool = number('tool', true), width = number('width', true), step = number('stepOver', true);
      if (width <= tool) throw new Error('Wide cut width must be greater than the tool diameter.');
      if (step > tool) throw new Error('Stepover must not exceed the tool diameter.');
      const dx = end[0] - x, dy = end[1] - y, length = Math.hypot(dx, dy);
      if (!length) throw new Error('The line must have different start and end points.');
      const span = width - tool;
      const count = Math.ceil(span / step);
      limit(2 * (count + 1));
      const rows = Array.from({length: count + 1}, (_, i) => {
        const offset = -span / 2 + span * i / count;
        const ox = -dy / length * offset, oy = dx / length * offset;
        return [[x + ox, y + oy], [end[0] + ox, end[1] + oy]];
      });
      return parallelPaths(rows);
    }

    function facingPaths(step) {
      const along = number('overrunAlong'), across = number('overrunAcross');
      if (along < 0 || across < 0) throw new Error('Facing overruns must be nonnegative.');
      const angle = rad(number('facingAngle') % 360);
      const c = Math.cos(angle), s = Math.sin(angle);
      const toWorld = (u, v) => [x + u * c - v * s, y + u * s + v * c];
      let low, high, limits;
      if (type === 'circle') {
        const radius = number('radius', true);
        low = -radius;
        high = radius;
        limits = v => {
          const chordOffset = Math.min(radius, Math.max(0, Math.abs(v) - across));
          const half = Math.sqrt(Math.max(0, radius ** 2 - chordOffset ** 2));
          return [-half, half];
        };
      } else {
        const vertices = rectangle(0, 0, number('w', true), number('h', true))
          .slice(0, 4).map(([X, Y]) => [X * c + Y * s, -X * s + Y * c]);
        low = Math.min(...vertices.map(([, v]) => v));
        high = Math.max(...vertices.map(([, v]) => v));
        limits = v => {
          const bottom = Math.max(low, Math.min(high, v - across));
          const top = Math.max(low, Math.min(high, v + across));
          const candidates = [];
          vertices.forEach(([u0, v0], i) => {
            const [u1, v1] = vertices[(i + 1) % vertices.length];
            if (v0 >= bottom && v0 <= top) candidates.push(u0);
            for (const edge of [bottom, top]) {
              if (v0 !== v1 && edge >= Math.min(v0, v1) && edge <= Math.max(v0, v1)) {
                candidates.push(u0 + (u1 - u0) * (edge - v0) / (v1 - v0));
              }
            }
          });
          return [Math.min(...candidates), Math.max(...candidates)];
        };
      }
      const count = Math.ceil((high - low + 2 * across) / step);
      limit(2 * (count + 1));
      const rows = Array.from({length: count + 1}, (_, i) => {
        const v = low - across + (high - low + 2 * across) * i / count;
        const [left, right] = limits(v);
        return [toWorld(left - along, v), toWorld(right + along, v)];
      });
      return parallelPaths(rows);
    }

    function fillPaths() {
      const mode = input.mode || 'perimeter';
      const tool = number('tool', true);
      const band = mode === 'perimeter' && String(input.width ?? '').trim() ? number('width', true) : tool;
      const singlePass = mode === 'perimeter' && band === tool;
      const step = singlePass ? tool : number('stepOver', true);
      if (step > tool) throw new Error('Stepover must not exceed the tool diameter.');
      if (band < tool) throw new Error('Perimeter cut width must be at least the tool diameter.');
      if (mode === 'facing') return facingPaths(step);
      const offset = mode === 'perimeter' ? contourOffset(band) : 0;
      const method = input.contourMethod || 'Original';
      const reverse = !singlePass && method !== 'Original' && reverseForStockOnLeft(method);
      if (type === 'rectangle') {
        const w = number('w', true), h = number('h', true);
        const outer = mode === 'pocket' ? tool / 2 : (tool - band) / 2 - offset;
        const inner = mode === 'pocket' ? Math.min(w, h) / 2 : (band - tool) / 2 - offset;
        if (inner < outer || (mode === 'perimeter' && inner >= Math.min(w, h) / 2)) throw new Error('Tool or cut width does not fit the rectangle.');
        const count = Math.ceil((inner - outer) / step);
        limit(count);
        return Array.from({length: count + 1}, (_, i) => {
          const inset = count ? outer + (inner - outer) * i / count : outer;
          const loop = rectangle(x + inset, y + inset, x + w - inset, y + h - inset);
          return reverse ? loop.reverse() : loop;
        });
      }
      const radius = number('radius', true);
      const outer = radius + (mode === 'pocket' ? -tool / 2 : (band - tool) / 2 + offset);
      const inner = mode === 'perimeter' ? radius - (band - tool) / 2 + offset : 0;
      if (outer < 0 || (mode === 'perimeter' && inner <= 0)) throw new Error('Tool or cut width does not fit the circle.');
      const count = Math.ceil((outer - inner) / step);
      limit(count);
      if (nativeCircle) {
        arc = reverse ? 'G2' : 'G3';
        lines.push('G17');
      }
      let points = 0;
      return Array.from({length: count + 1}, (_, i) => {
        const r = count ? outer - (outer - inner) * i / count : outer;
        const collapsed = r <= 0 || (nativeCircle && (fmt(r) === '0' || fmt(x + r) === fmt(x - r)));
        const ring = collapsed ? [[x, y]] : nativeCircle ?
          [[x + r, y], [x - r, y], [x + r, y]] : curved(r, 0, (reverse ? -2 : 2) * Math.PI);
        points += ring.length;
        limit(points);
        return ring;
      });
    }
    function holePoints() {
      if (input.layout === 'corners') return rectangle(x, y, x + number('w', true), y + number('h', true)).slice(0, 4);
      if (!input.layout || input.layout === 'single') return [[x, y]];
      const count = number('count', true);
      if (!Number.isInteger(count) || count < 2) throw new Error('Enter at least two holes.');
      limit(count);
      if (input.layout === 'circle') {
        const radius = number('radius', true), angle = rad(number('angle'));
        return Array.from({length: count}, (_, i) => polar(radius, angle + 2 * Math.PI * i / count));
      }
      const endX = number('endX'), endY = number('endY');
      return Array.from({length: count}, (_, i) => [x + (endX - x) * i / (count - 1), y + (endY - y) * i / (count - 1)]);
    }

    function descendContour(contour, alreadyRetracted = false) {
      const [[X, Y], ...rest] = contour;
      limit((passes + 1) * rest.length + lines.length + 4);
      const distances = [0];
      rest.forEach(([px, py], index) => {
        const [prevX, prevY] = contour[index];
        distances.push(distances[index] + Math.hypot(px - prevX, py - prevY));
      });
      const length = distances.at(-1);
      if (!alreadyRetracted) block('G0', {Z: clearance});
      block('G0', {X, Y});
      block('G1', {Z: surface, F: plunge});
      for (let pass = 1; pass <= passes; pass++) {
        const from = surface - Math.min((pass - 1) * stepDown, depth);
        const to = surface - Math.min(pass * stepDown, depth);
        rest.forEach(([X, Y], index) =>
          block('G1', {X, Y, Z: from + (to - from) * distances[index + 1] / length, F: feed}));
      }
      // The final descent reaches full depth only at the start point.
      rest.forEach(([X, Y]) => block('G1', {X, Y, F: feed}));
      block('G0', {Z: clearance});
    }
    if (type === 'holes') {
      const holes = holePoints();
      if (drilling) {
        limit(holes.length * (2 * passes + 1) + lines.length + 1);
        block('G0', {Z: clearance});
        for (const [X, Y] of holes) {
          block('G0', {X, Y});
          for (let pass = 1; pass <= passes; pass++) {
            block('G1', {Z: surface - Math.min(pass * stepDown, depth), F: plunge});
            block('G0', {Z: clearance});
          }
        }
      } else {
        const tool = number('tool', true), diameter = number('holeDiameter', true);
        if (diameter <= tool || diameter > 2 * tool) {
          throw new Error('Hole diameter must be greater than the tool diameter and no more than twice it for a single helical path.');
        }
        const radius = (diameter - tool) / 2;
        const ring = curved(radius, 0, 2 * Math.PI);
        limit(holes.length * ((passes + 1) * (ring.length - 1) + 3) + lines.length + 1);
        block('G0', {Z: clearance});
        for (const [cx, cy] of holes) {
          descendContour(ring.map(([px, py]) => [cx + px - x, cy + py - y]), true);
        }
      }
      return lines.join('\n');
    }

    let paths;
    if (type === 'rectangle' || type === 'circle') paths = fillPaths();
    if (type === 'line') paths = linePaths();
    if (type === 'arc') {
      const radius = number('radius', true) + contourOffset(number('tool', true));
      if (radius <= 0) throw new Error('Tool diameter does not fit inside the arc.');
      const sweep = number('sweep');
      if (!sweep || Math.abs(sweep) > 360) throw new Error('Arc sweep must be nonzero and at most 360°.');
      const angle = rad(number('angle'));
      if (input.arcOutput === 'native XY') {
        arc = sweep > 0 ? 'G3' : 'G2';
        const start = polar(radius, angle);
        if (fmt(x - start[0]) === '0' && fmt(y - start[1]) === '0') {
          throw new Error('Native XY arc center offsets round to zero. Increase the toolpath radius.');
        }
        const fullCircle = Math.abs(sweep) === 360;
        const end = fullCircle ? start : polar(radius, angle + rad(sweep));
        if (!fullCircle && start.every((value, i) => fmt(value) === fmt(end[i]))) {
          throw new Error('Native XY arc endpoints round to the same coordinates. Change the sweep or radius, or use segments.');
        }
        lines.push('G17');
        paths = [[start, end]];
      } else {
        paths = [curved(radius, angle, rad(sweep))];
      }
    }
    if (rampContour) {
      descendContour(paths[0]);
      return lines.join('\n');
    }
    if (stayDown) {
      // Alternate the order of the nested paths while retaining each contour's cut direction.
      const inward = paths.flat();
      const outward = paths.slice().reverse().flat();
      const [X, Y] = inward[0];
      block('G0', {Z: clearance});
      block('G0', {X, Y});
      let previousLayer;
      for (let pass = 1; pass <= passes; pass++) {
        const Z = surface - Math.min(pass * stepDown, depth);
        const layer = pass % 2 ? inward : outward;
        if (previousLayer) {
          const [endX, endY] = previousLayer.at(-1);
          // Ramp back along the last nonzero cut segment, then return to the shared endpoint.
          const rampStart = previousLayer.findLast(([x, y]) => x !== endX || y !== endY) ?? [endX, endY];
          const [rampX, rampY] = rampStart;
          block('G1', {X: rampX, Y: rampY, Z, F: plunge});
          block('G1', {X: endX, Y: endY, F: feed});
        } else {
          block('G1', {Z, F: plunge});
        }
        for (const [X, Y] of layer.slice(1)) block('G1', {X, Y, F: feed});
        previousLayer = layer;
      }
      block('G0', {Z: clearance});
      return lines.join('\n');
    }
    limit(passes * paths.reduce((total, points) => total + points.length + 3, 0) + 1);
    for (let pass = 1; pass <= passes; pass++) {
      const z = surface - Math.min(pass * stepDown, depth);
      for (const points of paths) path(points, z, arc);
    }
    return lines.join('\n');
  }

  function millingSequence(operations, imperial = false) {
    if (!operations.length) throw new Error('Add a milling operation first.');
    const snippets = [];
    let setup;
    let lineCount = 0;
    for (const [index, {type, input}] of operations.entries()) {
      if (!['rectangle', 'circle', 'line', 'arc', 'holes'].includes(type)) {
        throw new Error('Only milling operations can share a sequence.');
      }
      const reference = [decimal(input.tool), decimal(input.surface), decimal(input.clearance),
        ...touchOffset(type, input)];
      if (!(reference[0] >= 0.0001 && reference[0] <= 1e6)) throw new Error('Check the tool diameter.');
      setup ??= reference;
      if (reference.some((value, i) => value !== setup[i])) {
        throw new Error('Use the same tool diameter, XY zero, surface and clearance for every step.');
      }
      const snippet = generate(type, input, imperial);
      lineCount += snippet.split('\n').length + 2;
      if (lineCount > 10000) throw new Error('Sequence exceeds 10,000 lines. Reduce the number of moves.');
      snippets.push('; Step ' + (index + 1) + '\n' + snippet);
    }
    return snippets.join('\n\n');
  }

  function insert(source, snippet, position, placement) {
    let cursor = placement === 'start' ? 0 : placement === 'end' ? source.length : position;
    if (placement !== 'start' && placement !== 'end' && cursor > 0 &&
        source[cursor] !== '\n' && source[cursor - 1] !== '\n' && cursor < source.length) {
      cursor = source.lastIndexOf('\n', cursor - 1) + 1;
    }
    const before = source.slice(0, cursor), after = source.slice(cursor);
    const prefix = before && !before.endsWith('\n') ? '\n' : '';
    const insertion = prefix + snippet + '\n';
    const separator = after.startsWith('\n') ? '' : '\n';
    return {text: before + insertion + separator + after, caret: cursor + insertion.length};
  }

  function assemble(snippet, start, end) {
    return [generate('start', {template: start ?? types.start.template}), snippet,
      generate('end', {template: end ?? types.end.template})].filter(Boolean).join('\n');
  }

  const templateCommands = {
    units: ['G20', 'G21'], positioning: ['G90', 'G91'], plane: ['G17', 'G18', 'G19'],
    offset: ['G54', 'G55', 'G56', 'G57', 'G58', 'G59'],
    spindle: ['M3', 'M4', 'M5'], coolant: ['M7', 'M8', 'M9'], end: ['M2', 'M30']
  };

  function templateWords(source) {
    // Mask comments in place so edits retain their original source offsets.
    let depth = 0;
    let lineComment = false;
    const code = source.replace(/[\s\S]/g, character => {
      if (character === '\n') lineComment = false;
      if (lineComment) return ' ';
      if (!depth && character === ';') lineComment = true;
      if (character === '(') depth++;
      if (depth && character === ')') {
        depth--;
        return ' ';
      }
      return lineComment || depth ? ' ' : character;
    });
    return Array.from(code.matchAll(/([A-Z])([+-]?(?:\d+(?:\.\d*)?|\.\d+))/gi), match => ({
      code: match[1].toUpperCase() + Number(match[2]),
      start: match.index,
      end: match.index + match[0].length
    }));
  }

  function matchesTemplateCommand(word, id) {
    return id === 'speed' ? word.code.startsWith('S') : templateCommands[id].includes(word.code);
  }

  function readTemplateCommands(source, ids) {
    const words = templateWords(source);
    return Object.fromEntries(ids.map(id => [id, words.findLast(word => matchesTemplateCommand(word, id))?.code]));
  }

  function editTemplateCommand(source, id, command) {
    const words = templateWords(source);
    const matches = words.filter(word => matchesTemplateCommand(word, id));
    if (!command) {
      for (const {start, end} of matches.reverse()) source = source.slice(0, start) + source.slice(end);
      return source;
    }
    const last = matches.at(-1);
    if (last) return source.slice(0, last.start) + command + source.slice(last.end);
    const next = words.find(word => matchesTemplateCommand(word, 'end') ||
      (id === 'speed' && ['M3', 'M4'].includes(word.code)));
    if (!next) return source + (source && !source.endsWith('\n') ? '\n' : '') + command;
    const start = source.lastIndexOf('\n', next.start - 1) + 1;
    return source.slice(0, start) + command + '\n' + source.slice(start);
  }

  const primitives = {types, cutterPitches, threadPlan, turningCutPlan, axisThreadProgram, axisThreadFeeds, axisThreadMove, axisThreadTestNc, axisThreadMarker, axisThreadExportReason, touchOffset, shiftCoordinate, generate, millingSequence, insert, canRampContour, canStayDown, assemble, templateCommands, readTemplateCommands, editTemplateCommand};
  if (typeof module !== 'undefined') module.exports = primitives;
  else globalThis.DdcsPrimitives = primitives;
}());
