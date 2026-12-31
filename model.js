// SPDX-License-Identifier: Apache-2.0
(function () {
  'use strict';
  const axes = ['X', 'Y', 'Z'];
  const coordinate = /^([XYZFIJK])([+-]?(?:\d+(?:\.\d+)?|\.\d+))$/;

  const ddcsOperations = {
    G2: 'Clockwise arc', G3: 'Counterclockwise arc',
    G17: 'XY plane', G18: 'XZ plane', G19: 'YZ plane',
    G0: 'Rapid move', G1: 'Feed move', G4: 'Dwell', G21: 'Millimeters',
    G54: 'Work offset 1', G90: 'Absolute coordinates', M3: 'Start spindle clockwise',
    M5: 'Stop spindle', M30: 'End program'
  };
  const otherOperations = {
    G7: 'Diameter mode', G8: 'Radius mode',
    G10: 'Set programmable data', G15: 'Cartesian coordinates', G16: 'Polar coordinates',
    G20: 'Inches',
    G28: 'Return to reference point', G30: 'Return to secondary reference point',
    G31: 'Probe move', G32: 'Threading move', G33: 'Synchronized threading',
    G40: 'Cancel radius compensation', G41: 'Left radius compensation',
    G42: 'Right radius compensation', G43: 'Apply tool length offset', G49: 'Cancel tool length offset',
    G52: 'Local coordinate shift', G53: 'Machine coordinates', G55: 'Work offset 2',
    G56: 'Work offset 3', G57: 'Work offset 4', G58: 'Work offset 5', G59: 'Work offset 6',
    G61: 'Exact stop mode', G64: 'Continuous path mode', G68: 'Rotate coordinates',
    G69: 'Cancel coordinate rotation', G73: 'Peck drilling', G74: 'Left-hand tapping',
    G76: 'Threading cycle', G80: 'Cancel canned cycle', G81: 'Drilling cycle',
    G82: 'Drilling with dwell', G83: 'Deep-hole peck drilling', G84: 'Right-hand tapping',
    G91: 'Incremental coordinates', G92: 'Set current coordinates',
    G94: 'Feed per minute', G95: 'Feed per revolution', G96: 'Constant surface speed',
    G97: 'Fixed spindle speed', G98: 'Return to initial level (DDCS cycle)',
    G99: 'Return to R level (DDCS cycle)', G128: 'Home selected axes',
    M0: 'Program stop', M1: 'Optional stop', M2: 'End program', M4: 'Start spindle counterclockwise',
    M6: 'Change tool', M7: 'Mist coolant on', M8: 'Flood coolant on', M9: 'Coolant off',
    M10: 'Lubrication on', M11: 'Lubrication off', M19: 'Orient spindle', M29: 'Select rigid tapping',
    M47: 'Repeat program', M98: 'Call subprogram', M99: 'Return from subprogram',
    M105: 'Home X', M106: 'Home Y', M107: 'Home Z', M108: 'Home A'
  };
  const wordPattern = /([A-Z])([+-]?(?:\d+(?:\.\d*)?|\.\d+))|[^\s]+?/g;

  function supportsWord(address, code, ddcsOnly) {
    if (address === 'G' || address === 'M') {
      return Object.hasOwn(ddcsOperations, code) || (!ddcsOnly && Object.hasOwn(otherOperations, code));
    }
    const addresses = ddcsOnly ? 'NXYZFSPIJK' : 'NXYZFSPAIJKRUVWQHDT';
    return Boolean(address && addresses.includes(address));
  }

  function uncomment(raw) {
    let depth = 0;
    let text = '';
    for (const character of raw) {
      if (character === ';' && depth === 0) break;
      if (character === '(') {
        if (depth === 0) text += ' ';
        depth++;
      } else if (character === ')' && depth > 0) {
        depth--;
      } else if (depth === 0) {
        text += character;
      }
    }
    return {text: text.trim().toUpperCase(), unclosed: depth > 0};
  }

  function validateCommands(source, ddcsOnly = false) {
    for (const [index, raw] of source.split(/\r?\n/).entries()) {
      const {text, unclosed} = uncomment(raw);
      const location = ' at line ' + (index + 1) + '.';
      if (unclosed) throw new Error('Unclosed comment' + location);
      if (text === '%') continue;
      for (const [word, address, value] of text.matchAll(wordPattern)) {
        if (!supportsWord(address, address + Number(value), ddcsOnly)) throw new Error('Word ' + (address ? word : text) + ' is outside the selected command set' + location);
      }
    }
  }

  function programLines(source, ddcsOnly = false) {
    let constantSurfaceSpeed = false;
    return source.split(/\r?\n/).map((raw, index) => {
      const {text: block, unclosed} = uncomment(raw);
      const text = block.replace(/^N\d+(?=\s|[GM]|$)\s*/, '');
      const words = [...text.matchAll(wordPattern)];
      for (const [, address, value] of words) {
        if (address === 'G' && Number(value) === 96) constantSurfaceSpeed = true;
        if (address === 'G' && Number(value) === 97) constantSurfaceSpeed = false;
      }
      const descriptions = words.flatMap(([, address, value]) => {
        if (address === 'S') return [constantSurfaceSpeed ?
          'Set surface speed to ' + Number(value) : 'Set spindle speed to ' + Number(value) + ' rpm'];
        if (!['G', 'M', 'T'].includes(address)) return [];
        const code = address + Number(value);
        return [address === 'T' ? 'Select tool ' + Number(value) :
          ddcsOperations[code] || otherOperations[code] || 'Unknown ' + code];
      });
      const unsupported = unclosed || (text !== '%' && words.some(([, address, value]) =>
        !supportsWord(address, address + Number(value), ddcsOnly)));
      const description = descriptions.join(' · ') || (text === '%' ? 'Program delimiter' :
        text ? 'Parameters' : raw.trim() ? 'Comment' : '');
      return {text, line: index + 1, description, unsupported};
    });
  }

  function parseProgram(source, start, rapid) {
    const lines = programLines(source)
      .filter(record => record.text.length > 0);
    const scale = lines[0]?.text === 'G20' ? 25.4 : 1;
    const header = [scale === 1 ? 'G21' : 'G20', 'G90', 'G54'];
    if (header.some((word, index) => lines[index]?.text !== word) || lines.at(-1)?.text !== 'M30') {
      throw new Error('Expected G21 or G20, G90, G54 and final M30.');
    }
    let firstMotion = header.length;
    let endProgram = lines.length - 1;
    while (firstMotion < endProgram && header.includes(lines[firstMotion].text)) firstMotion++;
    while (endProgram > firstMotion && lines[endProgram - 1].text === 'M30') endProgram--;
    let position = start.slice();
    let time = 0;
    const planes = {G17: [0, 1, 2], G18: [2, 0, 1], G19: [1, 2, 0]};
    let plane;
    let rpm = 0;
    let running = false, radiusMode = false, fixedSpeed = false;
    return lines.slice(firstMotion, endProgram).flatMap(({text, line}) => {
      if (Object.hasOwn(planes, text)) {
        plane = planes[text];
        return [];
      }
      const [code, ...words] = text.split(/\s+/);
      if (/^S(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) {
        rpm = Number(text.slice(1));
        return [];
      }
      if (text === 'M5') { running = false; return []; }
      if (text === 'G8') { radiusMode = true; return []; }
      if (text === 'G97') { fixedSpeed = true; return []; }
      if ((code === 'M3' || code === 'M4') && words.length === 1 && /^S\d+(?:\.\d*)?$/.test(words[0])) {
        rpm = Number(words.pop().slice(1));
      }
      if ((code === 'M3' || code === 'M4') && !words.length && Number.isFinite(rpm) && rpm > 0) {
        running = true;
        return [];
      }
      if (code === 'G4' && words.length === 1 && /^P\d+(?:\.\d*)?$/.test(words[0])) {
        const duration = Number(words[0].slice(1)) / 1000;
        if (!Number.isFinite(time + duration)) throw new Error('Dwell outside numeric range at line ' + line + '.');
        const move = {start: position, end: position, duration, time, line, dwell: true};
        time += duration;
        return [move];
      }
      const arc = code === 'G2' || code === 'G3';
      const centerOffset = [0, 0, 0];
      const end = position.slice();
      const seen = new Set();
      let feed = rapid;
      const sync = code === 'G33';
      let lead;
      for (const word of words) {
        const match = coordinate.exec(word);
        if (!match || seen.has(match[1]) || !Number.isFinite(Number(match[2]))) {
          throw new Error('Invalid or repeated word at line ' + line + '.');
        }
        const distance = Number(match[2]) * scale;
        if (!Number.isFinite(distance)) throw new Error('Value outside numeric range at line ' + line + '.');
        seen.add(match[1]);
        if (match[1] === 'F') feed = distance;
        else if (sync && match[1] === 'K') lead = distance;
        else if ('IJK'.includes(match[1])) {
          if (!arc) throw new Error('Arc center word outside an arc at line ' + line + '.');
          centerOffset['IJK'.indexOf(match[1])] = distance;
        } else end[axes.indexOf(match[1])] = distance;
      }
      if (sync) {
        const axis = axes.findIndex(letter => seen.has(letter));
        if (!radiusMode || !fixedSpeed || !running || axis < 0 || seen.size !== 2 ||
            (plane ? plane[2] === axis : axis !== 2) ||
            !(lead > 0) || !(rpm > 0) || !Number.isFinite(lead * rpm) || position[axis] === end[axis]) {
          throw new Error('Expected G8, G97, running spindle and single-axis G33 in the selected plane with positive K at line ' + line + '.');
        }
        feed = lead * rpm;
      } else if ((code !== 'G0' && code !== 'G1' && !arc) || (code !== 'G0') !== seen.has('F') ||
          !axes.some(axis => seen.has(axis)) || !(feed > 0)) {
        throw new Error('Unsupported motion or feed at line ' + line + '.');
      }
      let points = [end];
      if (arc) {
        if (!plane || !plane.slice(0, 2).some(axis => seen.has('IJK'[axis])) || seen.has('IJK'[plane[2]])) {
          throw new Error('Expected G17/G18/G19 and incremental arc center words for that plane at line ' + line + '.');
        }
        const [u, v, w] = plane;
        const cx = position[u] + centerOffset[u], cy = position[v] + centerOffset[v];
        const radius = Math.hypot(centerOffset[u], centerOffset[v]);
        const endRadius = Math.hypot(end[u] - cx, end[v] - cy);
        if (!radius || Math.abs(radius - endRadius) > 0.00005) {
          throw new Error('Arc endpoints disagree with the center at line ' + line + '.');
        }
        const startAngle = Math.atan2(position[v] - cy, position[u] - cx);
        const endAngle = Math.atan2(end[v] - cy, end[u] - cx);
        const direction = code === 'G2' ? -1 : 1;
        const turn = 2 * Math.PI;
        const angle = ((direction * (endAngle - startAngle)) % turn + turn) % turn || turn;
        const count = Math.ceil(Math.max(angle / (Math.PI / 36), angle * Math.sqrt(radius / 0.08)));
        if (!Number.isFinite(count) || count > 10000) throw new Error('Arc is too large at line ' + line + '.');
        points = Array.from({length: count}, (_, i) => {
          if (i === count - 1) return end;
          const fraction = (i + 1) / count;
          const theta = startAngle + direction * angle * fraction;
          const point = [0, 0, 0];
          point[u] = cx + radius * Math.cos(theta);
          point[v] = cy + radius * Math.sin(theta);
          point[w] = position[w] + (end[w] - position[w]) * fraction;
          return point;
        });
      }
      return points.map(target => {
        const duration = Math.hypot(...target.map((value, i) => value - position[i])) * 60 / feed;
        if (!Number.isFinite(duration) || !Number.isFinite(time + duration)) {
          throw new Error('Motion duration outside numeric range at line ' + line + '.');
        }
        const move = {start: position, end: target, duration, time, line, sync};
        position = target;
        time += duration;
        return move;
      });
    });
  }

  function simulate(source, {start, rapid, gap, preload, countInitialReversal = true, motionPlanner, programAxes}) {
    if (![start, gap, preload].every(values => Array.isArray(values) && values.length === 3) ||
        !start.every(Number.isFinite) || !gap.every(value => Number.isFinite(value) && value >= 0) ||
        !preload.every(value => value === 1 || value === -1) ||
        !Number.isFinite(rapid) || rapid <= 0) {
      throw new Error('Set finite start coordinates, nonnegative gaps, approach directions and positive rapid feed.');
    }
    let moves;
    if (programAxes) {
      const {map, signs, turning} = programAxes;
      if (!Array.isArray(map) || map.length !== 3 || ![0, 1, 2].every(axis => map.includes(axis)) ||
          !Array.isArray(signs) || signs.length !== 3 || !signs.every(sign => sign === 1 || sign === -1)) {
        throw new Error('Choose a distinct controller axis and a direction for each CAM axis.');
      }
      const toPhysical = point => {
        const physical = [0, 0, 0];
        map.forEach((axis, index) => { physical[axis] = point[index] * signs[index]; });
        return physical;
      };
      const logicalStart = map.map((axis, index) => start[axis] * signs[index]);
      moves = parseProgram(source, logicalStart, rapid).map(move => {
        if (turning && move.end[1] !== logicalStart[1]) {
          throw new Error('CAM turning uses radial X and axial Z at line ' + move.line + '.');
        }
        return {...move, start: toPhysical(move.start), end: toPhysical(move.end)};
      });
    } else {
      moves = parseProgram(source, start, rapid);
    }
    const synchronized = moves.some(move => move.sync);
    const bias = gap.map((value, i) => preload[i] * value / 2);
    const directions = countInitialReversal ? preload.slice() : [0,0,0];
    let table = start.slice();
    const samples = [{time: 0, line: 0, command: start.slice(), table}];
    const reversals = [];
    let maximumError = 0;
    let elapsed = 0;
    for (const move of moves) {
      const delta = move.end.map((value, i) => value - move.start[i]);
      const origin = table;
      const timing = synchronized || move.dwell ? undefined : motionPlanner?.(move, delta);
      const events = new Set([1, ...(timing?.fractions ?? [])]);
      for (let i = 0; i < axes.length; i++) {
        const sign = Math.sign(delta[i]);
        if (!sign) continue;
        if (directions[i] && sign !== directions[i]) reversals.push({line: move.line, axis: axes[i], time: elapsed});
        directions[i] = sign;
        const contact = (origin[i] + sign * gap[i] / 2 - bias[i] - move.start[i]) / delta[i];
        if (contact > 0 && contact < 1) events.add(contact);
      }
      for (const fraction of [...events].sort((a, b) => a - b)) {
        const command = move.start.map((value, i) => value + fraction * delta[i]);
        table = command.map((value, i) => {
          const motor = value + bias[i];
          return Math.max(motor - gap[i] / 2, Math.min(motor + gap[i] / 2, origin[i]));
        });
        maximumError = Math.max(maximumError, Math.hypot(...table.map((value, i) => value - command[i])));
        const timestamp = elapsed + (timing ? timing.timeAt(fraction) : fraction * move.duration);
        samples.push({time: timestamp, line: move.line, command, table});
      }
      elapsed += timing?.duration ?? move.duration;
    }
    const lastMove = moves.at(-1);
    const nominalDuration = lastMove ? lastMove.time + lastMove.duration : 0;
    return {samples, reversals, maximumError, nominalDuration, synchronized, endpointError: table.map((value, i) => value - samples.at(-1).command[i])};
  }

  // Generated positions are absolute millimeters and unwrapped degrees. Timing is ideal.
  function simulateAxisThread(program, {start, rapid}) {
    if (start.length !== 3 || !start.every(Number.isFinite) || !Number.isFinite(rapid) || rapid <= 0) {
      throw new Error('Set finite start coordinates and a positive rapid feed.');
    }
    let position = start.slice(), angle = 0, time = 0;
    const samples = [{time, line: 0, command: position, table: position, angle}];
    for (const {targets, cut, line} of program.blocks) {
      const next = axes.map((axis, index) => targets[axis] ?? position[index]);
      const nextAngle = targets.A ?? angle;
      const rotarySeconds = Math.abs(nextAngle - angle) / (program.plan.rpm * 6);
      const linearSeconds = Math.hypot(...next.map((value, i) => value - position[i])) * 60 / rapid;
      const duration = cut ? rotarySeconds : Math.max(rotarySeconds, linearSeconds);
      if (!Number.isFinite(time + duration)) throw new Error('Simulation time is outside the numeric range.');
      if (duration > 0) {
        time += duration;
        samples.push({time, line, command: next, table: next, angle: nextAngle});
      }
      position = next;
      angle = nextAngle;
    }
    return {samples, reversals: [], maximumError: 0, endpointError: [0, 0, 0],
      nominalDuration: time, synchronized: true, rotary: program};
  }

  if (typeof module !== 'undefined') module.exports = {simulate, simulateAxisThread, programLines, validateCommands};
  else globalThis.DdcsModel = {simulate, simulateAxisThread, programLines, validateCommands};
}());
