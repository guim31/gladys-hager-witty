// -----------------------------------------------------------------------------
// Every text the integration produces, in the four languages of the Gladys
// interface. German says "du", Spanish "usted" (test/i18n.test.js checks it).
//
// Two kinds of tables:
//   - one table per language (NAMES, OPTION_LABELS...): texts fixed in Gladys
//     in the language of the config (`language`, French by default), since a
//     device integration does not receive the user's language;
//   - multi-language objects (MESSAGES): the core picks the user's language.
// -----------------------------------------------------------------------------

export const LANGS = ['en', 'fr', 'de', 'es'];

/** Feature names, fixed when the device is added to Gladys. */
export const NAMES = {
  en: {
    connector_status: 'Connector',
    charging_state: 'Charging state',
    plugged: 'Car plugged in',
    charge_on: 'Charging allowed',
    power: 'Charging power',
    power_l1: 'Power L1',
    power_l2: 'Power L2',
    power_l3: 'Power L3',
    current_l1: 'Current L1',
    current_l2: 'Current L2',
    current_l3: 'Current L3',
    voltage_l1: 'Voltage L1',
    voltage_l2: 'Voltage L2',
    voltage_l3: 'Voltage L3',
    session_energy: 'Session energy',
    energy_index: 'Charged energy (total)',
    max_current: 'Maximum current',
    phase_mode: 'Phases',
    status: 'Wallbox status',
    online: 'Online',
  },
  fr: {
    connector_status: 'Connecteur',
    charging_state: 'État de la charge',
    plugged: 'Voiture branchée',
    charge_on: 'Charge autorisée',
    power: 'Puissance de charge',
    power_l1: 'Puissance L1',
    power_l2: 'Puissance L2',
    power_l3: 'Puissance L3',
    current_l1: 'Courant L1',
    current_l2: 'Courant L2',
    current_l3: 'Courant L3',
    voltage_l1: 'Tension L1',
    voltage_l2: 'Tension L2',
    voltage_l3: 'Tension L3',
    session_energy: 'Énergie de la session',
    energy_index: 'Énergie chargée (cumul)',
    max_current: 'Courant maximal',
    phase_mode: 'Phases',
    status: 'État de la borne',
    online: 'En ligne',
  },
  de: {
    connector_status: 'Anschluss',
    charging_state: 'Ladezustand',
    plugged: 'Auto angesteckt',
    charge_on: 'Laden erlaubt',
    power: 'Ladeleistung',
    power_l1: 'Leistung L1',
    power_l2: 'Leistung L2',
    power_l3: 'Leistung L3',
    current_l1: 'Stromstärke L1',
    current_l2: 'Stromstärke L2',
    current_l3: 'Stromstärke L3',
    voltage_l1: 'Spannung L1',
    voltage_l2: 'Spannung L2',
    voltage_l3: 'Spannung L3',
    session_energy: 'Energie der Sitzung',
    energy_index: 'Geladene Energie (gesamt)',
    max_current: 'Maximaler Ladestrom',
    phase_mode: 'Phasen',
    status: 'Status der Wallbox',
    online: 'Online',
  },
  es: {
    connector_status: 'Conector',
    charging_state: 'Estado de la carga',
    plugged: 'Coche enchufado',
    charge_on: 'Carga permitida',
    power: 'Potencia de carga',
    power_l1: 'Potencia L1',
    power_l2: 'Potencia L2',
    power_l3: 'Potencia L3',
    current_l1: 'Corriente L1',
    current_l2: 'Corriente L2',
    current_l3: 'Corriente L3',
    voltage_l1: 'Tensión L1',
    voltage_l2: 'Tensión L2',
    voltage_l3: 'Tensión L3',
    session_energy: 'Energía de la sesión',
    energy_index: 'Energía cargada (total)',
    max_current: 'Corriente máxima',
    phase_mode: 'Fases',
    status: 'Estado del cargador',
    online: 'En línea',
  },
};

/** Labels of the phase options. */
export const OPTION_LABELS = {
  en: { three: 'Three phases', one: 'One phase' },
  fr: { three: 'Triphasé', one: 'Monophasé' },
  de: { three: 'Dreiphasig', one: 'Einphasig' },
  es: { three: 'Trifásico', one: 'Monofásico' },
};

