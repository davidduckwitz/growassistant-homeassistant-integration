/**
 * light.js – Lichtrechner (kein DOM): geschätzte PPFD und DLI aus Lampenleistung, Fläche und Lichtstunden,
 * Vergleich mit Zielwerten je Phase und Dimm-Empfehlung. Alles Richtwerte – ein Quantum-Messgerät ist genauer.
 */

/** Zielwerte je Phasenart (PPFD in µmol/m²/s, DLI in mol/m²/Tag). */
export const LIGHT_TARGETS = {
  seedling: { label: 'Keimling / Steckling', ppfd: [100, 300], dli: [6, 15] },
  veg: { label: 'Wachstum', ppfd: [400, 600], dli: [25, 40] },
  flower: { label: 'Blüte (Cannabis)', ppfd: [600, 1000], dli: [35, 55] },
  leafy: { label: 'Salat, Kräuter, Blattgemüse', ppfd: [150, 350], dli: [12, 20] },
  fruiting: { label: 'Tomate, Paprika, Chili, Gurke (Frucht)', ppfd: [400, 800], dli: [20, 40] },
};

/** Lichtausbeute (µmol/J) je Lampentyp – Vorbelegung des Rechners und Basis der PPFD-Prüfung am Ort. */
export const LAMP_EFFICACY = { led: 2.5, hps: 1.7, cfl: 1.2 };
export const DEFAULT_UTILIZATION = 0.7;

/** Zielart der Lichtprüfung (Schlüssel in LIGHT_TARGETS) aus Pflanzenart und Phase; null = kein Licht nötig (z. B. Trocknen). */
export function lightTargetFor(typeId, phaseId) {
  if (!phaseId || phaseId === 'dry') return null;
  // Möhren-„root“ ist die Rübenbildung (Laubpflanze), bei Erdbeeren das Einwurzeln
  if (['seedling', 'sprout', 'emerge'].includes(phaseId) || (phaseId === 'root' && typeId === 'strawberry')) return 'seedling';
  if (phaseId === 'young') return 'leafy'; // Jungpflanzen brauchen noch nicht die volle Fruchtstärke
  if (typeId === 'cannabis') return /^flower|^flush/.test(phaseId) ? 'flower' : 'veg';
  if (['tomato', 'pepper', 'chili', 'cucumber', 'strawberry', 'potato'].includes(typeId)) return 'fruiting';
  return 'leafy';
}

const pos = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

/**
 * PPFD-Schätzung: elektrische Leistung × Effizienz (µmol je Joule) × Nutzungsgrad ÷ Fläche.
 * Nutzungsgrad = Anteil des Lichts, der die Pflanzenfläche erreicht (Reflektion, Streuung; 0,7 in einer Box mit Reflexionswänden).
 */
export function ppfdEstimate({ watts, areaM2, efficacy = 2.5, utilization = DEFAULT_UTILIZATION }) {
  const w = pos(watts);
  const a = pos(areaM2);
  const e = pos(efficacy);
  const u = pos(utilization);
  if (!w || !a || !e || !u) return null;
  return Math.round((w * e * Math.min(1, u)) / a);
}

/** Tageslichtintegral in mol/m²/Tag. */
export const dli = (ppfd, hours) => (pos(ppfd) && pos(hours) ? Math.round((ppfd * hours * 3600) / 1e4) / 100 : null);

/** Lampe zu einem Ort/Rechner: PPFD aus Watt, Fläche und Lampentyp. */
export const ppfdOfLamp = ({ watts, type = 'led' }, areaM2) => ppfdEstimate({ watts, areaM2, efficacy: LAMP_EFFICACY[type] ?? LAMP_EFFICACY.led });

/**
 * Faustregel (Abstandsgesetz): die PPFD fällt etwa mit dem Quadrat des Abstands.
 * Ergebnis: Faktor auf den Abstand, um von `ppfd` auf `targetPpfd` zu kommen (> 1 = höher hängen).
 */
export const distanceFactor = (ppfd, targetPpfd) => (pos(ppfd) && pos(targetPpfd) ? Math.sqrt(ppfd / targetPpfd) : null);

/**
 * Bewertung gegen das Ziel: { status: 'low' | 'ok' | 'high', dimPct, dli, ppfd, text, dliInRange, dliStatus, hoursForDli }.
 * Der Status berücksichtigt PPFD **und** DLI: Liegt die PPFD im Ziel, aber der DLI zu niedrig/hoch, hilft
 * die Lichtdauer (`hoursForDli` = Stunden für die DLI-Zielmitte) statt Dimmen.
 * dimPct > 100 heißt: Die Lampe reicht nicht für die Zielmitte.
 */
export function lightAssess({ ppfd, hours, target }) {
  const t = LIGHT_TARGETS[target];
  if (!t || !pos(ppfd)) return null;
  const day = dli(ppfd, hours);
  const mid = (t.ppfd[0] + t.ppfd[1]) / 2;
  const dimPct = Math.round((mid / ppfd) * 100);
  const dliStatus = day == null ? null : day < t.dli[0] ? 'low' : day > t.dli[1] ? 'high' : 'ok';
  const hoursForDli = Math.round(((t.dli[0] + t.dli[1]) / 2 * 1e6) / (ppfd * 3600) * 2) / 2;
  let status = ppfd < t.ppfd[0] ? 'low' : ppfd > t.ppfd[1] ? 'high' : 'ok';
  const dist = distanceFactor(ppfd, mid);
  const distText = dist && Math.abs(dist - 1) >= 0.08 ? ` (Abstand zu den Pflanzen etwa ×${dist.toLocaleString('de-DE', { maximumFractionDigits: 2 })})` : '';
  let text;
  if (status === 'high') text = `PPFD ${ppfd} liegt über dem Ziel (${t.ppfd[0]}–${t.ppfd[1]}): auf etwa ${dimPct} % dimmen oder die Lampe höher hängen${distText} – Verbrennungsgefahr für die Blätter.`;
  else if (status === 'low') text = `PPFD ${ppfd} liegt unter dem Ziel (${t.ppfd[0]}–${t.ppfd[1]}): Lampe näher an die Pflanzen${distText}${dimPct <= 100 ? ` oder auf etwa ${dimPct} % hochregeln` : ' oder eine stärkere Lampe/kleinere Fläche wählen'}.`;
  else if (dliStatus === 'low') { status = 'low'; text = `PPFD ${ppfd} passt, aber der DLI (${day}) ist zu niedrig (Ziel ${t.dli[0]}–${t.dli[1]}): Lichtdauer auf etwa ${hoursForDli} h erhöhen, sofern die Pflanze das verträgt.`; }
  else if (dliStatus === 'high') { status = 'high'; text = `PPFD ${ppfd} passt, aber der DLI (${day}) ist zu hoch (Ziel ${t.dli[0]}–${t.dli[1]}): Lichtdauer auf etwa ${hoursForDli} h senken oder etwas dimmen.`; }
  else text = `PPFD ${ppfd} und DLI ${day ?? '—'} liegen im Zielbereich (PPFD ${t.ppfd[0]}–${t.ppfd[1]}).`;
  return { status, dimPct, dli: day, ppfd, text, dliInRange: dliStatus === 'ok', dliStatus, hoursForDli, target: t };
}
