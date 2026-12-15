// -----------------------------------------------------------------------------
// One Gladys device for the witty Plus, and the states of its features.
//
// The device external id is built from the serial number the wallbox gives
// (0x1013), the MAC address when it gives none: it does not change with the IP
// address. The feature keys below are FOREVER (Gladys keys the history, the
// scenes and the dashboards on them): add new ones, never rename one.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CAT,
  DEVICE_FEATURE_TYPES as TYPES,
  DEVICE_FEATURE_UNITS as UNITS,
} from '@gladysassistant/integration-sdk';
import { MIN_CURRENT, PHASE_MODES, hardwareMaxCurrent, readings } from './witty/model.js';
import { statusFamily } from './witty/registers.js';
import { NAMES, OPTION_LABELS, statusLabel } from './i18n.js';

export const DEVICE_TYPE = 'wallbox';

/** Feature keys (the suffix of the feature external ids). */
export const FEATURE = {
  CONNECTOR_STATUS: 'connector_status',
  CHARGING_STATE: 'charging_state',
  PLUGGED: 'plugged',
  CHARGE_ON: 'charge_on',
  POWER: 'power',
  POWER_L1: 'power_l1',
  POWER_L2: 'power_l2',
  POWER_L3: 'power_l3',
  CURRENT_L1: 'current_l1',
  CURRENT_L2: 'current_l2',
  CURRENT_L3: 'current_l3',
  VOLTAGE_L1: 'voltage_l1',
  VOLTAGE_L2: 'voltage_l2',
  VOLTAGE_L3: 'voltage_l3',
  SESSION_ENERGY: 'session_energy',
  ENERGY_INDEX: 'energy_index',
  MAX_CURRENT: 'max_current',
  PHASE_MODE: 'phase_mode',
  STATUS: 'status',
  ONLINE: 'online',
};

const PHASES = ['l1', 'l2', 'l3'];
// Display bounds of a 22 kW wallbox, with margin.
const MAX_POWER_W = 25000;
const MAX_PHASE_POWER_W = 8500;
const MAX_PHASE_CURRENT_A = 40;
const MAX_VOLTAGE_V = 300;

const sensor = (extra) => ({
  read_only: true,
  has_feedback: false,
  keep_history: true,
  ...extra,
});

/** The ids of the wallbox device. */
export function wallboxIds(gladys, id) {
  return gladys.externalIds(DEVICE_TYPE, id);
}

/** The platform id of a wallbox: its serial number, else its MAC address. */
export function platformId(identity) {
  if (identity.serial) {
    return identity.serial.replace(/[^A-Za-z0-9_-]/g, '_');
  }
  if (identity.mac) {
    return `mac-${identity.mac.replace(/:/g, '')}`;
  }
  return null;
}

/** The name proposed in the Discovery tab (the user renames it in Gladys). */
export function deviceName() {
  return 'Hager witty Plus';
}

/**
 * The device of the wallbox.
 * @param {object} gladys
 * @param {{ id: string, identity: object, snapshot: object, host: string }} wallbox
 * @param {{ language: string, poll_interval: string }} config
 */
