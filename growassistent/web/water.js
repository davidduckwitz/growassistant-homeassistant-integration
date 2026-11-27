/**
 * water.js – Reine Logik zu Gießwasser und Messwerten (kein DOM, kein Speicher):
 * Wasserprofil (Härte, EC, pH) → CalMag-Faktor und EC-Budget, pH-Korrektur mit Eichung,
 * Tank-Rechner und die Auswertung von pH/EC (Eingang und Ablauf) mit Hinweisen auf Mangel, Lockout und Salzaufbau.
 *
 * Wasserprofil (settings.water): { hardness: °dH | null, ec: mS/cm | null, ph: number | null,
 *   phDown: Eichung | null, phUp: Eichung | null }   Eichung = { ml, liters, from, to } (gemessen am eigenen Wasser)
 */

import { vpdOf } from './advisor.js';

const num = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const inRange = (v, lo, hi) => v !== null && v >= lo && v <= hi;
const r1 = (v) => Math.round(v * 10) / 10;
const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('de-DE', { maximumFractionDigits: d });

/** Eichung einer pH-Korrektur: ml pH-Korrekturmittel in `liters` Wasser senken/heben den pH von `from` auf `to`. */
export function normalizePhCal(raw) {
  const ml = num(raw?.ml);
  const liters = num(raw?.liters);
  const from = num(raw?.from);
  const to = num(raw?.to);
  if (![ml, liters, from, to].every((v) => v !== null) || !(ml > 0) || !(liters > 0) || from === to) return null;
  if (!inRange(from, 0, 14) || !inRange(to, 0, 14) || ml > 1000 || liters > 10000) return null;
  return { ml, liters, from, to };
}

export function normalizeWater(raw) {
  const hardness = num(raw?.hardness);
  const ec = num(raw?.ec);
  const ph = num(raw?.ph);
  return {
    hardness: hardness !== null && inRange(hardness, 0, 60) ? hardness : null,
    ec: ec !== null && inRange(ec, 0, 5) ? ec : null,
    ph: ph !== null && inRange(ph, 0, 14) ? ph : null,
    phDown: normalizePhCal(raw?.phDown),
    phUp: normalizePhCal(raw?.phUp),
  };
}

export const WATER_DEFAULT = normalizeWater({});

/** Härtegrad in °dH (Gesamthärte). */
export function hardnessClass(dH) {
  if (dH === null || dH === undefined) return null;
  // gleiche Grenzen wie calmagFactor: ab 14 °dH hart (halbe CalMag-Dosis), ab 21 °dH sehr hart (kein CalMag)
  if (dH < 8) return { id: 'soft', label: 'weich' };
  if (dH < 14) return { id: 'medium', label: 'mittel' };
  if (dH < 21) return { id: 'hard', label: 'hart' };
  return { id: 'very-hard', label: 'sehr hart' };
}

/**
 * Faktor auf CalMag-Produkte: Hartes Wasser bringt selbst Calcium und Magnesium mit.
 * ab 14 °dH halbe Dosis, ab 21 °dH kein CalMag. Weiches/unbekanntes Wasser: volle Dosis.
 */
export function calmagFactor(profile) {
  const h = profile?.hardness;
  if (h === null || h === undefined) return 1;
  if (h >= 21) return 0;
  if (h >= 14) return 0.5;
  return 1;
}

/** EC, die für Dünger übrig bleibt, wenn das Leitungswasser schon EC mitbringt: [min, max] oder null. */
export function ecBudget(ecRange, waterEc) {
  if (!ecRange || waterEc === null || waterEc === undefined) return null;
  return [Math.max(0, r1(ecRange[0] - waterEc)), Math.max(0, r1(ecRange[1] - waterEc))];
}

