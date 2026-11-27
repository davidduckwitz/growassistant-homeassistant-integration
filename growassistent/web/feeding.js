/**
 * feeding.js – Reine Logik für Dünger-Katalog und Düngeplan (kein DOM, kein Speicher).
 *
 * Dünger: {
 *   id, brand, name, kind, form ('liquid'|'powder'), group ('cannabis'|'garden'),
 *   plants: ['cannabis', 'tomato', …] | ['*'] | ['@garden'],   Pflanzenarten ('@garden' = alle außer Cannabis)
 *   media:  ['soil','coco','hydro'],                 Substrate (Erde+Perlite zählt als Erde)
 *   npk?: [N, P, K],
 *   dose: { seedling?, veg?, flower?, flush?, all? } je [min, max] pro Liter Gießwasser (0 = nicht verwenden)
 *   unit: 'ml' | 'g',
 *   ecPer?: EC-Beitrag in mS/cm je ml (g) pro Liter – damit lässt sich die erwartete EC der Nährlösung schätzen
 *   dropMl?: ml je Tropfen (Standard 0,05 ml), cap?: { ml, label } Messkappe/Deckel des Herstellers,
 *   freq?: Anwendungshäufigkeit als Text, note?, source? (URL/Domain), checked?: 'JJJJ-MM-TT' (Datum der Prüfung gegen Herstellerangabe), image?, custom?
 * }
 */

import { preFeedFactor, substrateLabel } from './substrates.js';
import { calmagFactor } from './water.js';

export const FERT_KINDS = {
  base: { label: 'Basisdünger', icon: 'flask-conical', order: 2 },
  booster: { label: 'Blüte-Booster', icon: 'flower-2', order: 3 },
  root: { label: 'Wurzel', icon: 'sprout', order: 1 },
  calmag: { label: 'CalMag', icon: 'atom', order: 0 },
  additive: { label: 'Zusatz', icon: 'droplets', order: 4 },
  organic: { label: 'Organisch', icon: 'leaf', order: 2 },
  ph: { label: 'pH-Korrektur', icon: 'beaker', order: 9 },
};
export const FERT_GROUPS = { cannabis: 'Cannabis-Marken', garden: 'Garten-Marken' };
export const MEDIA = { soil: 'Erde', coco: 'Kokos', hydro: 'Hydro' };
export const STAGES = { seedling: 'Keimling', veg: 'Wachstum', flower: 'Blüte', flush: 'Spülen' };
export const STRENGTH = {
  auto: { label: 'Automatisch (nach Sorte)', pick: null },
  low: { label: 'Sanft (Minimum)', pick: ([a]) => a },
  mid: { label: 'Standard (Mitte)', pick: ([a, b]) => (a + b) / 2 },
  high: { label: 'Kräftig (Maximum)', pick: ([, b]) => b },
};
export const DROP_ML = 0.05; // 20 Tropfen ≈ 1 ml