// The wallbox status register (0x302B), from Hager's guide: [code, en, fr, de, es].
const STATUS_ROWS = [
  [0x00000000, 'Ready', 'Prête', 'Bereit', 'Listo'],
  [0x00000100, 'Ready', 'Prête', 'Bereit', 'Listo'],
  [0x00000101, 'Starting', 'Démarrage', 'Startet', 'Iniciando'],
  [
    0x00000200,
    'Waiting for a badge',
    'Attente d’un badge',
    'Wartet auf einen Ausweis',
    'Esperando una tarjeta',
  ],
  [
    0x00000201,
    'Waiting for the car',
    'Attente de la voiture',
    'Wartet auf das Auto',
    'Esperando el coche',
  ],
  [0x00000202, 'Unplug the car', 'Débranchez la voiture', 'Auto abstecken', 'Desenchufe el coche'],
  [
    0x00000203,
    'Waiting to charge',
    'Attente de la charge',
    'Wartet auf das Laden',
    'Esperando la carga',
  ],
  [0x00000204, 'Waiting for OCPP', 'Attente de l’OCPP', 'Wartet auf OCPP', 'Esperando OCPP'],
  [0x00000205, 'Waiting for Modbus', 'Attente du Modbus', 'Wartet auf Modbus', 'Esperando Modbus'],
  [
    0x00000400,
    'Paused: no energy',
    'Pause : pas d’énergie',
    'Pause: keine Energie',
    'Pausa: sin energía',
  ],
  [0x00000401, 'Paused: forced', 'Pause : forcée', 'Pause: erzwungen', 'Pausa: forzada'],
  [
    0x00000402,
    'Paused: load shedding',
    'Pause : délestage',
    'Pause: Lastabwurf',
    'Pausa: deslastre',
  ],
  [
    0x00000403,
    'Paused: overheating',
    'Pause : surchauffe',
    'Pause: Überhitzung',
    'Pausa: sobrecalentamiento',
  ],
  [0x00000404, 'Paused: tariff', 'Pause : tarif', 'Pause: Tarif', 'Pausa: tarifa'],
  [
    0x00000405,
    'Paused: meter current',
    'Pause : courant du compteur',
    'Pause: Zählerstrom',
    'Pausa: corriente del contador',
  ],
  [
    0x00000406,
    'Paused: meter lost',
    'Pause : compteur perdu',
    'Pause: Zähler verloren',
    'Pausa: contador perdido',
  ],
  [
    0x00000407,
    'Paused: forcing input',
    'Pause : entrée de forçage',
    'Pause: Zwangseingang',
    'Pausa: entrada forzada',
  ],
  [
    0x00000408,
    'Paused: day/night input',
    'Pause : entrée jour/nuit',
    'Pause: Tag/Nacht-Eingang',
    'Pausa: entrada día/noche',
  ],
  [
    0x00000409,
    'Paused: display lost',
    'Pause : écran perdu',
    'Pause: Anzeige verloren',
    'Pausa: pantalla perdida',
  ],
  [0x0000040a, 'Paused: solar', 'Pause : solaire', 'Pause: Solar', 'Pausa: solar'],
  [0x0000040b, 'Paused: solar eco', 'Pause : solaire éco', 'Pause: Solar Eco', 'Pausa: solar eco'],
  [0x0000040c, 'Paused: OCPP', 'Pause : OCPP', 'Pause: OCPP', 'Pausa: OCPP'],
  [0x0000040d, 'Paused: Modbus', 'Pause : Modbus', 'Pause: Modbus', 'Pausa: Modbus'],
  [
    0x0000040e,
    'Paused: Modbus boost',
    'Pause : Modbus boost',
    'Pause: Modbus Boost',
    'Pausa: Modbus boost',
  ],
  [
    0x0000040f,
    'Paused: Modbus solar',
    'Pause : Modbus solaire',
    'Pause: Modbus Solar',
    'Pausa: Modbus solar',
  ],
  [
    0x00000410,
    'Paused: Modbus lost',
    'Pause : Modbus perdu',
    'Pause: Modbus verloren',
    'Pausa: Modbus perdido',
  ],
  [0x00000600, 'Charging', 'En charge', 'Lädt', 'Cargando'],
  [0x00000601, 'Charging slowly', 'Charge lente', 'Lädt langsam', 'Carga lenta'],
  [
    0x00000602,
    'Charging (load shedding)',
    'En charge (délestage)',
    'Lädt (Lastabwurf)',
    'Cargando (deslastre)',
  ],
  [
    0x00000603,
    'Charging (meter lost)',
    'En charge (compteur perdu)',
    'Lädt (Zähler verloren)',
    'Cargando (contador perdido)',
  ],
  [0x00000604, 'Charging (forced)', 'En charge (forcée)', 'Lädt (erzwungen)', 'Cargando (forzada)'],
  [
    0x00000605,
    'Charging slowly (forced)',
    'Charge lente (forcée)',
    'Lädt langsam (erzwungen)',
    'Carga lenta (forzada)',
  ],
  [
    0x00000606,
    'Charging (display lost)',
    'En charge (écran perdu)',
    'Lädt (Anzeige verloren)',
    'Cargando (pantalla perdida)',
  ],
  [
    0x00000607,
    'Charging (option board)',
    'En charge (carte option)',
    'Lädt (Optionskarte)',
    'Cargando (tarjeta opcional)',
  ],
  [0x00000608, 'Charging (solar)', 'En charge (solaire)', 'Lädt (Solar)', 'Cargando (solar)'],
  [
    0x00000609,
    'Charging (solar eco)',
    'En charge (solaire éco)',
    'Lädt (Solar Eco)',
    'Cargando (solar eco)',
  ],
  [
    0x0000060a,
    'Charging (forced solar)',
    'En charge (solaire forcé)',
    'Lädt (Solar erzwungen)',
    'Cargando (solar forzada)',
  ],
  [
    0x0000060b,
    'Charging (forced solar eco)',
    'En charge (solaire éco forcé)',
    'Lädt (Solar Eco erzwungen)',
    'Cargando (solar eco forzada)',
  ],
  [0x0000060c, 'Charging (Modbus)', 'En charge (Modbus)', 'Lädt (Modbus)', 'Cargando (Modbus)'],
  [
    0x0000060d,
    'Charging (Modbus boost)',
    'En charge (Modbus boost)',
    'Lädt (Modbus Boost)',
    'Cargando (Modbus boost)',
  ],
  [
    0x0000060e,
    'Charging (Modbus solar)',
    'En charge (Modbus solaire)',
    'Lädt (Modbus Solar)',
    'Cargando (Modbus solar)',
  ],
  [
    0x0000060f,
    'Charging (Modbus lost)',
    'En charge (Modbus perdu)',
    'Lädt (Modbus verloren)',
    'Cargando (Modbus perdido)',
  ],
  [0x00000800, 'Charge finished', 'Charge terminée', 'Laden beendet', 'Carga terminada'],
  [0x00001000, 'Reserved (OCPP)', 'Réservée (OCPP)', 'Reserviert (OCPP)', 'Reservado (OCPP)'],
  [
    0xf0000000,
    'Error: relay welded',
    'Erreur : relais soudé',
    'Fehler: Relais verschweißt',
    'Error: relé soldado',
  ],
  [
    0xf0000001,
    'Error: relay broken',
    'Erreur : relais cassé',
    'Fehler: Relais defekt',
    'Error: relé averiado',
  ],
  [
    0xf0000002,
    'Error: relay supply',
    'Erreur : alimentation relais',
    'Fehler: Relaisversorgung',
    'Error: alimentación del relé',
  ],
  [
    0xf0000003,
    'Error: RCD broken',
    'Erreur : différentiel en panne',
    'Fehler: FI-Schutz defekt',
    'Error: diferencial averiado',
  ],
  [
    0xf0000004,
    'Error: rotary switch',
    'Erreur : roue codeuse',
    'Fehler: Drehschalter',
    'Error: selector giratorio',
  ],
  [
    0xf0000005,
    'Error: socket lock',
    'Erreur : verrou de prise',
    'Fehler: Steckdosenverriegelung',
    'Error: bloqueo de la toma',
  ],
  [
    0xf0000006,
    'Error: manual unlock',
    'Erreur : déverrouillage manuel',
    'Fehler: manuelle Entriegelung',
    'Error: desbloqueo manual',
  ],
  [
    0xf0000007,
    'Error: manual lock',
    'Erreur : verrouillage manuel',
    'Fehler: manuelle Verriegelung',
    'Error: bloqueo manual',
  ],
  [
    0xf0000008,
    'Error: L2/L3 relay welded',
    'Erreur : relais L2/L3 soudé',
    'Fehler: Relais L2/L3 verschweißt',
    'Error: relé L2/L3 soldado',
  ],
  [
    0xf0000009,
    'Error: L2/L3 relay broken',
    'Erreur : relais L2/L3 cassé',
    'Fehler: Relais L2/L3 defekt',
    'Error: relé L2/L3 averiado',
  ],
  [
    0xf000000a,
    'Error: L2/L3 relay supply',
    'Erreur : alim. relais L2/L3',
    'Fehler: Versorgung Relais L2/L3',
    'Error: alim. relé L2/L3',
  ],
  [
    0xf0000200,
    'Error: car 6 mA DC leak',
    'Erreur : fuite 6 mA DC voiture',
    'Fehler: Auto 6 mA DC',
    'Error: fuga 6 mA DC del coche',
  ],
  [
    0xf0000201,
    'Error: car diode',
    'Erreur : diode de la voiture',
    'Fehler: Diode des Autos',
    'Error: diodo del coche',
  ],
  [
    0xf0000202,
    'Error: car state E',
    'Erreur : voiture en état E',
    'Fehler: Auto im Zustand E',
    'Error: coche en estado E',
  ],
  [
    0xf0000203,
    'Error: car ventilation',
    'Erreur : ventilation voiture',
    'Fehler: Belüftung des Autos',
    'Error: ventilación del coche',
  ],
  [
    0xf0000204,
    'Error: simplified car',
    'Erreur : voiture simplifiée',
    'Fehler: vereinfachtes Auto',
    'Error: coche simplificado',
  ],
  [
    0xf0000205,
    'Error: car overload',
    'Erreur : surcharge voiture',
    'Fehler: Überlast des Autos',
    'Error: sobrecarga del coche',
  ],
  [
    0xf0000206,
    'Error: 30 mA AC leak',
    'Erreur : fuite 30 mA AC',
    'Fehler: 30 mA AC Fehlerstrom',
    'Error: fuga 30 mA AC',
  ],
  [0xf0000400, 'Error: cable', 'Erreur : câble', 'Fehler: Kabel', 'Error: cable'],
  [
    0xf0000500,
    'Error: OCPP inoperative',
    'Erreur : OCPP hors service',
    'Fehler: OCPP außer Betrieb',
    'Error: OCPP inoperativo',
  ],
  [
    0xf0000600,
    'Error: energy meter',
    'Erreur : compteur d’énergie',
    'Fehler: Energiezähler',
    'Error: contador de energía',
  ],
  [
    0xf0000700,
    'Error: Modbus inoperative',
    'Erreur : Modbus hors service',
    'Fehler: Modbus außer Betrieb',
    'Error: Modbus inoperativo',
  ],
];

