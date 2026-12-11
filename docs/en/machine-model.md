# Machine profiles and drive simulation

Open **Machine model**. On desktop it is a tab beside **Backlash**. On mobile it is an expandable panel. Try the example profile first. To configure another machine, select **New from example**, enter a name, edit the X, Y and Z sections, and select **Save profile**.

Select **Use machine model for playback** and **Apply to preview**. The panel compares model time with ideal programmed time. The existing views, timeline and CSV export use the estimated timing. Backlash can be enabled separately.

Profiles are saved in this browser. **Export JSON** downloads the selected saved profile. **Import JSON** adds a profile to this browser. The file contains the name, the schema version and the X, Y and Z drive parameters. The JSON file can be copied to another computer.

## Set up an axis

| Parameter | Meaning |
| --- | --- |
| Moving mass | Effective translated mass, including the load carried by this axis |
| Available motor torque | Estimated motor torque at the operating speed, in N·m |
| Screw lead | Axis travel per screw revolution, in mm |
| Motor rev per screw rev | Drive ratio including belts or gearing |
| Drive efficiency | Fraction of transmitted work available at the axis, entered as a percentage |
| Resisting load allowance | Force budget to reserve for loads such as gravity and friction, in N |
| Maximum axis speed and acceleration | Independent limits from the intended machine configuration |

The axis sections show the resulting acceleration limit after saving. The model estimates screw thrust as `2π × torque × ratio × efficiency ÷ lead`, with lead in meters and efficiency expressed as a fraction. It subtracts the load allowance before converting force to acceleration. [Lead screw engineering reference](https://www.sdp-si.com/D820/PDFS/Linear-Motion-Lead-Screws.pdf#page=24)

## Interpret the results

The simulator keeps the programmed XY/Z path and applies axis limits to each coordinated segment. It plans a triangular or trapezoidal speed profile with a stop at each segment boundary. Many short segments, including linearized arcs, can therefore produce longer estimates than a controller with lookahead and blending. This model does not resolve controller tracking error, motor torque curves, structural deflection, stock removal or collisions. Backlash remains an independent model of axis clearance. [LinuxCNC trajectory planning concepts](https://linuxcnc.org/docs/html/user/user-concepts.html)

## Physics engine research

Drive timing uses the project's Apache-2.0 JavaScript. The analytical model assumes three screw-driven Cartesian axes. Physics simulation uses an optional browser backend.

For a future rigid-body or collision layer, Rapier provides Apache-2.0 JavaScript/WebAssembly bindings. Bullet's core uses the zlib license, and its repository identifies separately licensed extras. The Ammo.js browser port also uses zlib. Before distributing an engine build, review the exact version, bundled dependencies and required notices. [Rapier documentation](https://www.rapier.rs/docs/) · [Bullet license](https://github.com/bulletphysics/bullet3/blob/master/LICENSE.txt) · [Ammo.js license details](https://github.com/kripken/ammo.js/blob/main/README.md)

[Documentation index](../README.md)

## Experimental physics simulation

In **Simulation**, select **Physics simulation (experimental)** and apply the saved profile to the preview. The drive plan supplies the reference. The physics engine advances three independent, guided dynamic bodies at a fixed timestep. A position and velocity controller applies force up to the profile's torque-derived and acceleration limits. The table path and CSV show the response, and the reported position error compares it with the reference at the same time. Playback holds the final command for one second so you can inspect the stop.

Enter the datasheet motor torque in N·m and use the experimentally observed acceleration or an appropriate lower limit. Holding torque is a stationary specification. The model uses a constant available torque and does not predict missed steps, electrical behavior, or torque drop at higher speed. The axis speed field is in mm/s.

The optional mode fetches the official Apache-2.0 Rapier browser module (version 0.21.0) from jsDelivr and checks its SHA-384 digest. It does not send any program or machine-profile data to the CDN. Drive timing and ordinary playback work without that download. [Rapier package](https://www.npmjs.com/package/@dimforge/rapier3d-compat/v/0.21.0)

The current controller in the simulation can overshoot during force- or acceleration-limited braking. Treat the response as experimental and use **Drive timing** for a straightforward estimate against configured axis limits. The physical response requires calibration against measured machine motion.

## Compare paths

The analytical preview is available while physics is calculating. In **View overlays**, show or hide **Programmed path**, **Calculated motion**, and **Physics motion** independently. Calculated motion follows the analytical drive plan with optional backlash. Physics motion shows the simulated response to the same plan. Both use the shared timeline. Physics runs in batches and adds its path as segments are calculated. The analytical timeline stays usable during that run or if the engine is unavailable. For long programs, display and CSV samples are stored at wider intervals while physics keeps its fixed simulation timestep.
