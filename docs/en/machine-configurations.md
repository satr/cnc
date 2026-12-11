# Machine layouts

Open **Machine layout** and select a configuration. **Front**, **Top**, **Right**, and **3D** show the same assembly from different directions. The legend identifies the frame, spindle, workpiece, and tool.

| Layout | Tool and workpiece arrangement |
| --- | --- |
| Vertical mill | The spindle holds the cutter. X and Y move the table, and Z moves the head. |
| Horizontal lathe | A fixed horizontal spindle holds the workpiece. Controller X is radial and controller Y is axial in this layout. |
| Vertical turning on mill column | The vertical spindle holds the workpiece. Controller X moves the tool radially, and controller Z moves the spindle axially. |

Enter base dimensions, spindle height, workpiece dimensions, and tool clearance in millimeters. The vertical configurations also let you set the spindle offset from the column. The browser remembers the last view and the dimensions for each configuration. **Reset dimensions** restores the illustrative values for the active layout.

The drawing shows the reference position. Posted NC continues to play in controller coordinates. Layout dimensions do not affect playback, drive limits, or collision checks. For motion estimates, configure the separate [machine model](machine-model.md).

### Sherline reference layouts

- **Sherline 5400 / 5410 mill** uses the published 12-inch base length, 13 × 2.75-inch table, and 8-inch maximum table-to-spindle clearance. [Sherline 5400 / 5410 specifications](https://www.sherline.com/product/5400-cnc5410-cnc-cnc-ready-deluxe-mill/).
- **Sherline short-bed lathe + 60880** uses the 15-inch bed and a spindle center 1.75 inches above the bed, derived from the published 3.5-inch swing. **Sherline mill-column turning + 60880** is a conversion reference using the same slide. The 60880 is 8 inches long and 0.850 inch thick, 0.225 inch thicker than the standard slide. [Sherline short-bed lathe](https://www.sherline.com/product/40004100-lathe-cnc-ready/) · [Sherline 60880 crosslide](https://www.sherline.com/product/60880-8-lathe-crosslide-manual-table-only/).

The 60880 width uses the standard slide width as an editable assumption. Frame cross-sections, unlisted table thickness, component placement, and conversion clearances are schematic values. Use dimensions from the actual assembly for those fields. Each preset retains its own edits.

**Sherline lathe-bed milling + 60880** and **Sherline mill-column turning + 60880** share the narrow short-bed lathe reference footprint. Edit the base width to match your casting. In milling layouts, choose **ER11** or **ER16** and set the holder projection below the spindle nose, up to 50 mm. The cutter is drawn separately with a fixed illustrative length. The **3D** view uses a fixed viewing angle. Turning stock defaults to 10 mm in diameter and 13 mm in length.

**Cross slide lift above base** sets the saddle height beneath the table. The horizontal lathe shows one tool post on the cross slide. Lathe-bed milling shows rectangular stock on the table and a cutter held in the ER collet. Mill-column turning shows round stock in the spindle chuck and three table-mounted tools pointing toward the column.

[Documentation index](../README.md)
