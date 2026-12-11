# Proposed machine configurations

The CNC simulator currently previews Cartesian controller coordinates. This proposal adds machine layouts for interpreting and drawing milling and turning. Each layout can reuse the same saved physical drive profile.

| Configuration | Program coordinates | Default DDCS axis mapping |
| --- | --- | --- |
| Cartesian milling | Tool-relative X, Y and Z | X → X, Y → Y, Z → Z |
| Horizontal lathe | Radial X and axial Z | X → X, Z → Y |
| Vertical turning on a milling column | Radial X and axial Z | X → X, Z → Z |

## Separate drive settings from machine layout

- A **drive profile** describes each physical controller axis. Mass, torque, screw travel and motion limits remain in the existing profile.
- A **machine layout** describes the machining mode, orientation of the spindle, which assembly each axis moves, and the mapping and sign for each coordinate. A machine can have more than one layout.
- An **NC file** that has already been posted uses controller coordinates. Apply the inverse mapping only when showing a tool-relative view. CAM-coordinate data, if supported in future, uses the forward mapping.

Turning uses radial X in millimeters. The displayed diameter is twice the radius. The axis assignments above identify letters. Signs remain explicitly configurable. They are determined by the direction of the tool relative to the workpiece.

## Show which part moves

The geometric view can show tool and workpiece separately. The tool-relative trajectory comes from subtracting workpiece movement from tool movement. With a fixed horizontal headstock the tool performs the axial motion. With a workpiece mounted on a moving milling head, the headstock performs the axial motion and the tool uses the radial slide. The same tool-relative cut can therefore require opposite physical motion depending on which side moves.

## Suggested first version

Add a **Machine configuration** selector next to the drive profile. Show mapped axis letters, signs and the moving assembly before applying a layout. Provide a **Controller axes** view and a **Tool relative to workpiece** view. Use a simple spindle and tool silhouette for turning and keep the existing XYZ views for milling. Turning previews remain useful with linearized arcs.

Verify the transforms with signed radial and axial moves and a known contour in both turning layouts. Check that the mapped controller path and tool-relative path agree and that the moving-head view reverses the relative direction correctly. Collision geometry and stock removal can be considered separately.

[Documentation index](../README.md)
