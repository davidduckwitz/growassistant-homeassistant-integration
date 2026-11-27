/**
 * substrates.js – Reine Logik für den Erden-Katalog (kein DOM, kein Speicher).
 *
 * Erde/Substrat: {
 *   id, brand, name,
 *   medium: 'soil' | 'mix' | 'coco' | 'hydro'     entspricht den Substraten der Gießberechnung
 *   group:  'cannabis' | 'garden'
 *   ph?: [min, max]                                Ziel-pH des Gießwassers
 *   preFeedWeeks: Wochen, in denen die Erde (vorgedüngt) keinen Dünger braucht (0 = ab Start düngen)
 *   waterHold: 'low' | 'mid' | 'high'              Wasserhaltevermögen (wirkt auf Gießintervall und -menge)
 *   needsCalMag?: true                              z. B. Kokos: CalMag ist Pflicht
 *   structure?: Zusammensetzung/Struktur als Text, bagLiters?: übliche Sackgröße, note?, source?, checked?, custom?
 * }
 */

export const SUB_MEDIA = { soil: 'Erde', mix: 'Erde + Perlite', coco: 'Kokos', hydro: 'Hydro' };
export const SUB_GROUPS = { cannabis: 'Cannabis-Erden', garden: 'Garten-Erden' };
export const WATER_HOLD = {
  low: { label: 'niedrig (luftig, trocknet schnell)', interval: 0.85, amount: 0.9 },
  mid: { label: 'mittel', interval: 1, amount: 1 },
  high: { label: 'hoch (speichert viel Wasser)', interval: 1.15, amount: 1.05 },
};

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
const rangeOf = (r) => {
  if (!Array.isArray(r) || r.length < 1) return null;
  const a = num(r[0]);
  const b = num(r[1] ?? r[0]);
  return Number.isNaN(a) || Number.isNaN(b) || a < 0 || b < a ? null : [a, b];
};

/** Prüft/bereinigt einen Erden-Eintrag; wirft bei Pflichtfehlern. */
export function normalizeSubstrate(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Kein Objekt');
  const id = String(raw.id ?? '').trim();
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`Ungültige id „${id}“ (nur a–z, 0–9, -)`);
  const name = String(raw.name ?? '').trim();
  if (!name) throw new Error(`${id}: name fehlt`);
  const medium = SUB_MEDIA[raw.medium] ? raw.medium : 'soil';
  const weeks = num(raw.preFeedWeeks ?? 0);
  if (Number.isNaN(weeks) || weeks < 0 || weeks > 12) throw new Error(`${name}: preFeedWeeks muss zwischen 0 und 12 liegen`);
  const ph = rangeOf(raw.ph);
  const bag = num(raw.bagLiters);
  return {
    id, name,
    brand: String(raw.brand ?? '').trim(),
    medium,
    group: raw.group === 'garden' ? 'garden' : 'cannabis',
    ...(ph ? { ph } : {}),
    preFeedWeeks: Math.round(weeks * 2) / 2,
    waterHold: WATER_HOLD[raw.waterHold] ? raw.waterHold : 'mid',
    ...(raw.needsCalMag || medium === 'coco' ? { needsCalMag: true } : {}),
    ...(raw.structure ? { structure: String(raw.structure).trim() } : {}),
    ...(bag > 0 ? { bagLiters: bag } : {}),
    ...(raw.note ? { note: String(raw.note).trim() } : {}),
    ...(raw.source ? { source: String(raw.source).trim() } : {}),
    ...(raw.checked ? { checked: String(raw.checked) } : {}),
    ...(raw.custom ? { custom: true } : {}),
  };
}

export function normalizeSubstrateList(list) {
  return (Array.isArray(list) ? list : []).flatMap((raw) => { try { return [normalizeSubstrate(raw)]; } catch { return []; } });
}

/** Eigene Einträge überlagern gleichnamige (gleiche id) Katalogeinträge. */
export function mergeSubstrates(base, custom) {
  const ids = new Set(custom.map((s) => s.id));
  return [...custom.map((s) => ({ ...s, custom: true })), ...base.filter((s) => !ids.has(s.id))];
}

export const substrateLabel = (s) => `${s.brand ? `${s.brand} ` : ''}${s.name}`;

export const matchesQuery = (s, q) => {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  return `${s.brand} ${s.name} ${SUB_MEDIA[s.medium]} ${s.structure ?? ''} ${s.note ?? ''}`.toLowerCase().includes(t);
};

/**
 * Gießfaktoren einer konkreten Erde auf die Grundwerte des Mediums:
 * Ergebnis { interval, amount } (Faktoren, 1 = unverändert).
 */
export function waterFactors(item) {
  const h = WATER_HOLD[item?.waterHold] ?? WATER_HOLD.mid;
  return { interval: h.interval, amount: h.amount };
}

/**
 * Düngefaktor einer vorgedüngten Erde nach Pflanzenalter:
 *  - in den ersten `preFeedWeeks` Wochen 0 (Erde versorgt die Pflanze),
 *  - in der Woche danach 0,5 (sanfter Einstieg), danach 1.
 * Ohne Erde oder ohne Vordüngung immer 1. Ergebnis { factor, weeksLeft, week }.
 */
export function preFeedFactor(item, ageDays) {
  const weeks = item?.preFeedWeeks ?? 0;
  if (!(weeks > 0) || !Number.isFinite(ageDays)) return { factor: 1, weeksLeft: 0 };
  const week = ageDays / 7;
  if (week < weeks) return { factor: 0, weeksLeft: Math.ceil((weeks - week) * 2) / 2 };
  if (week < weeks + 1) return { factor: 0.5, weeksLeft: 0, ramp: true };
  return { factor: 1, weeksLeft: 0 };
}

