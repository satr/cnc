# Using the simulator

Use **Dark** or **Light** in the header to change the theme. The browser remembers the choice when local storage is available.

## Units

Use **Metric** or **Imperial** in the header to change the generator and simulator together. A 25.4 mm move becomes 1 inch. This also converts feeds, start positions, backlash, grid spacing, axis limits, machine loads and motion readouts. Angles, RPM, counts and timing stay the same. CSV coordinate columns carry the selected unit. Saved machine profile files keep their original SI and millimeter schema.

The browser remembers your choice, generator values and simulator settings in local storage when available. Use **Save profile** to keep edits to a machine profile. Switching units preserves the underlying values even when the fields show rounded numbers.

The NC editor keeps the source text intact. Playback interprets a program according to its own G20 or G21 header, including arc offsets, feed rates and axial G33 lead. Switching display units does not convert an opened file. To generate inch output, select **Imperial** and **Generic controller**. The DDCS post vocabulary remains metric.

## Open, edit and save

Choose **Simulate**. Use **Open NC** or paste the program into the **G-code editor**. After editing, press **Load into simulator** to rebuild the preview. Switch **Line numbers** and **Operations** on as needed. Drag the divider to resize the editor and annotations.

**Save** can update the opened file when the browser provides a writable file handle. **Save As** creates a copy and falls back to a download. Set the **File name** and choose the extension beside **Save As**. The editor text is saved as entered. Save the current NC text before refreshing the page if you want to keep it. The browser stores interface settings and primitive presets locally. The NC text stays in memory.

## Inspect the path

Press **Play** or drag the timeline. The traveled path is black in the light theme and white in the dark theme. Red shows what remains. With backlash modeling enabled, these colors apply to the modeled table path, with the programmed path shown in dashed blue for comparison.

Choose a projection from the drop-down above the toolpath. Drag **3D orbit** to rotate it. On a larger screen, use **Four views** to inspect several projections together.

Open **View overlays** below the timeline to toggle grids, axis arrows, paths, the tool cone and **Show status**.

**Current** shows signed axis values and vector magnitudes. **Peaks** shows the largest absolute axis values and vector magnitudes up to the selected time. Acceleration is estimated over a 0.1-second interval of program time.

## Model backlash and export samples

Open **Start position & backlash**, enable **Model mechanical backlash** and enter the starting position, backlash gap and starting approach for each axis. Set the rapid speed used by the playback estimate and apply the setup. The difference between the programmed path and the modeled path is an estimate based on those inputs.

Use **Export CSV** for sample times, NC line numbers and programmed and modeled XYZ coordinates. The model uses idealized motion. Playback time and acceleration estimates do not account for the controller's motion planner.

[Documentation index](../README.md)