/** Hinweise zum Wasserprofil für Pflanze/Phase: [{ level, text }]. */
export function waterHints(profile, { ecRange = null, medium = 'soil' } = {}) {
  const out = [];
  if (!profile) return out;
  const cls = hardnessClass(profile.hardness);
  if (cls?.id === 'soft') {
    out.push({ level: 'info', text: `Dein Wasser ist ${cls.label} (${fmt(profile.hardness)} °dH): ${medium === 'soil' ? 'CalMag ist bei Erde meist optional, aber bei Mangelzeichen sinnvoll.' : 'CalMag ist hier nötig – volle Dosis laut Packung.'}` });
  } else if (cls?.id === 'hard') {
    out.push({ level: 'info', text: `Dein Wasser ist ${cls.label} (${fmt(profile.hardness)} °dH): CalMag nur halbe Dosis; der pH steigt nach dem Ansetzen oft, bitte zuletzt messen.` });
  } else if (cls?.id === 'very-hard') {
    out.push({ level: 'warn', text: `Dein Wasser ist ${cls.label} (${fmt(profile.hardness)} °dH): CalMag weglassen und den pH nach dem Ansetzen korrigieren. Bei Kokos/Hydro lieber Osmosewasser untermischen.` });
  }
  const budget = ecBudget(ecRange, profile.ec);
  if (budget) {
    out.push({ level: profile.ec >= ecRange[1] * 0.6 ? 'warn' : 'info', text: `Leitungswasser-EC ${fmt(profile.ec, 2)} mS/cm: Für die Nährlösung bleiben ${fmt(budget[0], 1)}–${fmt(budget[1], 1)} mS/cm (Ziel ${fmt(ecRange[0], 1)}–${fmt(ecRange[1], 1)}). Dünger-Menge nicht blind nach Packung, sondern EC messen.${profile.ec >= ecRange[1] * 0.6 ? ' Das Wasser bringt schon viel mit – Osmosewasser untermischen.' : ''}` });
  }
  return out;
}

/**
 * pH-Korrektur aus der eigenen Eichung: ml je Liter und pH-Einheit sind linear gerechnet; weil Wasser puffert,
 * wird in zwei Schritten gerechnet (erst 70 %, dann messen). Ergebnis { ml, first, direction } oder null.
 */
export function phCorrection(profile, { liters, from, to }) {
  const L = num(liters);
  const a = num(from);
  const b = num(to);
  if (![L, a, b].every((v) => v !== null) || !(L > 0) || a === b) return null;
  const direction = a > b ? 'down' : 'up';
  const cal = direction === 'down' ? profile?.phDown : profile?.phUp;
  if (!cal) return { direction, missing: true };
  const perUnit = cal.ml / cal.liters / Math.abs(cal.from - cal.to);
  const ml = perUnit * L * Math.abs(a - b);
  // hartes Wasser puffert stark: vorsichtiger starten
  const firstShare = (profile?.hardness ?? 0) >= 14 ? 0.5 : 0.7;
  return { direction, ml: r1(ml), first: r1(ml * firstShare), firstShare };
}

/** Tank-Rechner: Mengen je Dünger für `liters` Liter Nährlösung (rows aus feedingPlan: { fert, perLiter }). */
export function tankPlan(rows, liters, stock = {}) {
  const L = num(liters);
  if (!(L > 0)) return [];
  return rows.map((r) => {
    const amount = r.perLiter * L;
    const have = stock[r.fert.id];
    return {
      id: r.fert.id, name: `${r.fert.brand ? `${r.fert.brand} ` : ''}${r.fert.name}`, unit: r.fert.unit,
      amount: Math.round(amount * 100) / 100,
      tanksLeft: Number.isFinite(have) && amount > 0 ? Math.floor(have / amount) : null,
    };
  });
}

/* ---------------- Gießplan ---------------- */

const clampN = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const VPD_NEUTRAL = vpdOf(24, 55);

/**
 * Verdunstungsfaktor aus dem VPD (Temperatur und Luftfeuchte zusammen; steigt exponentiell mit der Temperatur).
 * 1 = neutrales Klima (24 °C, 55 %). Fehlt ein Wert, wird der andere mit dem Standard kombiniert.
 */
