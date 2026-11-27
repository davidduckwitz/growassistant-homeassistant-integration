/**
 * db.js – Statisches Regelwerk & Richtwerte für den GrowAssistent.
 *
 * Datenmodell pro Pflanzenart:
 *   phases[]  – Reihenfolge = zeitlicher Ablauf ab Keimdatum (Tag 0).
 *     days        Richtdauer der Phase in Tagen
 *     light       { on, off, note? } Lichtstunden (on/off = 24 h-Zyklus)
 *     waterEvery  Gieß-Intervall in Tagen (null = nicht gießen)
 *     npk         Düngeschema / N-P-K-Schwerpunkt der Phase
 *     ph          Ziel-pH (optional)
 *     temp        Temperatur-Richtwert
 *     harvest     true = Erntephase (für "nächste Ernte"-Berechnung)
 *     ph / ec     Zielbereiche fürs Messprotokoll (Fallback: phTarget der Art)
 *     lightRange  [min, max] Lichtstunden, die in dieser Phase passen (Fallback: Art)
 *     trigger     Feldname am Pflanzenobjekt, das den Phasenstart manuell
 *                 festlegt (z. B. Cannabis: Umstellung auf 12/12 = flipDate).
 *                 Ist es nicht gesetzt, verlängert sich die Vorphase.
 *     triggerTask Aufgabentext, solange der Trigger überfällig ist
 *     tips[] / warnings[]
 *   variants    optional: Varianten mit eigenen phases/tasks (siehe profileOf)
 *   lightRange  [min, max] verträgliche Lichtstunden/Tag (Standort-Prüfung)
 *   lightNote   Begründung, wenn die Obergrenze überschritten wird
 *   minWm2      Mindest-Lichtstärke in W/m² (LED-äquivalent) ab Jungpflanze
 *   frostTender true = frostempfindlich (Warnung für Freiland außerhalb der Saison)
 *   tasks[]   – wiederkehrende oder einmalige Aufgaben
 *     every   Intervall in Tagen  |  once: true = einmalig pro Pflanze
 *     phases  Phasen-IDs, in denen die Aufgabe aktiv ist (fehlt = immer)
 *     Platzhalter im Titel: {light} → "18/6"
 */

export const TYPE_ORDER = ['tomato', 'pepper', 'chili', 'cucumber', 'lettuce', 'cabbage', 'carrot', 'potato', 'strawberry', 'cress', 'cannabis'];

