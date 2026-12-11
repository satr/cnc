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

This version uses the project's Apache-2.0 JavaScript and adds no third-party physics code. The analytical model keeps the static site small and makes the drive calculations reproducible. It assumes three screw-driven Cartesian axes.

For a future rigid-body or collision layer, Rapier provides Apache-2.0 JavaScript/WebAssembly bindings. Bullet's core uses the zlib license, and its repository identifies separately licensed extras. The Ammo.js browser port also uses zlib. Before distributing an engine build, review the exact version, bundled dependencies and required notices. [Rapier documentation](https://www.rapier.rs/docs/) · [Bullet license](https://github.com/bulletphysics/bullet3/blob/master/LICENSE.txt) · [Ammo.js license details](https://github.com/kripken/ammo.js/blob/main/README.md)

[Documentation index](../README.md)
