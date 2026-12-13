# NC primitives

Select a command set and open **NC primitives**. Choose an operation, set its geometry, Z levels and feeds, and inspect the top and side drawings. **Surface Z** is the stock top, **Clearance Z** is the height for rapid travel, and **Total depth** is measured down from the surface. The **Maximum depth per pass** limits each step or lap.

| Primitive | What to set |
| --- | --- |
| Rectangle | Lower-left corner, width and height |
| Circle | Center and radius |
| Arc | Center, radius, start angle and signed sweep |
| Line | Start and end coordinates |
| Holes | Single, row, circular or four-corner layout, with drill or helical motion |

For **Arc**, select **native XY** to generate G2/G3 with incremental I/J center offsets in either command set. Select **segments** for G1 moves. Positive sweeps are counterclockwise and negative sweeps are clockwise when viewed from +Z.

For **Circle**, **native XY** generates two semicircles per ring for planar perimeter and pocket passes. Facing passes and continuous depth ramps use G1.

Rectangle and circle support **Perimeter**, **Pocket** and **Facing**. In **Facing**, set pass angle, along-pass overrun and across-pass overrun. **Zigzag** alternates directions. **Climb** and **Conventional** use one-way passes with returns at clearance height. Select the spindle rotation as seen from +Z to set the feed direction.

For a perimeter one cutter diameter wide, turn off **Retract between passes** to descend along the contour. A helical hole requires a diameter larger than the cutter and no larger than twice the cutter diameter. Each hole finishes before the next starts.

**Insert into program** adds the operation near the cursor. Enable **As program** to replace the editor contents with the start template, operation and end template, then load it into the simulator at the start of playback. The built-in templates start the spindle clockwise at 3000 rpm and stop it at program end. When used with either template, **As program** combines the start and end without a shape. **Undo** restores the previous text. Use **Program start** and **Program end** to customize templates for each command set.

[Documentation index](../README.md)

**Climb** and **Conventional** are also available for pockets and wider perimeters. The contours run from outside toward the center, with the remaining material assumed to be on the center side. The first full-width cut can engage both sides of the tool.

For **Line**, choose **Wide cut** to sweep a band centered on the line. Set its cut width, tool diameter and stepover, then choose **Zigzag**, **Climb** or **Conventional**. The cut width must be greater than the tool diameter.

For a rectangular or circular pocket, turn off **Retract between passes** to link contours at cut feed and ramp into the next layer without lifting to Clearance Z. Linked circular pockets use G1 segments.

For a rectangular or circular perimeter or an arc, set **Tool diameter** and **Tool position**. **Outside** is the default and places the cut outside the nominal contour. **In middle** centers the cut on it. **Inside** places the cut inside it. A single track offsets the tool center by half its diameter. For wider perimeters, the selected side applies to the whole cut band. Leave **Perimeter cut width** blank for one tool diameter. The drawn outline shows the nominal contour and the cut line shows tool-center motion. Inside corners of rectangles retain the cutter's corner radius.

Use **File name**, **Save**, or **Save As** in the primitive form to export its NC text directly. Enable **As program** to include the saved start and end templates. Export leaves the editor and preview intact. The default extension is `.nc`.

In **Program start** and **Program end**, the command descriptions scroll with the template text. Drag the divider or use its arrow keys to resize the panes. **Common commands**, above the editor, shows the last active occurrence of each setting. Editing an option updates the last occurrence, and clearing its checkbox removes all occurrences of that setting from the template. Comments remain in the text.
