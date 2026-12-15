// -----------------------------------------------------------------------------
// The "charged energy" index.
//
// The witty Plus has no total energy register: only the energy of the
// current (or last) session, 0x5000. Gladys' energy monitoring needs an index
// that only grows, so the integration keeps one in /data: the sum of the
// sessions it saw end, plus the energy of the current one.
//
// A new session is recognized by its start timestamp (0x5002) or by its
// energy going down (a wallbox whose clock is not set gives no timestamp).
// A session that starts and ends while the integration is stopped is missed:
// the index counts what the integration saw, it is not the wallbox's meter.
// -----------------------------------------------------------------------------

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * The next counter after one read of the session registers. Pure.
 *
 * With the wallbox clock set, a session is its start time, and only a new
 * start time opens a new one (the energy may be reset a read later: counting
 * the drop too would add the previous session twice). Without it, a session
 * ends when its energy goes down.
 * @param {{ totalWh: number, sessionKey: string|null, sessionWh: number }|null} counter
 * @param {{ energyWh: number, start: number }} session
 * @param {boolean} [timeValid] register 0x3005
 * @returns {{ totalWh: number, sessionKey: string, sessionWh: number, staleWh: number|null }}
 */
export function nextCounter(counter, session, timeValid = true) {
  const keyed = timeValid && session.start > 0;
  const key = keyed ? String(session.start) : 'none';
  const energy = Number.isFinite(session.energyWh) ? session.energyWh : 0;
  if (!counter) {
    return { totalWh: 0, sessionKey: key, sessionWh: energy, staleWh: null };
  }
  if (keyed && counter.sessionKey === 'none' && energy >= counter.sessionWh) {
    // The clock was just set during a session: same session, now keyed.
    return { ...counter, sessionKey: key, sessionWh: energy, staleWh: null };
  }
  const newSession = keyed ? key !== counter.sessionKey : energy < counter.sessionWh;
  if (newSession) {
    // A new start time read before the energy register was reset still
    // holds the previous session's energy: it counts as 0 until it moves.
    const stale = keyed && energy === counter.sessionWh && energy > 0;
    return {
      totalWh: counter.totalWh + counter.sessionWh,
      sessionKey: key,
      sessionWh: stale ? 0 : energy,
      staleWh: stale ? energy : null,
    };
  }
  if (counter.staleWh !== null && counter.staleWh !== undefined && energy === counter.staleWh) {
    return counter;
  }
  return { ...counter, sessionWh: Math.max(counter.sessionWh, energy), staleWh: null };
}

/** The index, in kWh. */
export function indexKwh(counter) {
  return Math.round(counter.totalWh + counter.sessionWh) / 1000;
}

/**
 * The counter of one wallbox, kept in a JSON file of the data directory.
 * @param {string} dir /data in the container
 * @param {{ warn: Function }} logger
 */
export function createEnergyStore(dir, logger) {
  const file = path.join(dir, 'energy.json');
  let counters = null;
  let saved = '';
  let failing = false;

  async function load() {
    if (counters) {
      return counters;
    }
    try {
      counters = JSON.parse(await readFile(file, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') {
        logger.warn(`The energy index could not be read (${err.message}): it starts over`);
      }
      counters = {};
    }
    saved = JSON.stringify(counters);
    return counters;
  }

  return {
    /** Update the counter of a wallbox with a session read; returns the index in kWh. */
    async update(serial, session, timeValid = true) {
      const all = await load();
      all[serial] = nextCounter(all[serial] ?? null, session, timeValid);
      const text = JSON.stringify(all);
      if (text !== saved) {
        try {
          await mkdir(dir, { recursive: true });
          // Write then rename: a crash never leaves half a file.
          await writeFile(`${file}.tmp`, text);
          await rename(`${file}.tmp`, file);
          saved = text;
          failing = false;
        } catch (err) {
          // Once, not at every read: the next success says nothing either.
          if (!failing) {
            logger.warn(`The energy index could not be saved: ${err.message}`);
          }
          failing = true;
        }
      }
      return indexKwh(all[serial]);
    },
  };
}