export function buildDevice(gladys, wallbox, config) {
  const ids = wallboxIds(gladys, wallbox.id);
  const names = NAMES[config.language] ?? NAMES.fr;
  const labels = OPTION_LABELS[config.language] ?? OPTION_LABELS.fr;
  const feature = (key, definition) => ({
    name: names[key],
    external_id: ids.feature(key),
    ...definition,
  });

  const features = [
    feature(
      FEATURE.CONNECTOR_STATUS,
      sensor({
        category: CAT.CHARGING_STATION,
        type: TYPES.CHARGING_STATION.CONNECTOR_STATUS,
        min: 0,
        max: 4,
      }),
    ),
    feature(
      FEATURE.CHARGING_STATE,
      sensor({
        category: CAT.CHARGING_STATION,
        type: TYPES.CHARGING_STATION.CHARGING_STATE,
        min: 0,
        max: 5,
      }),
    ),
    feature(
      FEATURE.PLUGGED,
      sensor({
        category: CAT.ELECTRICAL_VEHICLE_CHARGE,
        type: TYPES.ELECTRICAL_VEHICLE_CHARGE.PLUGGED,
        min: 0,
        max: 1,
      }),
    ),
    // EVCS availability (0x3020): 0 locks the whole wallbox (red display).
    feature(FEATURE.CHARGE_ON, {
      category: CAT.ELECTRICAL_VEHICLE_CHARGE,
      type: TYPES.ELECTRICAL_VEHICLE_CHARGE.CHARGE_ON,
      min: 0,
      max: 1,
      read_only: false,
      has_feedback: true,
      keep_history: true,
    }),
    feature(
      FEATURE.POWER,
      sensor({
        category: CAT.ENERGY_SENSOR,
        type: TYPES.ENERGY_SENSOR.POWER,
        unit: UNITS.WATT,
        min: 0,
        max: MAX_POWER_W,
      }),
    ),
    ...PHASES.map((phase) =>
      feature(
        `power_${phase}`,
        sensor({
          category: CAT.ENERGY_SENSOR,
          type: TYPES.ENERGY_SENSOR.POWER,
          unit: UNITS.WATT,
          min: 0,
          max: MAX_PHASE_POWER_W,
        }),
      ),
    ),
    ...PHASES.map((phase) =>
      feature(
        `current_${phase}`,
        sensor({
          category: CAT.ENERGY_SENSOR,
          type: TYPES.ENERGY_SENSOR.CURRENT,
          unit: UNITS.AMPERE,
          min: 0,
          max: MAX_PHASE_CURRENT_A,
        }),
      ),
    ),
    ...PHASES.map((phase) =>
      feature(
        `voltage_${phase}`,
        sensor({
          category: CAT.ENERGY_SENSOR,
          type: TYPES.ENERGY_SENSOR.VOLTAGE,
          unit: UNITS.VOLT,
          min: 0,
          max: MAX_VOLTAGE_V,
        }),
      ),
    ),
    // Not an energy-sensor: Gladys' energy monitoring turns every
    // energy-sensor feature into a meter, and this one restarts at 0 with
    // every session.
    feature(
      FEATURE.SESSION_ENERGY,
      sensor({
        category: CAT.ELECTRICAL_VEHICLE_CHARGE,
        type: TYPES.ELECTRICAL_VEHICLE_CHARGE.LAST_CHARGE_ENERGY_ADDED,
        unit: UNITS.KILOWATT_HOUR,
        min: 0,
        max: 1000,
      }),
    ),
    // The index kept by the integration (src/energy.js): Gladys 5.2 computes
    // the consumption per 30 minutes (and its cost) from it.
    feature(
      FEATURE.ENERGY_INDEX,
      sensor({
        category: CAT.ENERGY_SENSOR,
        type: TYPES.ENERGY_SENSOR.INDEX,
        unit: UNITS.KILOWATT_HOUR,
        min: 0,
        max: 10000000,
      }),
    ),
    feature(FEATURE.MAX_CURRENT, {
      category: CAT.ELECTRICAL_VEHICLE_CHARGE,
      type: TYPES.ELECTRICAL_VEHICLE_CHARGE.TARGET_CURRENT,
      unit: UNITS.AMPERE,
      min: MIN_CURRENT,
      max: hardwareMaxCurrent(wallbox.snapshot),
      read_only: false,
      has_feedback: true,
      keep_history: true,
    }),
    feature(FEATURE.PHASE_MODE, {
      category: CAT.TEXT,
      type: TYPES.TEXT.SELECT,
      min: 0,
      max: 0,
      read_only: false,
      has_feedback: true,
      keep_history: true,
      supported_options: Object.keys(PHASE_MODES).map((value, index) => ({
        value,
        label: labels[value],
        sort_order: index,
      })),
    }),
    feature(
      FEATURE.STATUS,
      sensor({
        category: CAT.TEXT,
        type: TYPES.TEXT.TEXT,
        min: 0,
        max: 0,
      }),
    ),
    feature(
      FEATURE.ONLINE,
      sensor({
        category: CAT.INPUT,
        type: TYPES.INPUT.BINARY,
        min: 0,
        max: 1,
      }),
    ),
  ];

  const params = [
    { name: 'HOST', value: wallbox.host },
    { name: 'FIRMWARE', value: wallbox.identity.firmware },
  ];
  if (wallbox.identity.serial) {
    params.push({ name: 'SERIAL', value: wallbox.identity.serial });
  }

  return {
    name: deviceName(wallbox),
    external_id: ids.device,
    model: wallbox.identity.product || 'witty Plus',
    should_poll: true,
    poll_frequency: Number(config.poll_interval) * 1000,
    params,
    features,
  };
}

/**
 * The states of a wallbox that answered.
 * @param {number|null} energyIndexKwh the integration's index (src/energy.js)
 * @returns {{ device_feature_external_id: string, state?: number, text?: string }[]}
 */
export function statesFor(gladys, wallbox, language, energyIndexKwh) {
  const ids = wallboxIds(gladys, wallbox.id);
  const r = readings(wallbox.snapshot);
  const states = [];
  const number = (key, value) => {
    if (Number.isFinite(value)) {
      states.push({ device_feature_external_id: ids.feature(key), state: value });
    }
  };
  const text = (key, value) => {
    if (typeof value === 'string' && value !== '') {
      states.push({ device_feature_external_id: ids.feature(key), text: value });
    }
  };
  number(FEATURE.CONNECTOR_STATUS, r.connectorStatus);
  number(FEATURE.CHARGING_STATE, r.chargingState);
  number(FEATURE.PLUGGED, r.plugged);
  number(FEATURE.CHARGE_ON, r.available);
  number(FEATURE.POWER, r.power);
  PHASES.forEach((phase, index) => {
    // A phase power is never negative on a wallbox; a missing phase reads 0.
    number(
      `power_${phase}`,
      Number.isFinite(r.phasePower[index]) ? Math.max(0, r.phasePower[index]) : null,
    );
    number(`current_${phase}`, r.current[index]);
    number(`voltage_${phase}`, r.voltage[index]);
  });
  number(FEATURE.SESSION_ENERGY, r.sessionKwh);
  number(FEATURE.ENERGY_INDEX, energyIndexKwh);
  number(FEATURE.MAX_CURRENT, r.maxCurrent);
  text(FEATURE.PHASE_MODE, r.phaseMode);
  if (r.status !== null) {
    text(FEATURE.STATUS, statusLabel(language, r.status, statusFamily(r.status)));
  }
  number(FEATURE.ONLINE, 1);
  return states;
}

/**
 * The states of a wallbox that stopped answering: offline and unavailable.
 * The other values keep their last reading (the date tells how old it is).
 */
export function offlineStates(gladys, id, language) {
  const ids = wallboxIds(gladys, id);
  return [
    { device_feature_external_id: ids.feature(FEATURE.ONLINE), state: 0 },
    { device_feature_external_id: ids.feature(FEATURE.CONNECTOR_STATUS), state: 3 },
    // A scene on "charging" must not stay true on a wallbox that vanished.
    { device_feature_external_id: ids.feature(FEATURE.CHARGING_STATE), state: 4 },
    { device_feature_external_id: ids.feature(FEATURE.POWER), state: 0 },
    {
      device_feature_external_id: ids.feature(FEATURE.STATUS),
      text: statusLabel(language, null, 'offline'),
    },
  ];
}
