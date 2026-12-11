# Machine layouts

Open **Machine layout** and select a configuration. **Front**, **Top**, and **Right** show the same assembly from different directions. The legend identifies the frame, spindle, workpiece, and tool.

| Layout | Tool and workpiece arrangement |
| --- | --- |
| Vertical mill | The spindle holds the cutter. X and Y move the table, and Z moves the head. |
| Horizontal lathe | A fixed horizontal spindle holds the workpiece. Controller X is radial and controller Y is axial in this layout. |
| Vertical turning on mill column | The vertical spindle holds the workpiece. Controller X moves the tool radially, and controller Z moves the spindle axially. |

Enter base dimensions, spindle height, workpiece dimensions, and tool clearance in millimeters. The vertical configurations also let you set the spindle offset from the column. The browser remembers the last view and the dimensions for each configuration. **Reset dimensions** restores the illustrative values for the active layout.

The drawing shows the reference position. Posted NC continues to play in controller coordinates. Layout dimensions do not affect playback, drive limits, or collision checks. For motion estimates, configure the separate [machine model](machine-model.md).

[Documentation index](../README.md)