/** Phase der Pflanze → Düngephase; null = in dieser Phase wird nicht gedüngt (Ernte, Trocknen). */
export function stageOf(typeId, phaseId) {
  if (!phaseId) return null;
  if (phaseId === 'flush') return 'flush';
  if (/^flower|^fruit$|^ripen$/.test(phaseId)) return 'flower';
  if (['seedling', 'sprout', 'emerge'].includes(phaseId)) return 'seedling';
  if (phaseId === 'root') return typeId === 'strawberry' ? 'seedling' : 'veg';
  if (['young', 'veg', 'head', 'runner'].includes(phaseId)) return 'veg';
  return null; // harvest, dry
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
const range = (r) => {
  if (!Array.isArray(r) || r.length < 1) return null;
  const a = num(r[0]);
  const b = num(r[1] ?? r[0]);
  return Number.isNaN(a) || Number.isNaN(b) || a < 0 || b < a ? null : [a, b];
};

/** Prüft/bereinigt einen Dünger-Eintrag; wirft bei Pflichtfehlern. */
export function normalizeFertilizer(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Kein Objekt');
  const id = String(raw.id ?? '').trim();
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`Ungültige id „${id}“ (nur a–z, 0–9, -)`);
  const name = String(raw.name ?? '').trim();
  if (!name) throw new Error(`${id}: name fehlt`);
  const unit = raw.unit === 'g' ? 'g' : 'ml';
  const dose = {};
  for (const key of ['seedling', 'veg', 'flower', 'flush', 'all']) {
    const r = range(raw.dose?.[key]);
    if (r) dose[key] = r;
  }
  if (!Object.keys(dose).length) throw new Error(`${name}: keine Dosierung angegeben`);
  const media = (Array.isArray(raw.media) ? raw.media : []).filter((m) => MEDIA[m]);
  const plants = (Array.isArray(raw.plants) ? raw.plants : ['*']).map(String);
  const npk = Array.isArray(raw.npk) && raw.npk.length === 3 && raw.npk.every((v) => Number.isFinite(Number(v))) ? raw.npk.map(Number) : null;
  const dropMl = num(raw.dropMl) > 0 ? num(raw.dropMl) : null;
  const cap = raw.cap && num(raw.cap.ml) > 0 ? { ml: num(raw.cap.ml), label: String(raw.cap.label ?? 'Kappe').slice(0, 20) } : null;
  return {
    id, name, brand: String(raw.brand ?? '').trim(),
    kind: FERT_KINDS[raw.kind] ? raw.kind : 'base',
    form: raw.form === 'powder' ? 'powder' : 'liquid',
    group: raw.group === 'cannabis' ? 'cannabis' : 'garden',
    plants: plants.length ? plants : ['*'],
    media: media.length ? media : ['soil', 'coco', 'hydro'],
    npk, dose, unit, ...(num(raw.ecPer) > 0 ? { ecPer: num(raw.ecPer) } : {}), ...(dropMl ? { dropMl } : {}), ...(cap ? { cap } : {}),
    ...(raw.freq ? { freq: String(raw.freq) } : {}),
    ...(raw.note ? { note: String(raw.note) } : {}),
    ...(raw.source ? { source: String(raw.source) } : {}),
    ...(raw.checked ? { checked: String(raw.checked) } : {}),
    ...(typeof raw.image === 'string' && raw.image ? { image: raw.image } : {}),
    ...(raw.custom ? { custom: true } : {}),
  };
}

export const normalizeFertilizerList = (list) => (Array.isArray(list) ? list : []).flatMap((f) => {
  try { return [normalizeFertilizer(f)]; } catch { return []; }
});

/** Katalog = mitgelieferte Dünger, überlagert von eigenen (gleiche id überschreibt). */
export function mergeCatalog(base, custom) {
  const ids = new Set(custom.map((f) => f.id));
  return [...custom.map((f) => ({ ...f, custom: true })), ...base.filter((f) => !ids.has(f.id))];
}

const substrateMedium = (substrate) => (substrate === 'coco' ? 'coco' : substrate === 'hydro' ? 'hydro' : 'soil');

/** plants: ['*'] = alle Arten, ['@garden'] = alle außer Cannabis, sonst Artenliste. */
export const fitsPlant = (f, typeId) => f.plants.includes('*') || f.plants.includes(typeId) || (f.plants.includes('@garden') && typeId !== 'cannabis');

/** Dosierungsbereich [min, max] eines Düngers in einer Düngephase (null = nicht vorgesehen). */
export function doseFor(f, stage) {
  return f.dose[stage] ?? f.dose.all ?? null;
}

/** Menge in praktischen Einheiten: ml/g, Tropfen und Messkappen (je nach Möglichkeit). */
export function describeAmount(f, perLiter) {
  const out = { perLiter, unit: f.unit };
  if (f.unit === 'ml') {
    const drop = f.dropMl ?? DROP_ML;
    if (perLiter > 0 && perLiter <= 2) out.drops = Math.max(1, Math.round(perLiter / drop));
    if (f.cap && perLiter > 0) out.caps = perLiter / f.cap.ml;
  }
  return out;
}

export const fmtNum = (v, digits = 1) => (Math.round(v * 10 ** digits) / 10 ** digits).toLocaleString('de-DE', { maximumFractionDigits: digits });

export function fmtAmount(f, perLiter) {
  const d = describeAmount(f, perLiter);
  const parts = [`${fmtNum(perLiter, perLiter < 1 ? 2 : 1)} ${f.unit}/l`];
  if (d.drops) parts.push(`≈ ${d.drops} Tropfen/l`);
  if (d.caps) parts.push(d.caps >= 0.5 ? `≈ ${fmtNum(d.caps, 2)} ${f.cap.label}/l` : `≈ ${fmtNum(d.caps * 10, 1)} ${f.cap.label} je 10 l`);
  return parts.join(' · ');
}

