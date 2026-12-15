import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig } from '../src/config.js';

test('defaults: port 502, unit id 1, 10 s, French', () => {
  assert.deepEqual(normalizeConfig({}), { ...DEFAULT_CONFIG, invalidHost: null });
});

test('the address forgives a scheme, a slash and a port', () => {
  const config = normalizeConfig({ host: ' http://Witty.local:1502/ ', port: 502 });
  assert.equal(config.host, 'witty.local');
  assert.equal(config.port, 1502);
});

test('invalid values fall back, and an address with credentials is never echoed', () => {
  const config = normalizeConfig({
    host: 'user:pass@192.0.2.20',
    port: '70000',
    unit_id: 'x',
    poll_interval: '300',
    language: 'it',
  });
  assert.equal(config.host, '');
  assert.equal(config.invalidHost, '***');
  assert.equal(config.port, 502);
  assert.equal(config.unit_id, 1);
  assert.equal(config.poll_interval, '10');
  assert.equal(config.language, 'fr');
});
