/**
 * climate.js – Reine Auswertung von Klima-Messreihen (kein DOM, kein Speicher):
 * Mittelwerte je Zeitfenster, VPD-Reihe aus Temperatur und Luftfeuchte, Phasen-Markierungen und
 * Erkennung festhängender Sensoren („flatline“).
 *
 * Messpunkt: { ts (ms), value }.
 */

/** Mittelwert je Zeitfenster `bucketMs`; Ergebnis aufsteigend nach Zeit. */
export function bucketSeries(points, bucketMs) {
  const buckets = new Map();
  for (const p of points ?? []) {
    if (!Number.isFinite(p?.ts) || !Number.isFinite(p?.value)) continue;
    const k = Math.floor(p.ts / bucketMs);
    const b = buckets.get(k) ?? { sum: 0, n: 0 };
    b.sum += p.value;
    b.n += 1;
    buckets.set(k, b);
  }
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([k, b]) => ({ ts: k * bucketMs + bucketMs / 2, value: b.sum / b.n }));
}

import { vpdOf } from './advisor.js';

/** Dampfdruckdefizit in kPa (eine Formel für die ganze App: advisor.js). */
export const vpd = vpdOf;

/** VPD-Reihe aus bereits gemittelten Temperatur- und Feuchtereihen (nur Zeitfenster, in denen beide vorliegen). */
export function vpdSeries(temp, hum) {
  const h = new Map(hum.map((p) => [p.ts, p.value]));
  return temp.filter((p) => h.has(p.ts)).map((p) => ({ ts: p.ts, value: Math.round(vpd(p.value, h.get(p.ts)) * 100) / 100 }));
}

/** Zeitfenster für die Anzeige: Anzahl Tage → { sinceMs, bucketMs } (gröber bei längerem Zeitraum). */
export function rangeOf(days, now = Date.now()) {
  const d = Math.min(120, Math.max(1, Number(days) || 1));
  return { sinceMs: now - d * 86_400_000, bucketMs: d <= 1 ? 600_000 : d <= 7 ? 3_600_000 : 6 * 3_600_000 };
}

const utcMidnight = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };

/**
 * Phasenwechsel im Zeitraum als senkrechte Markierungen: [{ ts, name }].
 * schedule: [{ startDay, name }], germDate: 'JJJJ-MM-TT'.
 */
export function phaseMarkers(schedule, germDate, t0, t1) {
  const base = utcMidnight(germDate);
  return (schedule ?? [])
    .map((p) => ({ ts: base + p.startDay * 86_400_000, name: p.name }))
    .filter((m) => m.ts > t0 && m.ts < t1);
}

/**
 * Festhängender Sensor: In den letzten `hours` Stunden hat sich der Wert nicht (um mehr als `eps`) geändert,
 * obwohl mindestens `minPoints` Messungen vorliegen. Ergebnis { flat: boolean, hours } mit tatsächlicher Dauer.
 */
export function flatline(points, { hours = 6, minPoints = 6, eps = 0.05 } = {}) {
  const pts = [...(points ?? [])].filter((p) => Number.isFinite(p?.ts) && Number.isFinite(p?.value)).sort((a, b) => a.ts - b.ts);
  if (pts.length < minPoints) return { flat: false, hours: 0 };
  const last = pts.at(-1);
  const win = pts.filter((p) => p.ts >= last.ts - hours * 3_600_000);
  if (win.length < minPoints) return { flat: false, hours: 0 };
  const span = (last.ts - win[0].ts) / 3_600_000;
  const lo = Math.min(...win.map((p) => p.value));
  const hi = Math.max(...win.map((p) => p.value));
  return { flat: span >= hours * 0.8 && hi - lo <= eps, hours: Math.round(span * 10) / 10 };
}
