# GrowAssistent für Home Assistant

Pflanzen-Tagebuch mit Phasen, Aufgaben, Licht-, Klima- und Gieß-Empfehlungen – als App direkt in Home Assistant.
Sensoren, Steckdosen, Lampen, Lüfter und Kameras kommen ohne Einrichtung aus Home Assistant.

[![Repository zu Home Assistant hinzufügen](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fdavidduckwitz%2Fgrowassistant-homeassistant-integration)

## Was die App kann

- Pflanzen mit Phasen, Aufgaben und Kalender; Sorten-, Dünger- und Erden-Katalog; Ernte und Foto-Tagebuch
- Licht-, Klima- (VPD) und Gieß-Empfehlungen je Ort
- Geräte aus Home Assistant: Messwerte mit Verlauf, Kamerabilder, Steckdosen schalten
- Automatisierungen (Zeitplan, Licht nach Pflanzenphase, Wenn-dann-Regeln) – laufen auch bei geschlossener Oberfläche
- Werte als Entitäten für Dashboard-Karten (Growbox, Pflanzen, Ernten, offene Aufgaben) und Knöpfe zum Abhaken
- Alle Funktionen ohne Lizenzschlüssel

## Voraussetzungen

- **Home Assistant OS** oder **Home Assistant Supervised** – nur dort gibt es Apps (früher „Add-ons“).
  Mit Home Assistant Container oder Core lässt sich die App nicht installieren.
- Raspberry Pi (64 oder 32 Bit, ab Pi 3) oder PC/NUC (amd64)
- Etwa 150 MB freier Speicher

## Installation – Schritt für Schritt

### 1. Repository hinzufügen

**Mit einem Klick:** Auf den Knopf oben klicken, deinen Home Assistant auswählen und **Hinzufügen** bestätigen.

**Von Hand:**
1. In Home Assistant **Einstellungen → Apps** öffnen.
2. Unten rechts auf **App-Store** klicken.
3. Oben rechts auf **⋮** (drei Punkte) → **Repositories**.
4. Diese Adresse eintragen und **Hinzufügen** klicken:
   ```
   https://github.com/davidduckwitz/growassistant-homeassistant-integration
   ```
5. Fenster schließen.

### 2. App installieren

1. Im App-Store oben rechts **⋮ → Nach Updates suchen** wählen und die Seite neu laden (F5).
2. Im Abschnitt **GrowAssistent** die App **GrowAssistent** öffnen.
3. **Installieren** klicken. Das dauert einige Minuten (auf einem Raspberry Pi 3 bis etwa 10 Minuten) –
   die Seite währenddessen offen lassen.

### 3. Starten

1. Auf der Seite der App:
   - **Beim Start starten** einschalten (startet die App nach einem Neustart von Home Assistant mit),
   - **Watchdog** einschalten (startet die App neu, falls sie abstürzt),
   - **In Seitenleiste anzeigen** einschalten.
2. **Starten** klicken.
3. Im Reiter **Protokoll** sollten nach einigen Sekunden diese Zeilen stehen:
   ```
   [growassistent] Home-Assistant-App: alle Funktionen ohne Lizenz freigeschaltet
   [worker] gestartet
   ```

### 4. Einrichten

1. **GrowAssistent** in der Seitenleiste öffnen.
2. **Orte & Licht → Geräte → Aus Home Assistant**: Die App listet die passenden Geräte aus Home Assistant
   (Sensoren, Steckdosen, Lampen, Lüfter, Kameras). Gewünschte auswählen, Art und Ort festlegen, **importieren**.
   Ein Zugangstoken ist nicht nötig – die Verbindung richtet die App selbst ein.
3. Unter **Orte & Licht** einen Ort anlegen (z. B. „Growzelt“) und die Geräte zuordnen.
4. Mit **Pflanze hinzufügen** die erste Pflanze mit Keimdatum anlegen – Phasen und Aufgaben werden berechnet.
5. Optional unter **Automatisierung** Regeln anlegen, z. B. „Licht nach Empfehlung“ für die Steckdose der Lampe.
   Regeln schalten echte Geräte – vor dem Aktivieren prüfen.

Am Handy: In der Home-Assistant-App erscheint GrowAssistent ebenfalls in der Seitenleiste.

## Dashboard-Karten

Die App stellt ihre Werte als Entitäten bereit – für Kacheln, Anzeigen und Verläufe in deinen Dashboards:

| Gerät | Entitäten (Beispiele) |
|---|---|
| **GrowAssistent** | `sensor.growassistent_plants_active`, `…_tasks_open`, `…_next_harvest`, `…_last_harvest`, `…_harvest_total` |
| **je Ort**, z. B. „Growbox“ | `sensor.growassistent_growbox_temperature`, `…_humidity`, `…_vpd`, `…_light_recommended`, `…_plants`, `binary_sensor.growassistent_growbox_light_on_plan` |
| **je Pflanze**, z. B. „Northern Lights“ | `sensor.growassistent_northern_lights_phase`, `…_day`, `…_progress`, `…_harvest_in`, `…_tasks_open`, `…_yield`; Knöpfe `button.growassistent_northern_lights_done_water` („Gegossen“), `…_done_feed` („Gedüngt“) u. a. |

**Empfohlen:** die App **Mosquitto broker** installieren und die **MQTT**-Integration einrichten (Home Assistant
schlägt sie nach der Installation vor). Dann erscheinen Growbox und Pflanzen als eigene Geräte unter
*Einstellungen → Geräte & Dienste → MQTT* und lassen sich Bereichen zuordnen. Ohne Mosquitto gibt es die Entitäten
auch, aber ohne Gerät – und ohne Knöpfe.

Beispiel-Karte (Dashboard bearbeiten → **Karte hinzufügen** → **Manuell**; Namen an deine Orte/Pflanzen anpassen):

```yaml
type: vertical-stack
cards:
  - type: tile
    entity: sensor.growassistent_northern_lights_phase
    name: Northern Lights
    icon: mdi:cannabis
  - type: glance
    entities:
      - entity: sensor.growassistent_northern_lights_day
        name: Tag
      - entity: sensor.growassistent_northern_lights_progress
        name: Fortschritt
      - entity: sensor.growassistent_northern_lights_harvest_in
        name: Ernte in
  - type: gauge
    entity: sensor.growassistent_growbox_vpd
    name: VPD Growbox
    min: 0
    max: 2
    severity:
      green: 0.8
      yellow: 1.3
      red: 1.6
  - type: entities
    title: Heute
    entities:
      - entity: sensor.growassistent_northern_lights_tasks_open
        name: Offene Aufgaben
      - entity: button.growassistent_northern_lights_done_water
      - entity: button.growassistent_northern_lights_done_feed
  - type: history-graph
    hours_to_show: 24
    entities:
      - sensor.growassistent_growbox_temperature
      - sensor.growassistent_growbox_humidity
```

## Updates

Neue Versionen zeigt Home Assistant unter **Einstellungen → Apps** bzw. bei den Updates an.
**Aktualisieren** klicken – deine Daten bleiben erhalten.

## Daten und Backup

- Alle Daten liegen in der App und sind in jedem **Home-Assistant-Backup** enthalten
  (Einstellungen → System → Backups). Während des Backups wird die App kurz angehalten.
- Sicherungen aus der Desktop-App lassen sich in GrowAssistent über **Einstellungen → Backup importieren** übernehmen.

## Wenn etwas nicht klappt

| Problem | Lösung |
|---|---|
| GrowAssistent erscheint nicht im App-Store | **⋮ → Nach Updates suchen**, Seite neu laden; prüfen, ob das Repository unter **⋮ → Repositories** steht. |
| Installation bricht ab | **Einstellungen → System → Protokolle**, oben rechts **Supervisor** wählen – die letzten Zeilen zeigen den Grund (häufig: zu wenig Speicher frei). |
| Seitenleiste zeigt „Verbindung getrennt“ | Home Assistant startet gerade neu – kurz warten. |
| Keine Geräte beim Import | Nur Geräte mit passenden Entitäten (Temperatur, Luftfeuchte, Schalter, Licht, Lüfter, Kamera) werden angeboten. |
| Automatisierung schaltet nicht | Im Protokoll der App nach Zeilen mit `[worker]` suchen; Regel unter **Automatisierung** auf „aktiv“ prüfen. |

## Deinstallieren

**Einstellungen → Apps → GrowAssistent → Deinstallieren.** Dabei werden auch die Daten der App gelöscht –
vorher bei Bedarf unter **Einstellungen → Backup exportieren** sichern.

## Lizenz

Kostenlos nutzbar in deinem Home Assistant, alle Rechte vorbehalten – Details in [LICENSE](LICENSE).
Bilder, Bibliotheken und Schriften Dritter: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Version 1.9.12.4 · Weitere Infos in [growassistent/DOCS.md](growassistent/DOCS.md)

---

**GrowAssistent als Desktop-App für Windows:** [www.davidduckwitz.de/shop/software/grow-assistant-windows](https://www.davidduckwitz.de/shop/software/grow-assistant-windows/)