export const PLANT_TYPES = {
  /* ------------------------------------------------------------------ */
  tomato: {
    id: 'tomato',
    name: 'Tomate',
    plural: 'Tomaten',
    emoji: '🍅',
    feeder: 'Starkzehrer',
    phTarget: '6.0–6.8',
    lightRange: [12, 18], minWm2: 250, frostTender: true,
    theme: { badge: 'bg-red-100 text-red-700', bar: 'bg-red-500', soft: 'bg-red-200', ring: 'ring-red-500' },
    summary: 'Wärmeliebender Starkzehrer. Stabtomaten brauchen Kletterhilfe und regelmäßiges Ausgeizen.',
    waterTitle: 'Tomaten gießen (nur am Boden, nie über die Blätter)',
    rules: [
      { icon: 'scissors', title: 'Ausgeizen', text: 'Stab-/Fleischtomaten wöchentlich ausgeizen: Seitentriebe in den Blattachseln ausbrechen, solange sie < 5 cm sind. Busch- und Wildtomaten nicht ausgeizen.' },
      { icon: 'flask-conical', title: 'Starkzehrer-Düngung', text: 'Beet mit Kompost/Hornspänen vorbereiten. Ab Wachstum wöchentlich düngen – erst N-betont, ab Blüte kaliumbetont (Tomatendünger).' },
      { icon: 'fence', title: 'Kletterhilfe', text: 'Spiralstab oder Schnur beim Auspflanzen setzen und den Haupttrieb wöchentlich anbinden bzw. einwickeln.' },
      { icon: 'cloud-rain', title: 'Krautfäule vermeiden', text: 'Regenschutz/Dach, untere Blätter (bis 30 cm) entfernen, morgens und nur am Boden gießen.' },
    ],
    phases: [
      { id: 'seedling', name: 'Keimling', days: 14, light: { on: 16, off: 8, note: 'Vorzucht unter Lampe/Fensterbank' }, waterEvery: 2, temp: '20–24 °C', npk: 'Keine Düngung', tips: ['Hell und nicht zu warm stellen, sonst vergeilen die Sämlinge.', 'Substrat feucht, aber nie nass halten.'] },
      { id: 'young', name: 'Jungpflanze', days: 28, light: { on: 16, off: 8 }, waterEvery: 2, temp: '18–22 °C', npk: 'Schwach dosiert · N-betont', tips: ['Nach den ersten echten Blättern pikieren – tiefer setzen, der Stängel bildet Wurzeln.', 'Ab Ende April tagsüber abhärten.'] },
      { id: 'veg', name: 'Wachstum', days: 28, light: { on: 14, off: 10, note: 'mind. 8 h direkte Sonne' }, waterEvery: 2, temp: '18–28 °C', npk: 'N-betont · z. B. 7-3-6', tips: ['Erst nach den Eisheiligen (Mitte Mai) auspflanzen, Abstand 60–80 cm.', 'Kletterhilfe direkt beim Pflanzen setzen.'] },
      { id: 'flower', name: 'Blüte', days: 21, light: { on: 14, off: 10, note: 'volle Sonne' }, waterEvery: 1, temp: '18–28 °C', npk: 'K-betont · z. B. 3-1-4', tips: ['Pflanze bei Sonnenschein leicht schütteln – fördert die Bestäubung.', 'Über 30 °C fallen Blüten ab: ggf. schattieren.'] },
      { id: 'fruit', name: 'Fruchtreife & Ernte', days: 56, harvest: true, light: { on: 14, off: 10, note: 'volle Sonne' }, waterEvery: 1, temp: '18–28 °C', npk: 'K-betont + Calcium', tips: ['Gleichmäßig gießen – Schwankungen lassen Früchte platzen.', 'Ab Ende August Triebspitze kappen, damit vorhandene Früchte ausreifen.'], warnings: ['Braune Fruchtunterseite = Blütenendfäule (Calcium-/Wassermangel).'] },
    ],
    tasks: [
      { id: 'prick', title: 'Pikieren in Einzeltöpfe', once: true, phases: ['young'], icon: 'shovel' },
      { id: 'plant-out', title: 'Auspflanzen & Kletterhilfe setzen', once: true, phases: ['veg'], icon: 'fence', priority: 'high' },
      { id: 'sideshoots', title: 'Ausgeizen (Seitentriebe ausbrechen)', every: 7, phases: ['veg', 'flower', 'fruit'], icon: 'scissors' },
      { id: 'feed', title: 'Düngen (Starkzehrer)', every: 7, phases: ['veg', 'flower', 'fruit'], icon: 'flask-conical' },
      { id: 'tie', title: 'Haupttrieb an Kletterhilfe anbinden', every: 7, phases: ['veg', 'flower', 'fruit'], icon: 'fence' },
      { id: 'leaves', title: 'Untere Blätter entfernen (Krautfäule-Schutz)', every: 14, phases: ['flower', 'fruit'], icon: 'leaf' },
      { id: 'harvest', title: 'Reife Früchte ernten', every: 2, phases: ['fruit'], icon: 'shopping-basket' },
    ],
  },

  /* ------------------------------------------------------------------ */
  pepper: {
    id: 'pepper',
    name: 'Paprika',
    plural: 'Paprika',
    emoji: '🫑',
    feeder: 'Starkzehrer',
    phTarget: '6.0–7.0',
    lightRange: [12, 18], minWm2: 250, frostTender: true,
    theme: { badge: 'bg-orange-100 text-orange-700', bar: 'bg-orange-500', soft: 'bg-orange-200', ring: 'ring-orange-500' },
    summary: 'Sehr wärmebedürftig, lange Vorkultur. Kein konsequentes Ausgeizen wie bei Tomaten.',
    waterTitle: 'Paprika gießen (Staunässe vermeiden)',
    rules: [
      { icon: 'scissors', title: 'Ausgeizen (sanft)', text: 'Paprika nicht wie Tomaten ausgeizen. Nur die Königsblüte in der ersten Verzweigung ausbrechen und Triebe unterhalb davon entfernen – das fördert Verzweigung und Ertrag.' },
      { icon: 'flask-conical', title: 'Starkzehrer-Düngung', text: 'Nährstoffreiche Erde, ab Wachstum wöchentlich düngen. Ab Fruchtansatz kaliumbetont.' },
      { icon: 'fence', title: 'Stütze', text: 'Fruchtbehangene Triebe brechen leicht – Pflanze an einen Stab binden.' },
      { icon: 'thermometer', title: 'Wärme', text: 'Keimung bei 25–28 °C. Nachts unter 12 °C stockt das Wachstum – erst ab Ende Mai raus oder ins Gewächshaus.' },
    ],
    phases: [
      { id: 'seedling', name: 'Keimling', days: 21, light: { on: 16, off: 8, note: 'Vorzucht unter Lampe' }, waterEvery: 2, temp: '25–28 °C', npk: 'Keine Düngung', tips: ['Keimung dauert 10–21 Tage – Geduld, Wärme konstant halten.'] },
      { id: 'young', name: 'Jungpflanze', days: 35, light: { on: 16, off: 8 }, waterEvery: 3, temp: '20–24 °C', npk: 'Schwach dosiert · N-betont', tips: ['Pikieren, sobald das erste echte Blattpaar da ist.'] },
      { id: 'veg', name: 'Wachstum', days: 35, light: { on: 14, off: 10, note: 'sonnigster Platz' }, waterEvery: 2, temp: '20–28 °C', npk: 'N-betont · z. B. 7-3-6', tips: ['Auspflanzen erst bei Nachttemperaturen > 12 °C, Abstand 50 cm.'] },
      { id: 'flower', name: 'Blüte', days: 21, light: { on: 14, off: 10 }, waterEvery: 2, temp: '20–28 °C', npk: 'Ausgewogen → K-betont', tips: ['Königsblüte ausbrechen für bessere Verzweigung.'], warnings: ['Über 32 °C werfen Paprika Blüten ab.'] },
      { id: 'fruit', name: 'Fruchtreife & Ernte', days: 70, harvest: true, light: { on: 14, off: 10 }, waterEvery: 1, temp: '20–28 °C', npk: 'K-betont + Calcium', tips: ['Grün ernten ist möglich – rote Abreife dauert 3–4 Wochen länger.', 'Früchte abschneiden, nicht abreißen.'] },
    ],
    tasks: [
      { id: 'prick', title: 'Pikieren in Einzeltöpfe', once: true, phases: ['young'], icon: 'shovel' },
      { id: 'plant-out', title: 'Auspflanzen (Nächte > 12 °C) & Stab setzen', once: true, phases: ['veg'], icon: 'fence', priority: 'high' },
      { id: 'lower-shoots', title: 'Triebe unterhalb der 1. Verzweigung entfernen', every: 14, phases: ['veg'], icon: 'scissors' },
      { id: 'king-flower', title: 'Königsblüte ausbrechen', once: true, phases: ['flower'], icon: 'scissors', priority: 'high' },
      { id: 'feed', title: 'Düngen (Starkzehrer)', every: 7, phases: ['veg', 'flower', 'fruit'], icon: 'flask-conical' },
      { id: 'stake', title: 'Stütze prüfen & Triebe anbinden', every: 14, phases: ['veg', 'flower', 'fruit'], icon: 'fence' },
      { id: 'harvest', title: 'Reife Schoten ernten', every: 3, phases: ['fruit'], icon: 'shopping-basket' },
    ],
  },

  /* ------------------------------------------------------------------ */
  lettuce: {
    id: 'lettuce',
    name: 'Salat',
    plural: 'Salat',
    emoji: '🥬',
    feeder: 'Schwachzehrer',
    phTarget: '6.0–7.0',
    lightRange: [10, 14], minWm2: 150, frostTender: false,
    lightNote: 'Langtag fördert das Schossen',
    theme: { badge: 'bg-lime-100 text-lime-700', bar: 'bg-lime-500', soft: 'bg-lime-200', ring: 'ring-lime-500' },
    summary: 'Schneller Schwachzehrer mit kurzem Erntezyklus. Hitze und Langtag lassen ihn schossen.',
    waterTitle: 'Salat gießen (morgens, gleichmäßig feucht)',
    rules: [
      { icon: 'triangle-alert', title: 'Schossen vermeiden', text: 'Über 25 °C und bei Tageslängen > 14 h bildet Salat Blütenstängel und wird bitter. Im Hochsommer schattieren, hitzetolerante Sommersorten wählen.' },
      { icon: 'timer', title: 'Kurze Erntezyklen', text: 'Kopfsalat ist nach 6–8 Wochen erntereif. Alle 2–3 Wochen nachsäen, damit es durchgehend Salat gibt.' },
      { icon: 'sun', title: 'Lichtkeimer', text: 'Samen nur andrücken, nicht mit Erde bedecken. Über 20 °C keimt Salat schlecht.' },
      { icon: 'flask-conical', title: 'Sparsam düngen', text: 'Schwachzehrer: zu viel Stickstoff führt zu Nitratanreicherung und weichem Gewebe.' },
    ],
    phases: [
      { id: 'seedling', name: 'Keimling', days: 10, light: { on: 14, off: 10 }, waterEvery: 1, temp: '15–18 °C', npk: 'Keine Düngung', tips: ['Lichtkeimer – Saat nicht abdecken.'] },
      { id: 'veg', name: 'Blattbildung', days: 25, light: { on: 14, off: 10 }, waterEvery: 2, temp: '12–20 °C', npk: 'Schwachzehrer · sparsam, leicht N-betont', tips: ['Auf 25–30 cm vereinzeln bzw. auspflanzen – nicht zu tief setzen.'] },
      { id: 'head', name: 'Kopfbildung', days: 14, light: { on: 13, off: 11, note: '> 14 h Licht fördert Schossen' }, waterEvery: 2, temp: '12–20 °C', npk: 'Keine weitere Düngung', tips: ['Gleichmäßig feucht halten, Köpfe bleiben dann zart.'], warnings: ['Schossgefahr bei > 25 °C – an Hitzetagen schattieren.'] },
      { id: 'harvest', name: 'Erntefenster', days: 10, harvest: true, light: { on: 13, off: 11 }, waterEvery: 2, temp: '12–20 °C', npk: '—', tips: ['Morgens ernten – dann ist der Salat am knackigsten.'], warnings: ['Erntefenster ist kurz: Streckt sich der Mittelstängel, sofort ernten.'] },
    ],
    tasks: [
      { id: 'thin', title: 'Vereinzeln / auspflanzen (25–30 cm Abstand)', once: true, phases: ['veg'], icon: 'shovel' },
      { id: 'slugs', title: 'Schneckenkontrolle', every: 3, phases: ['seedling', 'veg', 'head'], icon: 'search' },
      { id: 'bolt-check', title: 'Schosskontrolle: streckt sich der Mittelstängel?', every: 2, phases: ['head', 'harvest'], icon: 'triangle-alert', priority: 'high' },
      { id: 'resow', title: 'Folgesaat ausbringen (alle 2–3 Wochen)', once: true, phases: ['head'], icon: 'sprout' },
      { id: 'harvest', title: 'Ernten', every: 2, phases: ['harvest'], icon: 'shopping-basket' },
    ],
  },

  /* ------------------------------------------------------------------ */
  chili: {
    id: 'chili',
    name: 'Chili',
    plural: 'Chilis',
    emoji: '🌶️',
    feeder: 'Mittel- bis Starkzehrer',
    phTarget: '6.0–6.8',
    lightRange: [12, 18], minWm2: 250, frostTender: true,
    theme: { badge: 'bg-rose-100 text-rose-700', bar: 'bg-rose-600', soft: 'bg-rose-200', ring: 'ring-rose-600' },
    summary: 'Sehr lange Vorkultur, braucht viel Wärme und Licht. Mehrjährig – kann hell überwintert werden.',
    waterTitle: 'Chilis gießen (zwischendurch leicht antrocknen lassen)',
    rules: [
      { icon: 'thermometer', title: 'Wärme', text: 'Keimung bei 25–30 °C, je nach Sorte bis zu 4 Wochen (C. chinense besonders langsam). Aussaat ab Januar/Februar.' },
      { icon: 'droplets', title: 'Gießen', text: 'Lieber etwas trockener halten – Staunässe führt zu Wurzelfäule. Leichter Trockenstress erhöht die Schärfe.' },
      { icon: 'snowflake', title: 'Überwintern', text: 'Vor dem ersten Frost zurückschneiden und hell bei 10–15 °C überwintern – im zweiten Jahr deutlich früherer Ertrag.' },
    ],
    phases: [
      { id: 'seedling', name: 'Keimling', days: 21, light: { on: 16, off: 8, note: 'Vorzucht unter Lampe' }, waterEvery: 2, temp: '25–30 °C', npk: 'Keine Düngung', tips: ['Gleichmäßig warm halten – Heizmatte hilft.'] },
      { id: 'young', name: 'Jungpflanze', days: 42, light: { on: 16, off: 8 }, waterEvery: 3, temp: '20–25 °C', npk: 'Schwach dosiert · N-betont', tips: ['Nach dem ersten echten Blattpaar pikieren.'] },
      { id: 'veg', name: 'Wachstum', days: 35, light: { on: 14, off: 10, note: 'sonnigster Platz' }, waterEvery: 3, temp: '20–30 °C', npk: 'N-betont', tips: ['Erst nach den Eisheiligen und bei Nächten > 12 °C raus.'] },
      { id: 'flower', name: 'Blüte', days: 28, light: { on: 14, off: 10 }, waterEvery: 3, temp: '20–30 °C', npk: 'K-betont', tips: ['Indoor Blüten mit Pinsel bestäuben.'], warnings: ['Über 32 °C werden Blüten abgeworfen.'] },
      { id: 'fruit', name: 'Fruchtreife & Ernte', days: 84, harvest: true, light: { on: 14, off: 10 }, waterEvery: 3, temp: '20–30 °C', npk: 'K-betont', tips: ['Regelmäßig ernten – das regt neuen Fruchtansatz an.', 'Handschuhe tragen bei sehr scharfen Sorten.'] },
    ],
    tasks: [
      { id: 'prick', title: 'Pikieren in Einzeltöpfe', once: true, phases: ['young'], icon: 'shovel' },
      { id: 'plant-out', title: 'Auspflanzen / größeren Topf (Nächte > 12 °C)', once: true, phases: ['veg'], icon: 'shovel', priority: 'high' },
      { id: 'feed', title: 'Düngen', every: 10, phases: ['veg', 'flower', 'fruit'], icon: 'flask-conical' },
      { id: 'stake', title: 'Stütze prüfen & Triebe anbinden', every: 14, phases: ['veg', 'flower', 'fruit'], icon: 'fence' },
      { id: 'pollinate', title: 'Blüten bestäuben (Pinsel/Schütteln)', every: 3, phases: ['flower'], icon: 'flower' },
      { id: 'harvest', title: 'Reife Schoten ernten', every: 3, phases: ['fruit'], icon: 'shopping-basket' },
    ],
  },

  /* ------------------------------------------------------------------ */
  cress: {
    id: 'cress',
    name: 'Kresse',
    plural: 'Kresse',
    emoji: '🌱',
    feeder: 'Keine Düngung',
    phTarget: '6.0–7.0',
    lightRange: [8, 16], minWm2: 60, frostTender: false,
    theme: { badge: 'bg-teal-100 text-teal-700', bar: 'bg-teal-500', soft: 'bg-teal-200', ring: 'ring-teal-500' },
    summary: 'In 1–2 Wochen erntereif, wächst auf Watte oder Küchenpapier. Ideal für die Fensterbank.',
    waterTitle: 'Kresse befeuchten (sprühen, nie austrocknen lassen)',
    rules: [
      { icon: 'droplets', title: 'Feuchtigkeit', text: 'Substrat (Erde, Watte, Küchenpapier) dauerhaft feucht halten – Staunässe aber vermeiden, sonst droht Schimmel.' },
      { icon: 'search', title: 'Schimmel oder Wurzelhaare?', text: 'Weißer Flaum direkt an den Wurzeln sind meist harmlose Wurzelhaare. Graue, muffig riechende Beläge auf dem Substrat sind Schimmel.' },
      { icon: 'timer', title: 'Folgesaat', text: 'Alle 5–7 Tage neu aussäen – so gibt es durchgehend frische Kresse.' },
    ],
    phases: [
      { id: 'seedling', name: 'Keimung', days: 3, light: { on: 12, off: 12 }, waterEvery: 1, temp: '15–20 °C', npk: 'Keine Düngung', tips: ['Samen dicht aussäen, nicht abdecken.'] },
      { id: 'veg', name: 'Wachstum', days: 7, light: { on: 12, off: 12, note: 'hell, keine pralle Mittagssonne' }, waterEvery: 1, temp: '15–20 °C', npk: 'Keine Düngung', tips: ['Bei zu wenig Licht werden die Stiele lang und dünn.'] },
      { id: 'harvest', name: 'Ernte', days: 5, harvest: true, light: { on: 12, off: 12 }, waterEvery: 1, temp: '15–20 °C', npk: '—', tips: ['Mit der Schere knapp über dem Substrat schneiden, sobald die Keimblätter voll entfaltet sind.'] },
    ],
    tasks: [
      { id: 'mold', title: 'Auf Schimmel kontrollieren', every: 2, phases: ['seedling', 'veg', 'harvest'], icon: 'search' },
      { id: 'resow', title: 'Folgesaat ansetzen', once: true, phases: ['harvest'], icon: 'sprout' },
      { id: 'harvest', title: 'Kresse ernten', every: 1, phases: ['harvest'], icon: 'scissors' },
    ],
  },

  /* ------------------------------------------------------------------ */
  cabbage: {
    id: 'cabbage',
    name: 'Kohl',
    plural: 'Kohl',
    emoji: '🥦',
    feeder: 'Starkzehrer',
    phTarget: '6.5–7.5',
    lightRange: [12, 18], minWm2: 200, frostTender: false,
    theme: { badge: 'bg-violet-100 text-violet-700', bar: 'bg-violet-500', soft: 'bg-violet-200', ring: 'ring-violet-500' },
    summary: 'Kopfkohl (Weiß-/Rotkohl) als Starkzehrer mit langer Kulturzeit. Robust und kältetolerant, aber anfällig für Schädlinge.',
    waterTitle: 'Kohl gießen (durchdringend, am Boden)',
    rules: [
      { icon: 'flask-conical', title: 'Starkzehrer', text: 'Viel Kompost und Stickstoff (Hornspäne). Kohl mag kalkhaltigen Boden (pH 6.5–7.5).' },
      { icon: 'shield', title: 'Kulturschutznetz', text: 'Gegen Kohlweißling, Kohlfliege und Erdflöhe direkt nach dem Pflanzen ein engmaschiges Netz spannen.' },
      { icon: 'triangle-alert', title: 'Fruchtwechsel', text: 'Mindestens 4 Jahre keine Kreuzblütler auf derselben Fläche – sonst droht Kohlhernie.' },
    ],
    phases: [
      { id: 'seedling', name: 'Keimling', days: 10, light: { on: 14, off: 10 }, waterEvery: 2, temp: '15–20 °C', npk: 'Keine Düngung', tips: ['Kühl und hell vorziehen, sonst vergeilen die Sämlinge.'] },
      { id: 'young', name: 'Jungpflanze', days: 28, light: { on: 14, off: 10 }, waterEvery: 2, temp: '12–18 °C', npk: 'Schwach dosiert', tips: ['Tief pikieren – bis zu den Keimblättern.'] },
      { id: 'veg', name: 'Blattwachstum', days: 42, light: { on: 14, off: 10, note: 'volle Sonne' }, waterEvery: 2, temp: '12–22 °C', npk: 'N-betont', tips: ['Abstand 50–60 cm, fest andrücken.'] },
      { id: 'head', name: 'Kopfbildung', days: 35, light: { on: 14, off: 10 }, waterEvery: 2, temp: '12–20 °C', npk: 'Ausgewogen + Kalium', tips: ['Gleichmäßig gießen – Trockenheit und dann viel Wasser lässt Köpfe platzen.'] },
      { id: 'harvest', name: 'Erntefenster', days: 21, harvest: true, light: { on: 14, off: 10 }, waterEvery: 3, temp: '5–20 °C', npk: '—', tips: ['Ernten, wenn der Kopf fest und prall ist.'] },
    ],
    tasks: [
      { id: 'prick', title: 'Pikieren', once: true, phases: ['young'], icon: 'shovel' },
      { id: 'plant-out', title: 'Auspflanzen & Kulturschutznetz spannen', once: true, phases: ['veg'], icon: 'shield', priority: 'high' },
      { id: 'pests', title: 'Netz & Blattunterseiten auf Raupen/Eier prüfen', every: 3, phases: ['veg', 'head'], icon: 'bug' },
      { id: 'hill', title: 'Anhäufeln für mehr Standfestigkeit', once: true, phases: ['veg'], icon: 'shovel' },
      { id: 'feed', title: 'Düngen (Starkzehrer)', every: 14, phases: ['veg', 'head'], icon: 'flask-conical' },
      { id: 'harvest', title: 'Köpfe auf Festigkeit prüfen & ernten', every: 3, phases: ['harvest'], icon: 'shopping-basket' },
    ],
  },

  /* ------------------------------------------------------------------ */
  potato: {
    id: 'potato',
    name: 'Kartoffel',
    plural: 'Kartoffeln',
    emoji: '🥔',
    feeder: 'Starkzehrer',
    phTarget: '5.5–6.5',
    lightRange: [12, 18], minWm2: 200, frostTender: true,
    theme: { badge: 'bg-yellow-100 text-yellow-800', bar: 'bg-yellow-500', soft: 'bg-yellow-200', ring: 'ring-yellow-500' },
    summary: 'Startdatum = Beginn des Vorkeimens. Aus Pflanzkartoffeln, Ernte nach 3–5 Monaten. Leicht saurer Boden beugt Schorf vor.',
    waterTitle: 'Kartoffeln gießen (morgens, nicht über das Kraut)',
    rules: [
      { icon: 'sun', title: 'Vorkeimen', text: 'Pflanzkartoffeln 3–4 Wochen hell und kühl (10–15 °C) vorkeimen – kurze, kräftige Triebe, früherer Ertrag.' },
      { icon: 'shovel', title: 'Anhäufeln', text: 'Ab 15–20 cm Krauthöhe regelmäßig Erde anhäufeln. Licht macht Knollen grün und giftig (Solanin).' },
      { icon: 'bug', title: 'Kartoffelkäfer & Krautfäule', text: 'Käfer und gelbe Eigelege auf Blattunterseiten absammeln. Bei braunen Blattflecken befallenes Kraut sofort entfernen.' },
    ],
    phases: [
      { id: 'sprout', name: 'Vorkeimen', days: 21, light: { on: 12, off: 12, note: 'hell, nicht sonnig' }, waterEvery: null, temp: '10–15 °C', npk: 'Keine Düngung', tips: ['Knollen mit den Augen nach oben in Eierkartons stellen.'] },
      { id: 'emerge', name: 'Auflaufen', days: 14, light: { on: 14, off: 10 }, waterEvery: 4, temp: 'Boden > 8 °C', npk: 'Grunddüngung (Kompost)', tips: ['10 cm tief legen, Abstand 35 cm, Reihen 65 cm.'], warnings: ['Austrieb ist frostempfindlich – bei Spätfrost mit Vlies abdecken.'] },
      { id: 'veg', name: 'Krautwachstum', days: 35, light: { on: 14, off: 10, note: 'volle Sonne' }, waterEvery: 3, temp: '15–22 °C', npk: 'N-betont, dann Kalium', tips: ['Regelmäßig anhäufeln.'] },
      { id: 'flower', name: 'Blüte & Knollenbildung', days: 28, light: { on: 14, off: 10 }, waterEvery: 2, temp: '15–22 °C', npk: 'K-betont', tips: ['Jetzt ist Wasser am wichtigsten – Trockenheit kostet Ertrag.'] },
      { id: 'ripen', name: 'Abreife', days: 21, light: { on: 14, off: 10 }, waterEvery: 7, temp: '15–22 °C', npk: 'Keine Düngung', tips: ['Kraut wird gelb – Gießen stark reduzieren.'] },
      { id: 'harvest', name: 'Ernte', days: 14, harvest: true, light: { on: 14, off: 10 }, waterEvery: null, temp: '—', npk: '—', tips: ['2 Wochen nach Absterben des Krauts ernten – dann ist die Schale fest und lagerfähig.', 'Dunkel, kühl (4–8 °C) und luftig lagern.'] },
    ],
    tasks: [
      { id: 'plant', title: 'Pflanzkartoffeln legen (10 cm tief, 35 cm Abstand)', once: true, phases: ['emerge'], icon: 'shovel', priority: 'high' },
      { id: 'hill', title: 'Anhäufeln', every: 14, phases: ['veg', 'flower'], icon: 'shovel' },
      { id: 'beetles', title: 'Kartoffelkäfer & Eigelege absammeln', every: 3, phases: ['veg', 'flower'], icon: 'bug' },
      { id: 'blight', title: 'Kraut auf Krautfäule prüfen', every: 7, phases: ['veg', 'flower', 'ripen'], icon: 'search' },
      { id: 'feed', title: 'Düngen', every: 21, phases: ['veg'], icon: 'flask-conical' },
      { id: 'harvest', title: 'Kartoffeln ausgraben', once: true, phases: ['harvest'], icon: 'shopping-basket' },
    ],
  },

  /* ------------------------------------------------------------------ */
  cucumber: {
    id: 'cucumber',
    name: 'Gurke',
    plural: 'Gurken',
    emoji: '🥒',
    feeder: 'Starkzehrer',
    phTarget: '6.0–7.0',
    lightRange: [12, 16], minWm2: 250, frostTender: true,
    theme: { badge: 'bg-green-100 text-green-700', bar: 'bg-green-600', soft: 'bg-green-200', ring: 'ring-green-600' },
    summary: 'Wärme- und feuchtigkeitsliebender Starkzehrer. Schlangengurken bevorzugt im Gewächshaus, Einlegegurken auch im Freiland.',
    waterTitle: 'Gurken gießen (nur lauwarmes Wasser)',
    rules: [
      { icon: 'thermometer', title: 'Wärme', text: 'Unter 12 °C stockt das Wachstum. Kaltes Gießwasser schockt die Wurzeln – abgestandenes, lauwarmes Wasser nutzen.' },
      { icon: 'fence', title: 'Rankhilfe', text: 'An Schnur oder Gitter hochleiten – das spart Platz und hält Früchte sauber.' },
      { icon: 'scissors', title: 'Seitentriebe', text: 'Bei Schlangengurken Seitentriebe nach dem ersten Fruchtansatz einkürzen und den Stamm bis 60 cm Höhe fruchtfrei halten.' },
    ],
    phases: [
      { id: 'seedling', name: 'Keimling', days: 7, light: { on: 14, off: 10 }, waterEvery: 2, temp: '22–25 °C', npk: 'Keine Düngung', tips: ['Einzeln in Töpfe säen – Gurken mögen kein Pikieren.'] },
      { id: 'young', name: 'Jungpflanze', days: 21, light: { on: 14, off: 10 }, waterEvery: 2, temp: '20–24 °C', npk: 'Schwach dosiert', tips: ['Ab Mitte Mai abhärten.'] },
      { id: 'veg', name: 'Wachstum', days: 21, light: { on: 14, off: 10, note: 'warm & sonnig' }, waterEvery: 1, temp: '20–28 °C', npk: 'N-betont', tips: ['Mulchen hält den Boden gleichmäßig feucht.'] },
      { id: 'flower', name: 'Blüte', days: 14, light: { on: 14, off: 10 }, waterEvery: 1, temp: '20–28 °C', npk: 'Ausgewogen', tips: ['Moderne Sorten sind oft parthenokarp – keine Bestäubung nötig.'] },
      { id: 'fruit', name: 'Fruchtbildung & Ernte', days: 56, harvest: true, light: { on: 14, off: 10 }, waterEvery: 1, temp: '20–28 °C', npk: 'K-betont', tips: ['Jung ernten – überreife Früchte bremsen den Neuansatz.'], warnings: ['Bitterstoffe entstehen bei Trockenstress und Kälte.'] },
    ],
    tasks: [
      { id: 'plant-out', title: 'Auspflanzen & Rankhilfe setzen', once: true, phases: ['veg'], icon: 'fence', priority: 'high' },
      { id: 'tie', title: 'Haupttrieb an Rankhilfe leiten', every: 5, phases: ['veg', 'flower', 'fruit'], icon: 'fence' },
      { id: 'sideshoots', title: 'Seitentriebe einkürzen', every: 7, phases: ['flower', 'fruit'], icon: 'scissors' },
      { id: 'feed', title: 'Düngen (Starkzehrer)', every: 7, phases: ['veg', 'flower', 'fruit'], icon: 'flask-conical' },
      { id: 'mildew', title: 'Blätter auf Mehltau prüfen', every: 5, phases: ['flower', 'fruit'], icon: 'search' },
      { id: 'harvest', title: 'Gurken ernten', every: 2, phases: ['fruit'], icon: 'shopping-basket' },
    ],
  },

  /* ------------------------------------------------------------------ */
  carrot: {
    id: 'carrot',
    name: 'Möhre',
    plural: 'Möhren',
    emoji: '🥕',
    feeder: 'Mittelzehrer',
    phTarget: '6.0–7.0',
    lightRange: [10, 18], minWm2: 200, frostTender: false,
    theme: { badge: 'bg-amber-100 text-amber-800', bar: 'bg-amber-500', soft: 'bg-amber-200', ring: 'ring-amber-500' },
    summary: 'Direktsaat ins Beet. Lockerer, steinfreier Boden ohne frischen Mist ergibt gerade, glatte Rüben.',
    waterTitle: 'Möhren gießen',
    rules: [
      { icon: 'timer', title: 'Langsame Keimung', text: 'Möhren keimen in 2–4 Wochen. Saatreihe in dieser Zeit nie austrocknen lassen; Radieschen als Markiersaat beimischen.' },
      { icon: 'shield', title: 'Möhrenfliege', text: 'Kulturschutznetz oder Mischkultur mit Zwiebeln/Lauch. Beim Vereinzeln wenig Laub verletzen – der Geruch lockt die Fliege an.' },
      { icon: 'flask-conical', title: 'Kein frischer Mist', text: 'Zu viel Stickstoff macht beinige, rissige Rüben. Nur reifen Kompost verwenden.' },
    ],
    phases: [
      { id: 'seedling', name: 'Keimung', days: 21, light: { on: 14, off: 10 }, waterEvery: 1, temp: '8–20 °C', npk: 'Keine Düngung', tips: ['1–2 cm tief säen, Reihenabstand 25 cm.'] },
      { id: 'veg', name: 'Laubwachstum', days: 35, light: { on: 14, off: 10 }, waterEvery: 3, temp: '15–20 °C', npk: 'Schwach · K-betont', tips: ['Auf 3–5 cm Abstand vereinzeln.'] },
      { id: 'root', name: 'Rübenbildung', days: 35, light: { on: 14, off: 10 }, waterEvery: 4, temp: '15–20 °C', npk: 'Keine weitere Düngung', tips: ['Gleichmäßig gießen – Wechsel aus Trockenheit und Nässe lässt Rüben platzen.'] },
      { id: 'harvest', name: 'Erntefenster', days: 21, harvest: true, light: { on: 14, off: 10 }, waterEvery: 5, temp: '5–20 °C', npk: '—', tips: ['Laub abdrehen, Möhren kühl und feucht in Sand lagern.'] },
    ],
    tasks: [
      { id: 'weed', title: 'Saatreihe von Unkraut befreien', every: 7, phases: ['seedling', 'veg'], icon: 'sprout' },
      { id: 'thin', title: 'Vereinzeln (3–5 cm Abstand)', once: true, phases: ['veg'], icon: 'scissors' },
      { id: 'fly', title: 'Netz gegen Möhrenfliege kontrollieren', every: 7, phases: ['veg', 'root'], icon: 'shield' },
      { id: 'harvest', title: 'Möhren ernten', every: 3, phases: ['harvest'], icon: 'shopping-basket' },
    ],
  },

  /* ------------------------------------------------------------------ */
  strawberry: {
    id: 'strawberry',
    name: 'Erdbeere',
    plural: 'Erdbeeren',
    emoji: '🍓',
    feeder: 'Mittelzehrer',
    phTarget: '5.5–6.5',
    lightRange: [10, 16], minWm2: 200, frostTender: false,
    theme: { badge: 'bg-pink-100 text-pink-700', bar: 'bg-pink-500', soft: 'bg-pink-200', ring: 'ring-pink-500' },
    summary: 'Startdatum = Pflanzdatum der Jungpflanze. Mehrjährig, nach 3 Jahren erneuern. Leicht saurer, humoser Boden.',
    waterTitle: 'Erdbeeren gießen (morgens, nicht über die Früchte)',
    rules: [
      { icon: 'wheat', title: 'Stroh unterlegen', text: 'Zur Blüte Stroh unter die Pflanzen legen – Früchte bleiben sauber und Graufäule wird seltener.' },
      { icon: 'scissors', title: 'Ausläufer', text: 'Ausläufer regelmäßig entfernen, damit die Kraft in die Früchte geht – oder gezielt zur Vermehrung bewurzeln lassen.' },
      { icon: 'flask-conical', title: 'Nach der Ernte', text: 'Altes Laub zurückschneiden und mit Beerendünger/Kompost versorgen – jetzt werden die Blüten fürs nächste Jahr angelegt.' },
    ],
    phases: [
      { id: 'root', name: 'Einwurzeln', days: 21, light: { on: 14, off: 10 }, waterEvery: 2, temp: '12–20 °C', npk: 'Keine Düngung', tips: ['Herz der Pflanze nicht mit Erde bedecken.'] },
      { id: 'flower', name: 'Blüte', days: 28, light: { on: 14, off: 10 }, waterEvery: 2, temp: '12–22 °C', npk: 'Schwach · K-betont', tips: ['Bei Spätfrost Blüten mit Vlies schützen.'] },
      { id: 'fruit', name: 'Fruchtreife & Ernte', days: 35, harvest: true, light: { on: 14, off: 10 }, waterEvery: 1, temp: '15–25 °C', npk: 'Keine Düngung', tips: ['Früchte mit Kelch ernten, wenn sie rundum rot sind.'], warnings: ['Graufäule: befallene Früchte sofort entfernen.'] },
      { id: 'runner', name: 'Ausläuferbildung', days: 42, light: { on: 14, off: 10 }, waterEvery: 3, temp: '15–25 °C', npk: 'Beerendünger nach der Ernte', tips: ['Kräftigste Ausläufer zur Vermehrung in Töpfe setzen.'] },
    ],
    tasks: [
      { id: 'straw', title: 'Stroh unterlegen', once: true, phases: ['flower'], icon: 'wheat' },
      { id: 'mold', title: 'Früchte auf Graufäule prüfen', every: 3, phases: ['fruit'], icon: 'search' },
      { id: 'harvest', title: 'Reife Erdbeeren ernten', every: 2, phases: ['fruit'], icon: 'shopping-basket' },
      { id: 'runners', title: 'Ausläufer entfernen', every: 7, phases: ['fruit', 'runner'], icon: 'scissors' },
      { id: 'after-harvest', title: 'Laub zurückschneiden & düngen', once: true, phases: ['runner'], icon: 'flask-conical', priority: 'high' },
    ],
  },

  /* ------------------------------------------------------------------ */
  cannabis: {
    id: 'cannabis',
    name: 'Cannabis',
    plural: 'Cannabis',
    emoji: '🌿',
    feeder: 'Mittel- bis Starkzehrer',
    minWm2: 300, frostTender: true,
    theme: { badge: 'bg-emerald-100 text-emerald-700', bar: 'bg-emerald-600', soft: 'bg-emerald-200', ring: 'ring-emerald-600' },
    summary: 'Rechtslage beachten (DE: max. 3 Pflanzen pro Erwachsenem, KCanG).',
    waterTitle: 'Gießen + pH messen (Ziel 6.0–6.5)',
    rules: [
      { icon: 'beaker', title: 'pH-Wert', text: 'Gießwasser bei Erde auf pH 6.0–6.5 einstellen (Hydro/Coco: 5.5–6.2). Falscher pH blockiert die Nährstoffaufnahme (Lockout).' },
      { icon: 'flask-conical', title: 'N-P-K-Phasen', text: 'Wachstum N-betont (ca. 3-1-2), Blütebeginn Übergang (ca. 1-3-2), späte Blüte P/K-betont (ca. 0-3-3), am Ende nur Wasser (Spülen).' },
      { icon: 'droplets', title: 'Gießen', text: 'Erst gießen, wenn der Topf deutlich leichter ist. Überwässern ist der häufigste Anfängerfehler.' },
    ],
    defaultVariant: 'photo',
    variants: {
      photo: {
        label: 'Photoperiodisch',
        photoperiod: true,
        summary: 'Die Blüte wird durch Umstellung auf 12/12 ausgelöst. Strikte Lichtzyklen, pH 6.0–6.5 (Erde).',
        rules: [
          { icon: 'sun', title: 'Lichtzyklus', text: 'Wachstum 18/6 (18 h Licht, 6 h Dunkel). Blüte 12/12 – die Dunkelphase muss absolut lichtdicht sein, sonst drohen Zwitter.' },
        ],
        phases: [
          { id: 'seedling', name: 'Keimling', days: 10, lightRange: [16, 20], light: { on: 18, off: 6 }, waterEvery: 2, ph: '6.0–6.5', ec: '0.4–0.8', temp: '22–26 °C · 65–70 % RLF', npk: 'Keine Düngung (vorgedüngte Erde)', tips: ['Nur rund um den Sämling sprühen/gießen.', 'Lampe nicht zu nah – Sämlinge verbrennen schnell.'] },
          { id: 'veg', name: 'Wachstum', days: 35, lightRange: [16, 20], light: { on: 18, off: 6 }, waterEvery: 3, ph: '6.0–6.5', ec: '1.0–1.6', temp: '22–28 °C · 50–60 % RLF', npk: 'N-betont · ca. 3-1-2', tips: ['Training (LST/Topping) jetzt – nicht mehr nach Blütebeginn.', 'Auf 12/12 umstellen, wenn die Pflanze ca. die Hälfte der Zielhöhe erreicht hat (Stretch verdoppelt die Höhe).'] },
          { id: 'flower-early', name: 'Frühe Blüte', days: 21, lightRange: [11.5, 12.5], light: { on: 12, off: 12 }, trigger: 'flipDate', triggerTask: 'Lichtzyklus auf 12/12 umstellen (Blüte einleiten)', waterEvery: 3, ph: '6.0–6.5', ec: '1.4–1.8', temp: '20–26 °C · 45–50 % RLF', npk: 'Übergang · ca. 1-3-2', tips: ['Stretch-Phase: Pflanze kann sich in der Höhe verdoppeln.', 'Geschlecht prüfen – männliche Pflanzen sofort entfernen.'], warnings: ['Dunkelphase lichtdicht halten – Lichtlecks erzeugen Zwitter.'] },
          { id: 'flower-late', name: 'Späte Blüte', days: 35, lightRange: [11.5, 12.5], light: { on: 12, off: 12 }, waterEvery: 3, ph: '6.0–6.5', ec: '1.6–2.0', temp: '18–26 °C · 40–45 % RLF', npk: 'P/K-betont · ca. 0-3-3', tips: ['Trichome mit Lupe prüfen: milchig = Höhepunkt, bernstein = sedierender.'], warnings: ['Luftfeuchte niedrig halten – Schimmelgefahr in dichten Blüten.'] },
          { id: 'flush', name: 'Spülen & Ernte', days: 10, lightRange: [11.5, 12.5], harvest: true, light: { on: 12, off: 12 }, waterEvery: 3, ph: '6.0–6.5', ec: '0.0–0.4', temp: '18–24 °C · 40 % RLF', npk: 'Nur Wasser · 0-0-0', tips: ['Ernten, wenn ca. 70–90 % der Trichome milchig sind.'] },
          { id: 'dry', name: 'Trocknen & Curing', days: 14, light: { on: 0, off: 24, note: 'dunkel trocknen' }, waterEvery: null, temp: '18–20 °C · 55–60 % RLF', npk: '—', tips: ['Trocken, wenn kleine Zweige knacken statt biegen.', 'Danach im Glas curen und anfangs täglich lüften.'] },
        ],
        tasks: [
          { id: 'light-check', title: 'Lichtzyklus prüfen ({light})', every: 1, phases: ['seedling', 'veg', 'flower-early', 'flower-late', 'flush'], icon: 'sun', priority: 'high' },
          { id: 'feed', title: 'Düngen nach N-P-K-Phase', every: 7, phases: ['veg', 'flower-early', 'flower-late'], icon: 'flask-conical' },
          { id: 'top', title: 'Toppen: Haupttrieb über dem 5. Nodium kappen', once: true, phases: ['veg'], icon: 'scissors', training: 'topping' },
          { id: 'lst', title: 'LST: Triebe nachbinden', every: 4, phases: ['veg'], icon: 'git-branch', training: 'lst' },
          { id: 'mainline-top', title: 'Mainlining: über dem 3. Nodium toppen, darunter alles entfernen', once: true, phases: ['veg'], icon: 'scissors', training: 'mainlining' },
          { id: 'mainline-train', title: 'Mainlining: Haupttriebe nachbinden, nach 3–4 Nodien erneut toppen', every: 7, phases: ['veg'], icon: 'git-fork', training: 'mainlining' },
          { id: 'sex', title: 'Geschlecht prüfen (Vorblüten)', once: true, phases: ['flower-early'], icon: 'search', priority: 'high' },
          { id: 'light-leaks', title: 'Dunkelphase auf Lichtlecks prüfen', every: 7, phases: ['flower-early', 'flower-late', 'flush'], icon: 'moon' },
          { id: 'climate', title: 'Temperatur & Luftfeuchte kontrollieren', every: 2, phases: ['seedling', 'veg', 'flower-early', 'flower-late', 'flush'], icon: 'thermometer' },
          { id: 'trichomes', title: 'Trichome mit Lupe prüfen', every: 3, phases: ['flower-late', 'flush'], icon: 'search' },
          { id: 'dry-check', title: 'Trocknungsraum prüfen (55–60 % RLF)', every: 1, phases: ['dry'], icon: 'thermometer' },
        ],
      },

      auto: {
        label: 'Autoflower',
        lightRange: [16, 24],
        lightNote: 'mehr als 20 h bringt kaum Mehrertrag',
        summary: 'Blüht nach ca. 3–4 Wochen automatisch – unabhängig vom Licht. Fester Zeitplan von ca. 10–11 Wochen bis zur Ernte, keine Umstellung auf 12/12.',
        rules: [
          { icon: 'sun', title: 'Lichtzyklus', text: 'Von der Keimung bis zur Ernte durchgehend 20/4 (oder 18/6). Keine Umstellung nötig – mehr Licht bringt bei Autos direkt mehr Ertrag.' },
          { icon: 'scissors', title: 'Wenig Stress', text: 'Die Wachstumsphase ist kurz und lässt sich nicht verlängern: nicht toppen, nicht umtopfen – direkt in den Endtopf säen und nur sanftes LST anwenden.' },
          { icon: 'flask-conical', title: 'Leichter düngen', text: 'Autos sind kleiner und brauchen weniger Nährstoffe – etwa halbe bis dreiviertel Dosis des Herstellerschemas.' },
        ],
        phases: [
          { id: 'seedling', name: 'Keimling', days: 10, light: { on: 20, off: 4, note: 'oder 18/6' }, waterEvery: 2, ph: '6.0–6.5', ec: '0.4–0.8', temp: '22–26 °C · 65–70 % RLF', npk: 'Keine Düngung (vorgedüngte Erde)', tips: ['Direkt in den Endtopf säen – Umtopfen kostet Autos wertvolle Tage.'] },
          { id: 'veg', name: 'Wachstum', days: 18, light: { on: 20, off: 4 }, waterEvery: 3, ph: '6.0–6.5', ec: '0.8–1.3', temp: '22–28 °C · 50–60 % RLF', npk: 'N-betont · ca. 3-1-2 (halbe Dosis)', tips: ['Sanftes LST: Haupttrieb vorsichtig herunterbinden, nicht toppen.'] },
          { id: 'flower-early', name: 'Vorblüte & Stretch', days: 21, light: { on: 20, off: 4 }, waterEvery: 3, ph: '6.0–6.5', ec: '1.2–1.6', temp: '20–26 °C · 45–50 % RLF', npk: 'Übergang · ca. 1-3-2', tips: ['Blüte setzt automatisch ein – Lichtzyklus beibehalten.', 'Kein Training mehr ab sichtbaren Blütenansätzen.'] },
          { id: 'flower-late', name: 'Späte Blüte', days: 28, light: { on: 20, off: 4 }, waterEvery: 3, ph: '6.0–6.5', ec: '1.4–1.8', temp: '18–26 °C · 40–45 % RLF', npk: 'P/K-betont · ca. 0-3-3', tips: ['Trichome mit Lupe prüfen: milchig = Höhepunkt, bernstein = sedierender.'], warnings: ['Luftfeuchte niedrig halten – Schimmelgefahr in dichten Blüten.'] },
          { id: 'flush', name: 'Spülen & Ernte', days: 7, harvest: true, light: { on: 20, off: 4 }, waterEvery: 3, ph: '6.0–6.5', ec: '0.0–0.4', temp: '18–24 °C · 40 % RLF', npk: 'Nur Wasser · 0-0-0', tips: ['Ernten, wenn ca. 70–90 % der Trichome milchig sind.'] },
          { id: 'dry', name: 'Trocknen & Curing', days: 14, light: { on: 0, off: 24, note: 'dunkel trocknen' }, waterEvery: null, temp: '18–20 °C · 55–60 % RLF', npk: '—', tips: ['Trocken, wenn kleine Zweige knacken statt biegen.', 'Danach im Glas curen und anfangs täglich lüften.'] },
        ],
        tasks: [
          { id: 'light-check', title: 'Lichtzyklus prüfen ({light})', every: 1, phases: ['seedling', 'veg', 'flower-early', 'flower-late', 'flush'], icon: 'sun' },
          { id: 'feed', title: 'Düngen (reduzierte Dosis)', every: 7, phases: ['veg', 'flower-early', 'flower-late'], icon: 'flask-conical' },
          { id: 'lst', title: 'Sanftes LST: Triebe nachbinden', every: 4, phases: ['veg'], icon: 'git-branch', training: 'lst' },
          { id: 'climate', title: 'Temperatur & Luftfeuchte kontrollieren', every: 2, phases: ['seedling', 'veg', 'flower-early', 'flower-late', 'flush'], icon: 'thermometer' },
          { id: 'trichomes', title: 'Trichome mit Lupe prüfen', every: 3, phases: ['flower-late', 'flush'], icon: 'search' },
          { id: 'dry-check', title: 'Trocknungsraum prüfen (55–60 % RLF)', every: 1, phases: ['dry'], icon: 'thermometer' },
        ],
      },
    },
  },
};

