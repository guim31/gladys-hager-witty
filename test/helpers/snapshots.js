// -----------------------------------------------------------------------------
// The snapshot of a scenario, read through the real client from the fake
// wallbox: the pure tests (model, widgets) work on what the client decodes.
// -----------------------------------------------------------------------------

import { WittyClient } from '../../src/witty/client.js';
import { SCENARIOS, startFakeWitty } from './fakeWitty.js';

const cache = new Map();

/** @param {string} scenario key of SCENARIOS */
export async function readSnapshot(scenario) {
  if (!cache.has(scenario)) {
    const fake = await startFakeWitty(SCENARIOS[scenario]);
    const client = new WittyClient({ host: fake.host, port: fake.port, unitId: 1 });
    try {
      cache.set(scenario, {
        identity: await client.readIdentity(),
        snapshot: await client.readSnapshot(),
      });
    } finally {
      client.close();
      await fake.close();
    }
  }
  return structuredClone(cache.get(scenario).snapshot);
}

/** @param {string} scenario */
export async function readIdentity(scenario) {
  await readSnapshot(scenario);
  return structuredClone(cache.get(scenario).identity);
}
