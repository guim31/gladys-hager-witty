// -----------------------------------------------------------------------------
// Dashboard widget "wallbox" (Gladys 5.2+): the witty Plus at a glance, and
// the buttons a driver uses — allow or block charging, set the maximum
// current, switch the phases.
//
// Budget of the core: 8 components, laid out as 3 live tiles (bound to the
// device features, they follow the states with no refresh), 1 status list and
// up to 3 buttons. Each group of buttons has a setting to hide it.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { FEATURE, wallboxIds } from './devices.js';
import { ActionFailure } from './errors.js';
import { FAMILY_LABELS, MESSAGES, OPTION_LABELS, WIDGET_TEXT, statusLabel } from './i18n.js';
import { WIDGET_KEY } from './hub.js';
import {
  MAX_CURRENT,
  MIN_CURRENT,
  hardwareMaxCurrent,
  isPlugged,
  readings,
} from './witty/model.js';
import { statusFamily } from './witty/registers.js';

export { WIDGET_KEY };

/** Button action keys (forever once published: dashboards keep them). */
export const WIDGET_ACTION = {
  ALLOW: 'allow',
  BLOCK: 'block',
  SET_CURRENT: 'set_current',
  ONE_PHASE: 'one_phase',
  THREE_PHASES: 'three_phases',
};

/** Widget settings (manifest `widgets[].settings`) and their defaults. */
export const WIDGET_SETTINGS_DEFAULTS = {
  show_access: true,
  show_current: true,
  show_phases: true,
};

const FAMILY_COLORS = {
  idle: WIDGET_COLORS.NEUTRAL,
  waiting: WIDGET_COLORS.INFO,
  paused: WIDGET_COLORS.WARNING,
  charging: WIDGET_COLORS.SUCCESS,
  finished: WIDGET_COLORS.PRIMARY,
  reserved: WIDGET_COLORS.INFO,
  error: WIDGET_COLORS.DANGER,
  unknown: WIDGET_COLORS.NEUTRAL,
};

const pick = (table, language) => table[language] ?? table.en;

const setting = (settings, key) =>
  typeof settings?.[key] === 'boolean' ? settings[key] : WIDGET_SETTINGS_DEFAULTS[key];

/**
 * The content of the widget.
 * @param {object} options
 * @param {object} options.gladys
 * @param {object|null} options.wallbox the hub's wallbox
 * @param {string} options.id the wallbox id
 * @param {string} options.language
 * @param {object} [options.settings]
 */
