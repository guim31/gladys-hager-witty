// -----------------------------------------------------------------------------
// A fake witty Plus: a real Modbus TCP server (node:net) serving the register
// map of Hager's guide, filled from the scenarios of
// test/fixtures/witty-scenarios.json (values as the wallbox would hold them,
// encoded here the way the guide types them).
//
// Like the wallbox: one unit id (1 by default), function codes 3, 6 and 16,
// "illegal data address" (exception 2) outside the documented registers,
// and the R/W registers keep what is written — unless told to ignore it.
// -----------------------------------------------------------------------------

import net from 'node:net';
import { readFileSync } from 'node:fs';
import { REG } from '../../src/witty/registers.js';

export const SCENARIOS = JSON.parse(
  readFileSync(new URL('../fixtures/witty-scenarios.json', import.meta.url), 'utf8'),
);

/** Two ASCII characters per register, NUL padded. */
function stringWords(text, count) {
  const words = [];
  for (let i = 0; i < count; i += 1) {
    const a = text.charCodeAt(i * 2) || 0;
    const b = text.charCodeAt(i * 2 + 1) || 0;
    words.push((a << 8) | b);
  }
  return words;
}

const u16 = (value) => (value === null ? 0xffff : value & 0xffff);
const i16 = (value) => (value === null ? 0x7fff : value & 0xffff);
const split32 = (value) => [Math.floor(value / 0x10000) & 0xffff, value & 0xffff];
const split64 = (value) => [0, 0, ...split32(value)];
const tenth = (value) => (value === null ? null : Math.round(value * 10));

/**
 * The register map of a scenario: address → word.
 * @param {object} s a scenario of witty-scenarios.json
 */
export function registersOf(s) {
  const map = new Map();
  const put = (address, words) => words.forEach((word, i) => map.set(address + i, word));
  put(REG.MODBUS_VERSION, [1]);
  put(REG.PRODUCT_REFERENCE, stringWords(s.product, 16));
  put(REG.SERIAL, stringWords(s.serial, 16));
  const [major, minor, revision, build] = s.firmware.split('.').map(Number);
  put(REG.FIRMWARE, [(major << 8) | minor, (revision << 8) | (build >> 8), (build & 0xff) << 8]);
  put(
    REG.MAC,
    s.mac.split(':').reduce((words, byte, i) => {
      if (i % 2 === 0) words.push(parseInt(byte, 16) << 8);
      else words[words.length - 1] |= parseInt(byte, 16);
      return words;
    }, []),
  );
  put(REG.TIME_VALID, [s.time_valid ? 1 : 0]);
  put(REG.HARDWARE_MAX_CURRENT, [s.hardware_max_current]);
  put(REG.CABLE_MAX_CURRENT, [s.cable_max_current]);
  put(REG.CP_STATE, stringWords(s.cp, 1));
  put(REG.PWM, [s.pwm]);
  put(
    REG.CURRENT_L1,
    s.current.map((a) => i16(tenth(a))),
  );
  put(
    REG.VOLTAGE_L1,
    s.voltage.map((v) => u16(tenth(v))),
  );
  put(
    REG.POWER_L1,
    s.power.map((p) => i16(p)),
  );
  put(REG.POWER_TOTAL, s.power_total === null ? [0x7fff, 0xffff] : split32(s.power_total));
  put(REG.MAX_CURRENT, [tenth(s.max_current), tenth(s.fallback_current)]);
  put(REG.AVAILABILITY, [s.available, s.fallback_available]);
  put(REG.ONE_PHASE, [s.one_phase, s.fallback_one_phase]);
  put(0x3025, [s.cable_lock]);
  put(0x3026, [0]);
  put(REG.STATUS, split32(parseInt(s.status, 16)));
  if (s.session) {
    put(REG.SESSION_ENERGY, split32(s.session.energy_wh));
    put(REG.SESSION_START, split64(s.session.start));
    put(REG.SESSION_STOP, split64(s.session.stop));
    put(REG.SESSION_CHARGE_DURATION, split32(s.session.charge_seconds));
    put(0x500c, [4, 0, 0, 0, 0, 0, 0]); // badge size, badge (none)
    put(0x5012, [0]);
    put(REG.SESSION_STOP_REASON, [s.session.stop_reason]);
    put(REG.SESSION_STATE, [s.session.state]);
  }
  return map;
}

