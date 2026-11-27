# Änderungen

## 1.9.12.4

- Installation und Updates laden ein fertiges Image herunter, statt es auf dem Gerät zu bauen. Auf schwachen Geräten
  (Raspberry Pi 3) kann das Bauen Home Assistant den Speicher nehmen – vermutlich der Grund, warum das Update auf
  1.9.12.3 dort abbrach.
- Training je Pflanze wählbar: LST, Topping, Mainlining – mit Schritt-für-Schritt-Anleitung, Tipps und häufigen
  Fehlern in der Pflanzenansicht und im Regelwerk. Trainings-Aufgaben (und ihre Knöpfe) gibt es nur für gewählte Methoden.

## 1.9.12.3

- Dashboard-Karten: Werte der App als Entitäten in Home Assistant – Übersicht (aktive Pflanzen, nächste/letzte
  Ernte, Ertrag), je Ort (Temperatur, Luftfeuchte, VPD, Licht) und je Pflanze (Phase, Tag, Fortschritt, Tage bis zur
  Ernte, Ertrag). Über MQTT-Discovery, wenn Mosquitto installiert ist, sonst über die REST-API.
- Aufgaben: offene Aufgaben heute (gesamt und je Pflanze, mit Liste und Überfälligkeit) – gleiche Berechnung wie in der
  Oberfläche.
- Knöpfe je Pflanze („Gegossen“, „Gedüngt“, „Erledigt: …“) für die Aufgaben der aktuellen Phase; Drücken trägt die
  Aufgabe für heute als erledigt ein (nur mit Mosquitto).

## 1.9.12.2

- Home Assistant unter „Integrationen“: Adresse, Token und Netzwerksuche ausgeblendet – die Verbindung richtet die
  App selbst ein. „Verbindung testen“ und „Geräte importieren“ bleiben.

## 1.9.12.1

- Tuya-Einrichtung und USB-Kameras ausgeblendet: Tuya-Geräte richtest du in Home Assistant ein (Integration
  „Tuya“) und übernimmst sie über „Geräte → Aus Home Assistant“.
- README mit Schritt-für-Schritt-Anleitung.

## 1.9.12

- Erste Version als Home-Assistant-App: Oberfläche als Panel (Ingress), Home Assistant als Geräte-Quelle ohne
  Token, Hintergrund-Dienst für Messwerte und Automatisierungen, Daten im HA-Backup.
