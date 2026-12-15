# Hager witty

Monitor and control a **Hager witty Plus** EV wallbox from Gladys, locally, over **Modbus TCP**: car
plugged in, charging state, power, current and voltage per phase, session energy, wallbox status and
errors; allow or block charging, set the maximum current, switch between one and three phases.

> **Developed without the hardware: feedback welcome.** The integration follows Hager's official
> register table ("WittyPlus ModbusTCP server developer's Guide" v1.0.1) and was tested against a
> simulated wallbox, not a real one. Please report what works and what does not on the
> [GitHub repository](https://github.com/guim31/gladys-hager-witty/issues).

## Requirements

- A **witty Plus** wallbox. According to Hager, only the witty Plus has a Modbus TCP server: the
  witty start, share, park, pro and one speak OCPP only (or no protocol at all).
- **Modbus TCP turned on** in the Hager mobile app: it is off by default.
- The wallbox on your local network with a **fixed IP address** (DHCP reservation in your router).
- No other Modbus client connected: the wallbox accepts **one connection at a time**. A Hager flow
  energy manager (XEM470) or another home automation system talking Modbus to the same wallbox
  cannot share it with Gladys.

## Configuration

In Gladys, open **Integrations → Hager witty → Configuration**:

| Field                         | What to enter                                              |
| ----------------------------- | ---------------------------------------------------------- |
| Wallbox IP address            | the fixed address of the wallbox, e.g. `192.0.2.20`        |
| Modbus TCP port               | `502` (the wallbox's port)                                 |
| Unit id                       | `1` (the wallbox's unit id)                                |
| Refresh interval              | 10, 15 or 30 seconds                                       |
| Language of the feature names | names of the features of a new device, and of the statuses |

Save, then use **Test the connection**: it shows the product reference, the serial number and the
firmware of the wallbox. Then add the wallbox from the **Discovery** tab.

## Refresh and Modbus link

The integration reads the wallbox every 10 seconds by default (4 small reads of a few registers).
The Modbus connection **stays open** between two reads: the wallbox applies its own **fallback
values** (current, availability, phases, set in the Hager app or by another Modbus client) when the
link drops, and Hager's guide does not say after how long a silent link counts as lost. That is
why the slowest interval is 30 seconds.

When the integration stops (Gladys restart, update), the link drops and the wallbox applies its
fallback values until the integration connects again. The integration does not write your last
commands again on reconnection: set the fallback values you want in the Hager app, or run the
command again.

## The wallbox device

| Feature                                          | Gladys type                        |
| ------------------------------------------------ | ---------------------------------- |
| Connector (available, occupied, unavailable...)  | charging station: connector status |
| Charging state (charging, paused, connected...)  | charging station: charging state   |
| Car plugged in                                   | electric vehicle: plugged          |
| Charging allowed (command)                       | electric vehicle: charge switch    |
| Charging power, power L1, L2, L3                 | power (W)                          |
| Current L1, L2, L3                               | current (A)                        |
| Voltage L1, L2, L3                               | voltage (V)                        |
| Session energy                                   | energy added (last charge, kWh)    |
| Charged energy (total)                           | energy index (kWh)                 |
| Maximum current (command, 6 A to the hard limit) | target current (A)                 |
| Phases (command: one or three phases)            | selection                          |
| Wallbox status (charging, paused: solar...)      | text                               |
| Online                                           | input state                        |

- **Charging allowed** is the wallbox's "EVCS availability": turning it off locks the whole wallbox
  (its display turns red) until it is turned on again.
- **Maximum current** is the current the wallbox offers the car, from 6 A to the limit of its
  coding wheel (16 or 32 A). The car's current then follows the PWM signal, by steps of about 0.6 A.
- **Phases** only works on a wallbox wired and set up for phase switching. The change applies at
  the next charge start.
- Every command is read back: Gladys shows the value the wallbox really holds, and an error when
  the wallbox kept its previous value.
- A value the wallbox does not measure (a wallbox without energy meter) is not shown.

## Charged energy index

The witty Plus gives the energy of the current (or last) session, not a total meter. To feed the
Gladys energy dashboard, the integration keeps its own index in its data volume: the sum of the
sessions it saw, plus the current one. A session that starts and ends while the integration is
stopped is not counted: this index is not a calibrated meter.

## Widget

The **Hager witty** widget shows the power, the session energy and the maximum current (live
tiles), the wallbox status, whether a car is plugged in, whether charging is allowed and the phases.
Its buttons: **Allow** or **Block**, **Current…** (a form asks for the maximum current) and the
phase switch. Three settings hide the allow/block button, the current button or the phase button. Block asks
for a confirmation: it stops a charge in progress.

## Scene triggers

- **witty: car plugged in**: a car was just plugged in.
- **witty: charge started**: the car starts drawing current, once per session (a pause then a
  resume does not fire it again).
- **witty: charge finished**: the wallbox says the charge is finished (car full, or limit of the
  car reached), or the session ended (car unplugged) after a charge. Variables: energy charged
  (kWh), charging time (minutes), wallbox name.

None of them fires when the integration starts.

## Scene action

**Set the witty phases**: one or three phases, from the next charge start. The maximum current and
"charging allowed" are device features: set them with the usual **Control a device** action.

## Scene examples

- When the off-peak hours start, allow charging; when they end, block it.
- Charge finished → send a message "The car is charged: {energy charged} kWh".
- Solar surplus below 4 kW → one phase at 6 A; above 7 kW → three phases.

## Troubleshooting

| What you see                      | What to check                                                                                                                                   |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| "no Modbus answer"                | the address; Modbus TCP turned on in the Hager app; no other Modbus client (flow energy manager, other software) connected; the wallbox powered |
| "the wallbox refused the request" | the unit id (1)                                                                                                                                 |
| "kept its previous value"         | phase switching not set up, or the wallbox managed by another system                                                                            |
| Status "Paused: Modbus lost"      | the integration was stopped: the wallbox applies its fallback values                                                                            |
| Some features never get a value   | your wallbox does not measure them (no energy meter), or an older firmware                                                                      |

`LOG_LEVEL=debug` in the integration logs shows every read.

## Limits

- **witty Plus only.** The witty Solar has a different Modbus map; the other witty models have none.
- One wallbox per installation of the integration.
- No total energy register on the wallbox: the index is counted by the integration.
- The RFID badges, the cable lock and the fallback values are not handled.
- The CP state register is read as two ASCII characters ("C2"), as the guide types it; a firmware
  sending a number is read as the position in the guide's list. To confirm on a real wallbox.
- Developed without the hardware: feedback welcome.