export const fmtRange = (f, r) => (r[0] === r[1] ? `${fmtNum(r[0], 2)} ${f.unit}/l` : `${fmtNum(r[0], 2)}–${fmtNum(r[1], 2)} ${f.unit}/l`);

/**
 * Düngeplan für 1 Liter Gießwasser.
 * input: { selected: [Dünger], typeId, phaseId, substrate, strength ('low'|'mid'|'high'), waterMl? (Gießmenge je Gabe),
 *          substrateItem? (Erde aus dem Katalog), ageDays? (Alter der Pflanze; für vorgedüngte Erden),
 *          water? (Wasserprofil: hartes Wasser bringt Calcium/Magnesium mit → CalMag-Dosis sinkt) }
 * Ergebnis: { stage, rows[], skipped[], warnings[], steps[] }
 *   row: { fert, range, perLiter, amountLabel, rangeLabel, perWatering? (Menge für waterMl) }
 */
export function feedingPlan({ selected, typeId, phaseId, substrate, strength = 'mid', feedingNeed = null, waterMl = null, substrateItem = null, ageDays = null, water = null, ecRange = null }) {
  const stage = stageOf(typeId, phaseId);
  const medium = substrateMedium(substrate);
  // „Automatisch“: Düngebedarf der Sorte (leicht/mittel/stark) bestimmt, wo im Dosisbereich gestartet wird
  const resolved = strength === 'auto' ? ({ light: 'low', heavy: 'high' }[feedingNeed] ?? 'mid') : strength;
  const pick = (STRENGTH[resolved] ?? STRENGTH.mid).pick;
  const rows = [];
  const skipped = [];
  const warnings = [];

  if (!stage) return { stage, rows, skipped, warnings: ['In dieser Phase wird nicht gedüngt.'], steps: [] };

  // Vorgedüngte Erde: anfangs gar nicht, dann eine Woche mit halber Dosis düngen
  const pre = preFeedFactor(substrateItem, ageDays);
  if (pre.factor === 0 && stage !== 'flush') {
    const label = substrateLabel(substrateItem);
    return { stage, rows, skipped, warnings: [`${label} ist vorgedüngt: in den ersten ${substrateItem.preFeedWeeks} Wochen nur Wasser (noch ca. ${fmtNum(pre.weeksLeft, 1)} Wochen). Zu frühes Düngen verbrennt die Wurzeln.`], steps: [], preFeed: pre };
  }

  for (const f of selected) {
    if (!fitsPlant(f, typeId)) { skipped.push({ fert: f, reason: 'nicht für diese Pflanzenart vorgesehen' }); continue; }
    if (!f.media.includes(medium)) { skipped.push({ fert: f, reason: `nicht für ${MEDIA[medium]} geeignet` }); continue; }
    const r = doseFor(f, stage);
    if (!r || r[1] === 0) { skipped.push({ fert: f, reason: `in der Phase „${STAGES[stage]}“ nicht vorgesehen` }); continue; }
    const cm = f.kind === 'calmag' ? calmagFactor(water) : 1;
    if (cm === 0) { skipped.push({ fert: f, reason: 'Leitungswasser ist sehr hart – CalMag nicht nötig' }); continue; }
    const perLiter = pick(r) * pre.factor * cm;
    const row = { fert: f, range: r, perLiter, amountLabel: fmtAmount(f, perLiter), rangeLabel: fmtRange(f, r) };
    if (waterMl > 0) {
      const total = (perLiter * waterMl) / 1000;
      row.perWatering = `${fmtNum(total, total < 1 ? 2 : 1)} ${f.unit}`;
    }
    rows.push(row);
  }

  if (rows.some((r) => r.fert.kind === 'calmag') && calmagFactor(water) === 0.5) warnings.push('Hartes Leitungswasser: CalMag nur mit halber Dosis.');
  if (pre.ramp) warnings.push(`Übergang nach der Vordüngung von ${substrateLabel(substrateItem)}: eine Woche mit halber Dosis, dann volle Menge.`);
  if (substrateItem?.needsCalMag && rows.length && !rows.some((r) => r.fert.kind === 'calmag')) warnings.push(`${substrateLabel(substrateItem)} enthält kaum Calcium/Magnesium: ein CalMag-Produkt gehört in jeden Gießgang (im Katalog auswählen).`);

  // Mehrere Basisdünger gleichzeitig → Gefahr der Überdüngung
  const bases = rows.filter((r) => ['base', 'organic'].includes(r.fert.kind));
  if (bases.length > 1) warnings.push(`Mehrere Basisdünger gewählt (${bases.map((r) => r.fert.name).join(', ')}). Meist genügt eine Linie – Vorschlag: nur „${bases[0].fert.name}“ behalten und „${bases.slice(1).map((r) => r.fert.name).join('“, „')}“ abwählen, sonst droht Überdüngung.`);
  if (rows.length >= 4) warnings.push('Viele Produkte gleichzeitig: Mit der halben Dosis der Zusätze anfangen und die Pflanze beobachten.');
  if (rows.some((r) => r.perLiter >= r.range[1] * 0.99 && r.range[1] > r.range[0])) warnings.push('Höchstdosis gewählt: nur bei kräftigen, hungrigen Pflanzen; sonst droht Nährstoffbrand.');

  // Vorgedüngte Erde ohne Katalogeintrag: übliche Fertigerde reicht für etwa 2–4 Wochen
  if (!substrateItem && medium === 'soil' && stage === 'seedling' && rows.length) warnings.push('Fertige Blumenerde ist meist vorgedüngt (2–4 Wochen): im Keimlingsstadium eher nur Wasser oder die halbe Dosis. Mit der Erde aus dem Katalog berechnet die App das genau.');
  if (stage === 'flush' && medium === 'soil' && rows.length === 0) warnings.push('In Erde ist Spülen meist nur bei Salzaufbau nötig (Ablauf-EC deutlich über der Gieß-EC) – bei organischer Düngung genügt klares Wasser in den letzten Tagen.');

  // Erwartete EC der Nährlösung (nur mit hinterlegtem EC-Beitrag je Dünger) gegen das Ziel
  const ec = expectedEc(rows, water?.ec ?? 0);
  if (ec != null && ecRange) {
    if (ec > ecRange[1] + 0.2) warnings.push(`Erwartete EC ${fmtNum(ec, 2)} mS/cm liegt über dem Ziel (${ecRange[0]}–${ecRange[1]}): Dosis senken, nach dem Mischen messen.`);
    else if (ec < ecRange[0] - 0.2) warnings.push(`Erwartete EC ${fmtNum(ec, 2)} mS/cm liegt unter dem Ziel (${ecRange[0]}–${ecRange[1]}): ggf. Dosis erhöhen, nach dem Mischen messen.`);
  }

  // Reihenfolge beim Ansetzen: CalMag → Wurzel → Basis → Booster → Zusatz → pH zuletzt
  const steps = [...rows].sort((a, b) => FERT_KINDS[a.fert.kind].order - FERT_KINDS[b.fert.kind].order).map((r) => r.fert.id);
  return { stage, rows, skipped, warnings, steps, expectedEc: ec };
}

