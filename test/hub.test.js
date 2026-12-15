// -----------------------------------------------------------------------------
// End to end: a fake witty Plus (a real Modbus TCP server), the SDK's fake
// Gladys, and the wiring of index.js. What a user sees: the device, its
// states, the commands and their read-back, the scene triggers, a wallbox that
// goes offline, the connection status, the logs.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE } from '../src/devices.js';
import { HEARTBEAT_MS, SCENE_TRIGGER } from '../src/hub.js';
import { CHARGING_STATE, CONNECTOR_STATUS } from '../src/witty/model.js';
import { REG } from '../src/witty/registers.js';
import { closedPort } from './helpers/fakeWitty.js';
import { captureLogs, createWorld, lastState, waitFor } from './helpers/world.js';

const featureOf = (device, key) => device.features.find((f) => f.external_id.endsWith(`:${key}`));

test('one device keyed on the serial number, French names by default', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  const device = world.device;
  assert.equal(device.external_id, 'ext:test-integration:wallbox:HGTEST0000001');
  assert.equal(device.name, 'Hager witty Plus');
  assert.equal(device.model, 'witty plus 22kW');
  assert.equal(device.poll_frequency, 10000);
  assert.deepEqual(
    device.params.find((p) => p.name === 'FIRMWARE'),
    { name: 'FIRMWARE', value: '1.2.3.456' },
  );
  assert.equal(featureOf(device, FEATURE.POWER).name, 'Puissance de charge');
  assert.equal(featureOf(device, FEATURE.MAX_CURRENT).max, 32);
  assert.equal(featureOf(device, FEATURE.MAX_CURRENT).min, 6);
  assert.deepEqual(
    featureOf(device, FEATURE.PHASE_MODE).supported_options.map((o) => o.value),
    ['three', 'one'],
  );
  assert.deepEqual(world.fake.connectionStatus, { connected: true });
});

test('a device added to Gladys gets all its states at once, and the widget a nudge', async (t) => {
  const world = await createWorld({ scenario: 'charging', create: false });
  t.after(() => world.stop());
  assert.equal(world.fake.states.length, 0, 'nothing sent for a device Gladys does not have');
  const refreshesBefore = world.fake.widgetRefreshes.length;
  await world.fake.deviceCreated(world.device);

  assert.equal(lastState(world, FEATURE.CONNECTOR_STATUS), CONNECTOR_STATUS.OCCUPIED);
  assert.equal(lastState(world, FEATURE.CHARGING_STATE), CHARGING_STATE.CHARGING);
  assert.equal(lastState(world, FEATURE.PLUGGED), 1);
  assert.equal(lastState(world, FEATURE.CHARGE_ON), 1);
  assert.equal(lastState(world, FEATURE.POWER), 11063);
  assert.equal(lastState(world, FEATURE.POWER_L1), 3702);
  assert.equal(lastState(world, FEATURE.CURRENT_L2), 16);
  assert.equal(lastState(world, FEATURE.CURRENT_L3), 15.9);
  assert.equal(lastState(world, FEATURE.VOLTAGE_L1), 231.2);
  assert.equal(lastState(world, FEATURE.SESSION_ENERGY), 5.32);
  assert.equal(lastState(world, FEATURE.ENERGY_INDEX), 5.32);
  assert.equal(lastState(world, FEATURE.MAX_CURRENT), 32);
  assert.equal(lastState(world, FEATURE.PHASE_MODE), 'three');
  assert.equal(lastState(world, FEATURE.STATUS), 'En charge');
  assert.equal(lastState(world, FEATURE.ONLINE), 1);
  assert.ok(world.fake.widgetRefreshes.length > refreshesBefore);
});

