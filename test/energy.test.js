// -----------------------------------------------------------------------------
// The charged-energy index kept by the integration (no total register on the
// witty Plus): it only grows, counts each session once, and survives a
// restart of the container.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createEnergyStore, indexKwh, nextCounter } from '../src/energy.js';
import { FEATURE } from '../src/devices.js';
import { REG } from '../src/witty/registers.js';
import { SCENARIOS } from './helpers/fakeWitty.js';
import { createWorld, lastState } from './helpers/world.js';

const silent = { warn: () => {} };

test('each session counts once; a new one is a new start time or a lower energy', () => {
  let c = nextCounter(null, { start: 100, energyWh: 1000 });
  assert.equal(indexKwh(c), 1);
  c = nextCounter(c, { start: 100, energyWh: 4000 });
  assert.equal(indexKwh(c), 4);
  c = nextCounter(c, { start: 100, energyWh: 4000 }); // ended, same values
  assert.equal(indexKwh(c), 4);
  c = nextCounter(c, { start: 200, energyWh: 500 }); // next session
  assert.equal(indexKwh(c), 4.5);
  c = nextCounter(c, { start: 0, energyWh: 100 }, false); // clock not set: the energy went down
  assert.equal(indexKwh(c), 4.6);
  c = nextCounter(c, { start: 0, energyWh: 2100 }, false);
  assert.equal(indexKwh(c), 6.6);
});

test('the clock set during a session keeps it the same session', () => {
  let c = nextCounter(null, { start: 0, energyWh: 3000 }, false);
  c = nextCounter(c, { start: 500, energyWh: 3000 }, true);
  c = nextCounter(c, { start: 500, energyWh: 4000 }, true);
  assert.equal(indexKwh(c), 4);
});

test('a new start time read before the energy reset counts the session once', () => {
  let c = nextCounter(null, { start: 100, energyWh: 5000 });
  c = nextCounter(c, { start: 200, energyWh: 5000 }); // new start, energy not reset yet
  c = nextCounter(c, { start: 200, energyWh: 0 });
  c = nextCounter(c, { start: 200, energyWh: 300 });
  assert.equal(indexKwh(c), 5.3);
});

test('a session energy of 0xFFFFFFFF is no value: the index does not jump', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  world.witty.set(REG.SESSION_ENERGY, 0xffff);
  world.witty.set(REG.SESSION_ENERGY + 1, 0xffff);
  await world.hub.cycle({ force: true });
  assert.equal(lastState(world, FEATURE.ENERGY_INDEX), 5.32);
  assert.equal(lastState(world, FEATURE.SESSION_ENERGY), 5.32, 'last good value kept');
});

test('the index survives a restart, and a broken file starts over', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'witty-energy-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = createEnergyStore(dir, silent);
  await first.update('A', { start: 1, energyWh: 3000 });
  const second = createEnergyStore(dir, silent);
  assert.equal(await second.update('A', { start: 2, energyWh: 1000 }), 4);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(path.join(dir, 'energy.json'), 'utf8'))), [
    'A',
  ]);

  await writeFile(path.join(dir, 'energy.json'), '{not json');
  const warnings = [];
  const third = createEnergyStore(dir, { warn: (m) => warnings.push(m) });
  assert.equal(await third.update('A', { start: 3, energyWh: 500 }), 0.5);
  assert.equal(warnings.length, 1);
});

test('end to end: the index keeps growing over two sessions and a container restart', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'witty-energy-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let world = await createWorld({ scenario: 'charging', dataDir: dir });
  assert.equal(lastState(world, FEATURE.ENERGY_INDEX), 5.32);
  await world.moveTo('unplugged'); // same session, 21.48 kWh at the end
  assert.equal(lastState(world, FEATURE.ENERGY_INDEX), 21.48);
  const devices = [{ ...world.device, features: world.device.features }];
  await world.stop();

  world = await createWorld({ scenario: 'plugged', dataDir: dir, devices, create: false });
  t.after(() => world.stop());
  // A new session: a new start time (low word of 0x5002-0x5005).
  const newStart = () => world.witty.set(REG.SESSION_START + 3, 0x1234);
  newStart();
  await world.fake.deviceCreated(devices[0]);
  assert.equal(lastState(world, FEATURE.ENERGY_INDEX), 21.48, 'new session at 0 Wh');
  world.witty.load(SCENARIOS.charging);
  newStart();
  await world.hub.cycle({ force: true });
  assert.equal(lastState(world, FEATURE.ENERGY_INDEX), 26.8);
});