/* ---------------- Topfempfehlung / Umtopfen ---------------- */

/** Pflanzen, für die es eine Topfempfehlung gibt (Endtopf in Litern). */
const POT_FINAL = { cannabis: [11, 19], tomato: [10, 20], pepper: [7, 12], chili: [5, 10], cucumber: [10, 15] };
const START_PHASES = ['sprout', 'seedling', 'emerge'];
const EARLY_PHASES = ['young'];

/**
 * Empfohlene Topfgröße [min, max] Liter für Pflanzenart, Phase und Autoflower-Status.
 * Photoperiodische Cannabis: Keimling 0,5–1 l, Jungpflanze 3–5 l, danach Endtopf.
 * Autoflower: möglichst direkt im Endtopf (Umtopfen bremst die kurze Wachstumszeit).
 * Ergebnis null, wenn für die Art nichts hinterlegt ist.
 */
export function potAdvice({ typeId, phaseId, isAuto = false }) {
  const fin = POT_FINAL[typeId];
  if (!fin) return null;
  if (typeId === 'cannabis' && isAuto) {
    return START_PHASES.includes(phaseId) ? { range: [0.3, 1], final: [9, 15], note: 'Autoflower: Keimling im kleinen Anzuchttopf, nach 1–2 Wochen direkt in den Endtopf.' }
      : { range: [9, 15], final: [9, 15], note: 'Autoflower gehört in den Endtopf (9–15 l); späteres Umtopfen kostet Wachstum.' };
  }
  if (START_PHASES.includes(phaseId)) return { range: [0.3, 1], final: fin, note: 'Keimling: kleiner Anzuchttopf (0,3–1 l), damit die Erde nicht dauerhaft nass bleibt.' };
  if (EARLY_PHASES.includes(phaseId)) return { range: [Math.min(3, fin[0]), Math.min(5, fin[0])], final: fin, note: 'Jungpflanze: 3–5 l reichen, in den Endtopf umtopfen, sobald der Topf durchwurzelt ist.' };
  return { range: fin, final: fin, note: `Ab Wachstum ist der Endtopf (${fin[0]}–${fin[1]} l) sinnvoll.` };
}

/** Umtopf-Hinweis: null, wenn alles passt oder keine Topfgröße bekannt ist. */
export function repotHint({ typeId, phaseId, isAuto, potLiters }) {
  const liters = Number(potLiters);
  const adv = potAdvice({ typeId, phaseId, isAuto });
  if (!adv || !(liters > 0)) return null;
  if (liters < adv.range[0] * 0.8) return { kind: 'repot', text: `Topf (${fmtL(liters)}) ist für diese Phase klein – ${adv.note} Empfohlen: ${fmtL(adv.range[0])}–${fmtL(adv.range[1])}.` };
  if (liters > adv.range[1] * 1.6) return { kind: 'big', text: `Topf (${fmtL(liters)}) ist für diese Phase sehr groß – Staunässe-Gefahr, sparsam und nur um den Stamm gießen. Empfohlen: ${fmtL(adv.range[0])}–${fmtL(adv.range[1])}.` };
  return null;
}

const fmtL = (v) => `${(Math.round(v * 10) / 10).toLocaleString('de-DE')} l`;

/* ---------------- Mischrechner ---------------- */

/**
 * Erdmischung berechnen.
 * input: { potLiters, pots, parts: [{ name, pct }], bagLiters?, reserve? (Zuschlag in %, Standard 10) }
 * Ergebnis: { total, rows: [{ name, pct, liters, bags? }], pctSum, warnings[] }
 */
export function mixPlan({ potLiters, pots = 1, parts = [], bagLiters = null, reserve = 10 }) {
  const warnings = [];
  const L = num(potLiters);
  const n = Math.max(1, Math.round(num(pots) || 1));
  const valid = parts.map((p) => ({ name: String(p.name ?? '').trim(), pct: num(p.pct) })).filter((p) => p.name && p.pct > 0);
  const pctSum = Math.round(valid.reduce((s, p) => s + p.pct, 0) * 10) / 10;
  if (!(L > 0)) return { total: 0, rows: [], pctSum, warnings: ['Bitte die Topfgröße eingeben.'] };
  if (!valid.length) return { total: 0, rows: [], pctSum, warnings: ['Bitte mindestens eine Komponente mit Anteil eintragen.'] };
  if (Math.abs(pctSum - 100) > 0.5) warnings.push(`Die Anteile ergeben ${pctSum.toLocaleString('de-DE')} % statt 100 % – die Mengen werden auf 100 % umgerechnet.`);
  const total = Math.round(L * n * (1 + Math.max(0, num(reserve) || 0) / 100) * 10) / 10;
  const bag = num(bagLiters);
  const rows = valid.map((p) => {
    const liters = Math.round(((total * p.pct) / pctSum) * 10) / 10;
    return { name: p.name, pct: p.pct, liters, ...(bag > 0 ? { bags: Math.ceil(liters / bag - 1e-9) } : {}) };
  });
  const perlite = valid.find((p) => /perlit/i.test(p.name));
  if (perlite && (perlite.pct / pctSum) > 0.4) warnings.push('Über 40 % Perlite: Die Mischung trocknet sehr schnell aus – eher wie ein Hydro-Medium gießen.');
  return { total, rows, pctSum, warnings };
}