export function evaporationFactor({ temp = null, hum = null } = {}) {
  if (temp == null && hum == null) return 1;
  return clampN(vpdOf(temp ?? 24, hum ?? 55) / VPD_NEUTRAL, 0.6, 1.8);
}

/** Pflanzen in Anzuchtphasen (nicht „root“: bei Möhren ist das die Rübenbildung) verdunsten weniger: Intervall bis ×1,4 länger am Phasenanfang, bis zum Phasenende auf ×1. */
export function growthFactor(phaseId, progress = 0.5) {
  const p = clampN(Number.isFinite(progress) ? progress : 0.5, 0, 1);
  if (['sprout', 'seedling', 'emerge', 'young'].includes(phaseId)) return 1 + 0.4 * (1 - p);
  if (phaseId === 'veg') return 1 + 0.2 * (1 - p);
  return 1;
}

/**
 * Gießintervall: Phasenintervall × Substrat × Topfart × Topfgröße × Wachstum ÷ (Verdunstung × Lichtfaktor).
 * Ergebnis { exact, every (ganze Tage), perDay (Gaben/Tag bei schnell trocknendem Medium), min, max, evaporation }.
 * Kokos/Hydro werden abgerundet (dürfen nie austrocknen), Erde gerundet (Überwässern vermeiden).
 * min/max = realistische Spanne (±20 %), weil Substrat, Wurzelmasse und Raumluft immer abweichen – das Topfgewicht entscheidet.
 */
export function waterSchedule({ baseEvery, substrateInterval = 1, potInterval = 1, liters = null, climate = null, lightHours = null, phaseId = null, progress = 0.5, medium = 'soil' }) {
  const potSize = liters > 0 ? clampN((liters / 11) ** 0.35, 0.6, 1.35) : 1; // kleine Töpfe trocknen schneller aus
  const light = Number.isFinite(lightHours) && lightHours > 0 ? clampN(0.85 + 0.15 * (lightHours / 16), 0.85, 1.1) : 1;
  const evaporation = evaporationFactor({ temp: climate?.temp ?? null, hum: climate?.hum ?? null }) * light;
  const exact = (baseEvery * substrateInterval * potInterval * potSize * growthFactor(phaseId, progress)) / evaporation;
  const wet = medium === 'coco' || medium === 'hydro';
  const every = Math.max(1, wet ? Math.floor(exact + 0.2) : Math.round(exact));
  const perDay = exact < 0.75 ? Math.round(1 / exact) : 1;
  return { exact, every, perDay, min: Math.max(1, Math.floor(exact * 0.8)), max: Math.max(1, Math.ceil(exact * 1.2)), evaporation };
}

/** Menge je Gabe nach Ablauf-Rückmeldung: wenig/kein Ablauf → etwas mehr, sehr viel → etwas weniger. */
export const runoffAdjust = (runoffPct) => (!Number.isFinite(runoffPct) ? 1 : runoffPct < 5 ? 1.1 : runoffPct > 25 ? 0.9 : 1);

/* ---------------- Auswertung der Messwerte ---------------- */

/**
 * Auswertung des Protokolls. entries: [{ date, ph, ec, phOut, ecOut }], ranges: { ph: [lo, hi] | null, ec: [lo, hi] | null }.
 * Ergebnis: [{ level: 'warn' | 'info', text, diseaseId? }] – Verdachtsmomente, keine Diagnose.
 */
