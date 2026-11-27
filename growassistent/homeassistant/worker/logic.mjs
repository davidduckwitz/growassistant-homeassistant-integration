/**
 * logic.mjs – Entscheidungen des Hintergrund-Dienstes, ohne Ein-/Ausgabe (testbar).
 *
 * Die Regeln selbst kommen unverändert aus der Oberfläche (`web/automation.js`, `web/db.js`).
 * Nachgebaut ist nur der Ablauf, der in der Desktop-App in `web/app.js` steckt (dort mit DOM verwoben):
 *   pollDevices / pollDevice     → isPolled, readingValues
 *   runAutomations               → planAutomations
 *   getStatus / recommendedLight → getStatus, recommendedLight
 * Bei Änderungen an diesen Stellen in app.js hier mitziehen (Tests: homeassistant/tests/worker.test.mjs).
 */
import { PLANT_TYPES, profileOf, setStrains, normalizeStrain } from '../../web/db.js';
import { evaluate, targetOf } from '../../web/automation.js';

/** Treiber, deren Geräte der Dienst selbst abfragt (wie `DRIVERS[…].live` in app.js, ohne USB-Kamera). */
export const POLLED_DRIVERS = ['tuya', 'homeassistant'];
/** wie AUTO_RETRY_MS in app.js */
export const AUTO_RETRY_MS = 5 * 60_000;

export const isPolled = (d) => Boolean(d && POLLED_DRIVERS.includes(d.driver) && d.kind !== 'camera');

/** Zahlenwerte aus `device_read` (Kamerabilder werden nicht gespeichert). */
export function readingValues(readings) {
  const values = {};
  for (const r of readings ?? []) if (typeof r?.value === 'number' && Number.isFinite(r.value)) values[r.metric] = r.value;
  return values;
}

/** Messwerte als Einträge für `append_readings`. */
export const readingEntries = (deviceId, values, ts) =>
  Object.entries(values).map(([metric, value]) => ({ deviceId, ts, metric, value }));

/* ---------------- Sorten ---------------- */

const normalizeStrainList = (list) => (Array.isArray(list) ? list : []).flatMap((s) => {
  try { return [normalizeStrain(s)]; } catch { return []; }
});

/** Sorten-Registry wie in app.js setzen (Basis aus der Datenbank, eigene aus dem Snapshot). */
export const applyStrains = (records, custom) => setStrains(normalizeStrainList(records), normalizeStrainList(custom));

/* ---------------- Wachstum (wie app.js) ---------------- */

const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86_400_000);

const validPlant = (p) => p && PLANT_TYPES[p.type] && /^\d{4}-\d{2}-\d{2}$/.test(p.germDate ?? '');

function buildSchedule(plant, day) {
  const schedule = [];
  let cursor = 0;
  for (const phase of profileOf(plant).phases) {
    let start = cursor;
    const prev = schedule.at(-1);
    if (phase.trigger && prev) {
      const triggerDate = plant[phase.trigger];
      if (triggerDate) {
        start = Math.max(prev.startDay + 1, daysBetween(plant.germDate, triggerDate));
      } else if (day >= start) {
        prev.triggerOverdue = phase;
        start = day + 1;
      }
      prev.endDay = start;
    }
    schedule.push({ ...phase, startDay: start, endDay: start + phase.days });
    cursor = start + phase.days;
  }
  return schedule;
}

/** Aktuelle Phase einer Pflanze an einem Tag (wie getStatus in app.js). */
export function getStatus(plant, iso) {
  const day = daysBetween(plant.germDate, iso);
  const schedule = buildSchedule(plant, day);
  const totalDays = schedule.at(-1)?.endDay ?? 0;
  return {
    type: profileOf(plant),
    day,
    week: day >= 0 ? Math.floor(day / 7) + 1 : 0,
    schedule,
    phase: schedule.find((p) => day >= p.startDay && day < p.endDay) ?? null,
    planned: day < 0,
    finished: day >= totalDays,
    totalDays,
  };
}

