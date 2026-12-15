// -----------------------------------------------------------------------------
// Decoding of the witty Plus registers (Hager's guide v1.0.1), and the Modbus
// frames the client sends.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ModbusException,
  decodeTcp,
  encodeTcp,
  parseResponse,
  readRequest,
  writeRegisterRequest,
} from '../src/modbus/frames.js';
import {
  BLOCKS,
  cpState,
  decodeMeasures,
  firmware,
  int16,
  int32,
  mac,
  statusFamily,
  string,
  uint16,
  sessionEnergy,
  uint64,
} from '../src/witty/registers.js';

test('the CP state: two ASCII characters, or the index of the guide list', () => {
  assert.equal(cpState(0x4131), 'A1');
  assert.equal(cpState(0x4332), 'C2');
  assert.equal(cpState(0x4600), 'F');
  assert.equal(cpState(0x0046), 'F');
  assert.equal(cpState(0x4500), 'E');
  assert.equal(cpState(0x6332), 'C2', 'lower case accepted');
  assert.equal(cpState(5), 'C2', 'index 5 of A1 A2 B1 B2 C1 C2...');
  assert.equal(cpState(0x5a5a), null);
  assert.equal(cpState(0), null, 'an empty register is no state, not A1');
});

test('signed values, invalid markers, 32 and 64 bits', () => {
  assert.equal(int16(161), 161);
  assert.equal(int16(0xffff), -1);
  assert.equal(int16(0x7fff), null, 'the guide marks an invalid measure');
  assert.equal(uint16(0xffff), null);
  assert.equal(int32(0, 11063), 11063);
  assert.equal(int32(0x7fff, 0xffff), null);
  assert.equal(int32(0xffff, 0xfffe), -2);
  assert.equal(uint64([0, 0, 0x6941, 0x9df0]), 0x69419df0);
  assert.equal(sessionEnergy(0xffffffff), null);
  assert.equal(sessionEnergy(21480), 21480);
});

test('strings, firmware and MAC address', () => {
  assert.equal(string([0x5850, 0x4c55, 0x5300, 0]), 'XPLUS');
  assert.equal(string([0x6120, 0x6200]), 'a b', 'inner spaces kept');
  assert.equal(firmware([0x0102, 0x0301, 0xc800]), '1.2.3.456');
  assert.equal(firmware([0xffff, 0xffff, 0xff00]), '255.255.255.65535', "the guide's example");
  assert.equal(mac([0x0200, 0x5e10, 0x2030]), '02:00:5e:10:20:30');
});

test('the status families of register 0x302B', () => {
  assert.equal(statusFamily(0x00000100), 'idle');
  assert.equal(statusFamily(0x00000205), 'waiting');
  assert.equal(statusFamily(0x00000410), 'paused');
  assert.equal(statusFamily(0x0000060e), 'charging');
  assert.equal(statusFamily(0x00000800), 'finished');
  assert.equal(statusFamily(0x00001000), 'reserved');
  assert.equal(statusFamily(0xf0000206), 'error');
  assert.equal(statusFamily(0xffffffff), 'unknown');
  assert.equal(statusFamily(null), 'unknown');
});

test('the measures block: tenths of amperes and volts, watts', () => {
  const words = [
    1, 32, 20, 0x4332, 53, 161, 160, 0x7fff, 2312, 2308, 0xffff, 3702, 3690, 0, 0, 7392,
  ];
  const m = decodeMeasures(words);
  assert.equal(m.timeValid, true);
  assert.equal(m.hardwareMaxCurrent, 32);
  assert.equal(m.cp, 'C2');
  assert.deepEqual(m.current, [16.1, 16, null]);
  assert.deepEqual(m.voltage, [231.2, 230.8, null]);
  assert.deepEqual(m.power, [3702, 3690, 0]);
  assert.equal(m.powerTotal, 7392);
});

test('the blocks only cover documented registers, in small reads', () => {
  for (const [name, [address, count]] of Object.entries(BLOCKS)) {
    assert.ok(count <= 40, `${name}: ${count} registers`);
    // 0x3014-0x301D and 0x3024 are not in the guide.
    for (let a = address; a < address + count; a += 1) {
      assert.ok(!(a > 0x3014 && a < 0x301e) && a !== 0x3024, `${name} reads 0x${a.toString(16)}`);
    }
  }
});

test('Modbus TCP frames: read, write, exception', () => {
  const request = readRequest(0x3005, 16);
  assert.deepEqual([...request], [3, 0x30, 0x05, 0, 16]);
  const frame = encodeTcp(7, 1, request);
  assert.deepEqual([...frame.subarray(0, 7)], [0, 7, 0, 0, 0, 6, 1]);
  assert.deepEqual(decodeTcp(frame).frame.pdu, request);
  assert.deepEqual(parseResponse(readRequest(0x3020, 1), Buffer.from([3, 2, 0, 1])), [1]);
  const write = writeRegisterRequest(0x301e, 130);
  assert.deepEqual(parseResponse(write, Buffer.from(write)), []);
  assert.throws(
    () => parseResponse(request, Buffer.from([0x83, 2])),
    (err) => err instanceof ModbusException && err.code === 2,
  );
  assert.throws(() => readRequest(0, 126), RangeError);
});