test('a wallbox without meter publishes no invented value', async (t) => {
  const world = await createWorld({ scenario: 'noMeter' });
  t.after(() => world.stop());
  assert.equal(lastState(world, FEATURE.CURRENT_L1), 8);
  assert.equal(lastState(world, FEATURE.CURRENT_L2), undefined, '0x7FFF: not measured');
  assert.equal(lastState(world, FEATURE.VOLTAGE_L1), undefined);
  assert.equal(lastState(world, FEATURE.POWER), undefined);
  assert.equal(lastState(world, FEATURE.PHASE_MODE), 'one');
  assert.equal(featureOf(world.device, FEATURE.MAX_CURRENT).max, 16, 'hardware limit 16 A');
  assert.equal(lastState(world, FEATURE.STATUS), 'En charge (solaire)');
});

test('an older firmware without the session registers: MAC id, no session energy', async (t) => {
  const world = await createWorld({ scenario: 'oldFirmware' });
  t.after(() => world.stop());
  assert.equal(world.device.external_id, 'ext:test-integration:wallbox:mac-02005e102030');
  assert.equal(world.fake.lastState(`${world.device.external_id}:power`), 6900);
  assert.equal(world.fake.lastState(`${world.device.external_id}:session_energy`), undefined);
  assert.equal(world.fake.lastState(`${world.device.external_id}:energy_index`), undefined);
  // The refused block is not asked again.
  const sessionReads = () =>
    world.witty.requests.filter((r) => r.fc === 3 && r.address === REG.SESSION_ENERGY).length;
  const before = sessionReads();
  await world.hub.cycle({ force: true });
  assert.equal(sessionReads(), before);
});

test('the states refresh on the integration timer, without any onPoll from Gladys', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const world = await createWorld({ scenario: 'charging', timers: true });
  t.after(() => world.stop());
  assert.equal(world.fake.wsMessages.filter((m) => m.type === 'poll').length, 0);

  world.witty.set(REG.POWER_TOTAL + 1, 7400);
  t.mock.timers.tick(10000);
  await waitFor(() => lastState(world, FEATURE.POWER) === 7400, 'the new power');

  world.witty.set(REG.POWER_TOTAL + 1, 0);
  t.mock.timers.tick(10000);
  await waitFor(() => lastState(world, FEATURE.POWER) === 0, 'the next period');
});

test('the Modbus link stays open between reads: one connection for many cycles', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  for (let i = 0; i < 5; i += 1) {
    await world.hub.cycle({ force: true });
  }
  assert.equal(world.witty.connections, 1);
  assert.equal(world.witty.sockets.size, 1);
});

test("the core's onPoll is a fallback: skipped right after the timer, read when stale", async (t) => {
  let clock = 1_000_000;
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  world.hub.now = () => clock;
  await world.hub.cycle({ force: true });
  const reads = () => world.witty.requests.filter((r) => r.address === REG.TIME_VALID).length;
  const before = reads();

  await world.fake.poll(world.device);
  assert.equal(reads(), before, 'read just now: skipped');

  clock += 9500; // 95 % of the 10 s period
  world.witty.set(REG.MAX_CURRENT, 120);
  await world.fake.poll(world.device);
  assert.equal(reads(), before + 1);
  assert.equal(lastState(world, FEATURE.MAX_CURRENT), 12);
});

test('only the changes are sent, and a stable value again after the heartbeat', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-15T08:00:00Z') });
  const world = await createWorld({ scenario: 'idle' });
  t.after(() => world.stop());
  const count = () => world.fake.states.length;

  const afterCreate = count();
  await world.hub.cycle({ force: true });
  assert.equal(count(), afterCreate, 'nothing changed, nothing sent');

  world.witty.set(REG.VOLTAGE_L1, 2290);
  await world.hub.cycle({ force: true });
  assert.equal(count(), afterCreate + 1, 'one change, one state');

  assert.ok(HEARTBEAT_MS <= 12 * 60 * 60 * 1000, 'at least every 12 hours');
  t.mock.timers.tick(HEARTBEAT_MS + 1000);
  await world.hub.cycle({ force: true });
  assert.ok(count() > afterCreate + 10, 'every value sent again after the heartbeat');
});

test('a normal cycle writes nothing at info level', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  const lines = captureLogs(t, 'info');
  world.witty.set(REG.POWER_TOTAL + 1, 9000);
  await world.hub.cycle({ force: true });
  await world.hub.cycle({ force: true });
  assert.deepEqual(lines, []);
});

