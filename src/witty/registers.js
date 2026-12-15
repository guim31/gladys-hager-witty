// -----------------------------------------------------------------------------
// The Modbus TCP register map of the Hager witty Plus, from Hager's
// "WittyPlus ModbusTCP server developer's Guide" v1.0.1 (October 2025), and
// the pure decoding of the blocks the integration reads. Holding registers,
// unit id 1, port 502, big-endian words (Modbus), the high word first for
// 32- and 64-bit values.
//
// The reads only cover documented addresses, in small blocks: a register the
// guide does not list (0x3015-0x301D, 0x3024...) may answer "illegal data
// address" and fail the whole read.
// -----------------------------------------------------------------------------

/** Holding register addresses (the hexadecimal addresses of the guide). */
export const REG = {
  MODBUS_VERSION: 0x1001,
  PRODUCT_REFERENCE: 0x1003, // 16 registers, string
  SERIAL: 0x1013, // 16 registers, string ("unique identifier of the wallbox")
  FIRMWARE: 0x1023, // 3 registers
  MAC: 0x2000, // 3 registers
  TIME_VALID: 0x3005,
  HARDWARE_MAX_CURRENT: 0x3006, // A
  CABLE_MAX_CURRENT: 0x3007, // A, from the cable's PP resistor
  CP_STATE: 0x3008, // string, IEC 61851 (A1 ... F)
  PWM: 0x3009, // %
  CURRENT_L1: 0x300a, // int16, 0.1 A
  VOLTAGE_L1: 0x300d, // uint16, 0.1 V
  POWER_L1: 0x3010, // int16, W
  POWER_TOTAL: 0x3013, // int32, W
  MAX_CURRENT: 0x301e, // R/W, 0.1 A (0-320)
  FALLBACK_CURRENT: 0x301f, // R/W, 0.1 A
  AVAILABILITY: 0x3020, // R/W, 0 = not available, 1 = available
  FALLBACK_AVAILABILITY: 0x3021,
  ONE_PHASE: 0x3022, // R/W, 0 = three phases, 1 = one phase only
  FALLBACK_ONE_PHASE: 0x3023,
  STATUS: 0x302b, // uint32
  SESSION_ENERGY: 0x5000, // uint32, Wh
  SESSION_START: 0x5002, // uint64, Unix seconds
  SESSION_STOP: 0x5006, // uint64, Unix seconds
  SESSION_CHARGE_DURATION: 0x500a, // 2 registers, seconds in state C
  SESSION_STOP_REASON: 0x5013,
  SESSION_STATE: 0x5014, // 0 = none, 1 = running, 2 = ended
};

/** The blocks read at every refresh: [first address, count]. */
export const BLOCKS = {
  identity: [REG.PRODUCT_REFERENCE, 35], // 0x1003-0x1025: reference, serial, firmware
  mac: [REG.MAC, 3],
  measures: [REG.TIME_VALID, 16], // 0x3005-0x3014
  controls: [REG.MAX_CURRENT, 6], // 0x301E-0x3023
  status: [REG.STATUS, 2], // 0x302B-0x302C
  session: [REG.SESSION_ENERGY, 21], // 0x5000-0x5014
};

/** The CP states of IEC 61851, as the guide lists them. */
export const CP_STATES = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2', 'E', 'F'];

/** Session state (0x5014). */
export const SESSION_STATE = { NONE: 0, RUNNING: 1, ENDED: 2 };

/** Wallbox status families (0x302B, high bits). */
export const STATUS = {
  NO_ERROR: 0x00000000,
  IDLE: 0x00000100,
  WAIT_EV_UNPLUG: 0x00000202,
  CHARGE_FINISHED: 0x00000800,
  UNKNOWN: 0xffffffff,
};

/** The family of a wallbox status: idle, waiting, paused, charging, finished, reserved, error. */
export function statusFamily(code) {
  if (code === null || code === undefined || code === STATUS.UNKNOWN) {
    return 'unknown';
  }
  if (code >= 0xf0000000) {
    return 'error';
  }
  switch (code & 0xffffff00) {
    case 0x000:
    case 0x100:
      return 'idle';
    case 0x200:
      return 'waiting';
    case 0x400:
      return 'paused';
    case 0x600:
      return 'charging';
    case 0x800:
      return 'finished';
    case 0x1000:
      return 'reserved';
    default:
      return 'unknown';
  }
}

// --- Word decoding ---------------------------------------------------------------

const INVALID_INT16 = 0x7fff;

/** Signed 16-bit value; null for the "invalid measure" marker 0x7FFF. */
export function int16(word) {
  if (word === INVALID_INT16 || word === 0x8000) {
    return null;
  }
  return word >= 0x8000 ? word - 0x10000 : word;
}

