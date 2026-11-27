# Plan: Analyse der Web-App „GrowAssistent" und priorisierte Verbesserungsvorschläge

**Plan-Typ:** Coding-Analyse
**Geschätzte Komplexität:** Mittel
**Komplexitäts-Punktzahl:** 8/5
**Gesamt-Schritte:** 6
**Ausführungs-Strategie:** sequential
**Gesamt-Risiko:** Gering (nur Analyse, keine Änderungen)
**Geschätzte Kosten:** ~3200 Tokens

## Kontext / Befund der App

GrowAssistent ist eine **vanilla-HTML/JS-Web-App** (kein Build-System, kein package.json) mit drei Kernmodulen:

- `db.js` – statisches Regelwerk: Pflanzenarten (`PLANT_TYPES`), Phasen, Aufgaben (`tasks`), Sorten-Import (`data/strains.json`, 79 KB), Normalisierung.
- `app.js` – Zentraler State (localStorage / Tauri-SQLite-Snapshot), Wachstums-/Aufgaben-Engine, DOM-Rendering via massives `innerHTML`.
- `advisor.js` – reine Logik ohne DOM: astronomische Tageslänge (CBM-Modell), VPD, Standort-/Lichtanalyse.
- `platform.js` – Plattformschicht: Browser (localStorage) vs. Tauri-Desktop (SQLite), plus Home-Assistant-Integration (Geräte, Messwerte, Discovery).

Datenspeicher: Browser = `localStorage` (Snapshot `growassistent.v1`, Version 4); Desktop = SQLite. Alles offline-fähig, Libraries lokal (Tailwind Play-CDN, Lucide), Inter über CDN.

## Analyse-Schritte

### 1. Rendering- und XSS-Prüfung
`app.js` rendert fast alle Ansichten über `innerHTML` mit Template-Literals, die **Nutzereingaben** enthalten (Pflanzenname, Sortenname, Notizen, Geräte- und Messwert-Texte aus Home Assistant). `esc()` existiert und wird an vielen Stellen eingesetzt, aber nicht konsequent überall.
→ Prüfen, ob jeder `innerHTML`-Block, der Nutzereingaben einbettet,escaped wird; ggf. `document.createRange().createContextualFragment()` als sicherere Alternative benennen.
_Priority: high | Est. 8min_

### 2. Datenintegrität & Persistenz
Snapshot-Versionierung (v4), `normalizePlants/normalizeLocations` für Backward-Kompatibilität. Browser nutzt localStorage, das bei Quota-Ersättung „512 MB Browser-Speicher voll" wirft.
→ Vorschläge: Versionssprung-Migration planen, localStorage-Quota-Warnung, Snapshot-Integrität/Checksum, Rollback-Möglichkeit für Import.
_Priority: high | Est. 8min_

### 3. Datenmodell-Konsistenz
Regelwerk in `db.js` ist handgehalten; Inkonsistenzen möglich (z. B. `waterEvery` vs. `waterTitle`, Phasen-Dauern, `trigger`-Felder, lightRange vs. advisor-Lichtprüfung). Strain-Import überschreibt `data/strains.json`.
→ Prüfen auf Logikfallen (z. B. `buildSchedule`/`triggerOverdue`, `dueDate`), Duplikate in Aufgabenregeln, Fehlerfall bei fehlendem Trigger.
_Priority: medium | Est. 8min_

### 4. Zugänglichkeit (a11y) & thematisches Design
App ist nur in Light-Modus (hardcodierte `slate`/`leaf`-Farben), Navigation nutzt `data-action` statt semantischer Buttons/ARIA, kein `lang`-kontrast-Check, kein Dark Mode.
→ Vorschläge: semantisches HTML (`<button>`, `aria-`), Dark Mode, Kontrastprüfung, Fokus-Visible bei Tastaturnavigation (Sidebar-Overlay).
_Priority: medium | Est. 7min_

### 5. Performance & Architektur
`render()` rebuildet bei jeder Änderung den gesamten `#view.innerHTML` und ruft `lucide.createIcons()` auf; State-Updates lösen Voll-Render aus. strains.json wird mit `cache: no-cache` geladen (79 KB pro Start).
→ Vorschläge: inkrementelles/teilweises Rendern oder React/Vue-Isolierung, Caching der Sortenliste, Trennung reiner Logik (`advisor.js` ist gut angefangen) von DOM.
_Priority: low | Est. 7min_

### 6. Dokumentation & Tests
Es gibt kein package.json, keine Tests, keine Build-Konfiguration. `tailwind.config.js` ist bewusst als Datei statt Inline, um die CSP der Desktop-App zu schonen.
→ Vorschläge: unit-testbare Logik (advisor.js ist ideal dafür), CSP-Header, README, Offline-Strategie für strains.json (Service-Worker/CachedCopy).
_Priority: low | Est. 2min_

## Ergebnisübermittlung
Die Analyse wird als priorisierte Liste (high → low) nach Kategorie (Sicherheit, Datenintegrität, Datenmodell, Barrierefreiheit, Performance, Dokumentation) mit Begründung und konkreten, auf den Code bezogenen Vorschlägen überliefert.
