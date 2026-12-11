# CNC Toolpath Simulator

Preview and edit CNC programs in your browser. Inspect toolpaths from four synchronized views, generate simple machining operations, and compare programmed motion with an optional backlash model.

**[Open the simulator](https://satr.github.io/cnc/)** · [Documentation](docs/README.md) · [Run locally](docs/en/installation.md)

## What it does

- Plays and scrubs toolpaths in front, top, right and 3D views.
- Edits NC files and generates profiles, facing passes and hole patterns.
- Shows position, velocity and estimated acceleration. Exports motion samples to CSV.
- Estimates drive-limited timing with optional machine profiles saved locally or exchanged as JSON.

Playback supports a subset of metric, absolute G-code. Review the [supported commands and limits](docs/en/g-code.md) before opening a file from another controller. The simulator runs entirely in the browser.

## Quick start

Open the simulator and press **Play** to run the included example. Use **Open NC** to load your own file, or edit the NC text and select **Load into simulator**. For offline use, download this repository, extract it, and open `index.html`. [Local installation options](docs/en/installation.md)

[Apache-2.0 license](LICENSE)
