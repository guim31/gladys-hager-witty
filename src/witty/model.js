// -----------------------------------------------------------------------------
// From a witty Plus snapshot (src/witty/client.js) to the values Gladys shows.
// Pure functions.
//
// The wallbox describes the vehicle with the IEC 61851 CP state (A: no car,
// B: plugged, C/D: drawing current; 1 = no PWM offered, 2 = PWM offered;
// E/F: no power or fault) and its own status register (0x302B). Gladys (5.2)
// describes a charging station with two enums aligned on OCPP, documented in
// server/utils/constants.js:
//
//   CP / status             connector      charging state
//   A1, A2                  AVAILABLE      IDLE           (UNAVAILABLE when locked)
//   B/C1/D1, paused 0x04xx  OCCUPIED       PAUSED_BY_CHARGER (SuspendedEVSE)
//   B, unplug me (0x0202)   OCCUPIED       IDLE           (session over)
//   B2                      OCCUPIED       PAUSED_BY_VEHICLE (SuspendedEV)
//   B1, waiting (0x02xx)    OCCUPIED       EV_CONNECTED   (OCPP Preparing)
//   B1, C1, D1 otherwise    OCCUPIED       PAUSED_BY_CHARGER
//   C2, D2                  OCCUPIED       CHARGING
//   E, F                    UNAVAILABLE    IDLE
//   status 0xF0000000+      FAULTED        IDLE
// -----------------------------------------------------------------------------

import { SESSION_STATE, STATUS, statusFamily } from './registers.js';

/** Gladys CHARGING_STATION_CONNECTOR_STATUS (server/utils/constants.js, 5.2). */
export const CONNECTOR_STATUS = {
  AVAILABLE: 0,
  OCCUPIED: 1,
  RESERVED: 2,
  UNAVAILABLE: 3,
  FAULTED: 4,
};

/** Gladys CHARGING_STATION_CHARGING_STATE (server/utils/constants.js, 5.2). */
export const CHARGING_STATE = {
  CHARGING: 0,
  EV_CONNECTED: 1,
  PAUSED_BY_VEHICLE: 2,
  PAUSED_BY_CHARGER: 3,
  IDLE: 4,
};

/** The lowest current an EV accepts (IEC 61851). */
export const MIN_CURRENT = 6;
/** The guide's range of the maximum current register: 0-32 A. */
export const MAX_CURRENT = 32;

/** Phase options of the text/select feature, by register value. */
export const PHASE_MODES = { three: 0, one: 1 };

const letter = (cp) => (typeof cp === 'string' ? cp[0] : null);

/** The car is plugged in, whatever it does. */
export function isPlugged(cp) {
  return ['B', 'C', 'D'].includes(letter(cp));
}

/** The car draws current (CP state C2 or D2). */
export function isCharging(cp) {
  return cp === 'C2' || cp === 'D2';
}

/**
 * The highest current Gladys offers: the hardware limit of the wallbox
 * (coding wheel), 32 A when it does not say.
 */
export function hardwareMaxCurrent(snapshot) {
  const limit = snapshot?.measures?.hardwareMaxCurrent;
  return Number.isFinite(limit) && limit >= MIN_CURRENT && limit <= MAX_CURRENT
    ? limit
    : MAX_CURRENT;
}

export function connectorStatus(snapshot) {
  const { cp } = snapshot.measures;
  if (statusFamily(snapshot.status) === 'error') {
    return CONNECTOR_STATUS.FAULTED;
  }
  if (statusFamily(snapshot.status) === 'reserved' && !isPlugged(cp)) {
    return CONNECTOR_STATUS.RESERVED;
  }
  if (isPlugged(cp)) {
    return CONNECTOR_STATUS.OCCUPIED;
  }
  if (letter(cp) === 'A') {
    return snapshot.controls?.available === 0
      ? CONNECTOR_STATUS.UNAVAILABLE
      : CONNECTOR_STATUS.AVAILABLE;
  }
  return CONNECTOR_STATUS.UNAVAILABLE;
}

export function chargingState(snapshot) {
  const { cp } = snapshot.measures;
  if (isCharging(cp)) {
    return CHARGING_STATE.CHARGING;
  }
  if (!isPlugged(cp)) {
    return CHARGING_STATE.IDLE;
  }
  const family = statusFamily(snapshot.status);
  if (snapshot.status === STATUS.WAIT_EV_UNPLUG) {
    return CHARGING_STATE.IDLE; // the session is over, the cable still in
  }
  if (family === 'paused' || family === 'error') {
    return CHARGING_STATE.PAUSED_BY_CHARGER; // solar, tariff, load shedding...
  }
  if (cp === 'B2') {
    return CHARGING_STATE.PAUSED_BY_VEHICLE;
  }
  if (family === 'waiting') {
    return CHARGING_STATE.EV_CONNECTED;
  }
  return CHARGING_STATE.PAUSED_BY_CHARGER;
}

/**
 * The charging power: the global power of the wallbox, or the sum of the
 * phases when it is not measured. Never negative (the witty does not
 * discharge a car).
 */
export function totalPower(measures) {
  if (Number.isFinite(measures.powerTotal)) {
    return Math.max(0, measures.powerTotal);
  }
  const phases = measures.power.filter(Number.isFinite);
  return phases.length > 0
    ? Math.max(
        0,
        phases.reduce((sum, p) => sum + p, 0),
      )
    : null;
}

/** Whether a session is running (session register, or the CP state without it). */
export function sessionRunning(snapshot) {
  if (snapshot.session) {
    return snapshot.session.state === SESSION_STATE.RUNNING;
  }
  return isPlugged(snapshot.measures.cp);
}

/**
 * Everything Gladys shows, read from one snapshot. A value the wallbox does
 * not give is null (and not published).
 */
export function readings(snapshot) {
  const { measures, controls, session } = snapshot;
  const round = (value, digits) =>
    Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : null;
  return {
    cp: measures.cp,
    connectorStatus: connectorStatus(snapshot),
    chargingState: chargingState(snapshot),
    plugged: measures.cp === null ? null : isPlugged(measures.cp) ? 1 : 0,
    power: totalPower(measures),
    phasePower: measures.power,
    current: measures.current,
    voltage: measures.voltage,
    sessionKwh: session && session.energyWh !== null ? round(session.energyWh / 1000, 3) : null,
    maxCurrent: controls?.maxCurrent ?? null,
    available: controls?.available ?? null,
    phaseMode: controls?.onePhase === 1 ? 'one' : controls?.onePhase === 0 ? 'three' : null,
    status: snapshot.status,
  };
}
