// -----------------------------------------------------------------------------
// The "wallbox" dashboard widget: valid for the core (vocabulary and budget),
// bound to features the device really has, buttons that can be hidden, and
// actions that answer in green on success and in red on failure.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { REG } from '../src/witty/registers.js';
import { createWorld } from './helpers/world.js';

const get = async (world, options = {}) => {
  const ack = await world.fake.widgetGet('wallbox', options);
  assert.equal(ack.success, true, JSON.stringify(ack));
  return ack.data.content;
};

for (const scenario of ['charging', 'idle', 'error', 'blocked', 'noMeter', 'oldFirmware']) {
  test(`valid content, bound to existing features (${scenario})`, async (t) => {
    const world = await createWorld({ scenario });
    t.after(() => world.stop());
    for (const language of ['en', 'fr', 'de', 'es']) {
      const content = await get(world, { language });
      assert.deepEqual(validateWidgetContent(content), [], JSON.stringify(content));
      assert.ok(content.components.length <= 8);
      assert.ok(content.components.filter((c) => c.type === 'text').length <= 2);
      const features = new Set(world.device.features.map((f) => f.external_id));
      for (const component of content.components.filter((c) => c.device_feature)) {
        assert.ok(features.has(component.device_feature), component.device_feature);
      }
    }
  });
}

test('the buttons follow the state and the settings hide them', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  const keys = (content) =>
    content.components.filter((c) => c.type === 'button').map((c) => c.action.key);
  assert.deepEqual(keys(await get(world)), ['block', 'set_current', 'one_phase']);
  assert.deepEqual(
    keys(await get(world, { settings: { show_access: false, show_current: false } })),
    ['one_phase'],
  );
  assert.deepEqual(keys(await get(world, { settings: { show_current: false } })), [
    'block',
    'one_phase',
  ]);
  const blockButton = (await get(world)).components.find((c) => c.action?.key === 'block');
  assert.equal(blockButton.action.confirm, true, 'blocking stops a charge: confirmed first');
  assert.deepEqual(keys(await get(world, { settings: { show_phases: false } })), [
    'block',
    'set_current',
  ]);

  const block = await world.fake.widgetAction('wallbox', 'block');
  assert.equal(block.success, true);
  assert.equal(block.data.message.fr, 'Charge bloquée.');
  assert.equal(world.witty.get(REG.AVAILABILITY), 0);
  assert.deepEqual(keys(await get(world)), ['allow', 'set_current', 'one_phase']);

  const current = await world.fake.widgetAction(
    'wallbox',
    'set_current',
    {},
    { values: { amps: 8 } },
  );
  assert.equal(current.success, true);
  assert.equal(world.witty.get(REG.MAX_CURRENT), 80);
  const form = (await get(world)).components.find((c) => c.action?.key === 'set_current');
  assert.equal(form.action.fields[0].default, 8);

  const tooHigh = await world.fake.widgetAction(
    'wallbox',
    'set_current',
    {},
    { values: { amps: 33 } },
  );
  assert.equal(tooHigh.success, false);
  assert.equal(tooHigh.error.fr, 'Le courant maximal doit être compris entre 6 et 32 A.');

  const phases = await world.fake.widgetAction('wallbox', 'one_phase');
  assert.equal(phases.success, true);
  assert.equal(world.witty.get(REG.ONE_PHASE), 1);
});

test('offline, then never configured: a status or a message, never an error', async (t) => {
  const world = await createWorld({ scenario: 'charging' });
  t.after(() => world.stop());
  world.witty.silent = true;
  await world.hub.cycle({ force: true });
  const content = await get(world, { language: 'fr' });
  assert.equal(content.components.find((c) => c.type === 'status').items[0].value, 'Hors ligne');

  const empty = await createWorld({ scenario: 'idle', config: { host: '' }, create: false });
  t.after(() => empty.stop());
  const message = await get(empty, { language: 'de' });
  assert.equal(message.components[0].text, 'Gib die IP-Adresse deiner witty Plus Wallbox ein.');
  const ack = await empty.fake.widgetAction('wallbox', 'allow');
  assert.equal(ack.success, false);
  assert.ok(ack.error.fr);
});

test('a wallbox not added to Gladys yet: a message instead of empty tiles', async (t) => {
  const world = await createWorld({ scenario: 'charging', create: false });
  t.after(() => world.stop());
  const content = await get(world, { language: 'fr' });
  assert.equal(
    content.components[0].text,
    'Ajoutez d’abord la borne depuis l’onglet Découverte de l’intégration.',
  );
});
