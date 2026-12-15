// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`, Gladys 5.1+). Keys are forever.
//
// The maximum current and the "charging allowed" switch need none: they are
// device features, set by the core's own "control a device" action. The
// phases are a text select, which the scene editor cannot set: they get
// their own action ("one phase on solar surplus, three at night").
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTIONS = {
  /**
   * @param {import('./hub.js').WallboxHub} hub
   * @param {{ phases: 'one'|'three' }} fields
   */
  async set_phases(hub, fields) {
    logger.debug(`Scene action set_phases <- ${fields.phases}`);
    // Failures throw an ActionFailure: the scene shows it in red.
    await hub.setPhases(undefined, fields.phases);
    return undefined;
  },
};
