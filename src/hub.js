// -----------------------------------------------------------------------------
// The wallbox: where it is, what it last said, the refresh loop, the scene
// triggers and the commands.
//
// Refresh. The device is published with `should_poll: true` and a valid
// `poll_frequency`, but the core cannot be trusted to call onPoll: Gladys
// 5.2.0/5.2.1 skip a device created without `should_poll`, and a device keeps
// the polling fields it was created with (GladysAssistant/Gladys#3198). So the
// hub reads the wallbox on its own timer, and the core's onPoll is a fallback:
// it reads only when the timer has not done it for 90 % of a period.
//
// States. Only the changes are sent (publishChangedStates), with a heartbeat
// every 6 hours so a stable value never shows "no recent value" in Gladys.
// Only a wallbox the user added to Gladys gets states: the core drops the
// states of a device it does not know.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { isConfigured, pollIntervalMs } from './config.js';
import {
  DEVICE_TYPE,
  FEATURE,
  buildDevice,
  offlineStates,
  platformId,
  statesFor,
  wallboxIds,
} from './devices.js';
import { createEnergyStore } from './energy.js';
import { ActionFailure } from './errors.js';
import { MESSAGES, joinMessages } from './i18n.js';
import { createIssueLog } from './issues.js';
import { WittyClient, WittyError } from './witty/client.js';
import { MIN_CURRENT, PHASE_MODES, hardwareMaxCurrent, isCharging } from './witty/model.js';
import { SESSION_STATE, STATUS } from './witty/registers.js';

const logger = createLogger({ name: 'witty' });

export const HEARTBEAT_MS = 6 * 60 * 60 * 1000;

const BACKGROUND = { background: true };

/** Scene trigger keys (manifest `scene_triggers`): forever once published. */
export const SCENE_TRIGGER = {
  VEHICLE_PLUGGED: 'vehicle_plugged',
  CHARGE_STARTED: 'charge_started',
  CHARGE_FINISHED: 'charge_finished',
};
export const SCENE_TRIGGER_KEYS = Object.values(SCENE_TRIGGER);

/** Widget key (manifest `widgets`): forever once published. */
export const WIDGET_KEY = 'wallbox';

/** What the widget shows as text: a change asks it to refresh. */
function widgetFields(wallbox) {
  const { measures, controls, status } = wallbox.snapshot;
  return JSON.stringify([
    wallbox.online,
    measures.cp,
    status,
    controls?.available,
    controls?.onePhase,
    hardwareMaxCurrent(wallbox.snapshot),
  ]);
}

/** The session a snapshot belongs to: its start time, else the plug count. */
function sessionKey(snapshot, plugCount) {
  const start = snapshot.session?.start;
  return start ? `start-${start}` : `plug-${plugCount}`;
}