/**
 * Liefert das wirksame Regelwerk einer Pflanze: Art + gewählte Variante
 * (z. B. Cannabis photoperiodisch/Autoflower) zusammengeführt.
 */
export function profileOf(plant) {
  const type = PLANT_TYPES[plant.type];
  if (!type.variants) {
    const veg = plant.strainId ? getStrain(plant.strainId) : null;
    const strain = veg && veg.plant === type.id ? veg : null;
    return { ...type, variantId: null, displayName: type.name, strain, phases: strain ? applyVegStrain(type.phases, strain) : type.phases };
  }
  // Eine gewählte Sorte legt die Variante fest (z. B. Auto-Sorte → Autoflower)
  const strain = plant.strainId ? getStrain(plant.strainId) : null;
  const variantId = strain && type.variants[strain.type] ? strain.type
    : type.variants[plant.variant] ? plant.variant : type.defaultVariant;
  const variant = type.variants[variantId];
  return {
    ...type,
    ...variant,
    variantId,
    strain,
    phases: strain ? applyStrain(variant.phases, strain, variantId) : variant.phases,
    displayName: `${type.name} · ${variant.label}`,
    summary: `${variant.summary} ${type.summary}`,
    rules: [...variant.rules, ...type.rules],
  };
}

/** Alle Profile einer Art (je Variante eines) – z. B. für das Regelwerk. */
export const profilesOfType = (typeId) => {
  const type = PLANT_TYPES[typeId];
  return type.variants
    ? Object.keys(type.variants).map((variant) => profileOf({ type: typeId, variant }))
    : [profileOf({ type: typeId })];
};

