/**
 * tasks.mjs – Aufgaben einer Pflanze für heute und „Erledigt“ eintragen, ohne Ein-/Ausgabe (testbar).
 *
 * Nachbau der Aufgaben-Engine aus web/app.js (dort mit DOM und globalem Zustand verwoben):
 *   rulesFor, waterPlan (nur das Intervall), dueInfo/shiftOf, tasksToday, toggleTask/markDone
 * Die Bausteine dahinter kommen unverändert aus web/: Pflanzenregeln (db.js), Gießintervall (water.js),
 * Erden (substrates.js). Bei Änderungen an diesen Stellen in app.js hier mitziehen (Tests: tests/tasks.test.mjs).
 */
import { waterSchedule } from '../../web/water.js';
import { waterFactors, mergeSubstrates, normalizeSubstrateList } from '../../web/substrates.js';
import { CLIMATE_MAX_AGE } from '../../web/advisor.js';
import { profileOf } from '../../web/db.js';
import { ruleApplies } from '../../web/training.js';
import { getStatus, isValidPlant, toISO } from './logic.mjs';

/** wie LOG_LIMIT in app.js */
const LOG_LIMIT = 30;
/** wie SUBSTRATES / POT_TYPES in app.js (nur das Intervall zählt für die Fälligkeit) */
const SUBSTRATE_INTERVAL = { soil: 1, mix: 0.8, coco: 0.5, hydro: 0.2 };
const POT_INTERVAL = { plastic: 1, fabric: 0.8, clay: 0.85 };
const DEFAULT_SUBSTRATE = 'soil';

const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (iso, n) => { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
const utc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86_400_000);
const maxISO = (a, b) => (a > b ? a : b);
const lightLabel = (light) => `${light.on}/${light.off}`;

/**
 * Umgebung für die Berechnung.
 * @param {object} snap  Snapshot (plants, devices, taskLog, calendar, settings)
 * @param {object} readings  { deviceId: { metric: { value, ts } } }
 * @param {Array} baseSubstrates  Rohdaten aus web/data/substrates.json
 */
export function taskContext(snap, readings, baseSubstrates, now = new Date()) {
  const catalog = mergeSubstrates(normalizeSubstrateList(baseSubstrates), normalizeSubstrateList(snap.settings?.substrates?.custom));
  return { snap, readings, catalog, now, today: toISO(now) };
}

/** Temperatur/Luftfeuchte am Ort der Pflanze (wie plantClimate in app.js). */
function plantClimate(plant, ctx) {
  if (!plant.locationId) return null;
  const devs = (ctx.snap.devices ?? []).filter((d) => d.locationId === plant.locationId);
  const latest = (metric) => {
    let best = null;
    for (const d of devs) {
      const r = ctx.readings[d.id]?.[metric];
      if (r && (!best || r.ts > best.ts)) best = r;
    }
    return best;
  };
  const fresh = (r) => (r && ctx.now.getTime() - r.ts < CLIMATE_MAX_AGE ? r.value : null);
  const temp = fresh(latest('temperature'));
  const hum = fresh(latest('humidity'));
  return temp == null && hum == null ? null : { temp, hum };
}

/** Gießintervall in Tagen (wie waterPlan(...).every in app.js); null = in dieser Phase nicht gießen. */
export function waterEvery(plant, phase, ctx) {
  if (!phase?.waterEvery) return null;
  const item = plant.substrateId ? ctx.catalog.find((s) => s.id === plant.substrateId) ?? null : null;
  const medium = item?.medium ?? plant.substrate;
  const baseInterval = SUBSTRATE_INTERVAL[medium] ?? SUBSTRATE_INTERVAL[DEFAULT_SUBSTRATE];
  const interval = item ? baseInterval * waterFactors(item).interval : baseInterval;
  const liters = Number(plant.potLiters);
  const day = daysBetween(plant.germDate, ctx.today);
  const progress = day >= phase.startDay && day < phase.endDay ? (day - phase.startDay) / Math.max(1, phase.endDay - phase.startDay) : 0.5;
  return waterSchedule({
    baseEvery: phase.waterEvery, substrateInterval: interval, potInterval: POT_INTERVAL[plant.potType] ?? POT_INTERVAL.plastic,
    liters: liters > 0 ? liters : null, climate: plantClimate(plant, ctx), lightHours: phase.light?.on, phaseId: phase.id, progress,
    medium: medium ?? DEFAULT_SUBSTRATE,
  }).every;
}