export class WallboxHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {(options: object) => WittyClient} [options.createClient] test seam
   * @param {boolean} [options.timers] run the refresh timer (tests may turn it off)
   * @param {() => number} [options.now]
   * @param {string} [options.dataDir] where the energy index is kept
   * @param {number} [options.timeoutMs] per Modbus request
   */
  constructor({
    gladys,
    createClient = (options) => new WittyClient(options),
    timers = true,
    now = () => Date.now(),
    dataDir = '/data',
    timeoutMs = 3000,
  }) {
    this.gladys = gladys;
    this.createClient = createClient;
    this.timers = timers;
    this.now = now;
    this.timeoutMs = timeoutMs;
    this.energy = createEnergyStore(dataDir, logger);
    this.config = null;
    this.client = null;
    /** @type {{ id: string, identity: object, snapshot: object, host: string, online: boolean }|null} */
    this.wallbox = null;
    this.identity = null;
    this.failure = null;
    this.inFlight = null;
    this.polledAt = undefined;
    this.issues = createIssueLog(logger);
    this.announced = false;
    this.lastConnectionStatus = null;
    this.timer = null;
    this.stopped = false;
    this.session = { plugCount: 0, started: null, finished: null, letter: null };
  }

  // --- Configuration ---------------------------------------------------------

  /**
   * (Re)start with a configuration: read the wallbox, publish its device,
   * report the connection status, and start the timer over.
   */
  async start(config) {
    this.stop();
    this.stopped = false;
    this.config = config;
    this.wallbox = null;
    this.identity = null;
    this.failure = null;
    this.polledAt = undefined;
    this.announced = false;
    this.lastConnectionStatus = null;
    if (!isConfigured(config)) {
      logger.info('Not configured yet: waiting for the address of the wallbox');
      await this.reportConnection();
      return;
    }
    this.client = this.createClient({
      host: config.host,
      port: config.port,
      unitId: config.unit_id,
      timeoutMs: this.timeoutMs,
      now: this.now,
    });
    await this.cycle({ force: true });
    this.schedule();
  }

  /** The wallbox device the user added to Gladys, if any (to report it offline). */
  createdDevice() {
    const prefix = this.gladys.externalIds(DEVICE_TYPE, '').device;
    return (this.gladys.devices ?? []).find((device) => device.external_id.startsWith(prefix));
  }

  /** The id of the wallbox: the one that answered, else the one added to Gladys. */
  currentId() {
    if (this.wallbox) {
      return this.wallbox.id;
    }
    const device = this.createdDevice();
    const prefix = this.gladys.externalIds(DEVICE_TYPE, '').device;
    return device ? device.external_id.slice(prefix.length) : null;
  }

  isCreated(id) {
    const external = wallboxIds(this.gladys, id).device;
    return (this.gladys.devices ?? []).some((device) => device.external_id === external);
  }

  /** The name the user gave the wallbox in Gladys. */
  nameInGladys(id) {
    const external = wallboxIds(this.gladys, id).device;
    return (this.gladys.devices ?? []).find((d) => d.external_id === external)?.name ?? 'witty';
  }

  async publishDevice() {
    if (!this.wallbox) {
      return;
    }
    await this.gladys.publishDiscoveredDevices([
      buildDevice(this.gladys, this.wallbox, this.config),
    ]);
  }

  // --- Refresh ----------------------------------------------------------------

  schedule() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.timers || this.stopped || !this.client) {
      return;
    }
    this.timer = setTimeout(async () => {
      this.timer = null;
      try {
        await this.cycle();
      } catch (err) {
        logger.error(`Refresh cycle failed (${err.message})`);
      } finally {
        this.schedule();
      }
    }, pollIntervalMs(this.config));
    this.timer.unref?.();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.timer = null;
    this.client?.close();
    this.client = null;
  }

  /**
   * One refresh. Errors are logged, never thrown.
   * @param {object} [options]
   * @param {boolean} [options.force] read even if read less than half a period ago
   * @param {number} [options.minGap] fraction of a period under which a read is skipped
   */
  async cycle({ force = false, minGap = 0.5 } = {}) {
    if (!this.client) {
      return;
    }
    // Read even while Gladys is unreachable (restart, update): a silent
    // Modbus link makes the wallbox apply its fallback values. Only the
    // publications fail meanwhile, and they are caught.
    while (this.inFlight && force) {
      await this.inFlight;
    }
    if (this.inFlight) {
      await this.inFlight;
      return;
    }
    if (
      !force &&
      this.polledAt !== undefined &&
      this.now() - this.polledAt < pollIntervalMs(this.config) * minGap
    ) {
      logger.debug(`Read ${this.now() - this.polledAt} ms ago, skipped`);
      return;
    }
    this.polledAt = this.now();
    this.inFlight = this.read().finally(() => {
      this.inFlight = null;
    });
    await this.inFlight;
    await this.reportConnection();
  }

  async read() {
    const client = this.client;
    const where = client.label;
    let snapshot;
    try {
      if (!this.identity) {
        this.identity = await client.readIdentity();
      }
      snapshot = await client.readSnapshot();
    } catch (err) {
      if (!(err instanceof WittyError)) {
        throw err;
      }
      if (client !== this.client) {
        return; // the configuration changed meanwhile
      }
      this.failure = err;
      this.issues.fail('read', `${where}: ${err.message}`);
      await this.markOffline();
      return;
    }
    if (client !== this.client) {
      return;
    }

    const id = platformId(this.identity);
    if (!id) {
      this.failure = new WittyError('refused', 'The wallbox gives neither serial nor MAC address');
      this.issues.fail('read', `${where}: ${this.failure.message}`);
      return;
    }
    this.failure = null;
    const previous = this.wallbox;
    const wallbox = { id, identity: this.identity, snapshot, host: this.config.host, online: true };
    this.wallbox = wallbox;
    if (!this.announced) {
      this.announced = true;
      logger.info(
        `${this.identity.product || 'witty'} (firmware ${this.identity.firmware}) answers at ${where}`,
      );
    }
    this.issues.ok('read', `${where}: the wallbox answers again`);
    logger.debug(
      `${where}: cp=${snapshot.measures.cp} status=0x${(snapshot.status ?? 0).toString(16)} ` +
        `power=${snapshot.measures.powerTotal}`,
    );

    let energyIndex = null;
    if (snapshot.session && snapshot.session.energyWh !== null) {
      energyIndex = await this.energy.update(id, snapshot.session, snapshot.measures.timeValid);
    }
    if (!previous) {
      await this.publishDevice().catch((err) =>
        logger.error(`Publishing the device failed: ${err.message}`),
      );
    }
    await this.publishStates(wallbox, energyIndex);
    await this.detectEvents(previous, wallbox);
    if (!previous || widgetFields(previous) !== widgetFields(wallbox)) {
      // The widget's status rows are texts, not live tiles: nudge it.
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    }
  }

  async publishStates(wallbox, energyIndex) {
    if (!this.isCreated(wallbox.id)) {
      return;
    }
    const states = statesFor(this.gladys, wallbox, this.config.language, energyIndex);
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
    } catch (err) {
      // Sent again by the next read (the SDK remembers only what Gladys took).
      this.issues.fail('publish', `Publishing the states failed: ${err.message}`);
      return;
    }
    this.issues.ok('publish', 'Publishing the states works again');
  }

  async markOffline() {
    if (this.wallbox?.online) {
      this.wallbox.online = false;
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    }
    const id = this.currentId();
    if (!id || !this.isCreated(id)) {
      return;
    }
    await this.gladys
      .publishChangedStates(offlineStates(this.gladys, id, this.config.language), {
        heartbeat: HEARTBEAT_MS,
      })
      .catch((err) => logger.debug(`Publishing the offline state failed: ${err.message}`));
  }

  // --- Scene triggers -----------------------------------------------------------

  /**
   * Vehicle plugged, charge started, charge finished: transitions between two
   * reads, never fired by the first read after a start (that is no event).
   */
  async detectEvents(previous, wallbox) {
    const now = wallbox.snapshot;
    // Plugging is A -> B/C/D. E, F (wallbox locked, fault) and an unreadable
    // CP say nothing about the cable: the last A-D letter is kept.
    const letter = now.measures.cp?.[0];
    const known = ['A', 'B', 'C', 'D'].includes(letter);
    const lastLetter = this.session.letter;
    if (known) {
      this.session.letter = letter;
    }
    const wasPlugged = lastLetter === null ? null : lastLetter !== 'A';
    const plugged = known ? letter !== 'A' : wasPlugged;
    if (lastLetter === 'A' && known && letter !== 'A') {
      this.session.plugCount += 1;
    }
    const key = sessionKey(now, this.session.plugCount);

    if (!previous || !previous.online) {
      // Startup or back online: remember where the session is, fire nothing.
      if (isCharging(now.measures.cp) || (now.session?.energyWh ?? 0) > 0) {
        this.session.started = key;
      }
      if (now.status === STATUS.CHARGE_FINISHED || now.session?.state === SESSION_STATE.ENDED) {
        this.session.finished = key;
      }
      return;
    }

    const events = [];
    if (lastLetter === 'A' && known && letter !== 'A') {
      events.push([SCENE_TRIGGER.VEHICLE_PLUGGED, {}]);
    }
    if (isCharging(now.measures.cp) && this.session.started !== key) {
      this.session.started = key;
      events.push([SCENE_TRIGGER.CHARGE_STARTED, {}]);
    }

    const finishedNow =
      (now.status === STATUS.CHARGE_FINISHED &&
        previous.snapshot.status !== STATUS.CHARGE_FINISHED) ||
      (previous.snapshot.session?.state === SESSION_STATE.RUNNING &&
        now.session?.state === SESSION_STATE.ENDED) ||
      (!now.session && wasPlugged === true && plugged === false);
    // The session keeps its key once ended: its start time stays in 0x5002,
    // and the plug count only moves when a car is plugged in.
    if (finishedNow && this.session.finished !== key && this.session.started === key) {
      this.session.finished = key;
      const session = now.session ?? previous.snapshot.session;
      events.push([
        SCENE_TRIGGER.CHARGE_FINISHED,
        {
          energy_kwh: session ? Math.round(session.energyWh / 10) / 100 : null,
          duration_minutes: session ? Math.round(session.chargeSeconds / 60) : null,
        },
      ]);
    }

    if (events.length === 0 || !this.isCreated(wallbox.id)) {
      return;
    }
    const device = wallboxIds(this.gladys, wallbox.id).device;
    const charger = this.nameInGladys(wallbox.id);
    for (const [trigger, data] of events) {
      logger.debug(`${charger}: ${trigger}`);
      await this.gladys
        .publishSceneEvent(trigger, { device, charger, ...data })
        .catch((err) => logger.error(`Scene event ${trigger} refused: ${err.message}`));
    }
  }

  // --- Connection status ------------------------------------------------------

  /** The connection status of the Configuration screen, sent when it changes. */
  async reportConnection() {
    let connected;
    let message;
    if (this.config.invalidHost) {
      connected = false;
      message = joinMessages([
        MESSAGES.invalidHost(this.config.invalidHost),
        MESSAGES.notConfigured,
      ]);
    } else if (!isConfigured(this.config)) {
      connected = false;
      message = MESSAGES.notConfigured;
    } else if (this.failure) {
      connected = false;
      message = this.failureMessage(this.failure);
    } else {
      connected = true;
    }
    const key = JSON.stringify({ connected, message });
    if (key === this.lastConnectionStatus) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(connected, message);
      // Remembered once Gladys took it: a status lost while Gladys was
      // unreachable is sent again by the next read.
      this.lastConnectionStatus = key;
    } catch (err) {
      logger.debug(`Connection status not sent: ${err.message}`);
    }
  }

  /** Gladys is back after a disconnection: send everything again, same link. */
  async resync() {
    this.lastConnectionStatus = null;
    await this.publishDevice().catch((err) =>
      logger.error(`Publishing the device failed: ${err.message}`),
    );
    await this.cycle({ force: true });
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  failureMessage(err) {
    const where =
      this.config.port === 502 ? this.config.host : `${this.config.host}:${this.config.port}`;
    return (MESSAGES.failure[err.kind] ?? MESSAGES.failure.unreachable)(where);
  }

  // --- Gladys asking ----------------------------------------------------------

  /** Whether a Gladys device external id is this wallbox. */
  isWallbox(deviceExternalId) {
    const id = this.currentId();
    return id !== null && wallboxIds(this.gladys, id).device === deviceExternalId;
  }

  /** The core's onPoll (fallback): reads unless the timer just did. */
  async pollFromCore(device) {
    if (!this.isWallbox(device.external_id)) {
      logger.debug(`onPoll ignored for ${device.external_id}`);
      return;
    }
    await this.cycle({ minGap: 0.9 });
  }

  /**
   * The device was just added (or updated) in Gladys: the SDK forgot what it
   * had published for it, so everything is sent again now.
   */
  async deviceCreated(device) {
    if (!this.client || !this.isWallbox(device.external_id)) {
      return;
    }
    await this.cycle({ force: true });
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  /** The wallbox a command is for: the configured one, answering. */
  commandTarget(deviceExternalId) {
    if (deviceExternalId !== undefined && !this.isWallbox(deviceExternalId)) {
      throw new ActionFailure(MESSAGES.unknownCharger);
    }
    if (!this.client || !this.wallbox) {
      throw new ActionFailure(
        isConfigured(this.config ?? { host: '' }) ? MESSAGES.notReady : MESSAGES.notConfigured,
      );
    }
    return this.wallbox;
  }

  /**
   * Write (read back by the client), then read the wallbox again so Gladys
   * shows what it did. A device command (onSetValue) must ack within 5 s:
   * its refresh runs in the background.
   */
  async write(run, what, { background = false } = {}) {
    try {
      await run();
    } catch (err) {
      if (err instanceof WittyError) {
        logger.warn(`${what} failed: ${err.message}`);
        throw new ActionFailure(this.failureMessage(err));
      }
      throw err;
    }
    logger.info(`Wallbox: ${what}`);
    const refresh = this.cycle({ force: true }).catch((err) =>
      logger.error(`Refresh after the command failed: ${err.message}`),
    );
    if (!background) {
      await refresh;
    }
  }

  /** @returns {Promise<object>} the message to show */
  async setMaxCurrent(deviceExternalId, value, options) {
    const wallbox = this.commandTarget(deviceExternalId);
    const amps = Math.round(Number(value));
    const max = hardwareMaxCurrent(wallbox.snapshot);
    if (!Number.isFinite(amps) || amps < MIN_CURRENT || amps > max) {
      throw new ActionFailure(MESSAGES.currentOutOfRange(MIN_CURRENT, max));
    }
    await this.write(
      () => this.client.setMaxCurrent(amps),
      `maximum current set to ${amps} A`,
      options,
    );
    return MESSAGES.currentSet(amps);
  }

  async setAvailable(deviceExternalId, available, options) {
    this.commandTarget(deviceExternalId);
    const on = Boolean(available);
    await this.write(
      () => this.client.setAvailable(on),
      on ? 'charging allowed' : 'charging blocked',
      options,
    );
    return on ? MESSAGES.allowed : MESSAGES.blocked;
  }

  async setPhases(deviceExternalId, mode, options) {
    this.commandTarget(deviceExternalId);
    if (!Object.hasOwn(PHASE_MODES, mode)) {
      throw new ActionFailure(MESSAGES.unknownPhases);
    }
    await this.write(
      () => this.client.setOnePhase(PHASE_MODES[mode] === 1),
      `phases set to ${mode}`,
      options,
    );
    return MESSAGES.phasesSet[mode];
  }

  /** onSetValue: dispatch by feature. */
  async setValue(device, feature, value) {
    const wallbox = this.commandTarget(device.external_id);
    const ids = wallboxIds(this.gladys, wallbox.id);
    switch (feature.external_id) {
      case ids.feature(FEATURE.MAX_CURRENT):
        return this.setMaxCurrent(device.external_id, value, BACKGROUND);
      case ids.feature(FEATURE.CHARGE_ON):
        return this.setAvailable(device.external_id, Number(value) === 1, BACKGROUND);
      case ids.feature(FEATURE.PHASE_MODE):
        return this.setPhases(device.external_id, String(value), BACKGROUND);
      default:
        throw new Error(`${feature.external_id} is read-only`);
    }
  }

  /** The "Test the connection" action. */
  async testConnection() {
    logger.info('Action test_connection');
    if (!this.config || !isConfigured(this.config)) {
      throw new ActionFailure(
        this.config?.invalidHost
          ? joinMessages([MESSAGES.invalidHost(this.config.invalidHost), MESSAGES.notConfigured])
          : MESSAGES.notConfigured,
      );
    }
    let identity;
    try {
      identity = await this.client.readIdentity();
    } catch (err) {
      if (err instanceof WittyError) {
        throw new ActionFailure(this.failureMessage(err));
      }
      throw err;
    }
    return MESSAGES.testOk(
      identity.product || 'witty Plus',
      identity.serial || identity.mac || '?',
      identity.firmware,
    );
  }
}
