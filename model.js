// SPDX-License-Identifier: Apache-2.0
(function () {
  'use strict';
  const axes = ['X', 'Y', 'Z'];
  const header = ['G21', 'G90', 'G54'];
  const coordinate = /^([XYZF])([+-]?(?:\d+(?:\.\d+)?|\.\d+))$/;

  const operations = {
    G21: 'Millimeters', G90: 'Absolute coordinates', G54: 'Work offset',
    G0: 'Rapid move', G1: 'Feed move', M30: 'End program'
  };

  function programLines(source) {
    return source.split(/\r?\n/).map((raw, index) => {
      const text = raw.replace(/\([^()]*\)/g, ' ').split(';', 1)[0]
        .trim().replace(/^N\d+(?=\s|[GM]|$)\s*/i, '').toUpperCase();
      const code = text.split(/\s+/, 1)[0];
      const description = Object.hasOwn(operations, code) ? operations[code] :
        text ? 'Unsupported block' : raw.trim() ? 'Comment' : '';
      return {text, line: index + 1, description};
    });
  }

  function parseProgram(source, start, rapid) {
    const lines = programLines(source)
      .filter(record => record.text.length > 0);
    if (header.some((word, index) => lines[index]?.text !== word) || lines.at(-1)?.text !== 'M30') {
      throw new Error('Expected G21, G90, G54 and final M30.');
    }
    let position = start.slice();
    let time = 0;
    return lines.slice(3, -1).map(({text, line}) => {
      const [code, ...words] = text.split(/\s+/);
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
        else end[axes.indexOf(match[1])] = Number(match[2]);
      }
      if (!['G0', 'G1'].includes(code) || (code === 'G1') !== seen.has('F') ||
          !axes.some(axis => seen.has(axis)) || !(feed > 0)) {
        throw new Error('Unsupported motion or feed at line ' + line + '.');
      }
      const duration = Math.hypot(...end.map((value, i) => value - position[i])) * 60 / feed;
      if (!Number.isFinite(duration) || !Number.isFinite(time + duration)) {
        throw new Error('Motion duration outside numeric range at line ' + line + '.');
      }
      const move = {start: position, end, duration, time, line};
      position = end;
      time += duration;
      return move;
    });
  }

  function simulate(source, {start, rapid, gap, preload, countInitialReversal = true}) {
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
    for (const move of moves) {
      const delta = move.end.map((value, i) => value - move.start[i]);
      const origin = table;
      const events = new Set([1]);
      for (let i = 0; i < axes.length; i++) {
        const sign = Math.sign(delta[i]);
        if (!sign) continue;
        if (directions[i] && sign !== directions[i]) reversals.push({line: move.line, axis: axes[i], time: move.time});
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
        samples.push({time: move.time + fraction * move.duration, line: move.line, command, table});
      }
    }
    return {samples, reversals, maximumError, endpointError: table.map((value, i) => value - samples.at(-1).command[i])};
  }

  if (typeof module !== 'undefined') module.exports = {simulate, programLines};
  else globalThis.DdcsModel = {simulate, programLines};
}());
