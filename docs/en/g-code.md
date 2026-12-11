# G-code and limits

The **Command set** controls which words are accepted when saving or inserting NC. **Generic controller** recognizes a wider catalog. **DDCS V4.1 Fusion 360 post-processor** uses the vocabulary of that post. Playback supports the subset below.

| Word | Playback behavior |
| --- | --- |
| `G21` | Select millimeters |
| `G90` | Select absolute coordinates |
| `G54` | Select the work coordinate system |
| `G0` | Move at the configured rapid rate |
| `G1` | Move in a straight line with an explicit positive `F` feed |
| `G17` | Select the XY plane for arcs |
| `G2`, `G3` | Clockwise or counterclockwise XY arc with incremental `I`/`J` center offsets and explicit `F` |
| `M30` | End the program |

Start the program with `G21`, `G90` and `G54` in that order. Use a decimal point in NC words. The preview ignores parenthesized comments and text after a semicolon. Primitive generation uses segmented arcs for the DDCS profile.

The preview does not execute spindle or coolant commands, canned cycles, probing, homing, machine-coordinate moves or arc radius format. It models tool motion only. Review physical limits, stock, fixtures, and tool clearance separately before running a program on any controller.

[Documentation index](../README.md)