/** Unsigned 16-bit value; null for 0xFFFF (not measured). */
export function uint16(word) {
  return word === 0xffff ? null : word;
}

export function uint32(high, low) {
  return high * 0x10000 + low;
}

/** Signed 32-bit value; null for the invalid markers. */
export function int32(high, low) {
  const value = uint32(high, low);
  if (value === 0x7fffffff || value === 0x80000000) {
    return null;
  }
  return value >= 0x80000000 ? value - 0x100000000 : value;
}

/** Unsigned 64-bit value of four words (seconds: always far below 2^53). */
export function uint64(words) {
  return words.reduce((total, word) => total * 0x10000 + word, 0);
}

/** A string register block: two ASCII characters per word, NULs dropped, trimmed. */
export function string(words) {
  const bytes = [];
  for (const word of words) {
    bytes.push(word >> 8, word & 0xff);
  }
  return String.fromCharCode(...bytes.filter((b) => b >= 0x20 && b < 0x7f)).trim();
}

/**
 * The CP state of register 0x3008, typed "string" on one register: two ASCII
 * characters ("A1" = 0x4131, "F" = 0x4600 or 0x0046). Should a firmware answer
 * the index of the guide's list instead (0 = A1 ... 9 = F), it is read as such.
 * @returns {string|null}
 */
export function cpState(word) {
  const text = string([word]).toUpperCase();
  if (CP_STATES.includes(text)) {
    return text;
  }
  // 0 is no answer rather than "A1": only 1..9 are taken as an index.
  if (word > 0 && word < CP_STATES.length) {
    return CP_STATES[word];
  }
  return null;
}

/** Firmware "major.minor.revision.build" of the 3 registers at 0x1023. */
export function firmware([r0, r1, r2]) {
  const build = ((r1 & 0xff) << 8) | (r2 >> 8);
  return `${r0 >> 8}.${r0 & 0xff}.${r1 >> 8}.${build}`;
}

/** "02:00:00:aa:bb:cc" of the 3 registers at 0x2000. */
export function mac(words) {
  return words
    .flatMap((word) => [word >> 8, word & 0xff])
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join(':');
}

const tenths = (value) => (value === null ? null : Math.round(value) / 10);

// --- Blocks ------------------------------------------------------------------------

/** 0x1003-0x1025. */
export function decodeIdentity(words) {
  return {
    product: string(words.slice(0, 16)),
    serial: string(words.slice(16, 32)),
    firmware: firmware(words.slice(32, 35)),
  };
}

/** 0x3005-0x3014. */
export function decodeMeasures(w) {
  return {
    timeValid: w[0] === 1,
    hardwareMaxCurrent: uint16(w[1]),
    cableMaxCurrent: uint16(w[2]),
    cp: cpState(w[3]),
    pwm: uint16(w[4]),
    current: [tenths(int16(w[5])), tenths(int16(w[6])), tenths(int16(w[7]))],
    voltage: [tenths(uint16(w[8])), tenths(uint16(w[9])), tenths(uint16(w[10]))],
    power: [int16(w[11]), int16(w[12]), int16(w[13])],
    powerTotal: int32(w[14], w[15]),
  };
}

/** 0x301E-0x3023. */
export function decodeControls(w) {
  return {
    maxCurrent: tenths(uint16(w[0])),
    fallbackCurrent: tenths(uint16(w[1])),
    available: w[2] === 1 ? 1 : w[2] === 0 ? 0 : null,
    fallbackAvailable: w[3] === 1 ? 1 : w[3] === 0 ? 0 : null,
    onePhase: w[4] === 1 ? 1 : w[4] === 0 ? 0 : null,
    fallbackOnePhase: w[5] === 1 ? 1 : w[5] === 0 ? 0 : null,
  };
}

/** 0x302B-0x302C. */
export function decodeStatus(w) {
  return uint32(w[0], w[1]);
}

/**
 * The session energy, or null for 0xFFFFFFFF (no value) and anything beyond
 * 1000 kWh: no session reaches it (22 kW for 45 hours), a garbled read could.
 */
export function sessionEnergy(wh) {
  return wh === 0xffffffff || wh > 1_000_000 ? null : wh;
}

/** 0x5000-0x5014. */
export function decodeSession(w) {
  return {
    energyWh: sessionEnergy(uint32(w[0], w[1])),
    start: uint64(w.slice(2, 6)),
    stop: uint64(w.slice(6, 10)),
    chargeSeconds: uint32(w[10], w[11]),
    stopReason: w[19],
    state: w[20],
  };
}