test('a wallbox that stops answering: offline once, one warning, one line on recovery', async (t) => {
  const world = await createWorld({ scenario: 'charging', timers: false });
  t.after(() => world.stop());
  const lines = captureLogs(t, 'info');
  world.witty.silent = true;
  await world.hub.cycle({ force: true });
  await world.hub.cycle({ force: true });
  assert.equal(lastState(world, FEATURE.ONLINE), 0);
  assert.equal(lastState(world, FEATURE.CONNECTOR_STATUS), CONNECTOR_STATUS.UNAVAILABLE);
  assert.equal(lastState(world, FEATURE.STATUS), 'Hors ligne');
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.fr, /pas de réponse Modbus/);
  assert.equal(lines.filter((l) => /No answer/.test(l)).length, 1, lines.join('\n'));

  world.witty.silent = false;
  world.witty.dropConnections();
  // The wallbox takes one client: let it see the old link closed.
  await waitFor(() => world.witty.sockets.size === 0, 'the old link closed');
  await world.hub.cycle({ force: true });
  assert.equal(lastState(world, FEATURE.ONLINE), 1);
  assert.deepEqual(world.fake.connectionStatus, { connected: true });
  assert.equal(lines.filter((l) => /answers again/.test(l)).length, 1);
  assert.ok(lines.every((l) => !/password|token/i.test(l)));
});

test('nothing listening: the connection status says so, nothing crashes', async (t) => {
  const port = await closedPort();
  const world = await createWorld({ scenario: 'idle', config: { port }, create: false });
  t.after(() => world.stop());
  assert.equal(world.fake.discoveredDevices.length, 0);
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.en, /:\d+: no Modbus answer/);
  const ack = await world.fake.action('test_connection');
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /pas de réponse Modbus/);
});

test('a wrong unit id is reported as refused by the wallbox', async (t) => {
  const world = await createWorld({ scenario: 'idle', config: { unit_id: 7 }, create: false });
  t.after(() => world.stop());
  assert.equal(world.fake.connectionStatus.connected, false);
  // Exception 11 (as a gateway answers): nothing behind that unit id.
  assert.match(world.fake.connectionStatus.message.en, /no Modbus answer/);
});

test('not configured: a message, no connection attempt', async (t) => {
  const world = await createWorld({ scenario: 'idle', config: { host: '' }, create: false });
  t.after(() => world.stop());
  assert.equal(world.witty.connections, 0);
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.fr, /adresse IP/);
  const ack = await world.fake.action('test_connection');
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /adresse IP/);
});

test('test the connection: reference, serial and firmware', async (t) => {
  const world = await createWorld({ scenario: 'idle' });
  t.after(() => world.stop());
  const ack = await world.fake.action('test_connection');
  assert.equal(ack.success, true);
  assert.equal(
    ack.data.message.fr,
    'witty plus 22kW (n° HGTEST0000001, micrologiciel 1.2.3.456) : connectée.',
  );
});

// --- Commands -----------------------------------------------------------------

test('maximum current from Gladys: written in tenths of an ampere, read back', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  const feature = featureOf(world.device, FEATURE.MAX_CURRENT);
  const ack = await world.fake.setValue(world.device, feature, 13);
  assert.equal(ack.success, true);
  assert.equal(world.witty.get(REG.MAX_CURRENT), 130);
  // The ack does not wait for the refresh (5 s budget of the core).
  await waitFor(() => lastState(world, FEATURE.MAX_CURRENT) === 13, 'the read-back state');

  const refused = await world.fake.setValue(world.device, feature, 40);
  assert.equal(refused.success, false);
  assert.equal(world.witty.get(REG.MAX_CURRENT), 130, 'nothing written out of range');
});

