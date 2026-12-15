// -----------------------------------------------------------------------------
// A test world: a fake witty Plus (a real Modbus TCP server), the SDK's fake
// Gladys, and the very same wiring as index.js (src/app.js). The
// integration's own logs are silent unless LOG_LEVEL is set
// (LOG_LEVEL=debug npm test shows them).
// -----------------------------------------------------------------------------

import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { SCENARIOS, startFakeWitty } from './fakeWitty.js';

process.env.LOG_LEVEL ??= 'silent';

/**
 * @param {object} [options]
 * @param {string} [options.scenario] key of SCENARIOS
 * @param {object} [options.config] extra config values
 * @param {boolean} [options.create] add the discovered device to Gladys
 * @param {boolean} [options.timers]
 * @param {object[]} [options.devices] devices already created in Gladys
 * @param {string} [options.dataDir] keep the energy index between two worlds
 */
export async function createWorld({
  scenario = 'charging',
  config = {},
  create = true,
  timers = false,
  devices = [],
  dataDir,
} = {}) {
  const witty = await startFakeWitty(SCENARIOS[scenario]);
  const dir = dataDir ?? (await mkdtemp(path.join(os.tmpdir(), 'witty-test-')));
  const gladys = createFakeGladys({
    config: { host: witty.host, port: witty.port, ...config },
    devices,
  });
  const hub = registerHandlers(gladys, { timers, dataDir: dir, timeoutMs: 500 });
  await gladys.connect();
  if (create) {
    for (const device of gladys.fake.discoveredDevices) {
      await gladys.fake.deviceCreated(device);
    }
  }
  return {
    gladys,
    hub,
    witty,
    dataDir: dir,
    fake: gladys.fake,
    get device() {
      return gladys.fake.discoveredDevices.at(-1);
    },
    /** The wallbox moves to another scenario, read at once. */
    async moveTo(next) {
      witty.load(SCENARIOS[next]);
      await hub.cycle({ force: true });
    },
    async stop({ keepData = false } = {}) {
      hub.stop();
      await gladys.disconnect();
      await witty.close();
      if (!keepData && !dataDir) {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}

/** The last state Gladys received for a feature key of the wallbox. */
export function lastState(world, key, id = 'HGTEST0000001') {
  return world.fake.lastState(world.gladys.externalIds('wallbox', id).feature(key));
}

/** Capture the log lines (console, as the SDK logger writes) at a level. */
export function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  const lines = [];
  const record = (...args) => lines.push(args.map(String).join(' '));
  for (const method of ['log', 'error', 'warn', 'info', 'debug']) {
    t.mock.method(console, method, record);
  }
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  return lines;
}

/** Wait for a condition, without timers (tests may mock them). */
export async function waitFor(condition, what = 'condition', tries = 2000) {
  for (let i = 0; i < tries; i += 1) {
    if (await condition()) {
      return;
    }
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error(`timed out waiting for ${what}`);
}
