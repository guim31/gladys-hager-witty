// -----------------------------------------------------------------------------
// The witty Plus over Modbus TCP: identity, one snapshot of the live values,
// and the three documented commands (maximum current, availability, phases),
// each read back.
// -----------------------------------------------------------------------------

import { ModbusConnection, isUnreachable } from '../modbus/connection.js';
import { ModbusException } from '../modbus/frames.js';
import {
  BLOCKS,
  REG,
  decodeControls,
  decodeIdentity,
  decodeMeasures,
  decodeSession,
  decodeStatus,
  mac,
} from './registers.js';

/** Why the wallbox could not be read or written, for the user messages. */
export class WittyError extends Error {
  /**
   * @param {'unreachable'|'refused'|'not_applied'} kind
   * @param {string} message English, for the logs (no secret: host and port only)
   */
  constructor(kind, message, { cause } = {}) {
    super(message, { cause });
    this.name = 'WittyError';
    this.kind = kind;
  }
}

/** A refused block is asked again after an hour (a firmware update, a hiccup). */
const RETRY_UNSUPPORTED_MS = 60 * 60 * 1000;

/** A block the firmware does not serve ("illegal data address" or "value"). */
const isUnsupported = (err) => err instanceof ModbusException && (err.code === 2 || err.code === 3);

function wrap(err, label) {
  if (err instanceof WittyError) {
    return err;
  }
  if (isUnreachable(err)) {
    return new WittyError('unreachable', err.message, { cause: err });
  }
  if (err instanceof ModbusException) {
    return new WittyError('refused', `${label}: ${err.message}`, { cause: err });
  }
  return new WittyError('unreachable', `${label}: ${err.message}`, { cause: err });
}

export class WittyClient {
  /**
   * @param {object} options
   * @param {string} options.host
   * @param {number} options.port
   * @param {number} options.unitId
   * @param {number} [options.timeoutMs]
   * @param {Function} [options.createSocket] test seam
   * @param {() => number} [options.now]
   */
  constructor({ host, port, unitId, timeoutMs = 3000, createSocket, now = () => Date.now() }) {
    this.unitId = unitId;
    this.now = now;
    this.connection = new ModbusConnection({
      host,
      port,
      timeoutMs,
      now,
      ...(createSocket ? { createSocket } : {}),
    });
    /** Block → when the firmware refused it: not asked again for an hour. */
    this.unsupported = new Map();
  }

  get label() {
    return this.connection.label;
  }

  async readBlock(name) {
    const [address, count] = BLOCKS[name];
    return this.connection.read(this.unitId, address, count);
  }

  /** A block that may be missing on some firmware: null when refused. */
  async readOptional(name) {
    const refusedAt = this.unsupported.get(name);
    if (refusedAt !== undefined && this.now() - refusedAt < RETRY_UNSUPPORTED_MS) {
      return null;
    }
    try {
      const words = await this.readBlock(name);
      this.unsupported.delete(name);
      return words;
    } catch (err) {
      if (isUnsupported(err)) {
        this.unsupported.set(name, this.now());
        return null;
      }
      throw err;
    }
  }

  /**
   * Reference, serial, firmware, and the MAC address as a fallback id.
   * @returns {Promise<{ product: string, serial: string, firmware: string, mac: string|null }>}
   */
  async readIdentity() {
    try {
      const identity = decodeIdentity(await this.readBlock('identity'));
      const macWords = await this.readOptional('mac');
      return { ...identity, mac: macWords ? mac(macWords) : null };
    } catch (err) {
      throw wrap(err, 'Reading the identity');
    }
  }

  /**
   * One read of everything the integration shows. A block the firmware
   * refuses is null; an unreachable wallbox throws.
   */
  async readSnapshot() {
    try {
      const measures = await this.readBlock('measures');
      const controls = await this.readOptional('controls');
      const status = await this.readOptional('status');
      const session = await this.readOptional('session');
      return {
        measures: decodeMeasures(measures),
        controls: controls ? decodeControls(controls) : null,
        status: status ? decodeStatus(status) : null,
        session: session ? decodeSession(session) : null,
      };
    } catch (err) {
      throw wrap(err, 'Reading the wallbox');
    }
  }

  /** Write one register, then read it back: the wallbox may clamp or ignore it. */
  async writeChecked(address, word, label) {
    let readBack;
    try {
      await this.connection.writeRegisters(this.unitId, address, [word]);
      [readBack] = await this.connection.read(this.unitId, address, 1);
    } catch (err) {
      throw wrap(err, label);
    }
    if (readBack !== word) {
      throw new WittyError('not_applied', `${label}: wrote ${word}, read back ${readBack}`);
    }
  }

  /** Maximum charging current, in amperes (0.1 A resolution, 0 to 32 A). */
  setMaxCurrent(amps) {
    return this.writeChecked(REG.MAX_CURRENT, Math.round(amps * 10), 'Maximum current');
  }

  /** EVCS availability: 1 lets the wallbox charge, 0 locks it (red HMI). */
  setAvailable(available) {
    return this.writeChecked(REG.AVAILABILITY, available ? 1 : 0, 'Availability');
  }

  /** Switch3to1: 1 charges on one phase only, 0 on three phases. */
  setOnePhase(onePhase) {
    return this.writeChecked(REG.ONE_PHASE, onePhase ? 1 : 0, 'Phases');
  }

  close() {
    this.connection.close();
  }
}