test('charging allowed / blocked: the EVCS availability register', async (t) => {
  const world = await createWorld({ scenario: 'idle' });
  t.after(() => world.stop());
  const feature = featureOf(world.device, FEATURE.CHARGE_ON);
  await world.fake.setValue(world.device, feature, 0);
  assert.equal(world.witty.get(REG.AVAILABILITY), 0);
  await waitFor(() => lastState(world, FEATURE.CHARGE_ON) === 0, 'blocked');
  assert.equal(lastState(world, FEATURE.CONNECTOR_STATUS), CONNECTOR_STATUS.UNAVAILABLE);
  await world.fake.setValue(world.device, feature, 1);
  assert.equal(world.witty.get(REG.AVAILABILITY), 1);
});

test('phases from the device select and from the scene action', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  await world.fake.setValue(world.device, featureOf(world.device, FEATURE.PHASE_MODE), 'one');
  assert.equal(world.witty.get(REG.ONE_PHASE), 1);
  await waitFor(() => lastState(world, FEATURE.PHASE_MODE) === 'one', 'one phase');

  const ack = await world.fake.sceneAction('set_phases', { phases: 'three' });
  assert.equal(ack.success, true);
  assert.equal(world.witty.get(REG.ONE_PHASE), 0);

  const wrong = await world.fake.sceneAction('set_phases', { phases: 'two' });
  assert.equal(wrong.success, false);
  assert.equal(wrong.error.fr, 'Choisissez monophasé ou triphasé.');
});

test('a write the wallbox keeps ignoring fails in red, with the reason', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  world.witty.ignoreWrites.add(REG.ONE_PHASE);
  const ack = await world.fake.sceneAction('set_phases', { phases: 'one' });
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /garde sa valeur précédente/);

  world.witty.silent = true;
  const widget = await world.fake.widgetAction('wallbox', 'block');
  assert.equal(widget.success, false);
  assert.match(widget.error.en, /no Modbus answer/);
});

test('a command for another device is refused', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  const other = { ...world.device, external_id: 'ext:test-integration:wallbox:OTHER' };
  const ack = await world.fake.setValue(other, featureOf(world.device, FEATURE.MAX_CURRENT), 10);
  assert.equal(ack.success, false);
});

// --- Scene triggers -------------------------------------------------------------

test('no event at startup, whatever the wallbox is doing', async (t) => {
  for (const scenario of ['charging', 'finished', 'plugged', 'unplugged']) {
    const world = await createWorld({ scenario });
    await world.hub.cycle({ force: true });
    assert.deepEqual(world.fake.sceneEvents, [], scenario);
    await world.stop();
  }
  t.diagnostic('checked');
});

test('a whole session: plugged, charge started once, charge finished once', async (t) => {
  const world = await createWorld({ scenario: 'idle' });
  t.after(() => world.stop());
  const lines = captureLogs(t, 'debug');
  await world.moveTo('plugged');
  await world.moveTo('charging');
  // A pause (B2) and a resume do not start the charge again.
  world.witty.set(REG.CP_STATE, 0x4232);
  await world.hub.cycle({ force: true });
  await world.moveTo('charging');
  await world.moveTo('finished');
  await world.moveTo('unplugged');
  await world.moveTo('idle');

  const device = world.device.external_id;
  assert.deepEqual(world.fake.sceneEvents, [
    { key: SCENE_TRIGGER.VEHICLE_PLUGGED, data: { device, charger: 'Hager witty Plus' } },
    { key: SCENE_TRIGGER.CHARGE_STARTED, data: { device, charger: 'Hager witty Plus' } },
    {
      key: SCENE_TRIGGER.CHARGE_FINISHED,
      data: { device, charger: 'Hager witty Plus', energy_kwh: 21.48, duration_minutes: 117 },
    },
  ]);
  assert.equal(lines.filter((l) => /charge_finished/.test(l)).length, 1);
});

test('a session ended by unplugging, without the "finished" status, fires once', async (t) => {
  const world = await createWorld({ scenario: 'idle' });
  t.after(() => world.stop());
  await world.moveTo('plugged');
  await world.moveTo('charging');
  await world.moveTo('unplugged');
  assert.deepEqual(
    world.fake.sceneEvents.map((e) => e.key),
    [SCENE_TRIGGER.VEHICLE_PLUGGED, SCENE_TRIGGER.CHARGE_STARTED, SCENE_TRIGGER.CHARGE_FINISHED],
  );
});

