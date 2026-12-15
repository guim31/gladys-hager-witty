# Hager witty

Überwache und steuere eine **Hager witty Plus** Wallbox aus Gladys, lokal, über **Modbus TCP**:
Auto angesteckt, Ladezustand, Leistung, Strom und Spannung pro Phase, Energie der Sitzung, Status
und Fehler der Wallbox; Laden erlauben oder sperren, maximalen Ladestrom einstellen, zwischen ein-
und dreiphasig wechseln.

> **Ohne die Hardware entwickelt: Rückmeldungen willkommen.** Die Integration folgt der offiziellen
> Registertabelle von Hager („WittyPlus ModbusTCP server developer's Guide“ v1.0.1) und wurde gegen
> eine simulierte Wallbox getestet, nicht gegen eine echte. Melde, was funktioniert und was nicht,
> im [GitHub-Repository](https://github.com/guim31/gladys-hager-witty/issues).

## Voraussetzungen

- Eine **witty Plus** Wallbox. Laut Hager hat nur die witty Plus einen Modbus-TCP-Server: witty
  start, share, park, pro und one sprechen nur OCPP (oder gar kein Protokoll).
- **Modbus TCP eingeschaltet** in der Hager App: standardmäßig ist es aus.
- Die Wallbox in deinem lokalen Netzwerk mit einer **festen IP-Adresse** (DHCP-Reservierung im
  Router).
- Kein anderer Modbus-Client verbunden: die Wallbox nimmt **nur eine Verbindung gleichzeitig** an.
  Ein Hager flow Energiemanager (XEM470) oder ein anderes Smart-Home-System, das per Modbus mit
  derselben Wallbox spricht, kann sie nicht mit Gladys teilen.

## Konfiguration

Öffne in Gladys **Integrationen → Hager witty → Konfiguration**:

| Feld                       | Was eintragen                                               |
| -------------------------- | ----------------------------------------------------------- |
| IP-Adresse der Wallbox     | die feste Adresse der Wallbox, z. B. `192.0.2.20`           |
| Modbus-TCP-Port            | `502` (der Port der Wallbox)                                |
| Unit-ID                    | `1` (die Unit-ID der Wallbox)                               |
| Aktualisierungsintervall   | 10, 15 oder 30 Sekunden                                     |
| Sprache der Funktionsnamen | Namen der Funktionen eines neuen Geräts und der Statustexte |

Speichere und nutze dann **Verbindung testen**: Die Aktion zeigt die Produktreferenz, die Seriennummer und
die Firmware der Wallbox. Füge die Wallbox dann im Tab **Entdecken** hinzu.

## Aktualisierung und Modbus-Verbindung

Die Integration liest die Wallbox standardmäßig alle 10 Sekunden (4 kleine Abfragen weniger
Register). Die Modbus-Verbindung **bleibt offen** zwischen zwei Abfragen: Die Wallbox wendet ihre
eigenen **Ersatzwerte** an (Strom, Verfügbarkeit, Phasen, in der Hager App oder von einem anderen
Modbus-Client eingestellt), wenn die Verbindung abbricht, und die Anleitung von Hager sagt nicht,
nach welcher Zeit eine stille Verbindung als verloren gilt. Deshalb ist das längste Intervall 30
Sekunden.

Wenn die Integration stoppt (Neustart von Gladys, Update), bricht die Verbindung ab und die Wallbox
wendet ihre Ersatzwerte an, bis die Integration sich wieder verbindet. Die Integration schreibt
deine letzten Befehle beim Wiederverbinden nicht erneut: Stelle die gewünschten Ersatzwerte in der
Hager App ein oder führe den Befehl erneut aus.

## Das Wallbox-Gerät

| Funktion                                          | Typ in Gladys                         |
| ------------------------------------------------- | ------------------------------------- |
| Anschluss (verfügbar, belegt, nicht verfügbar...) | Ladestation: Anschlussstatus          |
| Ladezustand (lädt, pausiert, verbunden...)        | Ladestation: Ladezustand              |
| Auto angesteckt                                   | Elektrofahrzeug: angesteckt           |
| Laden erlaubt (Befehl)                            | Elektrofahrzeug: Ladeschalter         |
| Ladeleistung, Leistung L1, L2, L3                 | Leistung (W)                          |
| Stromstärke L1, L2, L3                            | Strom (A)                             |
| Spannung L1, L2, L3                               | Spannung (V)                          |
| Energie der Sitzung                               | geladene Energie (letzte Ladung, kWh) |
| Geladene Energie (gesamt)                         | Energiezählerstand (kWh)              |
| Maximaler Ladestrom (Befehl, 6 A bis zum Limit)   | Zielstrom (A)                         |
| Phasen (Befehl: ein- oder dreiphasig)             | Auswahl                               |
| Status der Wallbox (lädt, Pause: Solar...)        | Text                                  |
| Online                                            | Eingangszustand                       |

- **Laden erlaubt** ist die „Verfügbarkeit“ der Wallbox: Ausschalten sperrt die ganze Wallbox
  (ihre Anzeige wird rot), bis sie wieder eingeschaltet wird.
- **Maximaler Ladestrom** ist der Strom, den die Wallbox dem Auto anbietet, von 6 A bis zum Limit
  ihres Drehschalters (16 oder 32 A). Der Strom des Autos folgt dann dem PWM-Signal in Schritten von etwa 0,6 A.
- **Phasen** funktioniert nur bei einer Wallbox, die für die Phasenumschaltung verkabelt und
  eingerichtet ist. Die Änderung gilt ab dem nächsten Ladebeginn.
- Jeder Befehl wird zurückgelesen: Gladys zeigt den Wert, den die Wallbox wirklich hat, und einen
  Fehler, wenn die Wallbox ihren alten Wert behalten hat.
- Ein Wert, den die Wallbox nicht misst (Wallbox ohne Energiezähler), wird nicht angezeigt.

## Zählerstand der geladenen Energie

Die witty Plus liefert die Energie der laufenden (oder letzten) Sitzung, keinen Gesamtzähler. Für
das Energie-Dashboard von Gladys führt die Integration einen eigenen Zählerstand in ihrem
Datenvolume: die Summe der Sitzungen, die sie gesehen hat, plus die laufende. Eine Sitzung, die
beginnt und endet, während die Integration gestoppt ist, wird nicht gezählt: Dieser Zählerstand ist
kein geeichter Zähler.

## Widget

Das Widget **Hager witty** zeigt die Leistung, die Energie der Sitzung und den maximalen Ladestrom
(Live-Kacheln), den Status der Wallbox, ob ein Auto angesteckt ist, ob Laden erlaubt ist und die
Phasen. Seine Tasten: **Erlauben** oder **Sperren**, **Strom…** (ein Formular fragt den maximalen
Ladestrom ab) und der Phasenwechsel. Drei Einstellungen blenden die Taste Erlauben/Sperren, die
Stromtaste oder die Phasentaste aus. Sperren fragt nach einer Bestätigung: Es stoppt ein laufendes
Laden.

## Szenen-Auslöser

- **witty: Auto angesteckt**: Ein Auto wurde gerade angesteckt.
- **witty: Laden begonnen**: Das Auto beginnt Strom zu ziehen, einmal pro Sitzung (Pause und
  Fortsetzen lösen es nicht erneut aus).
- **witty: Laden beendet**: Die Wallbox meldet das Laden als beendet (Auto voll oder Limit des
  Autos erreicht), oder die Sitzung ist nach einer Ladung zu Ende (Auto abgesteckt). Variablen:
  geladene Energie (kWh), Ladedauer (Minuten), Name der Wallbox.

Keiner davon wird beim Start der Integration ausgelöst.

## Szenen-Aktion

**witty-Phasen einstellen**: ein- oder dreiphasig, ab dem nächsten Ladebeginn. Der maximale
Ladestrom und „Laden erlaubt“ sind Funktionen des Geräts: Stelle sie mit der üblichen Aktion
**Gerät steuern** ein.

## Szenen-Beispiele

- Zu Beginn der Niedertarifzeit Laden erlauben, am Ende sperren.
- Laden beendet → Nachricht senden „Das Auto ist geladen: {geladene Energie} kWh“.
- Solarüberschuss unter 4 kW → einphasig mit 6 A; über 7 kW → dreiphasig.

## Fehlerbehebung

| Was du siehst                          | Was prüfen                                                                                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| „keine Modbus-Antwort“                 | die Adresse; Modbus TCP in der Hager App an; kein anderer Modbus-Client (flow Energiemanager, andere Software) verbunden; die Wallbox mit Strom |
| „hat die Anfrage abgelehnt“            | die Unit-ID (1)                                                                                                                                 |
| „ihren alten Wert behalten“            | Phasenumschaltung nicht eingerichtet, oder Wallbox von einem anderen System gesteuert                                                           |
| Status „Pause: Modbus verloren“        | die Integration war gestoppt: die Wallbox wendet ihre Ersatzwerte an                                                                            |
| Manche Funktionen bekommen keinen Wert | deine Wallbox misst sie nicht (kein Energiezähler), oder ältere Firmware                                                                        |

`LOG_LEVEL=debug` in den Protokollen der Integration zeigt jede Abfrage.

## Grenzen

- **Nur witty Plus.** Die witty Solar hat eine andere Modbus-Tabelle; die anderen witty haben keine.
- Eine Wallbox pro Installation der Integration.
- Kein Gesamtenergie-Register in der Wallbox: Der Zählerstand wird von der Integration gezählt.
- RFID-Ausweise, Kabelverriegelung und Ersatzwerte werden nicht verwaltet.
- Das CP-Status-Register wird als zwei ASCII-Zeichen gelesen („C2“), wie die Anleitung es typisiert;
  eine Firmware, die eine Zahl sendet, wird als Position in der Liste der Anleitung gelesen. An
  einer echten Wallbox zu bestätigen.
- Ohne die Hardware entwickelt: Rückmeldungen willkommen.