/** Geschätzte EC der Nährlösung: Leitungswasser-EC + Summe der Dünger-Beiträge; null, wenn für einen Dünger kein EC-Beitrag hinterlegt ist. */
export function expectedEc(rows, waterEc = 0) {
  if (!rows.length || rows.some((r) => !(r.fert.ecPer > 0))) return null;
  return Math.round((waterEc + rows.reduce((n, r) => n + r.perLiter * r.fert.ecPer, 0)) * 100) / 100;
}

/** Suchtext: Marke, Name, Art. */
export const matchesQuery = (f, q) => {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return `${f.brand} ${f.name} ${FERT_KINDS[f.kind].label} ${f.note ?? ''}`.toLowerCase().includes(s);
};

/**
 * Verbrauch einer Düngung in ml/g: Summe aus Menge pro Liter × Gießwasser (ml) je Dünger.
 * Ergebnis: { [id]: Menge } – leer, wenn die Gießmenge unbekannt ist.
 */
export function consumption(rows, waterMl) {
  const used = {};
  if (!(waterMl > 0)) return used;
  for (const r of rows) used[r.fert.id] = (r.perLiter * waterMl) / 1000;
  return used;
}

/** Wie viele Gaben der Vorrat noch reicht (null = unbekannt). */
export const dosesLeft = (stock, perDose) => (Number.isFinite(stock) && perDose > 0 ? Math.floor(stock / perDose) : null);
