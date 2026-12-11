// SPDX-License-Identifier: Apache-2.0
(function () {
  'use strict';
  const rapierURL = 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs';
  const integrity = 'sha384-oPyJtSnZbl4qLdnQQ+3vWOQFLDFyMOcSgLr1xxtO2B2JUahMwj6wRA6I7pbueGxx';
  let engine;

  async function loadEngine() {
    if (!engine) {
      engine = (async () => {
        const response = await fetch(rapierURL, {integrity, referrerPolicy: 'no-referrer'});
        if (!response.ok) throw new Error('Physics engine download failed.');
        const url = URL.createObjectURL(new Blob([await response.text()], {type: 'text/javascript'}));
        try {
          const {default: rapier} = await import(url);
          await rapier.init();
          return rapier;
        } finally {
          URL.revokeObjectURL(url);
        }
      })().catch(error => {
        engine = undefined;
        throw new Error('Could not load and verify the physics engine. ' + error.message);
      });
    }
    return engine;
  }

  async function simulate(rapier, samples, profile, limits, atTime, gap, preload, options = {}) {
    const dt = options.dt ?? 1 / 480;
    const duration = samples.at(-1).time;
    if (duration === 0) return samples;
    const steps = Math.ceil((duration + 1) / dt);
    if (!Number.isSafeInteger(steps)) throw new Error('Physics simulation duration exceeds numeric range.');
    const sampleEvery = Math.max(8, Math.ceil(steps / 75000));
    const angularFrequency = 2 * Math.PI * 6;
    const start = samples[0].command;
    const bias = gap.map((value, i) => value * preload[i] / 2);
    const axes = ['x', 'y', 'z'];
    const world = new rapier.World({x: 0, y: 0, z: 0});
    try {
      world.timestep = dt;
      const bodies = axes.map((axis, i) => {
        const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic()
          .setAdditionalMass(profile.axes[axis.toUpperCase()].mass).setCanSleep(false));
        body.setEnabledTranslations(i === 0, i === 1, i === 2, true);
        body.setEnabledRotations(false, false, false, true);
        return body;
      });
      const output = [{time: 0, line: 0, command: start.slice(), table: start.slice()}];
      let table = start.slice();
      let peakError = 0;
      let previous = samples[0];
      for (let step = 1; step <= steps; step++) {
        const time = step * dt;
        const reference = atTime(samples, time);
        for (const [i, body] of bodies.entries()) {
          const axis = axes[i];
          const target = (previous.command[i] - start[i]) / 1000;
          const targetSpeed = (reference.command[i] - previous.command[i]) / (1000 * dt);
          const velocity = body.linvel()[axis];
          const error = target - body.translation()[axis];
          const request = angularFrequency ** 2 * error + 2 * angularFrequency * (targetSpeed - velocity);
          const limit = limits[i];
          const maxAccel = limit.acceleration / 1000;
          const maxSpeed = limit.speed / 1000;
          const acceleration = Math.max(-maxAccel, Math.min(maxAccel, request,
            (maxSpeed - velocity) / dt));
          const bounded = Math.min(maxAccel, Math.max(acceleration, (-maxSpeed - velocity) / dt));
          const force = profile.axes[axis.toUpperCase()].mass * bounded;
          body.resetForces(true);
          body.addForce({x: 0, y: 0, z: 0, [axis]: force}, true);
        }
        world.step();
        const carriage = bodies.map((body, i) => start[i] + body.translation()[axes[i]] * 1000);
        table = carriage.map((value, i) => {
          const motor = value + bias[i];
          return Math.max(motor - gap[i] / 2, Math.min(motor + gap[i] / 2, table[i]));
        });
        peakError = Math.max(peakError, Math.hypot(
          table[0] - reference.command[0], table[1] - reference.command[1], table[2] - reference.command[2]));
        if (step % sampleEvery === 0 || step === steps) {
          output.push({time, line: reference.line, command: reference.command, table});
        }
        previous = reference;
        if (step % 480 === 0 && step < steps) {
          if (options.cancelled?.()) return null;
          options.onProgress?.(output, step / steps, peakError);
          await new Promise(resolve => setTimeout(resolve, 0));
          if (options.cancelled?.()) return null;
        }
      }
      options.onProgress?.(output, 1, peakError);
      return output;
    } finally {
      world.free();
    }
  }

  const physics = {loadEngine, simulate};
  if (typeof module !== 'undefined') module.exports = physics;
  else globalThis.CncPhysics = physics;
}());