export function diagnose(entries, ranges = {}) {
  const hints = [];
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const lastOf = (key) => [...sorted].reverse().find((e) => e[key] != null);

  const ph = lastOf('ph');
  if (ph && ranges.ph) {
    if (ph.ph > ranges.ph[1] + 0.3) hints.push({ level: 'warn', diseaseId: 'ph-lockout', text: `pH ${fmt(ph.ph)} ist zu hoch (Ziel ${ranges.ph[0]}–${ranges.ph[1]}): Eisen, Mangan, Zink und Phosphor werden schlecht aufgenommen – typisch sind aufgehellte junge Blätter. pH senken.` });
    else if (ph.ph < ranges.ph[0] - 0.3) hints.push({ level: 'warn', diseaseId: 'calcium-magnesium-mangel', text: `pH ${fmt(ph.ph)} ist zu niedrig (Ziel ${ranges.ph[0]}–${ranges.ph[1]}): Calcium und Magnesium werden schlecht aufgenommen – Flecken und Rostpunkte auf älteren Blättern möglich. pH anheben.` });
  }
  const ec = lastOf('ec');
  if (ec && ranges.ec) {
    if (ec.ec > ranges.ec[1] + 0.3) hints.push({ level: 'warn', text: `EC ${fmt(ec.ec, 2)} liegt über dem Ziel (${ranges.ec[0]}–${ranges.ec[1]}): Gefahr von Nährstoffbrand (braune, eingerollte Blattspitzen). Dosis senken oder spülen.` });
    else if (ranges.ec[0] >= 0.8 && ec.ec < ranges.ec[0] - 0.3) hints.push({ level: 'info', diseaseId: 'stickstoffmangel', text: `EC ${fmt(ec.ec, 2)} liegt unter dem Ziel (${ranges.ec[0]}–${ranges.ec[1]}): Unterversorgung möglich (hellgrüne, von unten gelbe Blätter). Dosis schrittweise erhöhen.` });
  }

  // Ablauf (Runoff): Vergleich mit dem Gießwasser und Trend
  const out = sorted.filter((e) => e.ecOut != null || e.phOut != null);
  const last = out.at(-1);
  if (last?.ec != null && last.ecOut != null) {
    const d = last.ecOut - last.ec;
    if (d >= 0.6) hints.push({ level: 'warn', text: `Ablauf-EC (${fmt(last.ecOut, 2)}) liegt ${fmt(d, 2)} über der Gieß-EC (${fmt(last.ec, 2)}): Salze reichern sich im Substrat an. Mit klarem, pH-korrigiertem Wasser spülen oder die Dosis senken.` });
    else if (last.ec >= 0.6 && last.ecOut <= last.ec * 0.6) hints.push({ level: 'info', text: `Ablauf-EC (${fmt(last.ecOut, 2)}) ist deutlich niedriger als die Gieß-EC (${fmt(last.ec, 2)}): Die Pflanze zieht kräftig. Bei hellen Blättern Dosis ggf. erhöhen.` });
  }
  const ecOuts = out.filter((e) => e.ecOut != null).slice(-3);
  if (ecOuts.length === 3 && ecOuts[0].ecOut < ecOuts[1].ecOut && ecOuts[1].ecOut < ecOuts[2].ecOut && ecOuts[2].ecOut - ecOuts[0].ecOut >= 0.4) {
    hints.push({ level: 'warn', text: `Die Ablauf-EC steigt seit drei Messungen (${ecOuts.map((e) => fmt(e.ecOut, 2)).join(' → ')}): beginnender Salzaufbau. Rechtzeitig spülen, bevor es zum Lockout kommt.` });
  }
  if (last?.ph != null && last.phOut != null && Math.abs(last.phOut - last.ph) >= 0.8) {
    hints.push({ level: 'info', text: `Ablauf-pH (${fmt(last.phOut)}) weicht ${fmt(Math.abs(last.phOut - last.ph))} vom Gieß-pH (${fmt(last.ph)}) ab: Das Substrat verschiebt den pH (Kalk, Puffer). Gieß-pH leicht anpassen und weiter vergleichen.` });
  }
  if (last?.phOut != null && ranges.ph && (last.phOut > ranges.ph[1] + 0.7 || last.phOut < ranges.ph[0] - 0.7)) {
    hints.push({ level: 'warn', text: `Ablauf-pH ${fmt(last.phOut)} liegt weit außerhalb des Ziels (${ranges.ph[0]}–${ranges.ph[1]}): Im Wurzelbereich ist die Nährstoffaufnahme gestört (Lockout-Gefahr).` });
  }
  return hints;
}