const WRITABLE = new Set([
  REG.MAX_CURRENT,
  REG.FALLBACK_CURRENT,
  REG.AVAILABILITY,
  REG.FALLBACK_AVAILABILITY,
  REG.ONE_PHASE,
  REG.FALLBACK_ONE_PHASE,
  0x3026,
  0x400b,
]);

/**
 * Start a fake wallbox on 127.0.0.1, on a free port.
 * @param {object} scenario
 * @param {{ unitId?: number }} [options]
 */
export async function startFakeWitty(scenario, { unitId = 1 } = {}) {
  const fake = {
    registers: registersOf(scenario),
    unitId,
    /** Every request: { fc, address, count|values }. */
    requests: [],
    /** Addresses whose writes are acknowledged but not kept. */
    ignoreWrites: new Set(),
    /** Answer nothing (a frozen wallbox). */
    silent: false,
    sockets: new Set(),
    connections: 0,
    host: '127.0.0.1',
    port: 0,
    /** Replace the values with another scenario (the car moved on). */
    load(next) {
      this.registers = registersOf(next);
    },
    set(address, word) {
      this.registers.set(address, word);
    },
    get(address) {
      return this.registers.get(address);
    },
    /** Drop every open connection (the wallbox reboots). */
    dropConnections() {
      for (const socket of this.sockets) {
        socket.destroy();
      }
    },
    close() {
      this.dropConnections();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };

  const exception = (fc, code) => Buffer.from([fc | 0x80, code]);

  function handle(unit, pdu) {
    const fc = pdu[0];
    if (unit !== fake.unitId) {
      return exception(fc, 11); // like a gateway: no device behind that unit id
    }
    const address = pdu.readUInt16BE(1);
    if (fc === 3) {
      const count = pdu.readUInt16BE(3);
      fake.requests.push({ fc, address, count });
      const out = Buffer.alloc(2 + count * 2);
      out[0] = 3;
      out[1] = count * 2;
      for (let i = 0; i < count; i += 1) {
        if (!fake.registers.has(address + i)) {
          return exception(fc, 2);
        }
        out.writeUInt16BE(fake.registers.get(address + i), 2 + i * 2);
      }
      return out;
    }
    if (fc === 6 || fc === 16) {
      const values =
        fc === 6
          ? [pdu.readUInt16BE(3)]
          : Array.from({ length: pdu.readUInt16BE(3) }, (_, i) => pdu.readUInt16BE(6 + i * 2));
      fake.requests.push({ fc, address, values });
      for (let i = 0; i < values.length; i += 1) {
        if (!WRITABLE.has(address + i)) {
          return exception(fc, 2);
        }
      }
      if (address === REG.MAX_CURRENT && values[0] > 320) {
        return exception(fc, 3);
      }
      values.forEach((value, i) => {
        if (!fake.ignoreWrites.has(address + i)) {
          fake.registers.set(address + i, value);
        }
      });
      return fc === 6 ? Buffer.from(pdu.subarray(0, 5)) : Buffer.from(pdu.subarray(0, 5));
    }
    return exception(fc, 1);
  }

  const server = net.createServer((socket) => {
    // One client at a time, like the witty Plus.
    if (fake.sockets.size > 0) {
      socket.destroy();
      return;
    }
    fake.connections += 1;
    fake.sockets.add(socket);
    socket.on('close', () => fake.sockets.delete(socket));
    socket.on('error', () => {});
    let buffer = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 7) {
        const length = buffer.readUInt16BE(4);
        if (buffer.length < 6 + length) {
          return;
        }
        const frame = buffer.subarray(0, 6 + length);
        buffer = buffer.subarray(6 + length);
        if (fake.silent) {
          continue;
        }
        const response = handle(frame[6], frame.subarray(7));
        const header = Buffer.alloc(7);
        frame.copy(header, 0, 0, 4);
        header.writeUInt16BE(response.length + 1, 4);
        header[6] = frame[6];
        socket.write(Buffer.concat([header, response]));
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  fake.port = server.address().port;
  return fake;
}

/** A free TCP port where nothing listens. */
export async function closedPort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}
