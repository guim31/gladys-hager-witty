# Hager witty for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) integration for the **Hager witty Plus** EV
wallbox, over **local Modbus TCP**. No cloud, no account.

> **Developed without the hardware: feedback welcome.** The integration follows Hager's official
> Modbus register table and is tested against a simulated wallbox. Please open an
> [issue](https://github.com/guim31/gladys-hager-witty/issues) with what works and what does not on
> your wallbox.

## What it does

- One Gladys device for the wallbox: connector status and charging state (Gladys charging-station
  features), car plugged in, power (total and per phase), current and voltage per phase, session
  energy, a charged-energy index for the Gladys energy dashboard, the wallbox status (charging,
  paused: solar, error: relay welded...) and online state.
- Commands, each read back: **charging allowed** (the wallbox availability), **maximum current**
  (6 A to the hardware limit), **phases** (one or three, on a wallbox set up for it).
- Scene triggers: **car plugged in**, **charge started** (once per session), **charge finished**
  (with the energy charged and the charging time).
- Scene action: **set the phases**.
- A dashboard widget with live tiles, the status, and allow/block, current and phase buttons.
- Texts in English, French, German and Spanish.

## Requirements

- Gladys Assistant **5.2.0** or later.
- A **witty Plus** wallbox: according to Hager, the only witty with a Modbus TCP server (the other
  models speak OCPP). The witty Solar has a different register map and is not supported.
- Modbus TCP turned on in the Hager mobile app (off by default), and a fixed IP address for the
  wallbox.
- No other Modbus client on the wallbox: it accepts a single connection. A Hager flow energy manager
  (XEM470) controlling the wallbox cannot share it with Gladys.

## Installation

1. In Gladys, open **Integrations → Install from GitHub** and enter
   `https://github.com/guim31/gladys-hager-witty`.
2. In the integration's **Configuration**, enter the IP address of the wallbox (port `502` and unit
   id `1` by default), then **Test the connection**.
3. Add the wallbox from the **Discovery** tab.

The full documentation is in [docs/en.md](docs/en.md) (also in [French](docs/fr.md),
[German](docs/de.md) and [Spanish](docs/es.md)).

## How it works

- The integration reads 4 small blocks of holding registers every 10 seconds (15 or 30 s
  configurable), over **one Modbus TCP connection that stays open**: the wallbox applies its
  fallback values (current, availability, phases) when the link drops.
- The device is keyed on the serial number of the wallbox (its MAC address on a firmware that gives
  none): changing the IP address keeps the device, its history and its scenes.
- The wallbox has no total energy register: the integration counts the sessions it sees in its
  data volume (`/data/energy.json`) to feed the Gladys energy dashboard.

## Limits

- Developed without the hardware (see above). The CP state register is typed "string" on one
  register in Hager's guide: it is read as two ASCII characters ("C2"), and as the position in the
  guide's list should a firmware send a number.
- One wallbox per installation of the integration.
- The RFID badges, the cable lock and the fallback values are not handled.
- Sessions that start and end while the integration is stopped are missing from the energy index.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run the integration against a fake witty Plus (a real Modbus TCP server serving the
register map of the guide, `test/helpers/fakeWitty.js`) and the fake Gladys of the SDK. Never
edit `version` by hand: releases go through the Release workflow.

## Credits

- Register map: Hager group, "WittyPlus ModbusTCP server developer's Guide" v1.0.1 (October 2025),
  shared by witty Plus owners in
  [evcc-io/evcc#33327](https://github.com/evcc-io/evcc/issues/33327).
- The Modbus TCP client is adapted from
  [guim31/gladys-modbus](https://github.com/guim31/gladys-modbus) (Apache-2.0); the structure from
  [guim31/gladys-goecharger](https://github.com/guim31/gladys-goecharger).
- Context on the witty models and their protocols:
  [evcc-io/evcc discussion #28555](https://github.com/evcc-io/evcc/discussions/28555) and
  [Winkelhuf/ha-hager-witty-solar-modbus](https://github.com/Winkelhuf/ha-hager-witty-solar-modbus)
  (MIT, Home Assistant).
- Hager and witty are trademarks of the Hager group. Cover: the Hager Group logo from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Hager_Group_logo.svg) (public domain).

This project is **not affiliated with, endorsed or supported by Hager**.

## License

[Apache-2.0](LICENSE)