/** Fallback by family, for a code the guide does not list. */
const FAMILY_ROWS = {
  idle: ['Ready', 'Prête', 'Bereit', 'Listo'],
  waiting: ['Waiting', 'En attente', 'Wartet', 'En espera'],
  paused: ['Paused', 'En pause', 'Pausiert', 'En pausa'],
  charging: ['Charging', 'En charge', 'Lädt', 'Cargando'],
  finished: ['Charge finished', 'Charge terminée', 'Laden beendet', 'Carga terminada'],
  reserved: ['Reserved', 'Réservée', 'Reserviert', 'Reservado'],
  error: ['Error', 'Erreur', 'Fehler', 'Error'],
  unknown: ['Unknown', 'Inconnu', 'Unbekannt', 'Desconocido'],
  offline: ['Offline', 'Hors ligne', 'Offline', 'Sin conexión'],
};

const byLanguage = (rows) =>
  Object.fromEntries(
    LANGS.map((lang, index) => [
      lang,
      Object.fromEntries(rows.map(([key, ...texts]) => [key, texts[index]])),
    ]),
  );

/** Wallbox status labels, by language then code. */
export const STATUS_LABELS = byLanguage(STATUS_ROWS);
/** Family labels, by language then family. */
export const FAMILY_LABELS = byLanguage(
  Object.entries(FAMILY_ROWS).map(([family, texts]) => [family, ...texts]),
);

