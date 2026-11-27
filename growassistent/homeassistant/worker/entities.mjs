/**
 * entities.mjs – Werte der App als Home-Assistant-Entitäten (für Dashboard-Karten), ohne Ein-/Ausgabe (testbar).
 *
 * Geräte in Home Assistant:
 *   „GrowAssistent“      aktive Pflanzen, nächste Ernte, letzte Ernte, Gesamtertrag
 *   je Ort (Growbox)     Temperatur, Luftfeuchte, VPD (Ist/Ziel), Lichtplan, „Licht laut Plan an“, Pflanzen
 *   je Pflanze           Phase, Tag, Woche, Fortschritt, Tage bis zur Ernte, Ernte-Ertrag, offene Aufgaben,
 *                        Knöpfe „Erledigt“ je Aufgabe der aktuellen Phase (nur über MQTT)
 *   Übersicht zusätzlich offene Aufgaben heute (mit Liste)
 *
 * Eine Entität: { key, component: 'sensor'|'binary_sensor'|'button', name, command? (nur Knöpfe), device: { key, name, model }, state,
 *                 unit?, device_class?, state_class?, icon?, attributes? }
 * Der Server macht daraus MQTT-Discovery (bzw. REST-Zustände) – siehe server/src/entities.rs.
 */
import { vpdOf, vpdTargetFor, CLIMATE_MAX_AGE } from '../../web/advisor.js';
import { windowState, validTime } from '../../web/automation.js';
import { profileOf } from '../../web/db.js';
import { getStatus, recommendedLight, isValidPlant, toISO } from './logic.mjs';
import { taskContext, tasksToday, rulesFor } from './tasks.mjs';

/** Schlüssel nur aus a–z, 0–9 und _ (für Entity-IDs und MQTT-Themen). */
export const slug = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'x';

const round = (v, digits = 1) => (Number.isFinite(v) ? Math.round(v * 10 ** digits) / 10 ** digits : null);
const addDaysISO = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return toISO(new Date(y, m - 1, d + n)); };

/** Neuester, noch gültiger Messwert einer Größe an einem Ort. */
function freshAt(devices, readings, metric, nowMs) {
  let best = null;
  for (const d of devices) {
    const r = readings[d.id]?.[metric];
    if (r && Number.isFinite(r.value) && nowMs - r.ts < CLIMATE_MAX_AGE && (!best || r.ts > best.ts)) best = r;
  }
  return best;
}

/** Ende einer Ernte bzw. Start der Erntephase. */
function harvestInfo(plant, status) {
  const ph = status.schedule.find((p) => p.harvest);
  if (!ph) return null;
  const start = addDaysISO(plant.germDate, ph.startDay);
  return { start, days: Math.max(0, ph.startDay - status.day), inWindow: status.day >= ph.startDay && status.day < ph.endDay, over: status.day >= ph.endDay };
}

/** Kurzer Name eines Erledigt-Knopfs. */
const BUTTON_NAMES = { water: 'Gegossen', feed: 'Gedüngt' };
const buttonName = (rule) => BUTTON_NAMES[rule.id] ?? `Erledigt: ${rule.title.length > 40 ? `${rule.title.slice(0, 39)}…` : rule.title}`;

/**
 * @param {object} snap      Snapshot (plants, locations, devices, taskLog, calendar, settings)
 * @param {object} readings  { deviceId: { metric: { value, ts } } }
 * @param {Date} now
 * @param {{ baseSubstrates?: Array }} opts  Rohdaten aus web/data/substrates.json (für das Gießintervall)
 */
