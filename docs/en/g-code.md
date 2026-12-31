# G-code quick reference

The editor describes the words below. **Generic controller** recognizes the wider catalog. **DDCS V4.1 Fusion 360 post-processor** checks against the vocabulary of that post. Recognition, controller support, and playback support are separate.

Start a previewable program with `G21` (mm) or `G20` (inches), followed by `G90` and `G54` on separate lines in that order. End with `M30`. Write NC decimals with a point. Use parentheses for inline comments or a semicolon for a comment through the end of the line.

| Words | What they do | Details |
| --- | --- | --- |
| `G0`, `G1`, `F` | Rapid positioning, straight feed movement, and feed rate | [Linear motion](g-code-details.md#linear-motion) |
| `G4`, `P` | Pause for a programmed time | [Linear motion](g-code-details.md#linear-motion) |
| `G61`, `G64`, `G94`, `G95` | Exact stop, continuous motion, feed per minute, or feed per revolution | [Linear motion](g-code-details.md#linear-motion) |
| `G2`, `G3`, `I`, `J`, `K`, `R` | Cut clockwise or counterclockwise arcs. Center offsets or a radius describe the curve | [Arcs](g-code-details.md#arcs) |
| `G17`, `G18`, `G19` | Select the XY, XZ, or YZ arc plane | [Arcs](g-code-details.md#arcs) |
| `G20`, `G21`, `G90`, `G91` | Select inches or millimeters, and absolute targets or incremental moves | [Coordinates](g-code-details.md#coordinates) |
| `G53`, `G54`–`G59`, `G52`, `G92` | Use machine coordinates, select a stored work origin, or shift the coordinate system | [Coordinates](g-code-details.md#coordinates) |
| `G7`, `G8`, `G10`, `G15`, `G16`, `G68`, `G69` | Change diameter/radius or Cartesian/polar input, change stored data, or apply/cancel rotation | [Coordinates](g-code-details.md#coordinates) |
| `S`, `M3`, `M4`, `M5` | Set spindle speed, start it clockwise or counterclockwise, or stop it | [Spindle](g-code-details.md#spindle) |
| `G96`, `G97`, `M19` | Select constant surface speed, select fixed RPM, or orient the spindle | [Spindle](g-code-details.md#spindle) |
| `T`, `M6`, `G40`–`G43`, `G49`, `D`, `H` | Select/change tools or manage cutter and tool length offsets | [Tools and auxiliaries](g-code-details.md#tools-and-auxiliaries) |
| `M7`–`M11` | Switch coolant or lubrication outputs | [Tools and auxiliaries](g-code-details.md#tools-and-auxiliaries) |
| `G28`, `G30`, `G31`, `G128`, `M105`–`M108` | Go to reference positions, probe, or home axes | [Cycles and reference moves](g-code-details.md#cycles-and-reference-moves) |
| `G32`, `G33`, `G73`, `G74`, `G76`, `G80`–`G84`, `G98`, `G99`, `M29` | Thread, drill or tap, cancel a cycle, or choose its return level | [Cycles and reference moves](g-code-details.md#cycles-and-reference-moves) |
| `N`, `%`, `M0`, `M1`, `M2`, `M30`, `M47`, `M98`, `M99` | Number or delimit blocks, stop or end execution, repeat a program, or call and return from a subprogram | [Program flow](g-code-details.md#program-flow) |

The DDCS profile also offers a [Y/A thread preview and unloaded-test export](primitives.md#spindle-as-a-axis-ddcs-v41).

Playback supports rapid and feed moves, center-offset arcs, dwell and [axial G33 threading](primitives.md#thread-turning). It reads spindle setup and stop commands for context. It models no spindle or auxiliary output. Other commands in the table are reference entries unless the linked section explicitly describes playback support.

[Documentation index](../README.md)
