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

## Am Handy

Die Home-Assistant-App zeigt GrowAssistent als Panel an. Die eigene GrowAssistent-Mobile-App und „Mobiler Zugriff“
werden dafür nicht gebraucht.

## Daten und Backup

Alle Daten liegen in der App (`/data/growassistent.db`) und sind im Home-Assistant-Backup enthalten. Während des
Backups wird die App kurz angehalten. Sicherungen aus der Desktop-App lassen sich über *Backup importieren* übernehmen.

## Lizenz

In der Home-Assistant-App sind alle Funktionen ohne Lizenzschlüssel freigeschaltet.
