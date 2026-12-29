# Simulator documentation

## English

| Task | Guide |
| --- | --- |
| Download, install or run offline | [Installation](en/installation.md) |
| Open, edit, play and save an NC program | [Using the simulator](en/using-the-simulator.md) |
| Generate milling or turning passes and set XY zero | [NC primitives](en/primitives.md) |
| Generate internal or external threads on a mill or lathe | [Threading](en/primitives.md#threading) |
| Save a machine profile or estimate physical drive timing | [Machine model](en/machine-model.md) |
| Choose milling and turning axis mappings | [Machine configurations](en/machine-configurations.md) |
| Look up a command or check whether it can be previewed | [G-code quick reference](en/g-code.md) |
| Understand related commands together | [G-code by operation](en/g-code-details.md) |

## Translations

English in `en/` is the source. Add translations in sibling directories named for their language, such as `ru/` or `nb/`. Keep the same filenames and relative links in each directory. Add a language section above when its guides are available. Update the English source and any affected translations together when simulator behavior changes.

Keep the explicit anchor IDs in the G-code guide unchanged so links work in translated pages.
