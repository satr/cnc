// SPDX-License-Identifier: Apache-2.0
(function () {
  'use strict';
  function project(point, view, yaw = 0, pitch = 0) {
    const [x, y, z] = point;
    if (view === 'front') return [x, z];
    if (view === 'top') return [x, y];
    if (view === 'right') return [y, z];
    if (view !== 'orbit') throw new Error('Unsupported viewport.');
    const depth = x * Math.sin(yaw) + y * Math.cos(yaw);
    return [x * Math.cos(yaw) - y * Math.sin(yaw), z * Math.cos(pitch) - depth * Math.sin(pitch)];
  }

  function indexAtTime(samples, time) {
    let low = 0;
    let high = samples.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (samples[middle].time <= time) low = middle;
      else high = middle - 1;
    }
    return low;
  }

  function atTime(samples, requestedTime) {
    const time = Math.max(0, Math.min(requestedTime, samples.at(-1).time));
    const low = indexAtTime(samples, time);
    const a = samples[low], b = samples[low + 1];
    if (!b || time === a.time) return a;
    const fraction = (time - a.time) / (b.time - a.time);
    const interpolate = (from, to) => from.map((value, i) => value + fraction * (to[i] - value));
    const angle = a.angle === undefined ? undefined : a.angle + fraction * (b.angle - a.angle);
    return {time, line: b.line, angle, command: interpolate(a.command, b.command), table: interpolate(a.table, b.table)};
  }

  function motionReadout(samples, field) {
    const rotary = samples[0].angle !== undefined;
    const coordinates = sample => rotary ? [...sample[field], sample.angle] : sample[field];
    const zero = rotary ? [0, 0, 0, 0] : [0, 0, 0];
    const end = samples.at(-1).time;
    const windowSeconds = 0.1;
    const withMagnitude = ([x, y, z, angle]) => {
      const reading = [x, y, z, Math.hypot(x, y, z)];
      if (rotary) reading.push(angle);
      return reading;
    };
    const peak = (previous, current) => current.map((value, i) => Math.max(previous[i], Math.abs(value)));
    const velocities = samples.map((sample, index) => {
      const next = samples[index + 1];
      if (!next || next.time <= sample.time) return zero;
      const target = coordinates(next);
      return coordinates(sample).map((value, axis) => (target[axis] - value) / (next.time - sample.time));
    });
    const delayedSamples = samples.map(({time}) => ({time: time + windowSeconds}));
    const velocityAt = time => velocities[indexAtTime(samples, time)];
    const accelerationAt = (time, velocity) => {
      const earlier = time < windowSeconds ? zero : velocities[indexAtTime(delayedSamples, time)];
      return velocity.map((value, axis) => (value - earlier[axis]) / windowSeconds);
    };
    const positionPeaks = [];
    let maxPosition = withMagnitude(zero);
    for (const sample of samples) {
      maxPosition = peak(maxPosition, withMagnitude(coordinates(sample)));
      positionPeaks.push(maxPosition);
    }
    const changeTimes = [...new Set(samples.flatMap(({time}) => [time, time + windowSeconds]))]
      .filter(time => time <= end).sort((a, b) => a - b);
    let maxVelocity = withMagnitude(zero);
    let maxAcceleration = withMagnitude(zero);
    const changes = changeTimes.map(time => {
      const velocity = velocityAt(time);
      const acceleration = accelerationAt(time, velocity);
      maxVelocity = peak(maxVelocity, withMagnitude(velocity));
      maxAcceleration = peak(maxAcceleration, withMagnitude(acceleration));
      return {time, velocity, acceleration, maxVelocity, maxAcceleration};
    });
    return time => {
      const point = atTime(samples, time);
      const position = withMagnitude(coordinates(point));
      const change = changes[indexAtTime(changes, point.time)];
      const index = indexAtTime(samples, point.time);
      const line = samples[index + 1]?.line ?? point.line;
      return {point, line, index, position, maxPosition: peak(positionPeaks[index], position),
        velocity: withMagnitude(change.velocity), maxVelocity: change.maxVelocity,
        acceleration: withMagnitude(change.acceleration), maxAcceleration: change.maxAcceleration};
    };
  }

  function gridBounds(low, high, requestedStep) {
    const span = Math.max(0.001, ...high.map((value, i) => Math.max(0, value) - Math.min(0, low[i])));
    const target = span / 12;
    const decade = 10 ** Math.floor(Math.log10(target));
    const automatic = [1, 2, 5, 10].find(factor => factor * decade >= target) * decade;
    const stride = Math.max(1, Math.ceil(span / 120 / requestedStep));
    const step = requestedStep > 0 && Number.isFinite(stride) ? requestedStep * stride : automatic;
    const first = low.map(value => Math.min(-1, Math.floor(value / step)));
    const last = high.map(value => Math.max(1, Math.ceil(value / step)));
    return {step, first, last};
  }

  function planeGrid(axis, {step, first, last}) {
    const [u, v] = [0, 1, 2].filter(index => index !== axis);
    const segments = [];
    for (const [fixed, varying] of [[u, v], [v, u]]) {
      for (let tick = first[fixed]; tick <= last[fixed]; tick++) {
        const start = [0, 0, 0], end = [0, 0, 0];
        start[fixed] = end[fixed] = tick * step;
        start[varying] = first[varying] * step;
        end[varying] = last[varying] * step;
        segments.push([start, end]);
      }
    }
    return segments;
  }

  const toolPresets = {'-Z':[0,0,0], '+Z':[180,0,0], '-X':[0,90,0], '+X':[0,-90,0],
    '-Y':[-90,0,0], '+Y':[90,0,0]};

  function rotate([x, y, z], angles) {
    const [a, b, c] = angles.map(degrees => (degrees % 360) * Math.PI / 180);
    [y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
    [x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)];
    return [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c), z];
  }

  function toolRim(tip, height, radius, direction = '-Z', angles = [0,0,0]) {
    const preset = toolPresets[direction];
    if (!preset || !angles.every(Number.isFinite)) throw new Error('Invalid tool orientation.');
    return Array.from({length: 16}, (_, index) => {
      const angle = index * Math.PI / 8;
      const base = [radius * Math.cos(angle), radius * Math.sin(angle), height];
      return rotate(rotate(base, preset), angles).map((value, i) => value + tip[i]);
    });
  }

  // Local frame: radial, transverse, axial. Distance runs from the face into the work.
  function threadHelix(plan, advance = 0, activeStart = 0, rotation = 0) {
    const {length, lead, starts, right, major, minor} = plan;
    const turns = length / lead;
    // At subpixel pitch show the envelope instead of aliasing or allocating unbounded paths.
    if (turns * starts > 320) return [];
    const count = Math.max(2, Math.ceil(turns * 40));
    const radius = (major + minor) / 4;
    return Array.from({length: starts}, (_, start) => Array.from({length: count + 1}, (_, i) => {
      const distance = length * i / count;
      const angle = (right ? 1 : -1) * 2 * Math.PI *
        ((advance - distance) / lead + (activeStart - start) / starts) + rotation;
      return [radius * Math.cos(angle), radius * Math.sin(angle), -distance];
    }));
  }

  const view = {threadHelix, project, atTime, indexAtTime, motionReadout, gridBounds, planeGrid, toolRim};
  if (typeof module !== 'undefined') module.exports = view;
  else globalThis.DdcsView = view;
}());