export function buildEntities(snap, readings, now = new Date(), { baseSubstrates = [] } = {}) {
  const iso = toISO(now);
  const nowMs = now.getTime();
  const plants = (snap.plants ?? []).filter(isValidPlant);
  const locations = snap.locations ?? [];
  const devices = snap.devices ?? [];
  const out = [];
  const app = { key: 'app', name: 'GrowAssistent', model: 'Übersicht' };
  const statusOf = new Map(plants.map((p) => [p.id, getStatus(p, iso)]));
  const active = (p) => { const s = statusOf.get(p.id); return !p.harvest && !s.planned && !s.finished; };
  const tctx = taskContext(snap, readings, baseSubstrates, now);
  const tasksOf = new Map(plants.map((p) => [p.id, tasksToday(p, tctx)]));
  const openOf = (p) => tasksOf.get(p.id).filter((t) => !t.done);
  const taskList = (list, withPlant) => list.map((t) => ({ ...(withPlant ? { pflanze: plants.find((p) => p.id === t.plantId)?.name } : {}), aufgabe: t.title, ueberfaellig_tage: t.overdueDays, wichtig: t.priority === 'high' }));

  /* ---------------- Übersicht ---------------- */
  const activePlants = plants.filter(active);
  out.push({ key: 'plants_active', component: 'sensor', device: app, name: 'Aktive Pflanzen', state: activePlants.length, icon: 'mdi:sprout', state_class: 'measurement',
    attributes: { pflanzen: activePlants.map((p) => p.name) } });

  const allOpen = plants.flatMap(openOf).sort((a, b) => b.overdueDays - a.overdueDays);
  out.push({ key: 'tasks_open', component: 'sensor', device: app, name: 'Offene Aufgaben heute', icon: 'mdi:clipboard-check-outline', state_class: 'measurement',
    state: allOpen.length, attributes: { erledigt: plants.flatMap((p) => tasksOf.get(p.id)).filter((t) => t.done).length, aufgaben: taskList(allOpen, true) } });

  const upcoming = activePlants
    .map((p) => ({ p, h: harvestInfo(p, statusOf.get(p.id)) }))
    .filter(({ h }) => h && !h.over)
    .sort((a, b) => a.h.start.localeCompare(b.h.start))[0];
  out.push({ key: 'next_harvest', component: 'sensor', device: app, name: 'Nächste Ernte', device_class: 'date', icon: 'mdi:basket',
    state: upcoming ? upcoming.h.start : null,
    attributes: upcoming ? { pflanze: upcoming.p.name, in_tagen: upcoming.h.days, erntefenster_laeuft: upcoming.h.inWindow } : {} });

  const harvested = plants.filter((p) => p.harvest?.date).sort((a, b) => b.harvest.date.localeCompare(a.harvest.date));
  const last = harvested[0];
  out.push({ key: 'last_harvest', component: 'sensor', device: app, name: 'Letzte Ernte', device_class: 'date', icon: 'mdi:scale',
    state: last ? last.harvest.date : null,
    attributes: last ? { pflanze: last.name, trocken_g: last.harvest.dryG ?? null, nass_g: last.harvest.wetG ?? null, bewertung: last.harvest.rating ?? null } : {} });
  const totalDry = harvested.reduce((sum, p) => sum + (Number(p.harvest.dryG) || 0), 0);
  out.push({ key: 'harvest_total', component: 'sensor', device: app, name: 'Ertrag gesamt (trocken)', unit: 'g', state_class: 'total', icon: 'mdi:weight-gram',
    state: round(totalDry, 1), attributes: { ernten: harvested.length } });

  /* ---------------- Orte (Growbox) ---------------- */
  for (const loc of locations) {
    if (!loc?.id) continue;
    const dev = { key: `loc_${slug(loc.id)}`, name: loc.name || 'Ort', model: 'Ort' };
    const k = (s) => `${dev.key}_${s}`;
    const here = devices.filter((d) => d.locationId === loc.id);
    const temp = freshAt(here, readings, 'temperature', nowMs);
    const hum = freshAt(here, readings, 'humidity', nowMs);
    const plantsHere = activePlants.filter((p) => p.locationId === loc.id);

    out.push({ key: k('temperature'), component: 'sensor', device: dev, name: 'Temperatur', unit: '°C', device_class: 'temperature', state_class: 'measurement', state: temp ? round(temp.value) : null });
    out.push({ key: k('humidity'), component: 'sensor', device: dev, name: 'Luftfeuchte', unit: '%', device_class: 'humidity', state_class: 'measurement', state: hum ? round(hum.value, 0) : null });

    // Ziel-VPD aus der Phase der (ersten) aktiven Pflanze am Ort
    const first = plantsHere[0];
    const target = first ? vpdTargetFor(first.type, statusOf.get(first.id).phase?.id) : null;
    out.push({ key: k('vpd'), component: 'sensor', device: dev, name: 'VPD', unit: 'kPa', state_class: 'measurement', icon: 'mdi:water-percent',
      state: temp && hum ? round(vpdOf(temp.value, hum.value), 2) : null,
      attributes: target ? { ziel_min: target[0], ziel_max: target[1] } : {} });

    const rec = recommendedLight(plants, loc.id, iso);
    out.push({ key: k('light_recommended'), component: 'sensor', device: dev, name: 'Licht-Empfehlung', unit: 'h', icon: 'mdi:white-balance-sunny',
      state: rec ? rec.hours : null, attributes: rec ? { pflanzen: rec.plants, phasenkonflikt: rec.conflict, plan: `${rec.hours}/${24 - rec.hours}` } : {} });

    const lamp = loc.lamp;
    const lampOk = lamp && Number.isFinite(Number(lamp.hours)) && validTime(lamp.start);
    out.push({ key: k('light_on_plan'), component: 'binary_sensor', device: dev, name: 'Licht laut Plan', device_class: 'light',
      state: lampOk ? windowState(lamp.start, Number(lamp.hours) * 60, now).on : null,
      attributes: lampOk ? { start: lamp.start, stunden: Number(lamp.hours), watt: Number(lamp.watts) || null } : {} });

    out.push({ key: k('plants'), component: 'sensor', device: dev, name: 'Pflanzen', icon: 'mdi:sprout', state_class: 'measurement', state: plantsHere.length,
      attributes: { pflanzen: plantsHere.map((p) => p.name) } });
  }

  /* ---------------- Pflanzen ---------------- */
  for (const p of plants) {
    const s = statusOf.get(p.id);
    const type = profileOf(p);
    const loc = locations.find((l) => l.id === p.locationId);
    const dev = { key: `plant_${slug(p.id)}`, name: p.name || 'Pflanze', model: `Pflanze · ${type.displayName ?? type.name}` };
    const k = (x) => `${dev.key}_${x}`;
    const phase = s.phase;
    const phaseState = p.harvest ? 'Geerntet' : s.planned ? 'Geplant' : s.finished ? 'Abgeschlossen' : phase?.name ?? '—';
    const progress = s.totalDays > 0 ? Math.min(100, Math.max(0, Math.round((s.day / s.totalDays) * 100))) : null;
    const h = harvestInfo(p, s);

    out.push({ key: k('phase'), component: 'sensor', device: dev, name: 'Phase', icon: 'mdi:sprout-outline', state: phaseState,
      attributes: {
        art: type.displayName ?? type.name,
        sorte: type.strain?.name ?? null,
        ort: loc?.name ?? null,
        keimdatum: p.germDate,
        tag: s.day,
        woche: s.week,
        phase_tag: phase ? s.day - phase.startDay + 1 : null,
        phase_tage: phase ? phase.endDay - phase.startDay : null,
        licht: phase ? `${phase.light.on}/${phase.light.off}` : null,
        fortschritt: progress,
        phasen: s.schedule.map((ph) => ({ name: ph.name, start: addDaysISO(p.germDate, ph.startDay), tage: ph.endDay - ph.startDay })),
      } });
    out.push({ key: k('day'), component: 'sensor', device: dev, name: 'Tag', unit: 'd', icon: 'mdi:calendar-today', state: s.planned ? 0 : s.day });
    out.push({ key: k('progress'), component: 'sensor', device: dev, name: 'Fortschritt', unit: '%', icon: 'mdi:progress-clock', state: p.harvest ? 100 : progress });
    out.push({ key: k('harvest_in'), component: 'sensor', device: dev, name: 'Tage bis zur Ernte', unit: 'd', icon: 'mdi:basket-clock',
      state: p.harvest || !h || h.over ? null : h.days, attributes: h ? { erntebeginn: h.start, erntefenster_laeuft: h.inWindow } : {} });
    const open = openOf(p);
    out.push({ key: k('tasks_open'), component: 'sensor', device: dev, name: 'Offene Aufgaben', icon: 'mdi:clipboard-check-outline', state: open.length,
      attributes: { aufgaben: taskList(open, false), erledigt_heute: tasksOf.get(p.id).filter((t) => t.done).map((t) => t.title) } });
    // Ein Knopf je Aufgabe der aktuellen Phase (bleibt die ganze Phase gleich, damit Dashboards nicht brechen)
    if (!p.harvest) {
      for (const rule of rulesFor(p, s, tctx)) {
        out.push({ key: k(`done_${slug(rule.id)}`), component: 'button', device: dev, name: buttonName(rule), icon: 'mdi:check-circle-outline',
          command: { kind: 'task_done', plantId: p.id, ruleId: rule.id } });
      }
    }
    if (p.harvest) {
      out.push({ key: k('yield'), component: 'sensor', device: dev, name: 'Ertrag (trocken)', unit: 'g', icon: 'mdi:weight-gram',
        state: Number.isFinite(Number(p.harvest.dryG)) ? Number(p.harvest.dryG) : null,
        attributes: { erntedatum: p.harvest.date, nass_g: p.harvest.wetG ?? null, bewertung: p.harvest.rating ?? null } });
    }
  }
  return withObjectIds(out);
}

/**
 * Lesbare Entity-ID je Entität aus Geräte- und Wertname (z. B. „growbox_vpd“, „northern_lights_phase“) –
 * nur der Vorschlag beim ersten Anlegen; die feste unique_id bleibt `key` (interne Kennung), damit Umbenennen nichts bricht.
 */
function withObjectIds(list) {
  const used = new Set();
  for (const e of list) {
    const suffix = e.device.key === 'app' ? e.key : e.key.slice(e.device.key.length + 1);
    let id = e.device.key === 'app' ? suffix : `${slug(e.device.name)}_${suffix}`;
    for (let i = 2; used.has(id); i++) id = `${e.device.key === 'app' ? suffix : `${slug(e.device.name)}_${i}_${suffix}`}`;
    used.add(id);
    e.object_id = id;
  }
  return list;
}
