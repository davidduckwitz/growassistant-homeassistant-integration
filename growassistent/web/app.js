/**
 * app.js – Zentraler State, Wachstums-/Aufgabenlogik und DOM-Rendering.
 */
import {
  PLANT_TYPES, TYPE_ORDER, profileOf, profilesOfType, parseRange,
  allStrains, setStrains, normalizeStrain, STRAIN_CATEGORIES, strainPhoto, FALLBACK_IMAGES, STRAIN_JSON_FIELDS,
} from './db.js';
import {
  isDesktop, isRemote, isMobileApp, openExternal, hubConfig, markSynced, onRemoteState, onConnection, onRemoteError, refreshRemote, HubError,
  loadSnapshot, saveSnapshot, onSaveError, loadStrainRecords, appInfo, setTrayStatus, initDesktop,
  checkUpdate, installUpdate, onUpdateProgress, flush,
  appendReadings, loadLatestReadings, readingHistory, pruneReadings,
  saveTextFile, openTextFile,
  getIntegrations, saveIntegration, testIntegration, deviceRead, deviceSwitch, haDiscover, haRegistry, tuyaDevices, tuyaShareStart, tuyaSharePoll, tuyaShareLogout, cameraFrame, usbCameras, photoClear } from './platform.js';
import { LOCATION_KINDS, LAMP_TYPES, DEFAULT_LATITUDE, analyzeLocation, sortIssues, vpdOf, CLIMATE_MAX_AGE, locationLight, ISSUE_KEYS, vpdTargetFor, climateTargets } from './advisor.js';
import { bucketSeries, vpdSeries, rangeOf, phaseMarkers, flatline } from './climate.js';
import { ppfdEstimate, lightAssess, LIGHT_TARGETS, LAMP_EFFICACY, lightTargetFor } from './light.js';
import {
  AUTOMATION_TYPES, THRESHOLD_METRICS, WEEKDAYS, evaluate, describeRule, normalizeAutomation, targetOf, validTime, windowState,
} from './automation.js';
import { decodeSevenSegment, decodeGlyphs } from './ocr.js';
import {
  VSENSOR_METRICS, WHEN_OPTIONS, SAVE_MODES, FONT_OPTIONS, VISION_DEFAULTS, buildFontTemplates, normalizeVConfig, normalizeVision, describeSchedule, dueState, judgeReading, extractRoi,
} from './vsensor.js';
import { buildICS } from './ics.js';
import { HELP_SECTIONS, VIEW_HELP, ACTION_TIPS } from './help.js';
import { plantSvg } from './plantart.js';
import { TRAINING_METHODS, TRAINING_ORDER, normalizeTraining, trainingActive, activeTraining, ruleApplies, offersTraining } from './training.js';
import { createHubUI } from './hubui.js';
import { createTuyaUI } from './tuyaui.js';
import { createTuyaShareUI } from './tuyashareui.js';
import { createUpgradeUI } from './upgradeui.js';
import { createFertUI, normalizeFertSettings } from './fertui.js';
import { normalizeFertilizerList, feedingPlan, STAGES as FERT_STAGES, STRENGTH } from './feeding.js';
import { createAiUI } from './aiui.js';
import { normalizeAiSettings, formatContext, systemPrompt } from './ai.js';
import { normalizeWater, diagnose, waterSchedule, runoffAdjust, hardnessClass, calmagFactor } from './water.js';
import { createHarvestUI } from './harvestui.js';
import { createPhotoUI } from './photoui.js';
import { normalizeCostSettings, lampKwh, COST_FIELDS } from './harvest.js';
import { createSubstrateUI, normalizeSubSettings, MIX_DEFAULT } from './substrateui.js';
import { normalizeSubstrateList, waterFactors, repotHint, preFeedFactor, substrateLabel, SUB_MEDIA, WATER_HOLD } from './substrates.js';

const LOG_LIMIT = 30; // gespeicherte Erledigt-Daten pro Aufgabe

const state = {
  // { id, name, type, variant?, strainId?, locationId?, potLiters?, substrate?, potType?, germDate, flipDate?, notes, createdAt, journal: JournalEntry[] }
  plants: [],
  taskLog: {},  // { [plantId]: { [ruleId]: ['YYYY-MM-DD', ...] } }
  locations: [], // { id, name, kind, latitude, area?, lamp: { type, watts, hours, start } | null, notes }
  customStrains: [], // importierte Sorten (gleiche id überschreibt data/strains.json)
  baseStrains: [],   // aus data/strains.json (nicht gespeichert)
  strainError: null,
  sub: { base: [], error: null, query: '', group: 'all', medium: 'all', notice: '', flash: null, mix: structuredClone(MIX_DEFAULT), mixOpen: false }, // Erden-Katalog (data/substrates.json); eigene Erden liegen in settings.substrates
  climate: { plantId: null, days: 7, loading: false, series: { temperature: [], humidity: [] } }, // Klima-Verlauf im Pflanzen-Detail (nicht gespeichert)
  lightCalc: { watts: '', area: '', efficacy: '2.5', hours: '18', target: 'auto' }, // Lichtrechner (nicht gespeichert)
  harvestUI: { editId: null, compare: [] }, // Ernte-Reiter und Vergleich (Daten: plant.harvest / plant.costs, settings.costs)
  photoUI: { plantId: null, list: [], loading: false, error: null, cmpA: null, cmpB: null, idx: 0, playing: false, speed: 600 }, // Foto-Tagebuch (Fotos nur in der Desktop-Datenbank)
  ai: { cfg: null, cfgError: null, chats: {}, plantId: '', busy: false, draft: '', pendingImage: null, models: {}, formProvider: null, status: null, saving: false, usage: {} }, // KI-Assistent (Chat-Verlauf nur im Speicher); Schalter liegen in settings.ai
  fert: { base: [], error: null, query: '', group: 'all', kind: 'all', strength: 'auto', notice: '', flash: null, stockEdit: null, waterOpen: false, toolsOpen: false, tankL: '10', phFrom: '', phTo: '', lastRows: [] }, // Dünger-Katalog (data/fertilizers.json); Auswahl/eigene Dünger liegen in settings.fertilizers
  strainQuery: '',
  strainPage: 1,
  strainFilter: 'all',
  strainSort: 'name',
  strainPlant: 'cannabis',
  diseases: [],
  diseaseError: null,
  diseaseQuery: '',
  diseaseKind: 'all',
  diseaseType: 'all',
  // Geräte je Ort: { id, name, kind, driver, locationId, role?, config, createdAt }
  devices: [],
  readings: {},        // letzter Wert: { deviceId: { metric: { value, ts } } } (aus Historie geladen)
  history: {},         // 24-h-Verlauf je Gerät (nur zur Anzeige)
  cameraUrls: {},      // Bild-URLs von Home-Assistant-Kameras (nicht gespeichert, Token)
  cameraFrames: {},    // Handy: letztes Kamerabild je Gerät als Data-URL (vom Hub geholt)
  deviceErrors: {},
  deviceForm: null,    // Gerät, für das gerade ein Messwert eingetragen wird
  integrations: null,  // Desktop: { tuya, homeassistant, general } ohne Geheimnisse
  integrationStatus: {},
  haDiscovery: null,   // { running, servers: [{ url, name, version, source }], done, error? }
  haImport: null,      // Zustand des Import-Dialogs
  // Automatisierungen: { id, name, enabled, type, locationId?, … } (siehe automation.js)
  automations: [],
  autoLog: [],         // Protokoll der letzten Schaltvorgänge (nicht gespeichert)
  // Nutzereinstellungen: ignoredIssues = ['<ortId>|<warnungsart>', …]
  settings: { ignoredIssues: [], vision: normalizeVision(), fertilizers: normalizeFertSettings(), substrates: normalizeSubSettings(), ai: normalizeAiSettings(), water: normalizeWater(), costs: normalizeCostSettings() },
  // Eigene Kalendereinträge { id, plantId, date, kind, title?, note?, amount?, ph?, ec?, light?, done? }
  // und Änderungen an berechneten Terminen: overrides[uid] = { hidden: true } | { date }
  calendar: { entries: [], overrides: {}, shifts: {} }, // shifts: verschobene Aufgabenreihen { 'pflanze|regel': [{ orig, date, half }] }
  calMonth: null,      // 'YYYY-MM' – angezeigter Monat im Kalender
  calSel: null,        // ausgewählter Tag 'YYYY-MM-DD'
  calPlant: 'all',
  calDaily: true,      // tägliche Kontrollen anzeigen/exportieren
  calLog: true,        // Protokoll & Erledigtes anzeigen
  view: 'dashboard',
  filter: 'all',
  detailId: null,
  detailTab: 'timeline', // 'timeline' | 'journal'
};

/**
 * Protokoll-Eintrag: { id, date, kind, amount?, ph?, ec?, note? }
 * Gießen/Düngen hakt die passenden Aufgaben des Tages automatisch ab.
 */
const JOURNAL_KINDS = {
  water: { label: 'Gießen', icon: 'droplets', completes: ['water'] },
  feed: { label: 'Düngen', icon: 'flask-conical', completes: ['water', 'feed'] },
  measure: { label: 'Messung', icon: 'beaker', completes: [] },
};

/* ================================================================== */
/* Datums-Helfer (lokale Kalendertage als 'YYYY-MM-DD')                */
/* ================================================================== */
const pad = (n) => String(n).padStart(2, '0');
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => toISO(new Date());
const addDays = (iso, n) => { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
const utc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86_400_000);
const fmtDate = (iso, opts = { day: '2-digit', month: '2-digit', year: 'numeric' }) =>
  parseISO(iso).toLocaleDateString('de-DE', opts);
const maxISO = (a, b) => (a > b ? a : b);

/* ================================================================== */
/* Persistenz                                                          */
/* ================================================================== */
/** Übernimmt einen Snapshot (aus dem Speicher oder von einem anderen Gerät) in den State. */
function applySnapshot(data) {
  if (!data) return;
  state.plants = normalizePlants(data.plants);
  state.taskLog = data.taskLog ?? {};
  state.locations = normalizeLocations(data.locations);
  state.customStrains = normalizeStrainList(data.customStrains);
  state.devices = normalizeDevices(data.devices);
  state.automations = normalizeAutomations(data.automations);
  state.settings = normalizeSettings(data.settings);
  state.calendar = normalizeCalendar(data.calendar);
  // Ab hier gelten die Daten als abgeglichen: gesendet werden nur noch Änderungen gegenüber diesem Stand
  markSynced(snapshot());
}

let needsPairing = false;

async function load() {
  try {
    applySnapshot(await loadSnapshot());
    state.readings = (await loadLatestReadings()) ?? {};
  } catch (err) {
    console.error('Gespeicherte Daten konnten nicht geladen werden:', err);
    if (isRemote && (err instanceof HubError)) {
      // Nicht gekoppelt, Zugang widerrufen oder Hub nie erreichbar: Koppel-Bildschirm statt Fehlermeldung
      needsPairing = true;
      hubUI.showConnectScreen(err.status === 401 ? (hubConfig?.token ? 'Der Zugang wurde abgelehnt oder widerrufen. Bitte neu koppeln.' : '') : `Der Hub ist nicht erreichbar (${err.message}). Verbindung prüfen oder neu koppeln.`);
      return;
    }
    alert(`Gespeicherte Daten konnten nicht geladen werden: ${err?.message ?? err}`);
  }
}

/** Ein anderes Gerät (Handy/Desktop) hat Daten geändert: neuen Stand anzeigen. */
function adoptForeignState(data) {
  applySnapshot(data);
  adviceCache = null;
  loadLatestReadings().then((r) => { if (r) state.readings = r; softRender(); });
  refreshStrains();
  softRender();
}

onSaveError((err) => alert(`Speichern fehlgeschlagen: ${err?.message ?? err}`));

function save() {
  try {
    saveSnapshot(snapshot());
  } catch (err) {
    alert('Speichern fehlgeschlagen – ist der Browser-Speicher voll oder deaktiviert?');
  }
}

const snapshot = () => ({
  version: 5, plants: state.plants, taskLog: state.taskLog, locations: state.locations, customStrains: state.customStrains, devices: state.devices,
  automations: state.automations, settings: state.settings, calendar: state.calendar,
});

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Verwirft Einträge/Änderungen zu unbekannten Pflanzen oder mit kaputtem Datum. */
function normalizeCalendar(c) {
  const ids = new Set(state.plants.map((p) => p.id));
  const entries = (Array.isArray(c?.entries) ? c.entries : [])
    .filter((e) => e && typeof e.id === 'string' && ids.has(e.plantId) && ISO_RE.test(e.date ?? '') && CAL_ENTRY_KINDS[e.kind]);
  const overrides = {};
  for (const [uid, o] of Object.entries(c?.overrides ?? {})) {
    if (![...ids].some((id) => uid.startsWith(`${id}-`))) continue;
    if (o?.hidden) overrides[uid] = { hidden: true };
    else if (ISO_RE.test(o?.date ?? '')) overrides[uid] = { date: o.date };
  }
  const shifts = {};
  for (const [key, raw] of Object.entries(c?.shifts ?? {})) {
    if (!ids.has(key.split('|')[0])) continue;
    const list = (Array.isArray(raw) ? raw : [raw])
      .filter((a) => ISO_RE.test(a?.orig ?? '') && ISO_RE.test(a?.date ?? ''))
      .map((a) => ({ orig: a.orig, date: a.date, half: Math.min(30, Math.max(0, Math.round(Number(a.half) || 0))) }));
    if (list.length) shifts[key] = list;
  }
  return { entries, overrides, shifts };
}

const normalizeAutomations = (list) => (Array.isArray(list) ? list : []).map(normalizeAutomation).filter(Boolean);
const normalizeSettings = (s) => ({
  ignoredIssues: Array.isArray(s?.ignoredIssues) ? s.ignoredIssues.filter((k) => typeof k === 'string' && k.includes('|')) : [],
  vision: normalizeVision(s?.vision),
  fertilizers: normalizeFertSettings(s?.fertilizers),
  substrates: normalizeSubSettings(s?.substrates),
  ai: normalizeAiSettings(s?.ai),
  water: normalizeWater(s?.water),
  costs: normalizeCostSettings(s?.costs),
});

/** Unbekannte Arten verwerfen, fehlende Felder (z. B. aus alten Backups) ergänzen. */
const normalizePlants = (plants = []) => plants
  .filter((p) => PLANT_TYPES[p.type] && /^\d{4}-\d{2}-\d{2}$/.test(p.germDate ?? ''))
  .map((p) => ({
    id: p.id ?? newId(), name: 'Pflanze', notes: '', ...p,
    createdAt: p.createdAt ?? p.germDate,
    journal: Array.isArray(p.journal) ? p.journal : [],
    training: normalizeTraining(p.training),
  }));

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ================================================================== */
/* Wachstumslogik                                                      */
/* ================================================================== */

/**
 * Baut den Phasenplan einer Pflanze (Tage relativ zum Keimdatum).
 * Phasen mit `trigger` (z. B. Cannabis-Blüte) beginnen am hinterlegten
 * Datum. Fehlt es und der geplante Start ist erreicht, verlängert sich
 * die Vorphase bis morgen und wird als `triggerOverdue` markiert.
 */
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

/** Status einer Pflanze zu einem Stichtag. */
function getStatus(plant, iso = todayISO()) {
  const type = profileOf(plant);
  const day = daysBetween(plant.germDate, iso);
  const schedule = buildSchedule(plant, day);
  const totalDays = schedule.at(-1).endDay;
  const phase = schedule.find((p) => day >= p.startDay && day < p.endDay) ?? null;
  return {
    type,
    day,
    week: day >= 0 ? Math.floor(day / 7) + 1 : 0,
    schedule,
    phase,
    planned: day < 0,
    finished: day >= totalDays,
    totalDays,
    phaseStartISO: phase ? addDays(plant.germDate, phase.startDay) : null,
  };
}

/** Kurzform „alle 3 T. · 2,2 l“ bzw. „—“ ohne Gießen. */
const waterShort = (plant, phase) => {
  const plan = waterPlan(plant, phase);
  return plan ? `${plan.perDay > 1 ? plan.intervalLabel : `alle ${plan.every} T.`}${plan.label ? ` · ${plan.label}` : ''}` : '—';
};
const lightLabel = (light) => `${light.on}/${light.off}`;
const everyLabel = (n) => (n === 1 ? 'täglich' : `alle ${n} Tage`);

/** Gießmenge je Gabe als Anteil des Topfvolumens in Erde, je nach Phase (Richtwerte, ca. 20–30 % in Wachstum/Blüte). */
const WATER_FRACTION = { sprout: 0.05, seedling: 0.08, emerge: 0.1, root: 0.15, young: 0.15, harvest: 0.15, veg: 0.2, head: 0.25, flower: 0.25, fruit: 0.25, ripen: 0.15, runner: 0.2, flush: 0.25 };

/**
 * Substrate: `amount` = Faktor auf die Gießmenge, `interval` = Faktor auf das Gießintervall der Phase
 * (Kokos trocknet nur 30–40 % ab und wird deshalb kleiner und häufiger gegossen), `dryback` = Ziel-Trocknung zwischen den Gaben.
 */
const SUBSTRATES = {
  soil: { label: 'Erde', amount: 1, interval: 1, dryback: '50–60 %', runoff: 'Bei Töpfen mit Abzug darf wenig (bis ca. 10 %) ablaufen.', hint: 'Wieder gießen, wenn der Topf deutlich leichter ist bzw. die obersten 2–3 cm trocken sind.' },
  mix: { label: 'Erde + Perlite (luftig)', amount: 1, interval: 0.8, dryback: '45–55 %', runoff: 'Etwa 10 % Ablauf sind in Ordnung.', hint: 'Trocknet schneller ab als reine Erde – Topfgewicht im Blick behalten.' },
  coco: { label: 'Kokos', amount: 0.85, interval: 0.5, dryback: '30–40 %', runoff: 'Mit 10–20 % Ablauf gießen (vermeidet Salzaufbau); nie komplett austrocknen lassen.', hint: 'Lieber kleinere, häufigere Gaben; Kokos verzeiht zu viel Wasser besser als Erde, aber kaum Trockenheit.' },
  hydro: { label: 'Hydro (Tongranulat, Perlite)', amount: 0.5, interval: 0.2, dryback: '10–20 %', runoff: 'Reichlich Ablauf bzw. Rücklauf in den Tank ist gewollt.', hint: 'Kleine Gaben mehrmals täglich (Tropfsystem/Timer) – das Medium speichert kaum Wasser.' },
};
const POT_TYPES = {
  plastic: { label: 'Kunststofftopf', interval: 1 },
  fabric: { label: 'Stofftopf (Fabric Pot)', interval: 0.8 },
  clay: { label: 'Tontopf', interval: 0.85 },
};
const DEFAULT_SUBSTRATE = 'soil';
const SENSOR_MAX_AGE = CLIMATE_MAX_AGE; // wie in der Standort-Analyse: ältere Messwerte zählen nicht
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Temperatur/Luftfeuchte am Ort der Pflanze aus aktuellen Sensorwerten (sonst nichts). */
function plantClimate(plant) {
  if (!plant.locationId) return null;
  const devs = state.devices.filter((d) => d.locationId === plant.locationId);
  const fresh = (r) => (r && Date.now() - r.ts < SENSOR_MAX_AGE ? r.value : null);
  const temp = fresh(latestOf(devs, 'temperature'));
  const hum = fresh(latestOf(devs, 'humidity'));
  return temp == null && hum == null ? null : { temp, hum };
}

/**
 * Gießplan für eine Pflanze in einer Phase (Richtwerte, angelehnt an gängige Gießrechner):
 *  - Menge je Gabe  = Topfvolumen × Phasenanteil × Substratfaktor
 *  - Intervall      = Phasenintervall × Substrat × Topfart × Topfgröße ÷ Verdunstung (Temperatur, Luftfeuchte)
 * Ohne Topfgröße gibt es keine Menge, ohne Substrat gilt Erde, ohne Sensorwerte ein neutrales Klima.
 * Liefert null, wenn in der Phase nicht gegossen wird.
 */
function waterPlan(plant, phase) {
  if (!phase?.waterEvery) return null;
  const item = subUI.ofPlant(plant);
  const baseSub = SUBSTRATES[item?.medium ?? plant.substrate] ?? SUBSTRATES[DEFAULT_SUBSTRATE];
  // konkrete Erde aus dem Katalog: Wasserhaltevermögen verschiebt Intervall und Menge des Mediums
  const hold = waterFactors(item);
  const substrate = item ? { ...baseSub, label: `${item.brand ? `${item.brand} ` : ''}${item.name}`, interval: baseSub.interval * hold.interval, amount: baseSub.amount * hold.amount } : baseSub;
  const potType = POT_TYPES[plant.potType] ?? POT_TYPES.plastic;
  const liters = Number(plant.potLiters);
  const hasPot = liters > 0;
  const climate = plantClimate(plant);

  const day = daysBetween(plant.germDate, todayISO());
  const progress = day >= phase.startDay && day < phase.endDay ? (day - phase.startDay) / Math.max(1, phase.endDay - phase.startDay) : 0.5;
  const sched = waterSchedule({
    baseEvery: phase.waterEvery, substrateInterval: substrate.interval, potInterval: potType.interval, liters: hasPot ? liters : null,
    climate, lightHours: phase.light?.on, phaseId: phase.id, progress, medium: item?.medium ?? plant.substrate ?? DEFAULT_SUBSTRATE,
  });
  const { every, perDay } = sched;
  const strainGroup = { seedling: 'seedling', veg: 'veg', 'flower-early': 'flower', 'flower-late': 'flower', flush: 'flush' }[phase.id];
  const source = profileOf(plant).strain?.water?.[strainGroup] ? 'laut Sorte' : 'Standardwert der Art';
  // letzte Ablauf-Rückmeldung (Anteil der Gießmenge, der unten herauskam) justiert die Menge
  const runoffPct = [...(plant.journal ?? [])].reverse().find((e) => e.runoffPct != null)?.runoffPct;
  const adj = runoffAdjust(runoffPct);
  const rangeLabel = perDay > 1 ? null : sched.min === sched.max ? null : `${sched.min}–${sched.max} Tage, je nach Topfgewicht`;

  const plan = { source, runoffPct, runoffAdj: adj, every, perDay, exact: sched.exact, rangeLabel, evaporation: sched.evaporation, substrate, potType, climate, intervalLabel: perDay > 1 ? `${perDay}× täglich` : everyLabel(every), dryback: substrate.dryback };
  if (hasPot) {
    const base = liters * 1000 * (WATER_FRACTION[phase.id] ?? 0.2) * substrate.amount * adj;
    const ml = Math.max(25, Math.round(base / 25) * 25);
    const fmt = (v) => (v >= 1000 ? `${(v / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })} l` : `${Math.round(v)} ml`);
    const perWeek = (ml * 7 * perDay) / every;
    Object.assign(plan, {
      ml, label: fmt(ml), perDayLabel: fmt((ml * perDay) / every), perWeekLabel: fmt(perWeek),
      timesPerWeek: ((7 * perDay) / every).toLocaleString('de-DE', { maximumFractionDigits: 1 }),
    });
  }
  return plan;
}

/* ================================================================== */
/* Aufgaben-Engine                                                     */
/* ================================================================== */

/** Alle in der aktuellen Phase gültigen Aufgabenregeln einer Pflanze. */
function rulesFor(plant, status) {
  const { type, phase } = status;
  if (!phase) return [];
  const rules = [];

  if (phase.triggerOverdue) {
    const next = phase.triggerOverdue;
    rules.push({ id: `trigger-${next.id}`, title: next.triggerTask, icon: 'lightbulb', once: true, priority: 'high', triggerField: next.trigger });
  }
  if (phase.waterEvery) {
    const plan = waterPlan(plant, phase);
    const detail = `${plan.intervalLabel}${plan.rangeLabel ? ` (${plan.rangeLabel})` : ''} (${plan.source})${plan.runoffAdj !== 1 ? ` · Menge ${plan.runoffAdj > 1 ? '+10' : '−10'} % wegen ${plan.runoffPct} % Ablauf` : ''}${plan.label ? ` · ca. ${plan.label} (${plant.potLiters}-l-Topf, ${plan.substrate.label})` : ` · ${plan.substrate.label}`}${phase.ph ? ` · pH ${phase.ph}` : ''} · Phase „${phase.name}“`;
    rules.push({ id: 'water', title: type.waterTitle, detail, every: plan.every, icon: 'droplets' });
  }
  for (const t of type.tasks) {
    if (t.phases && !t.phases.includes(phase.id)) continue;
    if (!ruleApplies(plant, t)) continue; // Topping/LST/Mainlining nur, wenn für die Pflanze gewählt
    rules.push({ ...t, title: t.title.replace('{light}', lightLabel(phase.light)) });
  }
  return rules;
}

const history = (plantId, ruleId) => state.taskLog[plantId]?.[ruleId] ?? [];

/** Fälligkeitsdatum einer Regel (null = nie mehr fällig). `last` = zuletzt erledigt. */
function dueDate(plant, rule, status, last) {
  return dueInfo(plant, rule, status, last).due;
}

/** Wie dueDate, liefert zusätzlich die angewandte Verschiebung (`shift`), falls der Termin verlegt wurde. */
function dueInfo(plant, rule, status, last) {
  if (rule.once) return { due: last ? null : maxISO(status.phaseStartISO, plant.createdAt), shift: null };
  const base = last ? addDays(last, rule.every) : maxISO(status.phaseStartISO, plant.createdAt);
  const shift = shiftOf(plant.id, rule.id, base, last);
  return { due: shift ? shift.date : base, shift };
}

/**
 * Verschobene Aufgabenreihe: Wurde im Kalender ein Termin einer Aufgabe auf ein anderes Datum gelegt, gilt dieses Datum
 * für den betroffenen Termin (der berechnete liegt höchstens `half` Tage neben dem ursprünglichen). Alle Folgetermine
 * rechnen ab dort weiter (letzter Termin + Intervall) und richten sich dadurch automatisch danach aus.
 */
function shiftOf(plantId, ruleId, base, last) {
  const list = state.calendar.shifts[`${plantId}|${ruleId}`];
  return list?.find((a) => Math.abs(daysBetween(a.orig, base)) <= a.half && (last ?? '') < a.date) ?? null;
}

/** Legt fest, dass der Termin einer Aufgabe auf `date` liegt; die Folgetermine richten sich danach aus. */
function shiftTaskSeries(plantId, ruleId, orig, date, every) {
  const key = `${plantId}|${ruleId}`;
  const list = (state.calendar.shifts[key] ?? []).filter((a) => a.orig !== orig);
  if (date !== orig) list.push({ orig, date, half: Math.floor(every / 2) });
  if (list.length) state.calendar.shifts[key] = list; else delete state.calendar.shifts[key];
}

function makeTask(plant, rule, extra) {
  return { key: `${plant.id}|${rule.id}`, plant, type: profileOf(plant), rule, ...extra };
}

/** Aufgaben für heute (inkl. bereits heute erledigter). */
function tasksToday(plant) {
  const today = todayISO();
  const status = getStatus(plant, today);
  const tasks = [];
  for (const rule of rulesFor(plant, status)) {
    const hist = history(plant.id, rule.id);
    const last = hist.at(-1);
    if (last === today) { tasks.push(makeTask(plant, rule, { done: true })); continue; }
    const due = dueDate(plant, rule, status, last);
    // Tägliche Kontrollen stauen sich nicht als „überfällig“ an
    if (due && due <= today) tasks.push(makeTask(plant, rule, { done: false, overdueDays: rule.every === 1 ? 0 : daysBetween(due, today) }));
  }
  return tasks;
}

/** Vorschau für morgen – unter der Annahme, dass alles Fällige heute erledigt wird. */
function tasksTomorrow(plant) {
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const statusToday = getStatus(plant, today);
  const statusTomorrow = getStatus(plant, tomorrow);
  const dueTodayIds = new Set(tasksToday(plant).map((t) => t.rule.id));
  const tasks = [];

  if (statusTomorrow.phase && statusTomorrow.phase.id !== statusToday.phase?.id) {
    tasks.push(makeTask(plant, { id: 'phase-change', title: `Phasenwechsel: „${statusTomorrow.phase.name}“ beginnt`, icon: 'calendar-clock', info: true }, {}));
  }
  for (const rule of rulesFor(plant, statusTomorrow)) {
    if (rule.triggerField) continue; // Trigger-Aufgaben stehen heute an
    const projectedLast = dueTodayIds.has(rule.id) ? today : history(plant.id, rule.id).at(-1);
    const due = dueDate(plant, rule, statusTomorrow, projectedLast);
    if (due && due <= tomorrow) tasks.push(makeTask(plant, rule, {}));
  }
  return tasks;
}

const PRIORITY = { high: 0, normal: 1 };
function sortTasks(tasks) {
  return tasks.sort((a, b) =>
    (a.done - b.done) ||
    ((b.overdueDays ?? 0) - (a.overdueDays ?? 0)) ||
    (PRIORITY[a.rule.priority ?? 'normal'] - PRIORITY[b.rule.priority ?? 'normal']) ||
    a.plant.name.localeCompare(b.plant.name));
}

function collectTasks(fn) {
  return sortTasks(visiblePlants().flatMap(fn));
}

function toggleTask(key) {
  const [plantId, ruleId] = key.split('|');
  const plant = state.plants.find((p) => p.id === plantId);
  if (!plant) return;
  const today = todayISO();
  const hist = history(plantId, ruleId);
  const triggerField = profileOf(plant).phases.find((p) => `trigger-${p.id}` === ruleId)?.trigger;

  if (hist.at(-1) === today) {
    hist.pop();
    if (triggerField && plant[triggerField] === today) delete plant[triggerField];
  } else {
    markDone(plantId, ruleId, today);
    if (triggerField) plant[triggerField] = today;
  }
  save();
  render();
}

/** Trägt ein Erledigt-Datum ein (sortiert, ohne Duplikate, begrenzt). */
function markDone(plantId, ruleId, iso) {
  const hist = ((state.taskLog[plantId] ??= {})[ruleId] ??= []);
  const key = `${plantId}|${ruleId}`;
  if (state.calendar.shifts[key]) { // erledigte Termine brauchen keine Verschiebung mehr
    const rest = state.calendar.shifts[key].filter((a) => iso < addDays(a.orig, -a.half) && a.date > iso);
    if (rest.length) state.calendar.shifts[key] = rest; else delete state.calendar.shifts[key];
  }
  if (hist.includes(iso)) return;
  hist.push(iso);
  hist.sort();
  if (hist.length > LOG_LIMIT) hist.splice(0, hist.length - LOG_LIMIT);
}

/* ================================================================== */
/* Rendering                                                           */
/* ================================================================== */
const $ = (sel) => document.querySelector(sel);
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const icon = (name, cls = 'h-4 w-4') => `<i data-lucide="${name}" class="${cls}"></i>`;

// Hub: Einstellungen „Mobiler Zugriff“, Alarme, Verbindung am Handy (siehe hubui.js)
const hubUI = createHubUI({ esc, icon, rerender: () => softRender(), getDevices: () => state.devices });
const fertUI = createFertUI({ state, esc, icon, save, render: () => render(), downloadText: (...a) => downloadText(...a), newId, todayISO,
  // Erde und Alter der Pflanze: vorgedüngte Erden verschieben den Düngestart
  plantExtras: (plant) => ({ substrateItem: subUI.ofPlant(plant), ageDays: daysBetween(plant.germDate, todayISO()), water: state.settings.water, feedingNeed: profileOf(plant).strain?.feeding ?? null, ecRange: parseRange(getStatus(plant).phase?.ec) }) });
const subUI = createSubstrateUI({ state, esc, icon, save, render: () => render(), downloadText: (...a) => downloadText(...a), newId, todayISO });
/** Abgeleitete Werte für Ernte/Kosten: Dauer, Lampe am Ort (Leistung, Anteil, Fläche) und Strom über den Anbau. */
function harvestMetrics(plant) {
  const s = getStatus(plant);
  const loc = locationOf(plant);
  const today = todayISO();
  const endISO = plant.harvest?.date ?? today;
  const endDay = Math.max(0, daysBetween(plant.germDate, endISO));
  const watts = Number(loc?.lamp?.watts) > 0 ? Number(loc.lamp.watts) : null;
  // mehrere Pflanzen unter einer Lampe teilen sich den Strom (nur solche, die zur selben Zeit liefen)
  const sharing = loc ? state.plants.filter((p) => p.locationId === loc.id && p.germDate <= endISO && (!p.harvest || p.harvest.date >= plant.germDate)).length : 1;
  const share = 1 / Math.max(1, sharing);
  return { cycleDays: endDay, watts, share, areaM2: Number(loc?.area) > 0 ? Number(loc.area) : null, kwh: lampKwh(s.schedule, { watts, share, endDay }), locName: loc?.name ?? '' };
}
const harvestUI = createHarvestUI({
  state, esc, icon, save, render: () => render(), rerenderDetail: () => { if ($('#dialog-detail').open) { renderDetail(); lucide.createIcons(); } },
  metrics: harvestMetrics, todayISO,
  strainName: (p) => (p.strainId ? getStrainOption(p.strainId)?.name ?? '' : ''),
  mediumLabel: (p) => { const it = subUI.ofPlant(p); return it ? `${it.brand ? `${it.brand} ` : ''}${it.name}` : (SUBSTRATES[p.substrate] ?? SUBSTRATES[DEFAULT_SUBSTRATE]).label; },
});
const photoUI = createPhotoUI({
  state, esc, icon, rerenderDetail: () => { if ($('#dialog-detail').open && state.detailTab === 'photos') { renderDetail(); lucide.createIcons(); } },
  newId, todayISO, weekOf: (plant, iso) => Math.floor(daysBetween(plant.germDate, iso) / 7) + 1,
  save: () => save(),
  isActive: (plant) => !getStatus(plant).finished,
  canUse: () => upgradeUI.can('photo_diary'),
});
const aiUI = createAiUI({ state, esc, icon, save, render: () => render(), buildContext: (id, opts) => aiBuildContext(id, opts), applyAction: (id, a) => aiApplyAction(id, a), todayISO });

/* ---------------- KI-Kontext: so viele Pflanzendaten wie möglich ---------------- */
const nz = (v) => (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length) ? null : v);
const rng = (r, unit = '') => (Array.isArray(r) ? `${r[0]}–${r[1]}${unit}` : null);
const fmt1 = (v, d = 1) => (Number.isFinite(v) ? v.toLocaleString('de-DE', { maximumFractionDigits: d }) : null);
const lastDone = (plantId, ruleId) => history(plantId, ruleId).at(-1) ?? null;
const ago = (iso) => (iso ? `${fmtDate(iso)} (vor ${daysBetween(iso, todayISO())} T.)` : 'noch nie eingetragen');

function strainFacts(st) {
  if (!st) return [];
  const f = [];
  const add = (label, v) => { if (nz(v) !== null) f.push(`${label}: ${v}`); };
  add('Sorte', st.name);
  add('Züchter', st.breeder);
  add('Genetik/Kreuzung', st.genetics ?? st.lineage);
  add('Kategorie', st.category);
  add('Typ', st.plant === 'cannabis' ? (st.type === 'auto' ? 'Autoflower' : 'photoperiodisch') : null);
  add('Schwierigkeit', st.difficulty);
  add('Düngebedarf', { light: 'gering', medium: 'mittel', heavy: 'hoch' }[st.feeding]);
  add('Blütezeit', st.flowerWeeks ? `${rng(st.flowerWeeks)} Wochen` : null);
  add('Keimung bis Ernte', st.seedToHarvestDays ? `${rng(st.seedToHarvestDays)} Tage` : st.daysToHarvest ? `${rng(st.daysToHarvest)} Tage` : null);
  add('Ernte draußen', st.outdoorHarvest);
  add('THC', st.thc ? rng(st.thc, ' %') : null);
  add('CBD', st.cbd ? rng(st.cbd, ' %') : null);
  add('Höhe', st.height);
  add('Höhe draußen', st.heightOutdoor);
  add('Ertrag indoor', st.yieldIndoor ? rng(st.yieldIndoor, ' g/m²') : null);
  add('Ertrag outdoor', st.yieldOutdoor ? rng(st.yieldOutdoor, ' g/Pflanze') : null);
  add('Ertrag je Pflanze', st.yieldPerPlant ? rng(st.yieldPerPlant, ' g') : null);
  add('Schärfe', st.scoville ? rng(st.scoville, ' Scoville') : null);
  add('Schimmelresistenz', st.moldResistance);
  add('Geruch', st.smell);
  add('Aroma', st.aroma?.join(', '));
  add('Wuchs', st.growth);
  add('Frucht', st.fruit);
  add('Geschmack', st.taste);
  add('Verwendung', st.use);
  add('Klima', st.climate);
  add('Sorten-pH (Erde)', st.ph?.soil ? rng(st.ph.soil) : null);
  add('Sorten-EC', st.ec ? ['seedling', 'veg', 'flower', 'flush'].filter((k) => st.ec[k]).map((k) => `${k} ${rng(st.ec[k])}`).join(', ') : null);
  add('Sorten-Gießintervall (Tage)', st.water ? ['seedling', 'veg', 'flower', 'flush'].filter((k) => st.water[k]).map((k) => `${k} ${st.water[k]}`).join(', ') : null);
  add('Anmerkung', st.notes);
  return f;
}

/** Zusatzabschnitte für den KI-Kontext einer Pflanze. */
function aiPlantSections(plant, s, { plan, item, loc }) {
  const today = todayISO();
  const sections = [];
  const sec = (title, lines, needs) => { const l = lines.filter(Boolean); if (l.length) sections.push({ title, lines: l, ...(needs ? { needs } : {}) }); };
  const type = s.type;
  const phase = s.phase;

  // Sorte
  sec('Sorte (Datenbank)', strainFacts(type.strain));

  // Phasenplan
  const plan2 = s.schedule.map((ph, i) => {
    const mark = phase && ph.id === phase.id ? ' ← aktuell' : '';
    const bits = [
      `${fmtDate(addDays(plant.germDate, ph.startDay))}–${fmtDate(addDays(plant.germDate, ph.endDay - 1))} (${ph.endDay - ph.startDay} T.)`,
      ph.light && `Licht ${lightLabel(ph.light)} h`,
      ph.waterEvery ? `Gießen alle ${ph.waterEvery} T. (Standard)` : 'kein Gießen',
      ph.ph && `pH ${ph.ph}`, ph.ec && `EC ${ph.ec}`, ph.temp && ph.temp !== '—' && ph.temp, ph.npk && ph.npk !== '—' && `NPK ${ph.npk}`,
      ph.harvest && 'Erntephase',
    ].filter(Boolean);
    return `${i + 1}. ${ph.name}${mark}: ${bits.join(' · ')}`;
  });
  const remaining = phase ? phase.endDay - s.day : null;
  const next = phase ? s.schedule[s.schedule.indexOf(phase) + 1] : null;
  const harvestPh = s.schedule.find((p) => p.harvest);
  sec('Phasenplan', [
    ...plan2,
    phase && `Heute: Tag ${s.day + 1}, noch ${remaining} Tag(e) in „${phase.name}“${next ? `, danach „${next.name}“ ab ${fmtDate(addDays(plant.germDate, next.startDay))}` : ''}`,
    harvestPh && `Erntephase beginnt voraussichtlich am ${fmtDate(addDays(plant.germDate, harvestPh.startDay))}`,
    phase?.triggerOverdue && `Hinweis: ${phase.triggerOverdue.triggerTask ?? 'Phasenwechsel'} steht aus (Datum nicht eingetragen)`,
    s.finished && 'Der Plan ist durchlaufen.', s.planned && 'Pflanze ist noch nicht gekeimt (geplant).',
  ]);

  // Hinweise der Phase
  sec('Tipps und Warnungen der aktuellen Phase', [
    ...(phase?.tips ?? []).map((t) => `Tipp: ${t}`),
    ...(phase?.warnings ?? []).map((t) => `Warnung: ${t}`),
    ...(type.rules ?? []).slice(0, 8).map((r) => `Regel „${r.title}“: ${r.text}`),
  ]);

  // Gießen
  if (plan) {
    sec('Gießplan der App', [
      `Intervall: ${plan.intervalLabel}${plan.rangeLabel ? ` (realistische Spanne ${plan.rangeLabel})` : ''}; Quelle: ${plan.source}`,
      plan.label && `Menge je Gabe: ca. ${plan.label}${plan.timesPerWeek ? `, ${plan.timesPerWeek}× pro Woche, ${plan.perWeekLabel} pro Woche` : ''}`,
      `Substrat-Faktoren: ${plan.substrate.label}, Ziel-Trocknung ${plan.dryback}, Topfart ${plan.potType.label}`,
      plan.climate && `Verdunstung berücksichtigt Klima: ${[plan.climate.temp != null && `${fmt1(plan.climate.temp)} °C`, plan.climate.hum != null && `${fmt1(plan.climate.hum, 0)} % RLF`].filter(Boolean).join(', ')} (Verdunstungsfaktor ${fmt1(plan.evaporation, 2)})`,
      plan.runoffAdj !== 1 && `Menge wegen letzter Ablaufmenge (${plan.runoffPct} %) um ${plan.runoffAdj > 1 ? '+10' : '−10'} % angepasst`,
      `Zuletzt gegossen/eingetragen: ${ago(lastDone(plant.id, 'water'))}`,
      plan.substrate.runoff,
    ]);
  }

  // Düngung
  const selected = fertUI.selectedFerts();
  sec('Düngung', [
    `Zuletzt gedüngt/eingetragen: ${ago(lastDone(plant.id, 'feed'))}`,
    selected.length ? `Gewählte Dünger: ${selected.map((f) => `${f.brand ? `${f.brand} ` : ''}${f.name}`).join(', ')}` : 'Keine Dünger im Katalog ausgewählt (Düngeplan der App ist leer).',
    `Dosisstärke in der App: ${STRENGTH[state.fert.strength]?.label ?? state.fert.strength}`,
  ]);

  // Substrat und Topf
  const hint = repotHint({ typeId: plant.type, phaseId: phase?.id, isAuto: plant.variant === 'auto', potLiters: plant.potLiters });
  const pre = item && s.day >= 0 ? preFeedFactor(item, s.day) : null;
  sec('Substrat und Topf', [
    `Medium: ${item ? substrateLabel(item) : (SUBSTRATES[plant.substrate] ?? SUBSTRATES[DEFAULT_SUBSTRATE]).label}${item ? ` (${SUB_MEDIA[item.medium]})` : ''}`,
    item?.structure && `Struktur: ${item.structure}`,
    item && `Wasserhaltevermögen: ${WATER_HOLD[item.waterHold]?.label ?? item.waterHold}; Ziel-pH ${rng(item.ph) ?? 'unbekannt'}`,
    item && (item.preFeedWeeks > 0 ? `Vordüngung: ${item.preFeedWeeks} Wochen${pre ? (pre.factor === 0 ? ` – noch ca. ${pre.weeksLeft} Wochen nur Wasser` : pre.ramp ? ' – Einstiegswoche mit halber Dosis' : ' – vorbei') : ''}` : 'Keine Vordüngung'),
    item?.needsCalMag && 'Braucht CalMag in jedem Gießgang',
    item?.note,
    plant.potLiters ? `Topf: ${plant.potLiters} l, ${(POT_TYPES[plant.potType] ?? POT_TYPES.plastic).label}` : 'Topfgröße nicht angegeben',
    hint?.text,
  ]);

  // Wasserprofil
  const w = state.settings.water;
  sec('Gießwasser', [
    w.hardness != null && `Härte ${w.hardness} °dH (${hardnessClass(w.hardness)?.label})`,
    w.ec != null && `EC ${w.ec} mS/cm`,
    w.ph != null && `pH ${w.ph}`,
    w.hardness != null && `CalMag-Faktor ${calmagFactor(w)}`,
  ]);

  // Ziele und letzte Messwerte
  const t = targetsAt(plant, today);
  const lastPh = [...plant.journal].reverse().find((e) => e.ph != null);
  const lastEc = [...plant.journal].reverse().find((e) => e.ec != null);
  sec('Ziele und letzte Messwerte', [
    t.ph && `Ziel-pH ${rng(t.ph)}`, t.ec && `Ziel-EC ${rng(t.ec)}`,
    lastPh && `Letzter pH: ${lastPh.ph} am ${fmtDate(lastPh.date)}`, lastEc && `Letzte EC: ${lastEc.ec} am ${fmtDate(lastEc.date)}`,
  ], 'readings');

  // Standort, Licht, Klima
  if (loc) {
    const light = locationLight(loc, today);
    const lampCfg = loc.lamp;
    const tgtKey = phase ? lightTargetFor(type.id, phase.id) : null;
    const tgt = tgtKey ? LIGHT_TARGETS[tgtKey] : null;
    const dliToday = light.ppfd != null && light.hours > 0 ? Math.round(((light.ppfd * light.hours * 3600) / 1e6) * 10) / 10 : null;
    sec('Standort und Licht', [
      `Ort: ${loc.name} (${LOCATION_KINDS[loc.kind]?.label ?? loc.kind})${loc.area ? `, Fläche ${loc.area} m²` : ''}${loc.usedArea ? `, genutzt ${loc.usedArea} m²` : ''}`,
      lampCfg && `Lampe: ${LAMP_TYPES[lampCfg.type]?.label ?? lampCfg.type}, ${lampCfg.watts} W, ${lampCfg.hours} h/Tag, Start ${lampCfg.start} Uhr`,
      light.ppfd != null && `Geschätzte Lichtstärke: ${light.ppfd} µmol/m²/s (PPFD)${light.wm2 != null ? `, ${Math.round(light.wm2)} W/m² LED-äquivalent` : ''}`,
      dliToday != null && `Geschätzter DLI: ${dliToday} mol/m²/Tag`,
      `Lichtdauer heute am Ort: ${fmt1(light.hours)} h${light.daylight != null ? ` (Tageslänge ${fmt1(light.daylight)} h)` : ''}`,
      tgt && `Lichtziel für diese Phase: PPFD ${rng(tgt.ppfd)}, DLI ${rng(tgt.dli)}`,
      loc.kind === 'windowsill' && `Fensterrichtung: ${{ south: 'Süd', east: 'Ost', west: 'West', north: 'Nord' }[loc.orientation] ?? 'Süd'}`,
      loc.leafOffset ? `Blatt-Offset für VPD: ${loc.leafOffset} °C` : null,
    ].filter((l) => l !== null));
    sec('Ortsnotiz', [loc.notes && String(loc.notes).trim()], 'notes');
    const others = state.plants.filter((p) => p.locationId === loc.id && p.id !== plant.id).map((p) => {
      const ps = getStatus(p, today);
      return `${p.name} (${PLANT_TYPES[p.type]?.name ?? p.type}${ps.type.strain ? `, ${ps.type.strain.name}` : ''}, ${ps.phase ? `${ps.phase.name}, Tag ${ps.day + 1}` : 'ohne aktive Phase'})`;
    });
    sec('Weitere Pflanzen am selben Ort', others);

    // Klima
    const devs = state.devices.filter((d) => d.locationId === loc.id);
    const temp = latestOf(devs, 'temperature');
    const hum = latestOf(devs, 'humidity');
    const co2 = latestOf(devs, 'co2');
    const stats = (metric) => {
      const vals = devs.flatMap((d) => (state.history[d.id] ?? []).filter((r) => r.metric === metric).map((r) => r.value));
      return vals.length ? { min: Math.min(...vals), max: Math.max(...vals), avg: vals.reduce((a, b) => a + b, 0) / vals.length, n: vals.length } : null;
    };
    const ts = stats('temperature');
    const hs = stats('humidity');
    const vt = vpdTargetFor(type.id, phase?.id);
    const ct = phase ? climateTargets(phase.temp) : { temp: null, rh: null };
    const freshT = temp && Date.now() - temp.ts < CLIMATE_MAX_AGE;
    const freshH = hum && Date.now() - hum.ts < CLIMATE_MAX_AGE;
    sec('Klima am Ort', [
      temp && `Temperatur jetzt: ${fmtValue('temperature', temp.value)} (${fmtAge(temp.ts)})`,
      hum && `Luftfeuchte jetzt: ${fmtValue('humidity', hum.value)} (${fmtAge(hum.ts)})`,
      co2 && `CO₂ jetzt: ${fmtValue('co2', co2.value)} (${fmtAge(co2.ts)})`,
      freshT && freshH && `VPD jetzt: ${fmt1(vpdOf(temp.value + (Number(loc.leafOffset) || 0), hum.value), 2)} kPa${vt ? ` (Ziel ${rng(vt)} kPa)` : ''}`,
      ts && `Temperatur 24 h: min ${fmt1(ts.min)} · Ø ${fmt1(ts.avg)} · max ${fmt1(ts.max)} °C (${ts.n} Messungen)`,
      hs && `Luftfeuchte 24 h: min ${fmt1(hs.min, 0)} · Ø ${fmt1(hs.avg, 0)} · max ${fmt1(hs.max, 0)} %`,
      ct.temp && `Ziel-Temperatur der Phase: ${rng(ct.temp, ' °C')}`, ct.rh && `Ziel-Luftfeuchte der Phase: ${rng(ct.rh, ' %')}`,
      ...devs.filter((d) => d.kind === 'plug').map((d) => { const r = state.readings[d.id]?.switch; return r ? `Steckdose „${d.name}“${d.role ? ` (${d.role})` : ''}: ${r.value === 1 ? 'AN' : 'AUS'} (${fmtAge(r.ts)})` : null; }),
    ], 'readings');
  }

  // Aufgaben
  const open = tasksToday(plant).filter((tk) => !tk.done);
  const done = tasksToday(plant).filter((tk) => tk.done);
  const tomorrow = tasksTomorrow(plant).filter((tk) => !tk.rule.info);
  sec('Aufgaben', [
    open.length && `Heute offen: ${open.map((tk) => `${tk.rule.title}${tk.overdueDays > 0 ? ` (${tk.overdueDays} T. überfällig)` : ''}`).join('; ')}`,
    done.length && `Heute erledigt: ${done.map((tk) => tk.rule.title).join('; ')}`,
    tomorrow.length && `Morgen: ${tomorrow.map((tk) => tk.rule.title).join('; ')}`,
  ]);

  // Kalender
  const cal = state.calendar.entries.filter((e) => e.plantId === plant.id && e.date >= today && e.date <= addDays(today, 30)).sort((a, b) => a.date.localeCompare(b.date));
  sec('Kalendertermine (30 Tage)', cal.map((e) => `${fmtDate(e.date)}: ${e.title}${e.note ? ` – ${e.note}` : ''}`), 'notes');

  // Ernte und Kosten
  const h = plant.harvest;
  const c = plant.costs;
  sec('Ernte und Kosten', [
    h && `Geerntet am ${fmtDate(h.date)}${h.wetG != null ? `, nass ${h.wetG} g` : ''}${h.dryG != null ? `, trocken ${h.dryG} g` : ''}${h.rating ? `, Bewertung ${h.rating}/5` : ''}${h.curingStart ? `, Curing seit ${fmtDate(h.curingStart)}` : ''}`,
    h?.notes && `Ernte-Notiz: ${h.notes}`,
    c && Object.entries(c).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${COST_FIELDS[k] ?? k}: ${v} €`).join(' · '),
  ], 'notes');

  // Alle Hinweise der Standort-Analyse
  const a = advice();
  const issues = [...new Set([...(a.byPlant.get(plant.id) ?? []), ...(loc ? a.byLocation.get(loc.id)?.issues ?? [] : [])].map((i) => `${{ danger: 'KRITISCH', warn: 'Warnung', info: 'Info', ok: 'OK' }[i.level] ?? i.level}: ${i.text}`))];
  sec('Alle Hinweise der App-Regeln für diese Pflanze/diesen Ort', issues);

  return sections;
}

/** Übersicht aller Pflanzen und Orte (ohne gewählte Pflanze). */
function aiOverviewSections() {
  const today = todayISO();
  const sections = [];
  const plants = state.plants.map((p) => {
    const s = getStatus(p, today);
    const loc = locationOf(p);
    const bits = [
      `${p.name} (${PLANT_TYPES[p.type]?.name ?? p.type}${p.variant ? `, ${p.variant === 'auto' ? 'Autoflower' : 'photoperiodisch'}` : ''}${s.type.strain ? `, Sorte ${s.type.strain.name}` : ''})`,
      s.phase ? `${s.phase.name}, Tag ${s.day + 1}, noch ${s.phase.endDay - s.day} T. in der Phase` : s.planned ? 'noch nicht gekeimt' : s.finished ? 'Plan durchlaufen' : '',
      loc && `Ort ${loc.name}`,
      p.potLiters && `${p.potLiters}-l-Topf`,
      `Medium ${(subUI.ofPlant(p) ? substrateLabel(subUI.ofPlant(p)) : (SUBSTRATES[p.substrate] ?? SUBSTRATES[DEFAULT_SUBSTRATE]).label)}`,
      `zuletzt gegossen ${lastDone(p.id, 'water') ? fmtDate(lastDone(p.id, 'water')) : '—'}`,
    ].filter(Boolean);
    return bits.join(' · ');
  });
  sections.push({ title: 'Pflanzen im Detail', lines: plants });
  const locs = state.locations.map((l) => {
    const light = locationLight(l, today);
    const iss = (advice().byLocation.get(l.id)?.issues ?? []).filter((i) => i.level !== 'ok').slice(0, 4).map((i) => i.text);
    return `${l.name} (${LOCATION_KINDS[l.kind]?.label ?? l.kind})${l.area ? `, ${l.area} m²` : ''}${l.lamp ? `, ${LAMP_TYPES[l.lamp.type]?.label ?? 'Lampe'} ${l.lamp.watts} W ${l.lamp.hours} h` : ''}${light.ppfd != null ? `, PPFD ca. ${light.ppfd}` : ''}${iss.length ? ` – Hinweise: ${iss.join(' | ')}` : ''}`;
  });
  sections.push({ title: 'Orte', lines: locs });
  const w = state.settings.water;
  sections.push({ title: 'Gießwasser', lines: [w.hardness != null && `Härte ${w.hardness} °dH`, w.ec != null && `EC ${w.ec}`, w.ph != null && `pH ${w.ph}`] });
  return sections;
}

/** Systemprompt + Pflanzendaten für den KI-Assistenten (nur Text; freie Texte und Messwerte lassen sich abschalten). */
function aiBuildContext(plantId, opts) {
  const today = todayISO();
  const plant = state.plants.find((p) => p.id === plantId);
  const ctx = { today };
  if (plant) {
    const s = getStatus(plant);
    const plan = s.phase ? waterPlan(plant, s.phase) : null;
    const item = subUI.ofPlant(plant);
    ctx.plant = {
      name: plant.name, typeName: PLANT_TYPES[plant.type]?.name ?? plant.type, variant: plant.variant ? (plant.variant === 'auto' ? 'Autoflower' : 'photoperiodisch') : '', strain: s.type.strain?.name,
      day: s.day, week: s.week, germDate: plant.germDate, flipDate: plant.flipDate, notes: plant.notes,
      pot: plant.potLiters ? `${plant.potLiters}-l-${(POT_TYPES[plant.potType] ?? POT_TYPES.plastic).label}` : '',
      medium: item ? `${item.brand ? `${item.brand} ` : ''}${item.name}` : (SUBSTRATES[plant.substrate] ?? SUBSTRATES[DEFAULT_SUBSTRATE]).label,
      phase: s.phase ? { name: s.phase.name, index: s.schedule.indexOf(s.phase) + 1, count: s.schedule.length, npk: s.phase.npk, ph: s.phase.ph, ec: s.phase.ec, temp: s.phase.temp, light: s.phase.light ? lightLabel(s.phase.light) : '' } : null,
    };
    if (plan) ctx.water = { interval: plan.intervalLabel, amount: plan.label, dryback: plan.dryback };
    const selected = fertUI.selectedFerts();
    if (selected.length && s.phase) {
      const fp = feedingPlan({ selected, typeId: plant.type, phaseId: s.phase.id, substrate: plant.substrate, strength: state.fert.strength, waterMl: plan?.ml ?? null, substrateItem: item, ageDays: s.day, feedingNeed: profileOf(plant).strain?.feeding ?? null });
      ctx.feeding = { stage: fp.stage ? FERT_STAGES[fp.stage] : 'keine Düngung', rows: fp.rows.map((r) => ({ name: `${r.fert.brand ? `${r.fert.brand} ` : ''}${r.fert.name}`, amount: r.amountLabel.split(' · ')[0] })), warnings: fp.warnings };
    }
    const loc = locationOf(plant);
    if (loc) {
      const a = advice();
      ctx.location = {
        name: loc.name, kind: LOCATION_KINDS[loc.kind]?.label,
        lamp: loc.lamp ? `${LAMP_TYPES[loc.lamp.type]?.label ?? 'Lampe'} ${loc.lamp.watts} W, ${loc.lamp.hours} h` : '',
        issues: [], // alle Hinweise stehen vollständig im Abschnitt „Alle Hinweise der App-Regeln“
      };
      const devs = state.devices.filter((d) => d.locationId === loc.id);
      ctx.sensors = ['temperature', 'humidity', 'co2'].flatMap((m) => { const r = latestOf(devs, m); return r ? [{ label: METRICS[m].label, value: fmtValue(m, r.value), age: fmtAge(r.ts) }] : []; });
    }
    ctx.journal = plant.journal.slice(-20).map((e) => ({ date: e.date, kind: JOURNAL_KINDS[e.kind]?.label ?? e.kind, amount: e.amount, ph: e.ph, ec: e.ec, phOut: e.phOut, ecOut: e.ecOut, runoffPct: e.runoffPct, note: e.note }));
    ctx.hints = diagnose(plant.journal, { ph: targetsAt(plant, today).ph, ec: targetsAt(plant, today).ec }).map((h) => h.text);
    if (state.settings.water.hardness != null || state.settings.water.ec != null) ctx.water = { ...ctx.water, source: `Leitungswasser: ${[state.settings.water.hardness != null && `${state.settings.water.hardness} °dH`, state.settings.water.ec != null && `EC ${state.settings.water.ec}`, state.settings.water.ph != null && `pH ${state.settings.water.ph}`].filter(Boolean).join(', ')}` };
    ctx.tasks = tasksToday(plant).filter((t) => !t.done).map((t) => t.rule.title);
    ctx.sections = aiPlantSections(plant, s, { plan, item, loc });
  } else {
    ctx.plants = state.plants.map((p) => { const s = getStatus(p); return { name: p.name, typeName: PLANT_TYPES[p.type]?.name ?? p.type, phase: s.phase?.name, day: s.day }; });
    ctx.sections = aiOverviewSections();
  }
  return { system: `${systemPrompt({ today, hasPlant: Boolean(plant) })}\n\n${formatContext(ctx, opts)}`, ctx };
}

/** Von der KI vorgeschlagene Aktion nach Bestätigung des Nutzers ausführen. */
function aiApplyAction(plantId, a) {
  const plant = state.plants.find((p) => p.id === plantId);
  if (!plant) return false;
  if (a.type === 'calendar') {
    state.calendar.entries.push({ id: newId(), plantId, date: a.date, kind: 'other', title: a.title, ...(a.note ? { note: a.note } : {}) });
  } else if (a.type === 'plant_note') {
    plant.notes = `${plant.notes ? `${plant.notes}\n` : ''}${todayISO()}: ${a.text}`;
  } else {
    return false;
  }
  save();
  return true;
}

// Lizenz: Reiter „Upgrade“, Sperr-Hinweise, Admin-Werkzeuge (siehe upgradeui.js, Regeln in license.js)
const upgradeUI = createUpgradeUI({ esc, icon, rerender: () => render(), goUpgrade: () => { state.view = 'upgrade'; render(); }, downloadText: (...a) => downloadText(...a) });

const visiblePlants = () => state.plants.filter((p) => state.filter === 'all' || p.type === state.filter);

const VIEW_TITLES = { dashboard: 'Dashboard', tasks: 'Aufgaben', calendar: 'Kalender', locations: 'Orte & Licht', devices: 'Geräte', automation: 'Automatisierung', strains: 'Sorten', fertilizers: 'Dünger', substrates: 'Erden', harvests: 'Ernten', ai: 'KI-Assistent', diseases: 'Krankheiten', guide: 'Regelwerk', help: 'Hilfe & Anleitung', settings: 'Einstellungen', upgrade: 'Upgrade', about: 'Info & Lizenzen', imprint: 'Impressum' };
// Ansicht → Funktion, die sie freischaltet (Matrix: data/license-features.json)
const VIEW_FEATURE = { tasks: 'tasks', calendar: 'calendar', locations: 'locations_advisor', devices: 'devices', automation: 'automation', strains: 'strains', fertilizers: 'fertilizers', substrates: 'substrates', harvests: 'harvest', ai: 'ai_assistant', diseases: 'diseases', guide: 'guide' };

function render() {
  adviceCache = null;
  $('#view-title').textContent = VIEW_TITLES[state.view];
  $('#today-label').textContent = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const active = btn.dataset.view === state.view;
    btn.classList.toggle('bg-white/10', active);
    btn.classList.toggle('text-white', active);
    btn.classList.toggle('text-leaf-100/70', !active);
  });
  document.querySelectorAll('.foot-btn').forEach((btn) => btn.classList.toggle('text-white', btn.dataset.view === state.view));
  syncNavGroups();

  const openCount = state.plants.flatMap(tasksToday).filter((t) => !t.done).length;
  const badge = $('#nav-task-count');
  badge.textContent = openCount;
  badge.classList.toggle('hidden', openCount === 0);
  const bBadge = $('#bnav-task-count');
  bBadge.textContent = openCount;
  bBadge.classList.toggle('hidden', openCount === 0);
  document.querySelectorAll('.bnav-btn').forEach((btn) => {
    const active = btn.dataset.view === state.view;
    btn.classList.toggle('text-leaf-700', active);
    btn.classList.toggle('text-slate-500', !active);
  });
  setTrayStatus(openCount);
  document.querySelector('[data-view="ai"]')?.classList.toggle('hidden', !aiUI.isOn());

  $('#sidebar-types').innerHTML = TYPE_ORDER.filter((id) => state.plants.some((p) => p.type === id)).map((id) => {
    const t = PLANT_TYPES[id];
    const n = state.plants.filter((p) => p.type === id).length;
    return `<li><button data-action="filter" data-filter="${id}" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-leaf-100/80 hover:bg-white/5 hover:text-white">
      <span>${t.emoji}</span>${t.plural}<span class="ml-auto text-xs text-leaf-100/40">${n}</span></button></li>`;
  }).join('') || '<li class="px-2 text-xs text-leaf-100/40">Noch keine Pflanzen</li>';

  const views = { dashboard: renderDashboard, tasks: renderTasksView, calendar: renderCalendar, locations: renderLocations, devices: renderDevices, automation: renderAutomation, strains: renderStrains, fertilizers: () => fertUI.renderView(), substrates: () => subUI.renderView(), harvests: () => harvestUI.renderView(), ai: () => aiUI.renderView(), diseases: renderDiseases, guide: renderGuide, help: renderHelp, settings: renderSettings, upgrade: () => upgradeUI.renderView(), about: renderAbout, imprint: renderImprint };
  const gate = VIEW_FEATURE[state.view];
  $('#view').innerHTML = gate && !upgradeUI.can(gate) ? upgradeUI.locked(gate) : viewHelpBox(state.view) + views[state.view]();
  applyTooltips($('#view'));
  upgradeUI.markNav(VIEW_FEATURE);

  if (state.detailId && $('#dialog-detail').open) renderDetail();
  lucide.createIcons();
}

/* ---------------- Aufklappbare Menügruppen ---------------- */
const NAV_OPEN_KEY = 'growassistent.navGroupsOpen';
const navOpen = (() => { try { return new Set(JSON.parse(localStorage.getItem(NAV_OPEN_KEY) ?? '[]')); } catch { return new Set(); } })();
const saveNavOpen = () => { try { localStorage.setItem(NAV_OPEN_KEY, JSON.stringify([...navOpen])); } catch { /* ohne Speicher */ } };

/** Gruppe mit der aktiven Ansicht ist immer offen; sonst gilt, was der Nutzer auf-/zugeklappt hat. */
function syncNavGroups() {
  document.querySelectorAll('.nav-group').forEach((g) => {
    const hasActive = !!g.querySelector(`[data-action="nav"][data-view="${state.view}"]`);
    if (hasActive && g.dataset.lastActive !== state.view) navOpen.add(g.dataset.group);
    g.dataset.lastActive = hasActive ? state.view : '';
    const open = navOpen.has(g.dataset.group);
    g.classList.toggle('open', open);
    g.querySelectorAll('[data-action="nav-group"]').forEach((b) => b.setAttribute('aria-expanded', String(open)));
    const head = g.querySelector('.nav-head');
    if (head) {
      head.classList.toggle('text-white', hasActive);
      head.classList.toggle('text-leaf-100/70', !hasActive);
    }
  });
}

/* ---------------- Hilfe im Tab ---------------- */
const HELP_OPEN_KEY = 'growassistent.viewHelpOpen';
const helpOpen = (() => { try { return new Set(JSON.parse(localStorage.getItem(HELP_OPEN_KEY) ?? '[]')); } catch { return new Set(); } })();
const saveHelpOpen = () => { try { localStorage.setItem(HELP_OPEN_KEY, JSON.stringify([...helpOpen])); } catch { /* ohne Speicher */ } };

/** Einklappbare Kurzhilfe oben im Tab (Texte stammen aus help.js, keine Nutzereingaben). */
function viewHelpBox(view) {
  const h = VIEW_HELP[view];
  if (!h) return '';
  return `<details data-view-help="${view}" class="mb-4 rounded-xl border border-leaf-200 bg-leaf-50/60 px-4 py-2.5 text-sm" ${helpOpen.has(view) ? 'open' : ''}>
    <summary class="flex cursor-pointer items-center gap-2 font-medium text-leaf-900">${icon('circle-help', 'h-4 w-4')}Hilfe zu diesem Tab</summary>
    <ul class="mt-2 list-disc space-y-1 pl-6 text-slate-700">${h.items.map((t) => `<li>${t}</li>`).join('')}</ul>
    <button data-action="nav" data-view="help" data-goto="${h.section}" class="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-leaf-700 hover:underline">Ausführliche Anleitung ${icon('arrow-right', 'h-3 w-3')}</button>
  </details>`;
}

/** Setzt Tooltips (title) auf Schaltflächen, die noch keinen haben. */
function applyTooltips(root) {
  if (!root) return;
  root.querySelectorAll('[data-action]').forEach((el) => {
    const tip = ACTION_TIPS[el.dataset.action];
    if (tip && !el.hasAttribute('title')) el.setAttribute('title', tip);
  });
}

// Tooltips auch für nachträglich gerenderte Bereiche (Detail-Dialog, Teil-Updates)
let tipTimer = null;
new MutationObserver(() => { clearTimeout(tipTimer); tipTimer = setTimeout(() => applyTooltips(document.body), 50); })
  .observe(document.body, { childList: true, subtree: true });

document.addEventListener('toggle', (e) => {
  const v = e.target?.dataset?.viewHelp;
  if (!v) return;
  if (e.target.open) helpOpen.add(v); else helpOpen.delete(v);
  saveHelpOpen();
}, true);

/* ---------------- Bausteine ---------------- */
/** Filter-Tabs; ohne `all` nur Arten mit angelegten Pflanzen (bei 11 Arten sonst zu voll). */
function filterTabs({ all = false } = {}) {
  const ids = TYPE_ORDER.filter((id) => all || id === state.filter || state.plants.some((p) => p.type === id));
  const tabs = [['all', 'Alle', '🪴'], ...ids.map((id) => [id, PLANT_TYPES[id].plural, PLANT_TYPES[id].emoji])];
  return `<div class="flex flex-wrap gap-2">${tabs.map(([id, label, emoji]) => {
    const active = state.filter === id;
    const count = id === 'all' ? state.plants.length : state.plants.filter((p) => p.type === id).length;
    return `<button data-action="filter" data-filter="${id}"
      class="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition ${active ? 'border-leaf-600 bg-leaf-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}">
      <span>${emoji}</span>${label}<span class="${active ? 'text-white/70' : 'text-slate-400'}">${count}</span></button>`;
  }).join('')}</div>`;
}

function statCard(iconName, label, value, sub = '') {
  return `<div class="rounded-2xl border border-slate-200 bg-white p-4">
    <div class="flex items-center gap-2 text-sm text-slate-500">${icon(iconName)}${label}</div>
    <p class="mt-2 text-2xl font-bold text-slate-900">${value}</p>
    ${sub ? `<p class="text-xs text-slate-500">${sub}</p>` : ''}
  </div>`;
}

function timelineBar(status) {
  const { schedule, totalDays, day, type } = status;
  const segs = schedule.map((p) => {
    const width = ((p.endDay - p.startDay) / totalDays) * 100;
    const cls = day >= p.endDay ? type.theme.bar : day >= p.startDay ? type.theme.soft : 'bg-slate-200';
    return `<div title="${esc(p.name)}" class="h-full ${cls}" style="width:${width}%"></div>`;
  }).join('');
  const pos = Math.min(100, Math.max(0, (day / totalDays) * 100));
  return `<div class="relative mt-3">
    <div class="flex h-2 gap-0.5 overflow-hidden rounded-full">${segs}</div>
    ${status.planned ? '' : `<div class="absolute -top-1 h-4 w-1 rounded-full bg-slate-900" style="left:calc(${pos}% - 2px)"></div>`}
  </div>`;
}

function phaseLabel(status) {
  if (status.planned) return `Keimt in ${-status.day} Tag(en)`;
  if (status.finished) return 'Zyklus abgeschlossen';
  return status.phase.name;
}

/** Grafische Pflanze im aktuellen Wachstumsstand (siehe plantart.js). */
function plantArt(plant, s, cls = 'h-full w-full') {
  const phase = s.phase ?? s.schedule.at(s.finished ? -1 : 0);
  const t = s.phase ? (s.day - phase.startDay) / Math.max(1, phase.endDay - phase.startDay) : 1;
  return plantSvg({
    typeId: plant.type, phaseId: phase.id, t: Math.min(1, Math.max(0, t)), seed: plant.id,
    planned: s.planned, finished: s.finished, cls, label: `${s.type.name}: ${phaseLabel(s)}`,
  });
}

/** Alle Phasen der Pflanze als Bildleiste; die aktuelle ist hervorgehoben. */
function stageStrip(plant, s) {
  const cells = s.schedule.map((p) => {
    const cur = !s.planned && s.phase?.id === p.id;
    const past = s.day >= p.endDay;
    const t = cur ? (s.day - p.startDay) / Math.max(1, p.endDay - p.startDay) : past ? 1 : 0.6;
    return `<li class="flex w-[4.75rem] shrink-0 flex-col items-center gap-1 text-center ${!cur && !past ? 'opacity-50 grayscale' : ''}">
      <div class="h-[5.5rem] w-full rounded-xl ${cur ? `bg-leaf-50 ring-2 ${s.type.theme.ring}` : 'bg-slate-50'}">${plantSvg({ typeId: plant.type, phaseId: p.id, t: Math.min(1, t), seed: plant.id, cls: 'h-full w-full', label: p.name })}</div>
      <span class="text-[11px] font-medium leading-tight ${cur ? 'text-leaf-800' : 'text-slate-500'}">${esc(p.name)}</span>
      <span class="text-[10px] text-slate-400">${cur ? 'jetzt' : `${p.endDay - p.startDay} T.`}</span>
    </li>`;
  }).join('');
  return `<ol class="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">${cells}</ol>`;
}

function plantCard(plant) {
  const s = getStatus(plant);
  const { type, phase } = s;
  const location = locationOf(plant);
  const warnings = [
    ...sortIssues(advice().byPlant.get(plant.id) ?? []).filter((i) => i.level === 'danger' || i.level === 'warn'),
    ...(phase?.triggerOverdue ? [{ level: 'warn', text: `${phase.triggerOverdue.triggerTask} – geplanter Zeitpunkt erreicht.` }] : []),
    ...(phase?.warnings ?? []).map((text) => ({ level: 'warn', text })),
  ];
  return `<article data-action="open-detail" data-id="${plant.id}"
    class="cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-md">
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 items-center gap-3">
        <div class="h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-gradient-to-b from-sky-50 to-leaf-50" title="${esc(type.name)} · ${esc(phaseLabel(s))}">${plantArt(plant, s)}</div>
        <div class="min-w-0">
          <h3 class="truncate font-semibold text-slate-900">${esc(plant.name)}</h3>
          <p class="text-xs text-slate-500">${type.displayName} · gekeimt ${fmtDate(plant.germDate)}</p>
          ${location || type.strain ? `<p class="mt-0.5 flex flex-wrap gap-x-2 text-xs text-slate-400">
            ${location ? `<span class="inline-flex items-center gap-0.5">${icon('map-pin', 'h-3 w-3')}${esc(location.name)}</span>` : ''}
            ${type.strain ? `<span class="inline-flex items-center gap-0.5">${icon('library', 'h-3 w-3')}${esc(type.strain.name)}</span>` : ''}
          </p>` : ''}
        </div>
      </div>
      <span class="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">${s.planned ? 'geplant' : `Woche ${s.week}`}</span>
    </div>

    <div class="mt-4 flex items-center justify-between text-sm">
      <span class="rounded-md px-2 py-0.5 text-xs font-semibold ${type.theme.badge}">${phaseLabel(s)}</span>
      ${s.planned ? '' : `<span class="text-xs text-slate-500">Tag ${s.day + 1}</span>`}
    </div>
    ${timelineBar(s)}

    ${phase ? `<dl class="mt-4 grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2 text-xs">
      <div class="rounded-lg bg-slate-50 p-2"><dt class="flex items-center gap-1 text-slate-500">${icon('sun', 'h-3 w-3')}Licht</dt><dd class="mt-0.5 font-semibold text-slate-800">${lightLabel(phase.light)} h</dd></div>
      <div class="rounded-lg bg-slate-50 p-2"><dt class="flex items-center gap-1 text-slate-500">${icon('droplets', 'h-3 w-3')}Gießen</dt><dd class="mt-0.5 font-semibold text-slate-800">${waterShort(plant, phase)}</dd></div>
      <div class="rounded-lg bg-slate-50 p-2"><dt class="flex items-center gap-1 text-slate-500">${icon(phase.ph ? 'beaker' : 'thermometer', 'h-3 w-3')}${phase.ph ? 'pH' : 'Temp.'}</dt><dd class="mt-0.5 truncate font-semibold text-slate-800">${phase.ph ?? phase.temp.split(' ·')[0]}</dd></div>
    </dl>` : ''}

    ${location ? deviceSummary(location.id, { camClass: 'h-32' }) : ''}
    ${warnings.length ? issueLine(warnings[0], warnings.length - 1) : ''}
  </article>`;
}

function taskItem(task, { interactive = true } = {}) {
  const { rule, plant, type, done, overdueDays } = task;
  const checkbox = interactive && !rule.info
    ? `<button data-action="toggle-task" data-key="${task.key}" aria-label="Erledigt umschalten"
        class="grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 ${done ? 'border-leaf-600 bg-leaf-600 text-white' : 'border-slate-300 hover:border-leaf-500'}">${done ? icon('check', 'h-3 w-3') : ''}</button>`
    : `<span class="grid h-5 w-5 shrink-0 place-items-center text-slate-400">${icon(rule.info ? 'info' : 'circle-dashed')}</span>`;
  const badges = [
    overdueDays > 0 && !done ? `<span class="rounded bg-red-100 px-1.5 text-[11px] font-semibold text-red-700">${overdueDays} T. überfällig</span>` : '',
    rule.priority === 'high' && !done ? `<span class="rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">wichtig</span>` : '',
  ].join('');
  // Offene Reihen-Aufgabe auf anderes Datum legen – die Folgetermine richten sich danach aus (wie im Kalender)
  const movable = interactive && !done && !rule.info && !rule.once && !rule.triggerField && rule.every;
  const move = movable
    ? `<button data-action="cal-move" data-uid="${esc(`${plant.id}-task-${rule.id}-${todayISO()}`)}" aria-label="Auf anderes Datum verschieben" title="Auf anderes Datum verschieben – Folgetermine richten sich danach aus"
        class="shrink-0 rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-700">${icon('calendar-clock', 'h-4 w-4')}</button>` : '';
  const rain = interactive && !done && rule.id === 'water' && locationOf(plant)?.kind === 'outdoor'
    ? `<button data-action="rain-task" data-key="${task.key}" aria-label="Heute geregnet" title="Heute geregnet – zählt als gegossen"
        class="shrink-0 rounded p-1 text-slate-300 hover:bg-sky-50 hover:text-sky-600">${icon('cloud-rain', 'h-4 w-4')}</button>` : '';
  return `<li class="flex items-start gap-3 py-2.5 ${done ? 'opacity-50' : ''}">
    ${checkbox}
    <div class="min-w-0 flex-1">
      <p class="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-800 ${done ? 'line-through' : ''}">
        <span class="text-slate-400">${icon(rule.icon ?? 'circle')}</span>${esc(rule.title)} ${badges}
      </p>
      <p class="text-xs text-slate-500">${type.emoji} ${esc(plant.name)}${rule.detail ? ` · ${esc(rule.detail)}` : ''}</p>
    </div>
    ${rain}${move}
  </li>`;
}

function taskPanel(title, iconName, tasks, opts) {
  const open = tasks.filter((t) => !t.done && !t.rule.info).length;
  return `<section class="rounded-2xl border border-slate-200 bg-white p-5">
    <div class="mb-2 flex items-center justify-between">
      <h2 class="flex items-center gap-2 font-semibold text-slate-900">${icon(iconName)}${title}</h2>
      <span class="text-xs text-slate-500">${opts?.interactive === false ? `${tasks.length} geplant` : `${open} offen`}</span>
    </div>
    ${tasks.length
      ? `<ul class="divide-y divide-slate-100">${tasks.map((t) => taskItem(t, opts)).join('')}</ul>`
      : `<p class="py-6 text-center text-sm text-slate-400">Keine Aufgaben 🎉</p>`}
  </section>`;
}

function emptyState() {
  return `<div class="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-10 text-center">
    <div class="text-4xl">🌱</div>
    <h3 class="mt-3 font-semibold text-slate-900">${state.plants.length ? 'Keine Pflanzen in diesem Filter' : 'Noch keine Pflanzen angelegt'}</h3>
    <p class="mt-1 text-sm text-slate-500">Lege deine erste Pflanze mit Keimdatum an – Phasen und Aufgaben werden automatisch berechnet.</p>
    <button data-action="open-add" class="mt-4 inline-flex items-center gap-2 rounded-xl bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('plus')}Pflanze hinzufügen</button>
  </div>`;
}

/* ---------------- Views ---------------- */
function renderDashboard() {
  const plants = visiblePlants();
  const today = state.plants.flatMap(tasksToday);
  const open = today.filter((t) => !t.done).length;
  const done = today.length - open;

  // Nächste Ernte: Tage bis zum Start der nächsten Erntephase
  const harvestIn = state.plants.map((p) => {
    const s = getStatus(p);
    const h = s.schedule.find((ph) => ph.harvest);
    if (!h || s.day >= h.endDay) return null;
    return { plant: p, days: Math.max(0, h.startDay - s.day) };
  }).filter(Boolean).sort((a, b) => a.days - b.days)[0];

  const alerts = [...advice().byLocation.values()].flatMap((r) => r.issues).filter((i) => i.level === 'danger' || i.level === 'warn');
  const banner = alerts.length
    ? `<button data-action="nav" data-view="locations" class="flex w-full items-center gap-3 rounded-2xl border p-4 text-left text-sm ${alerts.some((a) => a.level === 'danger') ? 'border-red-200 bg-red-50 text-red-900 hover:bg-red-100' : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'}">
        ${icon(alerts.some((a) => a.level === 'danger') ? 'octagon-alert' : 'triangle-alert', 'h-5 w-5 shrink-0')}
        <span class="min-w-0"><strong>${alerts.length} Standort-Hinweis${alerts.length > 1 ? 'e' : ''}</strong> · ${esc(alerts[0].text)}</span>
        <span class="ml-auto hidden shrink-0 font-medium sm:inline">Orte ansehen →</span></button>`
    : state.plants.length && !state.locations.length
      ? `<button data-action="add-location" class="flex w-full items-center gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-left text-sm text-sky-900 hover:bg-sky-100">
          ${icon('map-pin', 'h-5 w-5 shrink-0')}<span>Lege Orte mit Licht an (Growbox, Fensterbank, Beet …) – dann prüft der Assistent, ob Lichtdauer und -stärke zu deinen Pflanzen passen.</span></button>`
      : '';

  const cannabisLight = state.plants
    .filter((p) => p.type === 'cannabis')
    .map((p) => getStatus(p).phase).filter(Boolean)
    .map((ph) => lightLabel(ph.light));

  return `<div class="space-y-6">
    ${banner}
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      ${statCard('sprout', 'Pflanzen', state.plants.length, `${state.plants.filter((p) => { const s = getStatus(p); return !s.planned && !s.finished; }).length} aktiv`)}
      ${statCard('list-checks', 'Aufgaben heute', `${done}/${today.length}`, open ? `${open} offen` : 'alles erledigt')}
      ${statCard('shopping-basket', 'Nächste Ernte', harvestIn ? (harvestIn.days === 0 ? 'jetzt' : `in ${harvestIn.days} T.`) : '—', harvestIn ? esc(harvestIn.plant.name) : '')}
      ${statCard('sun', 'Cannabis-Licht', cannabisLight.length ? [...new Set(cannabisLight)].join(' · ') : '—', cannabisLight.length ? 'Stunden an/aus' : 'keine Pflanze aktiv')}
    </div>

    <div class="grid gap-6 xl:grid-cols-3">
      <div class="space-y-4 xl:col-span-2">
        ${filterTabs()}
        ${plants.length ? `<div class="grid gap-4 md:grid-cols-2">${plants.map(plantCard).join('')}</div>` : emptyState()}
      </div>
      <div class="space-y-4">
        ${taskPanel('Heute', 'calendar-check', collectTasks(tasksToday))}
        ${taskPanel('Morgen', 'calendar-days', collectTasks(tasksTomorrow), { interactive: false })}
      </div>
    </div>
  </div>`;
}

function renderTasksView() {
  const tomorrow = addDays(todayISO(), 1);
  return `<div class="space-y-4">
    ${filterTabs()}
    <div class="grid gap-6 lg:grid-cols-2">
      ${taskPanel(`Heute · ${fmtDate(todayISO(), { weekday: 'short', day: '2-digit', month: '2-digit' })}`, 'calendar-check', collectTasks(tasksToday))}
      ${taskPanel(`Morgen · ${fmtDate(tomorrow, { weekday: 'short', day: '2-digit', month: '2-digit' })}`, 'calendar-days', collectTasks(tasksTomorrow), { interactive: false })}
    </div>
  </div>`;
}

function renderGuide() {
  const types = state.filter === 'all' ? TYPE_ORDER : [state.filter];
  return `<div class="space-y-6">
    ${filterTabs({ all: true })}
    ${types.flatMap(profilesOfType).map((t) => {
      const id = t.id;
      return `<section class="rounded-2xl border border-slate-200 bg-white p-6">
        <div class="flex items-center gap-3">
          <span class="text-3xl">${t.emoji}</span>
          <div><h2 class="text-lg font-bold text-slate-900">${t.displayName}</h2><p class="text-sm text-slate-500">${t.feeder}${t.phTarget ? ` · pH ${t.phTarget}` : ''}</p></div>
        </div>
        <p class="mt-3 text-sm text-slate-600">${esc(t.summary)}</p>
        <div class="mt-4 grid gap-3 md:grid-cols-2">
          ${t.rules.map((r) => `<div class="flex gap-3 rounded-xl bg-slate-50 p-3">
            <span class="mt-0.5 text-slate-500">${icon(r.icon)}</span>
            <div><p class="text-sm font-semibold text-slate-800">${esc(r.title)}</p><p class="text-sm text-slate-600">${esc(r.text)}</p></div>
          </div>`).join('')}
        </div>
        <div class="mt-4 overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="text-xs uppercase text-slate-500"><tr>
              <th class="py-2 pr-4">Phase</th><th class="py-2 pr-4">Dauer</th><th class="py-2 pr-4">Licht</th><th class="py-2 pr-4">Gießen</th><th class="py-2 pr-4">Düngung</th>${id === 'cannabis' ? '<th class="py-2 pr-4">pH</th><th class="py-2 pr-4">EC</th>' : ''}<th class="py-2">Klima</th>
            </tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${t.phases.map((p) => `<tr>
                <td class="py-2 pr-4 font-medium text-slate-800">${p.name}</td>
                <td class="py-2 pr-4 whitespace-nowrap">${p.days} T.${p.trigger ? ' <span class="text-xs text-slate-400">(ab Umstellung)</span>' : ''}</td>
                <td class="py-2 pr-4 whitespace-nowrap">${lightLabel(p.light)}${p.light.note ? `<span class="block text-xs text-slate-400">${p.light.note}</span>` : ''}</td>
                <td class="py-2 pr-4 whitespace-nowrap">${p.waterEvery ? `alle ${p.waterEvery} T.` : '—'}</td>
                <td class="py-2 pr-4">${p.npk}</td>
                ${id === 'cannabis' ? `<td class="py-2 pr-4 whitespace-nowrap">${p.ph ?? '—'}</td><td class="py-2 pr-4 whitespace-nowrap">${p.ec ?? '—'}</td>` : ''}
                <td class="py-2 text-slate-600">${p.temp}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${offersTraining(t) ? `<div class="mt-4 space-y-2">
          <h3 class="text-sm font-semibold text-slate-900">Training – Anleitungen</h3>
          ${TRAINING_ORDER.map((m) => trainingGuide(m, { auto: t.variantId === 'auto' })).join('')}
        </div>` : ''}
      </section>`;
    }).join('')}
  </div>`;
}

/* ---------------- Detail-Dialog ---------------- */
function renderDetail() {
  const plant = state.plants.find((p) => p.id === state.detailId);
  if (!plant) { $('#dialog-detail').close(); return; }
  const s = getStatus(plant);
  const { type } = s;

  const tab = (id, label, iconName, count = 0) => {
    const active = state.detailTab === id;
    return `<button data-action="detail-tab" data-tab="${id}"
      class="flex items-center gap-1.5 border-b-2 px-1 pb-2 text-sm font-medium ${active ? 'border-leaf-600 text-leaf-700' : 'border-transparent text-slate-500 hover:text-slate-700'}">
      ${icon(iconName)}${label}${count ? `<span class="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">${count}</span>` : ''}</button>`;
  };

  $('#detail-content').innerHTML = `
    <div class="flex items-start gap-4 p-6 pb-4">
      <div class="h-24 w-20 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-b from-sky-50 to-leaf-50">${plantArt(plant, s)}</div>
      <div class="min-w-0 flex-1">
        <h2 class="truncate text-xl font-bold text-slate-900">${esc(plant.name)}</h2>
        <p class="text-sm text-slate-500">${type.displayName}${type.strain ? ` · ${esc(type.strain.name)}` : ''} · gekeimt ${fmtDate(plant.germDate)}</p>
        <div class="mt-2 flex flex-wrap gap-2 text-xs">
          <span class="rounded-md px-2 py-0.5 font-semibold ${type.theme.badge}">${phaseLabel(s)}</span>
          ${s.planned ? '' : `<span class="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">Woche ${s.week} · Tag ${s.day + 1}</span>`}
        </div>
      </div>
      <button data-action="close-dialog" class="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Schließen">${icon('x', 'h-5 w-5')}</button>
    </div>
    <div class="flex gap-5 overflow-x-auto border-b border-slate-100 px-6">
      ${tab('timeline', 'Verlauf', 'git-commit-vertical')}${tab('feeding', 'Düngeplan', 'flask-conical')}${tab('journal', 'Protokoll', 'notebook-pen', plant.journal.length)}${tab('photos', 'Fotos', 'camera')}${tab('harvest', 'Ernte', 'scale')}
    </div>
    <div class="max-h-[60vh] space-y-6 overflow-y-auto p-6">
      ${state.detailTab === 'photos' ? (upgradeUI.can('photo_diary') ? photoUI.section(plant) : upgradeUI.locked('photo_diary', { compact: true })) : state.detailTab === 'harvest' ? (upgradeUI.can('harvest') ? harvestUI.section(plant) : upgradeUI.locked('harvest', { compact: true })) : state.detailTab === 'journal' ? journalSection(plant) : state.detailTab === 'feeding' ? (upgradeUI.can('feeding_plan') ? fertUI.planSection(plant, s, s.phase ? waterPlan(plant, s.phase) : null) : upgradeUI.locked('feeding_plan', { compact: true })) : timelineSection(plant, s)}
    </div>
    <div class="flex justify-between gap-2 border-t border-slate-100 p-4">
      <button data-action="delete-plant" data-id="${plant.id}" class="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50">${icon('trash-2')}<span class="hidden sm:inline">Löschen</span></button>
      <div class="flex gap-2">
        <button data-action="duplicate-plant" data-id="${plant.id}" class="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100" title="Neue Pflanze mit denselben Einstellungen anlegen">${icon('copy')}<span class="hidden sm:inline">Duplizieren</span></button>
        ${aiUI.isOn() ? `<button data-action="ai-ask" data-id="${plant.id}" class="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">${icon('bot')}KI fragen</button>` : ''}
        <button data-action="edit-plant" data-id="${plant.id}" class="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">${icon('pencil')}Bearbeiten</button>
        <button data-action="close-dialog" class="rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200">Schließen</button>
      </div>
    </div>`;
}

/* ---------------- Klima-Verlauf (Detail → Verlauf) ---------------- */
async function loadClimate(plant) {
  const c = state.climate;
  Object.assign(c, { plantId: plant.id, loading: true, series: { temperature: [], humidity: [] } });
  const loc = locationOf(plant);
  const devs = state.devices.filter((d) => d.locationId === loc?.id && ['sensor', 'controller'].includes(d.kind));
  const { sinceMs } = rangeOf(c.days);
  const series = { temperature: [], humidity: [] };
  await Promise.all(devs.map(async (d) => {
    try { for (const p of await readingHistory(d.id, sinceMs)) if (series[p.metric]) series[p.metric].push({ ts: p.ts, value: p.value }); } catch { /* ohne Verlauf */ }
  }));
  if (c.plantId !== plant.id) return;
  c.series = series;
  c.loading = false;
  if ($('#dialog-detail').open && state.detailId === plant.id && state.detailTab === 'timeline') { renderDetail(); lucide.createIcons(); }
}

/** Liniendiagramm mit Zielband (aktuelle Phase) und Phasen-Markierungen. */
function climateChart({ title, points, band, markers, digits = 1, unit = '', stroke }) {
  if (points.length < 2) return '';
  const W = 320, H = 116, P = { l: 32, r: 8, t: 8, b: 16 };
  const vals = points.map((p) => p.value);
  let lo = Math.min(...vals, band ? band[0] : Infinity);
  let hi = Math.max(...vals, band ? band[1] : -Infinity);
  if (hi - lo < 1) { lo -= 0.5; hi += 0.5; }
  const t0 = points[0].ts, t1 = points.at(-1).ts;
  const x = (ts) => P.l + ((ts - t0) / Math.max(1, t1 - t0)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const day = (ts) => new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  return `<figure class="rounded-xl border border-slate-200 p-3">
    <figcaption class="mb-1 flex flex-wrap justify-between gap-x-2 text-xs text-slate-500"><span class="font-medium text-slate-700">${title}</span><span>Ø ${avg.toLocaleString('de-DE', { maximumFractionDigits: digits })}${unit} · ${Math.min(...vals).toLocaleString('de-DE', { maximumFractionDigits: digits })}–${Math.max(...vals).toLocaleString('de-DE', { maximumFractionDigits: digits })}${unit}${band ? ` · Ziel ${band[0]}–${band[1]}${unit}` : ''}</span></figcaption>
    <svg viewBox="0 0 ${W} ${H}" class="h-28 w-full" role="img" aria-label="${title}-Verlauf">
      ${band ? `<rect x="${P.l}" y="${y(band[1]).toFixed(1)}" width="${W - P.l - P.r}" height="${Math.max(1, y(band[0]) - y(band[1])).toFixed(1)}" class="fill-leaf-100"></rect>` : ''}
      ${markers.map((m) => `<line x1="${x(m.ts).toFixed(1)}" x2="${x(m.ts).toFixed(1)}" y1="${P.t}" y2="${H - P.b}" stroke-dasharray="3 3" class="stroke-slate-300"></line><text x="${(x(m.ts) + 2).toFixed(1)}" y="${P.t + 7}" class="fill-slate-500 text-[8px]">${esc(m.name)}</text>`).join('')}
      <text x="${P.l - 4}" y="${(y(hi) + 3).toFixed(1)}" text-anchor="end" class="fill-slate-400 text-[8px]">${hi.toFixed(digits)}</text>
      <text x="${P.l - 4}" y="${y(lo).toFixed(1)}" text-anchor="end" class="fill-slate-400 text-[8px]">${lo.toFixed(digits)}</text>
      <text x="${P.l}" y="${H - 3}" class="fill-slate-400 text-[8px]">${day(t0)}</text><text x="${W - P.r}" y="${H - 3}" text-anchor="end" class="fill-slate-400 text-[8px]">${day(t1)}</text>
      <polyline points="${points.map((p) => `${x(p.ts).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')}" fill="none" stroke-width="1.6" stroke-linejoin="round" class="${stroke}"></polyline>
    </svg></figure>`;
}

function climateSection(plant, s) {
  const loc = locationOf(plant);
  if (!loc) return '';
  const devs = state.devices.filter((d) => d.locationId === loc.id && ['sensor', 'controller'].includes(d.kind));
  if (!devs.length) return '';
  const c = state.climate;
  if (c.plantId !== plant.id) { loadClimate(plant); }
  const { bucketMs } = rangeOf(c.days);
  const temp = bucketSeries(c.series.temperature, bucketMs);
  const hum = bucketSeries(c.series.humidity, bucketMs);
  const markers = temp.length ? phaseMarkers(s.schedule, plant.germDate, temp[0].ts, temp.at(-1).ts) : [];
  const targets = climateTargets(`${s.phase?.temp ?? ''}`);
  const vpdBand = vpdTargetFor(plant.type, s.phase?.id);
  const charts = [
    climateChart({ title: 'Temperatur', points: temp, band: targets.temp, markers, unit: ' °C', stroke: 'stroke-amber-500' }),
    climateChart({ title: 'Luftfeuchte', points: hum, band: targets.rh, markers, unit: ' %', digits: 0, stroke: 'stroke-sky-500' }),
    climateChart({ title: 'VPD', points: vpdSeries(temp, hum), band: vpdBand, markers, unit: ' kPa', digits: 2, stroke: 'stroke-violet-500' }),
  ].join('');
  return `<section class="space-y-2">
    <div class="flex items-center justify-between gap-2"><h3 class="text-sm font-semibold text-slate-900">${icon('thermometer', 'mr-1 inline h-4 w-4')}Klima am Ort „${esc(loc.name)}“</h3>
      <select data-change="climate-range" aria-label="Zeitraum" class="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs">${[[1, '24 Stunden'], [7, '7 Tage'], [30, '30 Tage']].map(([d, l]) => `<option value="${d}" ${c.days === d ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${c.loading ? '<p class="text-xs text-slate-500">Lädt …</p>' : charts ? `<div class="grid gap-3 sm:grid-cols-2">${charts}</div><p class="text-[11px] text-slate-400">Grünes Band = Ziel der aktuellen Phase; gestrichelte Linien = Phasenwechsel.</p>` : '<p class="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">Noch keine Messwerte im gewählten Zeitraum.</p>'}
  </section>`;
}

/** Eine Trainingsmethode mit Anleitung (aufklappbar). */
function trainingGuide(method, { open = false, auto = false } = {}) {
  const t = TRAINING_METHODS[method];
  const list = (items, cls, iconName) => items.map((x) => `<li class="flex gap-2">${icon(iconName, `mt-0.5 h-3.5 w-3.5 shrink-0 ${cls}`)}${esc(x)}</li>`).join('');
  return `<details class="group rounded-xl border border-slate-200 bg-white" ${open ? 'open' : ''}>
    <summary class="flex cursor-pointer list-none items-center gap-2 p-3 text-sm font-semibold text-slate-800">
      ${icon(t.icon, 'h-4 w-4 text-leaf-600')}${t.label}
      <span class="ml-auto text-xs font-normal text-slate-500 group-open:hidden">Anleitung</span>
      <span class="text-slate-400 transition group-open:rotate-90">${icon('chevron-right')}</span>
    </summary>
    <div class="space-y-3 border-t border-slate-100 p-3 text-sm text-slate-700">
      <p class="text-slate-600">${esc(t.short)}</p>
      ${auto && !t.autoOk ? `<p class="flex gap-2 rounded-lg bg-amber-50 p-2 text-amber-800">${icon('triangle-alert', 'mt-0.5 h-3.5 w-3.5 shrink-0')}Für Autoflower nicht empfohlen – die Wachstumsphase ist zu kurz zur Erholung.</p>` : ''}
      <p><span class="font-medium text-slate-800">Wann:</span> ${esc(t.when)}</p>
      <div><p class="font-medium text-slate-800">So geht's</p>
        <ol class="mt-1 list-decimal space-y-1 pl-5">${t.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>
      <div><p class="font-medium text-slate-800">Tipps</p><ul class="mt-1 space-y-1">${list(t.tips, 'text-leaf-600', 'lightbulb')}</ul></div>
      <div><p class="font-medium text-slate-800">Häufige Fehler</p><ul class="mt-1 space-y-1">${list(t.mistakes, 'text-amber-600', 'triangle-alert')}</ul></div>
    </div>
  </details>`;
}

/** Trainings-Karte in der Pflanzenansicht: gewählte Methoden mit Anleitung. */
function trainingSection(plant, s) {
  if (!offersTraining(s.type)) return '';
  const methods = activeTraining(plant);
  const auto = s.type.variantId === 'auto';
  const inVeg = s.phase?.id === 'veg' || s.phase?.id === 'seedling';
  return `<div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-sm font-semibold text-slate-900">Training</h3>
      <button data-action="edit-plant" data-id="${plant.id}" class="text-xs font-medium text-leaf-700 hover:underline">Auswahl ändern</button>
    </div>
    ${methods.length
      ? methods.map((m) => trainingGuide(m, { open: inVeg && methods.length === 1, auto })).join('')
      : '<p class="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Kein Training gewählt. Topping, LST oder Mainlining lassen sich über „Auswahl ändern“ hinzufügen – Anleitungen stehen auch im Regelwerk.</p>'}
  </div>`;
}

function timelineSection(plant, s) {
  const { type } = s;
  const triggerPhase = type.phases.find((p) => p.trigger);

  const timeline = s.schedule.map((p) => {
    const state_ = s.day >= p.endDay ? 'done' : s.day >= p.startDay ? 'current' : 'future';
    const start = addDays(plant.germDate, p.startDay);
    const end = addDays(plant.germDate, p.endDay - 1);
    const dot = { done: `${type.theme.bar} border-transparent`, current: `bg-white ${type.theme.ring} ring-4 border-transparent`, future: 'bg-white border-slate-300' }[state_];
    return `<li class="relative pb-5 pl-8 last:pb-0">
      <span class="absolute left-[7px] top-4 h-full w-0.5 bg-slate-200"></span>
      <span class="absolute left-0 ${state_ === 'current' ? 'top-4' : 'top-1'} h-4 w-4 rounded-full border-2 ${dot}"></span>
      <div class="${state_ === 'current' ? 'rounded-xl bg-slate-50 p-3' : ''}">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <p class="font-semibold ${state_ === 'future' ? 'text-slate-500' : 'text-slate-900'}">${p.name}${state_ === 'current' ? ' <span class="text-xs font-normal text-slate-500">· aktuell</span>' : ''}</p>
          <p class="text-xs text-slate-500">${fmtDate(start, { day: '2-digit', month: '2-digit' })} – ${fmtDate(end, { day: '2-digit', month: '2-digit' })} · ${p.endDay - p.startDay} T.${p.trigger && !plant[p.trigger] ? ' (geplant)' : ''}</p>
        </div>
        <p class="mt-1 text-xs text-slate-600">☀ ${lightLabel(p.light)} h · 💧 ${waterShort(plant, p)} · 🧪 ${p.npk}${p.ph ? ` · pH ${p.ph}` : ''}${p.ec ? ` · EC ${p.ec}` : ''}</p>
        ${state_ === 'current' ? `
          <ul class="mt-2 space-y-1 text-sm text-slate-700">${p.tips.map((tip) => `<li class="flex gap-2">${icon('lightbulb', 'mt-0.5 h-3.5 w-3.5 shrink-0 text-leaf-600')}${esc(tip)}</li>`).join('')}</ul>
          ${(p.warnings ?? []).map((w) => `<p class="mt-2 flex gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">${icon('triangle-alert', 'mt-0.5 h-3.5 w-3.5 shrink-0')}${esc(w)}</p>`).join('')}` : ''}
      </div>
    </li>`;
  }).join('');

  return `
    ${stageStrip(plant, s)}
    ${plantContext(plant)}
    ${climateSection(plant, s)}
    ${trainingSection(plant, s)}
    ${triggerPhase ? `<div class="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
      <label class="block text-sm font-medium text-emerald-900">Auf 12/12 umgestellt am</label>
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <input type="date" value="${plant[triggerPhase.trigger] ?? ''}" min="${plant.germDate}" data-change="set-trigger" data-id="${plant.id}" data-field="${triggerPhase.trigger}"
          class="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-sm">
        ${plant[triggerPhase.trigger] ? '' : `<button data-action="trigger-today" data-id="${plant.id}" data-field="${triggerPhase.trigger}" class="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">Heute umgestellt</button>`}
      </div>
      <p class="mt-2 text-xs text-emerald-800">Bestimmt den Start der Blüte. Ohne Datum bleibt die Pflanze im Wachstum (18/6).</p>
    </div>` : ''}
    <ol>${timeline}</ol>
    ${plantDiseases(plant)}
    ${plant.notes ? `<div><h3 class="text-sm font-semibold text-slate-900">Notizen</h3><p class="mt-1 whitespace-pre-line text-sm text-slate-600">${esc(plant.notes)}</p></div>` : ''}`;
}

/* ---------------- Gieß- & Messprotokoll ---------------- */

/** Zielbereiche (pH/EC) der Phase, in der sich die Pflanze am Datum befand. */
function targetsAt(plant, iso) {
  const s = getStatus(plant, iso);
  const phase = s.phase ?? (s.finished ? s.schedule.at(-1) : s.schedule[0]);
  return { ph: parseRange(phase.ph ?? s.type.phTarget), ec: parseRange(phase.ec), phase };
}

const inRange = (v, range) => range && v >= range[0] && v <= range[1];

function valueBadge(label, value, range, digits = 1) {
  const cls = !range ? 'bg-slate-100 text-slate-700' : inRange(value, range) ? 'bg-leaf-100 text-leaf-700' : 'bg-red-100 text-red-700';
  const hint = range ? ` title="Ziel ${range[0]}–${range[1]}"` : '';
  return `<span${hint} class="rounded px-1.5 text-xs font-semibold ${cls}">${label} ${value.toFixed(digits)}</span>`;
}

/** Kleiner Verlaufs-Chart (inline SVG) mit Zielband der aktuellen Phase. */
function trendChart(title, points, domain, band) {
  if (points.length < 2) return '';
  const W = 320, H = 96, P = { l: 28, r: 8, t: 8, b: 18 };
  const lo = Math.min(domain[0], ...points.map((p) => p.value));
  const hi = Math.max(domain[1], ...points.map((p) => p.value));
  const span = Math.max(1, daysBetween(points[0].date, points.at(-1).date));
  const x = (p) => P.l + (daysBetween(points[0].date, p.date) / span) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const line = points.map((p) => `${x(p).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  return `<figure class="rounded-xl border border-slate-200 p-3">
    <figcaption class="mb-1 flex justify-between text-xs text-slate-500"><span class="font-medium text-slate-700">${title}</span>${band ? `<span>Ziel ${band[0]}–${band[1]}</span>` : ''}</figcaption>
    <svg viewBox="0 0 ${W} ${H}" class="h-24 w-full" role="img" aria-label="${title}-Verlauf">
      ${band ? `<rect x="${P.l}" y="${y(band[1])}" width="${W - P.l - P.r}" height="${Math.max(1, y(band[0]) - y(band[1]))}" class="fill-leaf-100"></rect>` : ''}
      <text x="${P.l - 4}" y="${y(hi) + 4}" text-anchor="end" class="fill-slate-400 text-[9px]">${hi.toFixed(1)}</text>
      <text x="${P.l - 4}" y="${y(lo)}" text-anchor="end" class="fill-slate-400 text-[9px]">${lo.toFixed(1)}</text>
      <text x="${P.l}" y="${H - 4}" class="fill-slate-400 text-[9px]">${fmtDate(points[0].date, { day: '2-digit', month: '2-digit' })}</text>
      <text x="${W - P.r}" y="${H - 4}" text-anchor="end" class="fill-slate-400 text-[9px]">${fmtDate(points.at(-1).date, { day: '2-digit', month: '2-digit' })}</text>
      <polyline points="${line}" fill="none" stroke-width="2" stroke-linejoin="round" class="stroke-slate-700"></polyline>
      ${points.map((p) => `<circle cx="${x(p).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3.5" class="${!p.range || inRange(p.value, p.range) ? 'fill-leaf-600' : 'fill-red-500'} stroke-white" stroke-width="1.5"><title>${fmtDate(p.date)}: ${p.value}</title></circle>`).join('')}
    </svg>
  </figure>`;
}

function journalSection(plant) {
  const today = todayISO();
  const now = targetsAt(plant, today);
  const entries = [...plant.journal].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const lastPh = entries.find((e) => e.ph != null);
  const lastEc = entries.find((e) => e.ec != null);
  const lastWater = entries.find((e) => e.kind !== 'measure');
  const weekMl = entries
    .filter((e) => daysBetween(e.date, today) < 7)
    .reduce((sum, e) => sum + (e.amount ?? 0), 0);

  const series = (key) => [...entries].reverse().filter((e) => e[key] != null).slice(-20)
    .map((e) => ({ date: e.date, value: e[key], range: targetsAt(plant, e.date)[key] }));

  const stat = (label, value, sub = '') => `<div class="rounded-xl bg-slate-50 p-3">
    <p class="text-xs text-slate-500">${label}</p><p class="mt-0.5 font-semibold text-slate-900">${value}</p>${sub ? `<p class="text-xs text-slate-500">${sub}</p>` : ''}</div>`;
  const daysAgo = (iso) => { const d = daysBetween(iso, today); return d === 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`; };

  const field = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';

  const hints = diagnose(entries, { ph: now.ph, ec: now.ec });
  const hintBox = hints.length ? `<div class="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
      <p class="flex items-center gap-1.5 text-sm font-semibold text-amber-900">${icon('stethoscope', 'h-4 w-4')}Auswertung deiner Messwerte</p>
      ${hints.map((h) => `<p class="flex gap-2 text-sm ${h.level === 'warn' ? 'text-amber-900' : 'text-slate-700'}">${icon(h.level === 'warn' ? 'triangle-alert' : 'info', 'mt-0.5 h-4 w-4 shrink-0')}<span>${esc(h.text)}${h.diseaseId ? ` <button data-action="open-disease" data-id="${esc(h.diseaseId)}" class="font-medium underline">Mehr dazu</button>` : ''}</span></p>`).join('')}
      <p class="text-[11px] text-slate-500">Verdachtsmomente aus deinen Werten – keine Diagnose. Schau immer auch auf die Pflanze selbst.</p></div>` : '';

  return `
    ${hintBox}
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
      ${stat('Letzter pH', lastPh ? valueBadge('pH', lastPh.ph, targetsAt(plant, lastPh.date).ph) : '—', lastPh ? daysAgo(lastPh.date) : now.ph ? `Ziel ${now.ph[0]}–${now.ph[1]}` : '')}
      ${stat('Letzter EC', lastEc ? valueBadge('EC', lastEc.ec, targetsAt(plant, lastEc.date).ec) : '—', lastEc ? daysAgo(lastEc.date) : now.ec ? `Ziel ${now.ec[0]}–${now.ec[1]}` : '')}
      ${stat('Zuletzt gegossen', lastWater ? daysAgo(lastWater.date) : '—', lastWater ? JOURNAL_KINDS[lastWater.kind].label : '')}
      ${stat('Wasser (7 Tage)', weekMl ? `${(weekMl / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })} l` : '—')}
    </div>

    <div class="grid gap-3 sm:grid-cols-2">
      ${trendChart('pH', series('ph'), [5.0, 7.5], now.ph)}
      ${trendChart('EC (mS/cm)', series('ec'), [0, 2.5], now.ec)}
    </div>

    <form data-form="journal" data-id="${plant.id}" class="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-3">
      <label class="text-xs font-medium text-slate-600">Datum
        <input type="date" name="date" value="${today}" max="${today}" min="${plant.germDate}" required class="${field}"></label>
      <label class="text-xs font-medium text-slate-600">Art
        <select name="kind" class="${field}">${Object.entries(JOURNAL_KINDS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></label>
      <label class="text-xs font-medium text-slate-600">Menge (ml)
        <input type="number" name="amount" min="0" max="100000" step="10" inputmode="numeric" placeholder="z. B. 500" class="${field}"></label>
      <label class="text-xs font-medium text-slate-600">pH
        <input type="number" name="ph" min="0" max="14" step="0.1" inputmode="decimal" placeholder="${now.ph ? `${now.ph[0]}–${now.ph[1]}` : 'z. B. 6.3'}" class="${field}"></label>
      <label class="text-xs font-medium text-slate-600">EC (mS/cm)
        <input type="number" name="ec" min="0" max="10" step="0.1" inputmode="decimal" placeholder="${now.ec ? `${now.ec[0]}–${now.ec[1]}` : 'optional'}" class="${field}"></label>
      <label class="text-xs font-medium text-slate-600">Ablauf-pH <span class="font-normal text-slate-400">(Runoff)</span>
        <input type="number" name="phOut" min="0" max="14" step="0.1" inputmode="decimal" placeholder="optional" class="${field}"></label>
      <label class="text-xs font-medium text-slate-600">Ablauf-EC <span class="font-normal text-slate-400">(Runoff)</span>
        <input type="number" name="ecOut" min="0" max="10" step="0.1" inputmode="decimal" placeholder="optional" class="${field}"></label>
      <label class="text-xs font-medium text-slate-600">Ablaufmenge <span class="font-normal text-slate-400">(% der Gießmenge)</span>
        <input type="number" name="runoffPct" min="0" max="100" step="5" inputmode="numeric" placeholder="Ziel 10–20" class="${field}"></label>
      <label class="text-xs font-medium text-slate-600">Notiz
        <input name="note" maxlength="200" placeholder="optional" class="${field}"></label>
      <button type="submit" class="col-span-2 flex items-center justify-center gap-2 rounded-lg bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700 sm:col-span-3">${icon('plus')}Eintragen</button>
      <p class="col-span-2 text-xs text-slate-500 sm:col-span-3">Gießen und Düngen haken die passenden Aufgaben des Tages automatisch ab.</p>
    </form>

    ${entries.length ? `<ul class="divide-y divide-slate-100">${entries.map((e) => {
      const kind = JOURNAL_KINDS[e.kind] ?? JOURNAL_KINDS.measure;
      const t = targetsAt(plant, e.date);
      const badges = [
        e.amount != null ? `<span class="rounded bg-sky-100 px-1.5 text-xs font-semibold text-sky-700">${e.amount.toLocaleString('de-DE')} ml</span>` : '',
        e.ph != null ? valueBadge('pH', e.ph, t.ph) : '',
        e.ec != null ? valueBadge('EC', e.ec, t.ec) : '',
        e.phOut != null ? `<span title="Ablauf (Runoff)" class="rounded bg-slate-100 px-1.5 text-xs font-semibold text-slate-700">Ablauf pH ${e.phOut.toFixed(1)}</span>` : '',
        e.ecOut != null ? `<span title="Ablauf (Runoff)" class="rounded bg-slate-100 px-1.5 text-xs font-semibold text-slate-700">Ablauf EC ${e.ecOut.toFixed(1)}</span>` : '',
        e.runoffPct != null ? `<span title="Ablaufmenge" class="rounded bg-slate-100 px-1.5 text-xs font-semibold text-slate-700">Ablauf ${e.runoffPct} %</span>` : '',
      ].join('');
      return `<li class="flex items-start gap-3 py-2.5">
        <span class="mt-0.5 text-slate-400">${icon(kind.icon)}</span>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-slate-800">${kind.label} <span class="text-xs font-normal text-slate-500">· ${fmtDate(e.date)} · ${t.phase.name}</span></p>
          ${badges ? `<div class="mt-1 flex flex-wrap gap-1.5">${badges}</div>` : ''}
          ${e.note ? `<p class="mt-1 text-xs text-slate-600">${esc(e.note)}</p>` : ''}
        </div>
        <button data-action="delete-entry" data-id="${plant.id}" data-entry="${e.id}" class="rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-600" aria-label="Eintrag löschen">${icon('trash-2', 'h-3.5 w-3.5')}</button>
      </li>`;
    }).join('')}</ul>` : '<p class="py-4 text-center text-sm text-slate-400">Noch keine Einträge.</p>'}`;
}

function addJournalEntry(plantId, fd) {
  const plant = state.plants.find((p) => p.id === plantId);
  if (!plant) return;
  const num = (key, min, max) => {
    const raw = String(fd.get(key) ?? '').trim().replace(',', '.');
    if (raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= min && n <= max ? n : NaN;
  };
  const entry = {
    id: newId(),
    date: fd.get('date'),
    kind: fd.get('kind'),
    amount: num('amount', 0, 100_000),
    ph: num('ph', 0, 14),
    ec: num('ec', 0, 10),
    phOut: num('phOut', 0, 14),
    ecOut: num('ecOut', 0, 10),
    runoffPct: num('runoffPct', 0, 100),
    note: String(fd.get('note') ?? '').trim(),
  };
  if ([entry.amount, entry.ph, entry.ec, entry.phOut, entry.ecOut, entry.runoffPct].some(Number.isNaN)) { alert('Bitte gültige Werte eingeben (pH 0–14, EC 0–10 mS/cm).'); return; }
  if (!JOURNAL_KINDS[entry.kind] || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date ?? '') || entry.date > todayISO()) { alert('Bitte ein gültiges Datum wählen (nicht in der Zukunft).'); return; }
  if (entry.kind === 'measure' && entry.ph == null && entry.ec == null) { alert('Für eine Messung bitte pH oder EC angeben.'); return; }
  for (const key of ['amount', 'ph', 'ec', 'phOut', 'ecOut', 'runoffPct', 'note']) if (entry[key] == null || entry[key] === '') delete entry[key];

  plant.journal.push(entry);
  for (const ruleId of JOURNAL_KINDS[entry.kind].completes) markDone(plant.id, ruleId, entry.date);
  save();
  render();
}

/* ================================================================== */
/* Formular „Pflanze hinzufügen / bearbeiten“                          */
/* ================================================================== */
function openPlantDialog(plant = null, preset = {}) {
  const form = $('#form-add');
  const f = form.elements;
  form.reset();
  f.plantId.value = plant?.id ?? '';
  $('#dialog-add-title').textContent = plant ? 'Pflanze bearbeiten' : 'Neue Pflanze';
  $('#dialog-add-submit').textContent = plant ? 'Speichern' : 'Anlegen';

  const currentType = plant?.type ?? preset.type ?? TYPE_ORDER[0];
  $('#type-options').innerHTML = TYPE_ORDER.map((id) => {
    const t = PLANT_TYPES[id];
    return `<label class="cursor-pointer">
      <input type="radio" name="type" value="${id}" class="peer sr-only" ${id === currentType ? 'checked' : ''}>
      <span class="flex flex-col items-center gap-0.5 rounded-xl border-2 border-slate-200 p-2 text-xs font-medium text-slate-600 peer-checked:border-leaf-600 peer-checked:bg-leaf-50 peer-checked:text-leaf-900">
        <span class="text-xl">${t.emoji}</span>${t.name}
      </span>
    </label>`;
  }).join('');

  f.name.value = plant?.name ?? preset.name ?? '';
  f.germDate.value = plant?.germDate ?? todayISO();
  f.flipDate.value = plant?.flipDate ?? '';
  f.notes.value = plant?.notes ?? '';
  f.potLiters.value = plant?.potLiters ?? '';
  f.substrate.innerHTML = Object.entries(SUBSTRATES).map(([id, sub]) => `<option value="${id}" ${id === (plant?.substrate ?? DEFAULT_SUBSTRATE) ? 'selected' : ''}>${sub.label}</option>`).join('');
  f.substrateId.innerHTML = subUI.plantOptions(plant?.substrateId);
  f.potType.innerHTML = Object.entries(POT_TYPES).map(([id, t]) => `<option value="${id}" ${id === (plant?.potType ?? 'plastic') ? 'selected' : ''}>${t.label}</option>`).join('');
  f.locationId.innerHTML = `<option value="">Kein Ort</option>${state.locations.map((l) =>
    `<option value="${l.id}" ${l.id === plant?.locationId ? 'selected' : ''}>${esc(l.name)} (${LOCATION_KINDS[l.kind].label})</option>`).join('')}`;
  $('#training-options').innerHTML = TRAINING_ORDER.map((m) => {
    const t = TRAINING_METHODS[m];
    // Neue Pflanzen: nichts vorgewählt; vorhandene: gespeicherte Auswahl (alte Pflanzen: wie bisher Topping + LST)
    const checked = plant ? trainingActive(plant, m) : false;
    return `<label class="flex cursor-pointer items-start gap-2">
      <input type="checkbox" name="training" value="${m}" ${checked ? 'checked' : ''} class="mt-0.5 h-4 w-4 rounded border-slate-300 text-leaf-600 focus:ring-leaf-500">
      <span class="text-sm"><span class="font-medium text-slate-800">${t.label}</span><span class="block text-xs text-slate-500">${esc(t.short)}</span></span>
    </label>`;
  }).join('');
  strainSelectValue = plant?.strainId ?? preset.strainId ?? '';
  fillStrainSelect();
  $('#variant-options').dataset.type = '';
  updatePlantFormFields(plant?.variant);
  $('#dialog-add').showModal();
  f.name.focus();
}

let strainSelectValue = '';

/** Füllt die Sortenauswahl passend zur gewählten Pflanzenart. */
function fillStrainSelect() {
  const f = $('#form-add').elements;
  const typeId = f.type.value;
  const strains = allStrains().filter((s) => s.plant === typeId);
  const option = (s) => `<option value="${s.id}" ${s.id === strainSelectValue ? 'selected' : ''}>${esc(s.name)}</option>`;
  const group = (type, label) => {
    const opts = strains.filter((s) => s.type === type);
    return opts.length ? `<optgroup label="${label}">${opts.map(option).join('')}</optgroup>` : '';
  };
  const body = typeId === 'cannabis' ? `${group('photo', 'Photoperiodisch')}${group('auto', 'Autoflower')}` : strains.map(option).join('');
  f.strainId.innerHTML = `<option value="">Keine bestimmte Sorte</option>${body}`;
  if (!strains.some((s) => s.id === strainSelectValue)) f.strainId.value = '';
}

/** Blendet Varianten-Auswahl und 12/12-Datum je nach Art/Variante ein. */
function updatePlantFormFields(preferredVariant, typeChanged = false) {
  const f = $('#form-add').elements;
  const type = PLANT_TYPES[f.type.value];
  const box = $('#variant-options');
  if (typeChanged) { strainSelectValue = ''; fillStrainSelect(); } else if (f.strainId) strainSelectValue = f.strainId.value;

  if (type.variants && box.dataset.type !== type.id) {
    const selected = type.variants[preferredVariant] ? preferredVariant : type.defaultVariant;
    box.innerHTML = Object.entries(type.variants).map(([id, v]) => `<label class="cursor-pointer">
      <input type="radio" name="variant" value="${id}" class="peer sr-only" ${id === selected ? 'checked' : ''}>
      <span class="block rounded-lg border-2 border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 peer-checked:border-leaf-600 peer-checked:bg-leaf-50 peer-checked:text-leaf-900">${v.label}</span>
    </label>`).join('');
  }
  if (!type.variants) box.innerHTML = '';
  box.dataset.type = type.variants ? type.id : '';
  $('#variant-field').classList.toggle('hidden', !type.variants);
  const hasStrains = allStrains().some((s) => s.plant === type.id);
  $('#strain-field').classList.toggle('hidden', !hasStrains);
  $('#strain-field').classList.toggle('block', hasStrains);

  // Eine gewählte Sorte bestimmt die Variante
  const strain = type.variants && f.strainId.value ? getStrainOption(f.strainId.value) : null;
  for (const radio of box.querySelectorAll('input[name="variant"]')) {
    if (strain) radio.checked = radio.value === strain.type;
    radio.disabled = Boolean(strain) && radio.value !== strain.type;
    radio.nextElementSibling.classList.toggle('opacity-40', radio.disabled);
  }

  const variant = type.variants ? f.variant?.value : null;
  const hasTrigger = profileOf({ type: type.id, variant }).phases.some((p) => p.trigger === 'flipDate');
  // Training nur bei Arten mit Trainings-Aufgaben (Cannabis); Hinweis bei Autoflower
  const profile = profileOf({ type: type.id, variant });
  const training = offersTraining(profile);
  $('#training-field').classList.toggle('hidden', !training);
  $('#training-field').classList.toggle('block', training);
  $('#training-auto-hint').classList.toggle('hidden', !(training && variant === 'auto'));
  $('#flip-field').classList.toggle('hidden', !hasTrigger);
  $('#flip-field').classList.toggle('block', hasTrigger);
}

function handlePlantSubmit(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const data = {
    name: String(fd.get('name') ?? '').trim(),
    type: fd.get('type'),
    germDate: fd.get('germDate'),
    notes: String(fd.get('notes') ?? '').trim(),
  };
  if (!data.name || !PLANT_TYPES[data.type] || !data.germDate) return;
  const hasVariants = Boolean(PLANT_TYPES[data.type].variants);
  const picked = fd.get('strainId') ? getStrainOption(fd.get('strainId')) : null;
  const strain = picked && picked.plant === data.type ? picked : null;
  const variant = hasVariants ? (strain ? strain.type : fd.get('variant')) : null;
  const locationId = state.locations.some((l) => l.id === fd.get('locationId')) ? fd.get('locationId') : null;
  const hasTrigger = profileOf({ ...data, variant }).phases.some((p) => p.trigger === 'flipDate');
  const flip = hasTrigger ? fd.get('flipDate') : '';
  if (flip && flip <= data.germDate) { alert('Das Umstellungsdatum muss nach dem Keimdatum liegen.'); return; }

  const id = fd.get('plantId');
  const existing = id ? state.plants.find((p) => p.id === id) : null;
  if (id && !existing) return;
  const plant = existing ?? { id: newId(), createdAt: todayISO(), journal: [] };
  Object.assign(plant, data);
  if (variant) plant.variant = variant; else delete plant.variant;
  if (strain) plant.strainId = strain.id; else delete plant.strainId;
  if (locationId) plant.locationId = locationId; else delete plant.locationId;
  const pot = Number(String(fd.get('potLiters') ?? '').replace(',', '.'));
  if (pot > 0 && pot <= 1000) plant.potLiters = Math.round(pot * 10) / 10; else delete plant.potLiters;
  const substrate = String(fd.get('substrate') ?? '');
  if (SUBSTRATES[substrate] && substrate !== DEFAULT_SUBSTRATE) plant.substrate = substrate; else delete plant.substrate;
  const prevPot = existing ? plant.potLiters : null;
  const prevSub = existing ? plant.substrateId : null;
  const subItem = subUI.find(String(fd.get('substrateId') ?? ''));
  if (subItem) { plant.substrateId = subItem.id; if (subItem.medium !== DEFAULT_SUBSTRATE) plant.substrate = subItem.medium; else delete plant.substrate; } else delete plant.substrateId;
  const potType = String(fd.get('potType') ?? '');
  if (POT_TYPES[potType] && potType !== 'plastic') plant.potType = potType; else delete plant.potType;
  if (flip) plant.flipDate = flip; else delete plant.flipDate;
  if (offersTraining(profileOf({ ...data, variant }))) {
    const picked = new Set(fd.getAll('training'));
    plant.training = Object.fromEntries(TRAINING_ORDER.map((m) => [m, picked.has(m)]));
  }
  if (!existing) state.plants.push(plant);
  // Einpflanzen bzw. Umtopfen (anderer Topf oder andere Erde): Topfvolumen vom Erden-Vorrat abziehen
  let stockNote = '';
  if (plant.substrateId && plant.potLiters && (!existing || plant.potLiters !== prevPot || plant.substrateId !== prevSub)) {
    const c = subUI.consume(plant.substrateId, plant.potLiters);
    if (c) stockNote = c.short ? 'Der Erden-Vorrat hat nicht gereicht und steht jetzt auf 0 l.' : `Erden-Vorrat: ${plant.potLiters.toLocaleString('de-DE')} l abgezogen, ${c.left.toLocaleString('de-DE')} l übrig.`;
  }

  save();
  $('#dialog-add').close();
  render();
  if (stockNote) alert(stockNote);
}

const getStrainOption = (id) => allStrains().find((s) => s.id === id) ?? null;

/* ================================================================== */
/* Orte, Licht & Empfehlungen                                          */
/* ================================================================== */
const normalizeLamp = (l) => (l && LAMP_TYPES[l.type] && Number(l.hours) >= 0 && Number(l.hours) <= 24
  ? {
    type: l.type,
    watts: Math.max(0, Number(l.watts) || 0),
    hours: Number(l.hours),
    start: /^\d{2}:\d{2}$/.test(l.start ?? '') ? l.start : '06:00',
  }
  : null);

const normalizeLocations = (list) => (Array.isArray(list) ? list : [])
  .filter((l) => l && l.id && LOCATION_KINDS[l.kind])
  .map((l) => ({
    id: String(l.id),
    name: String(l.name ?? 'Ort').slice(0, 40),
    kind: l.kind,
    latitude: Number.isFinite(Number(l.latitude)) ? Math.min(70, Math.max(-70, Number(l.latitude))) : DEFAULT_LATITUDE,
    area: Number(l.area) > 0 ? Number(l.area) : null,
    usedArea: Number(l.usedArea) > 0 ? Number(l.usedArea) : null,
    orientation: ['south', 'east', 'west', 'north'].includes(l.orientation) ? l.orientation : 'south',
    leafOffset: Number.isFinite(Number(l.leafOffset)) && l.leafOffset !== '' && l.leafOffset !== null ? Math.min(5, Math.max(-5, Number(l.leafOffset))) : 0,
    lamp: normalizeLamp(l.lamp),
    notes: String(l.notes ?? '').slice(0, 500),
  }));

const normalizeStrainList = (list) => (Array.isArray(list) ? list : []).flatMap((s) => {
  try { return [normalizeStrain(s)]; } catch { return []; }
});

const locationOf = (plant) => state.locations.find((l) => l.id === plant.locationId) ?? null;
const fmtHours = (h) => `${(Math.round(h * 10) / 10).toLocaleString('de-DE')} h`;
const addTime = (hhmm, hours) => {
  const [h, m] = hhmm.split(':').map(Number);
  const total = (h * 60 + m + Math.round(hours * 60)) % 1440;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
};

/** Standort-Analyse aller Orte – einmal pro Render berechnet. */
let adviceCache = null;
function advice() {
  if (adviceCache) return adviceCache;
  const today = todayISO();
  const byLocation = new Map();
  const byPlant = new Map();
  for (const loc of state.locations) {
    const plants = state.plants.filter((p) => p.locationId === loc.id);
    const raw = analyzeLocation(loc, plants, (p) => getStatus(p, today), today, {
      ...locationDeviceContext(loc.id),
      others: state.locations.filter((o) => o.id !== loc.id).map((o) => ({ name: o.name, hours: locationLight(o, today).hours })),
    });
    // Ignorierte Warnungsarten ausblenden (Orte → „Ignorieren“)
    const ignoredKeys = new Set(state.settings.ignoredIssues.filter((k) => k.startsWith(`${loc.id}|`)).map((k) => k.split('|')[1]));
    const shown = raw.issues.filter((i) => !(i.key && ignoredKeys.has(i.key)));
    const hidden = raw.issues.filter((i) => i.key && ignoredKeys.has(i.key));
    if (hidden.length && !shown.some((i) => ['danger', 'warn', 'ok'].includes(i.level))) {
      shown.push({ level: 'ok', text: `Keine offenen Warnungen (${hidden.length} ignoriert).` });
    }
    const result = { ...raw, issues: sortIssues(shown), ignored: hidden.length, ignoredKeys: [...ignoredKeys] };
    byLocation.set(loc.id, result);
    for (const issue of result.issues) {
      // Ortsweite Konflikte betreffen alle Pflanzen des Orts
      const ids = issue.plantId ? [issue.plantId] : issue.level === 'danger' ? plants.map((p) => p.id) : [];
      for (const id of ids) byPlant.set(id, [...(byPlant.get(id) ?? []), issue]);
    }
  }
  adviceCache = { byLocation, byPlant };
  return adviceCache;
}

const ISSUE_STYLE = {
  danger: ['bg-red-50 text-red-800', 'octagon-alert'],
  warn: ['bg-amber-50 text-amber-800', 'triangle-alert'],
  info: ['bg-sky-50 text-sky-800', 'info'],
  ok: ['bg-leaf-50 text-leaf-800', 'circle-check'],
};

/** Kompakte Zeile für Pflanzenkarten. */
function issueLine(issue, more = 0) {
  const [cls, ic] = ISSUE_STYLE[issue.level];
  return `<p class="mt-3 flex items-start gap-1.5 rounded-lg p-2 text-xs ${cls}">${icon(ic, 'mt-0.5 h-3.5 w-3.5 shrink-0')}<span>${esc(issue.text)}${more > 0 ? ` <span class="opacity-70">(+${more} weitere)</span>` : ''}</span></p>`;
}

/** Ausführliche Liste mit Aktions-Buttons. */
function issueList(issues, locationId = '') {
  return `<ul class="space-y-2">${issues.map((i) => {
    const [cls, ic] = ISSUE_STYLE[i.level];
    const a = i.action;
    const btnCls = 'mt-1.5 rounded-md border border-black/10 bg-white/70 px-2 py-1 text-xs font-semibold hover:bg-white';
    let btn = '';
    if (a?.type === 'edit-location' && locationId) btn = `<button data-action="edit-location" data-id="${locationId}" class="${btnCls}">Ort bearbeiten</button>`;
    else if (a && a.type !== 'edit-location') {
      btn = `<button data-action="advice-action" data-type="${a.type}" data-location="${locationId}" data-plant="${a.plantId ?? ''}" data-hours="${a.hours ?? ''}" class="${btnCls}">${esc(a.label ?? 'Übernehmen')}</button>`;
    }
    if (i.key && locationId) {
      btn += ` <button data-action="ignore-issue" data-location="${locationId}" data-key="${i.key}" title="Diese Warnungsart für diesen Ort ausblenden" class="${btnCls}">${icon('eye-off', 'mr-1 inline h-3 w-3')}Ignorieren</button>`;
    }
    return `<li class="flex gap-2 rounded-lg p-2.5 text-sm ${cls}">${icon(ic, 'mt-0.5 h-4 w-4 shrink-0')}<div>${esc(i.text)}${btn ? `<div>${btn}</div>` : ''}</div></li>`;
  }).join('')}</ul>`;
}

/** 24-h-Balken: wann ist Licht an? */
function lightBar(loc, light) {
  const segs = [];
  const push = (start, hours) => {
    const s = start % 24;
    if (s + hours <= 24) segs.push([s, hours]);
    else { segs.push([s, 24 - s]); segs.push([0, hours - (24 - s)]); }
  };
  if (loc.lamp && loc.lamp.hours > 0) {
    const [h, m] = loc.lamp.start.split(':').map(Number);
    push(h + m / 60, loc.lamp.hours);
  }
  if (light.daylight) push(13 - light.daylight / 2, light.daylight); // Sonnenhöchststand ca. 13 Uhr (MESZ)
  return `<div class="relative h-3 overflow-hidden rounded-full bg-slate-800" title="0–24 Uhr">
    ${segs.map(([s, len]) => `<div class="absolute inset-y-0 bg-amber-300/90" style="left:${(s / 24) * 100}%;width:${(len / 24) * 100}%"></div>`).join('')}
  </div>
  <div class="mt-1 flex justify-between text-[10px] text-slate-400"><span>0</span><span>6</span><span>12</span><span>18</span><span>24 Uhr</span></div>`;
}

/** Hinweis auf ausgeblendete Warnungsarten mit „Wieder anzeigen“. */
function ignoredIssueNote(locId) {
  const keys = state.settings.ignoredIssues.filter((k) => k.startsWith(`${locId}|`)).map((k) => k.split('|')[1]);
  if (!keys.length) return '';
  const hidden = advice().byLocation.get(locId)?.ignored ?? 0;
  return `<div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">${icon('eye-off', 'h-3.5 w-3.5')}
    <span>Ignoriert: ${keys.map((k) => esc(ISSUE_KEYS[k] ?? k)).join(', ')}${hidden ? ` (${hidden} aktuell ausgeblendet)` : ''}</span>
    <button data-action="unignore-issues" data-location="${locId}" class="font-medium text-slate-700 underline hover:text-slate-900">Wieder anzeigen</button></div>`;
}

function locationCard(loc) {
  const { light, issues } = advice().byLocation.get(loc.id);
  const kind = LOCATION_KINDS[loc.kind];
  const plants = state.plants.filter((p) => p.locationId === loc.id);
  const lamp = loc.lamp;
  const stat = (label, value, sub = '') => `<div class="rounded-lg bg-slate-50 p-2"><dt class="text-xs text-slate-500">${label}</dt><dd class="mt-0.5 text-sm font-semibold text-slate-900">${value}</dd>${sub ? `<dd class="text-[11px] text-slate-500">${sub}</dd>` : ''}</div>`;

  return `<article class="rounded-2xl border border-slate-200 bg-white p-5">
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 items-center gap-3">
        <div class="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">${icon(kind.icon, 'h-5 w-5')}</div>
        <div class="min-w-0">
          <h3 class="truncate font-semibold text-slate-900">${esc(loc.name)}</h3>
          <p class="text-xs text-slate-500">${kind.label}${loc.area ? ` · ${loc.area.toLocaleString('de-DE')} m²` : ''}</p>
        </div>
      </div>
      <div class="flex shrink-0 gap-1">
        <button data-action="edit-location" data-id="${loc.id}" class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Ort bearbeiten">${icon('pencil')}</button>
        <button data-action="delete-location" data-id="${loc.id}" class="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Ort löschen">${icon('trash-2')}</button>
      </div>
    </div>

    <dl class="mt-4 grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">
      ${stat('Licht heute', fmtHours(light.hours), light.daylight != null ? `Tag ${fmtHours(light.daylight)}` : '')}
      ${stat('Lampe', lamp ? `${LAMP_TYPES[lamp.type].label} ${lamp.watts} W` : '—', lamp ? `${lamp.hours}/${24 - lamp.hours} · ${lamp.start}–${addTime(lamp.start, lamp.hours)}` : '')}
      ${stat('Lichtstärke', light.ppfd != null ? `${light.ppfd} µmol/m²/s` : '—', light.ppfd != null ? `PPFD${light.wm2 != null ? `, ${Math.round(light.wm2)} W/m² LED-äquiv.` : ''}` : '')}
    </dl>
    <div class="mt-3">${lightBar(loc, light)}</div>
    ${deviceSummary(loc.id)}
    ${locationAutomations(loc.id)}

    <div class="mt-4">
      <p class="mb-1.5 text-xs font-medium text-slate-500">Pflanzen (${plants.length})</p>
      ${plants.length ? `<div class="flex flex-wrap gap-1.5">${plants.map((p) => {
        const s = getStatus(p);
        return `<button data-action="open-detail" data-id="${p.id}" class="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-xs hover:border-slate-300 hover:bg-slate-50">
          <span>${s.type.emoji}</span><span class="font-medium text-slate-800">${esc(p.name)}</span><span class="text-slate-400">· ${phaseLabel(s)}</span></button>`;
      }).join('')}</div>` : '<p class="text-sm text-slate-400">Noch keine Pflanzen – beim Anlegen oder Bearbeiten einer Pflanze diesen Ort wählen.</p>'}
    </div>

    <div class="mt-4">${issueList(issues, loc.id)}</div>
    ${ignoredIssueNote(loc.id)}
    ${loc.notes ? `<p class="mt-3 whitespace-pre-line text-xs text-slate-500">${esc(loc.notes)}</p>` : ''}
  </article>`;
}

/* ---------------- Lichtrechner ---------------- */
/** Ziel des Lichtrechners aus den Pflanzen am Ort mit der Lampe: das anspruchsvollste (höchste PPFD) zählt. */
function autoLightTarget() {
  const loc = state.locations.find((l) => l.lamp?.watts);
  const today = todayISO();
  const keys = state.plants
    .filter((p) => loc && p.locationId === loc.id)
    .map((p) => { const s = getStatus(p, today); return s.phase ? lightTargetFor(s.type.id, s.phase.id) : null; })
    .filter(Boolean);
  keys.sort((a, b) => LIGHT_TARGETS[b].ppfd[0] - LIGHT_TARGETS[a].ppfd[0]);
  return keys[0] ?? 'veg';
}
const effectiveLightTarget = () => (state.lightCalc.target === 'auto' ? autoLightTarget() : state.lightCalc.target);

function lightCalcResult() {
  const c = state.lightCalc;
  const ppfd = ppfdEstimate({ watts: Number(c.watts), areaM2: Number(c.area), efficacy: Number(c.efficacy) });
  if (ppfd == null) return '<p class="text-sm text-slate-500">Trag Lampenleistung (Watt am Netzteil) und Fläche ein.</p>';
  const a = lightAssess({ ppfd, hours: Number(c.hours), target: effectiveLightTarget() });
  const tone = { ok: 'bg-leaf-50 text-leaf-900', low: 'bg-amber-50 text-amber-900', high: 'bg-red-50 text-red-900' }[a.status];
  return `<div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <div class="rounded-xl bg-slate-50 p-3"><p class="text-xs text-slate-500">PPFD (geschätzt)</p><p class="font-semibold text-slate-900">${a.ppfd} µmol/m²/s</p></div>
      <div class="rounded-xl bg-slate-50 p-3"><p class="text-xs text-slate-500">DLI</p><p class="font-semibold text-slate-900">${a.dli != null ? a.dli.toLocaleString('de-DE') : '—'} mol/m²/Tag</p><p class="text-xs ${a.dliInRange ? 'text-leaf-700' : 'text-amber-700'}">Ziel ${a.target.dli[0]}–${a.target.dli[1]}</p></div>
      <div class="rounded-xl bg-slate-50 p-3"><p class="text-xs text-slate-500">Ziel-PPFD</p><p class="font-semibold text-slate-900">${a.target.ppfd[0]}–${a.target.ppfd[1]}</p><p class="text-xs text-slate-500">Zielmitte bei ${a.dimPct} % Leistung</p></div></div>
    <p class="mt-2 rounded-lg p-2.5 text-sm ${tone}">${esc(a.text)}</p>`;
}

function lightCalcCard() {
  const c = state.lightCalc;
  if (c.watts === '' && c.area === '') {
    const loc = state.locations.find((l) => l.lamp?.watts);
    if (loc) { c.efficacy = String(LAMP_EFFICACY[loc.lamp.type] ?? 2.5); c.watts = String(loc.lamp.watts); c.area = loc.usedArea || loc.area ? String(loc.usedArea || loc.area) : ''; c.hours = String(loc.lamp.hours ?? 18); }
  }
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const num = (name, label, val, step = 'any') => `<label class="block text-xs font-medium text-slate-600">${label}<input name="${name}" data-input="light-calc" value="${esc(val)}" type="number" min="0" step="${step}" inputmode="decimal" class="${field}"></label>`;
  return `<details id="light-calc" class="rounded-2xl border border-slate-200 bg-white p-4" ${state.lightCalcOpen ? 'open' : ''}>
    <summary class="cursor-pointer text-sm font-semibold text-slate-800">${icon('sun', 'mr-1.5 inline h-4 w-4')}Lichtrechner: PPFD, DLI und Dimm-Empfehlung</summary>
    <div class="mt-3 space-y-3">
      <div class="grid gap-3 sm:grid-cols-5">
        ${num('watts', 'Lampe (Watt, echter Verbrauch)', c.watts)}${num('area', 'Fläche (m²)', c.area)}
        <label class="block text-xs font-medium text-slate-600">Effizienz
          <select name="efficacy" data-input="light-calc" class="${field}">${[['1.2', 'Leuchtstoff/ESL (1,2 µmol/J)'], ['1.7', 'NDL/HPS (1,7)'], ['2.0', 'einfache LED (2,0)'], ['2.5', 'gute LED (2,5)'], ['2.8', 'sehr gute LED (2,8)']].map(([v, l]) => `<option value="${v}" ${c.efficacy === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${num('hours', 'Licht (h/Tag)', c.hours)}
        <label class="block text-xs font-medium text-slate-600">Ziel
          <select name="target" data-input="light-calc" class="${field}"><option value="auto" ${c.target === 'auto' ? 'selected' : ''}>automatisch (nach Pflanzen am Ort)</option>${Object.entries(LIGHT_TARGETS).map(([id, t]) => `<option value="${id}" ${c.target === id ? 'selected' : ''}>${t.label}</option>`).join('')}</select></label>
      </div>
      <div id="light-result">${lightCalcResult()}</div>
      <p class="text-xs text-slate-400">Schätzung: Leistung × Effizienz × 0,7 (Anteil, der die Pflanzen erreicht) ÷ Fläche. Ein Quantum-Messgerät (PAR-Meter) ist genauer.</p>
    </div></details>`;
}

function renderLocations() {
  const unassigned = state.plants.filter((p) => !locationOf(p));
  return `<div class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="max-w-2xl text-sm text-slate-500">Orte bündeln Pflanzen unter demselben Licht. Aus Lichtdauer, Lichtstärke und der aktuellen Phase jeder Pflanze entstehen Empfehlungen und Warnungen – z. B. bei Lichtkonflikten zwischen Wachstum und Blüte.</p>
      <button data-action="add-location" class="flex shrink-0 items-center gap-2 rounded-xl bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('map-pin')}Ort hinzufügen</button>
    </div>
    ${state.locations.length
      ? `<div class="grid gap-4 lg:grid-cols-2">${state.locations.map(locationCard).join('')}</div>`
      : `<div class="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-10 text-center">
          <div class="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-slate-100 text-slate-500">${icon('map-pin', 'h-6 w-6')}</div>
          <h3 class="mt-3 font-semibold text-slate-900">Noch keine Orte</h3>
          <p class="mt-1 text-sm text-slate-500">Lege z. B. „Growbox“, „Fensterbank Küche“ oder „Hochbeet“ an und hinterlege das Licht.</p>
          <button data-action="add-location" class="mt-4 inline-flex items-center gap-2 rounded-xl bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('plus')}Ort hinzufügen</button>
        </div>`}
    ${lightCalcCard()}
    ${unassigned.length ? `<section class="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 class="text-sm font-semibold text-slate-900">Ohne Ort (${unassigned.length})</h2>
      <p class="text-xs text-slate-500">Für diese Pflanzen gibt es noch keine Licht-Empfehlungen.</p>
      <div class="mt-3 flex flex-wrap gap-1.5">${unassigned.map((p) => `<button data-action="edit-plant" data-id="${p.id}" class="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50">${profileOf(p).emoji} ${esc(p.name)} ${icon('pencil', 'h-3 w-3')}</button>`).join('')}</div>
    </section>` : ''}
  </div>`;
}

/** Ort & Sorte einer Pflanze + Hinweise (Detail-Dialog). */
function plantContext(plant) {
  const prof = profileOf(plant);
  const loc = locationOf(plant);
  const res = loc ? advice().byLocation.get(loc.id) : null;
  const issues = sortIssues(advice().byPlant.get(plant.id) ?? []);
  const dashed = 'rounded-xl border-2 border-dashed border-slate-200 p-3 text-left text-sm text-slate-500 hover:border-slate-300 hover:bg-slate-50';

  const locCard = loc
    ? `<div class="rounded-xl bg-slate-50 p-3">
        <p class="flex items-center gap-1.5 text-xs text-slate-500">${icon('map-pin', 'h-3.5 w-3.5')}Ort</p>
        <p class="mt-0.5 font-semibold text-slate-900">${esc(loc.name)}</p>
        <p class="text-xs text-slate-500">${LOCATION_KINDS[loc.kind].label} · heute ${fmtHours(res.light.hours)} Licht${loc.lamp ? ` · ${LAMP_TYPES[loc.lamp.type].label} ${loc.lamp.watts} W` : ''}</p>
        ${deviceSummary(loc.id, { cameras: false })}
      </div>`
    : `<button data-action="edit-plant" data-id="${plant.id}" class="${dashed}">${icon('map-pin', 'mr-1 inline h-3.5 w-3.5')}Kein Ort – zuweisen für Licht-Empfehlungen</button>`;

  let strainCard = '';
  if (prof.variants) {
    const st = prof.strain;
    strainCard = st
      ? `<div class="flex gap-3 rounded-xl bg-slate-50 p-3">
          ${strainImage(st, 'h-12 w-12 rounded-lg text-sm')}
          <div class="min-w-0">
            <p class="flex items-center gap-1.5 text-xs text-slate-500">${icon('library', 'h-3.5 w-3.5')}Sorte</p>
            <p class="truncate font-semibold text-slate-900">${esc(st.name)}</p>
            <p class="text-xs text-slate-500">${esc(strainDuration(st))}${st.water?.note ? ` · ${esc(st.water.note)}` : ''}</p>
          </div>
        </div>`
      : `<button data-action="edit-plant" data-id="${plant.id}" class="${dashed}">${icon('library', 'mr-1 inline h-3.5 w-3.5')}Keine Sorte gewählt – Sorte zuweisen</button>`;
  }

  const status = getStatus(plant);
  const plan = waterPlan(plant, status.phase);
  const stat = (label, value) => `<div class="rounded-lg bg-white/70 p-2"><dt class="text-[11px] text-sky-700">${label}</dt><dd class="mt-0.5 text-sm font-semibold">${value}</dd></div>`;
  const climateText = plan?.climate
    ? [plan.climate.temp != null ? `${plan.climate.temp.toLocaleString('de-DE', { maximumFractionDigits: 1 })} °C` : null, plan.climate.hum != null ? `${Math.round(plan.climate.hum)} % rF` : null].filter(Boolean).join(' · ')
    : null;
  const repot = repotHint({ typeId: plant.type, phaseId: status.phase?.id, isAuto: plant.variant === 'auto', potLiters: plant.potLiters });
  const waterCard = plan
    ? `<div class="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
        <p class="flex items-center gap-1.5 text-xs text-sky-700">${icon('droplets', 'h-3.5 w-3.5')}Gießempfehlung · Phase „${esc(status.phase.name)}“</p>
        <p class="mt-1 text-xs text-sky-800">${[plan.substrate.label, plant.potLiters ? `${plant.potLiters}-l-${esc(plan.potType.label)}` : null, climateText ? `Klima am Ort: ${climateText}` : null].filter(Boolean).map(esc).join(' · ')}</p>
        <dl class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          ${stat('Gieß-Intervall', esc(plan.intervalLabel))}
          ${plan.label ? stat('Wasser je Gabe', `ca. ${plan.label}`) : ''}
          ${plan.label ? stat('Tagesbedarf', `ca. ${plan.perDayLabel}`) : ''}
          ${plan.label ? stat('Gaben pro Woche', `${plan.timesPerWeek}×`) : ''}
          ${plan.label ? stat('Wochenbedarf', `ca. ${plan.perWeekLabel}`) : ''}
          ${stat('Ziel-Trocknung', esc(plan.dryback))}
        </dl>
        <p class="mt-2 text-xs text-sky-800">${esc(plan.substrate.hint)} ${esc(plan.substrate.runoff)} Richtwerte – bei Hitze oder voll durchwurzeltem Topf öfter, bei kühlem Wetter seltener gießen.${plant.potLiters ? '' : ' Mit Topfgröße berechnet die App auch die Wassermenge.'}</p>
        ${repot ? `<p class="mt-2 flex gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">${icon('shovel', 'mt-0.5 h-4 w-4 shrink-0')}${esc(repot.text)}</p>` : ''}
        <button data-action="edit-plant" data-id="${plant.id}" class="mt-2 text-xs font-medium text-sky-800 underline">Topf &amp; Substrat ändern</button>
      </div>`
    : `<div class="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800">${icon('droplets', 'mr-1 inline h-3.5 w-3.5')}In der Phase „${esc(status.phase?.name ?? '')}“ wird nicht gegossen.</div>`;

  return `<div class="grid gap-3 ${strainCard ? 'sm:grid-cols-2' : ''}">${locCard}${strainCard}</div>
    ${waterCard}
    ${issues.length ? issueList(issues, loc?.id ?? '') : ''}`;
}

/* ---------------- Ort-Dialog ---------------- */
function openLocationDialog(loc = null) {
  const form = $('#form-location');
  const f = form.elements;
  form.reset();
  f.locationId.value = loc?.id ?? '';
  $('#dialog-location-title').textContent = loc ? 'Ort bearbeiten' : 'Neuer Ort';
  const kindId = loc?.kind ?? 'indoor';
  $('#location-kinds').innerHTML = Object.entries(LOCATION_KINDS).map(([id, k]) => `<label class="cursor-pointer">
    <input type="radio" name="kind" value="${id}" class="peer sr-only" ${id === kindId ? 'checked' : ''}>
    <span class="flex flex-col items-center gap-1 rounded-xl border-2 border-slate-200 p-2 text-center text-xs font-medium text-slate-600 peer-checked:border-leaf-600 peer-checked:bg-leaf-50 peer-checked:text-leaf-900">${icon(k.icon, 'h-5 w-5')}${k.label}</span>
  </label>`).join('');
  f.locName.value = loc?.name ?? '';
  f.area.value = loc?.area ?? '';
  f.latitude.value = loc?.latitude ?? DEFAULT_LATITUDE;
  f.usedArea.value = loc?.usedArea ?? '';
  f.orientation.value = loc?.orientation ?? 'south';
  f.leafOffset.value = loc?.leafOffset ?? 0;
  f.notes.value = loc?.notes ?? '';
  const lamp = loc ? loc.lamp : { type: 'led', watts: '', hours: 18, start: '06:00' };
  f.hasLamp.checked = Boolean(lamp);
  f.lampType.value = lamp?.type ?? 'led';
  f.watts.value = lamp?.watts ?? '';
  f.hours.value = lamp?.hours ?? 18;
  f.start.value = lamp?.start ?? '06:00';
  updateLocationFormFields(!loc);
  $('#dialog-location').showModal();
  lucide.createIcons();
  f.locName.focus();
}

/** @param {boolean} kindDefaults  Lampe beim Wechsel der Ortsart passend vorbelegen (nur neue Orte) */
function updateLocationFormFields(kindDefaults = false) {
  const f = $('#form-location').elements;
  const kind = LOCATION_KINDS[f.kind.value];
  if (kindDefaults) f.hasLamp.checked = !kind.natural;
  $('#lat-field').classList.toggle('hidden', !kind.natural);
  $('#orientation-field').classList.toggle('hidden', !kind.weakLight);
  $('#lamp-fields').classList.toggle('hidden', !f.hasLamp.checked);
  $('#lamp-hint').textContent = kind.natural
    ? 'Optional: Zusatzlampe verlängert den natürlichen Tag.'
    : 'Indoor zählt nur das Lampenlicht.';
}

function handleLocationSubmit(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const name = String(fd.get('locName') ?? '').trim();
  const kind = fd.get('kind');
  if (!name || !LOCATION_KINDS[kind]) return;
  const hours = Number(fd.get('hours'));
  if (fd.get('hasLamp') && !(hours >= 0 && hours <= 24)) { alert('Lichtstunden müssen zwischen 0 und 24 liegen.'); return; }

  const data = normalizeLocations([{
    id: fd.get('locationId') || newId(),
    name,
    kind,
    latitude: fd.get('latitude'),
    area: fd.get('area'),
    usedArea: fd.get('usedArea'),
    orientation: fd.get('orientation'),
    leafOffset: fd.get('leafOffset'),
    notes: String(fd.get('notes') ?? '').trim(),
    lamp: fd.get('hasLamp') ? { type: fd.get('lampType'), watts: fd.get('watts'), hours, start: fd.get('start') } : null,
  }])[0];

  const idx = state.locations.findIndex((l) => l.id === data.id);
  if (idx >= 0) state.locations[idx] = data; else state.locations.push(data);
  save();
  $('#dialog-location').close();
  render();
}

/* ================================================================== */
/* Sorten                                                              */
/* ================================================================== */
const refreshStrains = () => setStrains(state.baseStrains, state.customStrains);

const strainDuration = (s) => (s.plant !== 'cannabis'
  ? (s.daysToHarvest ? `${s.daysToHarvest[0]}–${s.daysToHarvest[1]} Tage bis Ernte` : PLANT_TYPES[s.plant]?.name ?? '')
  : s.type === 'auto'
  ? (s.seedToHarvestDays ? `${s.seedToHarvestDays[0]}–${s.seedToHarvestDays[1]} Tage bis Ernte` : 'Autoflower')
  : (s.flowerWeeks ? `${s.flowerWeeks[0]}–${s.flowerWeeks[1]} Wochen Blüte` : 'Photoperiodisch'));

const rangeLabel = (r) => (r ? `${r[0].toFixed(1)}–${r[1].toFixed(1)}` : '—');

/** Bild der Sorte; ohne Bild (oder bei Ladefehler) ein generiertes Farbmotiv. */
/** Bildnachweis als kurze Zeile (Pflicht bei CC-Lizenzen). */
function creditLine(credit) {
  if (!credit) return '';
  const text = `Foto: ${esc(credit.author)}${credit.license ? `, ${esc(credit.license)}` : ''}`;
  return credit.url ? `<a href="${esc(credit.url)}" target="_blank" rel="noopener noreferrer" class="underline hover:text-slate-600">${text}</a>` : text;
}

function strainImage(strain, cls, withLabel = false) {
  const photo = strainPhoto(strain);
  const hue = 80 + ([...strain.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7) % 110);
  const initials = strain.name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return `<div class="relative shrink-0 overflow-hidden ${cls}" style="background:linear-gradient(135deg,hsl(${hue} 45% 26%),hsl(${hue + 35} 55% 42%))">
    <span class="absolute inset-0 grid place-items-center font-bold text-white/90">${esc(initials)}</span>
    ${photo ? `<img src="${esc(photo.src)}" alt="${esc(strain.name)}${photo.generic ? ' (Symbolbild)' : ''}" loading="lazy" data-fallback class="absolute inset-0 h-full w-full object-cover"${photo.credit ? ` title="${esc(`Foto: ${photo.credit.author}, ${photo.credit.license}`)}"` : ''}>` : ''}
    ${photo?.generic && withLabel ? '<span class="absolute bottom-1.5 right-1.5 rounded bg-black/50 px-1.5 py-0.5 text-[10px] font-medium text-white">Symbolbild</span>' : ''}
  </div>`;
}

const avgOf = (r) => (r ? (r[0] + r[1]) / 2 : null);
const fmtRange = (r, unit = '', digits = 0) => (r
  ? `${r[0] === r[1] ? r[0].toLocaleString('de-DE', { maximumFractionDigits: digits }) : `${r[0].toLocaleString('de-DE', { maximumFractionDigits: digits })}–${r[1].toLocaleString('de-DE', { maximumFractionDigits: digits })}`}${unit}`
  : '—');
/** Tage von Keimung bis Ernte (Photo: ~6 Wochen Wachstum + Blüte) – nur zum Sortieren. */
const strainTotalDays = (s) => (s.plant !== 'cannabis' ? avgOf(s.daysToHarvest) ?? 90 : s.type === 'auto' ? avgOf(s.seedToHarvestDays) ?? 80 : 42 + (avgOf(s.flowerWeeks) ?? 9) * 7);
/** Eignung fürs Freiland in Mitteleuropa: kurze Blüte bzw. Auto und keine geringe Schimmelresistenz. */
const outdoorFit = (s) => s.plant === 'cannabis' && s.moldResistance !== 'niedrig' && (s.type === 'auto' || (s.flowerWeeks?.[1] ?? 99) <= 9);

const STRAIN_FILTERS = {
  all: ['Alle', () => true],
  photo: ['Photoperiodisch', (s) => s.type === 'photo'],
  auto: ['Autoflower', (s) => s.type === 'auto'],
  indica: ['Indica', (s) => s.category === 'indica'],
  sativa: ['Sativa', (s) => s.category === 'sativa'],
  hybrid: ['Hybrid', (s) => s.category === 'hybrid'],
  cbd: ['CBD-reich', (s) => (s.cbd?.[1] ?? 0) >= 5],
  outdoor: ['Outdoor DE', outdoorFit],
  beginner: ['Einsteiger', (s) => s.difficulty === 'leicht'],
  custom: ['Eigene', (s) => s.custom],
};
/** Filter, die nur für Cannabis-Sorten sinnvoll sind. */
const CANNABIS_FILTERS = new Set(['photo', 'auto', 'indica', 'sativa', 'hybrid', 'cbd', 'outdoor']);
const STRAIN_SORTS = {
  name: ['Name', (a, b) => a.name.localeCompare(b.name, 'de')],
  fast: ['Schnellste zuerst', (a, b) => strainTotalDays(a) - strainTotalDays(b)],
  yield: ['Ertrag (indoor)', (a, b) => (avgOf(b.yieldIndoor) ?? -1) - (avgOf(a.yieldIndoor) ?? -1)],
  thc: ['THC', (a, b) => (avgOf(b.thc) ?? -1) - (avgOf(a.thc) ?? -1)],
  cbd: ['CBD', (a, b) => (avgOf(b.cbd) ?? -1) - (avgOf(a.cbd) ?? -1)],
};
const LEVEL_COLORS = {
  moldResistance: { niedrig: 'text-red-700', mittel: 'text-amber-700', hoch: 'text-leaf-700' },
  smell: { gering: 'text-leaf-700', mittel: 'text-amber-700', stark: 'text-red-700' },
};

/** Eigene Sorte, die eine mitgelieferte Sorte (gleiche id) überschreibt. */
const isOverride = (s) => s.custom && state.baseStrains.some((b) => b.id === s.id);

function strainCard(s) {
  const used = state.plants.filter((p) => p.strainId === s.id).length;
  const badge = (text, cls) => `<span class="rounded px-1.5 py-0.5 text-[11px] font-semibold ${cls}">${text}</span>`;
  const fact = (label, value, cls = 'text-slate-800') => `<div><dt class="text-slate-500">${label}</dt><dd class="font-medium ${cls}">${value}</dd></div>`;
  const level = (key) => (s[key] ? `<span class="${LEVEL_COLORS[key][s[key]]}">${s[key]}</span>` : '—');

  const cannabis = s.plant === 'cannabis';
  const pt = PLANT_TYPES[s.plant];
  const facts = cannabis ? `
        ${s.type === 'auto'
          ? fact('Keimung → Ernte', fmtRange(s.seedToHarvestDays, ' Tage'))
          : fact('Blütezeit', fmtRange(s.flowerWeeks, ' Wochen'))}
        ${fact('Ernte draußen', esc(s.outdoorHarvest ?? (s.type === 'auto' ? 'ca. 10–12 Wo. nach Aussaat' : '—')))}
        ${fact('Höhe innen / außen', `${esc(s.height ?? '—')}${s.heightOutdoor ? ` / ${esc(s.heightOutdoor)}` : ''}`)}
        ${fact('Ertrag innen / außen', `${fmtRange(s.yieldIndoor, ' g/m²')} / ${fmtRange(s.yieldOutdoor, ' g')}`)}
        ${fact('THC / CBD', `${fmtRange(s.thc, ' %', 1)} / ${fmtRange(s.cbd, ' %', 1)}`)}
        ${fact('Düngebedarf', { light: 'leicht', medium: 'mittel', heavy: 'stark' }[s.feeding])}
        ${fact('Schimmelresistenz', level('moldResistance'), '')}
        ${fact('Geruch', level('smell'), '')}` : `
        ${fact('Aussaat → 1. Ernte', fmtRange(s.daysToHarvest, ' Tage'))}
        ${fact('Wuchsform', esc(s.growth ?? '—'))}
        ${fact('Frucht / Ernte', esc(s.fruit ?? '—'))}
        ${fact('Höhe', esc(s.height ?? '—'))}
        ${s.scoville ? fact('Schärfe', `${fmtRange(s.scoville)} SHU`) : fact('Ertrag je Pflanze', fmtRange(s.yieldPerPlant, ' g'))}
        ${fact('Erntezeit draußen', esc(s.outdoorHarvest ?? '—'))}
        ${fact('Düngebedarf', { light: 'leicht', medium: 'mittel', heavy: 'stark' }[s.feeding])}
        ${fact('Krankheitsresistenz', level('moldResistance'), '')}
        ${s.use ? fact('Verwendung', esc(s.use)) : ''}`;

  return `<article class="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
    <div class="relative">
      ${strainImage(s, 'h-32 w-full text-3xl', true)}
      <div class="absolute left-3 top-3 flex flex-wrap gap-1">
        ${cannabis ? badge(s.type === 'auto' ? 'Autoflower' : 'Photoperiodisch', 'bg-white/90 text-slate-800') : badge(`${pt?.emoji ?? ''} ${esc(pt?.name ?? s.plant)}`, 'bg-white/90 text-slate-800')}
        ${(s.cbd?.[1] ?? 0) >= 5 ? badge('CBD-reich', 'bg-white/90 text-sky-700') : ''}
      </div>
    </div>
    <div class="flex flex-1 flex-col p-4">
      <div class="flex flex-wrap items-center gap-1.5">
        ${s.category ? badge(STRAIN_CATEGORIES[s.category], { indica: 'bg-violet-100 text-violet-700', sativa: 'bg-amber-100 text-amber-800', hybrid: 'bg-emerald-100 text-emerald-700' }[s.category]) : ''}
        ${s.difficulty ? badge(esc(s.difficulty), 'bg-slate-100 text-slate-600') : ''}
        ${outdoorFit(s) ? badge('Outdoor DE', 'bg-sky-100 text-sky-700') : ''}
        ${s.custom ? badge(isOverride(s) ? 'Angepasst' : 'Eigene', 'bg-violet-100 text-violet-700') : ''}
        ${used ? badge(`${used} Pflanze${used > 1 ? 'n' : ''}`, 'bg-leaf-100 text-leaf-700') : ''}
      </div>
      <h3 class="mt-2 font-semibold text-slate-900">${esc(s.name)}</h3>
      ${s.breeder ? `<p class="text-xs text-slate-500">${esc(s.breeder)}</p>` : ''}
      ${s.lineage ? `<p class="mt-0.5 text-xs italic text-slate-500">${esc(s.lineage)}${s.genetics ? ` · ${esc(s.genetics)}` : ''}</p>` : ''}

      <dl class="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">${facts}
      </dl>

      ${s.aroma?.length ? `<div class="mt-3 flex flex-wrap gap-1">${s.aroma.map((a) => `<span class="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">${esc(a)}</span>`).join('')}</div>` : ''}
      ${s.climate ? `<p class="mt-3 flex gap-1.5 rounded-lg bg-sky-50 p-2 text-xs text-sky-800">${icon('cloud-sun', 'mt-0.5 h-3.5 w-3.5 shrink-0')}${esc(s.climate)}</p>` : ''}
      ${s.notes ? `<p class="mt-2 text-xs text-slate-600">${esc(s.notes)}</p>` : ''}

      ${cannabis ? `<details class="group mt-3 rounded-lg border border-slate-200 text-xs">
        <summary class="flex cursor-pointer list-none items-center gap-1.5 px-2.5 py-2 font-medium text-slate-700">
          ${icon('beaker', 'h-3.5 w-3.5')}Pflege-Richtwerte
          <span class="ml-auto text-slate-400 transition group-open:rotate-90">${icon('chevron-right', 'h-3.5 w-3.5')}</span>
        </summary>
        <dl class="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100 p-2.5">
          ${fact('pH Erde', rangeLabel(s.ph.soil))}
          ${fact('pH Hydro/Coco', rangeLabel(s.ph.hydro))}
          ${fact('EC Keimling', rangeLabel(s.ec.seedling))}
          ${fact('EC Wachstum', rangeLabel(s.ec.veg))}
          ${fact('EC Blüte', rangeLabel(s.ec.flower))}
          ${fact('EC Spülen', rangeLabel(s.ec.flush))}
          ${fact('Gießen', `alle ${s.water.seedling} / ${s.water.veg} / ${s.water.flower} T.`)}
          ${fact('', '<span class="font-normal text-slate-400">Keimling / Wachstum / Blüte</span>')}
        </dl>
        ${s.water.note ? `<p class="flex gap-1.5 border-t border-slate-100 p-2.5 text-sky-800">${icon('droplets', 'mt-0.5 h-3.5 w-3.5 shrink-0')}${esc(s.water.note)}</p>` : ''}
      </details>` : ''}

      <div class="mt-4 flex gap-2">
        <button data-action="plant-strain" data-id="${s.id}" class="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-leaf-600 px-3 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('sprout')}Jetzt pflanzen</button>
        <button data-action="edit-strain" data-id="${s.id}" aria-label="Sorte bearbeiten" title="Infos &amp; Bild bearbeiten" class="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">${icon('pencil')}<span class="hidden sm:inline">Bearbeiten</span></button>
      </div>

      <div class="mt-auto flex items-center justify-between gap-2 pt-3 text-[11px] text-slate-400">
        <span class="min-w-0">
          ${s.source ? `Daten: <a href="https://${esc(s.source)}" target="_blank" rel="noopener noreferrer" class="underline hover:text-slate-600">${esc(s.source)}</a>` : 'Richtwerte'}
          ${strainPhoto(s)?.credit ? `<br>${strainPhoto(s).generic ? 'Symbolbild · ' : ''}${creditLine(strainPhoto(s).credit)}` : ''}
        </span>
        ${s.custom ? `<button data-action="delete-strain" data-id="${s.id}" class="shrink-0 font-medium text-red-600 hover:underline">${isOverride(s) ? 'Zurücksetzen' : 'Entfernen'}</button>` : ''}
      </div>
    </div>
  </article>`;
}

function filteredStrains() {
  const q = state.strainQuery.trim().toLowerCase();
  const [, match] = STRAIN_FILTERS[state.strainFilter] ?? STRAIN_FILTERS.all;
  const [, compare] = STRAIN_SORTS[state.strainSort] ?? STRAIN_SORTS.name;
  return allStrains()
    .filter((s) => (state.strainPlant === 'all' || s.plant === state.strainPlant) && match(s) && (!q || [s.name, s.genetics, s.lineage, s.breeder, s.growth, s.fruit, s.use, PLANT_TYPES[s.plant]?.name, ...(s.aroma ?? [])].join(' ').toLowerCase().includes(q)))
    .sort(compare);
}

const STRAIN_PAGE_SIZE = 24; // nur diese Karten werden gerendert – tausende Karten samt Bildern machen den ersten Aufbau langsam

/** Seitenwahl: « ‹ 1 … 4 5 6 … 20 › » (immer erste/letzte Seite und das Umfeld der aktuellen). */
function paginationBar(page, pages, action) {
  const nums = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 3) { nums.add(2); nums.add(3); }
  if (page >= pages - 2) { nums.add(pages - 1); nums.add(pages - 2); }
  const list = [...nums].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const btn = (n, label, { disabled = false, current = false, aria } = {}) => `<button data-action="${action}" data-page="${n}" ${disabled ? 'disabled' : ''} ${current ? 'aria-current="page"' : ''} ${aria ? `aria-label="${aria}"` : ''}
    class="min-w-[2.25rem] rounded-lg border px-2.5 py-1.5 text-sm font-medium ${current ? 'border-leaf-600 bg-leaf-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'} disabled:opacity-40 disabled:hover:bg-white">${label}</button>`;
  let prev = 0;
  const items = list.flatMap((n) => {
    const out = n - prev > 1 ? ['<span class="px-1 text-slate-400">…</span>'] : [];
    prev = n;
    return [...out, btn(n, n, { current: n === page, aria: `Seite ${n}` })];
  });
  return `<nav class="mt-4 flex flex-wrap items-center justify-center gap-1.5" aria-label="Seiten">${btn(page - 1, '‹', { disabled: page <= 1, aria: 'Vorherige Seite' })}${items.join('')}${btn(page + 1, '›', { disabled: page >= pages, aria: 'Nächste Seite' })}</nav>`;
}

function strainGrid() {
  const list = filteredStrains();
  const pages = Math.max(1, Math.ceil(list.length / STRAIN_PAGE_SIZE));
  state.strainPage = Math.min(Math.max(1, state.strainPage), pages);
  const from = (state.strainPage - 1) * STRAIN_PAGE_SIZE;
  const shown = list.slice(from, from + STRAIN_PAGE_SIZE);
  return `<p class="mb-3 text-xs text-slate-500">${list.length} von ${allStrains().length} Sorten${pages > 1 ? ` · Seite ${state.strainPage} von ${pages} (${from + 1}–${from + shown.length})` : ''}</p>${list.length
    ? `<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">${shown.map(strainCard).join('')}</div>${pages > 1 ? paginationBar(state.strainPage, pages, 'strain-page') : ''}`
    : '<p class="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-400">Keine Sorten gefunden.</p>'}`;
}

function renderStrains() {
  return `<div class="space-y-4">
    ${state.strainError ? `<p class="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">${icon('triangle-alert', 'mt-0.5 h-4 w-4 shrink-0')}<span><strong>data/strains.json</strong> konnte nicht geladen werden (${esc(state.strainError)}). Die App muss über einen HTTP-Server laufen, z. B. <code>python -m http.server</code>. Eigene, importierte Sorten sind trotzdem verfügbar.</span></p>` : ''}
    <div class="flex flex-wrap items-center gap-2">
      <label class="relative min-w-[12rem] flex-1">
        <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">${icon('search')}</span>
        <input type="search" data-input="strain-search" value="${esc(state.strainQuery)}" placeholder="Name, Kreuzung, Züchter oder Aroma …"
          class="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30">
      </label>
      <select data-change="strain-sort" aria-label="Sortierung" class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
        ${Object.entries(STRAIN_SORTS).map(([id, [label]]) => `<option value="${id}" ${state.strainSort === id ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
      <button data-action="add-strain" class="flex items-center gap-2 rounded-xl bg-leaf-600 px-3 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('plus')}Sorte hinzufügen</button>
      <button data-action="import-strains" class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">${icon('upload')}Importieren</button>
      <input type="file" accept="application/json,.json" data-change="import-strains" class="hidden">
      <button data-action="strain-help" aria-label="Hilfe zum JSON-Format" title="Hilfe: JSON-Format für den Import" class="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">${icon('circle-help')}<span class="hidden sm:inline">JSON-Hilfe</span></button>
      ${state.customStrains.length ? `<button data-action="export-strains" class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">${icon('download')}Eigene exportieren</button>` : ''}
    </div>
    <div class="flex flex-wrap gap-2" role="group" aria-label="Pflanzenart">${['all', 'cannabis', ...TYPE_ORDER.filter((t) => t !== 'cannabis')].map((id) => {
      const n = id === 'all' ? allStrains().length : allStrains().filter((s) => s.plant === id).length;
      if (id !== 'all' && !n) return '';
      const label = id === 'all' ? 'Alle' : `${PLANT_TYPES[id].emoji} ${PLANT_TYPES[id].name}`;
      return `<button data-action="strain-plant" data-plant="${id}" aria-pressed="${state.strainPlant === id}"
        class="rounded-full border px-3 py-1.5 text-sm font-medium ${state.strainPlant === id ? 'border-leaf-600 bg-leaf-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}">${label} <span class="font-normal opacity-70">${n}</span></button>`;
    }).join('')}</div>
    <div class="flex flex-wrap gap-2">${Object.entries(STRAIN_FILTERS)
      .filter(([id]) => (id !== 'custom' || state.customStrains.length) && (!CANNABIS_FILTERS.has(id) || state.strainPlant === 'cannabis' || state.strainPlant === 'all'))
      .map(([id, [label]]) => `<button data-action="strain-filter" data-filter="${id}"
        class="rounded-full border px-3 py-1.5 text-sm font-medium ${state.strainFilter === id ? 'border-leaf-600 bg-leaf-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}">${label}</button>`).join('')}</div>
    <div id="strain-grid">${strainGrid()}</div>
    <p class="text-xs text-slate-400">Alle Angaben sind Richtwerte aus Herstellerangaben und schwanken je nach Züchter und Phänotyp. pH/EC/Gießen leiten sich aus dem Düngebedarf ab, wenn eine Sorte keine eigenen Werte nennt. Erweitern: Einträge in <code>data/strains.json</code> ergänzen oder eine JSON-Datei im selben Format importieren (gleiche <code>id</code> überschreibt).</p>
  </div>`;
}

async function importStrains(text) {
  try {
    const data = JSON.parse(text);
    const list = Array.isArray(data) ? data : data.strains;
    if (!Array.isArray(list)) throw new Error('Erwartet wird ein Array oder { "strains": [...] }');
    const ok = [];
    const errors = [];
    for (const raw of list) {
      try { ok.push(normalizeStrain(raw)); } catch (err) { errors.push(err.message); }
    }
    if (!ok.length) throw new Error(errors[0] ?? 'Keine gültigen Sorten gefunden');
    const ids = new Set(ok.map((s) => s.id));
    state.customStrains = [...state.customStrains.filter((s) => !ids.has(s.id)), ...ok];
    save();
    refreshStrains();
    render();
    alert(`${ok.length} Sorte(n) importiert.${errors.length ? `\n${errors.length} übersprungen:\n– ${errors.slice(0, 5).join('\n– ')}` : ''}`);
  } catch (err) {
    alert(`Sorten-Import fehlgeschlagen: ${err.message}`);
  }
}

/* ---------------- Katalog-Paket (eigene Dünger, Erden und Sorten teilen) ---------------- */
function exportPack() {
  const pack = {
    app: 'growassistent', kind: 'catalog-pack', version: 1, exported: todayISO(),
    fertilizers: state.settings.fertilizers.custom, substrates: state.settings.substrates.custom, strains: state.customStrains,
  };
  downloadText(JSON.stringify(pack, null, 2), `growassistent-katalog-paket-${todayISO()}.json`);
}

function importPack(text) {
  try {
    const pack = JSON.parse(text);
    if (pack?.kind !== 'catalog-pack') throw new Error('Das ist kein Katalog-Paket (erwartet: kind „catalog-pack“).');
    const merge = (mine, incoming) => { const ids = new Set(incoming.map((x) => x.id)); return [...mine.filter((x) => !ids.has(x.id)), ...incoming]; };
    const ferts = normalizeFertilizerList((Array.isArray(pack.fertilizers) ? pack.fertilizers : []).map((f) => ({ ...f, custom: true })));
    const subs = normalizeSubstrateList((Array.isArray(pack.substrates) ? pack.substrates : []).map((x) => ({ ...x, custom: true })));
    const strains = normalizeStrainList(Array.isArray(pack.strains) ? pack.strains : []);
    state.settings.fertilizers.custom = merge(state.settings.fertilizers.custom, ferts);
    state.settings.substrates.custom = merge(state.settings.substrates.custom, subs);
    state.customStrains = merge(state.customStrains, strains);
    save();
    refreshStrains();
    render();
    alert(`Importiert: ${ferts.length} Dünger, ${subs.length} Erden, ${strains.length} Sorten.\nBestehende Einträge mit gleicher ID wurden ersetzt. Ungültige Einträge wurden übersprungen.`);
  } catch (err) {
    alert(`Paket-Import fehlgeschlagen: ${err.message}`);
  }
}

function exportStrains() {
  downloadText(JSON.stringify({ version: 1, strains: state.customStrains }, null, 2), `growassistent-sorten-${todayISO()}.json`);
}


/* ================================================================== */
/* Geräte: Sensoren, Steckdosen, Controller, Kameras                   */
/* ================================================================== */
const DEVICE_KINDS = {
  sensor: { label: 'Sensor', hint: 'Temperatur, Luftfeuchte, CO₂', icon: 'thermometer', metrics: ['temperature', 'humidity', 'co2'] },
  plug: { label: 'Steckdose', hint: 'schaltbar, z. B. LSC', icon: 'plug', metrics: ['switch', 'power'] },
  controller: { label: 'Controller', hint: 'z. B. Spider Farmer GGS', icon: 'sliders-horizontal', metrics: ['temperature', 'humidity', 'light', 'fan'] },
  camera: { label: 'Kamera', hint: 'z. B. LSC / Tuya', icon: 'cctv', metrics: [] },
};

const METRICS = {
  temperature: { label: 'Temperatur', unit: '°C', digits: 1, icon: 'thermometer', min: -20, max: 60 },
  humidity: { label: 'Luftfeuchte', unit: '%', digits: 0, icon: 'droplets', min: 0, max: 100 },
  co2: { label: 'CO₂', unit: 'ppm', digits: 0, icon: 'wind', min: 0, max: 10000 },
  switch: { label: 'Schalter', unit: '', digits: 0, icon: 'power', min: 0, max: 1 },
  power: { label: 'Leistung', unit: 'W', digits: 0, icon: 'zap', min: 0, max: 10000 },
  light: { label: 'Licht', unit: '%', digits: 0, icon: 'sun', min: 0, max: 100 },
  fan: { label: 'Lüfter', unit: '%', digits: 0, icon: 'fan', min: 0, max: 100 },
  battery: { label: 'Batterie', unit: '%', digits: 0, icon: 'battery', min: 0, max: 100 },
};

const DRIVERS = {
  manual: { label: 'Manuell – Werte selbst eintragen', kinds: ['sensor', 'plug', 'controller'] },
  tuya: { label: 'Tuya / LSC – Steckdosen, Sensoren, Kameras', kinds: ['sensor', 'plug', 'camera'], live: true },
  homeassistant: { label: 'Home Assistant – z. B. Spider Farmer über Bridge', kinds: ['sensor', 'plug', 'controller', 'camera'], live: true },
  'camera-url': { label: 'Bild-URL – Snapshot oder MJPEG (z. B. go2rtc)', kinds: ['camera'] },
  'usb-camera': { label: 'USB-Kamera – am Desktop-Rechner angeschlossen', kinds: ['camera'], live: true },
  // Messwerte aus dem Kamerabild lesen – wird über „Virtueller Sensor“ angelegt, nicht im Geräte-Dialog
  virtual: { label: 'Virtuell – aus Kamerabild gelesen', kinds: ['sensor'], hidden: true },
};

const DRIVER_HINTS = {
  manual: 'Werte trägst du selbst ein (z. B. vom Thermo-Hygrometer). Sie fließen genauso in die Hinweise ein.',
  tuya: 'Kameras (Livestream über das mitgelieferte go2rtc): Verbindung „Tuya Cloud“ nutzt dein IoT-Projekt (Dienst „IoT Video Live Stream“ nötig), „Tuya-Smart-Konto“ nutzt E-Mail und Passwort unter „Integrationen“. LSC Smart Connect (Action) basiert auf Tuya: Gerät in der LSC- oder Smart-Life-App koppeln, im Tuya-IoT-Projekt das App-Konto verknüpfen und die Device-ID hier eintragen. Zugangsdaten unter „Integrationen“.',
  homeassistant: 'Entitäten aus deiner Home-Assistant-Instanz eintragen (Einstellungen → Entitäten). Spider-Farmer-GGS-Controller haben keine offizielle API – mit einer Community-Bridge (z. B. „spider_farmer_bridge“) erscheinen sie in Home Assistant. LSC-Kameras lassen sich über die Tuya-Integration als camera.*-Entität einbinden.',
  'usb-camera': 'Eine Webcam oder USB-Kamera, die an diesem Rechner steckt (der Hub-Rechner, falls du das Handy nutzt). Die Bilder liest die App über ffmpeg, das der Installer auf Wunsch nachlädt. Die Liste zeigt die gefundenen Kameras; ein Gerät, das gerade in einem anderen Programm läuft (z. B. Zoom), kann belegt sein.',
  'camera-url': 'LSC-/Tuya-Kameras liefern meist kein lokales Bild. Mit go2rtc (RTSP oder Tuya) z. B. http://IP:1984/api/frame.jpeg?src=kamera (Einzelbild) oder …/api/stream.mjpeg?src=kamera (Live-Stream). Die optionale Analyse-URL zeigt auf den HD-Hauptstream und wird nur für virtuelle Sensoren genutzt – die Vorschau bleibt klein und schnell.',
};

const PLUG_ROLES = { light: 'Licht', fan: 'Abluft / Lüfter', heater: 'Heizung', humidifier: 'Befeuchter', dehumidifier: 'Entfeuchter', pump: 'Pumpe / Bewässerung', other: 'Sonstiges' };

/** Home-Assistant-Entitäten je Geräteart (Messgröße → Beispiel). */
const HA_ENTITY_FIELDS = {
  sensor: [['temperature', 'sensor.growbox_temperatur'], ['humidity', 'sensor.growbox_luftfeuchte'], ['co2', 'sensor.growbox_co2 (optional)']],
  plug: [['switch', 'switch.steckdose_licht'], ['power', 'sensor.steckdose_leistung (optional)']],
  controller: [['temperature', 'sensor.ggs_temperatur'], ['humidity', 'sensor.ggs_luftfeuchte'], ['light', 'light.ggs_lampe (optional)'], ['fan', 'fan.ggs_abluft (optional)']],
  camera: [['image', 'camera.growbox'], ['imageHd', 'camera.growbox_hd (optional, HD für virtuelle Sensoren)']],
};

// Live angebunden: am Desktop direkt, am Handy über den Hub
const isLiveDevice = (d) => (isDesktop || isRemote) && Boolean(DRIVERS[d.driver]?.live);
const safeUrl = (u) => (/^https?:\/\/[^\s"'<>]+$/i.test(u ?? '') ? u : '');

const normalizeDevices = (list) => (Array.isArray(list) ? list : [])
  .filter((d) => d && d.id && DEVICE_KINDS[d.kind] && DRIVERS[d.driver])
  .map((d) => ({
    id: String(d.id),
    name: String(d.name ?? 'Gerät').slice(0, 60),
    kind: d.kind,
    driver: d.driver,
    locationId: d.locationId ?? null,
    ...(d.kind === 'plug' ? { role: PLUG_ROLES[d.role] ? d.role : 'other' } : {}),
    config: d.driver === 'virtual' ? normalizeVConfig(d.config) : d.config && typeof d.config === 'object' ? d.config : {},
    createdAt: d.createdAt ?? todayISO(),
  }));

const fmtValue = (metric, value) => {
  const m = METRICS[metric] ?? { digits: 1, unit: '' };
  if (metric === 'switch') return value ? 'AN' : 'AUS';
  return `${Number(value).toLocaleString('de-DE', { maximumFractionDigits: m.digits })}${m.unit ? ` ${m.unit}` : ''}`;
};
const fmtAge = (ts) => {
  const min = Math.round((Date.now() - ts) / 60_000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} min`;
  if (min < 48 * 60) return `vor ${Math.round(min / 60)} h`;
  return `vor ${Math.round(min / 1440)} Tagen`;
};

/** Neuester Wert einer Messgröße unter mehreren Geräten. */
function latestOf(devices, metric) {
  let best = null;
  for (const d of devices) {
    const r = state.readings[d.id]?.[metric];
    if (r && (!best || r.ts > best.ts)) best = { ...r, deviceId: d.id };
  }
  return best;
}

/** Gerätedaten eines Orts für die Standort-Analyse. */
function locationDeviceContext(locId) {
  const devs = state.devices.filter((d) => d.locationId === locId);
  return {
    now: Date.now(),
    climate: { temperature: latestOf(devs, 'temperature'), humidity: latestOf(devs, 'humidity') },
    plugs: devs.filter((d) => d.kind === 'plug').map((d) => {
      const r = state.readings[d.id]?.switch;
      return { name: d.name, role: d.role, on: r ? r.value === 1 : null, ts: r?.ts ?? 0 };
    }),
  };
}

/** Speichert neue Messwerte (Speicher + Historie). `store: false` = nur anzeigen (der Hub hat sie schon gespeichert). */
async function recordReadings(deviceId, values, ts = Date.now(), { store = true } = {}) {
  const dev = (state.readings[deviceId] ??= {});
  const entries = [];
  for (const [metric, value] of Object.entries(values)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    dev[metric] = { value, ts };
    entries.push({ deviceId, ts, metric, value });
  }
  if (!store) return;
  try { await appendReadings(entries); } catch (err) { console.warn('Messwerte speichern:', err); }
}

/* ---------------- Live-Abfrage (Desktop) ---------------- */
let pollTimer = null;
let cameraTimer = null;

async function pollDevice(d) {
  try {
    const readings = await deviceRead(d);
    const values = {};
    for (const r of readings) {
      if (r.metric === 'image' && typeof r.value === 'string') state.cameraUrls[d.id] = r.value;
      else if (typeof r.value === 'number') values[r.metric] = r.value;
    }
    await recordReadings(d.id, values, Date.now(), { store: !isRemote }); // am Handy speichert der Hub selbst
    delete state.deviceErrors[d.id];
  } catch (err) {
    state.deviceErrors[d.id] = String(err?.message ?? err);
  }
}

async function pollDevices(ids = null) {
  if (!upgradeUI.can('devices')) return;
  const targets = state.devices.filter((d) => isLiveDevice(d) && (!ids || ids.includes(d.id)));
  if (!targets.length) return;
  await Promise.all(targets.map(pollDevice));
  if (['devices', 'dashboard', 'locations'].includes(state.view)) await loadHistories();
  await runAutomations();
  softRender();
}

function startPolling() {
  clearInterval(pollTimer);
  if (isRemote) {
    // Handy: der Hub fragt die Geräte ab; hier nur dessen Stand holen (neue Daten anderer Geräte, Messwerte, Verlauf)
    const sync = async () => {
      if (document.hidden) return;
      await refreshRemote();
      const latest = await loadLatestReadings().catch(() => null);
      if (latest) state.readings = latest;
      if (['devices', 'dashboard', 'locations'].includes(state.view)) await loadHistories();
      softRender();
    };
    pollTimer = setInterval(sync, 30_000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
    return;
  }
  if (!isDesktop) return;
  const minutes = Math.max(1, state.integrations?.general?.pollMinutes ?? 5);
  pollTimer = setInterval(() => pollDevices(), minutes * 60_000);
  pollDevices();
}

/** Kamerabilder (Einzelbilder) regelmäßig neu laden, ohne die Seite neu zu zeichnen. */
const camLoading = new Set();
const camLoadedAt = {};

/** Handy: Kamerabilder über den Hub holen (nur sichtbare, nicht öfter als eingestellt). */
function refreshHubCameras() {
  if (document.hidden) return;
  document.querySelectorAll('img[data-hub-cam]').forEach((img) => {
    const id = img.dataset.hubCam;
    if (camLoading.has(id) || Date.now() - (camLoadedAt[id] ?? 0) < Number(img.dataset.refresh) * 1000) return;
    const dev = state.devices.find((x) => x.id === id);
    if (!dev) return;
    camLoading.add(id);
    cameraFrame(dev, false).then((url) => {
      state.cameraFrames[id] = url;
      camLoadedAt[id] = Date.now();
      document.querySelectorAll(`img[data-hub-cam="${CSS.escape(id)}"]`).forEach((el) => { el.src = url; el.style.minHeight = ''; });
    }).catch((err) => { camLoadedAt[id] = Date.now(); console.warn('Kamerabild:', err.message); })
      .finally(() => camLoading.delete(id));
  });
}

function startCameraRefresh() {
  clearInterval(cameraTimer);
  if (isRemote) { cameraTimer = setInterval(refreshHubCameras, 2000); return; }
  cameraTimer = setInterval(() => {
    document.querySelectorAll('img[data-camera-refresh]').forEach((img) => {
      const age = Date.now() - Number(img.dataset.loadedAt ?? 0);
      if (age < Number(img.dataset.cameraRefresh) * 1000) return;
      const base = img.dataset.cameraSrc;
      img.dataset.loadedAt = Date.now();
      img.src = `${base}${base.includes('?') ? '&' : '?'}_t=${Date.now()}`;
    });
  }, 2000);
}

/* ---------------- Verlauf ---------------- */
async function loadHistories() {
  const since = Date.now() - 24 * 3600_000;
  await Promise.all(state.devices
    .filter((d) => ['sensor', 'controller', 'plug'].includes(d.kind))
    .map(async (d) => {
      try { state.history[d.id] = await readingHistory(d.id, since); } catch { /* ohne Verlauf */ }
    }));
}

function readingChart(points, metric) {
  if (points.length < 2) return '';
  const m = METRICS[metric];
  const W = 300, H = 64, P = { l: 30, r: 6, t: 6, b: 14 };
  const vals = points.map((p) => p.value);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1) { lo -= 0.5; hi += 0.5; }
  const t0 = points[0].ts, t1 = points.at(-1).ts;
  const x = (p) => P.l + ((p.ts - t0) / Math.max(1, t1 - t0)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const time = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return `<figure>
    <figcaption class="flex justify-between text-[11px] text-slate-500"><span>${m.label} · 24 h</span><span>${fmtValue(metric, lo)} – ${fmtValue(metric, hi)}</span></figcaption>
    <svg viewBox="0 0 ${W} ${H}" class="h-16 w-full" role="img" aria-label="${m.label}-Verlauf">
      <text x="${P.l - 4}" y="${y(hi) + 3}" text-anchor="end" class="fill-slate-400 text-[8px]">${hi.toFixed(m.digits)}</text>
      <text x="${P.l - 4}" y="${y(lo)}" text-anchor="end" class="fill-slate-400 text-[8px]">${lo.toFixed(m.digits)}</text>
      <text x="${P.l}" y="${H - 2}" class="fill-slate-400 text-[8px]">${time(t0)}</text>
      <text x="${W - P.r}" y="${H - 2}" text-anchor="end" class="fill-slate-400 text-[8px]">${time(t1)}</text>
      <polyline points="${points.map((p) => `${x(p).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')}" fill="none" stroke-width="1.5" stroke-linejoin="round" class="${metric === 'humidity' ? 'stroke-sky-500' : 'stroke-amber-500'}"></polyline>
    </svg>
  </figure>`;
}

/* ---------------- Darstellung ---------------- */
function cameraView(d, cls = 'h-40') {
  if (isRemote && (d.driver === 'camera-url' || d.driver === 'homeassistant' || d.driver === 'usb-camera' || (d.driver === 'tuya' && d.kind === 'camera'))) {
    // Bild kommt vom Hub (Zugangsdaten und Kamera-Adresse bleiben dort)
    const frame = state.cameraFrames[d.id];
    return `<img ${frame ? `src="${frame}"` : ''} alt="${esc(d.name)}" data-hub-cam="${esc(d.id)}" data-refresh="${Math.max(5, Number(d.config.refreshSec) || 10)}"
      class="${cls} w-full rounded-lg bg-slate-900 object-cover" ${frame ? '' : 'style="min-height:5rem"'}>`;
  }
  const src = d.driver === 'camera-url' ? safeUrl(d.config.snapshotUrl) : safeUrl(state.cameraUrls[d.id]);
  if (!src) {
    return `<div class="grid ${cls} place-items-center rounded-lg bg-slate-100 text-xs text-slate-400">${icon('cctv', 'h-6 w-6')}<span>${isLiveDevice(d) ? 'Noch kein Bild – „Jetzt abfragen“' : d.driver === 'camera-url' ? 'Keine Bild-URL' : 'Nur in der Desktop-App'}</span></div>`;
  }
  const mjpeg = /mjpe?g/i.test(src);
  const refresh = Math.max(2, Number(d.config.refreshSec) || 10);
  return `<img src="${esc(src)}" alt="${esc(d.name)}" data-fallback-cam class="${cls} w-full rounded-lg bg-slate-900 object-cover"
    ${mjpeg ? '' : `data-camera-refresh="${refresh}" data-camera-src="${esc(src)}" data-loaded-at="${Date.now()}"`}>`;
}

const POWER_MAX_AGE = 3600_000; // Leistungswerte gelten 1 h als aktuell

/**
 * Stromverbrauch eines Orts heute in kWh: gemessen (Leistungswerte der Steckdosen, zeitlich integriert)
 * oder – ohne Messwerte – aus Lampenleistung und Lichtdauer geschätzt.
 */
function locationEnergy(locId) {
  const plugs = state.devices.filter((d) => d.locationId === locId && d.kind === 'plug');
  const midnight = new Date().setHours(0, 0, 0, 0);
  let kwh = 0;
  let measured = false;
  for (const p of plugs) {
    const pts = (state.history[p.id] ?? []).filter((r) => r.metric === 'power' && r.ts >= midnight).sort((a, b) => a.ts - b.ts);
    if (!pts.length) continue;
    measured = true;
    for (let i = 0; i < pts.length; i++) {
      // Wert gilt bis zur nächsten Messung (höchstens 30 min), der letzte bis jetzt
      const end = Math.min(i + 1 < pts.length ? pts[i + 1].ts : Date.now(), pts[i].ts + 30 * 60_000);
      kwh += (pts[i].value * (end - pts[i].ts)) / 3_600_000 / 1000;
    }
  }
  if (measured) return { kwh, estimated: false };
  const loc = state.locations.find((l) => l.id === locId);
  if (loc?.lamp?.watts > 0 && loc.lamp.hours > 0) return { kwh: (loc.lamp.watts * loc.lamp.hours) / 1000, estimated: true };
  return null;
}

/** Kurzübersicht der Geräte eines Orts (Ortskarten, Detail). */
function deviceSummary(locId, { cameras = true, camClass = 'h-24' } = {}) {
  const devs = state.devices.filter((d) => d.locationId === locId);
  if (!devs.length) return '';
  const ctx = locationDeviceContext(locId);
  const t = ctx.climate.temperature, h = ctx.climate.humidity;
  const chips = [];
  if (t) chips.push(`${icon('thermometer', 'h-3 w-3')}${fmtValue('temperature', t.value)}`);
  if (h) chips.push(`${icon('droplets', 'h-3 w-3')}${fmtValue('humidity', h.value)}`);
  if (t && h) chips.push(`VPD ${vpdOf(t.value, h.value).toLocaleString('de-DE', { maximumFractionDigits: 2 })} kPa`);
  for (const p of devs.filter((d) => d.kind === 'plug')) {
    const r = state.readings[p.id]?.switch;
    const w = state.readings[p.id]?.power;
    const watts = w && Date.now() - w.ts <= POWER_MAX_AGE ? ` · ${fmtValue('power', w.value)}` : '';
    chips.push(`${icon('plug', 'h-3 w-3')}${esc(PLUG_ROLES[p.role] ?? p.name)} ${r ? (r.value ? '<b class="text-leaf-700">AN</b>' : '<b class="text-slate-500">AUS</b>') : '?'}${watts}`);
  }
  const energy = locationEnergy(locId);
  if (energy) {
    chips.push(`${icon('zap', 'h-3 w-3')}${energy.estimated ? '≈ ' : ''}${energy.kwh.toLocaleString('de-DE', { maximumFractionDigits: energy.kwh < 10 ? 2 : 1 })} kWh ${energy.estimated ? '/ Tag (geschätzt)' : 'heute'}`);
  }
  const newest = Math.max(0, ...[t, h].filter(Boolean).map((r) => r.ts));
  const cams = cameras ? devs.filter((d) => d.kind === 'camera') : [];
  return `<div class="mt-3 space-y-2">
    ${chips.length ? `<div class="flex flex-wrap items-center gap-1.5 text-xs">${chips.map((c) => `<span class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">${c}</span>`).join('')}
      ${newest ? `<span class="text-[11px] text-slate-400">${fmtAge(newest)}</span>` : ''}</div>` : ''}
    ${cams.length ? `<div class="grid ${cams.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-2">${cams.map((c) => cameraView(c, camClass)).join('')}</div>` : ''}
  </div>`;
}

function deviceCard(d) {
  const kind = DEVICE_KINDS[d.kind];
  const r = state.readings[d.id] ?? {};
  const err = state.deviceErrors[d.id];
  const live = isLiveDevice(d);
  const loc = locationOf(d);
  const last = Math.max(0, ...Object.values(r).map((x) => x.ts));
  const btn = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50';

  const values = kind.metrics.filter((m) => m !== 'switch' && r[m]).map((m) =>
    `<div class="rounded-lg bg-slate-50 p-2"><p class="flex items-center gap-1 text-[11px] text-slate-500">${icon(METRICS[m].icon, 'h-3 w-3')}${METRICS[m].label}</p><p class="text-sm font-semibold text-slate-900">${fmtValue(m, r[m].value)}</p></div>`);
  const t = r.temperature, h = r.humidity;
  if (t && h) values.push(`<div class="rounded-lg bg-slate-50 p-2"><p class="text-[11px] text-slate-500">VPD</p><p class="text-sm font-semibold text-slate-900">${vpdOf(t.value, h.value).toLocaleString('de-DE', { maximumFractionDigits: 2 })} kPa</p></div>`);

  let body = '';
  if (d.kind === 'camera') {
    body = cameraView(d);
    if (d.config.rtspUrl) body += `<p class="mt-2 flex items-center gap-2 text-[11px] text-slate-500"><span class="truncate">RTSP: ${esc(d.config.rtspUrl)}</span>
      <button data-action="copy-text" data-text="${esc(d.config.rtspUrl)}" class="shrink-0 underline hover:text-slate-800">kopieren</button></p>`;
  } else if (d.kind === 'plug') {
    const sw = r.switch;
    body = `<div class="flex items-center justify-between rounded-lg bg-slate-50 p-3">
      <div><p class="text-xs text-slate-500">${esc(PLUG_ROLES[d.role])}</p><p class="text-lg font-bold ${sw?.value ? 'text-leaf-700' : 'text-slate-500'}">${sw ? (sw.value ? 'AN' : 'AUS') : 'unbekannt'}</p></div>
      <div class="flex gap-1.5">
        <button data-action="device-switch" data-id="${d.id}" data-on="1" class="rounded-lg bg-leaf-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-leaf-700">Ein</button>
        <button data-action="device-switch" data-id="${d.id}" data-on="0" class="rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-300">Aus</button>
      </div>
    </div>${values.length ? `<div class="mt-2 grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">${values.join('')}</div>` : ''}`;
  } else {
    const hist = state.history[d.id] ?? [];
    const charts = ['temperature', 'humidity'].map((m) => readingChart(hist.filter((p) => p.metric === m), m)).filter(Boolean);
    const stuck = ['temperature', 'humidity', 'co2'].map((m) => ({ m, f: flatline(hist.filter((p) => p.metric === m), { hours: 6, eps: m === 'co2' ? 1 : 0.05 }) })).filter((x) => x.f.flat);
    body = `${stuck.length ? `<p class="mb-2 flex gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">${icon('triangle-alert', 'mt-0.5 h-4 w-4 shrink-0')}${stuck.map((x) => METRICS[x.m].label).join(' und ')} liefert seit ca. ${Math.round(Math.max(...stuck.map((x) => x.f.hours)))} h exakt denselben Wert – Batterie, Verbindung oder Sensor prüfen.</p>` : ''}${values.length ? `<div class="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">${values.join('')}</div>` : '<p class="text-sm text-slate-400">Noch keine Messwerte.</p>'}
      ${charts.length ? `<div class="mt-3 grid gap-3 sm:grid-cols-2">${charts.join('')}</div>` : ''}`;
  }

  const manualForm = state.deviceForm === d.id ? (() => {
    const metrics = kind.metrics.filter((m) => METRICS[m]);
    const field = 'mt-1 w-full rounded-lg border border-slate-300 px-2 py-1 text-sm';
    return `<form data-form="device-reading" data-id="${d.id}" class="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-3">
      ${metrics.map((m) => m === 'switch'
        ? `<label class="text-xs text-slate-600">${METRICS[m].label}<select name="switch" class="${field}"><option value="">–</option><option value="1">AN</option><option value="0">AUS</option></select></label>`
        : `<label class="text-xs text-slate-600">${METRICS[m].label}${METRICS[m].unit ? ` (${METRICS[m].unit})` : ''}<input name="${m}" type="number" step="any" min="${METRICS[m].min}" max="${METRICS[m].max}" inputmode="decimal" class="${field}"></label>`).join('')}
      <button class="col-span-2 rounded-lg bg-leaf-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-leaf-700 sm:col-span-3">Messwert speichern</button>
    </form>`;
  })() : '';

  return `<article class="flex flex-col rounded-2xl border border-slate-200 bg-white p-4">
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 items-center gap-3">
        <div class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">${icon(kind.icon, 'h-5 w-5')}</div>
        <div class="min-w-0">
          <h3 class="truncate font-semibold text-slate-900">${esc(d.name)}</h3>
          <p class="truncate text-xs text-slate-500">${kind.label} · ${esc(DRIVERS[d.driver].label.split(' – ')[0])}${loc ? ` · ${esc(loc.name)}` : ''}</p>
        </div>
      </div>
      <div class="flex shrink-0 gap-1">
        <button data-action="edit-device" data-id="${d.id}" class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Gerät bearbeiten">${icon('pencil')}</button>
        <button data-action="delete-device" data-id="${d.id}" class="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Gerät löschen">${icon('trash-2')}</button>
      </div>
    </div>
    <div class="mt-3">${body}</div>
    ${err ? `<p class="mt-2 flex gap-1.5 rounded-lg bg-red-50 p-2 text-xs text-red-800">${icon('triangle-alert', 'mt-0.5 h-3.5 w-3.5 shrink-0')}${esc(err)}</p>` : ''}
    ${!live && DRIVERS[d.driver].live ? `<p class="mt-2 text-xs text-amber-700">Live-Anbindung nur in der Desktop-App.</p>` : ''}
    ${isVirtual(d) ? virtualInfo(d) : ''}
    ${manualForm}
    <div class="mt-auto flex flex-wrap items-center gap-2 pt-3">
      ${live ? `<button data-action="device-poll" data-id="${d.id}" class="${btn}">${icon('refresh-cw', 'h-3.5 w-3.5')}Jetzt abfragen</button>` : ''}
      ${isVirtual(d) ? `<button data-action="vsensor-run" data-id="${d.id}" class="${btn}">${icon('scan-text', 'h-3.5 w-3.5')}Jetzt auslesen</button>` : ''}
      ${d.kind !== 'camera' && !isVirtual(d) ? `<button data-action="device-manual" data-id="${d.id}" class="${btn}">${icon('pencil-line', 'h-3.5 w-3.5')}Wert eintragen</button>` : ''}
      <span class="ml-auto text-[11px] text-slate-400">${last ? `Aktualisiert ${fmtAge(last)}` : ''}</span>
    </div>
  </article>`;
}

function integrationsPanel() {
  if (isRemote) {
    return `<section class="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
      ${icon('info', 'mr-1 inline h-4 w-4')}Die Live-Anbindung (Tuya Cloud, Home Assistant, Kameras) läuft auf dem Desktop-Hub. Hier siehst du Messwerte und Kamerabilder und kannst – mit dem Recht „Vollzugriff“ – Steckdosen schalten.
      Integrationen und Zugangsdaten richtest du am PC ein.</section>`;
  }
  if (!isDesktop) {
    return `<section class="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
      ${icon('info', 'mr-1 inline h-4 w-4')}Live-Anbindung (Tuya Cloud, Home Assistant) gibt es nur in der Desktop-App – Browser blockieren diese Verbindungen.
      Hier kannst du Geräte anlegen, Messwerte manuell eintragen und Kamerabilder per URL anzeigen.</section>`;
  }
  const cfg = state.integrations;
  if (!cfg) return '<p class="text-sm text-slate-400">Integrationen werden geladen …</p>';
  const field = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const status = (name) => {
    const s = state.integrationStatus[name];
    return s ? `<p class="text-xs ${s.ok ? 'text-leaf-700' : 'text-red-700'}">${esc(s.text)}</p>` : '';
  };
  const regions = [['eu', 'Europa (Mitte)'], ['eu-west', 'Europa (West)'], ['us', 'USA (West)'], ['us-east', 'USA (Ost)'], ['cn', 'China'], ['in', 'Indien'], ['custom', 'Eigener Endpunkt']];
  return `<details class="group rounded-2xl border border-slate-200 bg-white" ${cfg.tuya.clientId || cfg.homeassistant.url ? '' : 'open'}>
    <summary class="flex cursor-pointer list-none items-center gap-2 p-4 font-semibold text-slate-900">${icon('plug-zap', 'h-4 w-4')}Integrationen
      <span class="text-xs font-normal text-slate-500">Tuya ${cfg.tuya.hasSecret ? '✓' : '–'} · Home Assistant ${cfg.homeassistant.hasToken ? '✓' : '–'} · alle ${cfg.general.pollMinutes} min</span>
      <span class="ml-auto text-slate-400 transition group-open:rotate-90">${icon('chevron-right')}</span></summary>
    <div class="grid gap-4 border-t border-slate-100 p-4 lg:grid-cols-3">
      <form data-form="integration" data-name="tuya" class="space-y-2">
        <h3 class="text-sm font-semibold text-slate-800">Tuya Cloud <span class="font-normal text-slate-500">(LSC Smart Connect)</span></h3>
        <label class="block text-xs text-slate-600">Rechenzentrum<select name="region" class="${field}">${regions.map(([v, l]) => `<option value="${v}" ${cfg.tuya.region === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="block text-xs text-slate-600">Endpunkt (nur „Eigener Endpunkt“)<input name="endpoint" value="${esc(cfg.tuya.endpoint ?? '')}" placeholder="https://…" class="${field}"></label>
        <label class="block text-xs text-slate-600">Access ID / Client ID<input name="clientId" value="${esc(cfg.tuya.clientId ?? '')}" autocomplete="off" class="${field}"></label>
        <label class="block text-xs text-slate-600">Access Secret<input name="secret" type="password" autocomplete="off" placeholder="${cfg.tuya.hasSecret ? '•••••• gespeichert – leer lassen zum Behalten' : ''}" class="${field}"></label>
        <details class="rounded-lg border border-slate-200 p-2" ${cfg.tuya.smartEmail ? 'open' : ''}>
          <summary class="cursor-pointer text-xs font-medium text-slate-700">Tuya-Smart-Konto (nur für Kameras)</summary>
          <label class="mt-2 block text-xs text-slate-600">E-Mail<input name="smartEmail" type="email" value="${esc(cfg.tuya.smartEmail ?? '')}" autocomplete="off" class="${field}"></label>
          <label class="mt-2 block text-xs text-slate-600">Passwort<input name="smartPassword" type="password" autocomplete="off" placeholder="${cfg.tuya.hasSmartPassword ? '•••••• gespeichert – leer lassen zum Behalten' : ''}" class="${field}"></label>
          <p class="mt-2 text-[11px] text-amber-700">Inoffizieller Weg: Das Konto der „Tuya Smart“-App wird von go2rtc genutzt, nicht von Tuya für Drittanbieter freigegeben. Er kann nach App-Updates ausfallen. Smart-Life-Konten funktionieren nicht – die Kamera dann in der Tuya-Smart-App neu koppeln oder die Cloud-Verbindung nutzen.</p>
        </details>
        <div class="flex gap-2"><button class="rounded-lg bg-leaf-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-leaf-700">Speichern</button>
          <button type="button" data-action="integration-test" data-name="tuya" class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50">Verbindung testen</button></div>
        ${status('tuya')}
        <p class="text-[11px] text-slate-500">Kostenloses Projekt auf iot.tuya.com anlegen (Cloud → Development), Rechenzentrum passend zum App-Konto wählen und die LSC-/Smart-Life-App verknüpfen.</p>
      </form>
      <form data-form="integration" data-name="homeassistant" class="space-y-2">
        <h3 class="text-sm font-semibold text-slate-800">Home Assistant <span class="font-normal text-slate-500">(Spider Farmer, Kameras …)</span></h3>
        <label class="block text-xs text-slate-600">URL<input name="url" value="${esc(cfg.homeassistant.url ?? '')}" placeholder="http://homeassistant.local:8123" class="${field}"></label>
        <label class="block text-xs text-slate-600">Langlebiges Zugangs-Token<input name="token" type="password" autocomplete="off" placeholder="${cfg.homeassistant.hasToken ? '•••••• gespeichert – leer lassen zum Behalten' : ''}" class="${field}"></label>
        <div class="flex gap-2"><button class="rounded-lg bg-leaf-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-leaf-700">Speichern</button>
          <button type="button" data-action="integration-test" data-name="homeassistant" class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50">Verbindung testen</button></div>
        <div data-ha-status>${status('homeassistant')}</div>
        <div class="space-y-2 border-t border-slate-100 pt-2">
          <div class="flex flex-wrap gap-2">
            <button type="button" data-action="ha-discover" class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50">${icon('radar', 'h-3.5 w-3.5')}Im Netzwerk suchen</button>
            ${cfg.homeassistant.hasToken ? `<button type="button" data-action="ha-import" class="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900">${icon('download', 'h-3.5 w-3.5')}Geräte importieren</button>` : ''}
          </div>
          ${haDiscoveryList()}
        </div>
        <p class="text-[11px] text-slate-500">Token im Home-Assistant-Profil unter „Sicherheit → Langlebige Zugangs-Token“ erstellen.</p>
      </form>
      <form data-form="integration" data-name="general" class="space-y-2">
        <h3 class="text-sm font-semibold text-slate-800">Abfrage</h3>
        <label class="block text-xs text-slate-600">Live-Geräte abfragen alle (Minuten)<input name="pollMinutes" type="number" min="1" max="120" value="${cfg.general.pollMinutes}" class="${field}"></label>
        <button class="rounded-lg bg-leaf-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-leaf-700">Speichern</button>
        ${status('general')}
        <p class="text-[11px] text-slate-500">Zugangsdaten liegen nur lokal in der SQLite-Datenbank und sind nicht Teil exportierter Backups.</p>
      </form>
    </div>
    ${tuyaShareUI.panel(cfg)}
  </details>`;
}

function renderDevices() {
  const groups = [...state.locations.map((l) => [l, state.devices.filter((d) => d.locationId === l.id)]),
    [null, state.devices.filter((d) => !locationOf(d))]].filter(([, list]) => list.length);
  return `<div class="space-y-6">
    ${integrationsPanel()}
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="max-w-2xl text-sm text-slate-500">Sensoren, Steckdosen, Controller und Kameras je Ort. Ihre Messwerte fließen in die Hinweise unter „Orte &amp; Licht“ ein – z. B. Temperatur, Luftfeuchte und VPD je Phase oder eine Licht-Steckdose, die in der Dunkelphase an ist.</p>
      <div class="flex shrink-0 flex-wrap gap-2">
        ${state.integrations?.tuya?.hasSecret ? `<button data-action="tuya-import" class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">${icon('cloud-download', 'h-4 w-4')}Aus Tuya / LSC</button>` : ''}
        ${state.integrations?.share?.connected ? `<button data-action="tuya-import-share" class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">${icon('qr-code', 'h-4 w-4')}Aus Tuya (QR-Konto)</button>` : ''}
        ${state.integrations?.homeassistant?.hasToken ? `<button data-action="ha-import" class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">${icon('house', 'h-4 w-4')}Aus Home Assistant</button>` : ''}
        <button data-action="add-vsensor" class="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">${icon('scan-text', 'h-4 w-4')}Virtueller Sensor</button>
        <button data-action="add-device" class="flex items-center gap-2 rounded-xl bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('plus')}Gerät hinzufügen</button>
      </div>
    </div>
    ${groups.length ? groups.map(([loc, list]) => `<section>
        <h2 class="mb-3 flex items-center gap-2 font-semibold text-slate-900">${icon(loc ? LOCATION_KINDS[loc.kind].icon : 'circle-dashed', 'h-4 w-4')}${loc ? esc(loc.name) : 'Ohne Ort'}
          <span class="text-xs font-normal text-slate-400">${list.length} Gerät${list.length > 1 ? 'e' : ''}</span></h2>
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">${list.map(deviceCard).join('')}</div>
      </section>`).join('')
      : `<div class="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-10 text-center">
          <div class="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-slate-100 text-slate-500">${icon('cpu', 'h-6 w-6')}</div>
          <h3 class="mt-3 font-semibold text-slate-900">Noch keine Geräte</h3>
          <p class="mt-1 text-sm text-slate-500">Füge z. B. ein Thermo-Hygrometer, eine LSC-Steckdose für das Licht, einen Spider-Farmer-Controller oder eine Kamera hinzu.</p>
          <button data-action="add-device" class="mt-4 inline-flex items-center gap-2 rounded-xl bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('plus')}Gerät hinzufügen</button>
        </div>`}
  </div>`;
}

/* ---------------- Geräte-Dialog ---------------- */
function openDeviceDialog(device = null) {
  const form = $('#form-device');
  const f = form.elements;
  form.reset();
  f.deviceId.value = device?.id ?? '';
  $('#dialog-device-title').textContent = device ? 'Gerät bearbeiten' : 'Neues Gerät';
  f.devName.value = device?.name ?? '';
  f.locationId.innerHTML = `<option value="">Kein Ort</option>${state.locations.map((l) =>
    `<option value="${l.id}" ${l.id === (device?.locationId ?? state.locations[0]?.id) ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}`;
  const kind = device?.kind ?? 'sensor';
  $('#device-kinds').innerHTML = Object.entries(DEVICE_KINDS).map(([id, k]) => `<label class="cursor-pointer">
    <input type="radio" name="kind" value="${id}" class="peer sr-only" ${id === kind ? 'checked' : ''}>
    <span class="flex flex-col items-center gap-0.5 rounded-xl border-2 border-slate-200 p-2 text-center text-xs font-medium text-slate-600 peer-checked:border-leaf-600 peer-checked:bg-leaf-50 peer-checked:text-leaf-900">${icon(k.icon, 'h-5 w-5')}${k.label}<span class="text-[10px] font-normal text-slate-400">${k.hint}</span></span>
  </label>`).join('');
  updateDeviceFormFields(device);
  $('#dialog-device').showModal();
  lucide.createIcons();
  f.devName.focus();
}

/** Baut Treiber-Auswahl und Konfigurationsfelder passend zu Geräteart/Treiber. */
function updateDeviceFormFields(device = null) {
  const f = $('#form-device').elements;
  const kind = f.kind.value;
  const prevDriver = device?.driver ?? f.driver.value;
  const drivers = Object.entries(DRIVERS).filter(([, d]) => d.kinds.includes(kind) && !d.hidden);
  const fallback = kind === 'camera' ? 'camera-url' : 'manual';
  const driver = drivers.some(([id]) => id === prevDriver) ? prevDriver : fallback;
  f.driver.innerHTML = drivers.map(([id, d]) => `<option value="${id}" ${id === driver ? 'selected' : ''}>${d.label}${d.live && !isDesktop ? ' (nur Desktop live)' : ''}</option>`).join('');

  const cfg = device?.config ?? collectDeviceConfig();
  const field = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const input = (name, label, value, placeholder = '', type = 'text') =>
    `<label class="block text-xs font-medium text-slate-600">${label}<input name="cfg-${name}" type="${type}" value="${esc(value ?? '')}" placeholder="${esc(placeholder)}" class="${field}"></label>`;

  let html = '';
  if (driver === 'tuya') {
    html = input('deviceId', 'Tuya Device-ID', cfg.deviceId, 'z. B. bf3a…', 'text');
    if (kind !== 'camera') {
      html += `<label class="block text-xs font-medium text-slate-600">Zugang<select name="cfg-source" class="${field}">
          <option value="cloud" ${cfg.source === 'share' ? '' : 'selected'}>Tuya-IoT-Projekt (Access ID/Secret)</option>
          <option value="share" ${cfg.source === 'share' ? 'selected' : ''}>QR-Konto (inoffiziell)</option></select></label>`;
    }
    if (kind === 'camera') {
      const mode = ['smart', 'share'].includes(cfg.mode) ? cfg.mode : 'cloud';
      const res = cfg.resolution === 'sd' ? 'sd' : 'hd';
      html += input('uid', 'Tuya-Konto-ID (uid, nur Verbindung „Cloud“)', cfg.uid, 'wird beim Import automatisch gesetzt', 'text')
        + `<label class="block text-xs font-medium text-slate-600">Verbindung<select name="cfg-mode" class="${field}">
            <option value="cloud" ${mode === 'cloud' ? 'selected' : ''}>Tuya Cloud (IoT-Projekt)</option>
            <option value="smart" ${mode === 'smart' ? 'selected' : ''}>Tuya-Smart-Konto (E-Mail und Passwort, inoffiziell)</option>
            <option value="share" ${mode === 'share' ? 'selected' : ''}>QR-Konto (inoffiziell)</option></select></label>
          <label class="block text-xs font-medium text-slate-600">Auflösung<select name="cfg-resolution" class="${field}">
            <option value="hd" ${res === 'hd' ? 'selected' : ''}>HD</option><option value="sd" ${res === 'sd' ? 'selected' : ''}>SD (falls HD nicht startet)</option></select></label>`;
    }
    if (kind === 'plug') html += input('switchCode', 'Schalter-Kanal (nur Mehrfachsteckdosen, z. B. switch_2)', cfg.switchCode, 'leer = Hauptschalter', 'text');
  }
  if (driver === 'homeassistant') {
    html = HA_ENTITY_FIELDS[kind].map(([metric, ph]) => input(`entity-${metric}`, `Entität: ${METRICS[metric]?.label ?? (metric === 'imageHd' ? 'Kamera für Analyse (HD)' : 'Kamera')}`, cfg.entities?.[metric], ph)).join('');
  }
  if (driver === 'usb-camera') {
    html = `<label class="block text-xs font-medium text-slate-600">Kamera<input name="cfg-deviceId" list="usb-camera-list" value="${esc(cfg.deviceId ?? '')}" placeholder="wird gesucht …" class="${field}" autocomplete="off"><datalist id="usb-camera-list"></datalist></label>
      <p id="usb-camera-status" class="text-[11px] text-slate-500"></p>
      <label class="block text-xs font-medium text-slate-600">Auflösung<select name="cfg-resolution" class="${field}">
        ${[['', 'Automatisch (Standard der Kamera)'], ['640x480', '640 × 480'], ['1280x720', '1280 × 720 (HD)'], ['1920x1080', '1920 × 1080 (Full HD)']].map(([v, l]) => `<option value="${v}" ${(cfg.resolution ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      ${input('refreshSec', 'Einzelbild neu laden alle (Sekunden)', cfg.refreshSec ?? 10, '10', 'number')}`;
    if (isDesktop) loadUsbCameras();
  }
  if (driver === 'camera-url') {
    html = input('snapshotUrl', 'Bild-URL (JPEG oder MJPEG)', cfg.snapshotUrl, 'http://192.168.1.50:1984/api/frame.jpeg?src=growbox', 'url')
      + input('analysisUrl', 'Analyse-URL (HD, optional – nur für virtuelle Sensoren)', cfg.analysisUrl, 'http://192.168.1.50:1984/api/frame.jpeg?src=growbox_hd', 'url')
      + input('rtspUrl', 'RTSP-URL (optional, zum Öffnen in VLC o. Ä.)', cfg.rtspUrl, 'rtsp://…')
      + input('refreshSec', 'Einzelbild neu laden alle (Sekunden)', cfg.refreshSec ?? 10, '10', 'number');
  }
  if (kind === 'plug') {
    const role = device?.role ?? f.role?.value ?? 'light';
    html += `<label class="block text-xs font-medium text-slate-600">Funktion der Steckdose<select name="role" class="${field}">
      ${Object.entries(PLUG_ROLES).map(([id, l]) => `<option value="${id}" ${id === role ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <span class="mt-1 block font-normal text-slate-500">„Licht“ wird gegen den Lampen-Zeitplan des Orts geprüft.</span></label>`;
  }
  $('#device-fields').innerHTML = html;
  $('#device-hint').textContent = DRIVER_HINTS[driver];
}

/** Füllt die Kamera-Auswahl des Geräte-Dialogs mit den angeschlossenen USB-Kameras. */
async function loadUsbCameras() {
  const status = () => document.querySelector('#usb-camera-status');
  if (status()) status().textContent = 'Suche angeschlossene Kameras …';
  try {
    const list = await usbCameras();
    const dl = document.querySelector('#usb-camera-list');
    if (!dl) return; // Dialog wurde inzwischen umgebaut
    dl.innerHTML = list.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    const input = document.querySelector('[name="cfg-deviceId"]');
    if (input) input.placeholder = list.length ? 'Kamera wählen oder Namen eingeben' : 'Gerätename eingeben';
    status().textContent = list.length ? `${list.length} Kamera${list.length > 1 ? 's' : ''} gefunden – Feld anklicken, um zu wählen.` : 'Keine Kamera gefunden. Anschluss prüfen oder den Gerätenamen von Hand eintragen.';
  } catch (err) {
    if (status()) status().textContent = String(err?.message ?? err);
  }
}

/** Liest die Konfigurationsfelder des Dialogs aus. */
function collectDeviceConfig() {
  const cfg = {};
  for (const el of $('#form-device').querySelectorAll('[name^="cfg-"]')) {
    const key = el.name.slice(4);
    const value = el.value.trim();
    if (key.startsWith('entity-')) {
      if (value) (cfg.entities ??= {})[key.slice(7)] = value;
    } else if (value) {
      cfg[key] = key === 'refreshSec' ? Math.min(3600, Math.max(2, Number(value) || 10)) : value;
    }
  }
  return cfg;
}

function handleDeviceSubmit(e) {
  e.preventDefault();
  const f = e.target.elements;
  const name = f.devName.value.trim();
  const kind = f.kind.value;
  const driver = f.driver.value;
  if (!name || !DEVICE_KINDS[kind] || !DRIVERS[driver]) return;
  const config = collectDeviceConfig();
  if (driver === 'tuya' && !config.deviceId) { alert('Bitte die Tuya Device-ID eintragen.'); return; }
  if (driver === 'usb-camera' && !config.deviceId) { alert('Bitte eine USB-Kamera auswählen.'); return; }
  if (driver === 'homeassistant' && !Object.keys(config.entities ?? {}).length) { alert('Bitte mindestens eine Home-Assistant-Entität eintragen.'); return; }
  if (driver === 'camera-url' && config.snapshotUrl && !safeUrl(config.snapshotUrl)) { alert('Die Bild-URL muss mit http:// oder https:// beginnen.'); return; }
  if (driver === 'camera-url' && config.analysisUrl && !safeUrl(config.analysisUrl)) { alert('Die Analyse-URL muss mit http:// oder https:// beginnen.'); return; }

  const id = f.deviceId.value || newId();
  const existing = state.devices.find((d) => d.id === id);
  const device = normalizeDevices([{
    id, name, kind, driver, config,
    locationId: state.locations.some((l) => l.id === f.locationId.value) ? f.locationId.value : null,
    role: f.role?.value,
    createdAt: existing?.createdAt ?? todayISO(),
  }])[0];
  if (existing) Object.assign(existing, device); else state.devices.push(device);
  delete state.deviceErrors[id];
  save();
  $('#dialog-device').close();
  render();
  if (isLiveDevice(device)) pollDevices([device.id]);
}

async function addManualReading(deviceId, form) {
  const d = state.devices.find((x) => x.id === deviceId);
  if (!d) return;
  const values = {};
  for (const el of form.elements) {
    if (!el.name || el.value === '') continue;
    const v = Number(el.value.replace(',', '.'));
    const m = METRICS[el.name];
    if (!m || !Number.isFinite(v) || v < m.min || v > m.max) { alert(`Ungültiger Wert für ${m?.label ?? el.name}.`); return; }
    values[el.name] = v;
  }
  if (!Object.keys(values).length) { alert('Bitte mindestens einen Wert eintragen.'); return; }
  await recordReadings(deviceId, values);
  state.deviceForm = null;
  await loadHistories();
  render();
}

async function switchDevice(deviceId, on) {
  const d = state.devices.find((x) => x.id === deviceId);
  if (!d) return;
  try {
    await applySwitch(d, on);
    delete state.deviceErrors[d.id];
  } catch (err) {
    state.deviceErrors[d.id] = String(err?.message ?? err);
  }
  render();
}

/** Schaltet eine Steckdose: live über den Treiber, sonst nur den gemerkten Zustand. */
async function applySwitch(d, on) {
  if (isLiveDevice(d)) {
    await deviceSwitch(d, on);
    await pollDevice(d);
  } else {
    await recordReadings(d.id, { switch: on ? 1 : 0 });
  }
}

async function loadIntegrations() {
  if (!isDesktop) return;
  try {
    state.integrations = await getIntegrations();
  } catch (err) {
    console.warn('Integrationen:', err);
  }
}

async function handleIntegrationSubmit(form) {
  const name = form.dataset.name;
  const config = Object.fromEntries(new FormData(form));
  if (name === 'general') config.pollMinutes = Math.min(120, Math.max(1, Number(config.pollMinutes) || 5));
  try {
    await saveIntegration(name, config);
    state.integrationStatus[name] = { ok: true, text: 'Gespeichert.' };
    await loadIntegrations();
    if (name === 'general') startPolling(); else pollDevices();
  } catch (err) {
    state.integrationStatus[name] = { ok: false, text: String(err?.message ?? err) };
  }
  render();
}

async function runIntegrationTest(name) {
  state.integrationStatus[name] = { ok: true, text: 'Teste Verbindung …' };
  render();
  try {
    state.integrationStatus[name] = { ok: true, text: await testIntegration(name) };
  } catch (err) {
    state.integrationStatus[name] = { ok: false, text: String(err?.message ?? err) };
  }
  render();
}

/* ---------------- Neu zeichnen ohne Eingaben zu stören ---------------- */
let renderPending = false;

/** Rendert nur, wenn gerade kein Dialog offen ist und kein Eingabefeld den Fokus hat. */
function softRender() {
  const busy = document.querySelector('dialog[open]') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if (busy) { renderPending = true; return; }
  renderPending = false;
  render();
}


/* ================================================================== */
/* Virtuelle Sensoren: Messwerte aus dem Kamerabild lesen              */
/* ================================================================== */
// Laufzeit je Sensor (nicht gespeichert): { lastRun, retryAt, retryCount, pending, lastStoredTs, ok, text, status, ts, crop, schedule }
const vsRuntime = {};
let vsBusy = false;
const vs = { roi: null, img: null, drag: null }; // Zustand des Dialogs: markierter Bereich, geladenes Bild, laufende Ziehbewegung

const isVirtual = (d) => d.driver === 'virtual';

/** Brennt das Licht am Ort? Licht-Steckdose (aktuell), sonst Lampen-Zeitplan; null = unbekannt. */
function lightIsOn(locId) {
  const loc = state.locations.find((l) => l.id === locId);
  if (!loc) return null;
  const plug = state.devices.find((d) => d.locationId === locId && d.kind === 'plug' && d.role === 'light');
  const r = plug && state.readings[plug.id]?.switch;
  if (r && Date.now() - r.ts <= POWER_MAX_AGE) return r.value === 1;
  if (loc.lamp?.hours > 0) return windowState(loc.lamp.start, loc.lamp.hours * 60, new Date()).on;
  return null;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous'; // sonst lässt sich das Bild nicht auswerten
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Kamerabild nicht ladbar (Adresse prüfen; im Browser blockiert fehlendes CORS die Auswertung – Desktop-App nutzen)'));
    img.src = src;
  });
}

/** Kamerabild für die Analyse: bevorzugt die HD-Quelle der Kamera (Analyse-URL bzw. HD-Entität), sonst das Vorschaubild. */
const grabFrame = async (cam) => loadImage(await cameraFrame(cam, true));
const hasAnalysisSource = (cam) => Boolean(cam.config?.analysisUrl || cam.config?.entities?.imageHd);

/** Holt mehrere Bilder kurz hintereinander (zum Mitteln). Schlägt nur das erste fehl, ist es ein Fehler. */
async function grabFrames(cam, v) {
  const imgs = [await grabFrame(cam)];
  for (let i = 1; i < v.frames; i++) {
    await new Promise((r) => setTimeout(r, v.frameGapMs));
    try { imgs.push(await grabFrame(cam)); } catch { break; }
  }
  return imgs;
}

/** Ausschnitt aus einem oder mehreren Bildern aufbereiten (mitteln, schärfen) und Ziffern lesen. */
function decodeFrame(imgs, cfg) {
  const v = vision();
  const crop = extractRoi(imgs, cfg.roi, { targetH: v.targetH, sharpen: v.sharpen });
  const templates = buildFontTemplates(cfg.font);
  if (cfg.font !== 'seven' && !templates) return { crop, res: { ok: false, value: null, text: '', reason: 'Schriftart nicht verfügbar', binary: new Uint8Array(crop.width * crop.height) } };
  const res = templates ? decodeGlyphs(crop.gray, crop.width, crop.height, templates, cfg) : decodeSevenSegment(crop.gray, crop.width, crop.height, cfg);
  return { crop, res };
}

/** Liest den Sensor einmal und speichert den Wert, wenn Plausibilität und Speicherregeln es erlauben. true = gespeichert. */
async function runVirtualSensor(d) {
  const cfg = d.config;
  const rt = (vsRuntime[d.id] ??= {});
  const now = Date.now();
  rt.lastRun = now;
  rt.retryAt = null;
  const cam = state.devices.find((x) => x.id === cfg.cameraId);
  if (!cam) { rt.ok = false; rt.status = 'Kamera nicht gefunden'; return false; }
  try {
    const imgs = await grabFrames(cam, vision());
    const { crop, res } = decodeFrame(imgs, cfg);
    rt.ts = now;
    rt.crop = crop.canvas.toDataURL('image/jpeg', 0.6);
    rt.text = res.text;
    if (!res.ok) { rt.ok = false; rt.status = `nicht lesbar – ${res.reason}`; rt.pending = null; rt.retryCount = 0; return false; }

    const verdict = judgeReading(cfg, res.value, { now, last: state.readings[d.id]?.[cfg.metric] ?? null, pending: rt.pending, lastStoredTs: rt.lastStoredTs });
    if (verdict.action === 'wait') {
      rt.ok = true;
      rt.pending = { value: res.value, ts: now };
      rt.retryCount = (rt.retryCount ?? 0) + 1;
      if (rt.retryCount <= 3) { rt.retryAt = now + 20_000; rt.status = verdict.reason; }
      else { rt.retryCount = 0; rt.status = `${verdict.reason} – Werte schwanken, nächster Versuch im Intervall`; }
      return false;
    }
    rt.pending = null;
    rt.retryCount = 0;
    if (verdict.action === 'reject') { rt.ok = false; rt.status = `verworfen – ${verdict.reason}`; return false; }
    rt.ok = true;
    if (verdict.action === 'skip') { rt.status = `nicht gespeichert – ${verdict.reason}`; return false; }
    await recordReadings(d.id, { [cfg.metric]: res.value }, now);
    rt.lastStoredTs = now;
    rt.status = `gespeichert – ${verdict.reason}`;
    return true;
  } catch (err) {
    rt.ok = false;
    rt.status = String(err?.message ?? err);
    return false;
  }
}

/** Nach neuen Messwerten: Verlauf laden und Automatisierungen auswerten. */
async function afterVirtualStore() {
  if (['devices', 'dashboard', 'locations'].includes(state.view)) await loadHistories();
  await runAutomations();
}

async function vsensorTick() {
  if (vsBusy || !upgradeUI.can('vsensor_ocr')) return;
  vsBusy = true;
  let ran = false, stored = false;
  try {
    for (const d of state.devices.filter(isVirtual)) {
      const rt = (vsRuntime[d.id] ??= {});
      const due = dueState(d.config, { now: new Date(), lastRun: rt.lastRun ?? null, retryAt: rt.retryAt ?? null, lightOn: lightIsOn(d.locationId) });
      rt.schedule = due.reason;
      if (!due.due) continue;
      ran = true;
      if (await runVirtualSensor(d)) stored = true;
    }
    if (stored) await afterVirtualStore();
  } finally {
    vsBusy = false;
  }
  if (stored || (ran && state.view === 'devices')) softRender();
}

let vsTimer = null;
function startVirtualSensors() {
  clearInterval(vsTimer);
  if (isRemote) return; // Kamerabilder lesen nur der Hub (Desktop)
  vsTimer = setInterval(vsensorTick, 20_000);
  setTimeout(vsensorTick, 2000);
}

/** „Jetzt auslesen“: unabhängig von Intervall und Bedingung. */
async function runVSensorNow(id) {
  const d = state.devices.find((x) => x.id === id);
  if (!d || vsBusy || !upgradeUI.guard('vsensor_ocr')) return;
  vsBusy = true;
  try {
    if (await runVirtualSensor(d)) await afterVirtualStore();
  } finally {
    vsBusy = false;
  }
  render();
}

function virtualInfo(d) {
  const cfg = d.config;
  const rt = vsRuntime[d.id] ?? {};
  const cam = state.devices.find((x) => x.id === cfg.cameraId);
  const next = dueState(cfg, { now: new Date(), lastRun: rt.lastRun ?? null, retryAt: rt.retryAt ?? null, lightOn: lightIsOn(d.locationId) });
  const last = rt.ts ? `${fmtAge(rt.ts)}${rt.text ? `: „${esc(rt.text.trim())}“` : ''} · ${esc(rt.status ?? '')}` : esc(rt.schedule ?? 'noch nicht gelesen');
  return `<div class="mt-3 flex items-center gap-3 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
    ${rt.crop ? `<img src="${rt.crop}" alt="Ausgelesener Bereich" class="h-10 shrink-0 rounded border border-slate-200">` : `<span class="grid h-10 w-10 shrink-0 place-items-center rounded bg-slate-200 text-slate-400">${icon('scan-text', 'h-5 w-5')}</span>`}
    <div class="min-w-0">
      <p class="truncate font-medium text-slate-800">${esc(VSENSOR_METRICS[cfg.metric].label)} aus „${esc(cam?.name ?? 'Kamera fehlt')}“ · ${esc(describeSchedule(cfg))}${cfg.enabled ? '' : ' · pausiert'}</p>
      <p class="${rt.ok === false ? 'text-red-700' : ''}">${last}</p>
      ${next.due ? '' : `<p class="text-slate-400">Nächster Lauf: ${esc(next.reason)}</p>`}
    </div>
  </div>`;
}

/* ---------------- Dialog ---------------- */
const vsClamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const vsRot = (x, y, deg) => { const a = (deg * Math.PI) / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };

/** Live-Vorschau des Bereichs unter dem Rahmen (gedreht/entzerrt, ohne Aufbereitung) – höchstens einmal je Bildwechsel. */
let vsLivePending = false;
function drawVSLive() {
  if (vsLivePending) return;
  vsLivePending = true;
  requestAnimationFrame(() => {
    vsLivePending = false;
    const field = $('#vs-live-field');
    const r = vs.roi;
    if (!r || !vs.img) { field.classList.add('hidden'); return; }
    try {
      const crop = extractRoi(vs.img, r, { targetH: 56 });
      const cv = $('#vs-live');
      cv.width = crop.width;
      cv.height = crop.height;
      cv.getContext('2d').drawImage(crop.canvas, 0, 0);
      field.classList.remove('hidden');
      field.classList.add('flex');
    } catch { field.classList.add('hidden'); }
  });
}

function drawVSRoi() {
  const el = $('#vs-roi');
  const r = vs.roi;
  if (!r || !vs.img) { el.style.display = 'none'; drawVSLive(); return; }
  Object.assign(el.style, {
    display: 'block', left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`,
    transform: `rotate(${r.angle}deg)`, transformOrigin: 'center',
  });
  drawVSLive();
}

/** Blendet je nach „Wann auslesen“ die passenden Felder ein und übernimmt Drehung/Neigung. */
function updateVSensorFields() {
  const f = $('#form-vsensor').elements;
  const when = f.vsWhen.value;
  $('#vs-window-fields').classList.toggle('hidden', when !== 'window');
  $('#vs-times-field').classList.toggle('hidden', when !== 'times');
  $('#vs-interval-field').classList.toggle('hidden', when === 'times');
  $('#vs-when-hint').textContent = when === 'lightOn' || when === 'lightOff'
    ? 'Ob das Licht an ist, kommt von der Licht-Steckdose des Orts, sonst vom Lampen-Zeitplan des Orts.'
    : when === 'times' ? 'Jede Uhrzeit wird einmal gelesen (bis 30 min später nachgeholt, falls die App kurz nicht lief).' : '';
  $('#vs-angle-out').textContent = `${f.vsAngle.value}°`;
  $('#vs-skew-out').textContent = `${f.vsSkew.value}°`;
  if (vs.roi) { vs.roi.angle = Number(f.vsAngle.value); vs.roi.skew = Number(f.vsSkew.value); }
  drawVSRoi();
}

/** Zoom des Bildes im Bereichs-Editor. focus = Punkt, der unter dem Mauszeiger stehen bleibt; sonst wird der Rahmen zentriert. */
function applyVSZoom(zoom, focus = null) {
  const z = Math.min(12, Math.max(1, Number(zoom) || 1));
  const stage = $('#vs-stage');
  const scroll = $('#vs-scroll');
  stage.style.width = `${z * 100}%`;
  $('#form-vsensor').elements.vsZoom.value = z;
  $('#vs-zoom-out').textContent = `${z.toLocaleString('de-DE')}×`;
  if (focus) {
    scroll.scrollLeft = focus.fx * stage.offsetWidth - focus.px;
    scroll.scrollTop = focus.fy * stage.offsetHeight - focus.py;
  } else if (vs.roi && z > 1) {
    scroll.scrollLeft = (vs.roi.x + vs.roi.w / 2) * stage.offsetWidth - scroll.clientWidth / 2;
    scroll.scrollTop = (vs.roi.y + vs.roi.h / 2) * stage.offsetHeight - scroll.clientHeight / 2;
  }
}

/** Schrittweise zoomen (Mausrad, Plus/Minus); mit Mausposition bleibt der Punkt darunter stehen. */
function stepVSZoom(factor, ev = null) {
  const stage = $('#vs-stage');
  const scroll = $('#vs-scroll');
  const cur = Number($('#form-vsensor').elements.vsZoom.value) || 1;
  const next = Math.min(12, Math.max(1, Math.round(cur * factor * 4) / 4));
  const sb = scroll.getBoundingClientRect();
  const px = ev ? ev.clientX - sb.left : scroll.clientWidth / 2;
  const py = ev ? ev.clientY - sb.top : scroll.clientHeight / 2;
  applyVSZoom(next, { fx: (scroll.scrollLeft + px) / stage.offsetWidth, fy: (scroll.scrollTop + py) / stage.offsetHeight, px, py });
}

/** So weit hineinzoomen, dass der Rahmen etwa 70 % der Ansicht füllt. */
function zoomVSToRoi() {
  const r = vs.roi;
  const scroll = $('#vs-scroll');
  if (!r || !vs.img) return;
  const stageH1 = scroll.clientWidth * (vs.img.naturalHeight / vs.img.naturalWidth); // Bildhöhe bei Zoom 1
  const z = Math.min(12, 0.7 / r.w, (0.7 * scroll.clientHeight) / (r.h * stageH1));
  applyVSZoom(Math.max(1, Math.floor(z * 2) / 2));
}

function openVSensorDialog(device = null) {
  const form = $('#form-vsensor');
  const f = form.elements;
  const cams = state.devices.filter((d) => d.kind === 'camera');
  form.reset();
  const cfg = normalizeVConfig(device?.config ?? { cameraId: cams[0]?.id });
  f.deviceId.value = device?.id ?? '';
  $('#dialog-vsensor-title').textContent = device ? 'Virtuellen Sensor bearbeiten' : 'Neuer virtueller Sensor';
  f.vsName.value = device?.name ?? '';
  const locId = device?.locationId ?? cams.find((c) => c.id === cfg.cameraId)?.locationId ?? state.locations[0]?.id ?? '';
  f.vsLocation.innerHTML = `<option value="">Kein Ort</option>${state.locations.map((l) => `<option value="${l.id}" ${l.id === locId ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}`;
  f.vsMetric.innerHTML = Object.entries(VSENSOR_METRICS).map(([id, m]) => `<option value="${id}">${m.label}</option>`).join('');
  f.vsMetric.value = cfg.metric;
  f.vsCamera.innerHTML = cams.length ? cams.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('') : '<option value="">Keine Kamera angelegt</option>';
  f.vsCamera.value = cfg.cameraId;
  f.vsWhen.innerHTML = Object.entries(WHEN_OPTIONS).map(([id, l]) => `<option value="${id}">${l}</option>`).join('');
  f.vsSaveMode.innerHTML = Object.entries(SAVE_MODES).map(([id, l]) => `<option value="${id}">${l}</option>`).join('');
  f.vsAngle.value = cfg.roi?.angle ?? 0;
  f.vsSkew.value = cfg.roi?.skew ?? 0;
  f.vsDigits.value = cfg.digits;
  f.vsDecimals.value = cfg.decimals;
  f.vsFont.innerHTML = Object.entries(FONT_OPTIONS).map(([id, o]) => `<option value="${id}">${o.label}</option>`).join('');
  f.vsFont.value = cfg.font;
  f.vsPolarity.value = cfg.polarity;
  f.vsMethod.value = cfg.method;
  f.vsWhen.value = cfg.when;
  f.vsInterval.value = cfg.intervalMin;
  f.vsWinStart.value = cfg.winStart;
  f.vsWinEnd.value = cfg.winEnd;
  f.vsTimes.value = cfg.times.join(', ');
  f.vsSaveMode.value = cfg.saveMode;
  f.vsSaveEvery.value = cfg.saveEveryMin;
  f.vsMin.value = cfg.min;
  f.vsMax.value = cfg.max;
  f.vsMaxJump.value = cfg.maxJump;
  f.vsConfirm.checked = cfg.confirm;
  f.vsEnabled.checked = cfg.enabled;

  vs.roi = cfg.roi ? { ...cfg.roi } : null;
  vs.img = null;
  vs.drag = null;
  $('#vs-stage').classList.add('hidden');
  $('#vs-zoom-field').classList.add('hidden');
  $('#vs-live-field').classList.add('hidden');
  f.vsZoom.value = 1;
  applyVSZoom(1);
  $('#vs-test').innerHTML = '';
  $('#vs-frame-msg').textContent = cams.length
    ? 'Bild laden, dann den Bereich mit den Ziffern ziehen (Rahmen verschieben, an der Ecke vergrößern).'
    : 'Lege zuerst unter „Gerät hinzufügen“ eine Kamera an (Bild-URL oder Home Assistant).';
  updateVSensorFields();
  $('#dialog-vsensor').showModal();
  lucide.createIcons();
  if (cams.length && cfg.cameraId) loadVSFrame();
}

async function loadVSFrame() {
  const f = $('#form-vsensor').elements;
  const cam = state.devices.find((d) => d.id === f.vsCamera.value);
  const msg = $('#vs-frame-msg');
  if (!cam) { msg.textContent = 'Keine Kamera gewählt.'; return; }
  msg.textContent = 'Lade Kamerabild …';
  try {
    vs.img = await grabFrame(cam);
    $('#vs-img').src = vs.img.src;
    $('#vs-stage').classList.remove('hidden');
    $('#vs-zoom-field').classList.remove('hidden');
    $('#vs-zoom-field').classList.add('flex');
    msg.textContent = `${hasAnalysisSource(cam) ? 'Analyse-Bild (HD)' : 'Bild'} ${vs.img.naturalWidth}×${vs.img.naturalHeight} px – Rahmen eng um die Ziffern ziehen.`;
    drawVSRoi();
  } catch (err) {
    vs.img = null;
    $('#vs-stage').classList.add('hidden');
    $('#vs-zoom-field').classList.add('hidden');
    msg.textContent = String(err?.message ?? err);
  }
}

function readVSensorForm() {
  const f = $('#form-vsensor').elements;
  return normalizeVConfig({
    cameraId: f.vsCamera.value,
    metric: f.vsMetric.value,
    roi: vs.roi && { ...vs.roi, angle: Number(f.vsAngle.value), skew: Number(f.vsSkew.value) },
    digits: f.vsDigits.value,
    decimals: f.vsDecimals.value,
    font: f.vsFont.value,
    polarity: f.vsPolarity.value,
    method: f.vsMethod.value,
    intervalMin: f.vsInterval.value,
    when: f.vsWhen.value,
    winStart: f.vsWinStart.value,
    winEnd: f.vsWinEnd.value,
    times: f.vsTimes.value.split(/[\s,;]+/).filter(Boolean).map((t) => (/^\d:\d\d$/.test(t) ? `0${t}` : t)),
    saveMode: f.vsSaveMode.value,
    saveEveryMin: f.vsSaveEvery.value,
    confirm: f.vsConfirm.checked,
    min: f.vsMin.value,
    max: f.vsMax.value,
    maxJump: f.vsMaxJump.value,
    enabled: f.vsEnabled.checked,
  });
}

/** Testet die Erkennung am geladenen Bild: zeigt Ausschnitt, Schwarz-Weiß-Bild und den gelesenen Wert. */
async function testVSensor() {
  const out = $('#vs-test');
  if (!vs.img) { out.textContent = 'Erst „Bild laden“.'; return; }
  const cfg = readVSensorForm();
  if (!cfg.roi) { out.textContent = 'Erst den Bereich mit den Ziffern im Bild markieren.'; return; }
  try {
    const v = vision();
    let imgs = [vs.img];
    if (v.frames > 1) {
      out.textContent = `Hole ${v.frames} Bilder …`;
      const cam = state.devices.find((d) => d.id === cfg.cameraId);
      try { imgs = await grabFrames(cam, v); } catch { imgs = [vs.img]; }
    }
    const { crop, res } = decodeFrame(imgs, cfg);
    const bin = document.createElement('canvas');
    bin.width = crop.width;
    bin.height = crop.height;
    const bctx = bin.getContext('2d');
    const data = bctx.createImageData(crop.width, crop.height);
    res.binary.forEach((v, i) => { const c = v ? 20 : 235; data.data.set([c, c, c, 255], i * 4); });
    bctx.putImageData(data, 0, 0);
    const m = VSENSOR_METRICS[cfg.metric];
    const verdict = res.ok ? judgeReading({ ...cfg, confirm: false, maxJump: 0, saveMode: 'always', saveEveryMin: 0 }, res.value, { now: Date.now(), last: null, pending: null }) : null;
    const good = res.ok && verdict.action === 'store';
    out.innerHTML = `<div class="flex flex-wrap items-center gap-3">
      <img src="${crop.canvas.toDataURL()}" alt="Ausschnitt" class="h-12 rounded border border-slate-200">
      <img src="${bin.toDataURL()}" alt="Schwarz-Weiß" class="h-12 rounded border border-slate-200">
      <div class="min-w-0">
        <p class="text-base font-bold ${good ? 'text-leaf-700' : 'text-red-700'}">${res.ok ? `${esc(res.text)} ${esc(m.unit)}` : 'nicht lesbar'}</p>
        <p class="${good ? 'text-slate-500' : 'text-red-700'}">${esc(res.ok ? (good ? 'Wert plausibel' : verdict.reason) : res.reason)}</p>
        <p class="text-slate-400">${crop.frames > 1 ? `aus ${crop.frames} Bildern gemittelt` : 'ein Bild'} · ${crop.height} px Höhe${v.sharpen > 0 ? ' · geschärft' : ''}</p>
      </div></div>`;
  } catch (err) {
    out.innerHTML = `<p class="text-red-700">${esc(String(err?.message ?? err))}</p>`;
  }
}

function handleVSensorSubmit(e) {
  e.preventDefault();
  const f = e.target.elements;
  const cfg = readVSensorForm();
  const name = f.vsName.value.trim();
  if (!name) return;
  if (!cfg.cameraId) { alert('Bitte eine Kamera wählen (unter „Gerät hinzufügen“ zuerst eine Kamera anlegen).'); return; }
  if (!cfg.roi || (vs.img && cfg.roi.w * vs.img.naturalWidth < 12) || cfg.roi.w * cfg.roi.h < 0.00005) { alert('Bitte den Bereich mit den Ziffern im Kamerabild markieren.'); return; }
  if (cfg.when === 'times' && !cfg.times.length) { alert('Bitte mindestens eine Uhrzeit eintragen (z. B. 07:00, 19:00).'); return; }
  if (cfg.min >= cfg.max) { alert('„Gültig ab“ muss kleiner sein als „Gültig bis“.'); return; }

  const id = f.deviceId.value || newId();
  const existing = state.devices.find((d) => d.id === id);
  const device = normalizeDevices([{
    id, name, kind: 'sensor', driver: 'virtual', config: cfg,
    locationId: state.locations.some((l) => l.id === f.vsLocation.value) ? f.vsLocation.value : null,
    createdAt: existing?.createdAt ?? todayISO(),
  }])[0];
  if (existing) Object.assign(existing, device); else state.devices.push(device);
  delete vsRuntime[id]; // frisch starten: nächster Takt liest sofort
  save();
  $('#dialog-vsensor').close();
  render();
  vsensorTick();
}

// Bereich im Kamerabild ziehen / verschieben / vergrößern (Koordinaten relativ zum Bild)
{
  const stage = $('#vs-stage');
  const point = (ev) => { const b = stage.getBoundingClientRect(); return { x: ev.clientX - b.left, y: ev.clientY - b.top, W: b.width, H: b.height }; };
  stage.addEventListener('pointerdown', (ev) => {
    if (!vs.img) return;
    const p = point(ev);
    const f = $('#form-vsensor').elements;
    const r = vs.roi;
    stage.setPointerCapture(ev.pointerId);
    if (ev.shiftKey || ev.button === 1) {
      const sc = $('#vs-scroll');
      vs.drag = { mode: 'pan', x: ev.clientX, y: ev.clientY, left: sc.scrollLeft, top: sc.scrollTop };
      stage.style.cursor = 'grabbing';
    } else if (r && ev.target.id === 'vs-roi-handle') {
      // gegenüberliegende Ecke bleibt stehen
      const [ox, oy] = vsRot((-r.w * p.W) / 2, (-r.h * p.H) / 2, r.angle);
      vs.drag = { mode: 'resize', ax: (r.x + r.w / 2) * p.W + ox, ay: (r.y + r.h / 2) * p.H + oy };
    } else if (r && ev.target.id === 'vs-roi') {
      vs.drag = { mode: 'move', dx: p.x - (r.x + r.w / 2) * p.W, dy: p.y - (r.y + r.h / 2) * p.H };
    } else {
      vs.roi = { x: p.x / p.W, y: p.y / p.H, w: 0.005, h: 0.005, angle: Number(f.vsAngle.value), skew: Number(f.vsSkew.value) };
      vs.drag = { mode: 'resize', ax: p.x, ay: p.y };
    }
    ev.preventDefault();
  });
  stage.addEventListener('pointermove', (ev) => {
    const r = vs.roi;
    if (vs.drag?.mode === 'pan') {
      const sc = $('#vs-scroll');
      sc.scrollLeft = vs.drag.left - (ev.clientX - vs.drag.x);
      sc.scrollTop = vs.drag.top - (ev.clientY - vs.drag.y);
      return;
    }
    if (!vs.drag || !r) return;
    const p = point(ev);
    if (vs.drag.mode === 'move') {
      r.x = vsClamp((p.x - vs.drag.dx) / p.W - r.w / 2, 0, 1 - r.w);
      r.y = vsClamp((p.y - vs.drag.dy) / p.H - r.h / 2, 0, 1 - r.h);
    } else {
      const [lx, ly] = vsRot(p.x - vs.drag.ax, p.y - vs.drag.ay, -r.angle); // Maße im gedrehten Rahmen
      r.w = Math.min(1, Math.max(6, Math.abs(lx)) / p.W);
      r.h = Math.min(1, Math.max(6, Math.abs(ly)) / p.H);
      r.x = (vs.drag.ax + p.x) / 2 / p.W - r.w / 2;
      r.y = (vs.drag.ay + p.y) / 2 / p.H - r.h / 2;
    }
    drawVSRoi();
  });
  const end = () => { vs.drag = null; stage.style.cursor = 'crosshair'; };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('mousedown', (ev) => { if (ev.button === 1) ev.preventDefault(); }); // kein Windows-Autoscroll
  // Mausrad zoomt zur Mausposition (statt die Seite zu scrollen)
  $('#vs-scroll').addEventListener('wheel', (ev) => {
    if (!vs.img) return;
    ev.preventDefault();
    stepVSZoom(ev.deltaY < 0 ? 1.25 : 0.8, ev);
  }, { passive: false });

  const form = $('#form-vsensor');
  form.addEventListener('input', (ev) => {
    if (['vsAngle', 'vsSkew'].includes(ev.target.name)) updateVSensorFields();
    if (ev.target.name === 'vsZoom') applyVSZoom(ev.target.value);
  });
  form.addEventListener('change', (ev) => {
    const f = form.elements;
    if (ev.target.name === 'vsWhen') updateVSensorFields();
    if (ev.target.name === 'vsMetric') { // sinnvolle Voreinstellungen je Messgröße
      const m = VSENSOR_METRICS[f.vsMetric.value];
      f.vsDigits.value = m.digits;
      f.vsDecimals.value = m.decimals;
      f.vsMin.value = m.min;
      f.vsMax.value = m.max;
      f.vsMaxJump.value = m.maxJump;
    }
    if (ev.target.name === 'vsCamera') { vs.img = null; $('#vs-stage').classList.add('hidden'); loadVSFrame(); }
  });
}

/* ================================================================== */
/* Home Assistant: Server finden & vorhandene Geräte importieren       */
/* ================================================================== */
async function runHaDiscovery() {
  state.haDiscovery = { running: true, servers: state.haDiscovery?.servers ?? [], done: false };
  softRender();
  try {
    state.haDiscovery = { running: false, servers: await haDiscover(), done: true };
  } catch (err) {
    state.haDiscovery = { running: false, servers: [], done: true, error: String(err?.message ?? err) };
  }
  softRender();
}

function haDiscoveryList() {
  const d = state.haDiscovery;
  if (!d) return '';
  if (d.running) return `<p class="flex items-center gap-1.5 text-xs text-slate-500">${icon('loader-circle', 'h-3.5 w-3.5 animate-spin')}Suche im lokalen Netz (mDNS, Hostnamen, Port 8123) …</p>`;
  if (d.error) return `<p class="text-xs text-red-700">${esc(d.error)}</p>`;
  if (!d.servers.length) return '<p class="text-xs text-slate-500">Kein Home Assistant gefunden – URL bitte manuell eintragen (z. B. http://192.168.178.20:8123).</p>';
  const current = state.integrations?.homeassistant?.url;
  return `<ul class="space-y-1">${d.servers.map((s) => `<li class="flex items-center gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-xs">
      ${icon('house', 'h-3.5 w-3.5 shrink-0 text-slate-500')}
      <span class="min-w-0 flex-1"><span class="block truncate font-medium text-slate-800">${esc(s.name ?? 'Home Assistant')}${s.version ? ` <span class="font-normal text-slate-400">${esc(s.version)}</span>` : ''}</span>
      <span class="block truncate text-slate-500">${esc(s.url)} · ${esc(s.source)}</span></span>
      ${s.url === current ? '<span class="text-leaf-700">eingerichtet</span>' : `<button type="button" data-action="ha-use-url" data-url="${esc(s.url)}" class="shrink-0 rounded-md bg-white px-2 py-1 font-semibold text-leaf-700 ring-1 ring-slate-200 hover:bg-leaf-50">Übernehmen</button>`}
    </li>`).join('')}</ul>`;
}

/** Ordnet einem Home-Assistant-Gerät Geräteart und Entitäten zu. */
function haSuggest(entities, manufacturer = '', forcedKind = null) {
  const find = (pred) => entities.find(pred)?.entityId;
  const sensor = (cls, test) => find((e) => e.domain === 'sensor' && (e.deviceClass === cls || test(e)));
  const map = {
    temperature: sensor('temperature', (e) => ['°C', '°F'].includes(e.unit)),
    humidity: sensor('humidity', (e) => e.unit === '%' && /feucht|humid/i.test(`${e.name} ${e.entityId}`)),
    co2: sensor('carbon_dioxide', (e) => e.unit === 'ppm'),
    power: sensor('power', (e) => e.unit === 'W'),
    switch: find((e) => e.domain === 'switch'),
    light: find((e) => e.domain === 'light'),
    fan: find((e) => e.domain === 'fan'),
    image: find((e) => e.domain === 'camera'),
  };
  let kind = forcedKind;
  if (!kind) {
    if (map.image) kind = 'camera';
    else if (/spider\s*farmer/i.test(manufacturer) || ((map.light || map.fan) && (map.temperature || map.humidity))) kind = 'controller';
    else if (map.switch) kind = 'plug';
    else if (map.temperature || map.humidity || map.co2) kind = 'sensor';
  }
  if (!kind) return null;
  const allowed = HA_ENTITY_FIELDS[kind].map(([m]) => m);
  const mapped = Object.fromEntries(Object.entries(map).filter(([m, id]) => id && allowed.includes(m)));
  return Object.keys(mapped).length ? { kind, entities: mapped } : null;
}

/** Funktion einer Steckdose aus ihrem Namen raten. */
const guessPlugRole = (name) => (
  /licht|lampe|light|led/i.test(name) ? 'light'
    : /abluft|lüft|luft|fan|vent/i.test(name) ? 'fan'
      : /entfeucht|dehumid/i.test(name) ? 'dehumidifier'
        : /befeucht|humidif/i.test(name) ? 'humidifier'
          : /heiz|heat/i.test(name) ? 'heater'
            : /pump|wasser|bewässer/i.test(name) ? 'pump' : 'other');

/** Bereich aus Home Assistant einem Ort zuordnen (gleicher oder enthaltener Name). */
function locationForArea(area) {
  if (!area) return state.locations[0]?.id ?? '';
  const a = area.toLowerCase();
  const hit = state.locations.find((l) => l.name.toLowerCase() === a)
    ?? state.locations.find((l) => l.name.toLowerCase().includes(a) || a.includes(l.name.toLowerCase()));
  return hit?.id ?? state.locations[0]?.id ?? '';
}

const importable = (i) => i.selected && !i.already && Object.keys(i.entities).length > 0;

async function openHaImport() {
  state.haImport = { loading: true, items: [] };
  $('#dialog-ha-import').showModal();
  renderHaImport();
  try {
    const reg = await haRegistry();
    const imported = new Set(state.devices.map((d) => d.config?.haDeviceId).filter(Boolean));
    const raw = [
      ...reg.devices.map((d) => ({ key: d.id, name: d.name, sub: [d.manufacturer, d.model].filter(Boolean).join(' · '), area: d.area, manufacturer: d.manufacturer ?? '', entities: d.entities })),
      ...reg.loose.map((e) => ({ key: `entity:${e.entityId}`, name: e.name, sub: 'Entität ohne Gerät', area: null, manufacturer: '', entities: [e] })),
    ];
    const items = [];
    let hidden = 0;
    for (const r of raw) {
      const suggestion = haSuggest(r.entities, r.manufacturer);
      if (!suggestion) { hidden++; continue; }
      items.push({ ...r, allEntities: r.entities, ...suggestion, locationId: locationForArea(r.area), already: imported.has(r.key), selected: false });
    }
    // Wahrscheinlich gewünschte Geräte vorauswählen
    for (const it of items) it.selected = !it.already && (it.kind !== 'sensor' || Boolean(it.entities.temperature || it.entities.humidity));
    state.haImport = { loading: false, items, hidden };
  } catch (err) {
    state.haImport = { loading: false, items: [], error: String(err?.message ?? err) };
  }
  renderHaImport();
}

function renderHaImport() {
  const s = state.haImport;
  const field = 'rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs';
  let body;
  if (s.loading) body = `<p class="flex items-center gap-2 py-10 text-sm text-slate-500">${icon('loader-circle', 'h-4 w-4 animate-spin')}Lese Geräte, Entitäten und Bereiche aus Home Assistant …</p>`;
  else if (s.error) body = `<p class="rounded-lg bg-red-50 p-3 text-sm text-red-800">${esc(s.error)}</p>`;
  else if (!s.items.length) body = '<p class="py-10 text-center text-sm text-slate-500">Keine passenden Geräte gefunden (Sensoren, Steckdosen, Lampen/Lüfter, Kameras).</p>';
  else {
    const n = s.items.filter(importable).length;
    body = `<div class="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <button type="button" data-action="ha-select-all" data-value="1" class="rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50">Alle auswählen</button>
        <button type="button" data-action="ha-select-all" data-value="0" class="rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50">Keine</button>
        <span class="text-slate-500">${s.items.length} passende Geräte${s.hidden ? ` · ${s.hidden} ohne passende Entitäten ausgeblendet` : ''}</span>
      </div>
      <ul class="max-h-[55vh] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
      ${s.items.map((it, i) => `<li class="flex flex-wrap items-start gap-3 p-3 ${it.already ? 'opacity-50' : ''}">
          <input type="checkbox" data-change="ha-select" data-index="${i}" ${it.selected ? 'checked' : ''} ${it.already ? 'disabled' : ''} class="mt-1 h-4 w-4 rounded border-slate-300 text-leaf-600">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium text-slate-900">${esc(it.name)} ${it.already ? '<span class="text-xs font-normal text-slate-500">· bereits importiert</span>' : ''}</p>
            <p class="text-xs text-slate-500">${esc(it.sub || '–')}${it.area ? ` · Bereich: ${esc(it.area)}` : ''}</p>
            <div class="mt-1 flex flex-wrap gap-1">${Object.keys(it.entities).length ? '' : '<span class="text-[11px] text-amber-700">Keine passenden Entitäten für diese Art</span>'}${Object.entries(it.entities).map(([m, id]) => `<span class="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">${METRICS[m]?.label ?? 'Kamera'}: ${esc(id)}</span>`).join('')}</div>
          </div>
          <div class="flex gap-2">
            <select data-change="ha-kind" data-index="${i}" class="${field}" ${it.already ? 'disabled' : ''}>${Object.entries(DEVICE_KINDS).map(([k, v]) => `<option value="${k}" ${k === it.kind ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
            <select data-change="ha-location" data-index="${i}" class="${field}" ${it.already ? 'disabled' : ''}><option value="">Kein Ort</option>${state.locations.map((l) => `<option value="${l.id}" ${l.id === it.locationId ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
          </div>
        </li>`).join('')}
      </ul>
      <div class="mt-4 flex justify-end gap-2">
        <button type="button" data-action="close-dialog" class="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Abbrechen</button>
        <button type="button" data-action="ha-import-run" ${n ? '' : 'disabled'} class="rounded-lg bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700 disabled:opacity-40">${n} Gerät${n === 1 ? '' : 'e'} importieren</button>
      </div>`;
  }
  $('#ha-import-content').innerHTML = body;
  lucide.createIcons();
}

function runHaImport() {
  const chosen = state.haImport.items.filter(importable);
  const created = normalizeDevices(chosen.map((it) => ({
    id: newId(),
    name: it.name,
    kind: it.kind,
    driver: 'homeassistant',
    locationId: it.locationId || null,
    role: it.kind === 'plug' ? guessPlugRole(it.name) : undefined,
    config: { entities: it.entities, haDeviceId: it.key },
    createdAt: todayISO(),
  })));
  state.devices.push(...created);
  save();
  $('#dialog-ha-import').close();
  render();
  pollDevices(created.map((d) => d.id));
}

const tuyaUI = createTuyaUI({
  state, esc, icon, kinds: DEVICE_KINDS, listDevices: tuyaDevices,
  locationOptions: (selected) => `<option value="">Kein Ort</option>${state.locations.map((l) => `<option value="${l.id}" ${l.id === selected ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}`,
  add: (entries) => {
    const created = normalizeDevices(entries.map((e) => ({
      id: newId(), driver: 'tuya', createdAt: todayISO(), ...e,
      role: e.kind === 'plug' ? guessPlugRole(e.name) : undefined,
    })));
    state.devices.push(...created);
    save();
    render();
    pollDevices(created.map((d) => d.id));
  },
});

const tuyaShareUI = createTuyaShareUI({
  state, esc, icon, rerender: () => softRender(), reload: () => loadIntegrations(),
  api: { start: tuyaShareStart, poll: tuyaSharePoll, logout: tuyaShareLogout },
});

const HA_IMPORT_ACTIONS = {
  'ha-discover': () => runHaDiscovery(),
  'ha-use-url': (el) => {
    const form = document.querySelector('form[data-name="homeassistant"]');
    form.elements.url.value = el.dataset.url;
    form.elements.token.focus();
    state.integrationStatus.homeassistant = { ok: true, text: state.integrations?.homeassistant?.hasToken
      ? 'URL übernommen – zum Übernehmen „Speichern“ klicken.'
      : 'URL übernommen – jetzt Token eintragen und „Speichern“ klicken.' };
    const status = form.querySelector('[data-ha-status]');
    if (status) status.textContent = state.integrationStatus.homeassistant.text;
  },
  'ha-import': () => openHaImport(),
  'ha-select-all': (el) => { for (const it of state.haImport.items) if (!it.already) it.selected = el.dataset.value === '1'; renderHaImport(); },
  'ha-import-run': () => runHaImport(),
};

function handleHaImportChange(el) {
  const it = state.haImport?.items?.[Number(el.dataset.index)];
  if (!it) return false;
  if (el.dataset.change === 'ha-select') it.selected = el.checked;
  else if (el.dataset.change === 'ha-location') it.locationId = el.value;
  else if (el.dataset.change === 'ha-kind') {
    // Entitäten passend zur gewählten Art neu zuordnen
    const suggestion = haSuggest(it.allEntities, it.manufacturer, el.value);
    it.kind = el.value;
    it.entities = suggestion?.entities ?? {};
  } else return false;
  renderHaImport();
  return true;
}


/* ================================================================== */
/* Sorten: hinzufügen, bearbeiten, JSON-Hilfe                          */
/* ================================================================== */
const STRAIN_EXAMPLE = {
  id: 'my-northern-lights',
  name: 'My Northern Lights',
  type: 'photo',
  category: 'indica',
  breeder: 'Sensi Seeds',
  lineage: 'Afghani × Thai',
  genetics: 'Indica-dominant',
  difficulty: 'leicht',
  feeding: 'medium',
  moldResistance: 'hoch',
  smell: 'mittel',
  flowerWeeks: [7, 8],
  thc: [16, 18],
  cbd: [0, 1],
  yieldIndoor: [450, 500],
  yieldOutdoor: [500, 550],
  height: '100–140 cm',
  heightOutdoor: '150–200 cm',
  outdoorHarvest: 'Ende September',
  aroma: ['Erdig', 'Süß', 'Kiefer'],
  ph: { soil: [6.0, 6.5], hydro: [5.6, 6.0] },
  ec: { veg: [1.0, 1.5], flower: [1.4, 1.8] },
  water: { veg: 3, flower: 3, note: 'Topf gut abtrocknen lassen.' },
  notes: 'Robuster Klassiker für Einsteiger.',
};
const STRAIN_EXAMPLE_MIN = { id: 'meine-sorte', name: 'Meine Sorte', type: 'auto' };
const STRAIN_EXAMPLE_VEG = { id: 'meine-tomate', name: 'Meine Tomate', plant: 'tomato', daysToHarvest: [75, 90], growth: 'Stabtomate', fruit: 'rot, 60–80 g' };

function renderStrainHelp() {
  const code = 'rounded-lg bg-slate-900 p-3 text-xs leading-relaxed text-slate-100 overflow-x-auto';
  $('#strain-help-content').innerHTML = `
    <div class="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-bold text-slate-900">JSON-Format für den Sorten-Import</h2>
        <p class="text-sm text-slate-500">Die Datei enthält entweder eine Liste <code>[ {…}, {…} ]</code> oder ein Objekt <code>{ "strains": [ {…}, {…} ] }</code>. Jede Sorte ist ein Objekt mit den folgenden Schlüsseln.</p>
      </div>
      <button type="button" data-action="close-dialog" class="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="h-5 w-5"></i></button>
    </div>
    <ul class="mb-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
      <li><strong>Pflicht</strong> sind nur <code>id</code>, <code>name</code> und <code>type</code> – alles andere ist optional. Fehlende Pflegewerte (pH, EC, Gießen) werden aus dem Düngebedarf (<code>feeding</code>) ergänzt.</li>
      <li>Eine Sorte mit bereits vorhandener <code>id</code> überschreibt die bisherige (auch mitgelieferte Sorten).</li>
      <li>Bereiche sind Listen mit zwei Zahlen <code>[min, max]</code>, Dezimalzahlen mit Punkt.</li>
      <li>Ungültige Einträge werden übersprungen – nach dem Import siehst du, welche und warum.</li>
      <li>„Eigene exportieren“ erzeugt eine Datei in genau diesem Format.</li>
    </ul>
    <div class="overflow-x-auto rounded-xl border border-slate-200">
      <table class="w-full text-left text-sm">
        <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr>
          <th class="px-3 py-2">Schlüssel</th><th class="px-3 py-2">Typ</th><th class="px-3 py-2">Pflicht</th><th class="px-3 py-2">Bedeutung</th><th class="px-3 py-2">Beispiel</th>
        </tr></thead>
        <tbody class="divide-y divide-slate-100">
          ${STRAIN_JSON_FIELDS.map(([key, type, required, text, example]) => `<tr class="align-top">
            <td class="whitespace-nowrap px-3 py-2 font-mono text-xs font-semibold text-slate-900">${esc(key)}</td>
            <td class="whitespace-nowrap px-3 py-2 text-xs text-slate-600">${esc(type)}</td>
            <td class="px-3 py-2 text-xs">${required ? '<span class="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-700">ja</span>' : '<span class="text-slate-400">nein</span>'}</td>
            <td class="px-3 py-2 text-xs text-slate-600">${esc(text)}</td>
            <td class="px-3 py-2 font-mono text-[11px] text-slate-500">${esc(example)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
    <h3 class="mb-2 mt-5 text-sm font-semibold text-slate-900">Minimalbeispiel</h3>
    <pre class="${code}">${esc(JSON.stringify({ strains: [STRAIN_EXAMPLE_MIN] }, null, 2))}</pre>
    <h3 class="mb-2 mt-5 text-sm font-semibold text-slate-900">Ausführliches Beispiel</h3>
    <pre class="${code}">${esc(JSON.stringify({ strains: [STRAIN_EXAMPLE] }, null, 2))}</pre>
    <div class="mt-4 flex flex-wrap justify-end gap-2">
      <button type="button" data-action="strain-help-copy" class="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">${icon('copy')}Beispiel kopieren</button>
      <button type="button" data-action="strain-help-download" class="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">${icon('download')}Vorlage herunterladen</button>
      <button type="button" data-action="close-dialog" class="rounded-lg bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700">Schließen</button>
    </div>`;
}

function openStrainHelp() {
  renderStrainHelp();
  $('#dialog-strain-help').showModal();
  lucide.createIcons();
}

/** Speichert Text als Datei: Desktop mit „Speichern unter“-Dialog, Browser als Download. */
async function downloadText(text, filename, type = 'application/json') {
  if (isDesktop) {
    try {
      const path = await saveTextFile(filename, text);
      if (path) alert(`Gespeichert:
${path}`);
    } catch (err) {
      alert(`Speichern fehlgeschlagen: ${err?.message ?? err}`);
    }
    return;
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type })), download: filename });
  document.body.append(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 1000);
}

/** Datei wählen und Text liefern: Desktop nativer Dialog, Browser verstecktes Eingabefeld (`input`). */
async function pickTextFile(input) {
  if (!isDesktop) { input.click(); return null; }
  try {
    return (await openTextFile(['json']))?.content ?? null;
  } catch (err) {
    alert(`Datei konnte nicht geöffnet werden: ${err?.message ?? err}`);
    return null;
  }
}

/* ---------------- Sorten-Maske ---------------- */
let strainFormImage = { src: null };

/** Verkleinert ein hochgeladenes Bild und liefert es als JPEG-Data-URL (hält die Datenbank klein). */
async function imageFileToDataUrl(file, maxSide = 720, quality = 0.82) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Das Bild konnte nicht gelesen werden.'));
      el.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const slugify = (text) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'sorte';

function uniqueStrainId(name) {
  const taken = new Set(allStrains().map((s) => s.id));
  const base = slugify(name);
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

function updateStrainImagePreview() {
  const box = $('#strain-image-preview');
  if (!box) return;
  const src = strainFormImage.src;
  const fake = { id: $('#form-strain').elements.name.value || 'neu', name: $('#form-strain').elements.name.value || 'Neue Sorte' };
  box.innerHTML = src
    ? `<img src="${esc(src)}" alt="Vorschau" class="h-full w-full object-cover" data-fallback>`
    : strainImage({ ...fake, type: $('#form-strain').elements.type.value, image: null }, 'h-full w-full text-2xl');
  $('#strain-image-hint').textContent = src ? 'Eigenes Bild' : 'Kein eigenes Bild – es wird ein Symbolbild bzw. Farbmotiv angezeigt.';
}

function openStrainDialog(strain = null) {
  const s = strain ?? { type: 'photo', feeding: 'medium', plant: state.strainPlant !== 'all' ? state.strainPlant : 'cannabis' };
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const text = (name, label, val = '', ph = '') =>
    `<label class="block text-xs font-medium text-slate-600">${label}<input name="${name}" value="${esc(val)}" placeholder="${esc(ph)}" class="${field}"></label>`;
  const select = (name, label, options, val) =>
    `<label class="block text-xs font-medium text-slate-600">${label}<select name="${name}" class="${field}">${options.map(([v, l]) => `<option value="${v}" ${v === (val ?? '') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const range = (name, label, r, unit, step = 1) =>
    `<div class="text-xs font-medium text-slate-600">${label}${unit ? ` <span class="font-normal text-slate-400">(${unit})</span>` : ''}
      <div class="mt-1 flex items-center gap-1.5">
        <input name="${name}-min" type="number" step="${step}" inputmode="decimal" placeholder="von" value="${r ? r[0] : ''}" class="${field} !mt-0">
        <span class="text-slate-400">–</span>
        <input name="${name}-max" type="number" step="${step}" inputmode="decimal" placeholder="bis" value="${r ? r[1] : ''}" class="${field} !mt-0">
      </div></div>`;
  const days = (name, label, n) =>
    `<label class="block text-xs font-medium text-slate-600">${label}<input name="${name}" type="number" min="1" max="14" step="1" value="${n ?? ''}" class="${field}"></label>`;
  const lvl = (list) => [['', '—'], ...list.map((v) => [v, v])];

  strainFormImage = { src: s.image ?? null };
  $('#form-strain').reset();
  $('#dialog-strain-title').textContent = strain ? `Sorte bearbeiten: ${strain.name}` : 'Neue Sorte';
  const sc = s.imageCredit ?? {};

  $('#strain-form-body').innerHTML = `
    <input type="hidden" name="strainId" value="${esc(strain?.id ?? '')}">
    <section class="flex flex-wrap items-start gap-4">
      <div class="w-40 shrink-0">
        <div id="strain-image-preview" class="relative h-28 w-40 overflow-hidden rounded-xl bg-slate-100"></div>
        <p id="strain-image-hint" class="mt-1 text-[11px] text-slate-500"></p>
      </div>
      <div class="min-w-0 flex-1 space-y-2">
        <label class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
          ${icon('image-plus')}Bild hochladen
          <input type="file" name="imageFile" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden">
        </label>
        <button type="button" data-action="strain-image-clear" class="ml-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100">${icon('trash-2', 'h-3.5 w-3.5')}Bild entfernen</button>
        ${text('imageUrl', 'oder Bild-Adresse (https://…)', s.image && !s.image.startsWith('data:') ? s.image : '', 'https://…')}
        <div class="grid grid-cols-2 gap-2">
          ${text('imageAuthor', 'Bildnachweis: Urheber', sc.author ?? '', 'optional')}
          ${text('imageLicense', 'Lizenz', sc.license ?? '', 'z. B. CC BY 4.0')}
        </div>
      </div>
    </section>

    <section class="grid grid-cols-2 gap-3">
      <div class="col-span-2">${text('name', 'Name *', s.name ?? '', 'z. B. Candy Kush Express')}</div>
      ${select('plant', 'Pflanzenart *', TYPE_ORDER.map((id) => [id, PLANT_TYPES[id].name]), s.plant ?? 'cannabis')}
      <div data-cannabis-only>${select('type', 'Art *', [['photo', 'Photoperiodisch'], ['auto', 'Autoflower']], s.type)}</div>
      <div data-cannabis-only>${select('category', 'Kategorie', [['', '—'], ...Object.entries(STRAIN_CATEGORIES)], s.category)}</div>
      ${text('breeder', 'Züchter', s.breeder ?? '')}
      ${text('lineage', 'Kreuzung', s.lineage ?? '', 'Eltern × Eltern')}
      ${text('genetics', 'Genetik', s.genetics ?? '', 'z. B. Indica-dominant')}
      ${select('difficulty', 'Schwierigkeit', lvl(['leicht', 'mittel', 'fortgeschritten']), s.difficulty)}
      ${select('feeding', 'Düngebedarf', [['light', 'leicht'], ['medium', 'mittel'], ['heavy', 'stark']], s.feeding ?? 'medium')}
      ${select('moldResistance', 'Schimmelresistenz', lvl(['niedrig', 'mittel', 'hoch']), s.moldResistance)}
      <div data-cannabis-only>${select('smell', 'Geruch', lvl(['gering', 'mittel', 'stark']), s.smell)}</div>
    </section>

    <section class="grid grid-cols-2 gap-3">
      <div data-photo-only>${range('flowerWeeks', 'Blütezeit', s.flowerWeeks, 'Wochen')}</div>
      <div data-auto-only>${range('seedToHarvestDays', 'Keimung → Ernte', s.seedToHarvestDays, 'Tage')}</div>
      <div data-veg-only>${range('daysToHarvest', 'Aussaat → 1. Ernte', s.daysToHarvest, 'Tage')}</div>
      <div data-veg-only>${range('yieldPerPlant', 'Ertrag je Pflanze', s.yieldPerPlant, 'g', 50)}</div>
      <div data-veg-only>${text('growth', 'Wuchsform', s.growth ?? '', 'z. B. Stabtomate')}</div>
      <div data-veg-only>${text('fruit', 'Frucht / Ernteprodukt', s.fruit ?? '', 'z. B. rot, 60–80 g')}</div>
      <div data-veg-only>${range('scoville', 'Schärfe (Scoville)', s.scoville, 'SHU', 100)}</div>
      <div data-veg-only>${text('use', 'Verwendung', s.use ?? '', 'z. B. Salat, Sauce')}</div>
      <div data-cannabis-only>${range('thc', 'THC', s.thc, '%', 0.5)}</div>
      <div data-cannabis-only>${range('cbd', 'CBD', s.cbd, '%', 0.5)}</div>
      <div data-cannabis-only>${range('yieldIndoor', 'Ertrag innen', s.yieldIndoor, 'g/m²', 10)}</div>
      <div data-cannabis-only>${range('yieldOutdoor', 'Ertrag außen', s.yieldOutdoor, 'g/Pflanze', 10)}</div>
      ${text('height', 'Höhe innen', s.height ?? '', 'z. B. 80–120 cm')}
      ${text('heightOutdoor', 'Höhe außen', s.heightOutdoor ?? '', 'z. B. 150–200 cm')}
      ${text('outdoorHarvest', 'Ernte draußen', s.outdoorHarvest ?? '', 'z. B. Ende September')}
      ${text('aroma', 'Aroma / Geschmack (Komma-getrennt)', (s.aroma ?? []).join(', '), 'Erdig, Süß, Kiefer')}
      <div class="col-span-2">${text('climate', 'Klima-/Standorthinweis', s.climate ?? '')}</div>
      <label class="col-span-2 block text-xs font-medium text-slate-600">Notizen
        <textarea name="notes" rows="2" maxlength="300" class="${field}">${esc(s.notes ?? '')}</textarea></label>
    </section>

    <details class="group rounded-xl border border-slate-200">
      <summary class="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium text-slate-700">${icon('beaker')}Pflege-Richtwerte (pH, EC, Gießen)
        <span class="ml-auto text-xs font-normal text-slate-400">leer = Standard je Düngebedarf</span>
        <span class="text-slate-400 transition group-open:rotate-90">${icon('chevron-right')}</span></summary>
      <div class="grid grid-cols-2 gap-3 border-t border-slate-100 p-3">
        ${range('phSoil', 'pH Erde', s.ph?.soil, '', 0.1)}
        ${range('phHydro', 'pH Hydro/Coco', s.ph?.hydro, '', 0.1)}
        ${range('ecSeedling', 'EC Keimling', s.ec?.seedling, 'mS/cm', 0.1)}
        ${range('ecVeg', 'EC Wachstum', s.ec?.veg, 'mS/cm', 0.1)}
        ${range('ecFlower', 'EC Blüte', s.ec?.flower, 'mS/cm', 0.1)}
        ${range('ecFlush', 'EC Spülen', s.ec?.flush, 'mS/cm', 0.1)}
        ${days('waterSeedling', 'Gießen Keimling (alle … Tage)', s.water?.seedling)}
        ${days('waterVeg', 'Gießen Wachstum', s.water?.veg)}
        ${days('waterFlower', 'Gießen Blüte', s.water?.flower)}
        ${days('waterFlush', 'Gießen Spülen', s.water?.flush)}
        <div class="col-span-2">${text('waterNote', 'Gieß-Hinweis', s.water?.note ?? '')}</div>
      </div>
    </details>`;

  syncStrainFormType();
  updateStrainImagePreview();
  $('#dialog-strain').showModal();
  lucide.createIcons();
  $('#form-strain').elements.name.focus();
}

/** Blütezeit gilt nur für Photoperiodische, Keimung → Ernte nur für Autoflower. */
function syncStrainFormType() {
  const f = $('#form-strain').elements;
  const cannabis = f.plant.value === 'cannabis';
  const auto = cannabis && f.type.value === 'auto';
  const body = $('#strain-form-body');
  body.querySelectorAll('[data-cannabis-only]').forEach((el) => el.classList.toggle('hidden', !cannabis));
  body.querySelectorAll('[data-veg-only]').forEach((el) => el.classList.toggle('hidden', cannabis));
  body.querySelectorAll('[data-photo-only]').forEach((el) => el.classList.toggle('hidden', !cannabis || auto));
  body.querySelectorAll('[data-auto-only]').forEach((el) => el.classList.toggle('hidden', !cannabis || !auto));
}

function handleStrainSubmit(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const str = (k) => String(fd.get(k) ?? '').trim();
  const num = (k) => { const v = str(k).replace(',', '.'); return v === '' ? null : Number(v); };
  const range = (key, label, lo, hi) => {
    const a = num(`${key}-min`), b = num(`${key}-max`);
    if (a == null && b == null) return undefined;
    if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b) || a > b || a < lo || b > hi) {
      throw new Error(`${label}: bitte „von“ und „bis“ angeben (von ≤ bis, erlaubt ${lo}–${hi}).`);
    }
    return [a, b];
  };
  const waterDays = (k) => { const n = num(k); return n != null && Number.isInteger(n) ? n : undefined; };

  try {
    const name = str('name');
    if (!name) throw new Error('Bitte einen Namen eingeben.');
    const plant = str('plant') || 'cannabis';
    const cannabis = plant === 'cannabis';
    const type = cannabis ? str('type') : 'photo';
    const existingId = str('strainId');
    const existing = existingId ? getStrainOption(existingId) : null;
    const url = str('imageUrl');
    const image = url || strainFormImage.src || undefined;
    if (url && !/^https:\/\/[^\s"'<>]+$/i.test(url)) throw new Error('Die Bild-Adresse muss mit https:// beginnen.');
    const author = str('imageAuthor');
    const raw = {
      id: existingId || uniqueStrainId(name),
      name,
      plant,
      type,
      category: cannabis ? str('category') || undefined : undefined,
      breeder: str('breeder'), lineage: str('lineage'), genetics: str('genetics'),
      difficulty: str('difficulty') || undefined,
      feeding: str('feeding'),
      moldResistance: str('moldResistance') || undefined,
      smell: cannabis ? str('smell') || undefined : undefined,
      flowerWeeks: cannabis && type === 'photo' ? range('flowerWeeks', 'Blütezeit', 4, 20) : undefined,
      seedToHarvestDays: cannabis && type === 'auto' ? range('seedToHarvestDays', 'Keimung → Ernte', 40, 160) : undefined,
      daysToHarvest: cannabis ? undefined : range('daysToHarvest', 'Aussaat → 1. Ernte', 3, 400),
      yieldPerPlant: cannabis ? undefined : range('yieldPerPlant', 'Ertrag je Pflanze', 0, 50000),
      scoville: cannabis ? undefined : range('scoville', 'Schärfe', 0, 3000000),
      growth: str('growth'), fruit: str('fruit'), use: str('use'),
      thc: cannabis ? range('thc', 'THC', 0, 40) : undefined,
      cbd: cannabis ? range('cbd', 'CBD', 0, 30) : undefined,
      yieldIndoor: cannabis ? range('yieldIndoor', 'Ertrag innen', 0, 2000) : undefined,
      yieldOutdoor: cannabis ? range('yieldOutdoor', 'Ertrag außen', 0, 5000) : undefined,
      height: str('height'), heightOutdoor: str('heightOutdoor'), outdoorHarvest: str('outdoorHarvest'),
      aroma: str('aroma').split(',').map((a) => a.trim()).filter(Boolean),
      climate: str('climate'), notes: str('notes'),
      ph: { soil: range('phSoil', 'pH Erde', 4, 8), hydro: range('phHydro', 'pH Hydro/Coco', 4, 8) },
      ec: {
        seedling: range('ecSeedling', 'EC Keimling', 0, 5), veg: range('ecVeg', 'EC Wachstum', 0, 5),
        flower: range('ecFlower', 'EC Blüte', 0, 5), flush: range('ecFlush', 'EC Spülen', 0, 5),
      },
      water: {
        seedling: waterDays('waterSeedling'), veg: waterDays('waterVeg'), flower: waterDays('waterFlower'), flush: waterDays('waterFlush'),
        note: str('waterNote') || undefined,
      },
      image,
      imageCredit: image && (author || str('imageLicense')) ? { author: author || 'unbekannt', license: str('imageLicense'), url: existing?.imageCredit?.url } : undefined,
      source: existing?.source,
    };
    const strain = normalizeStrain(raw);
    state.customStrains = [...state.customStrains.filter((c) => c.id !== strain.id), strain];
    save();
    refreshStrains();
    $('#dialog-strain').close();
    render();
  } catch (err) {
    alert(err.message);
  }
}

/* ================================================================== */
/* Automatisierung: Steckdosen nach Zeit, Sortenempfehlung, Messwert   */
/* ================================================================== */
const autoRuntime = {}; // { [regelId]: { status, desired, cond, lastCmd, lastError } } – nicht gespeichert
const AUTO_RETRY_MS = 5 * 60_000;
const AUTO_TICK_MS = 30_000;

const logAuto = (text, ok = true) => {
  state.autoLog.unshift({ ts: Date.now(), text, ok });
  state.autoLog.length = Math.min(state.autoLog.length, 30);
};

/** Empfohlene Lichtdauer am Ort aus den aktuellen Phasen der Pflanzen (kürzeste, damit blühende Pflanzen sicher sind). */
function recommendedLight(locId) {
  const today = todayISO();
  const entries = state.plants
    .filter((p) => p.locationId === locId)
    .map((p) => ({ p, s: getStatus(p, today) }))
    .filter(({ s }) => s.phase);
  if (!entries.length) return null;
  const lit = entries.filter(({ s }) => s.phase.light.on > 0);
  const pool = lit.length ? lit : entries; // nur Trocknung → dunkel
  const values = pool.map(({ s }) => s.phase.light.on);
  const names = pool.map(({ p }) => p.name);
  return {
    hours: Math.min(...values),
    plants: names.length > 3 ? [...names.slice(0, 3), `+${names.length - 3}`] : names,
    conflict: new Set(values).size > 1,
  };
}

const automationCtx = () => ({
  now: new Date(),
  reading: (id, metric) => state.readings[id]?.[metric] ?? null,
  lightHours: recommendedLight,
});

let autoBusy = false;

/** Wertet alle Regeln aus und schaltet bei Abweichung. Liefert true, wenn sich etwas geändert hat. */
async function runAutomations() {
  if (autoBusy || !upgradeUI.can('automation')) return false;
  autoBusy = true;
  let changed = false;
  try {
    const ctx = automationCtx();
    for (const rule of state.automations) {
      const rt = (autoRuntime[rule.id] ??= {});
      if (!rule.enabled) { rt.status = 'pausiert'; rt.desired = null; continue; }
      const dev = state.devices.find((d) => d.id === targetOf(rule));
      if (!dev) { rt.status = 'Zielgerät nicht gefunden'; rt.desired = null; continue; }

      const res = evaluate(rule, ctx, rt);
      rt.status = res.reason;
      rt.desired = res.on;
      if (res.cond !== undefined) rt.cond = res.cond;
      if (isRemote) continue; // Schalten erledigt der Hub; das Handy zeigt nur den Zustand

      // Lampen-Zeitplan des Orts mitführen, damit die Standort-Analyse nicht widerspricht
      if (rule.type === 'strain-light' && rule.syncLamp && res.hours != null) {
        const loc = state.locations.find((l) => l.id === rule.locationId);
        if (loc?.lamp && (loc.lamp.hours !== res.hours || loc.lamp.start !== rule.start)) {
          loc.lamp.hours = res.hours;
          loc.lamp.start = rule.start;
          save();
          adviceCache = null;
          changed = true;
        }
      }
      if (res.on == null) continue;

      const cur = state.readings[dev.id]?.switch;
      const curOn = cur ? cur.value === 1 : null;
      const last = rt.lastCmd;
      if (!last && curOn === res.on) { rt.lastCmd = { on: res.on, ts: Date.now() }; continue; } // schon im Sollzustand
      const driftedLong = last && curOn !== null && curOn !== res.on && Date.now() - last.ts > AUTO_RETRY_MS;
      if (last && last.on === res.on && !driftedLong) continue;

      rt.lastCmd = { on: res.on, ts: Date.now() };
      try {
        await applySwitch(dev, res.on);
        rt.lastError = null;
        logAuto(`${rule.name}: „${dev.name}“ ${res.on ? 'eingeschaltet' : 'ausgeschaltet'} – ${res.reason}`);
      } catch (err) {
        rt.lastError = String(err?.message ?? err);
        logAuto(`${rule.name}: Schalten von „${dev.name}“ fehlgeschlagen – ${rt.lastError}`, false);
      }
      changed = true;
    }
  } finally {
    autoBusy = false;
  }
  return changed;
}

let autoTimer = null;
let photoTimer = null;
function startAutomations() {
  clearInterval(autoTimer);
  clearInterval(photoTimer);
  photoTimer = setInterval(() => photoUI.tick(), AUTO_TICK_MS); // tägliche Auto-Fotos des Foto-Tagebuchs
  photoUI.tick();
  autoTimer = setInterval(async () => {
    const changed = await runAutomations();
    if (changed || state.view === 'automation') softRender();
  }, AUTO_TICK_MS);
  runAutomations().then((changed) => { if (changed) softRender(); });
}

const autoName = (id) => state.devices.find((d) => d.id === id)?.name;
const autoLocName = (id) => state.locations.find((l) => l.id === id)?.name ?? '';
const fmtClock = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

function automationCard(rule) {
  const t = AUTOMATION_TYPES[rule.type];
  const rt = autoRuntime[rule.id] ?? {};
  const dev = state.devices.find((d) => d.id === targetOf(rule));
  const cur = dev ? state.readings[dev.id]?.switch : null;
  const sameTarget = state.automations.filter((r) => r.enabled && r.id !== rule.id && targetOf(r) === targetOf(rule));
  const stateChip = !rule.enabled ? ['bg-slate-100 text-slate-500', 'pausiert']
    : rt.lastError ? ['bg-red-100 text-red-700', 'Fehler']
      : rt.desired === true ? ['bg-leaf-100 text-leaf-700', 'Soll: AN']
        : rt.desired === false ? ['bg-slate-200 text-slate-700', 'Soll: AUS']
          : ['bg-sky-100 text-sky-700', 'wartet'];
  return `<article class="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 ${rule.enabled ? '' : 'opacity-70'}">
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 items-center gap-3">
        <div class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">${icon(t.icon, 'h-5 w-5')}</div>
        <div class="min-w-0">
          <h3 class="truncate font-semibold text-slate-900">${esc(rule.name)}</h3>
          <p class="text-xs text-slate-500">${t.label}${rule.locationId ? ` · ${esc(autoLocName(rule.locationId))}` : ''}</p>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <button data-action="toggle-automation" data-id="${rule.id}" role="switch" aria-checked="${rule.enabled}" aria-label="Aktiv" title="${rule.enabled ? 'Pausieren' : 'Aktivieren'}"
          class="relative h-6 w-11 rounded-full transition ${rule.enabled ? 'bg-leaf-600' : 'bg-slate-300'}"><span class="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${rule.enabled ? 'left-[22px]' : 'left-0.5'}"></span></button>
        <button data-action="edit-automation" data-id="${rule.id}" class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Bearbeiten">${icon('pencil')}</button>
        <button data-action="delete-automation" data-id="${rule.id}" class="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Löschen">${icon('trash-2')}</button>
      </div>
    </div>
    <p class="mt-3 text-sm text-slate-700">${esc(describeRule(rule, autoName, autoLocName))}</p>
    <div class="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
      <span class="rounded-full px-2 py-0.5 font-semibold ${stateChip[0]}">${stateChip[1]}</span>
      ${dev ? `<span class="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">${esc(dev.name)}: ${cur ? (cur.value ? '<b class="text-leaf-700">AN</b>' : '<b>AUS</b>') : 'unbekannt'}</span>` : ''}
      ${rt.lastCmd && !rt.lastCmd.silent ? `<span class="text-slate-400">letzter Befehl ${fmtClock(rt.lastCmd.ts)}</span>` : ''}
    </div>
    ${rt.status ? `<p class="mt-2 text-xs text-slate-500">${esc(rt.status)}</p>` : ''}
    ${rt.lastError ? `<p class="mt-2 flex gap-1.5 rounded-lg bg-red-50 p-2 text-xs text-red-800">${icon('triangle-alert', 'mt-0.5 h-3.5 w-3.5 shrink-0')}${esc(rt.lastError)}</p>` : ''}
    ${sameTarget.length ? `<p class="mt-2 flex gap-1.5 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">${icon('triangle-alert', 'mt-0.5 h-3.5 w-3.5 shrink-0')}Mehrere aktive Regeln steuern „${esc(dev?.name ?? '?')}“ (${sameTarget.map((r) => esc(r.name)).join(', ')}) – die zuletzt auslösende gewinnt.</p>` : ''}
  </article>`;
}

function renderAutomation() {
  const plugs = state.devices.filter((d) => d.kind === 'plug');
  const groups = [...state.locations.map((l) => [l, state.automations.filter((a) => a.locationId === l.id)]),
    [null, state.automations.filter((a) => !state.locations.some((l) => l.id === a.locationId))]].filter(([, list]) => list.length);
  const nonLive = state.automations.some((a) => state.devices.find((d) => d.id === targetOf(a) && !isLiveDevice(d)));
  return `<div class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="max-w-2xl text-sm text-slate-500">Steckdosen automatisch schalten: nach Uhrzeit, passend zur Lichtempfehlung der Pflanzen am Ort (z. B. 18/6 im Wachstum, 12/12 in der Blüte) oder abhängig von Messwerten (Temperatur, Luftfeuchte, VPD, CO₂). Regeln lassen sich einem Ort zuordnen und erscheinen dort in der Ortsansicht.</p>
      <button data-action="add-automation" class="flex shrink-0 items-center gap-2 rounded-xl bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('plus')}Automatisierung hinzufügen</button>
    </div>
    <p class="flex gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-900">${icon('info', 'mt-0.5 h-4 w-4 shrink-0')}<span>Die Regeln laufen, solange die App geöffnet ist${isRemote ? ' – hier siehst du die Regeln des Desktop-Hubs; geschaltet wird dort' : isDesktop ? ' (die Desktop-App läuft minimiert im Infobereich weiter)' : ' – der Browser-Tab muss offen bleiben; für Dauerbetrieb die Desktop-App nutzen'}. Der Soll-Zustand wird alle ${AUTO_TICK_MS / 1000} Sekunden geprüft; verpasste Schaltzeiten werden nachgeholt.</span></p>
    ${!plugs.length ? `<p class="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">${icon('triangle-alert', 'mt-0.5 h-4 w-4 shrink-0')}<span>Noch keine Steckdose angelegt – zuerst unter <button data-action="nav" data-view="devices" class="font-semibold underline">Geräte</button> eine Steckdose hinzufügen.</span></p>` : ''}
    ${nonLive ? `<p class="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">${icon('triangle-alert', 'mt-0.5 h-4 w-4 shrink-0')}<span>Manche Ziel-Steckdosen sind nicht live angebunden (Anbindung „Manuell“ oder Browser-Version): Dort wird nur der angezeigte Zustand gesetzt, nichts physisch geschaltet.</span></p>` : ''}
    ${groups.length ? groups.map(([loc, list]) => `<section>
        <h2 class="mb-3 flex items-center gap-2 font-semibold text-slate-900">${icon(loc ? LOCATION_KINDS[loc.kind].icon : 'circle-dashed', 'h-4 w-4')}${loc ? esc(loc.name) : 'Ohne Ort'}
          <span class="text-xs font-normal text-slate-400">${list.length} Regel${list.length > 1 ? 'n' : ''}</span></h2>
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">${list.map(automationCard).join('')}</div>
      </section>`).join('')
      : `<div class="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-10 text-center">
          <div class="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-slate-100 text-slate-500">${icon('workflow', 'h-6 w-6')}</div>
          <h3 class="mt-3 font-semibold text-slate-900">Noch keine Automatisierungen</h3>
          <p class="mt-1 text-sm text-slate-500">Beispiele: Licht täglich 06:00–00:00 · Licht folgt der Sortenempfehlung · Abluft an, sobald es über 28 °C wird.</p>
          <button data-action="add-automation" class="mt-4 inline-flex items-center gap-2 rounded-xl bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700">${icon('plus')}Automatisierung hinzufügen</button>
        </div>`}
    ${state.autoLog.length ? `<section class="rounded-2xl border border-slate-200 bg-white p-4">
      <h2 class="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">${icon('history')}Letzte Schaltvorgänge</h2>
      <ul class="divide-y divide-slate-100 text-sm">${state.autoLog.slice(0, 12).map((l) => `<li class="flex gap-3 py-1.5 ${l.ok ? 'text-slate-700' : 'text-red-700'}"><span class="shrink-0 text-xs text-slate-400">${fmtClock(l.ts)}</span><span>${esc(l.text)}</span></li>`).join('')}</ul>
    </section>` : ''}
  </div>`;
}

/** Automatisierungen eines Orts (Ortsansicht). */
function locationAutomations(locId) {
  const rules = state.automations.filter((r) => r.locationId === locId);
  return `<div class="mt-4">
    <div class="mb-1.5 flex items-center justify-between">
      <p class="text-xs font-medium text-slate-500">Automatisierungen (${rules.length})</p>
      <button data-action="add-automation" data-location="${locId}" class="inline-flex items-center gap-1 text-xs font-medium text-leaf-700 hover:underline">${icon('plus', 'h-3 w-3')}Hinzufügen</button>
    </div>
    ${rules.length ? `<ul class="space-y-1.5">${rules.map((r) => {
      const rt = autoRuntime[r.id] ?? {};
      const t = AUTOMATION_TYPES[r.type];
      return `<li class="flex items-start gap-2 rounded-lg bg-slate-50 p-2 text-xs">
        <span class="mt-0.5 text-slate-500">${icon(t.icon, 'h-3.5 w-3.5')}</span>
        <div class="min-w-0 flex-1">
          <p class="font-medium text-slate-800">${esc(r.name)} <span class="font-normal ${r.enabled ? (rt.desired ? 'text-leaf-700' : 'text-slate-500') : 'text-slate-400'}">· ${!r.enabled ? 'pausiert' : rt.desired === true ? 'AN' : rt.desired === false ? 'AUS' : 'wartet'}</span></p>
          <p class="text-slate-500">${esc(describeRule(r, autoName, autoLocName))}</p>
        </div>
        <button data-action="edit-automation" data-id="${r.id}" class="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700" aria-label="Bearbeiten">${icon('pencil', 'h-3.5 w-3.5')}</button>
      </li>`;
    }).join('')}</ul>` : '<p class="text-sm text-slate-400">Keine Regel für diesen Ort.</p>'}
  </div>`;
}

/* ---------------- Automatisierungs-Dialog ---------------- */
function openAutomationDialog(rule = null, presetLocation = '') {
  const form = $('#form-automation');
  const f = form.elements;
  form.reset();
  f.automationId.value = rule?.id ?? '';
  $('#dialog-automation-title').textContent = rule ? 'Automatisierung bearbeiten' : 'Neue Automatisierung';
  f.autoName.value = rule?.name ?? '';
  f.enabled.checked = rule ? rule.enabled : true;
  const locId = rule?.locationId ?? presetLocation ?? '';
  f.locationId.innerHTML = `<option value="">Kein Ort</option>${state.locations.map((l) =>
    `<option value="${l.id}" ${l.id === locId ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}`;
  const type = rule?.type ?? 'schedule';
  $('#automation-types').innerHTML = Object.entries(AUTOMATION_TYPES).map(([id, t]) => `<label class="cursor-pointer">
    <input type="radio" name="autoType" value="${id}" class="peer sr-only" ${id === type ? 'checked' : ''}>
    <span class="flex flex-col items-center gap-1 rounded-xl border-2 border-slate-200 p-2 text-center text-xs font-medium text-slate-600 peer-checked:border-leaf-600 peer-checked:bg-leaf-50 peer-checked:text-leaf-900">${icon(t.icon, 'h-5 w-5')}${t.label}</span>
  </label>`).join('');
  updateAutomationFields(rule);
  $('#dialog-automation').showModal();
  lucide.createIcons();
  f.autoName.focus();
}

/** Baut die Felder passend zur gewählten Art; bereits Eingegebenes bleibt erhalten. */
function updateAutomationFields(rule = null) {
  const form = $('#form-automation');
  const type = form.querySelector('input[name="autoType"]:checked')?.value ?? 'schedule';
  const fd = new FormData(form);
  const sameType = rule && rule.type === type ? rule : null;
  const val = (name, key, fallback) => (fd.has(name) ? fd.get(name) : sameType?.[key] ?? fallback);
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const select = (name, label, options, value) =>
    `<label class="block text-xs font-medium text-slate-600">${label}<select name="${name}" class="${field}">${options.map(([v, l]) => `<option value="${v}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const input = (name, label, value, attrs = '') =>
    `<label class="block text-xs font-medium text-slate-600">${label}<input name="${name}" value="${esc(value ?? '')}" ${attrs} class="${field}"></label>`;
  const check = (name, label, checked, hint = '') =>
    `<label class="flex items-start gap-2 text-xs font-medium text-slate-600"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''} class="mt-0.5 h-4 w-4 rounded border-slate-300 text-leaf-600"><span>${label}${hint ? `<span class="block font-normal text-slate-500">${hint}</span>` : ''}</span></label>`;

  const locId = form.elements.locationId.value;
  const plugLabel = (d) => `${d.name}${d.locationId ? ` (${autoLocName(d.locationId)})` : ''}`;
  const plugs = state.devices.filter((d) => d.kind === 'plug')
    .sort((a, b) => (Number(b.role === 'light') - Number(a.role === 'light')) || (Number(b.locationId === locId) - Number(a.locationId === locId)));
  const plugOptions = plugs.length ? plugs.map((d) => [d.id, plugLabel(d)]) : [['', 'Keine Steckdose vorhanden']];
  const sources = state.devices.filter((d) => d.kind === 'sensor' || d.kind === 'controller');
  const sourceOptions = sources.length ? sources.map((d) => [d.id, plugLabel(d)]) : [['', 'Kein Sensor vorhanden']];

  $('#automation-type-hint').textContent = AUTOMATION_TYPES[type].hint;
  let html = '';
  if (type === 'schedule') {
    const days = fd.has('a-days') ? fd.getAll('a-days').map(Number) : sameType?.days ?? [];
    html = `${select('a-deviceId', 'Steckdose', plugOptions, val('a-deviceId', 'deviceId', plugOptions[0][0]))}
      <div class="grid grid-cols-2 gap-3">
        ${input('a-start', 'Einschalten um', val('a-start', 'start', '06:00'), 'type="time" required')}
        ${input('a-end', 'Ausschalten um', val('a-end', 'end', '00:00'), 'type="time" required')}
      </div>
      <fieldset><legend class="mb-1 text-xs font-medium text-slate-600">Wochentage <span class="font-normal text-slate-400">(keiner gewählt = täglich)</span></legend>
        <div class="flex flex-wrap gap-1.5">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="cursor-pointer"><input type="checkbox" name="a-days" value="${d}" class="peer sr-only" ${days.includes(d) ? 'checked' : ''}>
          <span class="block rounded-lg border-2 border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 peer-checked:border-leaf-600 peer-checked:bg-leaf-50 peer-checked:text-leaf-900">${WEEKDAYS[d]}</span></label>`).join('')}</div>
      </fieldset>
      <p class="text-xs text-slate-500">Reicht das Fenster über Mitternacht (z. B. 06:00 → 00:00), gilt der Wochentag des Einschaltens.</p>`;
  } else if (type === 'strain-light') {
    const loc = state.locations.find((l) => l.id === locId);
    const rec = locId ? recommendedLight(locId) : null;
    html = `${select('a-deviceId', 'Licht-Steckdose', plugOptions, val('a-deviceId', 'deviceId', plugOptions[0][0]))}
      ${input('a-start', 'Einschaltzeit des Lichts', val('a-start', 'start', loc?.lamp?.start ?? '06:00'), 'type="time" required')}
      <div class="rounded-lg ${rec ? 'bg-leaf-50 text-leaf-900' : 'bg-amber-50 text-amber-900'} p-3 text-xs">
        ${!locId ? 'Bitte oben einen Ort wählen – die Empfehlung kommt von den Pflanzen an diesem Ort.'
          : rec ? `Aktuelle Empfehlung: <strong>${rec.hours}/${24 - rec.hours} h</strong> (${esc(rec.plants.join(', '))})${rec.conflict ? ' – Pflanzen mit unterschiedlichen Phasen: Die Steuerung schaltet NICHT automatisch, bis die Pflanzen auf getrennte Orte verteilt sind.' : '.'} Wechselt eine Pflanze die Phase (z. B. Wachstum 18/6 → Blüte 12/12), passt sich die Steuerung automatisch an.`
            : 'Noch keine aktive Pflanze an diesem Ort – ohne Pflanze wird nichts geschaltet.'}
      </div>
      ${check('a-sync', 'Lampen-Zeitplan des Orts mitführen', fd.has('a-deviceId') || fd.has('a-start') ? fd.has('a-sync') : sameType ? sameType.syncLamp : true, 'Setzt Lichtstunden und Startzeit der Lampe im Ort, damit die Standort-Prüfung zur Steuerung passt.')}`;
  } else {
    const metric = val('a-metric', 'metric', 'temperature');
    const act = val('a-act', 'act', 'on');
    const hasWin = fd.has('a-win') || (!fd.has('a-metric') && sameType?.winStart);
    html = `<div class="grid grid-cols-2 gap-3">
        ${select('a-sourceId', 'Wenn Messwert von', sourceOptions, val('a-sourceId', 'sourceId', sourceOptions[0][0]))}
        ${select('a-metric', 'Messgröße', Object.entries(THRESHOLD_METRICS).map(([id, m]) => [id, `${m.label} (${m.unit})`]), metric)}
        ${select('a-op', 'ist', [['>', 'größer als'], ['<', 'kleiner als']], val('a-op', 'op', '>'))}
        ${input('a-value', 'Grenzwert', val('a-value', 'value', 28), `type="number" step="${THRESHOLD_METRICS[metric]?.step ?? 0.5}" required`)}
      </div>
      <div class="grid grid-cols-2 gap-3">
        ${select('a-targetId', 'dann Steckdose', plugOptions, val('a-targetId', 'targetId', plugOptions[0][0]))}
        ${select('a-act', 'schalten', [['on', 'einschalten'], ['off', 'ausschalten']], act)}
      </div>
      ${input('a-hyst', 'Hysterese (Abstand zum Zurückschalten)', val('a-hyst', 'hysteresis', 1), 'type="number" min="0" step="any"')}
      ${select('a-failsafe', 'Wenn der Sensor ausfällt', [['', 'nichts schalten'], ['on', 'Steckdose einschalten'], ['off', 'Steckdose ausschalten']], val('a-failsafe', 'failsafe', ''))}
      ${check('a-revert', 'Danach wieder umkehren', fd.has('a-targetId') ? fd.has('a-revert') : sameType ? sameType.revert : true, `Sobald der Wert die Grenze plus Hysterese wieder verlässt, wird ${act === 'on' ? 'ausgeschaltet' : 'eingeschaltet'}.`)}
      ${check('a-win', 'Nur in einem Zeitfenster aktiv', hasWin)}
      ${hasWin ? `<div class="grid grid-cols-2 gap-3">${input('a-winStart', 'von', val('a-winStart', 'winStart', '06:00'), 'type="time"')}${input('a-winEnd', 'bis', val('a-winEnd', 'winEnd', '00:00'), 'type="time"')}</div>` : ''}`;
  }
  $('#automation-fields').innerHTML = html;
}

function handleAutomationSubmit(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const type = fd.get('autoType');
  const locationId = state.locations.some((l) => l.id === fd.get('locationId')) ? fd.get('locationId') : null;
  const num = (k) => Number(String(fd.get(k) ?? '').replace(',', '.'));
  const raw = {
    id: fd.get('automationId') || newId(),
    type,
    enabled: fd.has('enabled'),
    locationId,
    name: String(fd.get('autoName') ?? '').trim(),
  };
  if (type === 'schedule') {
    Object.assign(raw, { deviceId: fd.get('a-deviceId'), start: fd.get('a-start'), end: fd.get('a-end'), days: fd.getAll('a-days').map(Number) });
    if (!raw.deviceId) { alert('Bitte eine Steckdose wählen.'); return; }
    if (!validTime(raw.start) || !validTime(raw.end)) { alert('Bitte Ein- und Ausschaltzeit angeben.'); return; }
  } else if (type === 'strain-light') {
    Object.assign(raw, { deviceId: fd.get('a-deviceId'), start: fd.get('a-start'), syncLamp: fd.has('a-sync') });
    if (!locationId) { alert('Bitte einen Ort wählen – die Lichtempfehlung kommt von den Pflanzen dort.'); return; }
    if (!raw.deviceId) { alert('Bitte eine Steckdose wählen.'); return; }
    if (!validTime(raw.start)) { alert('Bitte die Einschaltzeit angeben.'); return; }
  } else {
    Object.assign(raw, {
      sourceId: fd.get('a-sourceId'), metric: fd.get('a-metric'), op: fd.get('a-op'), value: num('a-value'),
      hysteresis: num('a-hyst'), targetId: fd.get('a-targetId'), act: fd.get('a-act'), revert: fd.has('a-revert'), failsafe: fd.get('a-failsafe') || undefined,
      ...(fd.has('a-win') ? { winStart: fd.get('a-winStart'), winEnd: fd.get('a-winEnd') } : {}),
    });
    if (!raw.sourceId || !raw.targetId) { alert('Bitte Sensor und Steckdose wählen.'); return; }
    if (!Number.isFinite(raw.value)) { alert('Bitte einen Grenzwert eingeben.'); return; }
    if (fd.has('a-win') && (!validTime(raw.winStart) || !validTime(raw.winEnd))) { alert('Bitte das Zeitfenster vollständig angeben.'); return; }
  }
  const rule = normalizeAutomation({ ...raw, name: raw.name || `${AUTOMATION_TYPES[type].label}${locationId ? ` ${autoLocName(locationId)}` : ''}` });
  if (!rule) return;
  const idx = state.automations.findIndex((a) => a.id === rule.id);
  if (idx >= 0) state.automations[idx] = rule; else state.automations.push(rule);
  delete autoRuntime[rule.id];
  save();
  $('#dialog-automation').close();
  render();
  runAutomations().then((changed) => { if (changed) softRender(); else render(); });
}

/* ================================================================== */
/* Kalender: Phasen, Aufgaben, Ernte, Protokoll – mit iCal-Export      */
/* ================================================================== */
const CAL_KINDS = {
  harvest: { cls: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500', icon: 'shopping-basket', label: 'Ernte' },
  phase: { cls: 'bg-sky-100 text-sky-800', dot: 'bg-sky-500', icon: 'git-commit-vertical', label: 'Phase' },
  task: { cls: 'bg-leaf-100 text-leaf-700', dot: 'bg-leaf-600', icon: 'list-checks', label: 'Aufgabe' },
  plan: { cls: 'bg-rose-100 text-rose-800', dot: 'bg-rose-500', icon: 'pencil-line', label: 'Eigener Eintrag' },
  log: { cls: 'bg-violet-100 text-violet-800', dot: 'bg-violet-500', icon: 'notebook-pen', label: 'Protokoll' },
  done: { cls: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400', icon: 'check', label: 'Erledigt' },
};

/** Vom Nutzer selbst geplante Dinge; Gießen/Düngen/Messung landen beim Abhaken im Protokoll. */
const CAL_ENTRY_KINDS = {
  water: { label: 'Gießen', icon: 'droplets', values: true },
  feed: { label: 'Düngen', icon: 'flask-conical', values: true },
  measure: { label: 'Werte messen', icon: 'beaker', values: true },
  light: { label: 'Licht umstellen', icon: 'lightbulb', values: false },
  other: { label: 'Sonstiges', icon: 'sticky-note', values: false },
};
const LIGHT_CYCLES = ['24/0', '20/4', '18/6', '16/8', '12/12'];

const taskTitleOf = (plant, ruleId) => {
  const type = profileOf(plant);
  if (ruleId === 'water') return type.waterTitle;
  return type.tasks.find((t) => t.id === ruleId)?.title.replace('{light}', '') ?? type.phases.find((p) => `trigger-${p.id}` === ruleId)?.triggerTask ?? ruleId;
};

/**
 * Alle Termine der Pflanzen bis zur Ernte: Phasenstarts (mit Empfehlungen), Ernte, kommende Aufgaben
 * (hochgerechnet unter der Annahme, dass sie am Fälligkeitstag erledigt werden) sowie – optional – Protokoll und Erledigtes.
 */
function calendarEvents({ includeLog = state.calLog, includeDaily = state.calDaily } = {}) {
  const today = todayISO();
  const events = [];
  const plants = state.plants.filter((p) => state.calPlant === 'all' || p.id === state.calPlant);

  for (const plant of plants) {
    const type = profileOf(plant);
    const status = getStatus(plant, today);
    const harvest = status.schedule.find((ph) => ph.harvest);
    const lastDay = (harvest ? harvest.endDay : status.totalDays) - 1; // letzter Tag der Erntephase bzw. des Zyklus
    const add = (date, kind, title, extra = {}) => {
      const o = extra.uid && state.calendar.overrides[extra.uid];
      if (o?.hidden) return;
      const moved = o?.date && o.date !== date;
      events.push({ date: o?.date ?? date, kind, title, plantId: plant.id, plantName: plant.name, emoji: type.emoji, ...extra, ...(moved ? { moved: true, origDate: date } : {}) });
    };

    // Phasen & Empfehlungen
    for (const ph of status.schedule) {
      if (harvest && ph.startDay > harvest.startDay) break;
      const planned = ph.trigger && !plant[ph.trigger];
      const facts = [
        `Licht ${lightLabel(ph.light)} h`,
        ph.waterEvery ? `Gießen ${waterPlan(plant, ph).intervalLabel}${waterPlan(plant, ph).label ? ` (${waterPlan(plant, ph).label})` : ''}` : null,
        ph.ph ? `pH ${ph.ph}` : null,
        ph.ec ? `EC ${ph.ec}` : null,
        ph.npk && ph.npk !== '—' ? `Dünger: ${ph.npk}` : null,
        ph.temp && ph.temp !== '—' ? `Klima: ${ph.temp}` : null,
      ].filter(Boolean);
      const window = ph.harvest ? `Erntefenster bis ${fmtDate(addDays(plant.germDate, ph.endDay - 1))}` : `${ph.endDay - ph.startDay} Tage`;
      add(addDays(plant.germDate, ph.startDay), ph.harvest ? 'harvest' : 'phase',
        `${plant.name}: ${ph.harvest ? 'Ernte – ' : ''}${ph.name}${planned ? ' (geplant)' : ''}`, {
          uid: `${plant.id}-phase-${ph.id}`,
          detail: `${facts.join(' · ')} · ${window}`,
          tips: [...(ph.tips ?? []), ...(ph.warnings ?? []).map((w) => `Achtung: ${w}`)],
          category: ph.harvest ? 'Ernte' : 'Phase',
        });
    }

    // Kommende Aufgaben
    const proj = {};
    const start = maxISO(today, plant.germDate);
    for (let d = start, guard = 0; d <= addDays(plant.germDate, lastDay) && guard < 400; d = addDays(d, 1), guard++) {
      const st = getStatus(plant, d);
      for (const rule of rulesFor(plant, st)) {
        if (rule.triggerField) continue;
        const last = proj[rule.id] ?? history(plant.id, rule.id).at(-1) ?? null;
        if (last === d) continue; // heute bereits erledigt
        const { due, shift: sh } = dueInfo(plant, rule, st, last);
        if (!due || due > d) continue;
        proj[rule.id] = d;
        const daily = rule.every === 1;
        if (daily && !includeDaily) continue;
        add(d, 'task', `${plant.name}: ${rule.title}`, {
          uid: `${plant.id}-task-${rule.id}-${d}`, detail: rule.detail ?? '', icon: rule.icon, daily, category: 'Aufgabe',
          ruleId: rule.id, every: rule.every, dueISO: due,
          ...(sh ? { moved: true, origDate: sh.orig, seriesShift: true } : {}),
        });
      }
    }

    for (const e of state.calendar.entries) {
      if (e.plantId !== plant.id) continue;
      const k = CAL_ENTRY_KINDS[e.kind];
      const bits = [e.light ? `Lichtzyklus ${e.light} h` : null, e.amount != null ? `${e.amount} ml` : null, e.ph != null ? `pH ${e.ph}` : null, e.ec != null ? `EC ${e.ec}` : null, e.note].filter(Boolean);
      add(e.date, 'plan', `${plant.name}: ${e.title || (e.kind === 'light' && e.light ? `${k.label} auf ${e.light}` : k.label)}`, {
        uid: `${plant.id}-plan-${e.id}`, entryId: e.id, detail: bits.join(' · '), icon: k.icon, done: !!e.done, category: 'Eigener Eintrag',
      });
    }

    if (includeLog) {
      for (const e of plant.journal) {
        const kind = JOURNAL_KINDS[e.kind] ?? JOURNAL_KINDS.measure;
        const bits = [e.amount != null ? `${e.amount} ml` : null, e.ph != null ? `pH ${e.ph}` : null, e.ec != null ? `EC ${e.ec}` : null, e.note].filter(Boolean);
        add(e.date, 'log', `${plant.name}: ${kind.label}`, { uid: `${plant.id}-log-${e.id}`, detail: bits.join(' · '), icon: kind.icon });
      }
      for (const [ruleId, dates] of Object.entries(state.taskLog[plant.id] ?? {})) {
        if (!includeDaily && (type.tasks.find((t) => t.id === ruleId)?.every === 1)) continue;
        for (const date of dates) {
          if (date > today) continue;
          add(date, 'done', `${plant.name}: ${taskTitleOf(plant, ruleId)}`, { uid: `${plant.id}-done-${ruleId}-${date}`, icon: 'check' });
        }
      }
    }
  }
  const order = { harvest: 0, phase: 1, task: 2, plan: 3, log: 4, done: 5 };
  return events.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind] || a.title.localeCompare(b.title));
}

function calEventActions(e) {
  const btn = (action, iconName, label, extra = '') => `<button data-action="${action}" ${extra} class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="${label}" title="${label}">${icon(iconName, 'h-3.5 w-3.5')}</button>`;
  const del = (action, extra, label) => `<button data-action="${action}" ${extra} class="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="${label}" title="${label}">${icon('trash-2', 'h-3.5 w-3.5')}</button>`;
  if (e.kind === 'plan') {
    const attrs = `data-entry="${e.entryId}"`;
    return btn('cal-entry-done', e.done ? 'rotate-ccw' : 'check', e.done ? 'Als offen markieren' : 'Als erledigt markieren', attrs)
      + btn('cal-entry-edit', 'pencil', 'Bearbeiten', attrs) + del('cal-entry-delete', attrs, 'Löschen');
  }
  if (e.uid && ['task', 'phase', 'harvest'].includes(e.kind)) {
    const attrs = `data-uid="${esc(e.uid)}"`;
    return (e.kind === 'task' ? btn('cal-move', 'calendar-clock', 'Auf anderes Datum verschieben', attrs) : '') + del('cal-hide', attrs, 'Aus Kalender entfernen');
  }
  return '';
}

function calEventRow(e, { showDate = false } = {}) {
  const k = CAL_KINDS[e.kind];
  return `<li class="flex items-start gap-2.5 py-2">
    <span class="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md ${k.cls}">${icon(e.icon && e.kind !== 'phase' ? e.icon : k.icon, 'h-3.5 w-3.5')}</span>
    <div class="min-w-0 flex-1">
      <p class="text-sm font-medium ${e.done ? 'text-slate-400 line-through' : 'text-slate-800'}">${e.emoji} ${esc(e.title)}</p>
      ${e.moved ? `<p class="text-xs text-amber-700">Verschoben (ursprünglich ${fmtDate(e.origDate)})</p>` : ''}
      ${showDate ? `<p class="text-xs text-slate-500">${fmtDate(e.date, { weekday: 'short', day: '2-digit', month: '2-digit' })}</p>` : ''}
      ${e.detail ? `<p class="text-xs text-slate-500">${esc(e.detail)}</p>` : ''}
      ${e.tips?.length ? `<ul class="mt-1 space-y-0.5 text-xs text-slate-600">${e.tips.map((t) => `<li class="flex gap-1.5">${icon('lightbulb', 'mt-0.5 h-3 w-3 shrink-0 text-leaf-600')}${esc(t)}</li>`).join('')}</ul>` : ''}
    </div>
    <span class="flex shrink-0 flex-col items-end gap-1">
      <span class="rounded px-1.5 py-0.5 text-[10px] font-semibold ${k.cls}">${k.label}</span>
      <span class="flex">${calEventActions(e)}</span>
    </span>
  </li>`;
}

function renderCalendar() {
  const today = todayISO();
  state.calMonth ??= today.slice(0, 7);
  state.calSel ??= today;
  const [year, month] = state.calMonth.split('-').map(Number);
  const offset = (new Date(year, month - 1, 1).getDay() + 6) % 7; // Woche beginnt am Montag
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;

  const events = calendarEvents();
  const byDate = new Map();
  for (const e of events) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);

  const grid = Array.from({ length: cells }, (_, i) => {
    const day = i - offset + 1;
    if (day < 1 || day > daysInMonth) return '<div class="min-h-[3.25rem] bg-slate-50/60 md:min-h-[5.5rem]"></div>';
    const iso = `${state.calMonth}-${pad(day)}`;
    const list = byDate.get(iso) ?? [];
    const counts = Object.keys(CAL_KINDS).map((k) => [k, list.filter((e) => e.kind === k).length]).filter(([, n]) => n);
    const isSel = iso === state.calSel;
    return `<button data-action="cal-select" data-date="${iso}" class="min-h-[3.25rem] bg-white p-1 text-left align-top transition hover:bg-slate-50 md:min-h-[5.5rem] md:p-1.5 ${isSel ? 'ring-2 ring-inset ring-leaf-600' : ''}">
      <span class="inline-grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs font-semibold ${iso === today ? 'bg-leaf-600 text-white' : 'text-slate-700'}">${day}</span>
      <span class="mt-0.5 flex flex-wrap gap-0.5 md:hidden">${counts.map(([k]) => `<span class="h-1.5 w-1.5 rounded-full ${CAL_KINDS[k].dot}"></span>`).join('')}</span>
      <span class="mt-0.5 hidden space-y-0.5 md:block">${list.slice(0, 2).map((e) => `<span class="block truncate rounded px-1 text-[10px] leading-4 ${CAL_KINDS[e.kind].cls}">${esc(e.title)}</span>`).join('')}${list.length > 2 ? `<span class="block px-1 text-[10px] text-slate-500">+${list.length - 2} weitere</span>` : ''}</span>
    </button>`;
  }).join('');

  const selected = byDate.get(state.calSel) ?? [];
  const horizon = addDays(today, 14);
  const upcoming = events.filter((e) => e.date >= today && e.date <= horizon && ['harvest', 'phase', 'task', 'plan'].includes(e.kind) && !e.done).slice(0, 30);
  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  const exportable = events.length;
  const field = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700';
  const hiddenCount = Object.keys(state.calendar.overrides).filter((uid) => state.calPlant === 'all' || uid.startsWith(`${state.calPlant}-`)).length
    + Object.entries(state.calendar.shifts).filter(([key]) => state.calPlant === 'all' || key.startsWith(`${state.calPlant}|`)).reduce((n, [, list]) => n + list.length, 0);

  return `<div class="space-y-4">
    <div class="flex flex-wrap items-center gap-2">
      <div class="flex items-center gap-1">
        <button data-action="cal-nav" data-delta="-1" class="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50" aria-label="Voriger Monat">${icon('chevron-left')}</button>
        <h2 class="min-w-[9rem] text-center text-base font-bold capitalize text-slate-900">${monthLabel}</h2>
        <button data-action="cal-nav" data-delta="1" class="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50" aria-label="Nächster Monat">${icon('chevron-right')}</button>
        <button data-action="cal-today" class="ml-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Heute</button>
      </div>
      <select data-change="cal-plant" aria-label="Pflanze" class="${field}">
        <option value="all">Alle Pflanzen</option>
        ${state.plants.map((p) => `<option value="${p.id}" ${state.calPlant === p.id ? 'selected' : ''}>${profileOf(p).emoji} ${esc(p.name)}</option>`).join('')}
      </select>
      <button data-action="cal-entry-add" ${state.plants.length ? '' : 'disabled'} class="ml-auto flex items-center gap-2 rounded-xl border border-leaf-600 bg-white px-4 py-2 text-sm font-semibold text-leaf-700 hover:bg-leaf-50 disabled:opacity-40">${icon('plus')}Eintrag hinzufügen</button>
      <button data-action="cal-export" ${exportable ? '' : 'disabled'} class="flex items-center gap-2 rounded-xl bg-leaf-600 px-4 py-2 text-sm font-semibold text-white hover:bg-leaf-700 disabled:opacity-40">${icon('calendar-plus')}Kalender exportieren (.ics)</button>
    </div>
    <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
      <label class="flex cursor-pointer items-center gap-2"><input type="checkbox" data-change="cal-daily" ${state.calDaily ? 'checked' : ''} class="h-4 w-4 rounded border-slate-300 text-leaf-600"> Tägliche Aufgaben &amp; Kontrollen</label>
      <label class="flex cursor-pointer items-center gap-2"><input type="checkbox" data-change="cal-log" ${state.calLog ? 'checked' : ''} class="h-4 w-4 rounded border-slate-300 text-leaf-600"> Protokoll &amp; Erledigtes</label>
      <span class="flex flex-wrap gap-x-3 gap-y-1 text-xs">${Object.values(CAL_KINDS).map((k) => `<span class="inline-flex items-center gap-1"><span class="h-2 w-2 rounded-full ${k.dot}"></span>${k.label}</span>`).join('')}</span>
    </div>

    ${state.plants.length ? '' : `<p class="rounded-xl bg-sky-50 p-3 text-sm text-sky-900">Lege Pflanzen an – dann erscheinen hier Phasen, Aufgaben und der Erntetermin.</p>`}

    <div class="grid gap-6 xl:grid-cols-3">
      <div class="xl:col-span-2">
        <div class="overflow-hidden rounded-2xl border border-slate-200 bg-slate-200">
          <div class="grid grid-cols-7 gap-px">
            ${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => `<div class="bg-slate-50 py-1.5 text-center text-xs font-semibold text-slate-500">${d}</div>`).join('')}
            ${grid}
          </div>
        </div>
        ${hiddenCount ? `<p class="mt-2 text-xs text-slate-500">${hiddenCount} berechnete(r) Termin(e) ausgeblendet oder verschoben. <button data-action="cal-reset" class="font-medium text-leaf-700 hover:underline">Alle zurücksetzen</button></p>` : ''}
        <p class="mt-2 text-xs text-slate-500">Aufgaben sind hochgerechnet (Annahme: Erledigung am Fälligkeitstag). Phasen mit „(geplant)“ hängen vom Umstellungsdatum ab und verschieben sich, bis es eingetragen ist.</p>
      </div>
      <div class="space-y-4">
        <section class="rounded-2xl border border-slate-200 bg-white p-4">
          <div class="flex items-center justify-between gap-2">
            <h3 class="flex items-center gap-2 text-sm font-semibold text-slate-900">${icon('calendar-check')}${fmtDate(state.calSel, { weekday: 'long', day: '2-digit', month: 'long' })}</h3>
            <button data-action="cal-entry-add" ${state.plants.length ? '' : 'disabled'} class="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-leaf-700 hover:bg-leaf-50 disabled:opacity-40">${icon('plus', 'h-3.5 w-3.5')}Hinzufügen</button>
          </div>
          ${selected.length ? `<ul class="mt-1 divide-y divide-slate-100">${selected.map((e) => calEventRow(e)).join('')}</ul>` : '<p class="py-4 text-center text-sm text-slate-400">Keine Termine an diesem Tag.</p>'}
        </section>
        <section class="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 class="flex items-center gap-2 text-sm font-semibold text-slate-900">${icon('calendar-days')}Nächste 14 Tage</h3>
          ${upcoming.length ? `<ul class="mt-1 divide-y divide-slate-100">${upcoming.map((e) => calEventRow(e, { showDate: true })).join('')}</ul>` : '<p class="py-4 text-center text-sm text-slate-400">Nichts geplant.</p>'}
        </section>
        <section class="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-900">
          <p class="mb-1 flex items-center gap-1.5 font-semibold">${icon('info', 'h-3.5 w-3.5')}In andere Kalender übernehmen</p>
          <p><strong>Google Kalender:</strong> calendar.google.com → Einstellungen → Importieren &amp; exportieren → Datei wählen.<br>
          <strong>Apple Kalender:</strong> Datei doppelklicken oder Ablage → Importieren (iPhone: Datei in „Dateien“ öffnen).<br>
          Der Export enthält alle Termine, die oben angezeigt werden (gewählte Pflanze(n), ${state.calDaily ? 'inkl.' : 'ohne'} tägliche Aufgaben, ${state.calLog ? 'inkl.' : 'ohne'} Protokoll &amp; Erledigtes). Ein erneuter Import aktualisiert Termine, statt sie zu verdoppeln.</p>
        </section>
      </div>
    </div>
  </div>`;
}

/* ---------------- Eigene Einträge & Änderungen ---------------- */
function openCalEntryDialog({ entry = null, uid = null } = {}) {
  const form = $('#form-calentry');
  const f = form.elements;
  form.reset();
  const move = uid ? calendarEvents({ includeLog: false, includeDaily: true }).find((e) => e.uid === uid) : null;
  f.entryId.value = entry?.id ?? '';
  f.moveUid.value = uid ?? '';
  form.dataset.mode = move ? 'move' : 'entry';
  $('#dialog-calentry-title').textContent = move ? 'Termin verschieben' : entry ? 'Eintrag bearbeiten' : 'Eintrag hinzufügen';
  $('#calentry-move-title').textContent = move ? `${move.emoji} ${move.title}` : '';
  f.plantId.innerHTML = state.plants.map((p) => `<option value="${p.id}">${profileOf(p).emoji} ${esc(p.name)}</option>`).join('');
  f.kind.innerHTML = Object.entries(CAL_ENTRY_KINDS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  f.light.innerHTML = LIGHT_CYCLES.map((c) => `<option value="${c}">${c} h</option>`).join('');
  f.plantId.value = entry?.plantId ?? (state.calPlant !== 'all' ? state.calPlant : state.plants[0]?.id);
  f.date.value = move?.date ?? entry?.date ?? state.calSel ?? todayISO();
  if (entry) {
    f.kind.value = entry.kind;
    for (const key of ['title', 'note', 'amount', 'ph', 'ec', 'light']) if (entry[key] != null) f[key].value = entry[key];
  }
  updateCalEntryFields();
  $('#dialog-calentry').showModal();
}

/** Zeigt je nach Art nur die passenden Felder (Messwerte, Lichtzyklus) bzw. nur das Datum beim Verschieben. */
function updateCalEntryFields() {
  const form = $('#form-calentry');
  const move = form.dataset.mode === 'move';
  const kind = form.elements.kind.value;
  $('#calentry-fields').classList.toggle('hidden', move);
  $('#calentry-move-title').classList.toggle('hidden', !move);
  $('#calentry-values').classList.toggle('hidden', !CAL_ENTRY_KINDS[kind]?.values);
  $('#calentry-light').classList.toggle('hidden', kind !== 'light');
}

function handleCalEntrySubmit(e) {
  e.preventDefault();
  const f = e.target.elements;
  const date = f.date.value;
  if (!ISO_RE.test(date)) { alert('Bitte ein gültiges Datum wählen.'); return; }
  if (f.moveUid.value) {
    const ev = calendarEvents({ includeLog: false, includeDaily: true }).find((x) => x.uid === f.moveUid.value);
    if (ev?.kind === 'task' && ev.ruleId && ev.every) {
      // Aufgabe verschieben: Folgetermine richten sich nach dem neuen Datum aus
      delete state.calendar.overrides[f.moveUid.value];
      shiftTaskSeries(ev.plantId, ev.ruleId, ev.seriesShift ? ev.origDate : ev.dueISO, date, ev.every);
    } else {
      state.calendar.overrides[f.moveUid.value] = { date };
    }
  } else {
    const num = (key, min, max) => {
      const raw = f[key].value.trim().replace(',', '.');
      if (raw === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) && n >= min && n <= max ? n : NaN;
    };
    const kind = f.kind.value;
    const entry = {
      id: f.entryId.value || newId(), plantId: f.plantId.value, date, kind,
      title: f.title.value.trim(), note: f.note.value.trim(),
      light: kind === 'light' ? f.light.value : null,
      ...(CAL_ENTRY_KINDS[kind]?.values ? { amount: num('amount', 0, 100_000), ph: num('ph', 0, 14), ec: num('ec', 0, 10) } : {}),
    };
    if (!state.plants.some((p) => p.id === entry.plantId) || !CAL_ENTRY_KINDS[kind]) return;
    if ([entry.amount, entry.ph, entry.ec].some(Number.isNaN)) { alert('Bitte gültige Werte eingeben (pH 0–14, EC 0–10 mS/cm).'); return; }
    for (const key of ['title', 'note', 'light', 'amount', 'ph', 'ec']) if (entry[key] == null || entry[key] === '') delete entry[key];
    const old = state.calendar.entries.find((x) => x.id === entry.id);
    if (old) {
      // Bereits abgehaktes Protokoll zurücknehmen – der geänderte Eintrag ist wieder offen
      removeEntryJournal(old);
      state.calendar.entries[state.calendar.entries.indexOf(old)] = entry;
    } else {
      state.calendar.entries.push(entry);
    }
  }
  state.calSel = date;
  state.calMonth = date.slice(0, 7);
  save();
  $('#dialog-calentry').close();
  render();
}

const entryJournalId = (entry) => `cal-${entry.id}`;
function removeEntryJournal(entry) {
  const plant = state.plants.find((p) => p.id === entry.plantId);
  if (plant) plant.journal = plant.journal.filter((j) => j.id !== entryJournalId(entry));
}

/** Abhaken: Gießen/Düngen/Messung wandern ins Protokoll (und haken passende Aufgaben ab). */
function toggleCalEntryDone(id) {
  const entry = state.calendar.entries.find((x) => x.id === id);
  const plant = entry && state.plants.find((p) => p.id === entry.plantId);
  if (!plant) return;
  if (entry.done) {
    delete entry.done;
    removeEntryJournal(entry);
  } else {
    if (entry.date > todayISO()) { alert('Zukünftige Einträge lassen sich erst am Tag selbst als erledigt markieren.'); return; }
    if (entry.kind === 'measure' && entry.ph == null && entry.ec == null) { alert('Für eine Messung bitte zuerst pH oder EC eintragen (Bearbeiten).'); return; }
    if (JOURNAL_KINDS[entry.kind]) {
      const j = { id: entryJournalId(entry), date: entry.date, kind: entry.kind };
      for (const key of ['amount', 'ph', 'ec', 'note']) if (entry[key] != null) j[key] = entry[key];
      plant.journal.push(j);
      for (const ruleId of JOURNAL_KINDS[entry.kind].completes) markDone(plant.id, ruleId, entry.date);
    }
    entry.done = true;
  }
  save();
  render();
}

/** Exportiert genau die Termine, die der Kalender mit den aktuellen Filtern anzeigt (inkl. Vergangenheit, Protokoll, Erledigtes). */
function exportCalendar() {
  const events = calendarEvents();
  if (!events.length) { alert('Keine Termine zum Exportieren.'); return; }
  const ics = buildICS(events.map((e) => ({
    uid: e.uid,
    date: e.date,
    title: `${e.done || e.kind === 'done' ? '✓ ' : ''}${e.emoji} ${e.title}`,
    description: [e.detail, ...(e.tips ?? []).map((t) => `• ${t}`)].filter(Boolean).join('\n'),
    category: e.category ?? CAL_KINDS[e.kind]?.label,
  })), { name: 'GrowAssistent' });
  downloadText(ics, `growassistent-kalender-${todayISO()}.ics`, 'text/calendar');
}

/* ================================================================== */
/* Krankheiten & Schädlinge (data/diseases.json)                       */
/* ================================================================== */
const DISEASE_KINDS = {
  pilz: { label: 'Pilz', icon: 'bean', cls: 'bg-violet-100 text-violet-800' },
  schaedling: { label: 'Schädling', icon: 'bug', cls: 'bg-amber-100 text-amber-800' },
  bakterie: { label: 'Bakterien', icon: 'microscope', cls: 'bg-sky-100 text-sky-800' },
  virus: { label: 'Virus', icon: 'dna', cls: 'bg-rose-100 text-rose-800' },
  mangel: { label: 'Nährstoffe', icon: 'flask-conical', cls: 'bg-leaf-100 text-leaf-800' },
  umwelt: { label: 'Umwelt & Pflege', icon: 'thermometer-sun', cls: 'bg-slate-200 text-slate-700' },
};
const SEVERITY = {
  1: ['bg-leaf-100 text-leaf-800', 'gut beherrschbar'],
  2: ['bg-amber-100 text-amber-800', 'ernst nehmen'],
  3: ['bg-red-100 text-red-800', 'sofort handeln'],
};

async function loadFertilizers() {
  try {
    const res = await fetch('./data/fertilizers.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.fert.base = normalizeFertilizerList(Array.isArray(data) ? data : data.fertilizers);
    state.fert.error = null;
  } catch (err) {
    state.fert.error = err?.message ?? String(err);
  }
}

async function loadSubstrates() {
  try {
    const res = await fetch('./data/substrates.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.sub.base = normalizeSubstrateList(Array.isArray(data) ? data : data.substrates);
    state.sub.error = null;
  } catch (err) {
    state.sub.error = err?.message ?? String(err);
  }
}

async function loadDiseases() {
  try {
    const res = await fetch('./data/diseases.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.diseases = (Array.isArray(data) ? data : data.diseases ?? []).filter((d) => d?.id && d.name && DISEASE_KINDS[d.kind]);
    state.diseaseError = null;
  } catch (err) {
    state.diseaseError = err?.message ?? String(err);
  }
}

const myPlantTypes = () => new Set(state.plants.map((p) => p.type));

function diseaseImage(d, cls) {
  const kind = DISEASE_KINDS[d.kind];
  return `<div class="relative shrink-0 overflow-hidden bg-gradient-to-br from-slate-200 to-slate-100 ${cls}">
    <span class="absolute inset-0 grid place-items-center text-slate-400">${icon(kind.icon, 'h-10 w-10')}</span>
    ${d.image ? `<img src="${esc(d.image)}" alt="${esc(d.name)}" loading="lazy" data-fallback class="absolute inset-0 h-full w-full object-cover">` : ''}
  </div>`;
}

const diseaseCredit = (c) => (c ? `Foto: ${esc(c.author)}${c.license ? `, ${esc(c.license)}` : ''}` : '');

function filteredDiseases() {
  const q = state.diseaseQuery.trim().toLowerCase();
  const mine = myPlantTypes();
  return state.diseases
    .filter((d) => (state.diseaseKind === 'all' || d.kind === state.diseaseKind)
      && (state.diseaseType === 'all' || (state.diseaseType === 'mine' ? d.plants.some((t) => mine.has(t)) : d.plants.includes(state.diseaseType)))
      && (!q || [d.name, d.latin, d.summary, ...d.symptoms].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => (b.severity - a.severity) || a.name.localeCompare(b.name, 'de'));
}

function diseaseCard(d) {
  const kind = DISEASE_KINDS[d.kind];
  const [sevCls, sevText] = SEVERITY[d.severity] ?? SEVERITY[2];
  const mine = myPlantTypes();
  const affectedMine = state.plants.filter((p) => d.plants.includes(p.type));
  return `<article data-action="open-disease" data-id="${d.id}" class="flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:shadow-md">
    ${diseaseImage(d, 'h-36 w-full')}
    <div class="flex flex-1 flex-col p-4">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${kind.cls}">${icon(kind.icon, 'h-3 w-3')}${kind.label}</span>
        <span class="rounded px-1.5 py-0.5 text-[11px] font-semibold ${sevCls}">${sevText}</span>
        ${affectedMine.length ? `<span class="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800">betrifft ${affectedMine.length} deiner Pflanze${affectedMine.length > 1 ? 'n' : ''}</span>` : ''}
      </div>
      <h3 class="mt-2 font-semibold text-slate-900">${esc(d.name)}</h3>
      ${d.latin ? `<p class="text-xs italic text-slate-500">${esc(d.latin)}</p>` : ''}
      <p class="mt-2 line-clamp-3 text-sm text-slate-600">${esc(d.summary)}</p>
      <p class="mt-auto flex flex-wrap gap-x-1 pt-3 text-base" title="Betroffene Pflanzen">${d.plants.filter((t) => PLANT_TYPES[t]).map((t) => `<span class="${mine.has(t) ? '' : 'opacity-50'}">${PLANT_TYPES[t].emoji}</span>`).join('')}</p>
    </div>
  </article>`;
}

function diseaseGrid() {
  const list = filteredDiseases();
  return `<p class="mb-3 text-xs text-slate-500">${list.length} von ${state.diseases.length} Einträgen</p>${list.length
    ? `<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">${list.map(diseaseCard).join('')}</div>`
    : '<p class="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-400">Nichts gefunden.</p>'}`;
}

function renderDiseases() {
  const chip = (action, key, value, label, count) => {
    const active = state[key] === value;
    return `<button data-action="${action}" data-value="${value}" class="rounded-full border px-3 py-1.5 text-sm font-medium ${active ? 'border-leaf-600 bg-leaf-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}">${label}${count != null ? ` <span class="${active ? 'text-white/70' : 'text-slate-400'}">${count}</span>` : ''}</button>`;
  };
  const count = (pred) => state.diseases.filter(pred).length;
  const mine = myPlantTypes();
  return `<div class="space-y-4">
    ${state.diseaseError ? `<p class="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">${icon('triangle-alert', 'mt-0.5 h-4 w-4 shrink-0')}<span><strong>data/diseases.json</strong> konnte nicht geladen werden (${esc(state.diseaseError)}).</span></p>` : ''}
    <p class="max-w-3xl text-sm text-slate-500">Bekannte Krankheiten, Schädlinge und Mangelerscheinungen mit Erklärung, Symptomen, Bekämpfung und Vorbeugung – gefiltert nach deinen Pflanzenarten.</p>
    <label class="relative block">
      <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">${icon('search')}</span>
      <input type="search" data-input="disease-search" value="${esc(state.diseaseQuery)}" placeholder="Name oder Symptom suchen, z. B. „weißer Belag“ …"
        class="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30">
    </label>
    <div class="flex flex-wrap gap-2">
      ${chip('disease-kind', 'diseaseKind', 'all', 'Alle Arten', state.diseases.length)}
      ${Object.entries(DISEASE_KINDS).map(([k, v]) => chip('disease-kind', 'diseaseKind', k, v.label, count((d) => d.kind === k))).join('')}
    </div>
    <div class="flex flex-wrap gap-2">
      ${chip('disease-type', 'diseaseType', 'all', 'Alle Pflanzen', null)}
      ${mine.size ? chip('disease-type', 'diseaseType', 'mine', 'Meine Pflanzen', count((d) => d.plants.some((t) => mine.has(t)))) : ''}
      ${TYPE_ORDER.map((t) => chip('disease-type', 'diseaseType', t, `${PLANT_TYPES[t].emoji} ${PLANT_TYPES[t].plural}`, count((d) => d.plants.includes(t)))).join('')}
    </div>
    <div id="disease-grid">${diseaseGrid()}</div>
    <p class="text-xs text-slate-400">Hinweise sind allgemeine Orientierung und ersetzen keine Fachberatung. Pflanzenschutzmittel nur zugelassen und nach Packungsangabe einsetzen; bei essbaren Pflanzen Wartezeiten beachten. Fotos: Wikimedia Commons (freie Lizenzen, Urheber am jeweiligen Foto).</p>
  </div>`;
}

function openDisease(id) {
  const d = state.diseases.find((x) => x.id === id);
  if (!d) return;
  const kind = DISEASE_KINDS[d.kind];
  const [sevCls, sevText] = SEVERITY[d.severity] ?? SEVERITY[2];
  const list = (items, ordered = false) => `<${ordered ? 'ol' : 'ul'} class="space-y-1.5 text-sm text-slate-700 ${ordered ? 'list-decimal pl-5' : ''}">${items.map((t) => `<li class="${ordered ? '' : 'flex gap-2'}">${ordered ? '' : '<span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300"></span>'}<span>${esc(t)}</span></li>`).join('')}</${ordered ? 'ol' : 'ul'}>`;
  const section = (iconName, title, body, tone = '') => `<section class="rounded-xl ${tone || 'bg-slate-50'} p-4">
    <h3 class="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">${icon(iconName, 'h-4 w-4')}${title}</h3>${body}</section>`;
  const affected = state.plants.filter((p) => d.plants.includes(p.type));
  $('#disease-content').innerHTML = `
    <div class="relative">
      ${diseaseImage(d, 'h-56 w-full sm:h-72')}
      <button data-action="close-dialog" class="absolute right-3 top-3 rounded-full bg-white/90 p-1.5 text-slate-600 shadow hover:bg-white" aria-label="Schließen">${icon('x', 'h-5 w-5')}</button>
      ${d.imageCredit ? `<p class="absolute bottom-0 left-0 right-0 bg-black/45 px-3 py-1 text-[11px] text-white/90">${d.imageCredit.url ? `<a href="${esc(d.imageCredit.url)}" target="_blank" rel="noopener noreferrer" class="underline">${diseaseCredit(d.imageCredit)}</a>` : diseaseCredit(d.imageCredit)}</p>` : ''}
    </div>
    <div class="max-h-[58vh] space-y-4 overflow-y-auto p-6">
      <div>
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold ${kind.cls}">${icon(kind.icon, 'h-3 w-3')}${kind.label}</span>
          <span class="rounded px-1.5 py-0.5 text-xs font-semibold ${sevCls}">${sevText}</span>
        </div>
        <h2 class="mt-2 text-xl font-bold text-slate-900">${esc(d.name)}</h2>
        ${d.latin ? `<p class="text-sm italic text-slate-500">${esc(d.latin)}</p>` : ''}
        <p class="mt-3 text-sm text-slate-700">${esc(d.summary)}</p>
        <p class="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">Betrifft:
          ${d.plants.filter((t) => PLANT_TYPES[t]).map((t) => `<span class="rounded-full border border-slate-200 px-2 py-0.5">${PLANT_TYPES[t].emoji} ${PLANT_TYPES[t].name}</span>`).join('')}</p>
        ${affected.length ? `<p class="mt-2 rounded-lg bg-sky-50 p-2 text-xs text-sky-900">${icon('sprout', 'mr-1 inline h-3.5 w-3.5')}Deine Pflanzen mit Risiko: ${affected.map((p) => esc(p.name)).join(', ')}</p>` : ''}
      </div>
      ${section('eye', 'Symptome – woran erkenne ich es?', list(d.symptoms))}
      ${section('search', 'Ursachen & begünstigende Bedingungen', list(d.causes))}
      ${section('shield-check', 'Bekämpfung – was tun?', list(d.treatment, true), 'bg-leaf-50')}
      ${section('shield', 'Vorbeugung – wie verhindere ich es?', list(d.prevention), 'bg-sky-50')}
      ${d.note ? `<p class="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">${icon('lightbulb', 'mt-0.5 h-4 w-4 shrink-0')}${esc(d.note)}</p>` : ''}
    </div>`;
  $('#dialog-disease').showModal();
  lucide.createIcons();
}

/** Mögliche Krankheiten der Pflanzenart (Detail-Dialog einer Pflanze). */
function plantDiseases(plant) {
  const list = state.diseases.filter((d) => d.plants.includes(plant.type)).sort((a, b) => (b.severity - a.severity) || a.name.localeCompare(b.name, 'de'));
  if (!list.length) return '';
  return `<section>
    <h3 class="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">${icon('bug', 'h-4 w-4')}Mögliche Krankheiten &amp; Schädlinge <span class="text-xs font-normal text-slate-400">(${list.length})</span></h3>
    <div class="flex flex-wrap gap-1.5">${list.slice(0, 12).map((d) => `<button data-action="open-disease" data-id="${d.id}" class="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50">${icon(DISEASE_KINDS[d.kind].icon, 'h-3 w-3 text-slate-500')}${esc(d.name)}</button>`).join('')}
    ${list.length > 12 ? `<button data-action="nav" data-view="diseases" data-type="${plant.type}" class="rounded-full px-2.5 py-1 text-xs font-medium text-leaf-700 hover:underline">alle ${list.length} ansehen →</button>` : ''}</div>
  </section>`;
}

/* ================================================================== */
/* Backup                                                              */
/* ================================================================== */
function exportData() {
  return downloadText(JSON.stringify(snapshot(), null, 2), `growassistent-backup-${todayISO()}.json`);
}

async function importData(text) {
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || !Array.isArray(data.plants)) throw new Error('Das ist keine GrowAssistent-Sicherung (Feld "plants" fehlt).');
    const counts = `${data.plants.length} Pflanze(n), ${data.locations?.length ?? 0} Ort(e), ${data.devices?.length ?? 0} Gerät(e), ${data.automations?.length ?? 0} Automatisierung(en)`;
    if (!confirm(`Sicherung importieren?
${counts}

Die aktuellen Daten werden ersetzt.`)) return;
    state.plants = normalizePlants(data.plants);
    state.taskLog = data.taskLog ?? {};
    state.locations = normalizeLocations(data.locations);
    state.customStrains = normalizeStrainList(data.customStrains);
    state.devices = normalizeDevices(data.devices);
    state.automations = normalizeAutomations(data.automations);
    state.settings = normalizeSettings(data.settings);
    state.calendar = normalizeCalendar(data.calendar);
    refreshStrains();
    save();
    render();
    alert('Sicherung importiert.');
  } catch (err) {
    alert(`Import fehlgeschlagen: ${err.message}`);
  }
}

/* ================================================================== */
/* Event-Listener (Delegation)                                         */
/* ================================================================== */
function toggleSidebar(force) {
  const open = force ?? $('#sidebar').classList.contains('-translate-x-full');
  $('#sidebar').classList.toggle('-translate-x-full', !open);
  $('#sidebar-overlay').classList.toggle('hidden', !open);
}

const actions = {
  nav: (el) => {
    state.view = el.dataset.view;
    if (el.dataset.closeDetail !== undefined) document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    if (state.view === 'diseases' && el.dataset.type) {
      state.diseaseType = el.dataset.type;
      state.diseaseKind = 'all';
      document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    }
    toggleSidebar(false);
    render();
    if (el.dataset.goto) document.getElementById(`help-${el.dataset.goto}`)?.scrollIntoView({ block: 'start' });
    if (['dashboard', 'locations'].includes(state.view)) loadHistories().then(softRender);
    if (state.view === 'devices') {
      loadHistories().then(softRender);
      // Beim ersten Besuch ohne eingerichtetes Home Assistant automatisch im Netz suchen
      if (isDesktop && state.integrations && !state.integrations.homeassistant.url && !state.haDiscovery) runHaDiscovery();
    }
  },
  'nav-group': (el) => {
    const id = el.dataset.group;
    if (navOpen.has(id)) navOpen.delete(id); else navOpen.add(id);
    saveNavOpen();
    syncNavGroups();
  },
  'add-device': () => openDeviceDialog(),
  'add-vsensor': () => upgradeUI.guard('vsensor_ocr') && openVSensorDialog(),
  'update-install': () => runUpdateInstall(),
  'update-dismiss': () => { update = null; renderUpdateBanner(); },
  'update-check': () => runUpdateCheck(true),
  'reset-vision': () => { state.settings.vision = normalizeVision(); save(); render(); },
  'reset-ignored': () => { state.settings.ignoredIssues = []; save(); adviceCache = null; render(); },
  'help-goto': (el) => {
    const input = $('[data-input="help-search"]');
    if (input?.value) { input.value = ''; filterHelp(''); }
    document.getElementById(`help-${el.dataset.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  'edit-device': (el) => {
    const d = state.devices.find((x) => x.id === el.dataset.id);
    if (d && isVirtual(d)) openVSensorDialog(d); else openDeviceDialog(d);
  },
  'vs-load-frame': () => loadVSFrame(),
  'vs-test': () => testVSensor(),
  'vs-zoom-in': () => stepVSZoom(1.5),
  'vs-zoom-out': () => stepVSZoom(1 / 1.5),
  'vs-zoom-fit': () => applyVSZoom(1),
  'vs-zoom-roi': () => zoomVSToRoi(),
  'vsensor-run': (el) => runVSensorNow(el.dataset.id),
  'delete-device': (el) => {
    const d = state.devices.find((x) => x.id === el.dataset.id);
    if (!d || !confirm(`Gerät „${d.name}“ löschen? Die gespeicherten Messwerte werden ebenfalls entfernt.`)) return;
    state.devices = state.devices.filter((x) => x.id !== d.id);
    delete state.readings[d.id];
    delete vsRuntime[d.id];
    pruneReadings(state.devices.map((x) => x.id));
    save();
    render();
  },
  ...hubUI.actions,
  ...upgradeUI.actions,
  'device-poll': (el) => pollDevices([el.dataset.id]),
  'device-manual': (el) => { state.deviceForm = state.deviceForm === el.dataset.id ? null : el.dataset.id; render(); },
  'device-switch': (el) => switchDevice(el.dataset.id, el.dataset.on === '1'),
  'integration-test': (el) => runIntegrationTest(el.dataset.name),
  'copy-text': (el) => navigator.clipboard?.writeText(el.dataset.text).then(() => { el.textContent = 'kopiert ✓'; }),
  filter: (el) => { state.filter = el.dataset.filter; toggleSidebar(false); render(); },
  'toggle-sidebar': () => toggleSidebar(),
  'open-add': () => openPlantDialog(),
  'add-location': () => openLocationDialog(),
  'edit-location': (el) => openLocationDialog(state.locations.find((l) => l.id === el.dataset.id)),
  'delete-location': (el) => {
    const loc = state.locations.find((l) => l.id === el.dataset.id);
    if (!loc) return;
    const n = state.plants.filter((p) => p.locationId === loc.id).length;
    if (!confirm(`Ort „${loc.name}“ löschen?${n ? ` ${n} Pflanze(n) verlieren ihre Ortszuordnung.` : ''}`)) return;
    state.locations = state.locations.filter((l) => l.id !== loc.id);
    for (const p of state.plants) if (p.locationId === loc.id) delete p.locationId;
    for (const d of state.devices) if (d.locationId === loc.id) d.locationId = null;
    save();
    render();
  },
  'advice-action': (el) => {
    const { type, location, plant, hours } = el.dataset;
    if (type === 'set-light') {
      const loc = state.locations.find((l) => l.id === location);
      if (!loc?.lamp) return;
      loc.lamp.hours = Number(hours);
    } else if (type === 'set-flip') {
      const p = state.plants.find((x) => x.id === plant);
      if (!p) return;
      p.flipDate = todayISO();
    } else return;
    save();
    render();
  },
  'ignore-issue': (el) => {
    const key = `${el.dataset.location}|${el.dataset.key}`;
    if (!state.settings.ignoredIssues.includes(key)) state.settings.ignoredIssues.push(key);
    save();
    render();
  },
  'unignore-issues': (el) => {
    state.settings.ignoredIssues = state.settings.ignoredIssues.filter((k) => !k.startsWith(`${el.dataset.location}|`));
    save();
    render();
  },
  'add-automation': (el) => openAutomationDialog(null, el.dataset.location ?? ''),
  'edit-automation': (el) => openAutomationDialog(state.automations.find((a) => a.id === el.dataset.id)),
  'delete-automation': (el) => {
    const rule = state.automations.find((a) => a.id === el.dataset.id);
    if (!rule || !confirm(`Automatisierung „${rule.name}“ löschen? Der aktuelle Schaltzustand der Steckdose bleibt unverändert.`)) return;
    state.automations = state.automations.filter((a) => a.id !== rule.id);
    delete autoRuntime[rule.id];
    save();
    render();
  },
  'toggle-automation': (el) => {
    const rule = state.automations.find((a) => a.id === el.dataset.id);
    if (!rule) return;
    rule.enabled = !rule.enabled;
    delete autoRuntime[rule.id]?.lastCmd;
    save();
    render();
    runAutomations().then((changed) => { if (changed) softRender(); });
  },
  'cal-nav': (el) => {
    const [y, m] = (state.calMonth ?? todayISO().slice(0, 7)).split('-').map(Number);
    const d = new Date(y, m - 1 + Number(el.dataset.delta), 1);
    state.calMonth = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    render();
  },
  'cal-today': () => { state.calMonth = todayISO().slice(0, 7); state.calSel = todayISO(); render(); },
  'cal-select': (el) => { state.calSel = el.dataset.date; render(); },
  'cal-export': () => upgradeUI.guard('ics_export') && exportCalendar(),
  'cal-entry-add': () => openCalEntryDialog(),
  'cal-entry-edit': (el) => openCalEntryDialog({ entry: state.calendar.entries.find((x) => x.id === el.dataset.entry) }),
  'cal-entry-done': (el) => toggleCalEntryDone(el.dataset.entry),
  'cal-entry-delete': (el) => {
    const entry = state.calendar.entries.find((x) => x.id === el.dataset.entry);
    if (!entry || !confirm(`Eintrag löschen?${entry.done ? ' Der zugehörige Protokoll-Eintrag wird ebenfalls entfernt.' : ''}`)) return;
    removeEntryJournal(entry);
    state.calendar.entries = state.calendar.entries.filter((x) => x.id !== entry.id);
    save();
    render();
  },
  'cal-move': (el) => openCalEntryDialog({ uid: el.dataset.uid }),
  'cal-hide': (el) => {
    if (!confirm('Diesen berechneten Termin aus dem Kalender entfernen? Die Pflege-Regeln der Pflanze bleiben unverändert; über „Alle zurücksetzen“ ist er wiederherstellbar.')) return;
    state.calendar.overrides[el.dataset.uid] = { hidden: true };
    save();
    render();
  },
  'cal-reset': () => {
    if (!confirm('Alle ausgeblendeten und verschobenen Termine wiederherstellen?')) return;
    for (const uid of Object.keys(state.calendar.overrides)) if (state.calPlant === 'all' || uid.startsWith(`${state.calPlant}-`)) delete state.calendar.overrides[uid];
    for (const key of Object.keys(state.calendar.shifts)) if (state.calPlant === 'all' || key.startsWith(`${state.calPlant}|`)) delete state.calendar.shifts[key];
    save();
    render();
  },
  ...fertUI.actions,
  ...subUI.actions,
  ...aiUI.actions,
  ...harvestUI.actions,
  ...photoUI.actions,
  'ai-ask': (el) => {
    aiUI.openFor(el.dataset.id);
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    state.view = 'ai';
    render();
  },
  'fert-log': (el) => {
    const plant = state.plants.find((p) => p.id === el.dataset.id);
    if (!plant) return;
    const status = getStatus(plant);
    const entry = fertUI.logFeeding(plant, status, status.phase ? waterPlan(plant, status.phase) : null);
    if (!entry) return;
    plant.journal.push(entry);
    for (const ruleId of JOURNAL_KINDS.feed.completes) markDone(plant.id, ruleId, entry.date);
    save();
    state.detailTab = 'journal';
    render();
  },
  'add-strain': () => upgradeUI.guard('strains_custom') && openStrainDialog(),
  'edit-strain': (el) => upgradeUI.guard('strains_custom') && openStrainDialog(getStrainOption(el.dataset.id)),
  'strain-help': () => openStrainHelp(),
  'strain-help-copy': (el) => navigator.clipboard?.writeText(JSON.stringify({ strains: [STRAIN_EXAMPLE] }, null, 2)).then(() => { el.textContent = 'Kopiert ✓'; }),
  'strain-help-download': () => downloadText(JSON.stringify({ version: 1, strains: [STRAIN_EXAMPLE, STRAIN_EXAMPLE_MIN, STRAIN_EXAMPLE_VEG] }, null, 2), 'growassistent-sorten-vorlage.json'),
  'strain-image-clear': () => {
    strainFormImage = { src: null };
    const f = $('#form-strain').elements;
    f.imageUrl.value = '';
    f.imageFile.value = '';
    updateStrainImagePreview();
  },
  'plant-strain': (el) => {
    const strain = getStrainOption(el.dataset.id);
    if (!strain) return;
    const n = state.plants.filter((p) => p.strainId === strain.id).length + 1;
    openPlantDialog(null, { type: strain.plant ?? 'cannabis', strainId: strain.id, name: `${strain.name} #${n}` });
  },
  'open-disease': (el) => openDisease(el.dataset.id),
  'disease-kind': (el) => { state.diseaseKind = el.dataset.value; render(); },
  'disease-type': (el) => { state.diseaseType = el.dataset.value; render(); },
  'strain-filter': (el) => { state.strainFilter = el.dataset.filter; state.strainPage = 1; render(); },
  'strain-page': (el) => { state.strainPage = Number(el.dataset.page) || 1; $('#strain-grid').innerHTML = strainGrid(); lucide.createIcons(); $('#strain-grid').scrollIntoView({ block: 'start', behavior: 'smooth' }); },
  'strain-plant': (el) => {
    state.strainPlant = el.dataset.plant;
    state.strainPage = 1;
    if (CANNABIS_FILTERS.has(state.strainFilter) && !['all', 'cannabis'].includes(state.strainPlant)) state.strainFilter = 'all';
    render();
  },
  'export-strains': () => exportStrains(),
  'delete-strain': (el) => {
    const base = state.baseStrains.some((b) => b.id === el.dataset.id);
    if (!confirm(base
      ? 'Änderungen an dieser Sorte verwerfen und die mitgelieferten Werte wiederherstellen?'
      : 'Eigene Sorte entfernen? Pflanzen behalten den Verweis, nutzen aber wieder die Standardwerte.')) return;
    state.customStrains = state.customStrains.filter((s) => s.id !== el.dataset.id);
    save();
    refreshStrains();
    render();
  },
  'close-dialog': (el) => el.closest('dialog').close(),
  'open-detail': (el) => { state.detailId = el.dataset.id; state.detailTab = el.dataset.tab ?? 'timeline'; harvestUI.actions['harvest-cancel']?.(); renderDetail(); $('#dialog-detail').showModal(); lucide.createIcons(); },
  'detail-tab': (el) => { photoUI.leave(); state.detailTab = el.dataset.tab; renderDetail(); lucide.createIcons(); },
  'edit-plant': (el) => openPlantDialog(state.plants.find((p) => p.id === el.dataset.id)),
  // Vorlage: neue Pflanze mit Art, Sorte, Ort, Topf und Erde der gewählten – ohne Protokoll, Ernte und Kosten
  'duplicate-plant': (el) => {
    const p = state.plants.find((x) => x.id === el.dataset.id);
    if (!p) return;
    $('#dialog-detail').close();
    openPlantDialog(null, { type: p.type, name: `${p.name} (Kopie)`, strainId: p.strainId });
    const f = $('#form-add').elements;
    f.potLiters.value = p.potLiters ?? '';
    f.substrate.value = p.substrate ?? DEFAULT_SUBSTRATE;
    f.substrateId.value = p.substrateId ?? '';
    f.potType.value = p.potType ?? 'plastic';
    f.locationId.value = p.locationId ?? '';
    const v = p.variant && document.querySelector(`#form-add input[name="variant"][value="${p.variant}"]`);
    if (v) v.checked = true;
  },
  'delete-entry': (el) => {
    const plant = state.plants.find((p) => p.id === el.dataset.id);
    if (!plant || !confirm('Protokoll-Eintrag löschen?')) return;
    plant.journal = plant.journal.filter((e) => e.id !== el.dataset.entry);
    save();
    render();
  },
  'toggle-task': (el) => toggleTask(el.dataset.key),
  'rain-task': (el) => { const [pid, rid] = el.dataset.key.split('|'); markDone(pid, rid, todayISO()); save(); render(); },
  'trigger-today': (el) => setTrigger(el.dataset.id, el.dataset.field, todayISO()),
  'delete-plant': (el) => {
    const plant = state.plants.find((p) => p.id === el.dataset.id);
    if (!plant || !confirm(`„${plant.name}“ wirklich löschen?`)) return;
    state.plants = state.plants.filter((p) => p.id !== plant.id);
    delete state.taskLog[plant.id];
    photoClear(plant.id).catch(() => {});
    state.calendar.entries = state.calendar.entries.filter((x) => x.plantId !== plant.id);
    for (const uid of Object.keys(state.calendar.overrides)) if (uid.startsWith(`${plant.id}-`)) delete state.calendar.overrides[uid];
    save();
    $('#dialog-detail').close();
    render();
  },
  export: () => exportData(),
  'export-pack': () => exportPack(),
  'import-pack': (el) => pickTextFile(el.closest('div').querySelector('input[type=file]')).then((text) => text && importPack(text)),
  'import-backup': (el) => pickTextFile(document.querySelector('input[data-change="import"]')).then((text) => text && importData(text)),
  'import-strains': () => upgradeUI.guard('strains_custom') && pickTextFile(document.querySelector('input[data-change="import-strains"]')).then((text) => text && importStrains(text)),
};
Object.assign(actions, HA_IMPORT_ACTIONS, tuyaUI.actions, tuyaShareUI.actions);

function setTrigger(id, field, value) {
  const plant = state.plants.find((p) => p.id === id);
  if (!plant) return;
  if (value) plant[field] = value; else delete plant[field];
  save();
  render();
}

// In der Tauri-App bewirkt ein Link mit target="_blank" nichts: externe Adressen im Standardbrowser öffnen
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!isDesktop || !a || !/^https?:\/\//i.test(a.href) || new URL(a.href).origin === location.origin) return;
  e.preventDefault();
  openExternal(a.href).catch((err) => alert(`Link konnte nicht geöffnet werden: ${err?.message ?? err}`));
});

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  actions[el.dataset.action]?.(el, e);
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.change?.startsWith('ha-') && handleHaImportChange(el)) return;
  if (el.dataset.change?.startsWith('tuya-') && tuyaUI.handleChange(el)) return;
  if (el.dataset.change?.startsWith('hub-') && hubUI.change(el)) return;
  if (el.dataset.change?.startsWith('license-') && upgradeUI.change(el)) return;
  if (el.dataset.change?.startsWith('fert-') && fertUI.change(el)) return;
  if (el.dataset.change?.startsWith('sub-') && subUI.change(el)) return;
  if (el.dataset.change?.startsWith('ai-') && aiUI.change(el)) return;
  if (el.dataset.change?.startsWith('harvest-') && harvestUI.change(el)) return;
  if (el.dataset.change?.startsWith('photo-') && photoUI.change(el)) return;
  if (el.dataset.change === 'climate-range') { state.climate.days = Number(el.value); loadClimate(state.plants.find((p) => p.id === state.detailId)); return; }
  if (el.dataset.change === 'import-pack' && el.files[0]) { el.files[0].text().then(importPack); el.value = ''; return; }
  if (el.dataset.change === 'plant-substrate') { const it = subUI.find(el.value); if (it) el.form.elements.substrate.value = it.medium; return; }
  if (el.dataset.change === 'set-trigger') setTrigger(el.dataset.id, el.dataset.field, el.value);
  if (el.dataset.change === 'import' && el.files[0]) { el.files[0].text().then(importData); el.value = ''; }
  if (el.dataset.change === 'strain-sort') { state.strainSort = el.value; state.strainPage = 1; render(); }
  if (el.dataset.change === 'auto-update') { try { localStorage.setItem(UPDATE_PREF, el.checked ? '1' : '0'); } catch { /* ohne Speicher gilt der Standard */ } }
  if (el.dataset.change === 'cal-plant') { state.calPlant = el.value; render(); }
  if (el.dataset.change === 'cal-daily') { state.calDaily = el.checked; render(); }
  if (el.dataset.change === 'cal-log') { state.calLog = el.checked; render(); }
  if (el.dataset.change === 'import-strains' && el.files[0]) { el.files[0].text().then(importStrains); el.value = ''; }
  const formId = el.closest('form')?.getAttribute('id');
  if (formId === 'form-add' && ['type', 'variant', 'strainId'].includes(el.name)) updatePlantFormFields(undefined, el.name === 'type');
  if (formId === 'form-calentry' && el.name === 'kind') updateCalEntryFields();
  if (formId === 'form-device' && ['kind', 'driver'].includes(el.name)) updateDeviceFormFields();
  if (formId === 'form-automation' && ['autoType', 'locationId', 'a-metric', 'a-act', 'a-win'].includes(el.name)) {
    updateAutomationFields(state.automations.find((a) => a.id === el.form.elements.automationId.value) ?? null);
  }
  if (formId === 'form-strain') {
    if (el.name === 'type' || el.name === 'plant') { syncStrainFormType(); updateStrainImagePreview(); }
    if (el.name === 'imageUrl') { strainFormImage = { src: el.value.trim() || null }; updateStrainImagePreview(); }
    if (el.name === 'imageFile' && el.files[0]) {
      imageFileToDataUrl(el.files[0]).then((src) => {
        strainFormImage = { src };
        el.form.elements.imageUrl.value = '';
        updateStrainImagePreview();
      }).catch((err) => alert(err.message));
    }
  }
  if (formId === 'form-location' && ['kind', 'hasLamp'].includes(el.name)) {
    updateLocationFormFields(el.name === 'kind' && !el.form.elements.locationId.value);
  }
});

// Sortensuche: nur das Raster neu zeichnen, damit das Eingabefeld den Fokus behält
document.addEventListener('input', (e) => {
  if (e.target.dataset.input === 'light-calc') { state.lightCalc[e.target.name] = e.target.value; state.lightCalcOpen = true; $('#light-result').innerHTML = lightCalcResult(); return; }
  if (fertUI.input(e.target) || subUI.input(e.target) || aiUI.input(e.target) || photoUI.input(e.target)) return;
  if (e.target.dataset.input === 'disease-search') {
    state.diseaseQuery = e.target.value;
    $('#disease-grid').innerHTML = diseaseGrid();
    lucide.createIcons();
    return;
  }
  if (e.target.dataset.input !== 'strain-search') return;
  state.strainQuery = e.target.value;
  state.strainPage = 1;
  $('#strain-grid').innerHTML = strainGrid();
  lucide.createIcons();
});

document.addEventListener('input', (e) => {
  if (e.target.dataset?.input === 'help-search') filterHelp(e.target.value);
  if (e.target.name === 'sharpen' && $('#sharpen-out')) $('#sharpen-out').textContent = Number(e.target.value).toLocaleString('de-DE');
});
document.addEventListener('keydown', (e) => { aiUI.keydown(e); });
$('#dialog-detail').addEventListener('close', () => { photoUI.reset(); harvestUI.actions['harvest-cancel'](); });
$('#form-add').addEventListener('submit', handlePlantSubmit);
$('#form-location').addEventListener('submit', handleLocationSubmit);
$('#form-device').addEventListener('submit', handleDeviceSubmit);
$('#form-vsensor').addEventListener('submit', handleVSensorSubmit);
$('#form-strain').addEventListener('submit', handleStrainSubmit);
$('#form-fert').addEventListener('submit', (e) => { e.preventDefault(); fertUI.submitDialog(e.target); });
$('#form-sub').addEventListener('submit', (e) => { e.preventDefault(); subUI.submitDialog(e.target); });
$('#form-automation').addEventListener('submit', handleAutomationSubmit);
$('#form-calentry').addEventListener('submit', handleCalEntrySubmit);
document.addEventListener('submit', (e) => {
  const kind = e.target.dataset.form;
  if (!kind) return;
  e.preventDefault();
  if (hubUI.submit(kind, e.target)) return;
  if (upgradeUI.submit(kind, e.target)) return;
  if (aiUI.submit(kind, e.target)) return;
  if (harvestUI.submit(kind, e.target)) return;
  if (kind === 'photo-add' || kind === 'photo-auto') { photoUI.submit(kind, e.target); return; }
  if (kind === 'fert-stock') { fertUI.saveStock(e.target); return; }
  if (kind === 'sub-stock') { subUI.saveStock(e.target); return; }
  if (kind === 'fert-water') { fertUI.saveWater(e.target); return; }
  if (kind === 'journal') addJournalEntry(e.target.dataset.id, new FormData(e.target));
  if (kind === 'device-reading') addManualReading(e.target.dataset.id, e.target);
  if (kind === 'integration') handleIntegrationSubmit(e.target);
  if (kind === 'settings-vision') saveVisionSettings(e.target);
});
// Aufgeschobenes Neuzeichnen nachholen, sobald Dialog/Eingabe frei ist
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('close', () => { if (renderPending) setTimeout(softRender, 0); }));
document.addEventListener('focusout', () => { if (renderPending) setTimeout(softRender, 300); });
$('#dialog-detail').addEventListener('close', () => { state.detailId = null; });
// Klick auf den Backdrop schließt Dialoge
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

// Datumswechsel um Mitternacht / beim Zurückkehren zur Seite berücksichtigen
let renderedDay = todayISO();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && todayISO() !== renderedDay) { renderedDay = todayISO(); render(); }
});

// Bild nicht ladbar → entfernen, darunter bleibt das generierte Motiv sichtbar
document.addEventListener('error', (e) => {
  if (!(e.target instanceof HTMLImageElement)) return;
  if (e.target.hasAttribute('data-fallback')) e.target.remove();
  if (e.target.hasAttribute('data-fallback-cam')) {
    const note = document.createElement('div');
    note.className = `${e.target.className} grid place-items-center text-xs text-slate-300`;
    note.textContent = 'Kamerabild nicht erreichbar';
    e.target.replaceWith(note);
  }
}, true);

/* ================================================================== */
/* Info & Lizenzen                                                     */
/* ================================================================== */
let appInfoCache = null;

function renderAbout() {
  if (!appInfoCache) appInfo().then((info) => { appInfoCache = info; if (state.view === 'about') render(); }).catch(() => {});
  const info = appInfoCache ?? { platform: isDesktop ? 'Desktop-App' : 'Browser', storage: '…' };
  const photos = [
    ...allStrains().filter((s) => s.image && s.imageCredit).map((s) => ({ what: s.name, ...s.imageCredit })),
    ...Object.values(FALLBACK_IMAGES).map((f) => ({ what: `Symbolbild: ${f.label}`, ...f.credit })),
  ];
  const libs = [
    ['Tailwind CSS (Play-CDN, lokal)', 'MIT', 'https://tailwindcss.com'],
    ['Lucide Icons', 'ISC', 'https://lucide.dev'],
    ['Inter (Schrift)', 'SIL Open Font License 1.1', 'https://rsms.me/inter/'],
    ['qrcode-generator (QR-Codes zum Koppeln)', 'MIT', 'https://github.com/kazuhikoarase/qrcode-generator'],
    ...(isDesktop ? [['Tauri 2', 'MIT / Apache-2.0', 'https://tauri.app'], ['SQLite (über rusqlite)', 'Public Domain / MIT', 'https://sqlite.org']] : []),
  ];
  const card = (title, body) => `<section class="rounded-2xl border border-slate-200 bg-white p-5"><h2 class="font-semibold text-slate-900">${title}</h2><div class="mt-3 text-sm text-slate-600">${body}</div></section>`;
  return `<div class="grid gap-6 xl:grid-cols-2">
    ${card('GrowAssistent', `<dl class="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5">
      <dt class="text-slate-500">Version</dt><dd>${esc(info.platform)}</dd>
      <dt class="text-slate-500">Speicher</dt><dd class="break-all">${esc(info.storage)}</dd>
      <dt class="text-slate-500">Inhalte</dt><dd>${TYPE_ORDER.length} Pflanzenarten · ${allStrains().length} Sorten</dd>
    </dl>
    <p class="mt-3 text-xs text-slate-500">Alle Anbau-, Licht- und Sortenwerte sind Richtwerte (überwiegend Herstellerangaben) und ersetzen keine Fachberatung. Beim Cannabis-Anbau die geltende Rechtslage beachten (DE: KCanG).</p>`)}
    ${card('Credits (Entwickler)', `<p class="font-medium text-slate-900">David Duckwitz</p>
      <p class="mt-1"><a href="https://www.davidduckwitz.de" target="_blank" rel="noopener noreferrer" class="underline hover:text-slate-900">www.davidduckwitz.de</a></p>
      <p class="mt-1"><a href="mailto:davidduckwitz@gmail.com" class="underline hover:text-slate-900">davidduckwitz@gmail.com</a> · <a href="mailto:info@davidduckwitz.de" class="underline hover:text-slate-900">info@davidduckwitz.de</a></p>
      <ul class="mt-3 space-y-1">${[
        ['Instagram', '@davidduckwitzx', 'https://www.instagram.com/davidduckwitzx'],
        ['X', '@davidduckwitz', 'https://x.com/davidduckwitz'],
        ['YouTube', '@davidduckwitz', 'https://www.youtube.com/@davidduckwitz'],
        ['Facebook', 'davidduckwitz', 'https://www.facebook.com/davidduckwitz'],
      ].map(([net, handle, url]) => `<li class="flex justify-between gap-3"><span class="text-slate-500">${net}</span><a href="${url}" target="_blank" rel="noopener noreferrer" class="underline hover:text-slate-900">${handle}</a></li>`).join('')}</ul>`)}
    ${card('Software & Lizenzen',`<ul class="space-y-1.5">${libs.map(([name, lic, url]) => `<li class="flex justify-between gap-3"><a href="${url}" target="_blank" rel="noopener noreferrer" class="underline hover:text-slate-900">${name}</a><span class="text-slate-500">${lic}</span></li>`).join('')}</ul>`)}
    <div class="xl:col-span-2">${card(`Bildnachweise (${photos.length})`, `<p class="mb-3 text-xs text-slate-500">Alle Fotos stammen von Wikimedia Commons und stehen unter freien Lizenzen. Bearbeitung: teilweise auf 960 px Breite verkleinert, sonst unverändert.</p>
      <ul class="divide-y divide-slate-100">${photos.map((p) => `<li class="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
        <span class="font-medium text-slate-800">${esc(p.what)}</span>
        <span class="text-xs">${esc(p.author)} · ${esc(p.license)}${p.url ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" class="underline">Quelle</a>` : ''}</span>
      </li>`).join('')}</ul>`)}</div>
  </div>`;
}

/* ================================================================== */
/* Impressum                                                           */
/* ================================================================== */
function renderImprint() {
  const link = 'underline hover:text-slate-900';
  return `<section class="max-w-xl rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
    <h2 class="font-semibold text-slate-900">Angaben gemäß § 5 DDG</h2>
    <address class="mt-3 not-italic leading-relaxed">David Duckwitz<br>Trätzhofstr. 15<br>36041 Fulda<br>Deutschland</address>
    <h3 class="mt-5 font-semibold text-slate-900">Kontakt</h3>
    <dl class="mt-2 grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5">
      <dt class="text-slate-500">E-Mail</dt><dd><a href="mailto:davidduckwitz@googlemail.com" class="${link} break-all">davidduckwitz@googlemail.com</a></dd>
      <dt class="text-slate-500">YouTube</dt><dd><a href="https://www.youtube.com/@growingduck" target="_blank" rel="noopener noreferrer" class="${link}">@growingduck</a></dd>
    </dl>
    <h3 class="mt-5 font-semibold text-slate-900">Verantwortlich für den Inhalt</h3>
    <p class="mt-2">David Duckwitz (Anschrift wie oben)</p>
  </section>`;
}

/* ================================================================== */
/* Einstellungen                                                       */
/* ================================================================== */
const vision = () => normalizeVision(state.settings.vision);

function renderSettings() {
  const v = vision();
  const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30';
  const btn = 'rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50';
  const card = (iconName, title, intro, body) => `<section class="rounded-2xl border border-slate-200 bg-white p-5">
    <div class="flex items-start gap-3">
      <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">${icon(iconName, 'h-5 w-5')}</span>
      <div><h2 class="font-semibold text-slate-900">${title}</h2><p class="text-sm text-slate-500">${intro}</p></div>
    </div>
    <div class="mt-4">${body}</div>
  </section>`;
  const heights = [96, 120, 160, 240, 320, 480];
  if (!heights.includes(v.targetH)) heights.push(v.targetH);

  const integ = isDesktop && state.integrations && !upgradeUI.can('devices') ? upgradeUI.lockedCard('devices') : isDesktop && state.integrations ? card('refresh-cw', 'Geräte-Abfrage', 'Wie oft Live-Geräte (Tuya, Home Assistant) abgefragt werden.', `
    <form data-form="integration" data-name="general" class="flex flex-wrap items-end gap-3">
      <label class="block text-xs font-medium text-slate-600">Abfrage alle (Minuten)
        <input name="pollMinutes" type="number" min="1" max="120" value="${state.integrations.general.pollMinutes}" class="${field} w-32"></label>
      <button class="rounded-lg bg-leaf-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-leaf-700">Speichern</button>
      <span class="text-xs ${state.integrationStatus.general?.ok === false ? 'text-red-700' : 'text-slate-500'}">${esc(state.integrationStatus.general?.text ?? '')}</span>
    </form>`) : '';

  const ignored = state.settings.ignoredIssues.length;
  return `<div class="mx-auto max-w-3xl space-y-5">
    <p class="text-sm text-slate-500">Hier stellst du Verhalten der App ein. Änderungen gelten sofort und werden mit deinen Daten gespeichert (und im Backup gesichert).</p>

    ${!upgradeUI.can('vsensor_ocr') ? upgradeUI.lockedCard('vsensor_ocr') : card('scan-text', 'Bildanalyse für virtuelle Sensoren', 'Wie das Kamerabild aufbereitet wird, bevor die Ziffern gelesen werden. Gilt für alle virtuellen Sensoren.', `
      <form data-form="settings-vision" class="space-y-4">
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block text-xs font-medium text-slate-600">Auflösung des Ausschnitts
            <select name="targetH" class="${field}">${heights.sort((a, b) => a - b).map((h) => `<option value="${h}" ${h === v.targetH ? 'selected' : ''}>${h} Pixel Höhe${h === VISION_DEFAULTS.targetH ? ' (Standard)' : ''}</option>`).join('')}</select>
            <span class="mt-1 block font-normal text-slate-500">Der markierte Bereich wird vor dem Lesen auf diese Höhe hochgerechnet. Höher = glattere Kanten bei kleinen Anzeigen, aber etwas mehr Rechenzeit.</span></label>
          <label class="block text-xs font-medium text-slate-600">Bilder mitteln
            <input name="frames" type="number" min="1" max="10" value="${v.frames}" class="${field}">
            <span class="mt-1 block font-normal text-slate-500">Je Auslesung werden so viele Bilder geholt und zu einem gemittelt. Senkt Bildrauschen (v. a. im Infrarot-Nachtmodus) deutlich. 1 = aus.</span></label>
          <label class="block text-xs font-medium text-slate-600">Abstand zwischen den Bildern (ms)
            <input name="frameGapMs" type="number" min="0" max="3000" step="50" value="${v.frameGapMs}" class="${field}">
            <span class="mt-1 block font-normal text-slate-500">Wartezeit zwischen zwei Bildern. Kameras liefern oft nur alle paar hundert Millisekunden ein neues Bild.</span></label>
          <label class="block text-xs font-medium text-slate-600">Schärfen: <output id="sharpen-out" class="font-semibold text-slate-800">${v.sharpen.toLocaleString('de-DE')}</output>
            <input name="sharpen" type="range" min="0" max="2" step="0.1" value="${v.sharpen}" class="mt-2 w-full">
            <span class="mt-1 block font-normal text-slate-500">Hebt Kanten der Ziffern hervor. 0 = aus; zu viel verstärkt Rauschen.</span></label>
        </div>
        <p class="rounded-lg bg-slate-50 p-3 text-xs text-slate-600"><strong>Wichtiger als alle Einstellungen hier ist die Auflösung der Kamera selbst.</strong> Nimm als Bild-URL nach Möglichkeit den Hauptstream (HD) statt des Substreams, z. B. in go2rtc einen eigenen Eintrag mit dem HD-Stream. Kleine Anzeigen in einem 640×360-Bild lassen sich nicht zuverlässig lesen.</p>
        <div class="flex flex-wrap gap-2">
          <button class="rounded-lg bg-leaf-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-leaf-700">Speichern</button>
          <button type="button" data-action="reset-vision" class="${btn}">Standard wiederherstellen</button>
        </div>
      </form>`)}

    ${upgradeUI.can('ai_assistant') ? aiUI.settingsCard(card) : upgradeUI.lockedCard('ai_assistant')}

    ${integ}

    ${hubUI.cards({ hub: upgradeUI.can('hub_mobile') ? null : upgradeUI.lockedCard('hub_mobile'), alerts: upgradeUI.can('alerts_ntfy') ? null : upgradeUI.lockedCard('alerts_ntfy') })}

    ${card('triangle-alert', 'Ausgeblendete Hinweise', 'Warnungen, die du unter „Orte &amp; Licht“ mit „Ignorieren“ ausgeblendet hast.', `
      <p class="text-sm text-slate-600">${ignored ? `${ignored} Warnungsart${ignored > 1 ? 'en' : ''} ausgeblendet.` : 'Es sind keine Hinweise ausgeblendet.'}</p>
      ${ignored ? `<button data-action="reset-ignored" class="${btn} mt-3">Alle wieder anzeigen</button>` : ''}`)}

    ${card('package', 'Katalog-Paket teilen', 'Deine eigenen Dünger, Erden und Sorten als eine Datei – zum Weitergeben an andere Nutzer oder für einen zweiten Rechner.', `
      <div class="flex flex-wrap gap-2">
        <button data-action="export-pack" class="${btn}">${icon('download', 'mr-1 inline h-4 w-4')}Paket exportieren</button>
        <button data-action="import-pack" class="${btn}">${icon('upload', 'mr-1 inline h-4 w-4')}Paket importieren</button>
        <input type="file" accept="application/json,.json" data-change="import-pack" class="hidden">
      </div>
      <p class="mt-2 text-xs text-slate-500">Das Paket enthält nur eigene Einträge (keine Zugangsdaten, Fotos oder Pflanzendaten). Beim Import ersetzen Einträge mit gleicher ID die vorhandenen.</p>`)}

    ${card('database-backup', 'Daten sichern', 'Pflanzen, Orte, Geräte, Automatisierungen, eigene Sorten und diese Einstellungen als Datei.', `
      <div class="flex flex-wrap gap-2">
        <button data-action="export" class="${btn}">${icon('download', 'mr-1 inline h-4 w-4')}Backup exportieren</button>
        <button data-action="import-backup" class="${btn}">${icon('upload', 'mr-1 inline h-4 w-4')}Backup importieren</button>
      </div>`)}

    ${isDesktop ? card('download', 'App-Updates', 'Die App prüft beim Start und danach alle paar Stunden, ob eine neuere Version vorliegt.', `
      <label class="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" data-change="auto-update" ${autoUpdateOn() ? 'checked' : ''}> Automatisch nach Updates suchen</label>
      <p class="mt-2 text-xs text-slate-500">Installiert wird nur auf Klick auf „Jetzt aktualisieren“. Vorher sichert die App deine Datenbank im Ordner <em>backups</em> neben der Datenbank.</p>
      <button data-action="update-check" class="${btn} mt-3">Jetzt nach Updates suchen</button>`) : ''}

    ${isDesktop ? card('monitor', 'Windows-Verhalten', 'Start mit Windows und Minimieren in den Infobereich.', `
      <p class="text-sm text-slate-600">Diese beiden Optionen findest du in der Menüleiste unter <strong>Einstellungen</strong> sowie im Rechtsklick-Menü des Infobereich-Symbols: <em>Mit Windows starten</em> und <em>Schließen minimiert in den Infobereich</em>.</p>`) : ''}
  </div>`;
}

function saveVisionSettings(form) {
  const fd = Object.fromEntries(new FormData(form));
  state.settings.vision = normalizeVision(fd);
  save();
  render();
}

/* ================================================================== */
/* Hilfe & Anleitung                                                   */
/* ================================================================== */
function renderHelp() {
  const chips = HELP_SECTIONS.map((s) => `<button data-action="help-goto" data-id="${s.id}" class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-leaf-500 hover:text-leaf-700">${icon(s.icon, 'h-3.5 w-3.5')}${esc(s.title)}</button>`).join('');
  return `<div class="mx-auto max-w-4xl space-y-5">
    <div class="rounded-2xl border border-leaf-200 bg-leaf-50 p-5">
      <h2 class="text-lg font-bold text-leaf-900">Willkommen beim GrowAssistent</h2>
      <p class="mt-1 text-sm text-leaf-900/80">Hier steht, wie du die App einrichtest und bedienst. Neu? Beginne mit <strong>„Wie fange ich an?“</strong>: Ort anlegen → Geräte anlegen und an den Ort binden → Pflanze anlegen und an den Ort binden → Aufgaben, Hinweise und Automatisierung.</p>
    </div>
    <label class="relative block">
      <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">${icon('search')}</span>
      <input type="search" data-input="help-search" placeholder="In der Hilfe suchen, z. B. „Hysterese“, „Backup“, „Kamera“ …" class="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-500/30">
    </label>
    <div class="flex flex-wrap gap-2">${chips}</div>
    <p id="help-empty" class="hidden rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Nichts gefunden – versuche einen anderen Begriff.</p>
    <div id="help-sections" class="space-y-5">
      ${HELP_SECTIONS.map((s) => `<section id="help-${s.id}" data-help-section class="help scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-6">
        <div class="flex items-start gap-3">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-leaf-100 text-leaf-700">${icon(s.icon, 'h-5 w-5')}</span>
          <div><h2 class="text-lg font-bold text-slate-900">${esc(s.title)}</h2><p class="text-sm text-slate-500">${esc(s.summary)}</p></div>
        </div>
        <div class="mt-2">${s.html}</div>
      </section>`).join('')}
    </div>
  </div>`;
}

/** Hilfe durchsuchen: nicht passende Abschnitte ausblenden. */
function filterHelp(query) {
  const q = query.trim().toLowerCase();
  let shown = 0;
  document.querySelectorAll('[data-help-section]').forEach((el) => {
    const hit = !q || el.textContent.toLowerCase().includes(q);
    el.classList.toggle('hidden', !hit);
    if (hit) shown++;
  });
  $('#help-empty')?.classList.toggle('hidden', shown > 0);
}

/* ================================================================== */
/* App-Updates (Desktop)                                               */
/* ================================================================== */
const UPDATE_PREF = 'growassistent.autoUpdateCheck';
const UPDATE_INTERVAL = 6 * 60 * 60 * 1000;
const autoUpdateOn = () => { try { return localStorage.getItem(UPDATE_PREF) !== '0'; } catch { return true; } };
let update = null; // { version, notes, phase: 'ready' | 'installing' | 'error', percent, error }

function renderUpdateBanner() {
  const el = $('#update-banner');
  el.classList.toggle('hidden', !update);
  if (!update) { el.innerHTML = ''; return; }
  const busy = update.phase === 'installing';
  const status = update.phase === 'error'
    ? `<span class="text-red-700">Update fehlgeschlagen: ${esc(update.error)}</span>`
    : busy
      ? `Wird heruntergeladen${update.percent != null ? ` (${update.percent} %)` : ''} … die App startet danach neu.`
      : `Neue Version <strong>${esc(update.version)}</strong> verfügbar.`;
  el.className = 'flex flex-wrap items-center gap-3 border-b border-leaf-200 bg-leaf-50 px-4 py-2 text-sm text-leaf-900 md:px-8';
  el.innerHTML = `${icon('download', 'h-4 w-4 shrink-0')}<span class="min-w-0">${status}</span>
    <span class="ml-auto flex gap-2">
      ${busy ? '' : `<button data-action="update-install" class="rounded-lg bg-leaf-600 px-3 py-1 font-semibold text-white hover:bg-leaf-700">${update.phase === 'error' ? 'Erneut versuchen' : 'Jetzt aktualisieren'}</button>
      <button data-action="update-dismiss" class="rounded-lg px-3 py-1 text-leaf-900/70 hover:bg-leaf-100">Später</button>`}
    </span>`;
  lucide.createIcons();
}

/** Sucht ein Update. `manual`: Ergebnis auch melden, wenn die App aktuell ist oder der Server fehlt. */
async function runUpdateCheck(manual = false) {
  if (!isDesktop || update?.phase === 'installing') return;
  try {
    const found = await checkUpdate();
    if (found) { update = { ...found, phase: 'ready' }; renderUpdateBanner(); }
    else if (manual) alert('GrowAssistent ist auf dem neuesten Stand.');
  } catch (err) {
    console.warn('Update-Suche:', err);
    if (manual) alert(`Die Update-Suche ist fehlgeschlagen:
${err?.message ?? err}`);
  }
}

async function runUpdateInstall() {
  if (!update || update.phase === 'installing') return;
  update = { ...update, phase: 'installing', percent: null };
  renderUpdateBanner();
  try {
    await flush(); // offene Änderungen sichern, bevor der Installer die App beendet
    await installUpdate();
  } catch (err) {
    update = { ...update, phase: 'error', error: err?.message ?? String(err) };
    renderUpdateBanner();
  }
}

function startUpdateChecks() {
  if (!isDesktop) return;
  onUpdateProgress(({ downloaded, total }) => {
    if (update?.phase !== 'installing') return;
    update.percent = total ? Math.min(100, Math.round((downloaded / total) * 100)) : null;
    renderUpdateBanner();
  });
  const auto = () => { if (autoUpdateOn()) runUpdateCheck(); };
  setTimeout(auto, 5000);
  setInterval(auto, UPDATE_INTERVAL);
}

/* ================================================================== */
/* Desktop-Menü & Tray                                                 */
/* ================================================================== */
const MENU_ACTIONS = {
  'new-plant': () => openPlantDialog(),
  'new-location': () => openLocationDialog(),
  export: () => exportData(),
  import: () => actions['import-backup'](),
  reload: () => location.reload(),
  'update-check': () => runUpdateCheck(true),
  'ha-import': () => {
    if (!state.integrations?.homeassistant?.hasToken) {
      state.view = 'devices';
      render();
      alert('Bitte zuerst Home Assistant unter Geräte → Integrationen einrichten (URL und Token).');
      return;
    }
    openHaImport();
  },
};

function handleMenu(id) {
  if (id.startsWith('view:')) {
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    actions.nav({ dataset: { view: id.slice(5) } });
    return;
  }
  MENU_ACTIONS[id]?.();
}

/* ================================================================== */
async function init() {
  onConnection(hubUI.onConnection);
  onRemoteState(adoptForeignState);
  onRemoteError((msg) => alert(`Der Hub hat eine Änderung abgelehnt: ${msg}`));
  if (hubUI.wantsConnectScreen()) hubUI.showConnectScreen();
  await load();
  if (needsPairing) return;
  await upgradeUI.load();
  if (isRemote) $('#storage-note').textContent = 'Daten liegen auf deinem Desktop (Hub).';
  refreshStrains();
  render();
  initDesktop({ onMenu: handleMenu });
  await loadIntegrations();
  startUpdateChecks();
  startPolling();
  startCameraRefresh();
  startAutomations();
  startVirtualSensors();
  loadHistories().then(softRender);
  loadFertilizers().then(() => { if (state.view === 'fertilizers' || $('#dialog-detail').open) render(); });
  loadSubstrates().then(() => { if (state.view === 'substrates' || $('#dialog-detail').open) render(); });
  aiUI.load().then(() => { if (['ai', 'settings'].includes(state.view)) render(); });
  loadDiseases().then(() => { if (state.view === 'diseases' || $('#dialog-detail').open) render(); });

  // Sorten-Inhalte: Desktop aus SQLite, Browser aus data/strains.json (benötigt HTTP)
  try {
    const records = await loadStrainRecords();
    state.baseStrains = normalizeStrainList(records);
    state.strainError = null;
  } catch (err) {
    state.strainError = err?.message ?? String(err);
    console.warn('Sorten konnten nicht geladen werden:', err);
  }
  refreshStrains();
  render();
}

init();
