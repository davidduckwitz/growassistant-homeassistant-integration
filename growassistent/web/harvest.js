/**
 * harvest.js – Reine Logik für Ernte, Trocknen/Curing, Stromkosten und Ertragskennzahlen (kein DOM, kein Speicher).
 *
 * plant.harvest = { date, wetG?, dryG?, rating? (1–5), notes?, curingStart? }
 * plant.costs   = { seeds?, soil?, nutrients?, other? } (Euro)
 * settings.costs = { kwhPrice } (Euro je kWh)
 */

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const num = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const utc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86_400_000);

export const COST_FIELDS = { seeds: 'Samen / Stecklinge', soil: 'Erde / Substrat', nutrients: 'Dünger & Zusätze', other: 'Sonstiges (Töpfe, Filter …)' };

export const normalizeCostSettings = (s) => {
  const p = num(s?.kwhPrice);
  return { kwhPrice: p !== null && p >= 0 && p <= 5 ? p : 0.35 };
};

/** Ernte-Eintrag prüfen; null, wenn kein gültiges Datum. */
export function normalizeHarvest(raw) {
  if (!raw || typeof raw !== 'object' || !ISO_RE.test(raw.date ?? '')) return null;
  const wet = num(raw.wetG);
  const dry = num(raw.dryG);
  const rating = num(raw.rating);
  const out = { date: raw.date };
  if (wet !== null && wet >= 0 && wet <= 100_000) out.wetG = r1(wet);
  if (dry !== null && dry >= 0 && dry <= 100_000) out.dryG = r1(dry);
  if (rating !== null && rating >= 1 && rating <= 5) out.rating = Math.round(rating);
  if (raw.notes) out.notes = String(raw.notes).trim().slice(0, 500);
  if (ISO_RE.test(raw.curingStart ?? '')) out.curingStart = raw.curingStart;
  return out;
}

export function normalizeCosts(raw) {
  const out = {};
  for (const k of Object.keys(COST_FIELDS)) {
    const v = num(raw?.[k]);
    if (v !== null && v > 0 && v <= 100_000) out[k] = r2(v);
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Strom der Lampe in kWh über den Anbau: je Phase Tage × Lichtstunden × Watt. `share` = Anteil der Lampe an dieser Pflanze
 * (z. B. 1/3 bei drei Pflanzen unter einer Lampe). Der Phasenplan legt die Lichtstunden fest; Phasen ohne Licht (Trocknen) zählen 0.
 * schedule: [{ startDay, endDay, light: { on } }], endDay: letzter berücksichtigter Tag (Ernte oder heute).
 */
export function lampKwh(schedule, { watts, share = 1, endDay }) {
  const w = num(watts);
  if (!(w > 0) || !Array.isArray(schedule)) return 0;
  let kwh = 0;
  for (const p of schedule) {
    const days = Math.min(p.endDay, endDay) - Math.max(p.startDay, 0);
    if (days > 0) kwh += days * (p.light?.on ?? 0) * (w / 1000);
  }
  return r1(kwh * Math.min(1, Math.max(0, share)));
}

/** Kostenübersicht: { electricity, items, total, perGram | null }. */
export function costSummary({ kwh = 0, price = 0.35, costs = null, grams = null }) {
  const electricity = r2(kwh * price);
  const items = costs ?? {};
  const total = r2(electricity + Object.values(items).reduce((s, v) => s + v, 0));
  return { electricity, items, total, perGram: grams > 0 && total > 0 ? r2(total / grams) : null };
}

/** Kennzahlen: g gesamt, Trocken-/Nass-Verhältnis, g/W, g/m², g/l Topf, g/Tag. */
export function yieldStats({ harvest, watts = null, areaM2 = null, potLiters = null, cycleDays = null }) {
  const g = harvest?.dryG ?? harvest?.wetG ?? null;
  const out = { grams: g, basis: harvest?.dryG != null ? 'trocken' : harvest?.wetG != null ? 'frisch' : null };
  if (g === null) return out;
  if (harvest.dryG != null && harvest.wetG > 0) out.dryRatio = r1((harvest.dryG / harvest.wetG) * 100);
  if (watts > 0) out.gPerWatt = r2(g / watts);
  if (areaM2 > 0) out.gPerM2 = r1(g / areaM2);
  if (potLiters > 0) out.gPerLiter = r1(g / potLiters);
  if (cycleDays > 0) out.gPerDay = r2(g / cycleDays);
  return out;
}

/** Trocknung: ab dem Erntetag. */
export function dryingPlan(harvestDate, today) {
  const day = Math.max(0, daysBetween(harvestDate, today));
  const ready = day >= 7;
  return {
    day, ready,
    text: day < 3 ? 'Dunkel, 18–20 °C, 55–62 % Luftfeuchte, sanfte Luftbewegung (nicht direkt anblasen).'
      : !ready ? 'Weiter trocknen. Prüfen: Dünne Stängel sollen beim Biegen knacken statt sich biegen.'
        : day <= 14 ? 'Jetzt täglich den Stängel testen: knackt er, sind die Blüten bereit fürs Glas (Curing).'
          : 'Länger als zwei Wochen: Falls die Blüten sehr trocken sind, in Gläser mit Feuchtepad umfüllen.',
  };
}

/**
 * Curing im Glas: Woche 1–2 täglich lüften (10–15 min), Woche 3–4 alle 2–3 Tage, danach wöchentlich.
 * Mindestens 14 Tage, besser 4 Wochen. Ergebnis { day, stage, burp, readyIn, ready, great }.
 */
export function curingPlan(curingStart, today) {
  const day = Math.max(0, daysBetween(curingStart, today));
  const ready = day >= 14;
  return {
    day, ready, great: day >= 28, readyIn: Math.max(0, 14 - day),
    stage: day < 14 ? 'Woche 1–2' : day < 28 ? 'Woche 3–4' : 'danach',
    burp: day < 14 ? 'täglich 10–15 Minuten lüften' : day < 28 ? 'alle 2–3 Tage lüften' : 'wöchentlich lüften',
    humidity: '58–62 % im Glas (Hygrometer oder Feuchtepad)',
  };
}

/** Zeile für den Anbau-Vergleich. */
export function harvestRow({ plant, cycleDays, watts, share, areaM2, kwhPrice, kwh }) {
  const h = plant.harvest;
  const stats = yieldStats({ harvest: h, watts, areaM2, potLiters: plant.potLiters, cycleDays });
  const cost = costSummary({ kwh, price: kwhPrice, costs: plant.costs, grams: stats.grams });
  return { id: plant.id, name: plant.name, date: h?.date, rating: h?.rating ?? null, cycleDays, watts: watts ?? null, share, ...stats, cost };
}

/** Besserer Wert je Kennzahl für die Hervorhebung beim Vergleich: 'a' | 'b' | null (gleich/unbekannt). */
export function better(a, b, lowerIsBetter = false) {
  if (a == null || b == null || a === b) return null;
  return (a < b) === lowerIsBetter ? 'a' : 'b';
}
