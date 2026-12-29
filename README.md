# CNC Toolpath Simulator

Preview and edit CNC programs in your browser. Inspect toolpaths from four synchronized views, generate simple machining operations, and compare programmed motion with an optional backlash model.

**[Open the simulator](https://satr.github.io/cnc/)** · [Documentation](docs/README.md) · [Run locally](docs/en/installation.md) · [Simulator use agreement](#simulator-use-agreement)

## What it does

- Plays and scrubs toolpaths in front, top, right and 3D views.
- Edits NC files and generates profiles, facing passes and hole patterns.
- Shows position, velocity and estimated acceleration. Exports motion samples to CSV.
- Estimates drive-limited timing with optional machine profiles saved locally or exchanged as JSON.

Playback supports a subset of absolute G-code in millimeters or inches. Review the [supported commands and limits](docs/en/g-code.md) before opening a file from another controller. The simulator runs entirely in the browser.

## Quick start

Choose **Generate** to create a milling or outside turning operation, then **Simulate path** to inspect it. Choose **Simulate** and press **Play** to run the included example. Use **Open NC** to load your own file, or edit the NC text and select **Load into simulator**. For offline use, download this repository, extract it, and open `index.html`. [Local installation options](docs/en/installation.md)

[Apache-2.0 license](LICENSE)

## Simulator use agreement

The simulator is intended for educational use only.

The simulator and its output are provided as is, without any express or implied warranties, including warranties of accuracy or fitness for a particular purpose. You assume all risks of using or relying on them.

Simulations and generated G-code can contain errors. Using them to operate a physical CNC machine is not recommended.

To the fullest extent permitted by applicable law, the authors and contributors disclaim all liability for claims, losses, damages, or injuries arising from use of, inability to use, or reliance on the simulator or its output. This includes direct and indirect damages, equipment damage, personal injury, and death, regardless of the legal basis of the claim.

This agreement may change at any time. Check this README for the current text and review the [README change history](https://github.com/satr/cnc/commits/main/README.md) for updates.