test('a car plugged and unplugged without charging fires no "charge finished"', async (t) => {
  const world = await createWorld({ scenario: 'idle' });
  t.after(() => world.stop());
  await world.moveTo('plugged');
  world.witty.load({ ...(await import('./helpers/fakeWitty.js')).SCENARIOS.idle });
  world.witty.set(REG.SESSION_STATE, 2);
  await world.hub.cycle({ force: true });
  assert.deepEqual(
    world.fake.sceneEvents.map((e) => e.key),
    [SCENE_TRIGGER.VEHICLE_PLUGGED],
  );
});

test('the events carry the name given in Gladys', async (t) => {
  const world = await createWorld({ scenario: 'idle', create: false });
  t.after(() => world.stop());
  await world.fake.deviceCreated({ ...world.device, name: 'Borne du garage' });
  await world.moveTo('plugged');
  assert.equal(world.fake.sceneEvents[0].data.charger, 'Borne du garage');
});

test('a device not added to Gladys fires nothing', async (t) => {
  const world = await createWorld({ scenario: 'idle', create: false });
  t.after(() => world.stop());
  await world.moveTo('plugged');
  await world.moveTo('charging');
  assert.deepEqual(world.fake.sceneEvents, []);
});

test('a configuration change reconnects to the new address', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  const port = await closedPort();
  await world.fake.configUpdated({ host: world.witty.host, port });
  assert.equal(world.fake.connectionStatus.connected, false);
  await world.fake.configUpdated({ host: world.witty.host, port: world.witty.port });
  await waitFor(() => world.fake.connectionStatus.connected, 'reconnected');
  assert.equal(world.witty.sockets.size, 1, 'the old link was closed');
});

test('a blocked wallbox (CP F) unlocked again is no new car: no plug, no start', async (t) => {
  const world = await createWorld({ scenario: 'idle' });
  t.after(() => world.stop());
  await world.moveTo('plugged');
  await world.moveTo('charging');
  world.witty.set(REG.CP_STATE, 0x4600); // F: locked by "charging allowed" off
  await world.hub.cycle({ force: true });
  world.witty.set(REG.CP_STATE, 0); // unreadable
  await world.hub.cycle({ force: true });
  await world.moveTo('charging');
  assert.deepEqual(
    world.fake.sceneEvents.map((e) => e.key),
    [SCENE_TRIGGER.VEHICLE_PLUGGED, SCENE_TRIGGER.CHARGE_STARTED],
  );
});

test('without session registers, F then A after a charge is one "charge finished"', async (t) => {
  const world = await createWorld({ scenario: 'oldFirmware' });
  t.after(() => world.stop());
  world.witty.set(REG.CP_STATE, 0x4600);
  await world.hub.cycle({ force: true });
  assert.deepEqual(world.fake.sceneEvents, [], 'B/C -> F is not an unplug');
  world.witty.set(REG.CP_STATE, 0x4131);
  await world.hub.cycle({ force: true });
  assert.deepEqual(
    world.fake.sceneEvents.map((e) => e.key),
    [SCENE_TRIGGER.CHARGE_FINISHED],
  );
});

test('Gladys unreachable: the wallbox is still read, so its Modbus link never idles', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  const reads = () => world.witty.requests.filter((r) => r.address === REG.TIME_VALID).length;
  const before = reads();
  Object.defineProperty(world.gladys, 'connected', { value: false, configurable: true });
  await world.hub.cycle({ force: true });
  assert.equal(reads(), before + 1);
});

test('Gladys reconnects: same Modbus link, device and status sent again', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  const published = () => world.fake.requests.filter((r) => r.path === '/discovered_device').length;
  const before = published();
  await world.gladys.disconnect();
  await world.gladys.connect();
  await waitFor(() => published() > before, 'device published again');
  assert.equal(world.witty.connections, 1, 'the link to the wallbox was kept');
  assert.deepEqual(world.fake.connectionStatus, { connected: true });
});
