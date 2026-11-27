# GrowAssistent

Pflanzen-Tagebuch mit Phasen, Aufgaben, Licht-, Klima- und Gieß-Empfehlungen – direkt in Home Assistant.

## Einrichtung

1. App installieren und starten.
2. In der Seitenleiste **GrowAssistent** öffnen.
3. Unter **Geräte → Aus Home Assistant importieren** Sensoren, Steckdosen, Lampen, Lüfter und Kameras übernehmen.
   Adresse und Zugang zu Home Assistant sind schon eingerichtet – ein Token ist nicht nötig.

## Was im Hintergrund läuft

Auch wenn die Oberfläche geschlossen ist:

- Messwerte der importierten Geräte werden regelmäßig gelesen und gespeichert (Intervall unter *Integrationen*).
- Automatisierungen (Zeitplan, Licht nach Pflanzenphase, Wenn-dann-Regeln) schalten die Steckdosen.
- Benachrichtigungen per ntfy werden verschickt.

Nur bei offener Oberfläche laufen: virtuelle Sensoren (Werte aus Kamerabildern lesen) und die automatischen Fotos
des Foto-Tagebuchs.

## Dashboard-Karten

Die App stellt ihre Werte als Entitäten in Home Assistant bereit – für Kacheln, Anzeigen und Verläufe im Dashboard:

| Gerät | Entitäten |
|---|---|
| **GrowAssistent** | Aktive Pflanzen, Offene Aufgaben heute (mit Liste), Nächste Ernte, Letzte Ernte, Ertrag gesamt |
| **je Ort** (z. B. Growbox) | Temperatur, Luftfeuchte, VPD (mit Zielbereich), Licht-Empfehlung, Licht laut Plan, Pflanzen |
| **je Pflanze** | Phase (mit Tag, Woche, Sorte, Phasenplan als Attribute), Tag, Fortschritt, Tage bis zur Ernte, Ertrag, Offene Aufgaben, Knöpfe „Gegossen“, „Gedüngt“, „Erledigt: …“ |

Die Entitäten heißen `sensor.growassistent_…` bzw. `binary_sensor.growassistent_…`.

- **Mit Mosquitto** (App „Mosquitto broker“ installiert): Die Entitäten erscheinen als Geräte unter
  *Einstellungen → Geräte & Dienste → MQTT* und lassen sich umbenennen und Bereichen zuordnen. Empfohlen.
- **Ohne Mosquitto**: Die Entitäten gibt es trotzdem, aber ohne Gerät und nicht bearbeitbar. Nach einem Neustart von
  Home Assistant fehlen sie bis zu 10 Minuten.

Die **Knöpfe** tragen die Aufgabe für heute als erledigt ein (wie das Abhaken in der App). Es gibt einen Knopf je Aufgabe
der aktuellen Phase; ist sie heute nicht fällig oder schon erledigt, passiert nichts. Knöpfe gibt es nur mit Mosquitto.

Wird Mosquitto später installiert, stellt die App innerhalb von 5 Minuten selbst um.

## Am Handy

Die Home-Assistant-App zeigt GrowAssistent als Panel an. Die eigene GrowAssistent-Mobile-App und „Mobiler Zugriff“
werden dafür nicht gebraucht.

## Daten und Backup

Alle Daten liegen in der App (`/data/growassistent.db`) und sind im Home-Assistant-Backup enthalten. Während des
Backups wird die App kurz angehalten. Sicherungen aus der Desktop-App lassen sich über *Backup importieren* übernehmen.

## Lizenz

In der Home-Assistant-App sind alle Funktionen ohne Lizenzschlüssel freigeschaltet.
