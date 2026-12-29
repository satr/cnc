# Machine configurations

In **Simulate**, open **Machine configuration**. The small 3D diagram identifies the reference arrangement. The four playback views display the toolpath with positions and motion metrics in controller XYZ.

| Configuration | Default arrangement | CAM to controller axes |
| --- | --- | --- |
| Vertical milling | The cutter is in the moving headstock. The table carries the workpiece. | X → X, Y → Y, Z → Z |
| Horizontal milling on column | The cutter points along Y. The cross slide carries the workpiece along X, the saddle sets distance along Y, and the headstock moves along Z. | X → X, Y → Z, Z → Y |
| Turning with fixed headstock | The workpiece rotates about Y. The cross slide moves the fixed tool radially, and the saddle moves it along the spindle. | Radial X → X, axial Z → Y |
| Turning with moving headstock | The workpiece rotates about Z. The headstock moves it axially along Z. The saddle feeds along Y. The X cross slide selects the gang tool. | Radial X → Y, axial Z → Z |

**Thread turning** writes controller axes directly. The default fixed-headstock lathe uses X for radius and Y for travel. The preview opens in **Top (XY)**. Changing the slide assignments or signs rebuilds an unedited generated thread. Opened files and edited programs keep their original text. Use **Posted controller axes** when reopening a thread generated this way.

Other complete operations from **Generate** use **CAM axes** for playback on a matching machine. The toolbar shows the mapping. Changing **Program coordinates** during a generated preview overrides the interpretation for that program and configuration. Opening a file restores the saved input mode for the machine.

Choose **Posted controller axes** for NC already posted for the machine. Choose **CAM axes** to map incoming coordinates using the selected slide assignments and directions. Specify turning X as a radius in millimeters. Assign distinct controller letters to the cross slide, the saddle and, where present, the moving headstock. The fixed headstock has a spindle direction and no linear slide. Signs specify how positive CAM coordinates map to controller coordinates. Enter the start coordinates and drive settings in controller axes.

**Tool mounting** selects the default tool-cone direction when **Tool direction** is set to **From configuration**. For moving-headstock turning, **Gang tool tip** points the marker toward the column or up. Tool selection is physical X motion in posted NC. CAM turning keeps that axis at the configured start position. The browser remembers each configuration's settings. The stock and tool mounting are schematic. Playback covers linear motion and supported arcs. Rotary A, stock removal, tilt and collision checks are outside the current model.

[Documentation index](../README.md)
