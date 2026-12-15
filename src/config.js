// -----------------------------------------------------------------------------
// Integration configuration.
//
// Filled in by the user in Gladys, from the `config_schema` of
// `gladys-assistant-integration.json`. The defaults MUST match the manifest
// `default` values (test/manifest.test.js checks it).
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

/**
 * Refresh intervals offered by the form, in seconds (manifest select values).
 * No longer than 30 s: the witty Plus applies its fallback values when the
 * Modbus link times out, and its guide does not say after how long.
 */
export const POLL_INTERVALS = ['10', '15', '30'];

export const DEFAULT_CONFIG = {
  host: '',
  port: 502,
  unit_id: 1,
  poll_interval: '10',
  language: 'fr',
};

// An IPv4 address or a host name. No scheme, no path, no credentials.
const HOST_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;

function integer(value, min, max, fallback) {
  const number = Number(String(value ?? '').trim());
  return Number.isInteger(number) && number >= min && number <= max ? number : fallback;
}

/**
 * Merge the user config with the defaults and derive what the code uses.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const merged = { ...DEFAULT_CONFIG, ...(raw ?? {}) };
  // Forgive a pasted "http://", a trailing "/" or ":502".
  let host = String(merged.host ?? '')
    .trim()
    .replace(/^[a-z]+:\/\//i, '')
    .replace(/\/+$/, '');
  let port = integer(merged.port, 1, 65535, DEFAULT_CONFIG.port);
  const withPort = host.match(/^(.*):(\d{1,5})$/);
  if (withPort) {
    host = withPort[1];
    port = integer(withPort[2], 1, 65535, port);
  }
  const valid = host === '' || HOST_PATTERN.test(host);
  return {
    host: valid ? host.toLowerCase() : '',
    invalidHost: valid ? null : host.includes('@') ? '***' : host,
    port,
    unit_id: integer(merged.unit_id, 0, 255, DEFAULT_CONFIG.unit_id),
    poll_interval: POLL_INTERVALS.includes(String(merged.poll_interval))
      ? String(merged.poll_interval)
      : DEFAULT_CONFIG.poll_interval,
    language: LANGUAGES.includes(merged.language) ? merged.language : DEFAULT_CONFIG.language,
  };
}

/** The refresh interval, in milliseconds. */
export function pollIntervalMs(config) {
  return Number(config.poll_interval) * 1000;
}

export function isConfigured(config) {
  return config.host !== '';
}