/** Alle in der aktuellen Phase gültigen Aufgabenregeln (wie rulesFor in app.js, ohne Detailtexte). */
export function rulesFor(plant, status, ctx) {
  const { type, phase } = status;
  if (!phase) return [];
  const rules = [];
  if (phase.triggerOverdue) {
    const next = phase.triggerOverdue;
    rules.push({ id: `trigger-${next.id}`, title: next.triggerTask, once: true, priority: 'high', triggerField: next.trigger });
  }
  if (phase.waterEvery) rules.push({ id: 'water', title: type.waterTitle, every: waterEvery(plant, phase, ctx) });
  for (const t of type.tasks) {
    if (t.phases && !t.phases.includes(phase.id)) continue;
    if (!ruleApplies(plant, t)) continue; // Topping/LST/Mainlining nur, wenn für die Pflanze gewählt (web/training.js)
    rules.push({ ...t, title: t.title.replace('{light}', lightLabel(phase.light)) });
  }
  return rules;
}

const historyOf = (snap, plantId, ruleId) => snap.taskLog?.[plantId]?.[ruleId] ?? [];

function shiftOf(snap, plantId, ruleId, base, last) {
  const list = snap.calendar?.shifts?.[`${plantId}|${ruleId}`];
  return list?.find((a) => Math.abs(daysBetween(a.orig, base)) <= a.half && (last ?? '') < a.date) ?? null;
}

/** Fälligkeit einer Regel (wie dueInfo in app.js). */
function dueDate(snap, plant, rule, status, last) {
  const phaseStartISO = status.phase ? addDays(plant.germDate, status.phase.startDay) : null;
  const createdAt = plant.createdAt ?? plant.germDate;
  if (rule.once) return last ? null : maxISO(phaseStartISO, createdAt);
  const base = last ? addDays(last, rule.every) : maxISO(phaseStartISO, createdAt);
  return shiftOf(snap, plant.id, rule.id, base, last)?.date ?? base;
}

/** Aufgaben einer Pflanze für heute, inkl. heute erledigter (wie tasksToday in app.js). */
export function tasksToday(plant, ctx) {
  if (!isValidPlant(plant)) return [];
  const { today, snap } = ctx;
  const status = getStatus(plant, today);
  const out = [];
  for (const rule of rulesFor(plant, status, ctx)) {
    const last = historyOf(snap, plant.id, rule.id).at(-1);
    const base = { plantId: plant.id, ruleId: rule.id, title: rule.title, priority: rule.priority ?? 'normal' };
    if (last === today) { out.push({ ...base, done: true, overdueDays: 0 }); continue; }
    const due = dueDate(snap, plant, rule, status, last);
    if (due && due <= today) out.push({ ...base, done: false, overdueDays: rule.every === 1 ? 0 : daysBetween(due, today) });
  }
  return out;
}

/**
 * „Erledigt“ für heute eintragen (wie markDone + toggleTask in app.js, aber nie rückgängig).
 * Liefert einen neuen Snapshot; null, wenn es die Aufgabe heute nicht gibt oder sie schon erledigt ist.
 */
export function markDone(snap, plantId, ruleId, ctx) {
  const plant = (snap.plants ?? []).find((p) => p.id === plantId);
  if (!plant) return null;
  const task = tasksToday(plant, ctx).find((t) => t.ruleId === ruleId);
  if (!task || task.done) return null;
  const iso = ctx.today;
  const next = structuredClone(snap);
  next.taskLog ??= {};
  const hist = ((next.taskLog[plantId] ??= {})[ruleId] ??= []);
  next.calendar ??= {};
  next.calendar.shifts ??= {};
  const key = `${plantId}|${ruleId}`;
  if (next.calendar.shifts[key]) {
    const rest = next.calendar.shifts[key].filter((a) => iso < addDays(a.orig, -a.half) && a.date > iso);
    if (rest.length) next.calendar.shifts[key] = rest; else delete next.calendar.shifts[key];
  }
  hist.push(iso);
  hist.sort();
  if (hist.length > LOG_LIMIT) hist.splice(0, hist.length - LOG_LIMIT);
  const triggerField = profileOf(plant).phases.find((ph) => `trigger-${ph.id}` === ruleId)?.trigger;
  if (triggerField) {
    const p = next.plants.find((x) => x.id === plantId);
    p[triggerField] = iso;
  }
  return next;
}