export const isValidPlant = validPlant;

/** Empfohlene Lichtdauer am Ort (kürzeste der aktiven Pflanzen) – wie `recommendedLight` in app.js. */
export function recommendedLight(plants, locId, iso) {
  const entries = plants
    .filter((p) => validPlant(p) && p.locationId === locId)
    .map((p) => ({ p, s: getStatus(p, iso) }))
    .filter(({ s }) => s.phase);
  if (!entries.length) return null;
  const lit = entries.filter(({ s }) => s.phase.light.on > 0);
  const pool = lit.length ? lit : entries;
  const values = pool.map(({ s }) => s.phase.light.on);
  const names = pool.map(({ p }) => p.name);
  return {
    hours: Math.min(...values),
    plants: names.length > 3 ? [...names.slice(0, 3), `+${names.length - 3}`] : names,
    conflict: new Set(values).size > 1,
  };
}

/* ---------------- Automatisierungen (wie runAutomations in app.js) ---------------- */

/**
 * Wertet alle Regeln aus.
 * @param {object} snap   Snapshot (plants, locations, devices, automations)
 * @param {object} readings  { deviceId: { metric: { value, ts } } }
 * @param {object} runtime   { [regelId]: { status, desired, cond, lastCmd } } – bleibt zwischen den Läufen erhalten
 * @param {Date} now
 * @returns {{ switches: {rule, device, on, reason}[], lamps: {locationId, hours, start}[] }}
 */
export function planAutomations(snap, readings, runtime, now = new Date()) {
  const devices = snap.devices ?? [];
  const plants = snap.plants ?? [];
  const iso = toISO(now);
  const ctx = {
    now,
    reading: (id, metric) => readings[id]?.[metric] ?? null,
    lightHours: (locId) => recommendedLight(plants, locId, iso),
  };
  const switches = [];
  const lamps = [];
  for (const rule of snap.automations ?? []) {
    const rt = (runtime[rule.id] ??= {});
    if (!rule.enabled) { rt.status = 'pausiert'; rt.desired = null; continue; }
    const dev = devices.find((d) => d.id === targetOf(rule));
    if (!dev) { rt.status = 'Zielgerät nicht gefunden'; rt.desired = null; continue; }

    const res = evaluate(rule, ctx, rt);
    rt.status = res.reason;
    rt.desired = res.on;
    if (res.cond !== undefined) rt.cond = res.cond;

    if (rule.type === 'strain-light' && rule.syncLamp && res.hours != null) {
      const loc = (snap.locations ?? []).find((l) => l.id === rule.locationId);
      if (loc?.lamp && (loc.lamp.hours !== res.hours || loc.lamp.start !== rule.start)) {
        lamps.push({ locationId: loc.id, hours: res.hours, start: rule.start });
      }
    }
    if (res.on == null) continue;

    const cur = readings[dev.id]?.switch;
    const curOn = cur ? cur.value === 1 : null;
    const last = rt.lastCmd;
    const nowMs = now.getTime();
    if (!last && curOn === res.on) { rt.lastCmd = { on: res.on, ts: nowMs }; continue; }
    const driftedLong = last && curOn !== null && curOn !== res.on && nowMs - last.ts > AUTO_RETRY_MS;
    if (last && last.on === res.on && !driftedLong) continue;

    rt.lastCmd = { on: res.on, ts: nowMs };
    switches.push({ rule, device: dev, on: res.on, reason: res.reason });
  }
  return { switches, lamps };
}

/** Snapshot mit übernommenen Lampenzeiten (für den Patch). */
export function withLamps(snap, lamps) {
  if (!lamps.length) return snap;
  const byId = new Map(lamps.map((l) => [l.locationId, l]));
  return {
    ...snap,
    locations: (snap.locations ?? []).map((loc) => {
      const l = byId.get(loc.id);
      return l ? { ...loc, lamp: { ...loc.lamp, hours: l.hours, start: l.start } } : loc;
    }),
  };
}
