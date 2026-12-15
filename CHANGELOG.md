# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-15

### Added

- Hager witty Plus wallbox over local Modbus TCP (Hager's register table v1.0.1): one Gladys device
  with connector status, charging state, car plugged in, power, current and voltage per phase,
  session energy, wallbox status and online state.
- A charged-energy index for the Gladys energy dashboard, counted by the integration from the
  sessions (the wallbox has no total register).
- Commands, each read back: charging allowed (availability), maximum current, one or three phases.
- Scene triggers "car plugged in", "charge started" and "charge finished" (energy and charging
  time), and the scene action "set the phases".
- A dashboard widget with live tiles, the wallbox status and allow/block, current and phase
  buttons, each group hideable.
- Texts and documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-hager-witty/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-hager-witty/releases/tag/v1.0.0
