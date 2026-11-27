/**
 * help.js – Inhalte des Hilfe-Tabs (reiner Text/HTML, keine Nutzereingaben).
 *
 * Jeder Abschnitt: { id, title, icon, summary, html }. Schaltflächen im Text nutzen die
 * normalen data-action-Befehle der App (z. B. `nav`, `add-location`).
 */

const go = (view, label) => `<button data-action="nav" data-view="${view}" class="help-link">${label} →</button>`;
const act = (action, label) => `<button data-action="${action}" class="help-link">${label}</button>`;
const step = (n, title, body) => `<li class="help-step"><span class="help-num">${n}</span><div><h4>${title}</h4>${body}</div></li>`;
const tip = (text) => `<p class="help-tip"><strong>Tipp:</strong> ${text}</p>`;
const note = (text) => `<p class="help-note"><strong>Hinweis:</strong> ${text}</p>`;
const table = (head, rows) => `<div class="help-table"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows
  .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

export const HELP_SECTIONS = [
  {
    id: 'start',
    title: 'Wie fange ich an?',
    icon: 'rocket',
    summary: 'In sieben Schritten von der leeren App zur laufenden Anlage.',
    html: `
      <p>Die App arbeitet mit drei Bausteinen: <strong>Orte</strong> (wo wächst etwas, mit welchem Licht), <strong>Geräte</strong> (Sensoren, Steckdosen, Kameras)
      und <strong>Pflanzen</strong>. Pflanzen und Geräte werden jeweils einem Ort zugeordnet – dadurch kann der Assistent Licht, Klima und Aufgaben zusammen bewerten.
      Die empfohlene Reihenfolge ist daher: Ort → Geräte → Pflanzen → Automatisierung.</p>
      <ol class="help-steps">
        ${step(1, 'Ort erstellen', `
          <p>Gehe zu <strong>Orte &amp; Licht</strong> und klicke auf <em>Ort hinzufügen</em> (oder <kbd>Strg</kbd>+<kbd>Umschalt</kbd>+<kbd>N</kbd>).</p>
          <ul>
            <li><strong>Name:</strong> frei wählbar, z. B. „Growbox 80×80“ oder „Fensterbank Küche“.</li>
            <li><strong>Art des Orts:</strong> Indoor/Growbox, Fensterbank, Gewächshaus oder Freiland/Balkon. Bei natürlichem Licht (alles außer Indoor) rechnet die App die Tageslänge nach Jahreszeit.</li>
            <li><strong>Fläche (m²)</strong> und – nur bei natürlichem Licht – der <strong>Breitengrad</strong> (Standard 51° = Mitte Deutschlands); er bestimmt die Tageslänge.</li>
            <li><strong>Lampe</strong> (nur wenn vorhanden): Typ (z. B. LED), Leistung in Watt, Lichtstunden pro Tag und Einschaltzeit. Daraus entsteht der <em>Lampen-Zeitplan</em> des Orts.</li>
          </ul>
          <p>${act('add-location', 'Jetzt Ort anlegen')} ${go('locations', 'Zu Orte &amp; Licht')}</p>`)}
        ${step(2, 'Geräte erstellen und an den Ort binden', `
          <p>Gehe zu <strong>Geräte</strong> → <em>Gerät hinzufügen</em>. Wähle die <strong>Art</strong> (Sensor, Steckdose, Controller, Kamera), vergib einen Namen und wähle im Feld
          <strong>Ort</strong> den eben angelegten Ort – damit ist das Gerät an den Ort gebunden. Danach die <strong>Anbindung</strong> wählen:</p>
          <ul>
            <li><strong>Manuell:</strong> du trägst Werte selbst ein (z. B. vom Thermo-Hygrometer). Reicht zum Ausprobieren.</li>
            <li><strong>Tuya Cloud</strong> (LSC Smart Connect, Smart Life) und <strong>Home Assistant</strong>: Live-Werte und Schalten, nur in der Desktop-App. Zugangsdaten stehen im Kasten <em>Integrationen</em> oben im Geräte-Tab.</li>
            <li><strong>Bild-URL:</strong> für Kameras (Snapshot oder MJPEG, z. B. über go2rtc).</li>
          </ul>
          <p>Eine Steckdose für die Lampe bekommt die Funktion <strong>„Licht“</strong> – dann prüft die App ihren Zustand gegen den Lampen-Zeitplan des Orts.
          Mit Home Assistant kannst du vorhandene Geräte auch gesammelt importieren (<em>Aus Home Assistant</em>, <kbd>Strg</kbd>+<kbd>H</kbd>) – gleichnamige Bereiche werden automatisch den Orten zugeordnet.</p>
          <p>${act('add-device', 'Jetzt Gerät anlegen')} ${go('devices', 'Zu Geräte')}</p>`)}
        ${step(3, 'Pflanze erstellen und an den Ort binden', `
          <p>Klicke auf <em>Neue Pflanze</em> (Dashboard, <kbd>Strg</kbd>+<kbd>N</kbd> oder Tray-Menü).</p>
          <ul>
            <li><strong>Art</strong> wählen (Tomaten, Paprika, Chilis, Gurken, Salat, Kohl, Möhren, Kartoffeln, Erdbeeren, Kresse, Cannabis) – je nach Art kommt eine <strong>Variante</strong> dazu.</li>
            <li><strong>Sorte</strong> (optional, v. a. bei Cannabis): legt Variante, Blütedauer, pH-/EC-Ziele und Gießintervalle fest. Die Sorten-Datenbank findest du im Tab <em>Sorten</em>; dort geht es auch direkt über <em>Jetzt pflanzen</em>.</li>
            <li><strong>Name</strong> und <strong>Keimdatum</strong>: aus dem Keimdatum berechnet die App Woche, Tag und Phase. Ein Datum in der Zukunft markiert die Pflanze als „geplant“.</li>
            <li><strong>Ort</strong>: hier bindest du die Pflanze an den Ort. Erst dann bekommst du Licht- und Klima-Hinweise.</li>
            <li><strong>Topfgröße, Topfart und Erde</strong> (optional, aber empfohlen): daraus berechnet die App Gießmenge, Gießintervall und Düngung genauer (siehe „Erden &amp; Substrate“). Wählst du eine Erde aus deinem Erden-Katalog, wird sie beim Einpflanzen oder Umtopfen automatisch vom Erden-Vorrat abgezogen.</li>
            <li><strong>Auf 12/12 umgestellt am</strong> (nur Cannabis, optional): leer lassen, solange die Pflanze noch wächst (18/6). Beim Umstellen später im Pflanzen-Detail setzen oder „Heute umgestellt“ klicken.</li>
          </ul>
          <p>${act('open-add', 'Jetzt Pflanze anlegen')} ${go('dashboard', 'Zum Dashboard')}</p>`)}
        ${step(4, 'Täglich: Aufgaben abhaken und protokollieren', `
          <p>Im Tab <strong>Aufgaben</strong> (und im Dashboard rechts) stehen die Aufgaben für heute und morgen – Gießen, Düngen, Kontrollen. Mit einem Klick auf den Haken sind sie erledigt.
          Im Pflanzen-Detail unter <em>Protokoll</em> trägst du Gießen, Düngen und Messwerte (Menge, pH, EC) ein; Gießen/Düngen hakt die passende Aufgabe automatisch ab.</p>
          <p>${go('tasks', 'Zu Aufgaben')}</p>`)}
        ${step(5, 'Hinweise prüfen', `
          <p>Unter <strong>Orte &amp; Licht</strong> zeigt jede Ortskarte, ob Lichtdauer, Lichtstärke und Klima zu den Pflanzen passen. Rote und gelbe Hinweise erscheinen zusätzlich als Banner im Dashboard.</p>`)}
        ${step(6, 'Automatisieren (optional)', `
          <p>Im Tab <strong>Automatisierung</strong> schalten Regeln Steckdosen: nach Zeitplan, nach der Lichtempfehlung der Pflanzen oder abhängig von Messwerten („Wenn Temperatur über 28 °C → Abluft ein“).</p>
          <p>${go('automation', 'Zu Automatisierung')}</p>`)}
        ${step(7, 'Werte aus dem Kamerabild lesen (optional)', `
          <p>Hast du nur eine Anzeige (Thermo-Hygrometer) und keinen vernetzten Sensor, liest ein <strong>virtueller Sensor</strong> die Ziffern aus dem Kamerabild und speichert sie wie einen echten Sensor.
          Siehe Abschnitt „Virtueller Sensor“.</p>`)}
      </ol>
      ${tip('Sichere deine Daten regelmäßig mit <em>Backup exportieren</em> (linke Seitenleiste unten oder <kbd>Strg</kbd>+<kbd>E</kbd>).')}
    `,
  },
  {
    id: 'bedienung',
    title: 'Oberfläche & Bedienung',
    icon: 'mouse-pointer-click',
    summary: 'Seitenleiste, Menüs, Tastenkürzel und der Unterschied zwischen Browser- und Desktop-Version.',
    html: `
      <h3>Aufbau</h3>
      <ul>
        <li><strong>Seitenleiste links:</strong> alle Tabs, darunter deine Pflanzen nach Art (Klick filtert die Ansichten), unten Backup und Info. Auf dem Smartphone öffnet das Menü-Symbol oben links die Leiste.</li>
        <li><strong>Kopfzeile:</strong> Titel des Tabs, heutiges Datum und – je nach Tab – Schaltflächen wie <em>Neue Pflanze</em>.</li>
        <li><strong>Arbeitsfläche:</strong> der Inhalt des gewählten Tabs. Die Plaketten neben „Aufgaben“ zeigen die Zahl der heute offenen Aufgaben.</li>
      </ul>
      <h3>Alle Tabs im Überblick</h3>
      ${table(['Tab', 'Wofür'], [
        ['Dashboard', 'Kennzahlen, Pflanzenkarten, Aufgaben heute/morgen'],
        ['Aufgaben · Kalender', 'Arbeitsliste und Monatsansicht (mit .ics-Export)'],
        ['Orte &amp; Licht', 'Standorte, Lampe, Licht-Analyse, Hinweise, Lichtrechner'],
        ['Geräte · Automatisierung', 'Sensoren, Steckdosen, Kameras; Schaltregeln'],
        ['Sorten · Dünger · Erden', 'Kataloge mit eigenen Einträgen; Düngeplan, Wasserprofil, Mischrechner'],
        ['Ernten', 'Ertrag, Kosten und Vergleich aller Ernten'],
        ['KI-Assistent', 'Chat zu deinen Pflanzen (optional, erscheint erst nach dem Einschalten)'],
        ['Krankheiten · Regelwerk', 'Nachschlagewerke'],
        ['Einstellungen · Upgrade · Hilfe · Info', 'unten in der Seitenleiste'],
      ])}
      <h3>Hilfe direkt im Tab</h3>
      <p>Jeder Tab hat oben eine einklappbare Box <em>„Hilfe zu diesem Tab“</em> mit den wichtigsten Handgriffen und einem Link hierher. Viele Schaltflächen zeigen außerdem einen <strong>Tooltip</strong>, wenn du den Mauszeiger kurz darauf hältst. Die Boxen merken sich, ob du sie offen oder zu gelassen hast.</p>
      <h3>Browser oder Desktop-App?</h3>
      ${table(['', 'Browser', 'Windows-Desktop-App'], [
        ['Daten', 'im Speicher des Browsers (localStorage)', 'SQLite-Datenbank im Benutzerordner'],
        ['Live-Geräte (Tuya, Home Assistant)', 'nein – nur manuelle Werte und Bild-URLs', 'ja, mit automatischer Abfrage und Schalten'],
        ['Extras', '–', 'Menüleiste, Tastenkürzel, Infobereich-Symbol (Tray), Autostart, App-Updates, mobiler Zugriff (Hub), Foto-Tagebuch, KI-Assistent, eingebauter Kamera-Dienst (go2rtc)'],
        ['Automatisierung', 'läuft nur bei geöffnetem Tab; Steckdosen nur „gemerkt“', 'läuft bei geöffneter App; schaltet echte Steckdosen'],
      ])}
      <h3>Menüleiste (Desktop)</h3>
      ${table(['Menü', 'Einträge'], [
        ['Datei', 'Neue Pflanze (Strg+N), Neuer Ort (Strg+Umschalt+N), Geräte aus Home Assistant importieren (Strg+H), Backup exportieren (Strg+E) / importieren (Strg+I), In den Infobereich minimieren (Strg+M), Beenden (Strg+Q)'],
        ['Ansicht', 'Dashboard (Strg+1), Aufgaben (Strg+2), Orte und Licht (Strg+3), Geräte (Strg+4), Sorten (Strg+5), Regelwerk (Strg+6), Neu laden (F5)'],
        ['Einstellungen', 'App-Einstellungen (Strg+,), Mit Windows starten, Schließen minimiert in den Infobereich'],
        ['Hilfe', 'Hilfe &amp; Anleitung (F1), Info und Lizenzen'],
      ])}
      <h3>Infobereich-Symbol (Tray)</h3>
      <p>Neben der Uhr zeigt das Symbol per Tooltip die Zahl der offenen Aufgaben. Rechtsklick: App öffnen, heutige Aufgaben, Orte, Geräte, neue Pflanze, die beiden Einstellungen und Beenden.
      Ist „Schließen minimiert in den Infobereich“ aktiv, läuft die App beim Schließen des Fensters im Hintergrund weiter – wichtig für Automatisierungen und virtuelle Sensoren.</p>
      ${note('Automatisierungen, Messwert-Abfragen und virtuelle Sensoren arbeiten nur, solange die App läuft. Beende die App also nicht, wenn Lampen oder Lüfter dauerhaft geregelt werden sollen.')}
    `,
  },
  {
    id: 'dashboard',
    title: 'Dashboard',
    icon: 'layout-dashboard',
    summary: 'Die Übersicht: Kennzahlen, Pflanzenkarten und die Aufgaben von heute und morgen.',
    html: `
      <ul>
        <li><strong>Hinweis-Banner (oben):</strong> erscheint bei roten/gelben Standort-Hinweisen (z. B. zu wenig Licht, Klima außerhalb des Bereichs). Klick führt zu <em>Orte &amp; Licht</em>. Hast du Pflanzen, aber noch keinen Ort, schlägt das Banner vor, einen anzulegen.</li>
        <li><strong>Kennzahlen:</strong> Anzahl der Pflanzen (davon aktiv), Aufgaben heute (erledigt/gesamt), nächste Ernte (Tage bis zur Erntephase) und – für Cannabis – das aktuelle Licht (Stunden an/aus).</li>
        <li><strong>Pflanzenkarten:</strong> Bild, Name, Phase sowie Woche und Tag. Mit den Filter-Chips (nach Art) grenzt du die Liste ein. Klick auf eine Karte öffnet das Pflanzen-Detail.</li>
        <li><strong>Heute / Morgen:</strong> offene Aufgaben aller Pflanzen. „Heute“ lässt sich abhaken, „Morgen“ ist nur eine Vorschau.</li>
      </ul>
      ${tip('Ohne Pflanzen zeigt das Dashboard einen Hinweis mit Schaltfläche zum Anlegen der ersten Pflanze.')}
    `,
  },
  {
    id: 'pflanzen',
    title: 'Pflanzen & Pflanzen-Detail',
    icon: 'sprout',
    summary: 'Pflanze anlegen, Phasen verstehen, Protokoll führen, bearbeiten und löschen.',
    html: `
      <h3>Pflanze anlegen und bearbeiten</h3>
      <p>Felder: Art, Variante, Sorte, Name, Keimdatum, Ort, Umstellung auf 12/12 (Cannabis) und Notizen. Bearbeiten geht im Pflanzen-Detail über <em>Bearbeiten</em>, auch der Ort lässt sich dort jederzeit ändern.</p>
      <h3>Pflanzen-Detail (Klick auf eine Pflanzenkarte)</h3>
      <ul>
        <li><strong>Kopf:</strong> Name, Art, aktuelle Phase und „Woche X · Tag Y“.</li>
        <li><strong>Reiter „Verlauf“:</strong> Zeitstrahl aller Phasen mit Dauer, Licht, Gießen (inkl. Gießplan nach Topf, Erde und Ablauf-Werten), Düngung (bei Cannabis auch pH/EC) und Klima-Empfehlung; dazu Ort- und Sorten-Karte mit Hinweisen, Umtopf-Hinweis, das Feld <em>Auf 12/12 umgestellt am</em> und die Notizen. Mit Sensoren am Ort kommt der <strong>Klima-Verlauf</strong> dazu (Temperatur, Luftfeuchte, VPD über 24 Stunden, 7 oder 30 Tage, mit Phasen-Markierungen und Zielband).</li>
        <li><strong>Reiter „Düngeplan“:</strong> Mengen pro Liter für die aktuelle Phase (siehe „Dünger &amp; Düngeplan“).</li>
        <li><strong>Reiter „Protokoll“:</strong> Einträge für <em>Gießen</em>, <em>Düngen</em> und <em>Messung</em> mit Datum, Menge, pH, EC (Eingang) und den <strong>Ablauf-Werten</strong> (pH/EC des Drainagewassers). Daraus wertet die App aus, ob Mangel, Lockout oder Salzaufbau drohen. Die Karten zeigen z. B. „Zuletzt gegossen“.</li>
        <li><strong>Reiter „Fotos“:</strong> Foto-Tagebuch mit Vergleich und Zeitraffer (siehe „Foto-Tagebuch“).</li>
        <li><strong>Reiter „Ernte“:</strong> Gewicht, Trocknen, Curing und Kosten (siehe „Ernte, Kosten &amp; Vergleich“).</li>
        <li><strong>Fußzeile:</strong> <em>Löschen</em>, <em>Duplizieren</em> (neue Pflanze mit denselben Einstellungen, z. B. für den nächsten Durchgang), <em>KI fragen</em> (wenn der KI-Assistent eingeschaltet ist), <em>Bearbeiten</em>.</li>
      </ul>
      <h3>Wie hängen Protokoll und Aufgaben zusammen?</h3>
      <p>Ein Eintrag <em>Gießen</em> erledigt die Aufgabe „Gießen“ für dieses Datum, <em>Düngen</em> erledigt „Gießen“ und „Düngen“. <em>Messung</em> hakt nichts ab. Die Aufgaben leiten sich aus dem Regelwerk der Art/Phase ab (Gießintervall, Düngung, Kontrollen).</p>
      <h3>Phasen</h3>
      <p>Die App rechnet aus dem Keimdatum die aktuelle Phase (z. B. Keimling → Wachstum → Blüte → Ernte/Trocknung). Bei Photoperioden-Cannabis beginnt die Blüte mit dem Datum der Umstellung auf 12/12. Autoflower-Sorten laufen ohne Umstellung.</p>
      <h3>Löschen</h3>
      <p>Das Papierkorb-Symbol unten links im Detail entfernt die Pflanze samt Protokoll. Das lässt sich nur über ein vorher exportiertes Backup rückgängig machen.</p>
    `,
  },
  {
    id: 'aufgaben',
    title: 'Aufgaben',
    icon: 'list-checks',
    summary: 'Tägliche Arbeitsliste für alle Pflanzen.',
    html: `
      <ul>
        <li><strong>Heute</strong> und <strong>Morgen</strong> nebeneinander. Die Aufgaben stammen aus dem Regelwerk der Pflanzenart und ihrer aktuellen Phase (Gießen, Düngen, Kontrolle, Umstellen, Ernten …).</li>
        <li>Mit dem <strong>Haken</strong> erledigst du eine Aufgabe. Der Haken lässt sich wieder entfernen. Erledigtes landet im Kalender unter „Erledigt“.</li>
        <li>Mit den <strong>Filter-Chips</strong> oben zeigst du nur eine Pflanzenart.</li>
        <li>Mit dem <strong>Kalender-Symbol</strong> an einer offenen Aufgabe legst du sie auf ein anderes Datum (z. B. Düngen auf Freitag). Die Folgetermine dieser Aufgabe richten sich danach aus – im Aufgaben-Tab und im Kalender.</li>
        <li>Gießen und Düngen kannst du auch im Pflanzen-Protokoll eintragen – dann wird die Aufgabe automatisch erledigt.</li>
      </ul>
      ${tip('Die Zahl neben „Aufgaben“ in der Seitenleiste und im Infobereich-Symbol zeigt, wie viele Aufgaben heute noch offen sind.')}
    `,
  },
  {
    id: 'kalender',
    title: 'Kalender',
    icon: 'calendar-days',
    summary: 'Monatsansicht aller Phasen, Aufgaben, Ernten und Protokolleinträge – mit Export für Google/Apple Kalender.',
    html: `
      <ul>
        <li><strong>Monatsraster</strong> (Woche beginnt am Montag). Punkte und Zähler zeigen je Tag, was ansteht. Mit den Pfeilen wechselst du den Monat, <em>Heute</em> springt zurück.</li>
        <li><strong>Farben:</strong> <em>Ernte</em> (gelb), <em>Phase</em> (blau), <em>Aufgabe</em> (grün), <em>Protokoll</em> (violett), <em>Erledigt</em> (grau).</li>
        <li><strong>Tag anklicken:</strong> rechts bzw. darunter erscheinen die Einträge dieses Tages, nach Pflanze gruppiert.</li>
        <li><strong>Filter:</strong> eine einzelne Pflanze wählen; „tägliche Kontrollen“ ein-/ausblenden (sonst wird der Kalender sehr voll); „Protokoll &amp; Erledigtes“ ein-/ausblenden.</li>
        <li><strong>Aufgabe verschieben:</strong> Am Termin einer Aufgabe auf das Kalender-Symbol klicken und ein neues Datum wählen. Die <strong>Folgetermine dieser Aufgabe richten sich danach aus</strong>: Sie werden ab dem neuen Datum im gewohnten Intervall weitergerechnet (z. B. Düngen alle 7 Tage: auf Fr. verschoben → die nächsten Termine liegen jeweils 7 Tage später). Der verschobene Termin trägt den Hinweis „Verschoben (ursprünglich …)“. Auch der <em>Aufgaben</em>-Tab folgt dem neuen Datum. Mehrere Termine derselben Aufgabe lassen sich unabhängig verschieben; „Alle zurücksetzen“ unter dem Kalender stellt den berechneten Plan wieder her.</li>
        <li><strong>Export (.ics):</strong> speichert die Termine als Kalenderdatei, die du in Google Kalender, Apple Kalender oder Outlook importieren kannst. Es gilt der aktuelle Filter.</li>
      </ul>
    `,
  },
  {
    id: 'orte',
    title: 'Orte & Licht',
    icon: 'map-pin',
    summary: 'Wo wächst was? Licht-Analyse, Hinweise, Geräte-Übersicht und Stromverbrauch je Ort.',
    html: `
      <h3>Ort anlegen</h3>
      <p>Siehe „Wie fange ich an?“ – Name, Art, Fläche, Breitengrad, Lampe. Mit dem Stift an der Karte änderst du Angaben, mit dem Papierkorb löschst du den Ort (Pflanzen und Geräte bleiben bestehen, verlieren aber die Zuordnung).</p>
      <h3>Was die Ortskarte zeigt</h3>
      <ul>
        <li><strong>Kennzahlen:</strong> Lichtstunden heute (bei natürlichem Licht aus Tageslänge und Jahreszeit), Lampe, Fläche und die zugeordneten Pflanzen.</li>
        <li><strong>Licht-Analyse:</strong> vergleicht Lichtdauer und Lichtstärke (Watt pro Fläche, je nach Lampentyp in LED-Äquivalent umgerechnet) mit den Anforderungen der Pflanzen in ihrer aktuellen Phase.</li>
        <li><strong>Hinweise:</strong> rot = dringend, gelb = Warnung, blau = Info. Beispiele: zu wenig Licht, Lampen-Zeitplan passt nicht zur Phase, Frostgefahr im Freiland, Temperatur/Luftfeuchte/VPD außerhalb des Bereichs, Licht-Steckdose passt nicht zum Zeitplan.</li>
        <li><strong>Ignorieren:</strong> eine Warnungsart lässt sich je Ort ausblenden (z. B. „Schwaches Licht“ am Fensterbrett); <em>Wieder anzeigen</em> macht das rückgängig.</li>
        <li><strong>Geräte des Orts:</strong> aktuelle Temperatur, Luftfeuchte, VPD, Steckdosen-Zustände (Licht an/aus, Leistung in Watt) und Kamerabilder.</li>
        <li><strong>Stromverbrauch heute (kWh):</strong> aus den gemessenen Leistungswerten der Steckdosen berechnet – ohne Messwerte als Schätzung (mit „≈“) aus Lampenleistung und Lichtstunden.</li>
        <li><strong>Automatisierungen des Orts:</strong> Liste der Regeln dieses Orts mit aktuellem Soll-Zustand; <em>Hinzufügen</em> legt direkt eine neue Regel für den Ort an.</li>
      </ul>
      <h3>Lichtrechner (PPFD, DLI, Dimm-Empfehlung)</h3>
      <p>Am Ort mit Lampe findest du den aufklappbaren <em>Lichtrechner</em>. Du gibst Lampenleistung (W), Fläche (m²), Lichtausbeute (µmol/J; Vorbelegung je Lampentyp: LED 2,5, Natriumdampf 1,7, Energiesparlampe 1,2) und Lichtstunden an. Die App schätzt daraus <strong>PPFD</strong> (Lichtstärke auf der Pflanze) und <strong>DLI</strong> (Lichtmenge pro Tag) und vergleicht sie mit dem Ziel der Phase (Keimling, Wachstum, Blüte, Blattgemüse, Fruchtgemüse). Ergebnis ist eine Dimm- oder Abstands-Empfehlung.</p>
      ${note('Alle Werte sind Schätzungen mit einem Nutzungsfaktor von 70 %. Ein Quantum-Messgerät misst genauer.')}
      <h3>„Ohne Ort“</h3>
      <p>Pflanzen ohne Ort stehen unten in einer eigenen Liste. Klick auf eine Pflanze öffnet das Bearbeiten, um sie einem Ort zuzuweisen – erst dann gibt es Licht-Empfehlungen.</p>
      ${tip('Das Licht am Ort kommt aus dem Lampen-Zeitplan. Mit der Automatisierung „Licht nach Empfehlung“ führt die App diesen Zeitplan automatisch nach, wenn Pflanzen die Phase wechseln (z. B. 18/6 → 12/12).')}
    `,
  },
  {
    id: 'geraete',
    title: 'Geräte',
    icon: 'cpu',
    summary: 'Sensoren, Steckdosen, Controller und Kameras je Ort – manuell, per Tuya, Home Assistant oder Bild-URL.',
    html: `
      <h3>Geräte-Arten</h3>
      ${table(['Art', 'Zweck', 'Messgrößen / Funktion'], [
        ['Sensor', 'Thermo-Hygrometer o. Ä.', 'Temperatur, Luftfeuchte, CO₂'],
        ['Steckdose', 'schaltbar (z. B. LSC)', 'Schalter, Leistung; <strong>Funktion</strong>: Licht, Abluft/Lüfter, Heizung, Befeuchter, Entfeuchter, Pumpe/Bewässerung, Sonstiges'],
        ['Controller', 'z. B. Spider Farmer GGS', 'Temperatur, Luftfeuchte, Licht, Lüfter'],
        ['Kamera', 'Livebild', 'Bild-URL oder Home-Assistant-Kamera; kann Grundlage für virtuelle Sensoren sein'],
      ])}
      <h3>Anbindungen</h3>
      <ul>
        <li><strong>Manuell:</strong> in der Gerätekarte <em>Wert eintragen</em>. Die Werte fließen wie echte Messwerte in Hinweise und Regeln ein.</li>
        <li><strong>Tuya Cloud</strong> (LSC Smart Connect, Smart Life): kostenloses Projekt auf iot.tuya.com anlegen, App-Konto verknüpfen, <em>Access ID/Secret</em> und Region unter <em>Integrationen</em> eintragen, bei jedem Gerät die <em>Device-ID</em> angeben. Mit <em>Verbindung testen</em> prüfst du die Zugangsdaten.</li>
        <li><strong>Home Assistant:</strong> unter <em>Integrationen → Im Netzwerk suchen</em> findet die App lokale Instanzen. URL übernehmen, <em>langlebiges Zugangs-Token</em> eintragen, speichern. Danach <em>Geräte importieren</em>: die App liest Geräte, Entitäten und Bereiche, schlägt Art und Entitäten vor und ordnet Bereiche gleichnamigen Orten zu. Einzelne Entitäten (z. B. <code>sensor.growbox_temperatur</code>) lassen sich auch von Hand eintragen.</li>
        <li><strong>Bild-URL:</strong> Kamera per Snapshot-Adresse (JPEG) oder MJPEG-Stream. Mit der optionalen <strong>Analyse-URL</strong> (HD-Hauptstream) liest ein virtueller Sensor ein hochauflösendes Bild, während die Vorschau den kleinen Stream behält. Bei Home-Assistant-Kameras übernimmt das die optionale Entität „Kamera für Analyse (HD)“. LSC-/Tuya-Kameras haben oft kein lokales Bild – mit <em>go2rtc</em> z. B. <code>http://IP:1984/api/frame.jpeg?src=kamera</code>.</li>
        <li><strong>USB-Kamera:</strong> Webcam am Desktop-Rechner. Im Dialog die Kamera aus der Liste wählen, optional die Auflösung festlegen. Die App liest das Bild über <em>ffmpeg</em> (der Installer bietet es zum Nachladen an; später nachholbar mit <code>install-ffmpeg.ps1</code> im Installationsordner). Eine Kamera, die gerade ein anderes Programm nutzt, kann belegt sein.</li>
        <li><strong>Tuya per QR-Code (ohne IoT-Projekt):</strong> unter <em>Integrationen</em> den <em>User Code</em> aus der Smart-Life-/LSC-App eintragen, den angezeigten QR-Code in der App scannen und bestätigen. Das ist ein inoffizieller Weg (er nutzt die für Home Assistant freigegebene Schnittstelle), spart aber das Anlegen eines Projekts auf iot.tuya.com. Danach lassen sich die Geräte des Kontos importieren.</li>
        <li><strong>Kamera-Dienst (go2rtc):</strong> Die Desktop-App bringt go2rtc mit und startet es nur bei Bedarf (nur lokal erreichbar). Damit liefern auch Tuya-/LSC-Kameras Einzelbilder und MJPEG-Streams, ohne dass du selbst etwas installieren musst.</li>
        <li><strong>Spider Farmer:</strong> keine offizielle API; nur über Community-Bridges in Home Assistant.</li>
      </ul>
      <h3>Die Gerätekarte</h3>
      <ul>
        <li><strong>Sensor/Controller:</strong> aktuelle Werte, berechneter VPD und 24-Stunden-Verlauf mit dem Zielband der Phase. Liefert ein Sensor seit Stunden exakt denselben Wert, warnt die App vor einem <strong>festhängenden Sensor</strong> (Batterie, Verbindung oder Position prüfen).</li>
        <li><strong>Steckdose:</strong> Zustand, Schalter <em>Ein</em>/<em>Aus</em>, Leistung. In der Browser-Version wird nur der gemerkte Zustand umgeschaltet.</li>
        <li><strong>Kamera:</strong> Bild, das sich regelmäßig aktualisiert (Intervall einstellbar); bei Home Assistant <em>Jetzt abfragen</em>.</li>
        <li><strong>Jetzt abfragen</strong> liest Live-Geräte sofort; sonst fragt die App im eingestellten Takt ab (<em>Integrationen → Allgemein → Abfrage alle … Minuten</em>, Standard 5).</li>
        <li><strong>Stift</strong> bearbeitet, <strong>Papierkorb</strong> löscht das Gerät samt Messwerten.</li>
      </ul>
      <h3>Messwert-Historie</h3>
      <p>Desktop: 120 Tage in der Datenbank, Browser: die letzten 3000 Werte. Zugangsdaten liegen nur lokal und sind nicht Teil exportierter Backups.</p>
      ${tip('Mehrere Geräte am selben Ort: Für die Hinweise und Regeln zählt der jeweils neueste Messwert. Alte Werte (über 3 Stunden) gelten als veraltet und lösen keine Automatisierung aus.')}
    `,
  },
  {
    id: 'vsensor',
    title: 'Virtueller Sensor (Kamera liest Werte)',
    icon: 'scan-text',
    summary: 'Temperatur und Luftfeuchte aus den Ziffern einer Anzeige im Kamerabild lesen und speichern.',
    html: `
      <p>Ein virtueller Sensor liest die <strong>Siebensegment-Ziffern</strong> einer Anzeige (LCD/LED, z. B. Thermo-Hygrometer) aus einem Kamerabild. Der gelesene Wert wird wie ein echter Sensorwert gespeichert und steht in Verlauf, Orts-Hinweisen, VPD und Automatisierungen zur Verfügung.</p>
      <h3>Einrichtung (Geräte → Virtueller Sensor)</h3>
      <ol class="help-steps">
        ${step(1, 'Name, Ort, Messgröße', '<p>Lege je Messgröße einen eigenen Sensor an: <em>Temperatur</em>, <em>Luftfeuchte</em> oder <em>CO₂</em>. Wähle den Ort, an den der Sensor gebunden wird.</p>')}
        ${step(2, 'Kamera und Bereich', `<p>Kamera wählen und <em>Bild laden</em>. Ziehe mit der Maus einen Rahmen <strong>eng um die Ziffern</strong> (ohne Komma, Einheit und Symbole). Den Rahmen kannst du verschieben und an der Ecke unten rechts (Ziehpunkt außerhalb des Rahmens) vergrößern. Eine neue Markierung entsteht durch Ziehen auf dem Bild. Der <strong>Live-Ausschnitt</strong> unter dem Bild zeigt, was im Rahmen liegt.</p>
          <ul><li><strong>Zoom (bis 12×):</strong> Mausrad zoomt zur Mausposition; <em>+</em>/<em>−</em> und der Regler zoomen schrittweise; <em>Ganzes Bild</em> setzt zurück, <em>Auf Rahmen</em> zoomt auf die markierte Stelle.</li>
          <li><strong>Bild verschieben:</strong> Umschalt gedrückt halten und ziehen, oder mittlere Maustaste (oder die Rollbalken).</li></ul>
          <ul>
            <li><strong>Drehung:</strong> gleicht eine schräg aufgenommene Anzeige aus.</li>
            <li><strong>Neigung (kursiv):</strong> richtet schräg stehende (kursive) Ziffern auf – wichtig bei vielen LCDs.</li>
            <li><strong>Ziffern / davon Nachkomma:</strong> Anzahl der Stellen im Rahmen. Beispiel 23,5 °C → 3 Ziffern, 1 Nachkommastelle; 58 % → 2 Ziffern, 0 Nachkommastellen. Das Komma selbst wird nicht gelesen.</li>
            <li><strong>Schriftart / Anzeigeart:</strong> „Siebensegment“ für typische LCD-/LED-Anzeigen (Standard). Für normale Schrift (Bildschirmtext, Aufdrucke, eingeblendete Zahlen) Sans-Serif, Fett, Segoe UI, Serifen oder Festbreite wählen – die Zahl wird dann per Zeichenvergleich gelesen; Einheiten wie °C oder % neben der Zahl dürfen im Rahmen liegen, ein Dezimalpunkt wird erkannt.</li>
            <li><strong>Ziffernfarbe:</strong> automatisch, dunkel auf hell oder hell auf dunkel. <strong>Hintergrund:</strong> „ungleichmäßig ausgeleuchtet“ hilft bei Verläufen im Bild.</li>
          </ul>`)}
        ${step(3, 'Testen', '<p><em>Testen</em> zeigt den ausgeschnittenen Bereich, das Schwarz-Weiß-Bild und den gelesenen Wert mit Plausibilitätsurteil. Passe Rahmen, Drehung und Neigung an, bis der richtige Wert erscheint. Steht dort „nicht lesbar“, nennt die Meldung den Grund (z. B. „Ziffer 2 unklar“).</p>')}
        ${step(4, 'Wann auslesen', `<ul>
            <li><strong>immer (im Intervall)</strong> – alle X Minuten.</li>
            <li><strong>nur wenn das Licht an ist / aus ist</strong> – das Licht wird von der Licht-Steckdose des Orts bestimmt, sonst vom Lampen-Zeitplan. Mit „Licht aus“ liest du gezielt im Nachtmodus der Kamera.</li>
            <li><strong>nur in einem Zeitfenster</strong> – z. B. 22:00–06:00 (auch über Mitternacht).</li>
            <li><strong>zu festen Uhrzeiten</strong> – z. B. 07:00 und 19:00; jede Uhrzeit wird einmal gelesen, bis 30 Minuten später auch nachgeholt.</li>
          </ul>`)}
        ${step(5, 'Wann speichern', `<ul>
            <li><strong>Speichern:</strong> jeden gültigen Wert oder nur bei Änderung.</li>
            <li><strong>Mindestabstand:</strong> höchstens ein Wert alle X Minuten (0 = keiner).</li>
            <li><strong>Gültig ab/bis:</strong> Werte außerhalb werden verworfen (z. B. Temperatur 5–45 °C).</li>
            <li><strong>Max. Sprung:</strong> größere Änderungen gegenüber dem letzten gespeicherten Wert müssen sich bestätigen.</li>
            <li><strong>Bestätigung:</strong> der Wert wird erst gespeichert, wenn zwei Auslesungen kurz hintereinander (nach etwa 20 Sekunden) übereinstimmen. Das schützt Automatisierungen vor Lesefehlern.</li>
          </ul>`)}
      </ol>
      <h3>Im Betrieb</h3>
      <ul>
        <li>Die Karte des Sensors zeigt den zuletzt ausgelesenen Bereich als kleines Bild, den gelesenen Text, das Ergebnis („gespeichert“, „wartet auf Bestätigung“, „verworfen“, „nicht lesbar“) und den nächsten Lauf.</li>
        <li><em>Jetzt auslesen</em> liest sofort, unabhängig von Intervall und Bedingung.</li>
        <li><strong>Sicherheit:</strong> unleserliche oder unplausible Bilder ergeben <em>keinen</em> Wert. Automatisierungen reagieren dann nicht, sobald der letzte Wert als veraltet gilt (3 Stunden).</li>
      </ul>
      <h3>Voraussetzungen und Grenzen</h3>
      <ul>
        <li>Erkannt werden Siebensegment-Ziffern sowie Ziffern in einigen normalen Schriftarten (Auswahl „Schriftart / Anzeigeart“). Punktmatrix-Displays und Schmuckschriften werden nicht gelesen.</li>
        <li>Die Ziffern sollten im Kamerabild mindestens etwa 20 Pixel hoch und kontrastreich sein. Im Nachtmodus helfen „Hintergrund“, „Ziffernfarbe“ und die Bildanalyse unter <em>Einstellungen</em> (mehrere Bilder mitteln, schärfen). Entscheidend ist die Auflösung der Kamera: Trage beim Kamera-Gerät die <strong>Analyse-URL</strong> des HD-Hauptstreams ein – virtuelle Sensoren nutzen sie automatisch, die Vorschau bleibt klein.</li>
        <li>Zeigt die Anzeige abwechselnd mehrere Seiten (Uhrzeit, Temperatur …), richte den Sensor auf die Seite mit dem gewünschten Wert aus oder stelle die Anzeige auf Dauerbetrieb.</li>
        <li><strong>Desktop-App:</strong> funktioniert mit Bild-URL-Kameras und Home-Assistant-Kameras. <strong>Browser:</strong> nur Bild-URLs, die den Zugriff erlauben (CORS).</li>
        <li>Gelesen wird nur, solange die App geöffnet ist.</li>
        <li>Plane Tag und Nacht: Ein Sensor mit „nur bei Licht aus“ liefert tagsüber keine neuen Werte; Automatisierungen ignorieren Werte, die älter als 3 Stunden sind. Lege dafür zwei Sensoren an oder wähle „immer“.</li>
      </ul>
    `,
  },
  {
    id: 'automatisierung',
    title: 'Automatisierung',
    icon: 'workflow',
    summary: 'Steckdosen nach Zeitplan, Lichtempfehlung oder Messwerten schalten.',
    html: `
      <p>Eine Regel beschreibt, in welchem Zustand eine Steckdose sein <strong>soll</strong>. Die App vergleicht alle 30 Sekunden Soll und Ist und schaltet bei Abweichung. Verpasste Zeitpunkte (App war zu) werden beim nächsten Durchlauf nachgeholt. Regeln lassen sich pausieren, bearbeiten und löschen; jede Regel kann optional zu einem Ort gehören und erscheint dann in dessen Karte.</p>
      <h3>Regeltypen</h3>
      <ul>
        <li><strong>Zeitplan:</strong> Steckdose von <em>Start</em> bis <em>Ende</em> einschalten, an gewählten Wochentagen (leer = täglich). Fenster über Mitternacht sind möglich.</li>
        <li><strong>Licht nach Empfehlung:</strong> Die Lichtdauer folgt der Phase der Pflanzen am Ort (z. B. 18/6 im Wachstum, 12/12 in der Blüte). Du gibst nur die Einschaltzeit an. Bei mehreren Pflanzen mit unterschiedlicher Phase wird die kürzeste Lichtdauer gewählt und ein Phasenkonflikt angezeigt. Optional führt die Regel den Lampen-Zeitplan des Orts mit.</li>
        <li><strong>Wenn … dann …:</strong> Steckdose schalten, wenn ein Messwert (Temperatur, Luftfeuchte, VPD oder CO₂) eines Sensors eine Grenze über- oder unterschreitet.
          <ul>
            <li><strong>Hysterese:</strong> Abstand, um den der Wert die Grenze wieder verlassen muss, bevor die Regel zurückschaltet. Verhindert ständiges Ein/Aus.</li>
            <li><strong>Sonst umgekehrt:</strong> schaltet die Steckdose im Zielbereich in den Gegenzustand (z. B. Abluft ein über 28 °C, sonst aus).</li>
            <li><strong>Zeitfenster:</strong> die Regel ist nur in diesem Zeitraum aktiv (z. B. nur während Licht an).</li>
          </ul></li>
      </ul>
      <h3>Beispiele</h3>
      ${table(['Ziel', 'Einstellung'], [
        ['Lampe 18/6 automatisch', 'Typ „Licht nach Empfehlung“, Ort wählen, Einschaltzeit 06:00, Zielsteckdose „Lampe“'],
        ['Abluft bei Hitze', 'Typ „Wenn … dann …“, Quelle: Sensor im Zelt, Temperatur &gt; 28 °C, Hysterese 1, Ziel: Abluft-Steckdose Ein, „sonst umgekehrt“ an'],
        ['Befeuchter bei Trockenheit', 'Luftfeuchte &lt; 50 %, Hysterese 5, Ziel: Befeuchter Ein'],
        ['Bewässerung zweimal täglich', 'Zeitplan 07:00–07:05 und eine zweite Regel 19:00–19:05'],
      ])}
      <h3>Sicherheit und Verhalten</h3>
      <ul>
        <li>Fehlt ein Messwert oder ist er <strong>älter als 3 Stunden</strong>, tut eine Wenn-dann-Regel nichts.</li>
        <li>Jede Karte zeigt den aktuellen <strong>Soll-Zustand</strong> mit Begründung und mögliche Konflikte (mehrere Regeln für dieselbe Steckdose).</li>
        <li>Das <strong>Protokoll</strong> listet die letzten Schaltvorgänge und Fehler. Schlägt ein Schaltbefehl fehl, versucht die App es nach einigen Minuten erneut.</li>
        <li>Echtes Schalten gibt es nur in der Desktop-App mit Live-Anbindung (Tuya/Home Assistant). Sonst wird nur der gemerkte Zustand gesetzt – die Karte weist darauf hin.</li>
        <li>Die Regeln laufen nur, solange die App läuft.</li>
      </ul>
      ${note('Lege für Heizungen und andere sicherheitsrelevante Geräte zusätzlich eine mechanische Absicherung (Thermostat, Zeitschaltuhr) an – verlasse dich nicht allein auf Software und WLAN.')}
    `,
  },
  {
    id: 'einstellungen',
    title: 'Einstellungen',
    icon: 'settings',
    summary: 'Verhalten der App anpassen – z. B. die Bildanalyse für virtuelle Sensoren.',
    html: `
      <p>Der Tab <strong>Einstellungen</strong> (Seitenleiste unten, Menü <em>Einstellungen → App-Einstellungen</em>, <kbd>Strg</kbd>+<kbd>,</kbd>) bündelt Optionen der App. Änderungen gelten sofort und stehen im Backup.</p>
      <h3>Bildanalyse für virtuelle Sensoren</h3>
      ${table(['Einstellung', 'Wirkung'], [
        ['Auflösung des Ausschnitts', 'Höhe in Pixeln, auf die der markierte Bereich vor dem Lesen hochgerechnet wird (Standard 160). Höher = glattere Kanten bei kleinen Anzeigen.'],
        ['Bilder mitteln', 'Anzahl der Bilder je Auslesung, die zu einem gemittelt werden (Standard 3, 1 = aus). Senkt Bildrauschen im Nachtmodus deutlich; die Auslesung dauert entsprechend länger.'],
        ['Abstand zwischen den Bildern', 'Wartezeit zwischen zwei Bildern in Millisekunden (Standard 300).'],
        ['Schärfen', 'Hebt die Kanten der Ziffern hervor (0–2, Standard 0,6; 0 = aus).'],
      ])}
      ${tip('Das Testfenster im virtuellen Sensor nutzt dieselben Einstellungen: Es holt frische Bilder, mittelt sie und zeigt das aufbereitete Ergebnis. So siehst du sofort, ob eine Änderung hilft.')}
      ${note('Die Auflösung der Kamera selbst ist entscheidend. Wähle in der Bild-URL den HD-Hauptstream (z. B. in go2rtc), nicht den Substream. Software kann keine Details ergänzen, die im Kamerabild fehlen.')}
      <h3>Weitere Einstellungen</h3>
      <ul>
        <li><strong>Geräte-Abfrage</strong> (Desktop): wie oft Live-Geräte abgefragt werden.</li>
        <li><strong>KI-Assistent:</strong> Anbieter, Modell, Schlüssel und Datenschutz-Schalter (siehe „KI-Assistent“).</li>
        <li><strong>Mobiler Zugriff und Alarme:</strong> Hub für Handy-Apps und Benachrichtigungen per ntfy (siehe „Unterwegs mit dem Handy“).</li>
        <li><strong>Katalog-Paket teilen:</strong> eigene Dünger, Erden und Sorten als eine Datei exportieren und auf einem anderen Rechner oder bei anderen Nutzern importieren (ohne Zugangsdaten, Fotos und Pflanzendaten).</li>
        <li><strong>App-Updates</strong> (Desktop): automatische Suche und <em>Jetzt nach Updates suchen</em>. Vor dem Installieren sichert die App die Datenbank im Ordner <em>backups</em>.</li>
        <li><strong>Ausgeblendete Hinweise:</strong> alle mit „Ignorieren“ ausgeblendeten Warnungen wieder anzeigen.</li>
        <li><strong>Daten sichern:</strong> Backup exportieren und importieren.</li>
        <li><strong>Windows-Verhalten:</strong> Autostart und Infobereich stehen in der Menüleiste unter <em>Einstellungen</em>.</li>
      </ul>
    `,
  },
  {
    id: 'mobil',
    title: 'Unterwegs mit dem Handy',
    icon: 'smartphone',
    summary: 'Pflanzen, Messwerte und Kameras vom Handy aus ansehen – Android, iOS oder Browser.',
    html: `
      <p>Der Desktop-PC bleibt die <strong>Zentrale (Hub)</strong>: Er fragt die Sensoren ab, führt die Automatisierungen aus und speichert alle Daten.
      Das Handy zeigt diese Daten an und kann Aufgaben abhaken, Protokoll eintragen und (mit dem passenden Recht) Steckdosen schalten.
      Der PC muss dafür eingeschaltet sein und die App laufen (sie darf im Infobereich minimiert sein).</p>
      <ol class="help-steps">
        ${step(1, 'Zugriff am PC einschalten', `
          <p>Unter ${go('settings', 'Einstellungen')} → <em>Mobiler Zugriff (API)</em> den Schalter auf <strong>An</strong> stellen. Standardmäßig ist er <strong>aus</strong> – dann ist kein Port offen.
          Mit dem Schalter lässt sich der Zugriff jederzeit wieder komplett abschalten.</p>`)}
        ${step(2, 'Handy koppeln', `
          <p>Name und Recht wählen, <em>Gerät koppeln</em> klicken und den <strong>QR-Code</strong> mit der Kamera-App des Handys scannen. Die Oberfläche öffnet sich im Handy-Browser und ist sofort gekoppelt.
          In der Mobile-App fügst du stattdessen den Koppel-Link ein. Der Code wird nur einmal angezeigt; jedes Gerät lässt sich einzeln widerrufen.</p>
          ${table(['Recht', 'Darf'], [['Nur ansehen', 'Pflanzen, Werte, Kamerabilder ansehen'], ['Ansehen &amp; bearbeiten', 'zusätzlich Aufgaben abhaken, Protokoll und Messwerte eintragen'], ['Vollzugriff', 'zusätzlich Steckdosen schalten, Geräte und Automatisierungen ändern']])}`)}
        ${step(3, 'Von unterwegs', `
          <p>Im Heimnetz genügt das WLAN. Von unterwegs nutzt du ein VPN (z. B. <strong>Tailscale</strong> oder WireGuard) – den Port <strong>nicht</strong> im Router freigeben.</p>`)}
        ${step(4, 'Alarme aufs Handy', `
          <p>Unter <em>Benachrichtigungen aufs Handy</em> Alarmregeln anlegen (z. B. Temperatur über 30 °C seit 10 Minuten oder Sensor meldet sich nicht). Die Meldungen kommen über die kostenlose App <strong>ntfy</strong> (Android, iOS).</p>`)}
      </ol>
      ${note('Ohne Verbindung zeigt das Handy den letzten Stand; Änderungen werden zwischengespeichert und gesendet, sobald der Hub wieder erreichbar ist. Zugangsdaten von Tuya und Home Assistant verlassen den PC nie.')}`,
  },
  {
    id: 'sorten',
    title: 'Sorten',
    icon: 'library',
    summary: 'Datenbank mit Cannabis-Sorten: suchen, vergleichen, eigene Sorten anlegen, importieren und exportieren.',
    html: `
      <ul>
        <li><strong>Suche</strong> nach Name, Kreuzung, Züchter oder Aroma; <strong>Sortierung</strong> nach Name, Schnellste zuerst, Ertrag (indoor), THC oder CBD.</li>
        <li><strong>Filter-Chips:</strong> Alle, Photoperiodisch, Autoflower, Indica, Sativa, Hybrid, CBD-reich, Outdoor DE (Eignung fürs deutsche Klima), eigene Sorten.</li>
        <li><strong>Sortenkarte:</strong> Foto, Typ, Genetik, THC/CBD, Blütezeit, Erträge, Schimmel- und Schädlingsresistenz, Aroma. Klick öffnet die Details.</li>
        <li><strong>Jetzt pflanzen:</strong> legt direkt eine Pflanze dieser Sorte an – Variante, Blütedauer, pH/EC-Ziele und Gießintervalle kommen aus der Sorte.</li>
        <li><strong>Sorte hinzufügen / Bearbeiten:</strong> eigene Sorten mit Infos und Bild. Auch mitgelieferte Sorten lassen sich bearbeiten – sie werden als eigene Version überlagert und lassen sich <em>zurücksetzen</em>.</li>
        <li><strong>Importieren / Exportieren:</strong> eigene Sorten als JSON-Datei. Die <em>JSON-Hilfe</em> (Fragezeichen) erklärt alle Schlüssel des Formats und lässt sich kopieren oder herunterladen.</li>
      </ul>
      ${note('Alle Angaben sind Richtwerte aus Herstellerangaben und schwanken je nach Züchter und Phänotyp. Beim Cannabis-Anbau die geltende Rechtslage beachten (DE: KCanG).')}
    `,
  },
  {
    id: 'duenger',
    title: 'Dünger & Düngeplan',
    icon: 'flask-conical',
    summary: 'Dünger auswählen, Menge pro Liter Gießwasser je Phase sehen, eigene Dünger und Vorrat verwalten.',
    html: `
      <ol class="help-steps">
        ${step(1, 'Dünger auswählen', `<p>Im Tab ${go('fertilizers', 'Dünger')} stehen mitgelieferte Dünger für Cannabis (BioBizz, Canna, Plagron, Hesi, Atami, General Hydroponics, Advanced Nutrients) und Garten (Neudorff, Manna, Compo, Substral, Wuxal, Gardol, Brennnesseljauche, Bittersalz). Mit <em>Auswählen</em> markierst du, was du benutzt. Filter: Cannabis-Marken, Garten-Marken, Meine Auswahl, Art, Suche.</p>`)}
        ${step(2, 'Düngeplan in der Pflanze', `<p>Öffne eine Pflanze und wähle den Reiter <strong>Düngeplan</strong>. Er zeigt für die aktuelle Phase die Menge <strong>pro 1 Liter Gießwasser</strong> (ml oder g, dazu Tropfen und Messkappen, soweit möglich), den Bereich laut Hersteller und die Menge je Gabe. Die Gießmenge kommt aus dem Gießplan; ohne Topfgröße fehlt sie.</p>
          <ul><li><strong>Stärke:</strong> Sanft (Minimum), Standard (Mitte), Kräftig (Maximum) des Herstellerbereichs. Junge oder empfindliche Pflanzen mit „Sanft“ beginnen.</li>
          <li><strong>Ansetzen:</strong> die Reihenfolge ist CalMag → Wurzel → Basis → Booster → Zusatz, pH zuletzt.</li>
          <li>Dünger, die nicht zu Pflanzenart, Substrat oder Phase passen, werden aufgelistet, aber nicht berechnet.</li></ul>`)}
        ${step(3, 'Düngung protokollieren', `<p><em>Düngung heute protokollieren</em> legt einen Protokolleintrag mit der Mischung an, hakt die Aufgaben des Tages ab und zieht den Verbrauch vom Vorrat ab.</p>`)}
        ${step(4, 'Eigene Dünger', `<p><em>Eigenen Dünger hinzufügen</em>: Marke, Name, Art, Substrate und das Mischverhältnis je Phase pro 1 Liter. Optional Messkappe (ml je Kappe), Tropfengröße, NPK und Anwendung. Mit dem Stift passt du auch mitgelieferte Werte an deine Packung an (Zurücksetzen stellt den Katalog wieder her). Import/Export als JSON.</p>`)}
        ${step(5, 'Vorrat', `<p>Auf jeder Karte kannst du den Vorrat eintragen. Der Düngeplan zeigt, wie viele Gaben noch reichen; beim Protokollieren einer Düngung wird der Verbrauch automatisch abgezogen.</p>`)}
        ${step(6, 'Mein Gießwasser (Wasserprofil)', `<p>Oben im Dünger-Tab trägst du <strong>Gesamthärte (°dH), EC und pH</strong> deines Leitungswassers ein (Wasserversorger oder Messgerät). Hartes Wasser bringt Calcium und Magnesium schon mit – die App reduziert deshalb die CalMag-Dosis und berücksichtigt die EC des Wassers im EC-Budget.</p>
          <p>Optional <strong>eichst</strong> du <em>pH-Minus</em> und <em>pH-Plus</em>: Miss einmal, wie viel ml wie viele Liter von welchem pH auf welchen bewegen. Danach nennt die pH-Hilfe konkrete Mengen statt grober Schritte.</p>`)}
        ${step(7, 'Tank-Rechner &amp; pH-Hilfe', `<p>Die aufklappbare Box im Düngeplan rechnet die Mengen für einen ganzen <strong>Tank</strong> (Liter eingeben) und die <strong>pH-Korrektur</strong> (gemessener pH → Ziel-pH, Vorschlag aus der Phase). Erst die erste Menge zugeben, umrühren, neu messen – dann nachsteuern.</p>`)}
      </ol>
      ${note('Die Mengen sind per Websuche gegen Hersteller- und Händlerangaben abgeglichen (Datum und Quelle stehen an jeder Karte). Die Angaben auf deiner Packung haben immer Vorrang – Rezepturen ändern sich. Ein Düngeplan ersetzt keine EC-Messung: nach dem Ansetzen EC und pH messen und mit den Zielwerten der Phase vergleichen.')}
    `,
  },
  {
    id: 'erden',
    title: 'Erden & Substrate',
    icon: 'layers',
    summary: 'Erden-Katalog, Erden-Vorrat und Mischrechner – und wie die Erde Gießen und Düngen beeinflusst.',
    html: `
      <p>Im Tab ${go('substrates', 'Erden')} stehen mitgelieferte Erden für Cannabis und Garten (Medien: Erde, Erde + Perlite, Kokos, Hydro). Die Erde einer Pflanze wählst du beim Anlegen oder Bearbeiten.</p>
      <ul>
        <li><strong>Suche und Filter:</strong> nach Name, Marke oder Eigenschaft; Gruppen <em>Cannabis-Erden</em> / <em>Garten-Erden</em> und nach Medium.</li>
        <li><strong>Was die Erde bewirkt:</strong> Das <em>Wasserhaltevermögen</em> (niedrig, mittel, hoch) verschiebt Gießintervall und -menge leicht. Bei <em>vorgedüngten</em> Erden wartet der Düngeplan die angegebene Zahl an Wochen, bevor er Dünger vorschlägt.</li>
        <li><strong>Eigene Erden:</strong> <em>Erde hinzufügen</em>, mit dem Stift auch mitgelieferte Werte anpassen (das Symbol am angepassten Eintrag stellt die Katalogwerte wieder her). Import/Export als JSON.</li>
        <li><strong>Vorrat in Litern:</strong> trage ein, wie viel Erde du hast. Beim Einpflanzen oder Umtopfen einer Pflanze mit Topfgröße und Erde zieht die App den Verbrauch automatisch ab.</li>
        <li><strong>Mischrechner:</strong> Topfgröße, Anzahl Töpfe, Zuschlag (%) und Sackgröße eingeben; bis zu drei Komponenten mit Anteil in Prozent (Vorlagen: Erde + Perlite 70/30 oder 80/20, Erde + Perlite + Wurmhumus, Kokos + Perlite). Ergebnis: Menge je Komponente, Gesamtmenge und wie viele Säcke du brauchst.</li>
      </ul>
      ${tip('Trage Topfgröße und Erde bei jeder Pflanze ein – dann stimmen Gießplan, Düngeplan und Vorrat zusammen.')}
    `,
  },
  {
    id: 'ernte',
    title: 'Ernte, Kosten & Vergleich',
    icon: 'scale',
    summary: 'Ertrag erfassen, Trocknen und Curing begleiten, Kosten je Gramm berechnen und Anbau-Durchgänge vergleichen.',
    html: `
      <h3>Im Pflanzen-Detail (Reiter „Ernte“)</h3>
      <ul>
        <li><strong>Ernte erfassen:</strong> Erntedatum (nicht vor dem Keimdatum), bei Cannabis Frisch- und Trockengewicht (trocken ≤ frisch), sonst die Erntemenge in Gramm, eine Bewertung von 1–5 Sternen und Notizen.</li>
        <li><strong>Trocknen:</strong> ab dem Erntetag zeigt die App, was gerade zu tun ist (dunkel, kühl, mittlere Luftfeuchte, sanfte Luftbewegung) und wann es fertig ist (frühestens nach 7 Tagen; Test: dünne Stängel knacken).</li>
        <li><strong>Curing:</strong> mit <em>Curing starten</em> beginnt der Zähler. Die App nennt, wie oft du lüften sollst (anfangs täglich, später seltener), ab Tag 14 ist es bereit, ab Tag 28 am besten.</li>
        <li><strong>Kosten:</strong> Samen/Stecklinge, Erde, Dünger &amp; Zusätze, Sonstiges. Der Strompreis (€/kWh, Standard 0,35) gilt für alle Pflanzen.</li>
        <li><strong>Kennzahlen:</strong> Zyklusdauer, Gramm je Watt Lampenleistung, Stromverbrauch und Kosten je Gramm. Gramm je Watt und Strom setzen voraus, dass die Pflanze an einem Ort mit Lampe steht.</li>
      </ul>
      <h3>Tab „Ernten“</h3>
      <p>Tabelle aller Ernten mit Summen (Anzahl, Ertrag gesamt, Ø g/W, Kosten). Setze bei <strong>zwei</strong> Ernten den Haken, um sie nebeneinander zu vergleichen – die jeweils bessere Kennzahl wird hervorgehoben. Ein Klick auf den Pflanzennamen öffnet den Reiter „Ernte“.</p>
      ${tip('Mit „Pflanze duplizieren“ legst du den nächsten Durchgang mit denselben Einstellungen an und kannst die Ergebnisse später direkt vergleichen.')}
    `,
  },
  {
    id: 'fotos',
    title: 'Foto-Tagebuch & Zeitraffer',
    icon: 'camera',
    summary: 'Fotos je Pflanze sammeln, zwei Tage vergleichen, Zeitraffer abspielen – auch automatisch per Kamera.',
    html: `
      <p>Im Pflanzen-Detail unter dem Reiter <strong>Fotos</strong> (Desktop-App).</p>
      <ul>
        <li><strong>Foto hinzufügen:</strong> Bild aus einer Datei wählen; es wird verkleinert gespeichert. Das Datum ist das Aufnahmedatum.</li>
        <li><strong>Auto-Modus:</strong> wähle eine Kamera und eine Uhrzeit – die App speichert dann täglich ein Kamerabild als Tagebuch-Foto (Notiz „Auto“). <em>Jetzt aufnehmen</em> macht sofort ein Foto. Die App muss laufen; eine verpasste Uhrzeit wird bis vier Stunden danach nachgeholt, sonst fällt der Tag aus. Wähle eine Zeit, zu der das Licht an ist.</li>
        <li><strong>Zeitraffer:</strong> spielt alle Fotos in zeitlicher Reihenfolge ab (Geschwindigkeit einstellbar).</li>
        <li><strong>Vergleich:</strong> zwei Fotos nebeneinander, z. B. vor und nach dem Entlauben.</li>
        <li><strong>Alle Fotos:</strong> Raster; einzelne Fotos lassen sich löschen.</li>
      </ul>
      ${note('Fotos liegen in der Datenbank der Desktop-App und sind nicht im Backup-Export enthalten.')}
    `,
  },
  {
    id: 'ki',
    title: 'KI-Assistent',
    icon: 'bot',
    summary: 'Optionaler Chat, der deine Pflanzendaten kennt: Einschätzung, Tages-Check und Foto-Diagnose.',
    html: `
      <p>Der Tab <strong>KI-Assistent</strong> erscheint erst, wenn du den Assistenten unter ${go('settings', 'Einstellungen')} einschaltest. Ohne Einschalten werden keine Daten an einen KI-Anbieter gesendet.</p>
      <ol class="help-steps">
        ${step(1, 'Einrichten', `<p>Unter <em>Einstellungen → KI-Assistent</em> Anbieter wählen: <strong>OpenAI</strong>, <strong>Anthropic (Claude)</strong> (Cloud, API-Schlüssel nötig) oder lokal <strong>Ollama</strong>, <strong>LM Studio</strong>, <strong>Unsloth Desktop</strong> (kein Schlüssel, die Daten bleiben auf deinem Rechner). Mit <em>Verbindung testen &amp; Modelle laden</em> prüfst du die Zugangsdaten und wählst das Modell. Der Schlüssel liegt nur in der Datenbank der Desktop-App, nicht im Backup.</p>`)}
        ${step(2, 'Datenschutz festlegen', `<p>Drei Schalter bestimmen, was mitgesendet wird: <strong>Messwerte und Protokoll</strong>, <strong>Freitexte</strong> (Notizen) und <strong>Fotos für die Foto-Diagnose</strong>. Ein Foto wird verkleinert und nur mit der jeweiligen Nachricht gesendet.</p>`)}
        ${step(3, 'Fragen', `<p>Wähle eine Pflanze (oder öffne sie im Detail mit <em>KI fragen</em>) und nutze die <strong>Schnellfragen</strong> (Gesamt-Einschätzung, Gießen, Licht, Düngung, Klima, Ausblick) oder den <strong>Tages-Check</strong>. Die Schaltfläche <em>Foto-Diagnose</em> analysiert ein Foto der Pflanze (nur wenn Fotos in den Einstellungen erlaubt sind).</p>`)}
        ${step(4, 'Vorschläge übernehmen', `<p>Schlägt die KI einen Kalendereintrag oder eine Pflanzen-Notiz vor, erscheinen die Schaltflächen <em>Übernehmen</em> und <em>Verwerfen</em> – nichts wird ohne deinen Klick geändert.</p>`)}
      </ol>
      ${note('KI-Antworten können falsch oder unvollständig sein und ersetzen keine Fachberatung. Die Angaben auf Dünger- und Produktpackungen haben Vorrang. Die Nutzung ist in den Einstellungen als geschätzte Token-Zahl sichtbar (bei Cloud-Anbietern fallen Kosten an).')}
    `,
  },
  {
    id: 'lizenz',
    title: 'Upgrade & Lizenz-Stufen',
    icon: 'badge-check',
    summary: 'Welche Funktionen in welcher Stufe stecken und wie du einen Lizenz-Key einträgst.',
    html: `
      <p>Die App gibt es in den Stufen <strong>Free</strong>, <strong>Light</strong> und <strong>Full</strong>. Gesperrte Funktionen zeigen den Hinweis „Nur in der … -Version verfügbar“ mit Link zum Tab ${go('upgrade', 'Upgrade')}.</p>
      ${table(['Stufe', 'Enthält'], [
        ['Free', 'Pflanzen &amp; Tagebuch, Aufgaben, Kalender, Orte &amp; Licht-Empfehlungen, Sorten, Krankheiten, Regelwerk, Backup'],
        ['Light', 'zusätzlich: Kalender-Export (ICS), eigene Sorten, Dünger-Katalog &amp; Düngeplan, Erden &amp; Mischrechner, KI-Assistent, Ernte/Kosten/Vergleich, Foto-Tagebuch'],
        ['Full', 'zusätzlich: Geräte &amp; Sensoren, Automatisierung, virtuelle Sensoren, Hub für Mobile-Apps, Geräte-Abgleich, Alarme (ntfy)'],
      ])}
      <ul>
        <li><strong>Key eintragen:</strong> im Tab Upgrade den Lizenz-Key einfügen und aktivieren; die Stufe gilt sofort. <em>Entfernen</em> setzt auf Free zurück.</li>
        <li><strong>Kaufen:</strong> der Shop-Link im Tab Upgrade öffnet die Produktseite.</li>
        <li><strong>Deine Daten bleiben:</strong> Beim Wechsel auf eine niedrigere Stufe werden Daten nicht gelöscht, die Funktionen sind nur gesperrt.</li>
      </ul>
    `,
  },
  {
    id: 'krankheiten',
    title: 'Krankheiten',
    icon: 'bug',
    summary: 'Nachschlagewerk für Krankheiten, Schädlinge und Mangelerscheinungen.',
    html: `
      <ul>
        <li><strong>Suche</strong> nach Name oder Symptom, z. B. „weißer Belag“ oder „gelbe Blätter“.</li>
        <li><strong>Filter:</strong> nach Art (Krankheit, Schädling, Mangel …) und nach Pflanze – <em>Meine Pflanzen</em> zeigt nur, was zu den Arten passt, die du angelegt hast.</li>
        <li><strong>Karte öffnen:</strong> Erklärung, Symptome, Bekämpfung und Vorbeugung.</li>
      </ul>
      ${note('Die Hinweise sind allgemeine Orientierung und ersetzen keine Fachberatung. Pflanzenschutzmittel nur zugelassen und nach Packungsangabe einsetzen; bei essbaren Pflanzen Wartezeiten beachten.')}
    `,
  },
  {
    id: 'regelwerk',
    title: 'Regelwerk',
    icon: 'book-open',
    summary: 'Anbau-Regeln und Phasentabellen je Pflanzenart.',
    html: `
      <p>Das Regelwerk zeigt, nach welchen Werten die App rechnet – je Art (und Variante) eine Zusammenfassung, praktische Regeln (Gießen, Düngen, Licht …) und eine <strong>Phasentabelle</strong>:</p>
      <ul>
        <li><strong>Dauer</strong> der Phase in Tagen (bei Cannabis-Blüte „ab Umstellung“),</li>
        <li><strong>Licht</strong> (Stunden an/aus),</li>
        <li><strong>Gießen</strong> (Intervall in Tagen) und <strong>Düngung</strong> (NPK),</li>
        <li>bei Cannabis zusätzlich <strong>pH</strong> und <strong>EC</strong>,</li>
        <li>empfohlenes <strong>Klima</strong> (Temperatur, Luftfeuchte).</li>
      </ul>
      <p>Mit den Filter-Chips wählst du eine Art. Die Werte dienen als Richtwerte für Aufgaben und Hinweise.</p>
    `,
  },
  {
    id: 'daten',
    title: 'Backup & Daten',
    icon: 'database-backup',
    summary: 'Wo die Daten liegen, wie du sie sicherst und auf einen anderen Rechner überträgst.',
    html: `
      <ul>
        <li><strong>Speicherort:</strong> Desktop: <code>%APPDATA%\\de.growassistent.desktop\\growassistent.db</code> (SQLite). Browser: Speicher des Browsers dieses Geräts. Die Daten verlassen den Rechner nicht.</li>
        <li><strong>Backup exportieren</strong> (Seitenleiste unten, <kbd>Strg</kbd>+<kbd>E</kbd>): speichert Pflanzen, Protokolle, Orte, Geräte, Automatisierungen, eigene Sorten und Einstellungen als JSON-Datei mit Datum im Namen.</li>
        <li><strong>Backup importieren</strong> (<kbd>Strg</kbd>+<kbd>I</kbd>): lädt eine solche Datei. Das ersetzt den aktuellen Datenbestand – sichere vorher.</li>
        <li><strong>Nicht enthalten:</strong> Zugangsdaten (Tuya, Home Assistant, KI-Schlüssel), die Messwert-Historie und die <strong>Fotos des Foto-Tagebuchs</strong>. Nach einem Umzug Zugangsdaten neu eintragen; Fotos liegen in der Datenbank-Datei der Desktop-App.</li>
        <li><strong>Katalog-Paket:</strong> für eigene Dünger, Erden und Sorten gibt es unter <em>Einstellungen</em> einen eigenen Export/Import.</li>
        <li><strong>Sicherung vor Updates:</strong> vor jedem App-Update legt die Desktop-App eine Kopie der Datenbank im Ordner <em>backups</em> ab.</li>
      </ul>
      ${tip('Mach vor größeren Änderungen (Import, Umbau der Orte) ein Backup – das Löschen von Pflanzen, Orten und Geräten lässt sich nicht rückgängig machen.')}
    `,
  },
  {
    id: 'faq',
    title: 'Häufige Fragen & Fehlerbehebung',
    icon: 'life-buoy',
    summary: 'Wenn etwas nicht wie erwartet funktioniert.',
    html: `
      ${table(['Problem', 'Lösung'], [
        ['Ich sehe keine Licht-Hinweise.', 'Pflanze und Ort verbinden (Pflanze bearbeiten → Ort) und beim Ort die Lampe eintragen.'],
        ['Geräte zeigen keine Live-Werte.', 'Live-Anbindung gibt es nur in der Desktop-App. Zugangsdaten unter Geräte → Integrationen eintragen und <em>Verbindung testen</em>.'],
        ['Die Automatisierung schaltet nicht.', 'Zielgerät muss eine live angebundene Steckdose sein (Desktop). Bei Wenn-dann-Regeln: ist der Messwert aktuell (unter 3 Stunden)? Die Regelkarte nennt den Grund im Soll-Zustand. Läuft die App noch?'],
        ['Der virtuelle Sensor liest „nicht lesbar“.', 'Rahmen enger um die Ziffern ziehen, Drehung/Neigung justieren, „Ziffernfarbe“ und „Hintergrund“ ausprobieren, Anzahl der Ziffern prüfen. Das Testfenster zeigt das Schwarz-Weiß-Bild.'],
        ['Der virtuelle Sensor speichert nichts.', 'Die Karte nennt den Grund: „wartet auf Bestätigung“, „verworfen“ (außerhalb des gültigen Bereichs), „Licht ist aus – wartet“ (Bedingung) oder „Intervall läuft“.'],
        ['Das Kamerabild fehlt.', 'Bild-URL im Browser öffnen und prüfen. Bei go2rtc den Stream-Namen kontrollieren. Home-Assistant-Kameras gehen nur in der Desktop-App. Bei Tuya/LSC-Kameras und USB-Kameras muss <em>ffmpeg</em> installiert sein; die Gerätekarte nennt sonst den Grund.'],
        ['Windows-Firewall fragt beim Suchen nach Home Assistant.', 'Zugriff im lokalen Netz erlauben – nötig für die mDNS-Suche.'],
        ['Sorten werden nicht geladen (Browser).', 'Im Browser benötigt die Sorten-Datei einen HTTP-Server (nicht per Doppelklick geöffnet). Die Desktop-App hat sie eingebaut.'],
        ['Der Düngeplan zeigt keine Mengen.', 'Dünger im Tab „Dünger“ mit <em>Auswählen</em> markieren, Topfgröße an der Pflanze eintragen (für die Gießmenge) und prüfen, ob der Dünger zu Art, Substrat und Phase passt (Liste „nicht berücksichtigt“).'],
        ['Die KI antwortet nicht.', 'Unter Einstellungen → KI-Assistent Anbieter, Modell und Schlüssel prüfen (<em>Verbindung testen &amp; Modelle laden</em>). Bei lokalen Anbietern (Ollama, LM Studio, Unsloth) muss der Dienst laufen.'],
        ['Der Zeitraffer hat Lücken oder flackert.', 'Der Auto-Modus fotografiert nur zur eingestellten Uhrzeit und holt verpasste Zeiten nur bis vier Stunden danach nach. Wähle eine Uhrzeit, zu der das Licht an ist, und lass die App laufen.'],
        ['Ein Tab ist gesperrt („Nur in der … -Version verfügbar“).', 'Die Funktion gehört zu einer höheren Stufe. Unter Upgrade siehst du den Vergleich und kannst einen Lizenz-Key eintragen.'],
        ['Speichern schlägt fehl.', 'Browser-Speicher voll oder deaktiviert. Backup exportieren und Browserdaten prüfen. Die Desktop-App ist davon nicht betroffen.'],
      ])}
      <h3>Rechtliches &amp; Haftung</h3>
      <p>Alle Anbau-, Licht- und Sortenwerte sind Richtwerte und ersetzen keine Fachberatung. Beim Cannabis-Anbau gilt die jeweilige Rechtslage (Deutschland: KCanG). Automatisierungen schalten Elektrogeräte – prüfe Leistung, Absicherung und Brandschutz selbst.</p>
    `,
  },
];

/**
 * Kurzhilfe je Tab (Box „Hilfe zu diesem Tab“ oben im Tab) – `section` verweist auf einen Abschnitt oben.
 * `items` sind kurze Sätze (nur Text, keine Nutzereingaben; einfaches HTML wie <strong> ist erlaubt).
 */
export const VIEW_HELP = {
  dashboard: { section: 'dashboard', items: [
    '<strong>Karte anklicken</strong> öffnet die Pflanze mit Verlauf, Düngeplan, Protokoll, Fotos und Ernte.',
    'Mit den <strong>Filter-Chips</strong> zeigst du nur eine Pflanzenart. Rote/gelbe Banner führen zu den Standort-Hinweisen.',
    'Aufgaben für <strong>Heute</strong> hakst du rechts direkt ab.'] },
  tasks: { section: 'aufgaben', items: [
    'Haken = erledigt (lässt sich wieder entfernen). Gießen/Düngen im Protokoll erledigt die Aufgabe automatisch.',
    'Das <strong>Kalender-Symbol</strong> verschiebt eine Aufgabe; die Folgetermine richten sich danach aus.'] },
  calendar: { section: 'kalender', items: [
    'Tag anklicken zeigt die Einträge; Filter blenden Kontrollen und Erledigtes aus.',
    '<strong>Export (.ics)</strong> übernimmt die Termine in Google-, Apple- oder Outlook-Kalender.'] },
  locations: { section: 'orte', items: [
    'Eine Karte je Ort: Lichtstunden, Licht-Analyse, Hinweise (rot = dringend), Geräte und Stromverbrauch.',
    'Der <strong>Lichtrechner</strong> schätzt PPFD und DLI und empfiehlt Dimmen oder Abstand.',
    'Hinweise lassen sich je Ort <strong>ignorieren</strong> (Einstellungen → Ausgeblendete Hinweise zeigt sie wieder).'] },
  devices: { section: 'geraete', items: [
    'Erst <strong>Integrationen</strong> (Tuya, Home Assistant) einrichten, dann <em>Gerät hinzufügen</em> oder importieren; jedes Gerät gehört zu einem Ort.',
    'Ohne Live-Anbindung: <em>Wert eintragen</em>. Kameras gehen per Bild-URL, USB oder Tuya/go2rtc.',
    '<strong>Virtueller Sensor</strong> liest Ziffern aus einem Kamerabild.'] },
  automation: { section: 'automatisierung', items: [
    'Drei Typen: <strong>Zeitplan</strong>, <strong>Licht nach Empfehlung</strong> und <strong>Wenn … dann …</strong> (Messwert-Grenzen mit Hysterese).',
    'Messwerte älter als 3 Stunden lösen nichts aus. Regeln laufen nur, solange die App läuft.'] },
  strains: { section: 'sorten', items: [
    'Suchen, filtern und sortieren; <strong>Jetzt pflanzen</strong> übernimmt Blütedauer, pH/EC-Ziele und Gießintervalle der Sorte.',
    'Eigene Sorten per Formular oder JSON-Import; die Fragezeichen-Hilfe erklärt das Format.'] },
  fertilizers: { section: 'duenger', items: [
    'Mit <strong>Auswählen</strong> markierst du die Dünger, die du nutzt; der Düngeplan in der Pflanze rechnet daraus ml pro Liter.',
    'Oben: <strong>Mein Gießwasser</strong> (Härte, EC, pH) und <strong>Tank-Rechner &amp; pH-Hilfe</strong>. Auf jeder Karte kannst du den <strong>Vorrat</strong> eintragen.',
    'Packungsangaben haben immer Vorrang – nach dem Ansetzen EC und pH messen.'] },
  substrates: { section: 'erden', items: [
    'Erden-Katalog mit Suche und Filtern; eigene Erden und <strong>Vorrat in Litern</strong> (wird beim Einpflanzen/Umtopfen abgezogen).',
    'Der <strong>Mischrechner</strong> berechnet Mengen und Säcke für deine Mischung.'] },
  harvests: { section: 'ernte', items: [
    'Ernten erfasst du in der Pflanze im Reiter <strong>Ernte</strong> (Gewicht, Trocknen, Curing, Kosten).',
    'Haken bei <strong>zwei</strong> Ernten vergleicht sie nebeneinander.'] },
  ai: { section: 'ki', items: [
    'Pflanze wählen, <strong>Schnellfrage</strong>, Tages-Check oder <strong>Foto-Diagnose</strong> nutzen.',
    'Was gesendet wird, steuerst du in den Einstellungen. Antworten sind keine Fachberatung.'] },
  diseases: { section: 'krankheiten', items: [
    'Suche nach Name oder Symptom („weißer Belag“); <strong>Meine Pflanzen</strong> filtert auf deine Arten.',
    'Karte öffnen für Symptome, Bekämpfung und Vorbeugung.'] },
  guide: { section: 'regelwerk', items: [
    'Zeigt die Werte, nach denen die App rechnet: Phasen-Dauer, Licht, Gießintervall, NPK, pH/EC, Klima.',
    'Mit den Filter-Chips wählst du eine Pflanzenart.'] },
  settings: { section: 'einstellungen', items: [
    'Änderungen gelten sofort und stehen im Backup. KI, Mobiler Zugriff, Katalog-Paket und Updates findest du hier.',
    'Autostart und Infobereich stehen in der Menüleiste unter <em>Einstellungen</em>.'] },
  upgrade: { section: 'lizenz', items: [
    'Zeigt deine Stufe und den Vergleich Free / Light / Full. Lizenz-Key einfügen und aktivieren – die Stufe gilt sofort.'] },
};

/** Tooltips für Schaltflächen (nach data-action); gesetzt, wenn die Schaltfläche noch kein title hat. */
export const ACTION_TIPS = {
  'open-add': 'Neue Pflanze anlegen (Strg+N)',
  'add-location': 'Neuen Ort anlegen: Fläche, Lampe, Lichtzeiten',
  'add-device': 'Sensor, Steckdose, Controller oder Kamera hinzufügen',
  'add-vsensor': 'Ziffern einer Anzeige aus einem Kamerabild lesen',
  'add-automation': 'Regel anlegen: Zeitplan, Lichtempfehlung oder Messwert',
  'add-strain': 'Eigene Sorte anlegen',
  'fert-add': 'Eigenen Dünger mit Mischverhältnis anlegen',
  'sub-add': 'Eigene Erde anlegen',
  'device-poll': 'Messwerte jetzt vom Gerät abfragen',
  'device-manual': 'Messwert von Hand eintragen (z. B. vom Thermo-Hygrometer)',
  'device-switch': 'Steckdose ein- oder ausschalten',
  'toggle-automation': 'Regel pausieren oder fortsetzen',
  'toggle-task': 'Aufgabe als erledigt markieren',
  'cal-move': 'Aufgabe auf ein anderes Datum legen',
  'cal-export': 'Termine als .ics-Datei für andere Kalender speichern',
  'cal-reset': 'Verschobene Termine auf den berechneten Plan zurücksetzen',
  'ignore-issue': 'Diesen Hinweis für den Ort ausblenden',
  'duplicate-plant': 'Neue Pflanze mit denselben Einstellungen anlegen',
  'ai-ask': 'Die KI zu dieser Pflanze fragen',
  'ai-daily': 'Tages-Check: was ist heute zu tun?',
  'ai-photo': 'Foto der Pflanze von der KI analysieren lassen',
  'ai-apply': 'Vorschlag der KI in die App übernehmen',
  'photo-snap': 'Jetzt ein Foto der Kamera speichern',
  'photo-play': 'Zeitraffer abspielen oder anhalten',
  'harvest-curing': 'Curing-Zähler heute starten',
  'fert-log': 'Düngung mit dieser Mischung ins Protokoll eintragen und Vorrat abziehen',
  'fert-stock': 'Vorrat dieses Düngers eintragen',
  'sub-stock': 'Vorrat dieser Erde in Litern eintragen',
  'fert-toggle': 'Dünger für den Düngeplan auswählen oder abwählen',
  'strain-plant': 'Pflanze dieser Sorte anlegen',
  'export': 'Alle Daten als Backup-Datei speichern (Strg+E)',
  'import-backup': 'Backup-Datei laden – ersetzt den aktuellen Datenbestand',
  'export-pack': 'Eigene Dünger, Erden und Sorten als Paket speichern',
  'import-pack': 'Katalog-Paket laden',
  'update-check': 'Jetzt nach einer neuen App-Version suchen',
  'hub-revoke': 'Zugriff dieses Geräts widerrufen',
  'license-remove': 'Lizenz-Key entfernen (zurück auf Free)',
  'integration-test': 'Zugangsdaten und Verbindung prüfen',
  'ha-discover': 'Home Assistant im lokalen Netz suchen',
  'vs-test': 'Auslesen testen und Ergebnis ansehen',
  'vsensor-run': 'Sofort auslesen, unabhängig vom Intervall',
  'edit-plant': 'Pflanze bearbeiten (Ort, Topf, Erde, Notizen)',
  'delete-plant': 'Pflanze samt Protokoll löschen (nur über Backup rückgängig)',
};
