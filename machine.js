// SPDX-License-Identifier: Apache-2.0
(function () {
  'use strict';

  const fields = [
    {id: 'mass', label: 'Moving mass (kg)', low: 0.01, high: 100000},
    {id: 'torque', label: 'Available motor torque (N·m)', low: 0.001, high: 10000},
    {id: 'lead', label: 'Screw lead (mm/rev)', low: 0.01, high: 1000},
    {id: 'ratio', label: 'Motor rev per screw rev', low: 0.01, high: 100},
    {id: 'efficiency', label: 'Drive efficiency (%)', low: 1, high: 100},
    {id: 'resistance', label: 'Resisting load allowance (N)', low: 0, high: 1e7},
    {id: 'speed', label: 'Maximum axis speed (mm/s)', low: 0.001, high: 10000},
    {id: 'acceleration', label: 'Maximum axis acceleration (mm/s²)', low: 0.001, high: 100000}
  ];
  const sampleProfile = {
    version: 1, name: 'Example screw-drive machine',
    axes: {
      X: {mass: 12, torque: 0.25, lead: 5, ratio: 1, efficiency: 85, resistance: 20, speed: 50, acceleration: 450},
      Y: {mass: 20, torque: 0.25, lead: 5, ratio: 1, efficiency: 85, resistance: 30, speed: 40, acceleration: 350},
      Z: {mass: 8, torque: 0.25, lead: 4, ratio: 1, efficiency: 85, resistance: 85, speed: 25, acceleration: 300}
    }
  };
  const names = ['X', 'Y', 'Z'];

  function validate(profile) {
    if (profile?.version !== 1 || typeof profile.name !== 'string' || !profile.name.trim() || profile.name.length > 80) {
      throw new Error('Expected a version 1 profile and a machine name of 1–80 characters.');
    }
    const axes = {};
    for (const name of names) {
      axes[name] = {};
      for (const {id, label, low, high} of fields) {
        const value = profile.axes?.[name]?.[id];
        if (!Number.isFinite(value) || value < low || value > high) {
          throw new Error(name + ' · ' + label + ' must be between ' + low + ' and ' + high + '.');
        }
        axes[name][id] = value;
      }
    }
    return {version: 1, name: profile.name.trim(), axes};
  }

  function axisLimits({mass, torque, lead, ratio, efficiency, resistance, speed, acceleration}) {
    const force = 2 * Math.PI * torque * ratio * efficiency / 100 / (lead / 1000);
    return {force, speed, acceleration: Math.min(acceleration, Math.max(0, force - resistance) / mass * 1000)};
  }

  function planner(profile) {
    const machine = validate(profile);
    const limits = names.map(name => axisLimits(machine.axes[name]));
    return (move, delta) => {
      const length = Math.hypot(...delta);
      if (length === 0 || move.duration === 0) return null;
      let speed = length / move.duration;
      let acceleration = Infinity;
      delta.forEach((value, i) => {
        if (!value) return;
        const component = Math.abs(value) / length;
        speed = Math.min(speed, limits[i].speed / component);
        acceleration = Math.min(acceleration, limits[i].acceleration / component);
      });
      if (!(acceleration > 0) || !(speed > 0)) {
        throw new Error('Machine drive cannot move against the configured load at line ' + move.line + '.');
      }
      const peak = Math.min(speed, Math.sqrt(length * acceleration));
      const rampTime = peak / acceleration;
      const rampDistance = peak * rampTime / 2;
      const cruiseDistance = Math.max(0, length - 2 * rampDistance);
      const duration = 2 * rampTime + cruiseDistance / peak;
      // Preserve exact phase boundaries and add samples for the curved position ramps.
      const fractions = [];
      for (let i = 1; i <= 8; i++) {
        const fraction = rampDistance / length * (i / 8) ** 2;
        if (fraction < 1) fractions.push(fraction, 1 - fraction);
      }
      function timeAt(fraction) {
        const distance = length * fraction;
        if (distance <= rampDistance) return Math.sqrt(2 * distance / acceleration);
        if (length - distance <= rampDistance) return duration - Math.sqrt(2 * (length - distance) / acceleration);
        return rampTime + (distance - rampDistance) / peak;
      }
      return {duration, fractions, timeAt};
    };
  }

  const machine = {fields, names, sampleProfile, validate, axisLimits, planner};
  if (typeof module !== 'undefined') module.exports = machine;
  else globalThis.CncMachine = machine;
}());