/**
 * The text of a wallbox status, never empty (Gladys ignores an empty text).
 * @param {string} language
 * @param {number|null} code
 * @param {string} family statusFamily(code)
 */
export function statusLabel(language, code, family) {
  const lang = LANGS.includes(language) ? language : 'en';
  const known = code === null || code === undefined ? undefined : STATUS_LABELS[lang][code];
  if (known) {
    return known;
  }
  const label = FAMILY_LABELS[lang][family] ?? FAMILY_LABELS[lang].unknown;
  return family === 'error' && Number.isFinite(code)
    ? `${label} 0x${code.toString(16).toUpperCase()}`
    : label;
}

/** The widget texts, one table per language. */
export const WIDGET_TEXT = {
  en: {
    state: 'State',
    car: 'Car',
    plugged: 'Plugged in',
    unplugged: 'Not plugged in',
    access: 'Charging',
    allowed: 'Allowed',
    blocked: 'Blocked',
    phases: 'Phases',
    power: 'Power',
    session: 'Session',
    current: 'Max current',
    allow: 'Allow',
    block: 'Block',
    setCurrent: 'Current…',
    currentField: 'Maximum current (A)',
    switchPhases: 'Phases',
  },
  fr: {
    state: 'État',
    car: 'Voiture',
    plugged: 'Branchée',
    unplugged: 'Non branchée',
    access: 'Charge',
    allowed: 'Autorisée',
    blocked: 'Bloquée',
    phases: 'Phases',
    power: 'Puissance',
    session: 'Session',
    current: 'Courant max.',
    allow: 'Autoriser',
    block: 'Bloquer',
    setCurrent: 'Courant…',
    currentField: 'Courant maximal (A)',
    switchPhases: 'Phases',
  },
  de: {
    state: 'Zustand',
    car: 'Auto',
    plugged: 'Angesteckt',
    unplugged: 'Nicht angesteckt',
    access: 'Laden',
    allowed: 'Erlaubt',
    blocked: 'Gesperrt',
    phases: 'Phasen',
    power: 'Leistung',
    session: 'Sitzung',
    current: 'Max. Strom',
    allow: 'Erlauben',
    block: 'Sperren',
    setCurrent: 'Strom…',
    currentField: 'Maximaler Ladestrom (A)',
    switchPhases: 'Phasen',
  },
  es: {
    state: 'Estado',
    car: 'Coche',
    plugged: 'Enchufado',
    unplugged: 'No enchufado',
    access: 'Carga',
    allowed: 'Permitida',
    blocked: 'Bloqueada',
    phases: 'Fases',
    power: 'Potencia',
    session: 'Sesión',
    current: 'Corriente máx.',
    allow: 'Permitir',
    block: 'Bloquear',
    setCurrent: 'Corriente…',
    currentField: 'Corriente máxima (A)',
    switchPhases: 'Fases',
  },
};

