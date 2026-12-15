// -----------------------------------------------------------------------------
// From the wallbox snapshot to the Gladys charging-station states, on every
// scenario read through the real client from the fake wallbox.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARGING_STATE as CS,
  CONNECTOR_STATUS as CO,
  chargingState,
  connectorStatus,
  hardwareMaxCurrent,
  readings,
  totalPower,
} from '../src/witty/model.js';
import { readSnapshot } from './helpers/snapshots.js';

const cases = [
  ['idle', CO.AVAILABLE, CS.IDLE, 0],
  ['plugged', CO.OCCUPIED, CS.EV_CONNECTED, 1],
  ['charging', CO.OCCUPIED, CS.CHARGING, 1],
  ['finished', CO.OCCUPIED, CS.PAUSED_BY_VEHICLE, 1],
  ['unplugged', CO.AVAILABLE, CS.IDLE, 0],
  ['error', CO.FAULTED, CS.IDLE, 0],
  ['blocked', CO.UNAVAILABLE, CS.IDLE, 0],
  ['noMeter', CO.OCCUPIED, CS.CHARGING, 1],
];

for (const [scenario, connector, charging, plugged] of cases) {
  test(`${scenario}: connector ${connector}, charging state ${charging}`, async () => {
    const snapshot = await readSnapshot(scenario);
    assert.equal(connectorStatus(snapshot), connector);
    assert.equal(chargingState(snapshot), charging);
    assert.equal(readings(snapshot).plugged, plugged);
  });
}

test('B1 outside a waiting status: paused by the wallbox (no PWM offered)', async () => {
  const snapshot = await readSnapshot('plugged');
  snapshot.status = 0x00000402; // load shedding
  assert.equal(chargingState(snapshot), CS.PAUSED_BY_CHARGER);
});

test('power: the global register, else the sum of the phases, never negative', async () => {
  const snapshot = await readSnapshot('charging');
  assert.equal(totalPower(snapshot.measures), 11063);
  snapshot.measures.powerTotal = null;
  assert.equal(totalPower(snapshot.measures), 3702 + 3690 + 3671);
  snapshot.measures.power = [null, null, null];
  assert.equal(totalPower(snapshot.measures), null);
  snapshot.measures.powerTotal = -5;
  assert.equal(totalPower(snapshot.measures), 0);
});

test('the hardware limit bounds the current, 32 A when unknown', async () => {
  assert.equal(hardwareMaxCurrent(await readSnapshot('noMeter')), 16);
  const snapshot = await readSnapshot('charging');
  snapshot.measures.hardwareMaxCurrent = 0;
  assert.equal(hardwareMaxCurrent(snapshot), 32);
});

test('the wallbox holding the charge back (solar, tariff) with B2 is paused by the charger', async () => {
  const snapshot = await readSnapshot('finished');
  snapshot.status = 0x0000040a; // WAIT_ENERGY_DUE_TO_SOLAR_REG
  assert.equal(chargingState(snapshot), CS.PAUSED_BY_CHARGER);
  snapshot.status = 0x00000202; // WAIT_EV_UNPLUG: the session is over
  assert.equal(chargingState(snapshot), CS.IDLE);
});