export function buildWallboxContent({ gladys, wallbox, id, language, settings = {} }) {
  const text = pick(WIDGET_TEXT, language);
  const ids = wallboxIds(gladys, id);

  const components = [
    { type: 'value', label: text.power, device_feature: ids.feature(FEATURE.POWER) },
    { type: 'value', label: text.session, device_feature: ids.feature(FEATURE.SESSION_ENERGY) },
    { type: 'value', label: text.current, device_feature: ids.feature(FEATURE.MAX_CURRENT) },
  ];

  if (!wallbox || !wallbox.online) {
    components.push({
      type: 'status',
      items: [
        {
          label: text.state,
          value: pick(FAMILY_LABELS, language).offline,
          color: WIDGET_COLORS.WARNING,
        },
      ],
    });
    return { ttl_seconds: 60, components };
  }

  const r = readings(wallbox.snapshot);
  const family = statusFamily(r.status);
  const items = [
    {
      label: text.state,
      value: statusLabel(language, r.status, family),
      color: FAMILY_COLORS[family] ?? WIDGET_COLORS.NEUTRAL,
    },
    {
      label: text.car,
      value: isPlugged(r.cp) ? text.plugged : text.unplugged,
      color: isPlugged(r.cp) ? WIDGET_COLORS.INFO : WIDGET_COLORS.NEUTRAL,
    },
  ];
  if (r.available !== null) {
    items.push({
      label: text.access,
      value: r.available ? text.allowed : text.blocked,
      color: r.available ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.WARNING,
    });
  }
  if (r.phaseMode) {
    items.push({
      label: text.phases,
      value: pick(OPTION_LABELS, language)[r.phaseMode],
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  components.push({ type: 'status', items });

  if (setting(settings, 'show_access') && r.available !== null) {
    components.push(
      r.available
        ? {
            type: 'button',
            label: text.block,
            icon: 'pause-circle',
            style: 'secondary',
            // Locks the whole wallbox, and stops a charge in progress.
            action: { key: WIDGET_ACTION.BLOCK, confirm: true },
          }
        : {
            type: 'button',
            label: text.allow,
            icon: 'play-circle',
            style: 'secondary',
            action: { key: WIDGET_ACTION.ALLOW },
          },
    );
  }
  if (setting(settings, 'show_current')) {
    components.push({
      type: 'button',
      label: text.setCurrent,
      icon: 'sliders',
      style: 'secondary',
      action: {
        key: WIDGET_ACTION.SET_CURRENT,
        fields: [
          {
            key: 'amps',
            type: 'number',
            // Form labels must be multi-language objects (core validation).
            label: Object.fromEntries(
              Object.entries(WIDGET_TEXT).map(([lang, t]) => [lang, t.currentField]),
            ),
            required: true,
            min: MIN_CURRENT,
            max: hardwareMaxCurrent(wallbox.snapshot),
            default: Math.round(
              Math.min(
                Math.max(r.maxCurrent ?? MIN_CURRENT, MIN_CURRENT),
                hardwareMaxCurrent(wallbox.snapshot),
              ),
            ),
          },
        ],
      },
    });
  }
  if (setting(settings, 'show_phases') && r.phaseMode) {
    const target = r.phaseMode === 'three' ? 'one' : 'three';
    components.push({
      type: 'button',
      label: pick(OPTION_LABELS, language)[target],
      icon: 'shuffle',
      style: 'secondary',
      action: { key: target === 'one' ? WIDGET_ACTION.ONE_PHASE : WIDGET_ACTION.THREE_PHASES },
    });
  }
  return { ttl_seconds: 60, components };
}

/** The content when the widget has no wallbox to show. */
export function messageContent(message) {
  return { components: [{ type: 'text', variant: 'body', text: message }] };
}

/**
 * The widget handlers, bound to the hub.
 * @param {import('./hub.js').WallboxHub} hub
 */
export function createWidget(hub) {
  return {
    async get({ settings = {}, language = 'en' }) {
      const id = hub.currentId();
      if (!id) {
        const message = hub.config && hub.config.host ? MESSAGES.notReady : MESSAGES.notConfigured;
        return messageContent(pick(message, language));
      }
      if (!hub.isCreated(id)) {
        // The tiles would stay empty: the features do not exist in Gladys yet.
        return messageContent(pick(MESSAGES.addDevice, language));
      }
      return buildWallboxContent({
        gladys: hub.gladys,
        wallbox: hub.wallbox,
        id,
        language,
        settings,
      });
    },

    async action(actionKey, _params, { values } = {}) {
      switch (actionKey) {
        case WIDGET_ACTION.ALLOW:
          return hub.setAvailable(undefined, true);
        case WIDGET_ACTION.BLOCK:
          return hub.setAvailable(undefined, false);
        case WIDGET_ACTION.ONE_PHASE:
          return hub.setPhases(undefined, 'one');
        case WIDGET_ACTION.THREE_PHASES:
          return hub.setPhases(undefined, 'three');
        case WIDGET_ACTION.SET_CURRENT:
          // A core older than 5.2.0 drops the form and sends no values.
          if (values?.amps === undefined) {
            throw new ActionFailure(MESSAGES.currentOutOfRange(MIN_CURRENT, MAX_CURRENT));
          }
          return hub.setMaxCurrent(undefined, values.amps);
        default:
          throw new Error(`Unknown widget action ${actionKey}`);
      }
    },
  };
}