/** Messages shown by the core in the user's language (multi-language objects). */
export const MESSAGES = {
  notConfigured: {
    en: 'Enter the IP address of your witty Plus wallbox.',
    fr: 'Saisissez l’adresse IP de votre borne witty Plus.',
    de: 'Gib die IP-Adresse deiner witty Plus Wallbox ein.',
    es: 'Introduzca la dirección IP de su cargador witty Plus.',
  },
  invalidHost: (host) => ({
    en: `"${host}" is not a valid address.`,
    fr: `« ${host} » n’est pas une adresse valide.`,
    de: `„${host}“ ist keine gültige Adresse.`,
    es: `«${host}» no es una dirección válida.`,
  }),
  initFailed: {
    en: 'Initialization failed, check the integration logs.',
    fr: 'L’initialisation a échoué, consultez les logs de l’intégration.',
    de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
    es: 'La inicialización ha fallado, consulte los registros de la integración.',
  },
  // Why the wallbox does not answer, by WittyError kind.
  failure: {
    unreachable: (where) => ({
      en: `${where}: no Modbus answer. Check the address, that Modbus TCP is on in the Hager app, and that no other client is connected.`,
      fr: `${where} : pas de réponse Modbus. Vérifiez l’adresse, que le Modbus TCP est activé dans l’appli Hager et qu’aucun autre client n’est connecté.`,
      de: `${where}: keine Modbus-Antwort. Prüfe die Adresse, ob Modbus TCP in der Hager App an ist und ob kein anderer Client verbunden ist.`,
      es: `${where}: sin respuesta Modbus. Compruebe la dirección, que Modbus TCP esté activado en la app Hager y que no haya otro cliente conectado.`,
    }),
    refused: (where) => ({
      en: `${where}: the wallbox refused the request (Modbus exception). Check the unit id.`,
      fr: `${where} : la borne a refusé la demande (exception Modbus). Vérifiez l’unit id.`,
      de: `${where}: die Wallbox hat die Anfrage abgelehnt (Modbus-Ausnahme). Prüfe die Unit-ID.`,
      es: `${where}: el cargador ha rechazado la solicitud (excepción Modbus). Compruebe el unit id.`,
    }),
    not_applied: (where) => ({
      en: `${where}: the wallbox accepted the command but kept its previous value.`,
      fr: `${where} : la borne a accepté la commande mais garde sa valeur précédente.`,
      de: `${where}: die Wallbox hat den Befehl angenommen, aber ihren alten Wert behalten.`,
      es: `${where}: el cargador aceptó la orden pero mantiene su valor anterior.`,
    }),
  },
  // The "Test the connection" action.
  testOk: (product, serial, firmware) => ({
    en: `${product} (serial ${serial}, firmware ${firmware}): connected.`,
    fr: `${product} (n° ${serial}, micrologiciel ${firmware}) : connectée.`,
    de: `${product} (Nr. ${serial}, Firmware ${firmware}): verbunden.`,
    es: `${product} (n.º ${serial}, firmware ${firmware}): conectado.`,
  }),
  // Commands: the toast of the widget and the result of scene actions.
  notReady: {
    en: 'The wallbox has not answered yet: try again in a few seconds.',
    fr: 'La borne n’a pas encore répondu : réessayez dans quelques secondes.',
    de: 'Die Wallbox hat noch nicht geantwortet: versuche es in ein paar Sekunden erneut.',
    es: 'El cargador aún no ha respondido: inténtelo de nuevo en unos segundos.',
  },
  addDevice: {
    en: 'Add the wallbox from the Discovery tab of the integration first.',
    fr: 'Ajoutez d’abord la borne depuis l’onglet Découverte de l’intégration.',
    de: 'Füge die Wallbox zuerst im Tab Entdecken der Integration hinzu.',
    es: 'Añada primero el cargador desde la pestaña Descubrimiento de la integración.',
  },
  unknownCharger: {
    en: 'This wallbox is not the one configured in the integration.',
    fr: 'Cette borne n’est pas celle configurée dans l’intégration.',
    de: 'Diese Wallbox ist nicht die in der Integration konfigurierte.',
    es: 'Este cargador no es el configurado en la integración.',
  },
  currentOutOfRange: (min, max) => ({
    en: `The maximum current must be between ${min} and ${max} A.`,
    fr: `Le courant maximal doit être compris entre ${min} et ${max} A.`,
    de: `Der maximale Ladestrom muss zwischen ${min} und ${max} A liegen.`,
    es: `La corriente máxima debe estar entre ${min} y ${max} A.`,
  }),
  currentSet: (amps) => ({
    en: `Maximum current set to ${amps} A.`,
    fr: `Courant maximal réglé sur ${amps} A.`,
    de: `Maximaler Ladestrom auf ${amps} A gestellt.`,
    es: `Corriente máxima ajustada a ${amps} A.`,
  }),
  allowed: {
    en: 'Charging allowed.',
    fr: 'Charge autorisée.',
    de: 'Laden erlaubt.',
    es: 'Carga permitida.',
  },
  blocked: {
    en: 'Charging blocked.',
    fr: 'Charge bloquée.',
    de: 'Laden gesperrt.',
    es: 'Carga bloqueada.',
  },
  phasesSet: {
    one: {
      en: 'Charging on one phase from the next charge start.',
      fr: 'Charge en monophasé dès la prochaine reprise de charge.',
      de: 'Einphasiges Laden ab dem nächsten Ladebeginn.',
      es: 'Carga monofásica desde el próximo inicio de carga.',
    },
    three: {
      en: 'Charging on three phases from the next charge start.',
      fr: 'Charge en triphasé dès la prochaine reprise de charge.',
      de: 'Dreiphasiges Laden ab dem nächsten Ladebeginn.',
      es: 'Carga trifásica desde el próximo inicio de carga.',
    },
  },
  unknownPhases: {
    en: 'Choose one or three phases.',
    fr: 'Choisissez monophasé ou triphasé.',
    de: 'Wähle einphasig oder dreiphasig.',
    es: 'Elija monofásico o trifásico.',
  },
};

/** Several multi-language messages joined per language. */
export function joinMessages(messages, separator = '\n') {
  return Object.fromEntries(
    LANGS.map((lang) => [lang, messages.map((message) => message[lang]).join(separator)]),
  );
}
