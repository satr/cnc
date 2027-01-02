# NC primitives

## Generate a program

1. Open **Generate** and choose **Milling** or **Turning**. Choose **Metric** for millimeters or **Imperial** for inches.
2. Review the drawing. On a phone, **Edit** shows the dimensioned drawing above the inputs. Switch between **Top XY** and **Side XZ** for milling. Open **Preview & save** for simulation and export.
3. Choose **Simulate path** to load the complete program and start at time zero. Press **Play** to watch the movement. **Save As** in Generate exports the current operation with its templates by default.

### Milling

Choose a shape and its operation. **Top XY** shows the outline and tool-center path. **Side XZ** shows the heights. **Surface Z** is the stock top, **Clearance Z** is the rapid travel height, and **Total depth** is measured down from the surface. **Max depth per pass** limits each step or lap. Open **Feeds and heights** or **Toolpath options** to adjust the other parameters.

| Primitive | What to set |
| --- | --- |
| Rectangle | Lower-left corner, width and height |
| Circle | Center and radius |
| Arc | Center, radius, start angle and signed sweep |
| Line | Start and end coordinates |
| Holes | Single, row, circular or four-corner layout, with drill or helical motion |
| [Thread](#threading) | Internal or external, pitch, starts, hand, diameters and cutter dimensions |

### XY zero by edge touch

Use **XY zero · edge touch** when the controller reads zero for an axis at the position where the cutter edge touches a marked line. Set **Tool diameter** to the diameter used for that reference. Select where the **center** was at each touch, viewed from +Z. The cross shows the zero position and the orange dot shows the intersection of the marks.

| Center position when the axis reads zero | Shift added to the shape |
| --- | --- |
| Left of the vertical line | +X radius |
| Right of the vertical line | −X radius |
| Below the horizontal line | +Y radius |
| Above the horizontal line | −Y radius |
| On the line | Zero for that axis |

For example, with a 6 mm cutter, center left and below, the marks intersect at X3 Y3 in work coordinates. To center a hole on the marks, enter X0 Y0. A hole 10 mm to the right of that intersection uses X10 Y0 in the form and X13 Y3 in the generated program.

The selection belongs to the current shape until the page reloads. Changing the tool diameter updates the shift. If the work coordinates already include the radius correction, use **On the line** to avoid applying it twice. The generator translates the shape's absolute XY positions. It leaves the controller's work offsets, incremental arc centers and program templates alone. **Tool position** independently controls which side of a contour to cut.

### Outside turning

Select **Turning** for a straight reduction in outside diameter. Specify stock and final diameters, cut length and face Z. The program uses X as a radius and cuts toward negative Z. For example, a 24 mm blank turned to 20 mm with a 0.5 mm radial step takes four passes and ends its last cut at X10.

The example assumes an unobstructed approach. The first move goes to the stock radius plus radial clearance, followed by Z to the face plus the approach gap. Each pass feeds inward, along the length and back out before returning to the approach Z. The output assumes radius mode. It omits mode selection and tool nose compensation. The simulator's [axis mapping](machine-configurations.md) applies to playback only.

### Inside turning and facing

Select **Inside turning** to enlarge a prepared hole. Enter its current and finished diameters, the bore length, and the maximum radial depth per pass. The tool feeds outward at the entry, cuts along the hole, then moves inward before returning. **Inside return clearance** is the gap between the tool tip on return and the starting hole wall. The return tip radius equals the starting radius minus that gap. After the last pass, the inward move also includes half the increase in diameter. The preview labels both distances. Use a hole deep enough for the cut and runout. Check clearance for the entire boring bar.

Select **Facing** to remove a layer from the front of the workpiece. Enter stock diameter, material to remove, and depth per pass. Leave **Stop diameter** at zero to cut to the center, or enter a larger diameter to stop short. Each pass cuts inward from outside the stock. The tool pulls away from the face before moving back out.

Both operations write linear moves to the radial and longitudinal axes assigned by the selected turning configuration. With the default fixed headstock these are X and Y. Without a turning configuration the fallback is X and Z. The radial value is a radius. The generated moves assume a clear initial path to the approach plane. Complete programs use the existing start and end templates. Check radius mode, work zero, spindle setup and tool clearance before using the output. The preview shows the tool path and a schematic section.

### Threading

Choose **Milling → Thread** or **Turning → Thread**. Start with **Internal** for a prepared bore or **External** for a raised boss or bar. Set the largest and smallest diameters from the drawing, including any required allowances. They determine the radial depth, half their difference. Values on first launch illustrate the controls. They do not specify a fit class.

**Thread system** sets the size table independently of the display units. Choose **Metric**, **Imperial** or **Custom**. Choose a nominal size to load common pitches and the basic diameters. For example, M2 offers 0.4 and 0.25 mm. In the [Unified series](https://reuven.tools/reference/unified-thread-dimensions/), 1/8″ corresponds to #5, with UNC 40 or UNF 44 threads per inch. These are straight machine threads. Pipe threads and Whitworth profiles use different specifications.

Choose **Standard pitch → Custom** to enter a pitch in the current display units. For an inch thread you can also enter **Threads per inch**. Choose **Diameters → Custom** or type into either diameter field to retain your own dimensions. Suggestions under the fields use the selected size, side and pitch. With a custom nominal size, each estimate uses the opposite diameter and the included angle. Choosing **Standard** restores the 60° profile.

The calculation uses the [ISO 724 design diameters](https://standards.iteh.ai/catalog/standards/iso/e95db92c-4080-4105-9dd6-5d42b9923765/iso-724) for metric threads and the [Unified basic profile](https://amesweb.info/Screws/unified-thread-standard.aspx) for UNC and UNF. Custom angles use proportional estimates. Check actual limits, tool profile and allowances against the required fit before using a value. A cutter pitch preset selects tooling separately from the nominal thread size.

- **Pitch** is the axial spacing of adjacent crests. **Starts** counts independent helices. A three-start thread with a pitch of 0.5 mm advances 1.5 mm per revolution.
- **Included angle** defaults to 60°. Match it to the actual cutter or insert. Software cannot change the physical edge angle.
- **Infeed → Both** advances radially. Choosing either signed axial flank follows the selected wall, shifting the shallower passes and taking most of the cut on the opposite wall. Each approach ends on the same final profile. A full V edge can touch both sides. This operation does not register to an existing thread for repair.
- The axial section shows an ideal sharp V. Orange lines show intermediate cuts. Tip radius, crest truncation, thread tolerance, helix clearance and tool deflection require separate checks.

#### Thread milling

Enter the thread center, face and clearance under **Position and clearance**. Set **Cutting Ø** across the cutting tips, **Neck Ø** at the widest relieved section entering the work and **Usable reach** from the lowest cutting row to the limiting shoulder. Measure the actual tool. Never substitute shank diameter or overall length.

**M2 × 0.4** and **M3 × 0.5** select pitch only. The first selection clears the sample dimensions. The browser remembers measured dimensions for each selection locally. **Custom** accepts another pitch. A flute count does not establish the number of axial rows. For **Multi-row**, verify that axial spacing equals pitch and use one start. The lowest row follows the entire helix and upper rows retrace it. For multiple starts use a single-row tool.

The generator uses the XY plane with incremental I/J offsets. Clockwise G2 descends for right-hand threads and counterclockwise G3 descends for left-hand threads. Check helical interpolation support, absolute metric coordinates, incremental arc centers, spindle settings and tool-center feed per minute. The path enters radially at the face and exits radially at full depth. Allow relief at the end and check the whole tool envelope. A finish beyond the last full thread may be necessary. The simulator shows the tool center. Thread milling is a standalone operation with its own cutter.

#### Thread turning

Select **Generic controller** in the application. Output targets [LinuxCNC G33](https://linuxcnc.org/docs/stable/html/gcode/g-code.html#gcode:g33) with a spindle encoder, index and at-speed feedback. The DDCS post vocabulary does not enable this operation.

Select the lathe in **Simulate → Machine configuration** before generating a thread. The diagram, face coordinate, flank names, approach moves and G33 use the assigned slides and directions. The default fixed headstock uses X for radius and Y for travel (G17). The moving headstock uses Y for radius and Z for travel (G19). Without a lathe selection the fallback is X and Z (G18). Check the displayed directions before saving. Reopen this output as **Posted controller axes**.

Full programs use their own G20 or G21 absolute G54 setup, G8, fixed speed G97 and the entered RPM. Both hands follow the displayed axial travel direction. Right uses M3 and left uses M4. Verify spindle direction, tool orientation, chuck retention and the suitability of reverse rotation. A snippet includes the mode changes and spindle start. The full program also stops the spindle.

Verify a clear first axial move in front of the work, space for each radial move and room for synchronization before the face. Each additional start increases the approach by one pitch. Flank infeed adds axial clearance. Provide an unobstructed runout groove at the endpoint for radial withdrawal, including room for deceleration. Internal work requires a suitable boring bar and clearance inside the bore.

The upper drawing shows the ideal groove in purple on the workpiece. Straight cutting lines are successive tool passes. Each revolution advances the tool by one lead. For example, a single-start thread with 0.8 mm pitch over 5 mm has 6.25 turns. Repeated passes deepen the same groove. The lower drawing shows the profile and infeed.

**Simulate → View overlays → Ideal thread** shows the helix for an unmodified thread sent directly from Generate. During G33 the overlay follows axial travel and highlights the current start. It holds the last phase during rapid moves. Use **3D orbit** to inspect the opposite side. The overlay is schematic and does not model material removal or actual spindle feedback. Opened and edited programs lack the original geometry and show only the programmed motion.

Preview uses lead times RPM for axial speed. It omits index waits, acceleration and drive physics. Distinct starts can overlap in the axial projection. The preview cannot verify spindle synchronization, machine travel, tool clearance or thread fit.

#### Spindle as A axis (DDCS V4.1)

Select **DDCS V4.1 Fusion 360 post-processor**, a turning configuration with Y travel, and **Thread drive → Spindle as A axis**. The assigned radial axis and cut directions come from the machine configuration. This mode uses metric linear dimensions, absolute Y positions and unwrapped A positions in degrees. Select **Both** infeed so that repeated passes use the same starting Y/A pair. For a different configuration, regenerate the preview to use its assignments.

Each cutting pass uses one coordinated G1 block. Angular travel is 360 degrees times the signed Y travel divided by lead. A right-hand thread uses increasing A for increasing Y in the preview convention. The left-hand thread reverses that relationship. Lead equals pitch times starts. For example, 6 mm of travel at 1.5 mm per revolution spans four revolutions. The preview includes any entry gap in the synchronized travel. Starts are spaced evenly in angle. The tool retracts radially before returning to the next start position and angle.

**Nominal spindle RPM** sets the threading feed to 360 times RPM for this DDCS Y/A mode. The estimated axial speed is RPM times lead. For example, 10 revolutions at about 166.7 rpm take 3.6 seconds at constant speed. Playback uses each block's feed and presents estimates without acceleration or DDCS speed limits. The NC preview shows the same feed words as the export. CSV includes the commanded A angle.

**DDCS positioning and return feeds**, below **Position and clearance**, is optional. Simulation and NC export both start with radial approach at 30 mm/min, retract and Y positioning at 60 mm/min, and A positioning and coordinated Y/A return at a nominal 1 rpm. Open the section to review or change these speeds for the setup. Existing custom values are retained. **Restore default feeds** resets them to the application defaults. The first positioning sequence clears the radial axis, then moves Y and A separately because the machine can start at arbitrary coordinates. Each cut and return has its own explicit F. Return timing uses the nominal angular-rate approximation. Known unchanged targets are omitted at output precision and a single-axis move uses that axis's feed.

Select **Save NC…** for an unloaded test. Confirm DDCS is using program feed (**Speed Selection → G-code**, #101 = 0) and check work zero, travel and clearances for the whole path. Refer to [the DDCS V4.1 manual](https://variometrum.hu/pdf/ddcs-v41-user-manual-english-v1-20230109.pdf). Configured CNC Studio machine profiles can flag excessive linear speed. Check the requested F against Maximum speed (#113) and the nominal spindle speed in degrees per minute against A axis protection speed (#117). Z axis dropping protection speed (#119) applies to downward Z moves. DDCS limits and acceleration settings remain the operator's responsibility.

An unloaded DDCS test measured about 166.7 rpm at F60000 on a coordinated Y/A pass. Its complete 10 revolutions took about five seconds including acceleration and deceleration. This supports the nominal angular-rate approximation for the tested threading path. Other mixed-axis feed conventions and cutting under load remain unverified.

### Milling options

For **Arc**, select **native XY** to generate G2/G3 with incremental I/J center offsets in either command set. Select **segments** for G1 moves. Positive sweeps are counterclockwise and negative sweeps are clockwise when viewed from +Z. A native arc with a sweep smaller than 360° needs distinct XY endpoints at the output precision of the selected unit.

For **Circle**, **native XY** generates two semicircles per ring for planar perimeter and pocket passes. Facing passes and continuous depth ramps use G1.

Rectangle and circle support **Perimeter**, **Pocket** and **Facing**. In **Facing**, set pass angle, along-pass overrun and across-pass overrun. **Zigzag** alternates directions. **Climb** and **Conventional** use one-way passes with returns at clearance height. Select the spindle rotation as seen from +Z to set the feed direction.

For a perimeter one cutter diameter wide, turn off **Retract between passes** to descend along the contour. A helical hole requires a diameter larger than the cutter and no larger than twice the cutter diameter. Each hole finishes before the next starts.

**Climb** and **Conventional** are also available for pockets and wider perimeters. The contours run from outside toward the center, with the remaining material assumed to be on the center side. The first full-width cut can engage both sides of the tool.

For **Line**, choose **Wide cut** to sweep a band centered on the line. Set its cut width, tool diameter and stepover, then choose **Zigzag**, **Climb** or **Conventional**. The cut width must be greater than the tool diameter.

For a rectangular or circular pocket, turn off **Retract between passes** to link contours at cut feed and ramp into the next layer without lifting to Clearance Z. Linked circular pockets use G1 segments.

For a rectangular or circular perimeter or an arc, set **Tool diameter** and **Tool position**. **Outside** is the default and places the cut outside the nominal contour. **In middle** centers the cut on it. **Inside** places the cut inside it. A single track offsets the tool center by half its diameter. For wider perimeters, the selected side applies to the whole cut band. Leave **Perimeter cut width** blank for one tool diameter. The drawn outline shows the nominal contour and the cut line shows tool-center motion. Inside corners of rectangles retain the cutter's corner radius.

## Program options

**As program** combines the start template, operation and end template. **Simulate path** checks playback with the current settings before replacing the editor contents. Use **Undo** in the **G-code editor** to restore the previous text. Clear **As program** to insert a snippet at the editor cursor or save it separately.

**Save As** checks the selected command set and exports the text directly. **Program options** also contains **File name** and **Save** for reusing a writable file. The default extension is `.nc`.

Choose **Program templates** from the process menu to edit the start and end for the selected command set and unit system. Metric and inch templates are saved separately. Check the header, feeds and coordinates before use. The built-in example requests clockwise spindle rotation at 3000 rpm and stops the spindle at program end. With a template selected, **As program** combines the start and end without a shape.

In **Program start** and **Program end**, the command descriptions scroll with the template text. Drag the divider or use its arrow keys to resize the panes. **Common commands**, above the editor, shows the last active occurrence of each setting. Editing an option updates the last occurrence, and clearing its checkbox removes all occurrences of that setting from the template. Comments remain in the text.

[Documentation index](../README.md)

## Combine milling operations

Open **Milling sequence** below the drawing. Choose **Add current shape** for each step. The first step defines the cutter diameter, surface Z, clearance Z and XY reference. **Use first step setup** copies those values to the current form while keeping its geometry. All steps must use the same physical cutter and setup.

Use **Edit**, change the fields and choose **Update step** to replace a saved step. **Up** and **Down** set the order. The drawing shows the current shape. **Simulate all** loads the saved steps together and **Save all as…** exports them with one pair of program templates. Each step retracts to clearance before the next step. The list lives in memory until reload.