/** Parst Bereichsangaben wie '6.0–6.5' → [6.0, 6.5]. */
export function parseRange(text) {
  const m = /([\d.,]+)\s*[–-]\s*([\d.,]+)/.exec(text ?? '');
  return m ? [parseFloat(m[1].replace(',', '.')), parseFloat(m[2].replace(',', '.'))] : null;
}

/* ================================================================== */
/* Sorten-Datenbank (data/strains.json + eigene Importe)               */
/* ================================================================== */
const STRAINS = new Map();

/** Phase → Gruppe in den Sortendaten (ec/water). */
const STRAIN_GROUP = { seedling: 'seedling', veg: 'veg', 'flower-early': 'flower', 'flower-late': 'flower', flush: 'flush' };
const fmtRange = (r) => `${r[0].toFixed(1)}–${r[1].toFixed(1)}`;
const avg = (r) => (Array.isArray(r) ? (r[0] + r[1]) / 2 : r);

/** Überträgt Sortenwerte (Blütedauer, pH, EC, Gießintervall) auf den Phasenplan. */
function applyStrain(phases, strain, variantId) {
  let out = phases.map((p) => {
    const group = STRAIN_GROUP[p.id];
    const q = { ...p };
    if (group && p.ph && strain.ph?.soil) q.ph = fmtRange(strain.ph.soil);
    if (group && strain.ec?.[group]) q.ec = fmtRange(strain.ec[group]);
    if (group && p.waterEvery && strain.water?.[group]) q.waterEvery = strain.water[group];
    return q;
  });
  if (variantId === 'photo' && strain.flowerWeeks) {
    // Blütedauer laut Sorte = frühe + späte Blüte + Spülen
    const flowerDays = Math.round(avg(strain.flowerWeeks) * 7);
    const fixed = out.filter((p) => p.id === 'flower-early' || p.id === 'flush').reduce((n, p) => n + p.days, 0);
    out = out.map((p) => (p.id === 'flower-late' ? { ...p, days: Math.max(14, flowerDays - fixed) } : p));
  }
  if (variantId === 'auto' && strain.seedToHarvestDays) {
    // Gesamtdauer bis zur Ernte proportional auf die Phasen verteilen
    const growing = out.filter((p) => p.id !== 'dry');
    const factor = avg(strain.seedToHarvestDays) / growing.reduce((n, p) => n + p.days, 0);
    out = out.map((p) => (p.id === 'dry' ? p : { ...p, days: Math.max(3, Math.round(p.days * factor)) }));
  }
  return out;
}

