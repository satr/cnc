// SPDX-License-Identifier: Apache-2.0
(function () {
  'use strict';
  const axes = ['X', 'Y', 'Z'];
  const header = ['G21', 'G90', 'G54'];
  const coordinate = /^([XYZFIJ])([+-]?(?:\d+(?:\.\d+)?|\.\d+))$/;

  const ddcsOperations = {
    G0: 'Rapid move', G1: 'Feed move', G4: 'Dwell', G21: 'Millimeters',
    G54: 'Work offset 1', G90: 'Absolute coordinates', M3: 'Start spindle clockwise',
    M5: 'Stop spindle', M30: 'End program'
  };
  const otherOperations = {
    G2: 'Clockwise arc', G3: 'Counterclockwise arc', G7: 'Diameter mode', G8: 'Radius mode',
    G10: 'Set programmable data', G15: 'Cartesian coordinates', G16: 'Polar coordinates',
    G17: 'XY plane', G18: 'XZ plane', G19: 'YZ plane', G20: 'Inches',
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
    const addresses = ddcsOnly ? 'NXYZFSP' : 'NXYZFSPAIJKRUVWQHDT';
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
    return source.split(/\r?\n/).map((raw, index) => {
      const {text: block, unclosed} = uncomment(raw);
      const text = block.replace(/^N\d+(?=\s|[GM]|$)\s*/, '');
      const words = [...text.matchAll(wordPattern)];
      const descriptions = words.flatMap(([, address, value]) => {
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
    if (header.some((word, index) => lines[index]?.text !== word) || lines.at(-1)?.text !== 'M30') {
      throw new Error('Expected G21, G90, G54 and final M30.');
    }
    let firstMotion = header.length;
    let endProgram = lines.length - 1;
    while (firstMotion < endProgram && header.includes(lines[firstMotion].text)) firstMotion++;
    while (endProgram > firstMotion && lines[endProgram - 1].text === 'M30') endProgram--;
    let position = start.slice();
    let time = 0;
    let xyPlane = false;
    return lines.slice(firstMotion, endProgram).flatMap(({text, line}) => {
      if (text === 'G17') {
        xyPlane = true;
        return [];
      }
      const [code, ...words] = text.split(/\s+/);
      const arc = code === 'G2' || code === 'G3';
      const centerOffset = [0, 0];
      const end = position.slice();
      const seen = new Set();
      let feed = rapid;
      for (const word of words) {
        const match = coordinate.exec(word);
        if (!match || seen.has(match[1]) || !Number.isFinite(Number(match[2]))) {
          throw new Error('Invalid or repeated word at line ' + line + '.');
        }
        seen.add(match[1]);
        if (match[1] === 'F') feed = Number(match[2]);
        else if ('IJ'.includes(match[1])) {
          if (!arc) throw new Error('Arc center word outside an arc at line ' + line + '.');
          centerOffset['IJ'.indexOf(match[1])] = Number(match[2]);
        } else end[axes.indexOf(match[1])] = Number(match[2]);
      }
      if ((code !== 'G0' && code !== 'G1' && !arc) || (code !== 'G0') !== seen.has('F') ||
          !axes.some(axis => seen.has(axis)) || !(feed > 0)) {
        throw new Error('Unsupported motion or feed at line ' + line + '.');
      }
      let points = [end];
      if (arc) {
        if (!xyPlane || !(seen.has('I') || seen.has('J'))) {
          throw new Error('Expected G17 and incremental I/J arc center at line ' + line + '.');
        }
        const [cx, cy] = centerOffset.map((offset, axis) => position[axis] + offset);
        const radius = Math.hypot(...centerOffset);
        const endRadius = Math.hypot(end[0] - cx, end[1] - cy);
        if (!radius || Math.abs(radius - endRadius) > 0.00005) {
          throw new Error('Arc endpoints disagree with the center at line ' + line + '.');
        }
        const startAngle = Math.atan2(position[1] - cy, position[0] - cx);
        const endAngle = Math.atan2(end[1] - cy, end[0] - cx);
        const direction = code === 'G2' ? -1 : 1;
        const turn = 2 * Math.PI;
        const angle = ((direction * (endAngle - startAngle)) % turn + turn) % turn || turn;
        const count = Math.ceil(Math.max(angle / (Math.PI / 36), angle * Math.sqrt(radius / 0.08)));
        if (!Number.isFinite(count) || count > 10000) throw new Error('Arc is too large at line ' + line + '.');
        points = Array.from({length: count}, (_, i) => {
          if (i === count - 1) return end;
          const fraction = (i + 1) / count;
          const theta = startAngle + direction * angle * fraction;
          return [cx + radius * Math.cos(theta), cy + radius * Math.sin(theta), position[2] + (end[2] - position[2]) * fraction];
        });
      }
      return points.map(target => {
        const duration = Math.hypot(...target.map((value, i) => value - position[i])) * 60 / feed;
        if (!Number.isFinite(duration) || !Number.isFinite(time + duration)) {
          throw new Error('Motion duration outside numeric range at line ' + line + '.');
        }
        const move = {start: position, end: target, duration, time, line};
        position = target;
        time += duration;
        return move;
      });
    });
  }

  function simulate(source, {start, rapid, gap, preload, countInitialReversal = true, motionPlanner}) {
    if (![start, gap, preload].every(values => Array.isArray(values) && values.length === 3) ||
        !start.every(Number.isFinite) || !gap.every(value => Number.isFinite(value) && value >= 0) ||
        !preload.every(value => value === 1 || value === -1) ||
        !Number.isFinite(rapid) || rapid <= 0) {
      throw new Error('Set finite start coordinates, nonnegative gaps, approach directions and positive rapid feed.');
    }
    const moves = parseProgram(source, start, rapid);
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
      const timing = motionPlanner?.(move, delta);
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
    return {samples, reversals, maximumError, nominalDuration, endpointError: table.map((value, i) => value - samples.at(-1).command[i])};
  }

  if (typeof module !== 'undefined') module.exports = {simulate, programLines, validateCommands};
  else globalThis.DdcsModel = {simulate, programLines, validateCommands};
}());
