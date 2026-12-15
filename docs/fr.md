# Hager witty

Suivez et pilotez une borne de recharge **Hager witty Plus** depuis Gladys, en local, par **Modbus
TCP** : voiture branchée, état de la charge, puissance, courant et tension par phase, énergie de la
session, état et erreurs de la borne ; autoriser ou bloquer la charge, régler le courant maximal,
passer de monophasé à triphasé.

> **Développée sans le matériel : vos retours sont les bienvenus.** L'intégration suit la table de
> registres officielle de Hager (« WittyPlus ModbusTCP server developer's Guide » v1.0.1) et a été
> testée contre une borne simulée, pas une vraie. Dites ce qui marche et ce qui ne marche pas sur le
> [dépôt GitHub](https://github.com/guim31/gladys-hager-witty/issues).

## Prérequis

- Une borne **witty Plus**. Selon Hager, seule la witty Plus a un serveur Modbus TCP : les witty
  start, share, park, pro et one ne parlent qu'OCPP (ou aucun protocole).
- Le **Modbus TCP activé** dans l'appli mobile Hager : il est désactivé par défaut.
- La borne sur votre réseau local avec une **adresse IP fixe** (réservation DHCP dans votre box).
- Aucun autre client Modbus connecté : la borne n'accepte **qu'une connexion à la fois**. Un
  gestionnaire d'énergie Hager flow (XEM470) ou une autre domotique qui parle Modbus à la même borne
  ne peut pas la partager avec Gladys.

## Configuration

Dans Gladys, ouvrez **Intégrations → Hager witty → Configuration** :

| Champ                              | Que saisir                                                  |
| ---------------------------------- | ----------------------------------------------------------- |
| Adresse IP de la borne             | l'adresse fixe de la borne, par ex. `192.0.2.20`            |
| Port Modbus TCP                    | `502` (le port de la borne)                                 |
| Unit id                            | `1` (l'unit id de la borne)                                 |
| Intervalle de rafraîchissement     | 10, 15 ou 30 secondes                                       |
| Langue des noms de fonctionnalités | noms des fonctionnalités d'un nouvel appareil, et des états |

Enregistrez, puis utilisez **Tester la connexion** : elle affiche la référence, le numéro de série
et le micrologiciel de la borne. Ajoutez ensuite la borne depuis l'onglet **Découverte**.

## Rafraîchissement et liaison Modbus

L'intégration lit la borne toutes les 10 secondes par défaut (4 petites lectures de quelques
registres). La connexion Modbus **reste ouverte** entre deux lectures : la borne applique ses
propres **valeurs de repli** (courant, disponibilité, phases, réglées dans l'appli Hager ou par un
autre client Modbus) quand la liaison tombe, et le guide de Hager ne dit pas au bout de combien de
temps une liaison silencieuse compte comme perdue. D'où un intervalle de 30 secondes au plus.

Quand l'intégration s'arrête (redémarrage de Gladys, mise à jour), la liaison tombe et la borne
applique ses valeurs de repli jusqu'à la reconnexion. L'intégration ne réécrit pas vos dernières
commandes à la reconnexion : réglez les valeurs de repli voulues dans l'appli Hager, ou relancez la
commande.

## L'appareil borne

| Fonctionnalité                                       | Type dans Gladys                          |
| ---------------------------------------------------- | ----------------------------------------- |
| Connecteur (disponible, occupé, indisponible...)     | borne de recharge : état du connecteur    |
| État de la charge (en charge, en pause, connecté...) | borne de recharge : état de la charge     |
| Voiture branchée                                     | véhicule électrique : branché             |
| Charge autorisée (commande)                          | véhicule électrique : interrupteur charge |
| Puissance de charge, puissance L1, L2, L3            | puissance (W)                             |
| Courant L1, L2, L3                                   | courant (A)                               |
| Tension L1, L2, L3                                   | tension (V)                               |
| Énergie de la session                                | énergie ajoutée (dernière charge, kWh)    |
| Énergie chargée (cumul)                              | index d'énergie (kWh)                     |
| Courant maximal (commande, de 6 A à la limite)       | courant cible (A)                         |
| Phases (commande : monophasé ou triphasé)            | sélection                                 |
| État de la borne (en charge, pause : solaire...)     | texte                                     |
| En ligne                                             | état d'entrée                             |

- **Charge autorisée** est la « disponibilité » de la borne : la couper verrouille toute la borne
  (son écran passe au rouge) jusqu'à ce qu'elle soit rétablie.
- **Courant maximal** est le courant que la borne propose à la voiture, de 6 A jusqu'à la limite
  de sa roue codeuse (16 ou 32 A). Le courant de la voiture suit alors le signal PWM, par pas d'environ 0,6 A.
- **Phases** ne marche que sur une borne câblée et réglée pour la commutation de phases. Le
  changement s'applique à la prochaine reprise de charge.
- Chaque commande est relue : Gladys montre la valeur que la borne tient vraiment, et une erreur
  quand la borne a gardé sa valeur précédente.
- Une valeur que la borne ne mesure pas (borne sans compteur d'énergie) n'est pas affichée.

## Index d'énergie chargée

La witty Plus donne l'énergie de la session en cours (ou de la dernière), pas un compteur total.
Pour alimenter le tableau de bord énergie de Gladys, l'intégration tient son propre index dans son
volume de données : la somme des sessions qu'elle a vues, plus la session en cours. Une session qui
commence et finit pendant que l'intégration est arrêtée n'est pas comptée : cet index n'est pas un
compteur étalonné.

## Widget

Le widget **Hager witty** affiche la puissance, l'énergie de la session et le courant maximal
(tuiles en direct), l'état de la borne, si une voiture est branchée, si la charge est autorisée et
les phases. Ses boutons : **Autoriser** ou **Bloquer**, **Courant…** (un formulaire demande le
courant maximal) et le passage mono/tri. Trois réglages masquent le bouton autoriser/bloquer, celui du
courant ou celui des phases. Bloquer demande une confirmation : cela arrête une charge en cours.

## Déclencheurs de scène

- **witty : voiture branchée** : une voiture vient d'être branchée.
- **witty : charge commencée** : la voiture commence à consommer, une fois par session (une pause
  puis une reprise ne le relancent pas).
- **witty : charge terminée** : la borne indique la charge terminée (voiture pleine, ou limite de la
  voiture atteinte), ou la session s'est close (voiture débranchée) après une charge. Variables :
  énergie chargée (kWh), durée de charge (minutes), nom de la borne.

Aucun ne se déclenche au démarrage de l'intégration.

## Action de scène

**Régler les phases de la witty** : monophasé ou triphasé, dès la prochaine reprise de charge. Le
courant maximal et « charge autorisée » sont des fonctionnalités de l'appareil : réglez-les avec
l'action habituelle **Contrôler un appareil**.

## Exemples de scènes

- Au début des heures creuses, autoriser la charge ; à la fin, la bloquer.
- Charge terminée → envoyer un message « La voiture est chargée : {énergie chargée} kWh ».
- Surplus solaire sous 4 kW → monophasé à 6 A ; au-dessus de 7 kW → triphasé.

## Dépannage

| Ce que vous voyez                       | Que vérifier                                                                                                                                      |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| « pas de réponse Modbus »               | l'adresse ; le Modbus TCP activé dans l'appli Hager ; aucun autre client Modbus (gestionnaire flow, autre logiciel) connecté ; la borne alimentée |
| « la borne a refusé la demande »        | l'unit id (1)                                                                                                                                     |
| « garde sa valeur précédente »          | commutation de phases non configurée, ou borne gérée par un autre système                                                                         |
| État « Pause : Modbus perdu »           | l'intégration était arrêtée : la borne applique ses valeurs de repli                                                                              |
| Des fonctionnalités restent sans valeur | votre borne ne les mesure pas (pas de compteur), ou micrologiciel plus ancien                                                                     |

`LOG_LEVEL=debug` dans les logs de l'intégration montre chaque lecture.

## Limites

- **witty Plus seulement.** La witty Solar a une autre table Modbus ; les autres witty n'en ont pas.
- Une borne par installation de l'intégration.
- Pas de registre d'énergie totale sur la borne : l'index est compté par l'intégration.
- Les badges RFID, le verrou du câble et les valeurs de repli ne sont pas gérés.
- Le registre d'état CP est lu comme deux caractères ASCII (« C2 »), comme le guide le type ; un
  micrologiciel qui enverrait un nombre est lu comme la position dans la liste du guide. À
  confirmer sur une vraie borne.
- Développée sans le matériel : vos retours sont les bienvenus.
