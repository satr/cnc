# Machine configurations

Open **Machine configuration** above the toolpath views. The small 3D diagram identifies the reference arrangement. The four playback views display the toolpath with positions and motion metrics in controller XYZ.

| Configuration | Default arrangement | CAM to controller axes |
| --- | --- | --- |
| Vertical milling | The cutter is in the moving headstock. The table carries the workpiece. | X → X, Y → Y, Z → Z |
| Horizontal milling on column | The cutter points along Y. The cross slide carries the workpiece along X, the saddle sets distance along Y, and the headstock moves along Z. | X → X, Y → Z, Z → Y |
| Turning with fixed headstock | The workpiece rotates about Y. The cross slide moves the fixed tool radially, and the saddle moves it along the spindle. | Radial X → X, axial Z → Y |
| Turning with moving headstock | The workpiece rotates about Z. The headstock moves it axially, and the cross slide moves the fixed tool radially. | Radial X → X, axial Z → Z |

Choose **Posted controller axes** for NC already posted for the machine. Choose **CAM axes** to map incoming coordinates using the selected slide assignments and directions. Specify turning X as a radius in millimeters. The axis selectors assign three distinct controller letters to the cross slide, the saddle on the bed, and the moving headstock. The fixed headstock has a spindle direction and no linear slide. Signs specify how positive CAM coordinates map to controller coordinates. Enter the start coordinates and drive settings in controller axes.

**Tool mounting** selects the default tool-cone direction when **Tool direction** is set to **From configuration**. The browser remembers each configuration's settings. The stock and tool mounting are schematic. Playback covers linear motion and supported arcs. Rotary A, stock removal, tilt and collision checks are outside the current model.

[Documentation index](../README.md)
