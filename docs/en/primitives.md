# NC primitives

## Generate a program

1. Open **Generate** and choose **Milling** or **Turning**. Enter dimensions in millimeters.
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

### Milling options

For **Arc**, select **native XY** to generate G2/G3 with incremental I/J center offsets in either command set. Select **segments** for G1 moves. Positive sweeps are counterclockwise and negative sweeps are clockwise when viewed from +Z. A native arc with a sweep smaller than 360° needs distinct XY endpoints at the output precision of five decimal places.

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

Choose **Program templates** from the process menu to edit the start and end for the selected command set. The built-in example requests clockwise spindle rotation at 3000 rpm and stops the spindle at program end. With a template selected, **As program** combines the start and end without a shape.

In **Program start** and **Program end**, the command descriptions scroll with the template text. Drag the divider or use its arrow keys to resize the panes. **Common commands**, above the editor, shows the last active occurrence of each setting. Editing an option updates the last occurrence, and clearing its checkbox removes all occurrences of that setting from the template. Comments remain in the text.

[Documentation index](../README.md)

## Combine milling operations

Open **Milling sequence** below the drawing. Choose **Add current shape** for each step. The first step defines the cutter diameter, surface Z, clearance Z and XY reference. **Use first step setup** copies those values to the current form while keeping its geometry. All steps must use the same physical cutter and setup.

Use **Edit**, change the fields and choose **Update step** to replace a saved step. **Up** and **Down** set the order. The drawing shows the current shape. **Simulate all** loads the saved steps together and **Save all as…** exports them with one pair of program templates. Each step retracts to clearance before the next step. The list lives in memory until reload.