/** Gemüse-Sorte: Zeit bis zur ersten Ernte (daysToHarvest) auf die Phasen vor der Erntephase verteilen. */
function applyVegStrain(phases, strain) {
  const hi = phases.findIndex((p) => p.harvest);
  if (hi < 1 || !strain.daysToHarvest) return phases;
  const before = phases.slice(0, hi).reduce((n, p) => n + p.days, 0);
  const factor = avg(strain.daysToHarvest) / before;
  if (factor < 0.4 || factor > 2.5) return phases; // unplausibel (z. B. mehrjährige Kulturen) – Standardphasen behalten
  return phases.map((p, i) => (i < hi ? { ...p, days: Math.max(2, Math.round(p.days * factor)) } : p));
}

const isRange = (r, min, max) => Array.isArray(r) && r.length === 2 && r.every((n) => typeof n === 'number' && n >= min && n <= max) && r[0] <= r[1];
const SAFE_IMAGE = /^(https:\/\/[^\s"'<>]+|(\.\/)?[\w\-./]+\.(png|jpe?g|webp|svg|gif)|data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+)$/i;
const SAFE_SOURCE = /^[a-z0-9][a-z0-9.-]{1,80}\.[a-z]{2,}$/i;

/** Standardwerte je Düngebedarf – greifen, wenn eine Sorte keine eigenen Werte angibt. */
export const FEEDING_DEFAULTS = {
  light: { ec: { seedling: [0.4, 0.6], veg: [0.8, 1.2], flower: [1.0, 1.4], flush: [0.0, 0.4] }, water: { seedling: 2, veg: 3, flower: 3, flush: 3 } },
  medium: { ec: { seedling: [0.4, 0.8], veg: [1.0, 1.5], flower: [1.4, 1.8], flush: [0.0, 0.4] }, water: { seedling: 2, veg: 3, flower: 3, flush: 3 } },
  heavy: { ec: { seedling: [0.6, 0.9], veg: [1.2, 1.7], flower: [1.6, 2.1], flush: [0.0, 0.4] }, water: { seedling: 2, veg: 2, flower: 2, flush: 3 } },
};
const DEFAULT_PH = { soil: [6.0, 6.5], hydro: [5.6, 6.0] };

export const STRAIN_CATEGORIES = { indica: 'Indica', sativa: 'Sativa', hybrid: 'Hybrid' };
const LEVELS = { difficulty: ['leicht', 'mittel', 'fortgeschritten'], moldResistance: ['niedrig', 'mittel', 'hoch'], smell: ['gering', 'mittel', 'stark'] };

/** Prüft einen Sorten-Datensatz und gibt eine bereinigte, mit Standardwerten ergänzte Kopie zurück (wirft bei Fehlern). */
export function normalizeStrain(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Eintrag ist kein Objekt');
  const id = String(raw.id ?? '').trim();
  const name = String(raw.name ?? '').trim();
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(id)) throw new Error(`Ungültige id "${id}" (nur a–z, 0–9, -)`);
  if (!name) throw new Error(`Sorte "${id}": name fehlt`);
  const plant = raw.plant == null || raw.plant === '' ? 'cannabis' : String(raw.plant);
  if (!PLANT_TYPES[plant]) throw new Error(`Sorte "${id}": unbekannte Pflanzenart "${plant}"`);
  // Gemüse-Sorten haben keine Photo/Auto-Unterscheidung (intern immer "photo")
  if (plant === 'cannabis' && !['photo', 'auto'].includes(raw.type)) throw new Error(`Sorte "${id}": type muss "photo" oder "auto" sein`);
  const s = { id, name: name.slice(0, 80), plant, type: plant === 'cannabis' ? raw.type : 'photo' };

  for (const key of ['breeder', 'lineage', 'genetics', 'height', 'heightOutdoor', 'outdoorHarvest', 'climate', 'notes', 'growth', 'fruit', 'taste', 'use', 'photoGroup']) {
    if (raw[key]) s[key] = String(raw[key]).slice(0, 300);
  }
  if (STRAIN_CATEGORIES[raw.category]) s.category = raw.category;
  for (const [key, allowed] of Object.entries(LEVELS)) if (allowed.includes(raw[key])) s[key] = raw[key];
  s.feeding = ['light', 'medium', 'heavy'].includes(raw.feeding) ? raw.feeding : (plant === 'cannabis' && raw.type === 'auto' ? 'light' : 'medium');

  if (isRange(raw.flowerWeeks, 4, 20)) s.flowerWeeks = raw.flowerWeeks;
  if (isRange(raw.seedToHarvestDays, 40, 160)) s.seedToHarvestDays = raw.seedToHarvestDays;
  if (plant !== 'cannabis') {
    if (isRange(raw.daysToHarvest, 3, 400)) s.daysToHarvest = raw.daysToHarvest;
    if (isRange(raw.scoville, 0, 3000000)) s.scoville = raw.scoville;
    if (isRange(raw.yieldPerPlant, 0, 50000)) s.yieldPerPlant = raw.yieldPerPlant;
  }
  if (isRange(raw.thc, 0, 40)) s.thc = raw.thc;
  if (isRange(raw.cbd, 0, 30)) s.cbd = raw.cbd;
  if (isRange(raw.yieldIndoor, 0, 2000)) s.yieldIndoor = raw.yieldIndoor;
  if (isRange(raw.yieldOutdoor, 0, 5000)) s.yieldOutdoor = raw.yieldOutdoor;
  if (Array.isArray(raw.aroma)) s.aroma = raw.aroma.filter((a) => typeof a === 'string' && a.trim()).slice(0, 6).map((a) => a.trim().slice(0, 24));

  // Pflegewerte: explizite Angaben, sonst Standard je Düngebedarf
  const def = FEEDING_DEFAULTS[s.feeding];
  s.ph = {};
  for (const k of ['soil', 'hydro']) s.ph[k] = isRange(raw.ph?.[k], 4, 8) ? raw.ph[k] : DEFAULT_PH[k];
  s.ec = {};
  for (const k of ['seedling', 'veg', 'flower', 'flush']) s.ec[k] = isRange(raw.ec?.[k], 0, 5) ? raw.ec[k] : def.ec[k];
  s.water = {};
  for (const k of ['seedling', 'veg', 'flower', 'flush']) {
    const n = raw.water?.[k];
    s.water[k] = Number.isInteger(n) && n >= 1 && n <= 14 ? n : def.water[k];
  }
  if (raw.water?.note) s.water.note = String(raw.water.note).slice(0, 300);

  if (typeof raw.image === 'string' && SAFE_IMAGE.test(raw.image.trim())) s.image = raw.image.trim();
  const credit = raw.imageCredit;
  if (s.image && credit && typeof credit === 'object') {
    s.imageCredit = {
      author: String(credit.author ?? 'unbekannt').slice(0, 120),
      license: String(credit.license ?? '').slice(0, 60),
      ...(/^https:\/\/[^\s"'<>]+$/.test(credit.url ?? '') ? { url: credit.url } : {}),
    };
  }
  if (typeof raw.source === 'string' && SAFE_SOURCE.test(raw.source.trim())) s.source = raw.source.trim().toLowerCase();
  return s;
}

/**
 * Felder einer Sorte im JSON-Format (für Import-Hilfe und Bearbeiten-Maske).
 * [Schlüssel, Typ, Pflicht, Beschreibung, Beispiel]
 */
export const STRAIN_JSON_FIELDS = [
  ['id', 'Text', true, 'Eindeutige Kennung: nur a–z, 0–9 und „-“. Eine bereits vorhandene id überschreibt die Sorte.', '"my-northern-lights"'],
  ['name', 'Text', true, 'Anzeigename der Sorte (max. 80 Zeichen).', '"My Northern Lights"'],
  ['type', 'Text', true, 'Cannabis: "photo" = photoperiodisch, "auto" = Autoflower. Bei anderen Pflanzenarten entfällt das Feld.', '"photo"'],
  ['plant', 'Text', false, 'Pflanzenart: "cannabis" (Standard), "tomato", "pepper", "chili", "cucumber", "lettuce", "cabbage", "carrot", "potato", "strawberry" oder "cress". Bei Gemüse ist "type" nicht nötig.', '"tomato"'],
  ['daysToHarvest', 'Bereich [min, max]', false, 'Nur Gemüse: Tage von Aussaat bis zur ersten Ernte (3–400). Passt die Phasen der Pflanze an.', '[75, 90]'],
  ['growth', 'Text', false, 'Nur Gemüse: Wuchsform, z. B. Stabtomate, Buschbohne.', '"Stabtomate"'],
  ['fruit', 'Text', false, 'Nur Gemüse: Frucht/Ernteprodukt (Farbe, Form, Gewicht).', '"rot, 40–60 g"'],
  ['scoville', 'Bereich [min, max]', false, 'Nur Chili/Paprika: Schärfe in Scoville (SHU).', '[30000, 50000]'],
  ['category', 'Text', false, '"indica", "sativa" oder "hybrid" (nur Cannabis).', '"indica"'],
  ['breeder', 'Text', false, 'Züchter / Anbieter.', '"Sensi Seeds"'],
  ['lineage', 'Text', false, 'Kreuzung / Eltern.', '"Afghani × Thai"'],
  ['genetics', 'Text', false, 'Genetik-Hinweis, z. B. Indica-dominant.', '"Indica-dominant"'],
  ['difficulty', 'Text', false, '"leicht", "mittel" oder "fortgeschritten".', '"leicht"'],
  ['feeding', 'Text', false, 'Düngebedarf: "light", "medium" oder "heavy" (Standard: auto → light, sonst medium). Bestimmt die Standardwerte für EC und Gießen.', '"medium"'],
  ['moldResistance', 'Text', false, 'Schimmelresistenz: "niedrig", "mittel" oder "hoch".', '"hoch"'],
  ['smell', 'Text', false, 'Geruchsentwicklung: "gering", "mittel" oder "stark".', '"mittel"'],
  ['flowerWeeks', 'Bereich [min, max]', false, 'Blütezeit in Wochen (4–20), nur für type "photo".', '[7, 8]'],
  ['seedToHarvestDays', 'Bereich [min, max]', false, 'Tage von Keimung bis Ernte (40–160), nur für type "auto".', '[75, 85]'],
  ['thc', 'Bereich [min, max]', false, 'THC-Gehalt in % (0–40).', '[16, 18]'],
  ['cbd', 'Bereich [min, max]', false, 'CBD-Gehalt in % (0–30).', '[0, 1]'],
  ['yieldIndoor', 'Bereich [min, max]', false, 'Ertrag innen in g/m² (0–2000).', '[450, 500]'],
  ['yieldOutdoor', 'Bereich [min, max]', false, 'Ertrag außen in g pro Pflanze (0–5000).', '[500, 550]'],
  ['height', 'Text', false, 'Wuchshöhe innen, z. B. "100–140 cm".', '"100–140 cm"'],
  ['heightOutdoor', 'Text', false, 'Wuchshöhe außen.', '"150–200 cm"'],
  ['outdoorHarvest', 'Text', false, 'Erntezeitpunkt im Freiland.', '"Ende September"'],
  ['aroma', 'Liste von Texten', false, 'Bis zu 6 Aroma-Stichworte (je max. 24 Zeichen).', '["Erdig", "Süß", "Kiefer"]'],
  ['climate', 'Text', false, 'Klima-/Standorthinweis.', '"Mag es warm und trocken"'],
  ['notes', 'Text', false, 'Freie Notizen (max. 300 Zeichen).', '"Robuster Klassiker"'],
  ['ph', 'Objekt', false, 'Ziel-pH: { "soil": [min, max], "hydro": [min, max] } (4–8). Fehlt es: Erde 6,0–6,5, Hydro/Coco 5,6–6,0.', '{ "soil": [6.0, 6.5], "hydro": [5.6, 6.0] }'],
  ['ec', 'Objekt', false, 'Ziel-EC in mS/cm je Phase: { "seedling", "veg", "flower", "flush" }, jeweils [min, max] (0–5). Fehlt es: Standard je feeding.', '{ "veg": [1.0, 1.5], "flower": [1.4, 1.8] }'],
  ['water', 'Objekt', false, 'Gießintervall in Tagen (1–14) je Phase: { "seedling", "veg", "flower", "flush" } plus optional "note" (Text).', '{ "veg": 3, "flower": 3, "note": "Gut abtrocknen lassen" }'],
  ['image', 'Text', false, 'Bild: https://-URL, relativer Pfad (img/strains/x.jpg) oder Data-URL (data:image/jpeg;base64,…).', '"https://example.com/foto.jpg"'],
  ['imageCredit', 'Objekt', false, 'Bildnachweis: { "author", "license", "url" }. Nur wirksam, wenn image gesetzt ist.', '{ "author": "Max Mustermann", "license": "CC BY 4.0", "url": "https://…" }'],
  ['source', 'Text', false, 'Quelle als Domain (ohne https://).', '"sensiseeds.com"'],
];

/**
 * Symbolbilder (Wikimedia Commons), wenn eine Sorte kein eigenes Foto hat.
 * Reihenfolge der Auswahl: eigenes Bild → CBD-reich → Autoflower → Kategorie.
 */
const commons = (file) => `https://commons.wikimedia.org/wiki/File:${file}`;
export const FALLBACK_IMAGES = {
  cbd: { src: 'img/strains/_cbd.jpg', label: 'Trichome (Makro)', credit: { author: 'Psychonaught', license: 'Public Domain', url: commons('Trichomes.jpg') } },
  auto: { src: 'img/strains/_auto.jpg', label: 'Cannabis ruderalis', credit: { author: 'Trougnouf (Benoit Brummer)', license: 'CC BY-SA 4.0', url: commons('Cannabis_sativa_var._ruderalis_(DSC_0226).jpg') } },
  indica: { src: 'img/strains/_indica.jpg', label: 'Blüte (Makro)', credit: { author: 'Garretttaggs55', license: 'CC BY-SA 3.0', url: commons('Cannabis_macro.JPG') } },
  sativa: { src: 'img/strains/_sativa.jpg', label: 'Cannabispflanze', credit: { author: 'Jennifer Martin', license: 'CC BY-SA 4.0', url: commons('Marijuana_Plant_01.JPG') } },
  hybrid: { src: 'img/strains/_hybrid.jpg', label: 'Blühende Pflanze (White Skunk)', credit: { author: 'Botanica', license: 'CC BY 4.0', url: commons('Flowering_White_Skunk_Cannabis_Sativa.jpg') } },
  'indica-2': { src: 'img/strains/_indica-2.jpg', label: 'Blüte (Blue Octane)', credit: { author: 'Coaster420', license: 'Public Domain', url: commons('Blue_Octane.jpg') } },
  'indica-3': { src: 'img/strains/_indica-3.jpg', label: 'Blüte (Purple Power)', credit: { author: 'Coaster420', license: 'Public Domain', url: commons('Purple_Power.jpg') } },
  'v-tomato': { src: 'img/strains/_v-tomato.jpg', label: 'Tomatenpflanze', credit: { author: 'SA, The Green Ark, Bostanie', license: 'CC BY 4.0', url: 'https://commons.wikimedia.org/wiki/File:Tomato_plant_(%D0%B4%D0%BE%D0%BC%D0%B0%D1%82%D0%B8).jpg' } },
  'v-pepper': { src: 'img/strains/_v-pepper.jpg', label: 'Paprika', credit: { author: 'AntanO', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Red_bell_pepper.jpg' } },
  'v-chili': { src: 'img/strains/_v-chili.jpg', label: 'Chilifrüchte', credit: { author: 'H. Zell', license: 'CC BY-SA 3.0', url: 'https://commons.wikimedia.org/wiki/File:Capsicum_annuum_%27de_Cayenne%27_001.JPG' } },
  'v-cucumber': { src: 'img/strains/_v-cucumber.jpg', label: 'Gurke', credit: { author: 'H. Zell', license: 'CC BY-SA 3.0', url: 'https://commons.wikimedia.org/wiki/File:Cucumis_sativus_0001.JPG' } },
  'v-lettuce': { src: 'img/strains/_v-lettuce.jpg', label: 'Salat', credit: { author: 'Dwight Sipler from Stow, MA, USA', license: 'CC BY 2.0', url: 'https://commons.wikimedia.org/wiki/File:Lettuce_Mini_Heads_(7331119710).jpg' } },
  'v-feldsalat': { src: 'img/strains/_v-feldsalat.jpg', label: 'Feldsalat', credit: { author: 'AnRo0002', license: 'CC0', url: 'https://commons.wikimedia.org/wiki/File:Valerianella_locusta._Vorleser.jpg' } },
  'v-cabbage': { src: 'img/strains/_v-cabbage.jpg', label: 'Weißkohl', credit: { author: 'Dinesh Valke from Thane, India', license: 'CC BY-SA 2.0', url: 'https://commons.wikimedia.org/wiki/File:Brassica_oleracea_var._capitata_(4170722993).jpg' } },
  'v-kohlrabi': { src: 'img/strains/_v-kohlrabi.jpg', label: 'Kohlrabi', credit: { author: 'Unknown', license: 'CC0', url: 'https://commons.wikimedia.org/wiki/File:Brassica_oleracea_var._gongylodes_(kohlrabi).jpg' } },
  'v-broccoli': { src: 'img/strains/_v-broccoli.jpg', label: 'Brokkoli', credit: { author: 'စာကလေး SarKaLay', license: 'CC0', url: 'https://commons.wikimedia.org/wiki/File:Broccoli_Flower.jpg' } },
  'v-kale': { src: 'img/strains/_v-kale.jpg', label: 'Grünkohl', credit: { author: 'Evan-Amos', license: 'CC0', url: 'https://commons.wikimedia.org/wiki/File:Kale-Bundle.jpg' } },
  'v-sprouts': { src: 'img/strains/_v-sprouts.jpg', label: 'Rosenkohl', credit: { author: 'Amada44', license: 'CC BY-SA 3.0', url: 'https://commons.wikimedia.org/wiki/File:Brussels_sprouts_on_white_background_5849.jpg' } },
  'v-pakchoi': { src: 'img/strains/_v-pakchoi.jpg', label: 'Pak Choi', credit: { author: 'Schlaghecken Josef', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Pak_Choi_(Brassica_rapa_ssp._chinensis)_mit_Pieris_brassicae-1.jpg' } },
  'v-carrot': { src: 'img/strains/_v-carrot.jpg', label: 'Möhren', credit: { author: 'Jonathunder', license: 'CC BY-SA 3.0', url: 'https://commons.wikimedia.org/wiki/File:EntwinedCarrots.jpg' } },
  'v-purple-carrot': { src: 'img/strains/_v-purple-carrot.jpg', label: 'Violette Möhren', credit: { author: 'Tahir mq', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Purple_carrots.jpg' } },
  'v-strawberry': { src: 'img/strains/_v-strawberry.jpg', label: 'Erdbeere', credit: { author: 'Ivar Leidus', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Garden_strawberry_(Fragaria_%C3%97_ananassa)_single2.jpg' } },
  'v-cress': { src: 'img/strains/_v-cress.jpg', label: 'Gartenkresse', credit: { author: 'Nylki', license: 'CC0', url: 'https://commons.wikimedia.org/wiki/File:Close-up_of_garden_cress_(Lepidium_Sativum),_2025-01-19.jpeg' } },
  'v-watercress': { src: 'img/strains/_v-watercress.jpg', label: 'Brunnenkresse', credit: { author: 'Masparasol', license: 'CC BY 3.0', url: 'https://commons.wikimedia.org/wiki/File:Watercress_(2).JPG' } },
  'v-potato': { src: 'img/strains/_v-potato.jpg', label: 'Kartoffel (Linda)', credit: { author: 'Holger Casselmann', license: 'CC BY-SA 3.0', url: 'https://commons.wikimedia.org/wiki/File:Potato_var._Linda_HC1.JPG' } },
};

/** Mehrere Symbolbilder je Gruppe – die Auswahl hängt stabil von der Sorten-id ab. */
const FALLBACK_GROUPS = { cbd: ['cbd'], auto: ['auto'], indica: ['indica', 'indica-2', 'indica-3'], sativa: ['sativa'], hybrid: ['hybrid'] };
const hashOf = (text) => [...text].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

/** Liefert das anzuzeigende Foto einer Sorte: { src, credit, generic } oder null. */
export function strainPhoto(s) {
  if (s.image) return { src: s.image, credit: s.imageCredit ?? null, generic: false };
  if (s.plant && s.plant !== 'cannabis') {
    const veg = FALLBACK_IMAGES[`v-${s.photoGroup}`] ?? FALLBACK_IMAGES[`v-${s.plant}`];
    return veg ? { src: veg.src, credit: veg.credit, generic: true } : null;
  }
  const group = (s.cbd?.[1] ?? 0) >= 5 ? 'cbd' : s.type === 'auto' ? 'auto' : s.category;
  const keys = FALLBACK_GROUPS[group];
  if (!keys) return null;
  const fallback = FALLBACK_IMAGES[keys[hashOf(s.id) % keys.length]];
  return { src: fallback.src, credit: fallback.credit, generic: true };
}

/** Ersetzt die Registry: Basis-Sorten, danach eigene (gleiche id überschreibt). */
export function setStrains(base, custom = []) {
  STRAINS.clear();
  for (const s of base) STRAINS.set(s.id, { ...s, custom: false });
  for (const s of custom) STRAINS.set(s.id, { ...s, custom: true });
}

export const getStrain = (id) => STRAINS.get(id) ?? null;
export const allStrains = () => [...STRAINS.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));

/** Lädt data/strains.json. Funktioniert nur über HTTP (nicht file://). */
export async function fetchStrainFile(url = './data/strains.json') {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : data.strains;
  if (!Array.isArray(list)) throw new Error('Feld "strains" fehlt');
  const ok = [];
  for (const raw of list) {
    try { ok.push(normalizeStrain(raw)); } catch (err) { console.warn('Sorte übersprungen:', err.message); }
  }
  return ok;
}
