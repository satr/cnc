# G-code by operation

Start with the [quick reference](g-code.md). Controller dialects can assign different meanings to the same words. The playback notes describe this simulator.

<a id="linear-motion"></a>
## Linear moves, feed and dwell

**G0** moves to a target at the configured rapid rate. **G1** moves along a straight line at the programmed feed. In playback, X, Y and Z are absolute targets. Omitted axes stay at their current coordinates. Write an explicit positive `F` on each feed move in the program units per minute. Rapid moves use the simulator's rapid setting. **G4 P…** holds the position. Playback interprets `P` in milliseconds.

**G61** asks a controller to stop exactly at the end of each move. **G64** allows it to blend between moves. **G94** selects feed per minute, and **G95** selects feed per spindle revolution. These mode commands are reference entries. The simulator estimates its own timing.

<a id="arcs"></a>
## Arcs and planes

**G2** moves clockwise and **G3** counterclockwise in the active plane, viewed from the positive side of that plane's perpendicular axis. **G17** selects XY with center offsets `I/J`, **G18** selects XZ with `I/K`, and **G19** selects YZ with `J/K`. Each center offset is measured from the start of the arc to its center along X, Y or Z, respectively. The endpoint remains absolute in the simulator. The start and end must lie on the same circle, and each arc needs a positive `F`.

Playback can interpolate change along the perpendicular axis during an arc, creating a helix. The **Arc output** choice for primitives controls generated code. **Segments** emits short `G1` moves. **Native XY** emits `G2/G3` with center offsets in `G17`. Some controllers accept `R` to specify radius. The preview requires center offsets.

<a id="coordinates"></a>
## Units, coordinate modes and origins

**G20/G21** select inches or millimeters. **G90** treats axis words as positions measured from the current origin. **G91** treats them as distances from the current position. The preview reads the units from the first command and uses absolute targets. Split programs that switch units during execution before previewing them.

**G54–G59** select one of six stored work origins. **G53** requests machine coordinates for a move. **G52** applies a local coordinate shift. **G92** changes the coordinates assigned to the current position. **G10** writes stored settings, such as a work offset, depending on its parameters. The preview requires **G54** in the header and uses the supplied coordinates directly. It does not import offset tables from the controller.

**G7/G8** select diameter or radius input for supported lathes. **G15/G16** select Cartesian or polar programming on controllers that implement those codes. **G68/G69** apply or cancel coordinate rotation. Playback accepts standalone G8 for radius programming. The other modes here are reference entries.

<a id="spindle"></a>
## Spindle speed, start and stop

`S3000` requests 3000 revolutions per minute in fixed-speed mode. **M3** starts clockwise at the requested speed, **M4** starts counterclockwise, and **M5** stops rotation. The default templates place `S3000` on one line and `M3` on the next. The ending template places `M5` before `M30`. In playback these words do not turn a spindle or introduce a spin-up delay. The DDCS post vocabulary includes `S`, `M3` and `M5`. Generic annotations also recognize `M4`.

**G96** selects constant surface speed on supporting lathes. In this mode, `S` requests a surface speed and the controller varies RPM with the cutting diameter. **G97** selects fixed RPM again. **M19** requests a particular spindle orientation. Playback accepts standalone G97 for fixed speed. It does not simulate surface speed or orientation.

<a id="tools-and-auxiliaries"></a>
## Tools, offsets and auxiliary outputs

`T` selects a tool and **M6** requests a tool change. **G40** cancels cutter-radius compensation, **G41** offsets the tool to the left of the programmed path, and **G42** offsets it to the right, viewed in the direction of travel. `D` often selects the compensation entry. **G43** applies tool-length compensation, commonly using an `H` entry. **G49** cancels that compensation. Where a primitive offers **Tool position**, the generator puts the offset into the coordinates it writes.

**M7** turns on mist coolant, **M8** turns on flood coolant, and **M9** turns coolant off. In DDCS, **M10/M11** turn lubrication on and off. These words are reference entries. Playback neither performs tool changes nor switches controller outputs.

<a id="cycles-and-reference-moves"></a>
## Cycles, probing and reference moves

**G28/G30** refer to stored reference positions on supporting controllers. **G31** moves until the probe triggers or the move reaches its limit, depending on the controller. In DDCS, **G128** can home selected axes, and **M105/M106/M107/M108** request homing for X, Y, Z and A respectively.

**G32/G33** describe spindle-synchronized motion used for threading. **G76** is a multi-pass threading cycle on controllers that support it. **G73** uses short retracts for peck drilling, **G81** performs a basic drill cycle, **G82** adds a dwell, and **G83** performs deep-hole peck drilling. **G74/G84** run left-hand or right-hand tapping in DDCS. **M29** sets up rigid tapping when required by that controller. **G80** cancels a canned cycle on supporting controllers. In DDCS drilling cycles, **G98** returns to the initial level and **G99** returns to the R level.

Playback supports single-axis LinuxCNC G33 in the selected plane (for example `G33 Y… K…` in G17) with G8, G97 and a running spindle at a positive RPM. K is the positive lead in program units per revolution. See [threading assumptions](primitives.md#thread-turning). Other cycles and reference moves are not expanded. The simulator's Holes primitive writes explicit moves for drilling and helical cutting.

<a id="program-flow"></a>
## Program flow

`N` labels a block with a line number. `%` can delimit an NC file in some dialects. **M0** pauses a program and **M1** pauses if optional stops are enabled. **M2/M30** end a program on supporting controllers. Playback expects **M30** as the final command. **M47** repeats a program on some controllers. **M98** calls a subprogram and **M99** returns from it. Playback does not follow program repeats or subprogram calls.

[Quick reference](g-code.md) · [DDCS V4.1 manual](https://variometrum.hu/pdf/ddcs-v41-user-manual-english-v1-20230109.pdf) · [LinuxCNC G-code overview](https://linuxcnc.org/docs/html/gcode/overview.html)
